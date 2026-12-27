import datetime

import chess
import pytest
from django.contrib.auth.models import User

from game_analyzer.models import Game, Report, ReportGame
from game_analyzer.tutorial_coverage import (
    all_player_games, follows, prepare_course, uncovered_openings,
)


def course(cid, side, *lines):
    return prepare_course({'id': cid, 'side': side, 'lines': [
        {'id': str(i), 'moves': [[san, ''] for san in l.split()]} for i, l in enumerate(lines)
    ]})


def uci(sans):
    board, out = chess.Board(), []
    for san in sans.split():
        m = board.parse_san(san)
        out.append(m.uci())
        board.push(m)
    return out


def game(sans, side='white', score='win', **named):
    return {'side': side, 'score': score, 'plies': uci(sans), **named}


ITALIAN = course('italian', 'white', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7')


def test_groups_the_games_no_course_covers_by_opening_line_and_colour():
    def named(g, family, line, category='Open Game'):
        return {**g, 'family': family, 'line': line, 'category': category}
    games = [
        named(game('e4 e5 Nf3 Nc6 Bc4 Bc5'), 'Italian Game', 'Italian Game: Giuoco Piano'),   # covered
        named(game('d4 e5 dxe5 Nc6', 'black', 'loss'), 'Englund Gambit', 'Englund Gambit', 'Semi-Closed Game'),
        named(game('d4 e5 dxe5 Nc6 Nf3 Qe7', 'black', 'win'), 'Englund Gambit', 'Englund Gambit Complex', 'Semi-Closed Game'),
        named(game('d4 e5 d5', 'black', 'draw'), 'Englund Gambit', 'Englund Gambit', 'Semi-Closed Game'),
        named(game('e4 e5 Nf3 Nc6 Nc3'), 'Three Knights Opening', 'Three Knights Opening'),
        named(game('e4'), 'No moves played', ''),                                              # nothing to teach
    ]
    out = uncovered_openings([ITALIAN], games)
    assert [f"{o['opening']}/{o['side']}/{o['games']}" for o in out] == [
        'Englund Gambit/black/2', 'Englund Gambit Complex/black/1', 'Three Knights Opening/white/1']
    englund = out[0]
    assert (englund['wins'], englund['losses'], englund['draws']) == (0, 1, 1)
    assert englund['common_line'] == 'Englund Gambit'
    assert englund['category'] == 'Semi-Closed Game'
    assert englund['moves'] == ['d2d4', 'e7e5']


def test_puts_the_openings_lost_most_first():
    def named(g, family):
        return {**g, 'family': family, 'line': family, 'category': 'Open Game'}
    games = [
        named(game('e4 e5 Nf3 Nc6 Nc3'), 'Three Knights Opening'),
        named(game('e4 e5 Nf3 Nc6 Nc3'), 'Three Knights Opening'),
        named(game('e4 e5 Nf3 Nc6 Nc3', score='draw'), 'Three Knights Opening'),
        named(game('d4 e5 dxe5 Nc6', 'black', 'loss'), 'Englund Gambit'),
    ]
    assert [o['opening'] for o in uncovered_openings([ITALIAN], games)] == ['Englund Gambit', 'Three Knights Opening']


def test_a_course_that_stops_short_of_the_games_opening_line_doesnt_cover_it():
    scotch = course('scotch', 'white', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4 Qxd4', 'e4 e5 Nf3 Nc6 d4 d6 dxe5')
    gambit = game('e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6', score='loss', family='Scotch Game',
                  line='Scotch Game: Scotch Gambit, Two Knights Variation',
                  variation='Scotch Game: Scotch Gambit', opening_ply=7)
    assert not follows(scotch, gambit)
    assert [o['opening'] for o in uncovered_openings([scotch], [gambit])] == ['Scotch Game: Scotch Gambit']
    left_early = game('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Nxc6', variation='Scotch Game: Classical Variation', opening_ply=8)
    assert follows(scotch, left_early)


def test_a_game_named_inside_the_course_counts_even_if_it_leaves_early():
    englund = course('englund', 'black', 'd4 e5 dxe5 Nc6 Nf3 Qe7', 'd4 e5 c3 exd4 cxd4 d5')
    assert follows(englund, game('d4 e5 Nc3 exd4', 'black', variation='Englund Gambit', opening_ply=2))
    assert not follows(englund, game('d4 e5 Nc3 exd4', 'white', variation='Englund Gambit', opening_ply=2))


def test_counts_distinct_players():
    games = [
        {**game('e4 e5 Nf3 Nc6 Nc3'), 'family': 'Three Knights Opening', 'player': 'alice'},
        {**game('e4 e5 Nf3 Nc6 Nc3'), 'family': 'Three Knights Opening', 'player': 'alice'},
        {**game('e4 e5 Nf3 Nc6 Nc3'), 'family': 'Three Knights Opening', 'player': 'bob'},
    ]
    assert uncovered_openings([ITALIAN], games)[0]['players'] == 2


def _stored_game(white, black, result, sans):
    board, pairs = chess.Board(), []
    for i, san in enumerate(sans.split()):
        m = board.parse_san(san)
        board.push(m)
        if i % 2 == 0:
            pairs.append({'white_move': m.uci()})
        else:
            pairs[-1]['black_move'] = m.uci()
    return Game.objects.create(
        event='?', site='?', date=datetime.date(2026, 1, 1), white_player=white, black_player=black,
        result=result, time_control='600', termination='', opening_family='Three Knights Opening',
        opening_line='Three Knights Opening', opening_category='Open Game', moves=pairs)


@pytest.mark.django_db
def test_reads_every_users_reports_from_their_players_side():
    a = User.objects.create_user('a', 'a@test.com', 'pw')
    b = User.objects.create_user('b', 'b@test.com', 'pw')
    g1 = _stored_game('Alice', 'Bob', '0-1', 'e4 e5 Nf3 Nc6 Nc3')
    g2 = _stored_game('Carol', 'Dan', '1-0', 'e4 e5 Nf3 Nc6 Nc3')
    ra = Report.objects.create(user=a, player_name='alice')
    ra2 = Report.objects.create(user=a, player_name='Alice')
    rb = Report.objects.create(user=b, player_name='Dan')
    for r, g in [(ra, g1), (ra2, g1), (rb, g2), (rb, g1)]:   # g1 is in two of Alice's reports; Dan isn't in g1
        ReportGame.objects.create(report=r, game=g, outcome='')
    games = all_player_games()
    assert sorted((g['player'], g['side'], g['score']) for g in games) == [('alice', 'white', 'loss'), ('dan', 'black', 'loss')]
    assert games[0]['plies'][:2] == ['e2e4', 'e7e5']


@pytest.mark.django_db
def test_the_admin_page_is_staff_only(client):
    url = '/admin/openings-report/'
    assert client.get(url).status_code == 302                       # to the admin login
    User.objects.create_user('plain', 'p@test.com', 'pw')
    client.login(username='plain', password='pw')
    assert client.get(url).status_code == 302
    User.objects.create_superuser('boss', 'boss@test.com', 'pw')
    client.login(username='boss', password='pw')
    res = client.get(url)
    assert res.status_code == 200
    assert b'Openings report' in res.content
    assert b'Openings report' in client.get('/admin/').content   # linked from the admin home
