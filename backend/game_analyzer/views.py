from rest_framework import viewsets, status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from collections import defaultdict
from django.conf import settings
import requests
from .models import Game, Report, ReportGame, LiveGame
from .serializers import GameSerializer, GameCardSerializer, GameOpeningSerializer, ReportSerializer, PGNUploadSerializer
from .pgn_parser import parse_pgn
from .chesscom import fetch_games as fetch_chesscom_games, fetch_ratings as fetch_chesscom_ratings, ChessComError
import io
from .stockfish_analyzer import analyze_all_moves
from .opening_network import get_network as get_opening_network
from django.db import transaction
from django.contrib.auth.models import User
from allauth.account.models import EmailConfirmation, EmailAddress
from datetime import timedelta
from django.utils import timezone
import threading
import uuid

GUEST_PREFIX = 'guest-'
GUEST_LIFETIME = timedelta(days=1)

# Only a guest: registered accounts always have an email and a password
def is_guest(user):
    return user.username.startswith(GUEST_PREFIX) and not user.email and not user.has_usable_password()

# Reports made without logging in aren't saved: delete them, and their guests, after a day.
# A guest who has played a live game stays, because the opponent's copy of the game needs them.
def delete_old_guests():
    old = User.objects.filter(username__startswith=GUEST_PREFIX, email='',
                              date_joined__lt=timezone.now() - GUEST_LIFETIME)
    for user in old:
        if not is_guest(user):
            continue
        if user.white_games.exists() or user.black_games.exists():
            user.reports.all().delete()
        else:
            user.delete()

# POST /api/auth/guest/ -> {"key": token, "username": "guest-1a2b3c4d5e"}
# Making a report doesn't need a login, only saving it does: a visitor gets a temporary account
# with no email or password, so their reports and games stay private to them. Ignores any old session cookie or token sent along.
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def create_guest(request):
    delete_old_guests()
    user = User.objects.create_user(username=GUEST_PREFIX + uuid.uuid4().hex[:10])
    return Response({'key': Token.objects.create(user=user).key, 'username': user.username},
                    status=status.HTTP_201_CREATED)

# POST /api/auth/claim-guest/ {"guest_token": ...}
# After logging in: save what was made as a guest to the account, and delete the guest.
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def claim_guest(request):
    token = Token.objects.select_related('user').filter(key=str(request.data.get('guest_token', ''))).first()
    guest = token.user if token else None
    if not guest or guest == request.user or not is_guest(guest):
        return Response({'detail': 'Guest not found.'}, status=status.HTTP_404_NOT_FOUND)
    with transaction.atomic():
        moved = Report.objects.filter(user=guest).update(user=request.user)
        LiveGame.objects.filter(white_player=guest).update(white_player=request.user)
        LiveGame.objects.filter(black_player=guest).update(black_player=request.user)
        guest.delete()
    return Response({'reports_moved': moved})

# The games in this user's own reports (or in one of them). Games are private to the account.
def games_for(user, report_id=None):
    links = ReportGame.objects.filter(report__user=user)
    if report_id:
        links = links.filter(report_id=report_id)
    # A subquery, not a join, so a game in two of the user's reports comes back once
    return Game.objects.filter(id__in=links.values('game_id'))

# GET /api/games/       — list your games (?report=1 for one report's)
# GET /api/games/1/     — get one game
class GameViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Game.objects.all()
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        """Use GameCardSerializer when filtering by report (card display),
        GameSerializer for individual game detail (move replay), and
        GameOpeningSerializer (first moves only) for ?report=X&opening=1."""
        if self.request.query_params.get('report') and self.request.query_params.get('opening'):
            return GameOpeningSerializer
        if self.request.query_params.get('report'):
            return GameCardSerializer
        return GameSerializer

    def get_queryset(self):
        return games_for(self.request.user, self.request.query_params.get('report'))

def _get_outcome(game, player_name):
    if game.white_player == player_name:
        if game.result == "1-0":
            return "win"
        elif game.result == "0-1":
            return "loss"
        else:
            return "draw"
    elif game.black_player == player_name:
        if game.result == "0-1":
            return "win"
        elif game.result == "1-0":
            return "loss"
        else:
            return "draw"
    return None

def _add_win_rates(stats_dict):
    for stats in stats_dict.values():
        stats["win_rate"] = round(stats["wins"] / stats["total"] * 100, 1) if stats["total"] > 0 else 0.0

def build_stats_by_player_color(games, player_name):
    """Compute all report stats from a list of games."""
    opening_category_stats = defaultdict(lambda: {"wins": 0, "losses": 0, "draws": 0, "total": 0})
    opening_family_stats = defaultdict(lambda: {"wins": 0, "losses": 0, "draws": 0, "total": 0})
    opening_line_stats = defaultdict(lambda: {"wins": 0, "losses": 0, "draws": 0, "total": 0})
    wins = 0
    losses = 0
    draws = 0
    family_to_lines = defaultdict(set)

    for game in games:
        outcome = _get_outcome(game, player_name)
        if not outcome:
            continue

        if outcome == "win":
            wins += 1
        elif outcome == "loss":
            losses += 1
        else:
            draws += 1

        category = game.opening_category or "Unknown"
        family = game.opening_family or "Unknown"
        line = game.opening_line or "Unknown"
        if outcome == "win":
            outcome_key = "wins"
        elif outcome == "loss":
            outcome_key = "losses"
        else:
            outcome_key = "draws"

        opening_category_stats[category]["total"] += 1
        opening_category_stats[category][outcome_key] += 1
        opening_family_stats[family]["total"] += 1
        opening_family_stats[family][outcome_key] += 1
        opening_line_stats[line]["total"] += 1
        opening_line_stats[line][outcome_key] += 1
        family_to_lines[family].add(line)

    total_games = len(games)

    _add_win_rates(opening_category_stats)
    _add_win_rates(opening_family_stats)
    _add_win_rates(opening_line_stats)

    return {
        "total_games": total_games,
        "wins": wins,
        "losses": losses,
        "draws": draws,
        "win_rate": round(wins / total_games * 100, 1) if total_games > 0 else 0.0,
        "opening_category_count": len(opening_category_stats),
        "opening_family_count": len(opening_family_stats),
        "opening_line_count": len(opening_line_stats),
        "opening_category_stats": dict(opening_category_stats),
        "opening_family_stats": dict(opening_family_stats),
        "opening_line_stats": dict(opening_line_stats),
        "family_to_lines": {family: list(lines) for family, lines in family_to_lines.items()},
    }

# GET /api/reports/      — list all reports
# GET /api/reports/1/    — get one report
# POST /api/reports/     — upload a PGN file to create a report (the only way to create one)
# DELETE /api/reports/1/  — delete a report
class ReportViewSet(viewsets.ModelViewSet):
    queryset = Report.objects.all()
    serializer_class = ReportSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]  # Django REST Framework (DRF) file upload parser (not related to pgn_parser)

    def get_queryset(self):
        return Report.objects.filter(user=self.request.user)

    # When CREATEING A REPORT, use the PGN Upload Serializer!!!
    def get_serializer_class(self):
        # Use PGNUploadSerializer for POST (file upload), ReportSerializer for everything else.
        if self.action == 'create':
            return PGNUploadSerializer
        return ReportSerializer

    def create(self, request):
        # Override create to handle PGN file upload instead of normal JSON create.
        # Wrapped in a transaction so if validation fails, all games are rolled back
        # automatically — no orphan games left in the database.
        # Either an uploaded PGN file, or a Chess.com username to fetch the games for
        file = request.FILES.get('file')
        chesscom_username = request.data.get('chesscom_username', '').strip()
        player_name = request.data.get('player_name', '').strip()
        default_name = file.name if file else ''

        if not file:
            if not chesscom_username:
                return Response({'detail': 'Upload a PGN file or enter a Chess.com username.'},
                                status=status.HTTP_400_BAD_REQUEST)
            try:
                max_games = int(request.data.get('max_games', 250))
            except (TypeError, ValueError):
                max_games = 250
            time_classes = [t for t in request.data.get('time_classes', '').split(',') if t]
            try:
                pgn_text, player_name = fetch_chesscom_games(chesscom_username, max_games, time_classes)
            except ChessComError as e:
                return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)
            file = io.BytesIO(pgn_text.encode('utf-8'))
            count = pgn_text.count('[Event ')
            default_name = f'Chess.com: {player_name} (last {count} games)'

        try:
            with transaction.atomic():
                games = parse_pgn(file)

                if not player_name:
                    raise ValueError('Player name is required.')

                player_in_all_games = all(
                    game.white_player == player_name
                    or game.black_player == player_name
                    for game in games
                )

                if not player_in_all_games:
                    raise ValueError(f'Invalid player name: "{player_name}".')
        except ValueError as e:
            return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        # If the player name is found in the games, create the report.
        # Use provided report name, or fall back to the uploaded filename
        report_name = request.data.get('report_name', '').strip() or default_name
        report = Report.objects.create(
            report_name=report_name,
            user=request.user,
            player_name=player_name,
        )

        white_games = []
        black_games = []

        for game in games:
            outcome = _get_outcome(game, player_name) or "error: player not found"
            if game.white_player == player_name:
                white_games.append(game)
            elif game.black_player == player_name:
                black_games.append(game)

            ReportGame.objects.create(report=report, game=game, outcome=outcome)

        report.all_games_stats = build_stats_by_player_color(games, player_name)
        report.player_is_white_stats = build_stats_by_player_color(white_games, player_name)
        report.player_is_black_stats = build_stats_by_player_color(black_games, player_name)
        report.save()

        for game in games:
            game.report = report
            game.save()

        return Response({
            'report_id': report.id,
            'games_created': len(games),
            'player_name': player_name,
        })

@api_view(['POST'])
@permission_classes([AllowAny])
def verify_email(request):
    """Verify an email address using the confirmation key."""

    key = request.data.get('key')
    if not key:
        return Response({'detail': 'Key is required.'}, status=status.HTTP_400_BAD_REQUEST)

    confirmation = EmailConfirmation.objects.filter(key=key).first()
    if not confirmation:
        return Response({'detail': 'Invalid or expired key.'}, status=status.HTTP_404_NOT_FOUND)

    if confirmation.sent and confirmation.key_expired():
        return Response({'detail': 'Invalid or expired key.'}, status=status.HTTP_404_NOT_FOUND)

    confirmation.confirm(request)
    return Response({'detail': 'Email verified successfully.'}, status=status.HTTP_200_OK)

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def analyze_game(request, game_id):
    """Analyze all moves in a game at the requested depth.
    Depths <= 15 run synchronously (fast, frontend waits for results).
    Depth > 15 runs in a background thread (slow, frontend polls for results)."""
    try:
        game = games_for(request.user).get(id=game_id)
    except Game.DoesNotExist:
        return Response({'detail': 'Game not found.'}, status=status.HTTP_404_NOT_FOUND)

    depth = request.query_params.get('depth')
    nodes = request.query_params.get('nodes')

    if nodes:
        # Node-limited deep pass — background thread, frontend polls for results
        def run_node_analysis(game_id, nodes):
            from django.db import connection
            connection.close()
            game = Game.objects.get(id=game_id)
            analyze_all_moves(game, nodes=int(nodes), final_pass=True)

        thread = threading.Thread(target=run_node_analysis, args=(game_id, int(nodes)))
        thread.daemon = True
        thread.start()
        return Response({ 'game_id': game.id, 'moves': game.moves })
    else:
        # Depth-limited pass — synchronous
        analyze_all_moves(game, depth=int(depth or 8))
        return Response({ 'game_id': game.id, 'moves': game.moves })

# LIVE GAME VIEWS
@api_view(['POST'])
def create_live_game(request):
    """Create a new live game. Returns the game ID for sharing."""
    time_control = request.data.get('time_control', 600)
    time_mode = request.data.get('time_mode', 'total')
    game = LiveGame.objects.create(
        white_player=request.user,
        time_control=time_control,
        time_mode=time_mode,
    )
    return Response({
        'game_id': str(game.id),
        'join_url': f'/play/{game.id}',
    })


@api_view(['GET'])
def live_game_state(request, game_id):
    """Get the current state of a live game."""
    try:
        game = LiveGame.objects.get(id=game_id)
    except LiveGame.DoesNotExist:
        return Response({'detail': 'Game not found.'}, status=404)
    return Response({
        'game_id': str(game.id),
        'fen': game.fen,
        'moves': game.moves,
        'status': game.status,
        'result': game.result,
        'white': game.white_player.username,
        'black': game.black_player.username if game.black_player else None,
        'time_control': game.time_control,
    })

@api_view(['POST'])
@permission_classes([AllowAny])
def resend_verification_for_username(request):
    """Look up a user by username or email, resend verification email,
    and return a masked version of their email address."""

    username = request.data.get('username')
    email = request.data.get('email')
    if not username and not email:
        return Response(
            {'detail': 'Username or email is required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        if username:
            user = User.objects.get(username=username)
        else:
            user = User.objects.get(email=email)
    except User.DoesNotExist:
        # Don't reveal whether the user exists
        return Response({'detail': 'ok', 'masked_email': ''})
    if not user.email:   # a guest
        return Response({'detail': 'ok', 'masked_email': ''})

    email_obj = EmailAddress.objects.filter(
        user=user, verified=False
    ).first()
    if email_obj:
        # Create a fresh confirmation key and send it.
        # send_confirmation() may skip sending if an unexpired
        # key already exists, so we create a new one explicitly.
        confirmation = EmailConfirmation.create(email_obj)
        confirmation.save()
        confirmation.send(request)

    # Mask the email: j****e@gmail.com
    email = user.email
    local, domain = email.split('@')
    if len(local) <= 2:
        masked_local = local[0] + '*' * (len(local) - 1)
    else:
        masked_local = (
            local[0]
            + '*' * (len(local) - 2)
            + local[-1]
        )
    masked_email = f'{masked_local}@{domain}'

    return Response({
        'detail': 'ok',
        'masked_email': masked_email,
    })


@api_view(['GET'])
@permission_classes([AllowAny])
def chesscom_rating(request):
    """A Chess.com player's current ratings, for setting the practice engine's strength.
    GET /api/chesscom-rating/?username=X -> {"username": "X", "ratings": {"rapid": 1234, ...}}"""
    username = request.query_params.get('username', '')
    try:
        ratings = fetch_chesscom_ratings(username)
    except ChessComError as e:
        return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    return Response({'username': username.strip(), 'ratings': ratings})

@api_view(['GET'])
@permission_classes([AllowAny])
def lichess_explorer(request):
    """Proxy requests to the Lichess Opening Explorer API.
    The browser sends an Origin header that Lichess rejects for
    unknown domains. This endpoint forwards the request from the
    server (no Origin header) and returns the result."""
    fen = request.query_params.get('fen', '')
    ratings = request.query_params.get('ratings', '1600,1800,2000')
    speeds = request.query_params.get('speeds', 'blitz,rapid')

    headers = {}
    if hasattr(settings, 'LICHESS_TOKEN') and settings.LICHESS_TOKEN:
        headers['Authorization'] = f'Bearer {settings.LICHESS_TOKEN}'

    response = requests.get(
        'https://explorer.lichess.ovh/lichess',
        params={'fen': fen, 'ratings': ratings, 'speeds': speeds},
        headers=headers,
    )

    if not response.ok:
        # Lichess returned an error (rate limit, block, etc.)
        # Return empty data so the frontend falls back to Stockfish
        print(f"Lichess explorer returned {response.status_code}: {response.text[:200]}")
        return Response({'moves': [], 'opening': None})

    return Response(response.json())

@api_view(['GET'])
@permission_classes([AllowAny])
def opening_network(request):
    """Look up one position in the opening network and return it with
    its neighbors grouped by relation type: parents, children, siblings,
    transpositions and theme links (same sacrifice / same idea).

    Find the position with one of:
        ?name=Scotch Gambit
        ?moves=1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Bc4
        ?fen=<FEN>  (move counters are ignored)
    With no parameters it returns the starting position.
    """
    network = get_opening_network()
    name = request.query_params.get('name', '').strip()
    moves = request.query_params.get('moves', '').strip()
    fen = request.query_params.get('fen', '').strip()

    other_matches = []
    if name:
        keys = network.search_names(name)
        if not keys:
            return Response({'detail': f'No opening named "{name}"'}, status=status.HTTP_404_NOT_FOUND)
        key = keys[0]
        # Let the caller pick a different match if the first isn't it
        other_matches = [network.summary(k) for k in keys[1:11]]
    elif moves:
        key = network.key_for_moves(moves)
    elif fen:
        key = network.key_for_fen(fen)
    else:
        key = network.key_for_moves('')

    if key is None:
        return Response({'detail': 'Position is not in the opening network'}, status=status.HTTP_404_NOT_FOUND)

    data = network.describe(key)
    data['other_matches'] = other_matches
    return Response(data)
