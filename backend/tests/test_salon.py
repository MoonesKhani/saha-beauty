import hashlib
import time
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app import salon
from backend.app.cli import upgrade_database
from backend.app.config import Settings
from backend.app.customer_auth import COOKIE
from backend.app.main import create_app
from backend.app.models import Customer, CustomerSession

AUTH = {'Authorization': 'Bearer ' + 't'*40}
PHONE = '09123456789'


@pytest.fixture
def client(tmp_path):
    url = f'sqlite:///{tmp_path}/test.db'
    upgrade_database(url)
    settings = Settings(database_url=url, admin_api_token='t'*40, otp_enabled=True,
                        gallery_upload_dir=tmp_path/'media')
    with TestClient(create_app(settings), base_url='https://testserver') as c:
        yield c


def login(c, phone):
    token = 'a'*32 + phone
    with Session(c.app.state.engine) as db:
        db.add(Customer(phone=phone, verified_at=1))
        db.flush()
        db.add(CustomerSession(digest=hashlib.sha256(token.encode()).hexdigest(),
                               customer_phone=phone, expires_at=int(time.time())+3600))
        db.commit()
    c.cookies.set(COOKIE, token)


def test_private_reply(client):
    c = client
    login(c, PHONE)
    identity = str(uuid4())
    review = dict(customer_name='مینا', phone=PHONE, message='عالی بود', request_id=identity)
    assert c.post('/api/v1/reviews', json=review).status_code == 201
    path = '/api/v1/admin/salon/replies/'+identity
    body = {'role':'پشتیبان', 'text':'ممنون از شما'}
    assert c.put(path, json=body).status_code == 401
    assert c.put(path, json=body, headers=AUTH).status_code == 200
    assert c.get('/api/v1/salon/inbox').json()['items'] == [body]
    login(c, '09121111111')
    assert not c.get('/api/v1/salon/inbox').json()['items']


def test_prizes(client, monkeypatch):
    c = client
    admin = '/api/v1/admin/salon/prizes'
    game = '/api/v1/salon/game'
    assert c.get(admin).status_code == 401
    assert c.post(game+'/start').status_code == 401
    assert c.put(admin, headers=AUTH, json={'rates':[0,2,3]}).status_code == 422
    assert c.put(admin, headers=AUTH, json={'rates':[2,3,4]}).status_code == 200
    login(c, PHONE)
    move = c.post(game+'/start').json()
    for _ in range(6):
        move = c.post(game+'/tap', json={'position':move['position']}).json()
    assert move['score'] == 6
    assert c.post(game+'/claim', json={'position':1}).status_code == 409
    now = time.time()
    monkeypatch.setattr(salon, 'time', type('Clock', (), {'time':lambda:now+41}))
    prize = c.post(game+'/claim', json={'position':1}).json()
    assert prize['percent'] in [2,3,4]
    assert c.post(game+'/claim', json={'position':0}).json() == prize
    path = '/api/v1/admin/salon/redeem/'+prize['code']
    assert c.post(path, headers=AUTH).status_code == 200
    assert c.post(path, headers=AUTH).status_code == 409
    assert c.post(game+'/start').status_code == 409
    login(c, '09121111111')
    assert c.get(game).json()['prize'] is None


@pytest.mark.parametrize('kind,page',[('certificate','certificates'),('course','certificates'),('trend','trends'),('daily','daily')])
def test_publication(client,kind,page):
    body = dict(category=kind, title='نمونه', src='/assets/saha-beauty-portrait.jpg')
    r = client.post('/api/v1/admin/gallery', headers=AUTH, json=body)
    assert r.status_code == 201
    assert not client.get('/api/v1/gallery').json()['items']
    assert client.get('/api/v1/gallery?collection='+page).json()['items'][0]['category'] == kind


def test_menu(client):
    path = '/api/v1/admin/salon/menu'
    assert client.put(path, json={'links':[]}).status_code == 401
    for bad in ['https://example.org', '/admin', 'javascript:alert(1)']:
        assert client.put(path, json={'links':[bad]}, headers=AUTH).status_code == 422
    links = ['/daily.html','/login.html']
    assert client.put(path, json={'links':links}, headers=AUTH).status_code == 200
    assert client.get('/api/v1/salon/menu').json()['links'] == links
