"""
Fetch a player's games from Chess.com's public API (no account or key needed).

    https://api.chess.com/pub/player/{username}/games/archives   -> one URL per month
    https://api.chess.com/pub/player/{username}/games/YYYY/MM    -> that month's games, each with its PGN

Months are read newest first until enough games are collected. Only standard chess
is kept (no Chess960, Bughouse, etc.), optionally only some time classes.
"""
import requests

API = 'https://api.chess.com/pub/player'
# Chess.com asks API clients to identify themselves; requests without a User-Agent are refused
HEADERS = {'User-Agent': 'PGN Lens (chess game reports)'}
TIMEOUT = 20

TIME_CLASSES = ('bullet', 'blitz', 'rapid', 'daily')
STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
MAX_GAMES = 1000


class ChessComError(Exception):
    """Something the user should be told: no such player, no games, or Chess.com is down."""


def _get(url):
    try:
        response = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    except requests.RequestException:
        raise ChessComError("Couldn't reach Chess.com. Try again in a minute.")
    return response


def fetch_games(username, max_games=250, time_classes=TIME_CLASSES):
    """
    Returns (pgn_text, player_name): the newest `max_games` standard games, oldest first,
    as one PGN text, and the username spelled as it is in the games' headers.
    """
    username = username.strip()
    if not username:
        raise ChessComError('Enter a Chess.com username.')
    max_games = max(1, min(int(max_games), MAX_GAMES))
    wanted = set(time_classes) & set(TIME_CLASSES) or set(TIME_CLASSES)

    response = _get(f'{API}/{username.lower()}/games/archives')
    if response.status_code == 404:
        raise ChessComError(f'There is no Chess.com player called "{username}".')
    if not response.ok:
        raise ChessComError(f'Chess.com returned an error ({response.status_code}). Try again in a minute.')
    archives = response.json().get('archives', [])

    picked = []   # newest first
    for month_url in reversed(archives):
        month = _get(month_url)
        if not month.ok:
            continue
        games = month.json().get('games', [])
        for game in reversed(games):
            if game.get('rules') != 'chess' or game.get('time_class') not in wanted:
                continue
            # Games set up from another position aren't openings
            setup = game.get('initial_setup')
            if setup and setup.split(' ')[:4] != STARTING_FEN.split(' ')[:4]:
                continue
            if not game.get('pgn'):
                continue
            picked.append(game)
            if len(picked) >= max_games:
                break
        if len(picked) >= max_games:
            break

    if not picked:
        raise ChessComError(f'No {"/".join(sorted(wanted))} games found for "{username}" on Chess.com.')

    picked.reverse()   # oldest first, like a downloaded PGN file
    return '\n\n'.join(g['pgn'].strip() for g in picked) + '\n', _spelling(picked, username)


def _spelling(games, username):
    """The username as the games spell it ("1una5cii", not however it was typed)."""
    target = username.lower()
    for game in games:
        for side in ('white', 'black'):
            name = (game.get(side) or {}).get('username', '')
            if name.lower() == target:
                return name
    return username


def fetch_ratings(username):
    """The player's current rating in each time class they've played, e.g. {'rapid': 1234, 'blitz': 1100}."""
    username = username.strip()
    if not username:
        raise ChessComError('Enter a Chess.com username.')
    response = _get(f'{API}/{username.lower()}/stats')
    if response.status_code == 404:
        raise ChessComError(f'There is no Chess.com player called "{username}".')
    if not response.ok:
        raise ChessComError(f'Chess.com returned an error ({response.status_code}). Try again in a minute.')
    stats = response.json()
    ratings = {}
    for time_class in TIME_CLASSES:
        rating = (stats.get(f'chess_{time_class}') or {}).get('last', {}).get('rating')
        if rating:
            ratings[time_class] = rating
    return ratings
