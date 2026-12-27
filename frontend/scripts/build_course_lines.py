"""Build tutorial course lines from the Lichess opening explorer (what people actually play).

    python scripts/build_course_lines.py <specs.json> <out.json> <cache.json> [course ids...]

Run from frontend/ in the backend's venv (it needs python-chess and requests). The
explorer token is read from ../.env (LICHESS_TOKEN) and never printed. Only positions
(FENs) are sent to Lichess.

How a course's lines are chosen:
- Each course starts from fixed moves (`root`), e.g. 1.e4 e5 2.Nf3 Nc6 3.Bc4 for the Italian.
- A line follows the most played move at each position (on your moves, only moves in
  `allowed` (and captures) when a course gives it, e.g. the London's set-up moves) until it has `max_plies`
  moves or the position gets rare, and it always ends on your move.
- The first line is the main line. Each next line branches where the opponent most often
  plays something the lines so far don't cover (the most played alternative anywhere in the
  tree), and follows the main moves from there. This repeats until there are `lines` lines.
- `prefer` lists your moves to play as soon as they are possible and played often enough
  (e.g. Bf4 in the London), before falling back to the most played move. `prefer_share`
  (0 to 1) also asks for that share of the games in the position, so a set-up move doesn't
  replace a needed recapture (the King's Indian uses 0.15: 2.Bg5 g6 3.Bxf6 is met by exf6).
- `force` maps moves so far (space-separated SAN) to your move there, whatever is most played
  (e.g. 3.Bc4 Nxe4 in the Petrov, where most players leave the Petrov with 3...Nc6).
- `exclude` drops opponent moves right after the root (e.g. 3.Nxe5 in the Petrov, which the
  Stafford course covers).
"""
import json
import re
import sys
import time
from pathlib import Path

import chess
import requests

EXPLORER = 'https://explorer.lichess.ovh/lichess'
PARAMS = {'variant': 'standard', 'speeds': 'blitz,rapid,classical', 'ratings': '1600,1800,2000,2200',
          'moves': '12', 'topGames': '0', 'recentGames': '0'}
MIN_GAMES = 60          # a position played less than this ends the line
MIN_BRANCH = 150        # an alternative played less than this doesn't get its own line


def token():
    env = Path(__file__).resolve().parents[2] / '.env'
    for line in env.read_text(encoding='utf-8').splitlines():
        if line.startswith('LICHESS_TOKEN='):
            return line.split('=', 1)[1].strip().strip('"\'')
    return ''


class Explorer:
    def __init__(self, cache_path):
        self.path = Path(cache_path)
        self.cache = json.loads(self.path.read_text(encoding='utf-8')) if self.path.exists() else {}
        self.session = requests.Session()
        self.session.headers['Authorization'] = f'Bearer {token()}'
        self.session.headers['User-Agent'] = 'PGN Lens course builder'
        self.calls = 0

    def key(self, board):
        return ' '.join(board.fen().split(' ')[:4])

    def get(self, board):
        key = self.key(board)
        if key in self.cache:
            return self.cache[key]
        for attempt in range(6):
            try:
                r = self.session.get(EXPLORER, params={**PARAMS, 'fen': board.fen()}, timeout=30)
            except (requests.ConnectionError, requests.Timeout):
                print('  connection dropped, waiting 30s', flush=True)   # (the explorer sometimes resets)
                time.sleep(30)
                continue
            if r.status_code == 429:
                print('  rate limited, waiting 60s', flush=True)
                time.sleep(60)
                continue
            r.raise_for_status()
            data = r.json()
            break
        else:
            raise RuntimeError('explorer kept refusing')
        slim = {'moves': [{'san': m['san'], 'n': m['white'] + m['draws'] + m['black']} for m in data.get('moves', [])],
                'opening': (data.get('opening') or {}).get('name')}
        self.cache[key] = slim
        self.calls += 1
        if self.calls % 25 == 0:
            self.save()
            print(f'  {self.calls} positions looked up', flush=True)
        time.sleep(0.25)
        return slim

    def save(self):
        self.path.write_text(json.dumps(self.cache), encoding='utf-8')


def board_after(moves):
    b = chess.Board()
    for san in moves:
        b.push_san(san)
    return b


def build(spec, ex):
    side = chess.WHITE if spec['side'] == 'white' else chess.BLACK
    root = spec['root']
    allowed = set(spec.get('allowed', []))
    exclude = set(spec.get('exclude', []))
    want = spec.get('lines', 25)
    max_plies = spec.get('max_plies', 20)

    prefer = spec.get('prefer', [])
    prefer_share = spec.get('prefer_share', 0)
    force = spec.get('force', {})

    def learner_to_move(b):
        return b.turn == side

    def choose(cands, moves):
        forced = force.get(' '.join(moves))
        if forced:
            return next((m for m in cands if m['san'] == forced), {'san': forced, 'n': 0})
        if not cands:
            return None
        if allowed:
            cands = [m for m in cands if m['san'] in allowed or 'x' in m['san']]
            if not cands:
                return None
        total = sum(m['n'] for m in cands)
        for want_san in prefer:
            if want_san not in moves:
                hit = next((m for m in cands if m['san'] == want_san and m['n'] >= MIN_GAMES
                            and m['n'] >= prefer_share * total), None)
                if hit:
                    return hit
        return cands[0]

    def extend(moves):
        moves = list(moves)
        b = board_after(moves)
        while len(moves) < max_plies:
            cands = ex.get(b)['moves']
            pick = choose(cands, moves) if learner_to_move(b) else (cands[0] if cands else None)
            if not pick or pick['n'] < MIN_GAMES:
                break
            b.push_san(pick['san'])
            moves.append(pick['san'])
        # End on your move: add your most played move here, or drop the opponent's last move
        if learner_to_move(b) and len(moves) > len(root):
            pick = choose(ex.get(b)['moves'], moves)
            if pick and len(moves) < max_plies + 1:
                moves.append(pick['san'])
            else:
                moves.pop()
        return moves

    def fens(moves):
        b, out = chess.Board(), []
        for san in moves:
            b.push_san(san)
            out.append(ex.key(b))
        return out

    lines = [{'moves': extend(root), 'branch': len(root), 'games': None}]
    taken = set()
    covered = set()

    def cover(moves):
        for i in range(len(moves)):
            taken.add((tuple(moves[:i]), moves[i]))
        covered.update(fens(moves))

    cover(lines[0]['moves'])
    while len(lines) < want:
        best = None
        for line in lines:
            for i in range(len(root), len(line['moves'])):
                prefix = tuple(line['moves'][:i])
                b = board_after(prefix)
                if learner_to_move(b):
                    continue
                for m in ex.get(b)['moves']:
                    if (prefix, m['san']) in taken:
                        continue
                    if i == len(root) and m['san'] in exclude:
                        continue
                    if m['n'] >= MIN_BRANCH and (best is None or m['n'] > best[2]):
                        best = (prefix, m['san'], m['n'])
        if not best:
            break
        prefix, san, n = best
        taken.add((prefix, san))
        if fens(list(prefix) + [san])[-1] in covered:
            continue  # this move order reaches a position a line already covers
        new = extend(list(prefix) + [san])
        # Transpositions: stop where the line joins a position another line covers
        f = fens(new)
        join = next((j for j in range(len(prefix) + 1, len(new)) if f[j] in covered), None)
        if join is not None:
            new = new[:join + 1]
            if not learner_to_move(board_after(new[:-1])):
                new = new[:-1]
        if len(new) < len(prefix) + 2:
            cover(new)
            continue  # too rare or transposes at once: not worth its own line
        cover(new)
        lines.append({'moves': new, 'branch': len(prefix), 'games': n,
                      'transposes': join is not None})
        print(f"  line {len(lines)}: {' '.join(new)}  ({n} games){' (transposes)' if join is not None else ''}", flush=True)
    return lines


def numbered(moves, start):
    out = []
    for i in range(start, len(moves)):
        n = i // 2 + 1
        if i % 2 == 0:
            out.append(f'{n}.{moves[i]}')
        elif i == start:
            out.append(f'{n}...{moves[i]}')
        else:
            out.append(moves[i])
    return ' '.join(out)


def name_lines(spec, lines, ex):
    family = spec['name'].lower().rstrip('e')
    for idx, line in enumerate(lines):
        # The deepest opening name the explorer knows along the line
        b = chess.Board()
        named = None
        for san in line['moves']:
            b.push_san(san)
            name = ex.cache.get(ex.key(b), {}).get('opening')
            if name:
                named = name
        variation = ''
        if named:
            parts = [p.strip() for p in re.split(r'[:,]', named) if p.strip()]
            rest = [p for p in parts if not p.lower().startswith(family[:6])]
            variation = rest[-1] if rest else ''
        branch = numbered(line['moves'], line['branch'])
        branch_short = ' '.join(branch.split(' ')[:3])
        if idx == 0:
            line['name'] = f'Main line: {variation}' if variation else 'Main line'
        else:
            line['name'] = f'{variation}: {branch_short}' if variation else branch_short
        slug = re.sub(r'[^a-z0-9]+', '-', ' '.join(line['moves'][line['branch']:line['branch'] + 3]).lower()).strip('-')
        line['slug'] = 'main' if idx == 0 else slug or f'line-{idx + 1}'


def main():
    specs = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    out_path = Path(sys.argv[2])
    out = json.loads(out_path.read_text(encoding='utf-8')) if out_path.exists() else {}
    ex = Explorer(sys.argv[3])
    only = set(sys.argv[4:])
    for spec in specs:
        if only and spec['id'] not in only:
            continue
        print(f"=== {spec['name']} ({spec['side']}), from {' '.join(spec['root'])}", flush=True)
        lines = build(spec, ex)
        name_lines(spec, lines, ex)
        out[spec['id']] = {'spec': spec, 'lines': lines}
        out_path.write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding='utf-8')
        ex.save()
        print(f"  {len(lines)} lines, {ex.calls} positions looked up so far", flush=True)
    ex.save()


if __name__ == '__main__':
    main()
