"""
Opening network: connects chess openings to each other as a graph
instead of a plain tree.

Nodes are positions. A position is keyed by the first four fields of
its FEN (pieces, side to move, castling, en passant). The move counters
are dropped so that two different move orders reaching the same
position land on the same node. That makes the graph a DAG, not a tree.

Edges come in three kinds:
    move           - one legal move from a parent position to a child
    transposition  - a node with two or more parents (different move
                     orders meet here); derived from the move edges
    theme          - openings that share the same idea, e.g. the same
                     sacrifice on f7, or giving up the same pawn (White's
                     d-pawn on d4 in the Smith-Morra, Danish, Goring and
                     Scotch Gambit). Every sacrifice is labeled gambit /
                     temporary / tactic / unclear by counting material.

Siblings (same parent, different next move) are derived on request.

Themes are detected automatically from the move sequences (see
detect_themes) and can be extended by hand in eco/opening_themes.json.

Usage (from backend/):
    python -m game_analyzer.opening_network
or:
    cd backend/eco
    python build_opening_network.py

This module only needs python-chess. It does not import Django so the
graph can be built and tested on its own.
"""

import json
import os
import re
from functools import lru_cache

import chess

ECO_DIRECTORY = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'eco')
THEMES_PATH = os.path.join(ECO_DIRECTORY, 'opening_themes.json')
NETWORK_PATH = os.path.join(ECO_DIRECTORY, 'opening_network.json')

# Only look for sacrifices in the first 10 full moves. Later captures
# belong to the middlegame, not to the opening's identity.
THEME_MAX_PLY = 20

# How many members of each sub-group the API returns for a theme family
SUBGROUP_LIMIT = 12

PIECE_VALUES = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
    chess.KING: 0,
}

# Matches move numbers like "1." "12." "3..." so they can be stripped
MOVE_NUMBER_PATTERN = re.compile(r'\d+\.+')


def position_key(board):
    """FEN without the halfmove and fullmove counters."""
    return ' '.join(board.fen().split()[:4])


def fen_to_key(fen):
    """Same as position_key but starting from a FEN string."""
    return ' '.join(fen.split()[:4])


def parse_moves(moves_text):
    """Turn "1. e4 e5 2. Nf3" (or "1.e4 e5 2.Nf3") into ['e4', 'e5', 'Nf3']."""
    without_numbers = MOVE_NUMBER_PATTERN.sub(' ', moves_text)
    return [token for token in without_numbers.split() if token not in ('*', '1-0', '0-1', '1/2-1/2')]


def format_moves(sans, start_ply=0):
    """Turn ['Nf3', 'Nc6'] into "2. Nf3 Nc6" starting from a given ply.
    start_ply 0 is White's first move."""
    parts = []
    for offset, san in enumerate(sans):
        ply = start_ply + offset
        move_number = ply // 2 + 1
        if ply % 2 == 0:
            parts.append(f'{move_number}. {san}')
        elif offset == 0:
            # Black move at the start of the snippet needs "4...Nf6"
            parts.append(f'{move_number}...{san}')
        else:
            parts.append(san)
    return ' '.join(parts)


def material_balance(board, color):
    """Material for color minus material for the other side, in pawns."""
    total = 0
    for piece_type, value in PIECE_VALUES.items():
        total += value * len(board.pieces(piece_type, color))
        total -= value * len(board.pieces(piece_type, not color))
    return total


# ---------------------------------------------------------------------------
# Theme detection
# ---------------------------------------------------------------------------

# How a sacrifice turned out on one line (see classify_outcome)
LABEL_GAMBIT = 'gambit'
LABEL_TEMPORARY = 'temporary'
LABEL_TACTIC = 'tactic'
LABEL_UNCLEAR = 'unclear'
LABELS = [LABEL_GAMBIT, LABEL_TEMPORARY, LABEL_TACTIC, LABEL_UNCLEAR]

# The line has to keep going this many plies after the sacrificer goes
# down material before we call it a real gambit instead of "unclear"
GAMBIT_MIN_PLIES_DOWN = 4

# A capture needs at least this many plies after it before we can say it
# won material outright (the opponent has to get a reply)
TACTIC_MIN_PLIES_AFTER = 2


def classify_outcome(balances, start, baseline):
    """Label one sacrifice on one line by counting material.

    balances - the sacrificing side's material balance after each ply,
               balances[0] being the start position
    start    - index of the position right after the sacrifice
    baseline - the sacrificing side's balance before it gave anything up

    Returns (label, regain_plies):
        tactic    - never went below the baseline (the capture just won
                    material, e.g. a fork)
        temporary - went below and came back up; regain_plies says how
                    many plies after the sacrifice that happened
        gambit    - went below and stayed below to the end of the line
        unclear   - the line stops too soon to tell
    """
    end = len(balances) - 1
    first_down = next((i for i in range(start, end + 1) if balances[i] < baseline), None)
    if first_down is None:
        if end - start >= TACTIC_MIN_PLIES_AFTER:
            return LABEL_TACTIC, None
        return LABEL_UNCLEAR, None
    regained = next((i for i in range(first_down + 1, end + 1) if balances[i] >= baseline), None)
    if regained is not None:
        return LABEL_TEMPORARY, regained - start
    if end - first_down >= GAMBIT_MIN_PLIES_DOWN:
        return LABEL_GAMBIT, None
    return LABEL_UNCLEAR, None


def pawn_family(color, file_index, square):
    """Family name for a given-up pawn, e.g. "white d-pawn, lost on d4"."""
    side = 'white' if color == chess.WHITE else 'black'
    return f'{side} {chess.FILE_NAMES[file_index]}-pawn, lost on {chess.square_name(square)}'


def detect_themes(sans):
    """Walk one move sequence and return every sacrifice found in it.

    Two kinds are detected in the first THEME_MAX_PLY plies:

    f7_sacrifice - a bishop or knight takes the pawn on f7 (f2 for Black)
        right next to the enemy king. Jerome (Bxf7+), Fried Liver (Nxf7),
        Traxler (5.Nxf7 and Black's ...Bxf2+).

    pawn_gambit - a pawn gets captured and its owner doesn't take back on
        that square, and is still down material after that move. Pawns
        are followed from their starting square, so the family says WHICH
        pawn was given up: Smith-Morra, Danish, Goring and the Scotch
        Gambit all give up "white d-pawn, lost on d4".

    Each hit is a dict:
        theme, key, ply, side - where it happens and who sacrifices
        family       - which pawn (pawn_gambit) or which square (f7)
        via          - sub-group: the move played instead of recapturing
                       ("c3", "Bc4"), or the piece for f7 ("B" / "N")
        san          - the move at this position
        captured_by  - pawn_gambit only: the opponent's capture ("cxd4")
        label        - gambit / temporary / tactic / unclear on this line
        regain_plies - for temporary: plies until material came back
    """
    board = chess.Board()

    # Square -> (color, starting file) for every pawn still on the board
    pawn_ids = {}
    for color in chess.COLORS:
        for square in board.pieces(chess.PAWN, color):
            pawn_ids[square] = (color, chess.square_file(square))

    white_balances = [0]   # material balance for White after each ply
    plies = []             # what happened on each ply, for looking back
    candidates = []

    for ply, san in enumerate(sans):
        move = board.parse_san(san)
        mover = board.turn
        piece = board.piece_at(move.from_square)

        # Where the captured piece stood (differs for en passant)
        capture_square = move.to_square
        if board.is_en_passant(move):
            capture_square = move.to_square + (-8 if mover == chess.WHITE else 8)
        captured = board.piece_at(capture_square) if board.is_capture(move) else None
        captured_pawn_id = pawn_ids.pop(capture_square, None) if captured else None

        if piece.piece_type == chess.PAWN:
            pawn_id = pawn_ids.pop(move.from_square, None)
            if move.promotion is None and pawn_id is not None:
                pawn_ids[move.to_square] = pawn_id

        board.push(move)
        position_index = ply + 1
        white_balances.append(material_balance(board, chess.WHITE))
        plies.append({
            'move': move,
            'san': san,
            'mover': mover,
            'captured_pawn_id': captured_pawn_id,
            'capture_square': capture_square,
        })

        # f7 / f2 strike by a bishop or knight next to the enemy king
        target_square = chess.F7 if mover == chess.WHITE else chess.F2
        if (
            ply < THEME_MAX_PLY
            and captured is not None
            and piece.piece_type in (chess.BISHOP, chess.KNIGHT)
            and move.to_square == target_square
            and captured.piece_type == chess.PAWN
        ):
            enemy_king = board.king(not mover)
            if enemy_king is not None and chess.square_distance(enemy_king, target_square) == 1:
                side = 'white' if mover == chess.WHITE else 'black'
                candidates.append({
                    'theme': 'f7_sacrifice',
                    'key': position_key(board),
                    'ply': position_index,
                    'side': side,
                    'family': f'{side} takes on {chess.square_name(target_square)}',
                    'via': chess.piece_symbol(piece.piece_type).upper(),
                    'san': san,
                    'color': mover,
                    'baseline_index': position_index - 1,
                })

        # Pawn gambit: last ply the opponent captured one of our pawns,
        # and this move doesn't take back on that square
        if len(plies) >= 2:
            previous = plies[-2]
            lost = previous['captured_pawn_id']
            if (
                lost is not None
                and lost[0] == mover
                and ply - 1 < THEME_MAX_PLY
                and move.to_square != previous['capture_square']
            ):
                # Measure from before our own previous move, so a plain
                # trade (we took first, they took back) isn't a sacrifice
                baseline_index = max(0, position_index - 3)
                sign = 1 if mover == chess.WHITE else -1
                # Never measure from above even: giving back a pawn you won
                # earlier (Petrov 3.Nxe5 d6 4.Nf3 Nxe4) isn't a sacrifice
                baseline = min(sign * white_balances[baseline_index], 0)
                if sign * white_balances[position_index] < baseline:
                    candidates.append({
                        'theme': 'pawn_gambit',
                        'key': position_key(board),
                        'ply': position_index,
                        'side': 'white' if mover == chess.WHITE else 'black',
                        'family': pawn_family(lost[0], lost[1], previous['capture_square']),
                        'via': san.rstrip('+#'),
                        'san': san,
                        'captured_by': previous['san'],
                        'color': mover,
                        'baseline': baseline,
                    })

    hits = []
    for candidate in candidates:
        sign = 1 if candidate.pop('color') == chess.WHITE else -1
        balances = [sign * balance for balance in white_balances]
        # f7 strikes store where to measure from; pawn gambits store the value
        if 'baseline' in candidate:
            baseline = candidate.pop('baseline')
        else:
            baseline = balances[candidate.pop('baseline_index')]
        label, regain_plies = classify_outcome(balances, candidate['ply'], baseline)
        candidate['label'] = label
        candidate['regain_plies'] = regain_plies
        hits.append(candidate)
    return hits


# ---------------------------------------------------------------------------
# Graph building
# ---------------------------------------------------------------------------

def load_eco_entries():
    """Load ecoA..ecoE.json into one dict keyed by full FEN."""
    entries = {}
    for letter in 'ABCDE':
        filepath = os.path.join(ECO_DIRECTORY, f'eco{letter}.json')
        with open(filepath, encoding='utf-8') as f:
            entries.update(json.load(f))
    return entries


def load_curated_themes(path=THEMES_PATH):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def _new_node(key):
    return {
        'key': key,
        'names': [],
        'eco': '',
        'moves': None,      # canonical SAN list from the start position
        'parents': {},      # parent key -> SAN of the move into this node
        'children': {},     # child key -> SAN of the move out of this node
        'themes': [],       # theme hits that happen exactly at this node
        'curated_name': False,
    }


def build_network(eco_entries=None, curated=None):
    """Build the full opening network from ECO data plus curated themes.

    Returns a dict:
        nodes  - key -> node dict (see _new_node)
        themes - theme id -> {label, description, members: [...]}
        skipped_lines - ECO lines whose moves couldn't be played
    """
    if eco_entries is None:
        eco_entries = load_eco_entries()
    if curated is None:
        curated = load_curated_themes()

    # Each line is (name, eco, sans, source). Shortest lines first so the
    # first path that reaches an unnamed position is also the shortest.
    lines = []
    for entry in eco_entries.values():
        lines.append((entry['name'], entry.get('eco', ''), parse_moves(entry.get('moves', '')), 'eco'))
    for extra in curated.get('extra_lines', []):
        lines.append((extra.get('name'), extra.get('eco', ''), parse_moves(extra['moves']), 'curated'))
    lines.sort(key=lambda line: (len(line[2]), line[0] or ''))

    start_key = position_key(chess.Board())
    nodes = {start_key: _new_node(start_key)}
    nodes[start_key]['names'] = ['Starting Position']
    nodes[start_key]['moves'] = []

    skipped_lines = []
    # (theme, key, side, family, via) -> the same sacrifice seen on every line
    theme_hits = {}

    for name, eco, sans, source in lines:
        board = chess.Board()
        parent_key = start_key
        try:
            for ply, san in enumerate(sans):
                move = board.parse_san(san)
                clean_san = board.san(move)
                board.push(move)
                key = position_key(board)
                if key not in nodes:
                    nodes[key] = _new_node(key)
                    nodes[key]['moves'] = [*nodes[parent_key]['moves'], clean_san]
                nodes[key]['parents'].setdefault(parent_key, clean_san)
                nodes[parent_key]['children'].setdefault(key, clean_san)
                parent_key = key
        except ValueError:
            skipped_lines.append(name)
            continue

        clean_sans = [*_replay_sans(sans)]
        final_node = nodes[parent_key]
        if name and name not in final_node['names']:
            final_node['names'].append(name)
            if source == 'curated':
                final_node['curated_name'] = True
        if eco and not final_node['eco']:
            final_node['eco'] = eco
        # A named position uses its own ECO move order as the canonical one
        if source == 'eco' and len(final_node['names']) == 1:
            final_node['moves'] = clean_sans

        for hit in detect_themes(clean_sans):
            hit_id = (hit['theme'], hit['key'], hit['side'], hit['family'], hit['via'])
            theme_hits.setdefault(hit_id, []).append(hit)

    # One labeled hit per position, combining what every line showed
    _merge_theme_hits(nodes, theme_hits)

    themes = _collect_themes(nodes, curated)

    return {
        'nodes': nodes,
        'themes': themes,
        'skipped_lines': skipped_lines,
        'name_overrides': curated.get('name_overrides', {}),
    }


def _replay_sans(sans):
    """Normalize SAN (adds/removes check marks the source got wrong)."""
    board = chess.Board()
    for san in sans:
        move = board.parse_san(san)
        yield board.san(move)
        board.push(move)


def _summarize_outcomes(outcomes, regain_plies):
    """Pick one label for a position from what happened on every line
    through it. The most common clear answer wins; ties go to the order
    in LABELS. "unclear" only if no line could tell."""
    decided = {label: count for label, count in outcomes.items() if label != LABEL_UNCLEAR and count}
    if not decided:
        return LABEL_UNCLEAR, None
    label = max(decided, key=lambda lab: (decided[lab], -LABELS.index(lab)))
    regain = min(regain_plies) if label == LABEL_TEMPORARY and regain_plies else None
    return label, regain


def _merge_theme_hits(nodes, theme_hits):
    """theme_hits: (theme, key, side, family, via) -> list of per-line hits.
    Writes one hit per position onto the node, with the combined label."""
    for (theme, key, side, family, via), line_hits in theme_hits.items():
        outcomes = {label: 0 for label in LABELS}
        regain_plies = []
        for hit in line_hits:
            outcomes[hit['label']] += 1
            if hit['regain_plies'] is not None:
                regain_plies.append(hit['regain_plies'])
        label, regain = _summarize_outcomes(outcomes, regain_plies)
        first = line_hits[0]
        merged = {
            'theme': theme,
            'ply': first['ply'],
            'side': side,
            'family': family,
            'via': via,
            'san': first['san'],
            'label': label,
            'regain_plies': regain,
            'outcomes': {lab: count for lab, count in outcomes.items() if count},
        }
        if 'captured_by' in first:
            merged['captured_by'] = first['captured_by']
        nodes[key]['themes'].append(merged)


def _add_theme_hit(node, hit):
    if hit not in node['themes']:
        node['themes'].append(hit)


def _key_for_moves(moves_text):
    board = chess.Board()
    for san in parse_moves(moves_text):
        board.push_san(san)
    return position_key(board), board


def _collect_themes(nodes, curated):
    """Group theme hits into theme families and add the curated members."""
    themes = {}
    for theme_id, info in curated.get('themes', {}).items():
        themes[theme_id] = {
            'id': theme_id,
            'label': info['label'],
            'description': info['description'],
            'source': 'auto' if info.get('auto') else 'curated',
            'members': [],
        }

    # Curated members get written onto their nodes like auto hits. They
    # borrow the label of an auto hit at the same position if there is one.
    for theme_id, info in curated.get('themes', {}).items():
        for member in info.get('members', []):
            key, board = _key_for_moves(member['moves'])
            if key not in nodes:
                raise ValueError(f'Curated member not in graph: {member["moves"]}')
            sans = parse_moves(member['moves'])
            auto_hits = [h for h in nodes[key]['themes'] if not h.get('curated')]
            _add_theme_hit(nodes[key], {
                'theme': theme_id,
                'ply': len(sans),
                'side': 'black' if board.turn == chess.WHITE else 'white',
                'family': member.get('family', info['label']),
                'via': member.get('via', ''),
                'san': sans[-1],
                'label': member.get('label') or (auto_hits[0]['label'] if auto_hits else None),
                'regain_plies': auto_hits[0]['regain_plies'] if auto_hits and not member.get('label') else None,
                'curated': True,
                'note': member.get('note', ''),
            })

    for key, node in nodes.items():
        for hit in node['themes']:
            theme = themes.setdefault(hit['theme'], {
                'id': hit['theme'],
                'label': hit['theme'],
                'description': '',
                'source': 'auto',
                'members': [],
            })
            theme['members'].append({
                'key': key,
                'side': hit['side'],
                'family': hit.get('family', ''),
                'via': hit['via'],
                'san': hit['san'],
                'captured_by': hit.get('captured_by'),
                'label': hit.get('label'),
                'regain_plies': hit.get('regain_plies'),
                'curated': hit.get('curated', False),
            })

    for theme in themes.values():
        theme['members'].sort(key=lambda m: (len(nodes[m['key']]['moves']), m['key']))
    return themes


# ---------------------------------------------------------------------------
# Saving / loading
# ---------------------------------------------------------------------------

def network_to_json(network):
    """Compact JSON form. Nodes are stored in a list and edges point at
    list indexes so the file stays small."""
    keys = sorted(network['nodes'], key=lambda k: (len(network['nodes'][k]['moves']), k))
    index = {key: i for i, key in enumerate(keys)}
    node_list = []
    for key in keys:
        node = network['nodes'][key]
        item = {'k': key, 'm': ' '.join(node['moves'])}
        if node['names']:
            item['n'] = node['names']
        if node['eco']:
            item['e'] = node['eco']
        if node['curated_name']:
            item['c'] = 1
        if node['children']:
            item['ch'] = [[index[child], san] for child, san in node['children'].items()]
        if node['themes']:
            item['t'] = node['themes']
        node_list.append(item)
    return {
        'nodes': node_list,
        'themes': {
            theme_id: {**theme, 'members': [{**m, 'key': index[m['key']]} for m in theme['members']]}
            for theme_id, theme in network['themes'].items()
        },
        'skipped_lines': network['skipped_lines'],
        'name_overrides': network.get('name_overrides', {}),
    }


def network_from_json(data):
    keys = [item['k'] for item in data['nodes']]
    nodes = {}
    for item in data['nodes']:
        node = _new_node(item['k'])
        node['moves'] = item['m'].split() if item['m'] else []
        node['names'] = item.get('n', [])
        node['eco'] = item.get('e', '')
        node['curated_name'] = bool(item.get('c'))
        node['themes'] = item.get('t', [])
        nodes[item['k']] = node
    for item in data['nodes']:
        for child_index, san in item.get('ch', []):
            child_key = keys[child_index]
            nodes[item['k']]['children'][child_key] = san
            nodes[child_key]['parents'][item['k']] = san
    themes = {
        theme_id: {**theme, 'members': [{**m, 'key': keys[m['key']]} for m in theme['members']]}
        for theme_id, theme in data['themes'].items()
    }
    return {
        'nodes': nodes,
        'themes': themes,
        'skipped_lines': data.get('skipped_lines', []),
        'name_overrides': data.get('name_overrides', {}),
    }


def save_network(network, path=NETWORK_PATH):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(network_to_json(network), f, separators=(',', ':'), ensure_ascii=False)


@lru_cache(maxsize=1)
def get_network():
    """The network used by the API. Loads the prebuilt JSON if it exists,
    otherwise builds it from the ECO data (takes a few seconds)."""
    if os.path.exists(NETWORK_PATH):
        with open(NETWORK_PATH, encoding='utf-8') as f:
            return OpeningNetwork(network_from_json(json.load(f)))
    return OpeningNetwork(build_network())


# ---------------------------------------------------------------------------
# Queries
# ---------------------------------------------------------------------------

class OpeningNetwork:
    """Read-only helper around the built network dict."""

    def __init__(self, network):
        self.nodes = network['nodes']
        self.name_overrides = {
            name.lower(): moves for name, moves in network.get('name_overrides', {}).items()
        }
        self.themes = network['themes']
        self.skipped_lines = network.get('skipped_lines', [])
        # Lowercase name -> list of keys, for name search
        self.name_index = {}
        for key, node in self.nodes.items():
            for name in node['names']:
                self.name_index.setdefault(name.lower(), []).append(key)

    # -- finding nodes -----------------------------------------------------

    def key_for_moves(self, moves_text):
        """Play a move string and return the node key (or None if the
        position isn't in the network)."""
        try:
            key, _ = _key_for_moves(moves_text)
        except ValueError:
            return None
        return key if key in self.nodes else None

    def key_for_fen(self, fen):
        key = fen_to_key(fen)
        return key if key in self.nodes else None

    def search_names(self, query):
        """Find nodes by opening name.

        A name matches if it equals the query or any ':' / ',' separated
        part of it equals the query ("Scotch Gambit" matches
        "Scotch Game: Scotch Gambit"). If nothing matches that way, fall
        back to a substring search.

        Returns keys sorted best first. Each matching name counts once,
        at the shallowest position that carries it, and shallower
        positions come first. Names listed under "name_overrides" in
        opening_themes.json win outright (the ECO data also calls
        1.e4 c5 2.d4 the "Smith-Morra Gambit", but the gambit is 3.c3).
        """
        query = query.strip().lower()
        if not query:
            return []

        override = self.name_overrides.get(query)
        override_key = self.key_for_moves(override) if override else None

        def parts(name):
            return [part.strip() for part in re.split(r'[:,]', name)]

        matches = [name for name in self.name_index if query == name or query in parts(name)]
        if not matches:
            matches = [name for name in self.name_index if query in name]

        best_keys = []
        for name in matches:
            keys = self.name_index[name]
            shallowest = min(keys, key=lambda k: len(self.nodes[k]['moves']))
            if shallowest not in best_keys:
                best_keys.append(shallowest)
        best_keys.sort(key=lambda k: (len(self.nodes[k]['moves']), self.label(k)))
        if override_key:
            best_keys = [override_key] + [k for k in best_keys if k != override_key]
        return best_keys

    # -- describing nodes ----------------------------------------------------

    def label(self, key):
        """Name of a position. Unnamed positions are described from the
        nearest named ancestor, e.g. "Scotch Game: Scotch Gambit, 4...Nf6"."""
        node = self.nodes[key]
        if node['names']:
            return node['names'][0]
        moves = node['moves']
        for cut in range(len(moves) - 1, -1, -1):
            ancestor = self._key_after(moves[:cut])
            if ancestor and self.nodes[ancestor]['names']:
                return f"{self.nodes[ancestor]['names'][0]}, {format_moves(moves[cut:], cut)}"
        return format_moves(moves)

    def _key_after(self, sans):
        board = chess.Board()
        for san in sans:
            board.push_san(san)
        key = position_key(board)
        return key if key in self.nodes else None

    def summary(self, key, move=None):
        node = self.nodes[key]
        item = {
            'key': key,
            'fen': f'{key} 0 1',
            'label': self.label(key),
            'named': bool(node['names']),
            'eco': node['eco'],
            'moves': format_moves(node['moves']),
        }
        if move:
            item['move'] = move
        return item

    def canonical_parent(self, key):
        moves = self.nodes[key]['moves']
        if not moves:
            return None
        return self._key_after(moves[:-1])

    def siblings(self, key):
        """Other children of every parent of this node."""
        result = {}
        for parent_key in self.nodes[key]['parents']:
            for child_key, san in self.nodes[parent_key]['children'].items():
                if child_key != key and child_key not in result:
                    result[child_key] = san
        return result

    def themes_for(self, key):
        """Theme hits on this node plus any inherited from its ancestors
        along the canonical move order."""
        found = []
        moves = self.nodes[key]['moves']
        for cut in range(len(moves), 0, -1):
            ancestor = self._key_after(moves[:cut])
            if ancestor is None:
                continue
            for hit in self.nodes[ancestor]['themes']:
                found.append({**hit, 'at': ancestor, 'inherited': ancestor != key})
        return found

    def describe(self, key):
        """Everything the API returns for one position."""
        node = self.nodes[key]
        parents = [self.summary(p, san) for p, san in node['parents'].items()]
        children = [self.summary(c, san) for c, san in node['children'].items()]
        siblings = [self.summary(s, san) for s, san in self.siblings(key).items()]

        # Transpositions into this node: every parent that isn't on the
        # canonical move order is another way to get here.
        canonical = self.canonical_parent(key)
        other_routes = [
            self.summary(p, san) for p, san in node['parents'].items() if p != canonical
        ]
        # Transpositions one move ahead: children that can also be
        # reached from somewhere else. "4...Nf6 here = Two Knights".
        children_that_transpose = []
        for child_key, san in node['children'].items():
            other_parents = [p for p in self.nodes[child_key]['parents'] if p != key]
            if other_parents:
                children_that_transpose.append({
                    **self.summary(child_key, san),
                    'also_reached_from': [
                        self.summary(p, self.nodes[child_key]['parents'][p]) for p in other_parents
                    ],
                })

        theme_links = []
        seen_themes = set()
        for hit in self.themes_for(key):
            theme_key = (hit['theme'], hit['at'], hit.get('family'), hit['via'])
            if theme_key in seen_themes:
                continue
            seen_themes.add(theme_key)
            theme = self.themes.get(hit['theme'], {})

            # Relatives are the other members of the same family (same pawn
            # given up, or same square hit), split into sub-groups by the
            # follow-up move. This hit's own sub-group comes first.
            subgroups = {}
            for member in theme.get('members', []):
                if member['key'] == hit['at'] or member['family'] != hit.get('family'):
                    continue
                subgroups.setdefault(member['via'], []).append({
                    **self.summary(member['key']),
                    'side': member['side'],
                    'family': member['family'],
                    'via': member['via'],
                    'san': member['san'],
                    'captured_by': member.get('captured_by'),
                    # 'label' is already the opening name, so the
                    # sacrifice outcome goes under 'outcome'
                    'outcome': member.get('label'),
                    'regain_plies': member.get('regain_plies'),
                    'same_via': member['via'] == hit['via'],
                    'curated': member['curated'],
                })
            ordered = sorted(
                subgroups.items(),
                key=lambda item: (item[0] != hit['via'], -len(item[1]), item[0]),
            )
            subgroup_list = []
            related = []
            for via, members in ordered:
                members.sort(key=lambda m: (not m['named'], len(m['moves']), m['label']))
                shown = members[:SUBGROUP_LIMIT]
                subgroup_list.append({
                    'via': via,
                    'same_as_this': via == hit['via'],
                    'members': shown,
                    'total': len(members),
                })
                related.extend(shown)

            theme_links.append({
                'theme': hit['theme'],
                'label': theme.get('label', hit['theme']),
                'description': theme.get('description', ''),
                'source': theme.get('source', 'auto'),
                'family': hit.get('family', ''),
                'at': self.summary(hit['at']),
                'inherited': hit['inherited'],
                'side': hit['side'],
                'via': hit['via'],
                'san': hit['san'],
                'captured_by': hit.get('captured_by'),
                'outcome': hit.get('label'),
                'regain_plies': hit.get('regain_plies'),
                'outcomes': hit.get('outcomes', {}),
                'subgroups': subgroup_list,
                # Same members as the sub-groups, flattened, for simple clients
                'related': related,
                'related_total': sum(group['total'] for group in subgroup_list),
            })

        return {
            'node': {
                **self.summary(key),
                'names': node['names'],
            },
            # Canonical move order from the start, one position per ply,
            # so a page can rebuild the path down to this node
            'lineage': [
                self.summary(self._key_after(node['moves'][:cut]))
                for cut in range(len(node['moves']))
            ],
            'parents': parents,
            'children': children,
            'siblings': siblings,
            'transpositions': {
                'other_routes_here': other_routes,
                'children_that_transpose': children_that_transpose,
            },
            'themes': theme_links,
        }


def main():
    network = build_network()
    save_network(network)
    nodes = network['nodes']
    named = sum(1 for node in nodes.values() if node['names'])
    merged = sum(1 for node in nodes.values() if len(node['parents']) > 1)
    print(f'Positions: {len(nodes)} ({named} named)')
    print(f'Transposition points (2+ parents): {merged}')
    for theme_id, theme in network['themes'].items():
        print(f'Theme {theme_id}: {len(theme["members"])} members')
    if network['skipped_lines']:
        print(f'Skipped {len(network["skipped_lines"])} lines with unplayable moves')
    print(f'Written to: {NETWORK_PATH}')


if __name__ == '__main__':
    main()
