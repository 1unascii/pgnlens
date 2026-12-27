from rest_framework import serializers
from .models import Game, Report
from .pgn_parser import named_line

class GameSerializer(serializers.ModelSerializer):
    class Meta:
        model = Game
        fields = '__all__'

class GameCardSerializer(serializers.ModelSerializer):
    # A thumbnail of the game: the position one move past its named opening, so games in
    # the same opening don't all show the same board
    preview = serializers.SerializerMethodField()

    class Meta:
        model = Game
        fields = ['id', 'white_player', 'black_player', 'date', 'result',
                  'termination', 'opening_category','opening_line', 'opening_family', 'preview']

    def get_preview(self, game):
        return opening_preview(game.moves)


PREVIEW_SCAN_PLIES = 40   # named openings end well before this

def opening_preview(moves):
    """The position one move after the last named (ECO) position the game reached:
    {"fen": ..., "move": "6. Bg5"}. With no named position, the position after the
    first move; with no moves, the starting position (move "")."""
    import chess
    from .pgn_parser import eco_lookup

    board = chess.Board()
    plies = []
    for pair in moves or []:
        for key in ('white_move', 'black_move'):
            if pair.get(key):
                plies.append(pair[key])

    sans, fens, last_named = [], [board.fen()], 0
    for i, uci in enumerate(plies[:PREVIEW_SCAN_PLIES]):
        try:
            move = chess.Move.from_uci(uci)
            sans.append(board.san(move))
            board.push(move)
        except (ValueError, AssertionError):
            break
        fens.append(board.fen())
        if board.fen() in eco_lookup:
            last_named = i + 1
    # One past the opening (or just the first move), as far as the game went
    shown = min(last_named + 1, len(sans))
    if shown == 0:
        return {'fen': fens[0], 'move': ''}
    number = (shown + 1) // 2
    label = f"{number}. {sans[shown - 1]}" if shown % 2 == 1 else f"{number}... {sans[shown - 1]}"
    return {'fen': fens[shown], 'move': label}

class GameOpeningSerializer(serializers.ModelSerializer):
    """A game's first moves, for matching a report's games against the tutorial lines."""
    OPENING_PLIES = 40

    opening_moves = serializers.SerializerMethodField()
    # The game's opening line ("Scotch Game: Scotch Gambit") and the move that reaches it:
    # a course only counts the game if it teaches the game that far
    opening_variation = serializers.SerializerMethodField()
    opening_ply = serializers.SerializerMethodField()

    class Meta:
        model = Game
        # The opening's names too, for Openings report (tutorial_coverage)
        fields = ['id', 'white_player', 'black_player', 'result', 'opening_moves',
                  'opening_family', 'opening_line', 'opening_category',
                  'opening_variation', 'opening_ply']

    def _named(self, game):
        if not hasattr(game, '_named_line'):
            game._named_line = named_line(self.get_opening_moves(game))
        return game._named_line

    def get_opening_variation(self, game):
        return self._named(game)[0]

    def get_opening_ply(self, game):
        return self._named(game)[1]

    def get_opening_moves(self, game):
        # Moves are stored in pairs ({white_move, black_move}, as UCI); flatten them into plies
        plies = []
        for pair in game.moves or []:
            for key in ('white_move', 'black_move'):
                if pair.get(key):
                    plies.append(pair[key])
            if len(plies) >= self.OPENING_PLIES:
                break
        return plies[:self.OPENING_PLIES]

class ReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = '__all__'

class PGNUploadSerializer(serializers.Serializer):
    player_name = serializers.CharField(required=False)
    report_name = serializers.CharField(required=False)
    file = serializers.FileField(required=False)
    chesscom_username = serializers.CharField(required=False)
    max_games = serializers.IntegerField(required=False)
    time_classes = serializers.CharField(required=False)   # e.g. "blitz,rapid"
