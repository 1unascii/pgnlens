"""Creating a report from a Chess.com username (the Chess.com API is mocked)."""
from unittest.mock import patch, MagicMock
import pytest
from rest_framework.test import APIClient
from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from game_analyzer.chesscom import fetch_games, ChessComError


def pgn(white, black, result, moves):
    return (f'[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.01"]\n[Round "-"]\n'
            f'[White "{white}"]\n[Black "{black}"]\n[Result "{result}"]\n'
            f'[WhiteElo "1500"]\n[BlackElo "1500"]\n[TimeControl "600"]\n'
            f'[Termination "{white} won by resignation"]\n\n{moves} {result}\n')


def game(white, black, result, moves, time_class='blitz', rules='chess'):
    return {'pgn': pgn(white, black, result, moves), 'time_class': time_class, 'rules': rules,
            'white': {'username': white}, 'black': {'username': black}}


ARCHIVES = 'https://api.chess.com/pub/player/alicechess/games/archives'
NOV = 'https://api.chess.com/pub/player/alicechess/games/2026/11'
DEC = 'https://api.chess.com/pub/player/alicechess/games/2026/12'
MONTHS = {
    NOV: [game('AliceChess', 'Bob', '1-0', '1. e4 e5 2. Nf3 Nc6')],
    DEC: [
        game('Carol', 'AliceChess', '0-1', '1. d4 d5 2. c4 e6'),
        game('AliceChess', 'Dave', '1-0', '1. e4 c5', rules='chess960'),
        dict(game('AliceChess', 'Frank', '1-0', '1. e2e4'), initial_setup='4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'),
        game('AliceChess', 'Erin', '1/2-1/2', '1. e4 e5', time_class='bullet'),
    ],
}


def response(status, data=None):
    r = MagicMock()
    r.status_code = status
    r.ok = status == 200
    r.json.return_value = data or {}
    return r


def fake_get(url, **kwargs):
    assert 'User-Agent' in kwargs['headers']
    if url == ARCHIVES:
        return response(200, {'archives': [NOV, DEC]})
    if url in MONTHS:
        return response(200, {'games': MONTHS[url]})
    return response(404)


@patch('game_analyzer.chesscom.requests.get', side_effect=fake_get)
def test_newest_standard_games_first(_get):
    text, name = fetch_games('alicechess', max_games=2)
    assert name == 'AliceChess'                     # spelled as in the games
    assert text.count('[Event ') == 2
    assert 'Dave' not in text                       # Chess960 is skipped
    assert 'Frank' not in text                      # so are games set up from another position
    assert 'Carol' in text and 'Erin' in text       # the 2 newest
    assert 'Bob' not in text


@patch('game_analyzer.chesscom.requests.get', side_effect=fake_get)
def test_time_class_filter(_get):
    text, _ = fetch_games('AliceChess', max_games=10, time_classes=['blitz'])
    assert 'Erin' not in text
    assert 'Bob' in text and 'Carol' in text
    assert text.index('Bob') < text.index('Carol')  # oldest first, like a PGN file


@patch('game_analyzer.chesscom.requests.get', side_effect=fake_get)
def test_unknown_player(_get):
    with pytest.raises(ChessComError, match='no Chess.com player'):
        fetch_games('nobody')


@pytest.fixture
def client():
    user = User.objects.create_user(username='testuser', password='testpass123')
    token = Token.objects.create(user=user)
    c = APIClient()
    c.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')
    return c


@pytest.mark.django_db
@patch('game_analyzer.chesscom.requests.get', side_effect=fake_get)
def test_report_from_chesscom_username(_get, client):
    r = client.post('/api/reports/', {'chesscom_username': 'alicechess', 'time_classes': 'blitz'}, format='multipart')
    assert r.status_code == 200, r.data
    assert r.data['games_created'] == 2
    assert r.data['player_name'] == 'AliceChess'
    report = client.get(f"/api/reports/{r.data['report_id']}/").data
    assert report['report_name'] == 'Chess.com: AliceChess (last 2 games)'
    assert report['all_games_stats']['wins'] == 2


@pytest.mark.django_db
@patch('game_analyzer.chesscom.requests.get', side_effect=fake_get)
def test_report_from_unknown_username(_get, client):
    r = client.post('/api/reports/', {'chesscom_username': 'nobody'}, format='multipart')
    assert r.status_code == 400
    assert 'no Chess.com player' in r.data['detail']


@pytest.mark.django_db
def test_report_needs_a_file_or_a_username(client):
    r = client.post('/api/reports/', {'player_name': 'Alice'}, format='multipart')
    assert r.status_code == 400


STATS = {
    'chess_rapid': {'last': {'rating': 1234}},
    'chess_blitz': {'last': {'rating': 1100}},
    'chess960_daily': {'last': {'rating': 1500}},   # not standard chess: ignored
}


def fake_stats(url, **kwargs):
    if url == 'https://api.chess.com/pub/player/alicechess/stats':
        return response(200, STATS)
    return response(404)


@pytest.mark.django_db
@patch('game_analyzer.chesscom.requests.get', side_effect=fake_stats)
def test_rating_endpoint(_get):
    r = APIClient().get('/api/chesscom-rating/?username=AliceChess')
    assert r.status_code == 200
    assert r.data['ratings'] == {'rapid': 1234, 'blitz': 1100}


@pytest.mark.django_db
@patch('game_analyzer.chesscom.requests.get', side_effect=fake_stats)
def test_rating_endpoint_unknown_player(_get):
    r = APIClient().get('/api/chesscom-rating/?username=nobody')
    assert r.status_code == 400
