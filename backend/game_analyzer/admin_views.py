"""Admin pages that aren't a model's change list."""
from urllib.parse import urlencode

from django.contrib import admin
from django.template.response import TemplateResponse

from .tutorial_coverage import all_player_games, load_courses, uncovered_openings, uci_to_san

SIDE_CHOICES = [('all', 'Both'), ('white', 'White'), ('black', 'Black')]


def _moves_text(sans):
    return ' '.join(f'{i // 2 + 1}.{san}' if i % 2 == 0 else san for i, san in enumerate(sans))


def openings_report_view(request):
    """Openings report, from every user's games (see tutorial_coverage)."""
    side = request.GET.get('side', 'all')
    if side not in dict(SIDE_CHOICES):
        side = 'all'
    games = all_player_games()
    openings = uncovered_openings(load_courses(), games)
    uncovered = sum(o['games'] for o in openings)
    if side != 'all':
        openings = [o for o in openings if o['side'] == side]
    for o in openings:
        sans = uci_to_san(o['moves'])
        o['moves_text'] = _moves_text(sans)
        params = {'side': o['side'], 'title': o['opening']}
        if sans:
            params = {'moves': ' '.join(sans), **params}
        o['practice_url'] = '/practice/position?' + urlencode(params)
    context = {
        **admin.site.each_context(request),
        'title': 'Openings report',
        'openings': openings,
        'side': side,
        'side_choices': SIDE_CHOICES,
        'total_games': len(games),
        'total_players': len({g['player'] for g in games}),
        'uncovered_games': uncovered,
    }
    return TemplateResponse(request, 'admin/openings_report.html', context)
