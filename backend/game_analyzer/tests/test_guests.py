import os
from datetime import timedelta
import pytest
from django.utils import timezone
from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient
from game_analyzer.models import LiveGame, Report

PGN = os.path.join(os.path.dirname(__file__), 'fixtures', 'test.pgn')

pytestmark = pytest.mark.django_db


def client_for(key):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f'Token {key}')
    return client


def new_guest():
    response = APIClient().post('/api/auth/guest/')
    assert response.status_code == 201
    return response.data['key'], client_for(response.data['key'])


def make_report(client):
    with open(PGN, 'rb') as f:
        response = client.post('/api/reports/', {'file': f, 'player_name': 'Alice'}, format='multipart')
    assert response.status_code == 200
    return response.data['report_id']


@pytest.fixture
def account():
    user = User.objects.create_user('someone', 'someone@test.com', 'testpass123')
    return user, client_for(Token.objects.create(user=user).key)


def test_guest_can_make_a_report_and_open_its_games():
    _, guest = new_guest()
    report_id = make_report(guest)
    assert guest.get(f'/api/reports/{report_id}/').status_code == 200
    games = guest.get(f'/api/games/?report={report_id}').data
    assert games
    assert guest.get(f"/api/games/{games[0]['id']}/").status_code == 200


def test_guests_cannot_see_each_other():
    _, first = new_guest()
    _, second = new_guest()
    report_id = make_report(first)
    assert second.get('/api/reports/').data == []
    assert second.get('/api/games/').data == []
    assert second.get(f'/api/reports/{report_id}/').status_code == 404


def test_a_stale_token_does_not_stop_a_new_guest():
    assert client_for('nonsense').post('/api/auth/guest/').status_code == 201


def test_guest_can_create_a_live_game():
    _, guest = new_guest()
    assert guest.post('/api/live-games/', {}, format='json').status_code == 200


def test_claim_moves_everything_and_deletes_the_guest(account):
    user, client = account
    key, guest = new_guest()
    report_id = make_report(guest)
    live_id = guest.post('/api/live-games/', {}, format='json').data['game_id']

    response = client.post('/api/auth/claim-guest/', {'guest_token': key}, format='json')

    assert response.data == {'reports_moved': 1}
    assert Report.objects.get(id=report_id).user == user
    assert LiveGame.objects.get(id=live_id).white_player == user
    assert client.get(f'/api/games/?report={report_id}').data
    assert not User.objects.filter(username__startswith='guest-').exists()


def test_claim_never_takes_a_real_account(account):
    _, client = account
    victim = User.objects.create_user('guest-real', 'victim@test.com', 'testpass123')
    key = Token.objects.create(user=victim).key
    assert client.post('/api/auth/claim-guest/', {'guest_token': key}, format='json').status_code == 404
    assert User.objects.filter(id=victim.id).exists()


def test_old_guest_reports_are_deleted_but_saved_ones_stay(account):
    user, client = account
    kept = make_report(client)
    key, old = new_guest()
    make_report(old)
    _, player = new_guest()
    make_report(player)
    live_id = player.post('/api/live-games/', {}, format='json').data['game_id']
    User.objects.update(date_joined=timezone.now() - timedelta(days=2))
    _, recent = new_guest()
    recent_report = make_report(recent)
    new_guest()

    assert set(Report.objects.values_list('id', flat=True)) == {kept, recent_report}
    assert not Token.objects.filter(key=key).exists()
    assert User.objects.filter(id=user.id).exists()
    assert LiveGame.objects.filter(id=live_id).exists()


def test_claim_needs_a_login():
    key, _ = new_guest()
    assert APIClient().post('/api/auth/claim-guest/', {'guest_token': key}, format='json').status_code == 401


def test_resend_verification_for_a_guest_does_not_crash():
    new_guest()
    username = User.objects.get(username__startswith='guest-').username
    response = APIClient().post('/api/auth/resend-verification/', {'username': username}, format='json')
    assert response.status_code == 200
