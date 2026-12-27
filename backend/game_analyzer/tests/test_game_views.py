import os
import pytest
from rest_framework.test import APIClient
from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token


FIXTURE_DIR = os.path.join(
    os.path.dirname(__file__), 'fixtures'
)


@pytest.fixture
def authenticated_client():
    user = User.objects.create_user(
        username='testuser',
        password='testpass123',
    )
    token = Token.objects.create(user=user)
    client = APIClient()
    client.credentials(
        HTTP_AUTHORIZATION=f'Token {token.key}'
    )
    return client


@pytest.fixture
def report_with_games(authenticated_client):
    """Create a report by uploading a PGN file."""
    pgn_path = os.path.join(FIXTURE_DIR, 'test.pgn')
    with open(pgn_path, 'rb') as pgn_file:
        response = authenticated_client.post(
            '/api/reports/',
            {
                'file': pgn_file,
                'player_name': 'Alice',
            },
            format='multipart',
        )
    return response.data['report_id']


@pytest.mark.django_db
def test_list_all_games(report_with_games):
    client = APIClient()
    response = client.get('/api/games/')
    assert response.status_code == 200
    assert len(response.data) > 0


@pytest.mark.django_db
def test_filter_games_by_report(
    authenticated_client, report_with_games
):
    client = APIClient()
    response = client.get(
        f'/api/games/?report={report_with_games}'
    )
    assert response.status_code == 200
    assert len(response.data) > 0
    # GameCardSerializer should NOT include 'moves'
    assert 'moves' not in response.data[0]


@pytest.mark.django_db
def test_game_detail_includes_moves(
    authenticated_client, report_with_games
):
    client = APIClient()
    # Get list first to find a game ID
    list_response = client.get('/api/games/')
    game_id = list_response.data[0]['id']

    response = client.get(f'/api/games/{game_id}/')
    assert response.status_code == 200
    # GameSerializer should include 'moves'
    assert 'moves' in response.data


@pytest.mark.django_db
def test_filter_by_nonexistent_report():
    client = APIClient()
    response = client.get('/api/games/?report=99999')
    assert response.status_code == 200
    assert len(response.data) == 0

@pytest.mark.django_db
def test_opening_moves_for_tutorial_matching(
    authenticated_client, report_with_games
):
    client = APIClient()
    response = client.get(
        f'/api/games/?report={report_with_games}&opening=1'
    )
    assert response.status_code == 200
    game = response.data[0]
    # Just the first moves, flattened into plies (UCI), not the full analysis
    assert 'moves' not in game
    assert game['opening_moves'] == [
        'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'
    ]
    assert game['white_player'] == 'Alice'
    assert game['result'] == '1-0'
    # and the opening's names, for the openings that have no course yet
    assert game['opening_family'] == 'Ruy Lopez'
    assert game['opening_category'] == 'Open Game'
    assert game['opening_line'].startswith('Ruy Lopez')
    # its opening line (up to the first comma) and the move that reaches it: 3...a6
    assert game['opening_variation'] == 'Ruy Lopez: Morphy Defense'
    assert game['opening_ply'] == 6


def test_named_line_is_the_line_its_own_moves_reach():
    from game_analyzer.pgn_parser import named_line
    # 3...exd4 4.Bc4 is the Scotch Gambit, its own line, reached on move 7 (4.Bc4)
    line, ply = named_line(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4', 'e5d4', 'f1c4'])
    assert 'Scotch Gambit' in line and ',' not in line
    assert ply == 7
    assert named_line([]) == ('', 0)


def test_named_line_keeps_the_deepest_name():
    from game_analyzer.pgn_parser import named_line
    # 1.e4 e5 2.Qh5 Nf6 3.Qxe5+ is named "King's Pawn Game, Wayward Queen Attack, Kiddie
    # Countergambit", which cuts to plain "King's Pawn Game". The game already reached the
    # Wayward Queen Attack on move 3, so that's its line, not the broader name.
    assert named_line(['e2e4', 'e7e5', 'd1h5', 'g8f6', 'h5e5']) == ("King's Pawn Game: Wayward Queen Attack", 3)


def test_named_line_treats_two_spellings_as_one_line():
    from game_analyzer.pgn_parser import named_line, same_line_key
    assert same_line_key('Scotch Game: Göring Gambit') == same_line_key('Scotch: Goring Gambit')
    assert same_line_key("Petrov's Defense: Stafford Gambit") == same_line_key("Petrov's Defence: Stafford Gambit")
    assert same_line_key('Scotch Game: Göring Gambit') != same_line_key('Scotch Game: Scotch Gambit')
    # 4.c3 is named "Scotch Game: Göring Gambit"; 4...dxc3 is an older "Scotch: Goring Gambit"
    # name. Same line, so it keeps the first spelling and ply.
    assert named_line(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4', 'e5d4', 'c2c3', 'd4c3']) == ('Scotch Game: Göring Gambit', 7)


@pytest.mark.django_db
def test_game_cards_have_a_preview_past_the_opening(
    authenticated_client, report_with_games
):
    # The fixture game is 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6: the Ruy Lopez: Morphy Defense is
    # named after 3...a6, the game's last move, so the preview is that position
    client = APIClient()
    response = client.get(f'/api/games/?report={report_with_games}')
    preview = response.data[0]['preview']
    assert preview['move'] == '3... a6'
    assert preview['fen'].startswith('r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w')


def test_preview_is_one_move_past_the_named_opening():
    from game_analyzer.serializers import opening_preview
    moves = [
        {'white_move': 'e2e4', 'black_move': 'e7e5'},
        {'white_move': 'g1f3', 'black_move': 'b8c6'},
        {'white_move': 'f1b5', 'black_move': 'a7a6'},
        {'white_move': 'b5a4', 'black_move': 'g8f6'},
        {'white_move': 'e1g1', 'black_move': 'f8e7'},
        {'white_move': 'h2h3', 'black_move': 'h7h6'},   # 6.h3 h6: past every named line
        {'white_move': 'a2a3', 'black_move': 'a6a5'},
    ]
    preview = opening_preview(moves)
    # The last named position comes before move 6; the preview is the move after it
    assert preview['move'] == '6. h3'   # the Closed Ruy Lopez is named after 5...Be7
    assert opening_preview([])['move'] == ''
