"""Tests for the opening network (game_analyzer/opening_network.py).

The graph tests build the network straight from the ECO data so they
don't depend on a stale eco/opening_network.json. Building takes a few
seconds, so it happens once per module.
"""

import pytest
from rest_framework.test import APIClient

from game_analyzer.opening_network import (
    OpeningNetwork,
    build_network,
    detect_themes,
    format_moves,
    parse_moves,
)

SCOTCH_GAMBIT = '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Bc4'
TWO_KNIGHTS = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6'
RUY_LOPEZ = '1. e4 e5 2. Nf3 Nc6 3. Bb5'
ITALIAN = '1. e4 e5 2. Nf3 Nc6 3. Bc4'
SCOTCH = '1. e4 e5 2. Nf3 Nc6 3. d4'
SMITH_MORRA = '1. e4 c5 2. d4 cxd4 3. c3'
DANISH = '1. e4 e5 2. d4 exd4 3. c3'
GORING = '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. c3'
JEROME = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Bxf7+'


@pytest.fixture(scope='module')
def network():
    return OpeningNetwork(build_network())


def themes_at(network, moves, theme_id):
    key = network.key_for_moves(moves)
    return [hit for hit in network.nodes[key]['themes'] if hit['theme'] == theme_id]


# -- helpers --------------------------------------------------------------

def test_parse_moves_handles_both_number_styles():
    assert parse_moves('1. e4 e5 2. Nf3') == ['e4', 'e5', 'Nf3']
    assert parse_moves('1.e4 e5 2.Nf3 Nc6 3...a6') == ['e4', 'e5', 'Nf3', 'Nc6', 'a6']


def test_format_moves_starting_on_black():
    assert format_moves(['Nf6', 'e5'], start_ply=7) == '4...Nf6 5. e5'


# -- tree / siblings ------------------------------------------------------

def test_ruy_italian_scotch_are_siblings(network):
    ruy = network.key_for_moves(RUY_LOPEZ)
    siblings = network.siblings(ruy)
    assert network.key_for_moves(ITALIAN) in siblings
    assert network.key_for_moves(SCOTCH) in siblings


def test_jerome_is_child_of_giuoco_piano(network):
    jerome = network.key_for_moves(JEROME)
    giuoco = network.key_for_moves('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5')
    assert giuoco in network.nodes[jerome]['parents']


# -- transpositions -------------------------------------------------------

def test_scotch_gambit_nf6_is_the_two_knights_position(network):
    via_scotch = network.key_for_moves(SCOTCH_GAMBIT + ' Nf6')
    via_two_knights = network.key_for_moves(TWO_KNIGHTS + ' 4. d4 exd4')
    assert via_scotch is not None
    assert via_scotch == via_two_knights
    # Both move orders are real edges in the graph
    assert len(network.nodes[via_scotch]['parents']) >= 2


def test_scotch_gambit_reports_the_transposition(network):
    data = network.describe(network.key_for_moves(SCOTCH_GAMBIT))
    transposing = {child['move'] for child in data['transpositions']['children_that_transpose']}
    assert 'Nf6' in transposing
    # 4...Bc5 meets the Italian move order (curated extra line)
    assert 'Bc5' in transposing


def test_smith_morra_declined_transposes_to_alapin(network):
    morra = network.key_for_moves(SMITH_MORRA + ' Nf6')
    alapin = network.key_for_moves('1. e4 c5 2. c3 Nf6 3. d4 cxd4')
    assert morra == alapin


# -- themes ---------------------------------------------------------------

def test_jerome_is_in_f7_family(network):
    hits = themes_at(network, JEROME, 'f7_sacrifice')
    assert hits and hits[0]['via'] == 'B' and hits[0]['side'] == 'white'


def test_fried_liver_and_traxler_are_in_f7_family(network):
    fried_liver = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7'
    assert themes_at(network, fried_liver, 'f7_sacrifice')[0]['via'] == 'N'
    traxler = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 Bc5 5. Nxf7 Bxf2+'
    black_hits = [h for h in themes_at(network, traxler, 'f7_sacrifice') if h['side'] == 'black']
    assert black_hits and black_hits[0]['via'] == 'B'


D_PAWN_FAMILY = 'white d-pawn, lost on d4'


def test_four_d_pawn_gambits_share_one_family(network):
    for moves in (SMITH_MORRA, DANISH, GORING, SCOTCH_GAMBIT):
        hits = themes_at(network, moves, 'pawn_gambit')
        assert hits, moves
        assert hits[0]['family'] == D_PAWN_FAMILY, moves


def test_scotch_gambit_is_a_different_sub_group(network):
    for moves in (SMITH_MORRA, DANISH, GORING):
        assert themes_at(network, moves, 'pawn_gambit')[0]['via'] == 'c3'
    assert themes_at(network, SCOTCH_GAMBIT, 'pawn_gambit')[0]['via'] == 'Bc4'


def test_capturing_piece_is_recorded(network):
    assert themes_at(network, SMITH_MORRA, 'pawn_gambit')[0]['captured_by'] == 'cxd4'
    assert themes_at(network, DANISH, 'pawn_gambit')[0]['captured_by'] == 'exd4'


def test_api_returns_family_with_sub_groups(network):
    data = network.describe(network.key_for_moves(SMITH_MORRA))
    link = next(link for link in data['themes'] if link['theme'] == 'pawn_gambit')
    assert link['family'] == D_PAWN_FAMILY
    first = link['subgroups'][0]
    assert first['via'] == 'c3' and first['same_as_this']
    same_move = {m['key'] for m in first['members']}
    assert network.key_for_moves(DANISH) in same_move
    assert network.key_for_moves(GORING) in same_move
    danish = next(m for m in first['members'] if m['key'] == network.key_for_moves(DANISH))
    assert danish['label'] == 'Danish Gambit'   # name is not overwritten
    assert danish['outcome'] in ('gambit', 'temporary', 'tactic', 'unclear')
    bc4 = next(group for group in link['subgroups'] if group['via'] == 'Bc4')
    assert network.key_for_moves(SCOTCH_GAMBIT) in {m['key'] for m in bc4['members']}


def test_black_gambits_get_families_too(network):
    budapest = themes_at(network, '1. d4 Nf6 2. c4 e5 3. dxe5 Ng4', 'pawn_gambit')
    englund = themes_at(network, '1. d4 e5 2. dxe5 Nc6', 'pawn_gambit')
    assert budapest[0]['family'] == englund[0]['family'] == 'black e-pawn, lost on e5'


def test_scotch_recapture_is_not_a_gambit(network):
    assert not themes_at(network, SCOTCH + ' exd4 4. Nxd4', 'pawn_gambit')


def test_plain_trade_is_not_a_sacrifice():
    # 1.e4 d5 2.exd5 Qxd5 3.Nc3: White took first, so losing e-pawn is a trade
    hits = detect_themes(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'])
    assert not [h for h in hits if h['theme'] == 'pawn_gambit']


def test_giving_back_a_won_pawn_is_not_a_sacrifice(network):
    # Petrov 3.Nxe5 d6 4.Nf3 Nxe4 5.d4: material is just level again
    classical = '1. e4 e5 2. Nf3 Nf6 3. Nxe5 d6 4. Nf3 Nxe4 5. d4'
    assert not themes_at(network, classical, 'pawn_gambit')


# -- outcome labels -------------------------------------------------------

def test_traxler_knight_capture_is_a_tactic(network):
    traxler = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 Bc5 5. Nxf7'
    hits = [h for h in themes_at(network, traxler, 'f7_sacrifice') if h['side'] == 'white']
    assert hits[0]['label'] == 'tactic'


def test_jerome_is_a_gambit(network):
    assert themes_at(network, JEROME, 'f7_sacrifice')[0]['label'] == 'gambit'


def test_budapest_is_temporary(network):
    # 1.d4 Nf6 2.c4 e5 3.dxe5 Ng4: Black gets the pawn back (...Nxe5)
    hit = themes_at(network, '1. d4 Nf6 2. c4 e5 3. dxe5 Ng4', 'pawn_gambit')[0]
    assert hit['label'] == 'temporary'
    assert hit['regain_plies'] == 2


def test_quick_regain_is_labeled_temporary():
    # 1.e4 d5 2.exd5 Nf6 3.d4 Nxd5: Black is back to even 2 plies later
    hits = [h for h in detect_themes(['e4', 'd5', 'exd5', 'Nf6', 'd4', 'Nxd5', 'Nf3', 'g6'])
            if h['theme'] == 'pawn_gambit']
    assert hits[0]['label'] == 'temporary'
    assert hits[0]['regain_plies'] == 2


def test_line_that_stops_on_the_gambit_is_unclear():
    hits = detect_themes(['e4', 'e5', 'd4', 'exd4', 'c3'])
    assert hits[0]['label'] == 'unclear'


def test_jerome_inherits_theme_after_kxf7(network):
    data = network.describe(network.key_for_moves(JEROME + ' Kxf7'))
    inherited = [link for link in data['themes'] if link['theme'] == 'f7_sacrifice']
    assert inherited and inherited[0]['inherited']


def test_curated_bridge_theme(network):
    assert themes_at(network, SCOTCH_GAMBIT, 'bc4_gambit_bishop')
    assert themes_at(network, '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4', 'bc4_gambit_bishop')


# -- name search ----------------------------------------------------------

def test_search_names(network):
    assert network.search_names('Scotch Gambit')[0] == network.key_for_moves(SCOTCH_GAMBIT)
    assert network.search_names('Ruy Lopez')[0] == network.key_for_moves(RUY_LOPEZ)
    assert network.search_names('Jerome Gambit')[0] == network.key_for_moves(JEROME)
    assert network.search_names('smith-morra gambit')[0] == network.key_for_moves(SMITH_MORRA)


# -- API ------------------------------------------------------------------

@pytest.mark.django_db
def test_api_by_name():
    response = APIClient().get('/api/opening-network/', {'name': 'Scotch Gambit'})
    assert response.status_code == 200
    data = response.json()
    assert data['node']['moves'] == SCOTCH_GAMBIT
    assert data['node']['fen'].startswith('r1bqkbnr/pppp1ppp/2n5/8/2BpP3/5N2/PPP2PPP/RNBQK2R b KQkq')
    for section in ('parents', 'children', 'siblings', 'transpositions', 'themes'):
        assert section in data


@pytest.mark.django_db
def test_api_start_position_and_unknown():
    client = APIClient()
    start = client.get('/api/opening-network/').json()
    assert any(child['move'] == 'e4' for child in start['children'])
    assert client.get('/api/opening-network/', {'name': 'Not An Opening Xyz'}).status_code == 404
