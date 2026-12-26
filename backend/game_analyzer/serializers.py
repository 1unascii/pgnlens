from rest_framework import serializers
from .models import Game, Report

class GameSerializer(serializers.ModelSerializer):
    class Meta:
        model = Game
        fields = '__all__'

class GameCardSerializer(serializers.ModelSerializer):
    class Meta:
        model = Game
        fields = ['id', 'white_player', 'black_player', 'date', 'result',
                  'termination', 'opening_category','opening_line', 'opening_family']        

class GameOpeningSerializer(serializers.ModelSerializer):
    """A game's first moves, for matching a report's games against the tutorial lines."""
    OPENING_PLIES = 40

    opening_moves = serializers.SerializerMethodField()

    class Meta:
        model = Game
        fields = ['id', 'white_player', 'black_player', 'result', 'opening_moves']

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
    file = serializers.FileField()