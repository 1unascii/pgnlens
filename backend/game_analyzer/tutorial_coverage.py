"""Openings played on the site that no tutorial course covers yet, from every user's games.

Shown in the admin (Openings report) so new courses can be picked from what people
actually play. A game is "covered" when it follows a course the way the tutorials page
matches it (followedLine in frontend/src/utils/tutorialRecommend.ts): keep the two in step.
"""
import json
from collections import Counter
from pathlib import Path

import chess
from django.conf import settings

from .models import ReportGame
from .serializers import GameOpeningSerializer

FRONTEND = Path(settings.BASE_DIR).parent / 'frontend'
COURSE_FILES = [FRONTEND / 'public' / 'data' / 'tutorials.json', FRONTEND / 'dist' / 'data' / 'tutorials.json']

# Opening names so broad they say nothing about which opening a game is
BROAD_NAMES = {"King's Pawn Game", "Queen's Pawn Game", "King's Knight Opening"}
# Labels for games with nothing to teach
NOT_AN_OPENING = {'', 'No moves played', 'Custom starting position', 'Unnamed opening'}
SHARED_MOVES_SHOWN = 12


def _common_prefix(a, b):
    i = 0
    while i < len(a) and i < len(b) and a[i] == b[i]:
        i += 1
    return i


def _san_to_uci(sans):
    board = chess.Board()
    out = []
    for san in sans:
        move = board.parse_san(san)
        out.append(move.uci())
        board.push(move)
    return out


def uci_to_san(ucis):
    """UCI moves to SAN, stopping at the first one that doesn't fit."""
    board = chess.Board()
    out = []
    for uci in ucis:
        try:
            move = board.parse_uci(uci)
        except ValueError:
            break
        out.append(board.san(move))
        board.push(move)
    return out


def prepare_course(course):
    """A course from tutorials.json with its lines as UCI and the moves they all share."""
    lines = [_san_to_uci([m[0] for m in line['moves']]) for line in course['lines']]
    trunk = len(lines[0]) if lines else 0
    for l in lines[1:]:
        trunk = min(trunk, _common_prefix(lines[0], l))
    return {'id': course['id'], 'side': course['side'], 'lines': lines, 'trunk': trunk}


_cache = {'key': None, 'courses': []}


def load_courses():
    """The tutorial courses, prepared for matching; re-read when the file changes."""
    path = next((p for p in COURSE_FILES if p.exists()), None)
    if path is None:
        return []
    key = (str(path), path.stat().st_mtime)
    if _cache['key'] != key:
        data = json.loads(path.read_text(encoding='utf-8'))
        _cache['courses'] = [prepare_course(c) for c in data.get('courses', []) if c.get('lines')]
        _cache['key'] = key
    return _cache['courses']


def follows(course, game):
    """Whether a game is in a course: the same rule as followedLine on the tutorials page."""
    if game['side'] != course['side'] or not course['lines']:
        return False
    entry = max(course['trunk'], 3 if course['side'] == 'white' else 4)
    best, best_len = course['lines'][0], -1
    for line in course['lines']:
        n = _common_prefix(game['plies'], line)
        if n > best_len:
            best, best_len = line, n
    opening_ply = game.get('opening_ply') or 0
    named_inside = bool(opening_ply) and opening_ply <= best_len \
        and (game.get('variation') or '').split(':')[0].strip() not in BROAD_NAMES
    if best_len < min(entry, len(best)) and not named_inside:
        return False
    left_on_your_move = best_len < len(best) and (best_len % 2 == 0) == (game['side'] == 'white')
    if left_on_your_move and opening_ply and best_len < opening_ply:
        return False
    return True


def uncovered_openings(courses, games):
    """The games no course covers, grouped by opening line and colour, most lost first
    (then most played). Each game is a dict: side, score, plies (UCI), family, line,
    variation, opening_ply, category, and player (who played it)."""
    groups = {}
    for game in games:
        family = (game.get('family') or '').strip()
        if family in NOT_AN_OPENING:
            continue
        if any(follows(c, game) for c in courses):
            continue
        opening = (game.get('variation') or '').strip() \
            or (game.get('line') or '').split(',')[0].strip() or family
        g = groups.get((opening, game['side']))
        if g is None:
            g = groups[(opening, game['side'])] = {
                'opening': opening, 'side': game['side'], 'category': game.get('category') or '',
                'games': 0, 'wins': 0, 'losses': 0, 'draws': 0,
                '_lines': Counter(), '_plies': [], '_players': set(),
            }
        g['games'] += 1
        tally = {'win': 'wins', 'loss': 'losses', 'draw': 'draws'}.get(game['score'])
        if tally:
            g[tally] += 1
        if game.get('line'):
            g['_lines'][game['line']] += 1
        g['_plies'].append(game['plies'])
        if game.get('player'):
            g['_players'].add(game['player'])
    out = []
    for g in groups.values():
        lines, plies, players = g.pop('_lines'), g.pop('_plies'), g.pop('_players')
        g['common_line'] = lines.most_common(1)[0][0] if lines else g['opening']
        shared = plies[0] if plies else []
        for p in plies[1:]:
            shared = shared[:_common_prefix(shared, p)]
        g['moves'] = shared[:SHARED_MOVES_SHOWN]
        g['players'] = len(players)
        out.append(g)
    out.sort(key=lambda o: (-o['losses'], -o['games'], o['opening']))
    return out


def _score(result, side):
    if result == '1/2-1/2':
        return 'draw'
    if result == '1-0':
        return 'win' if side == 'white' else 'loss'
    if result == '0-1':
        return 'win' if side == 'black' else 'loss'
    return None


def all_player_games():
    """Every report's games from its player's side, across all users. A game in two
    reports of the same player counts once."""
    seen = set()
    out = []
    links = ReportGame.objects.select_related('report', 'game').order_by('id')
    for link in links.iterator():
        me = (link.report.player_name or '').strip().lower()
        g = link.game
        side = 'white' if g.white_player.strip().lower() == me \
            else 'black' if g.black_player.strip().lower() == me else None
        if not side or (g.id, side) in seen:
            continue
        seen.add((g.id, side))
        data = GameOpeningSerializer(g).data
        out.append({
            'side': side, 'score': _score(g.result, side), 'plies': data['opening_moves'],
            'family': g.opening_family, 'line': g.opening_line, 'category': g.opening_category,
            'variation': data['opening_variation'], 'opening_ply': data['opening_ply'],
            'player': me,
        })
    return out
