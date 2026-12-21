"""Salon replies and one-use prizes on the existing persistent upload volume."""
from contextlib import contextmanager
import fcntl
import json
import os
import secrets
import tempfile
import time
from typing import Literal
from uuid import UUID

from fastapi import Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from .customer_auth import same_origin, session_customer
from .models import Consultation


PAGES = {
    '/discounts.html': 'تخفیف و شانس زیبایی ✨',
    '/gallery.html': 'گالری نمونه‌کارها',
    '/ai-consultation.html': 'مشاوره هوشمند · به‌زودی',
    '/invite.html': 'دعوت از دوست ♡',
    '/trends.html': 'ترندهای زیبایی',
    '/daily.html': 'روزمره سها',
    '/certificates.html': 'مدارک و دوره‌ها',
    '/login.html': 'حساب من',
    '/booking.html': 'رزرو نوبت',
    '/playlist.html': 'پلی‌لیست',
    '/bridal.html': 'پکیج عروس',
    '/birthday.html': 'پکیج تولد',
}


class Menu(BaseModel):
    links: list[str] = Field(max_length=len(PAGES))


class Reply(BaseModel):
    role: Literal['مدیر', 'پشتیبان', 'ادمین']
    text: str = Field(min_length=1, max_length=1500, pattern=r'\S')


class PrizeSettings(BaseModel):
    rates: list[int] = Field(min_length=3, max_length=3)

    def valid(self):
        return all(1 <= n <= 100 for n in self.rates) or self.rates == [0, 0, 0]


class Move(BaseModel):
    position: int = Field(ge=0, le=8)


class Choice(BaseModel):
    position: int = Field(ge=0, le=2)


def mount_salon(app, settings, session, require_admin):
    root = settings.gallery_upload_dir / '.salon'
    admin = [Depends(require_admin)]

    @contextmanager
    def store():
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        with (root / 'lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            path = root / 'state.json'
            data = json.loads(path.read_text()) if path.exists() else {
                'rates': [0, 0, 0], 'replies': {}, 'games': {}, 'prizes': {}}
            before = json.dumps(data)
            yield data
            encoded = json.dumps(data)
            if encoded != before:
                with tempfile.NamedTemporaryFile(mode='w', dir=root, delete=False) as tmp:
                    tmp.write(encoded)
                    tmp.flush()
                    os.fsync(tmp.fileno())
                os.replace(tmp.name, path)

    def customer(request: Request, response: Response, db=Depends(session)):
        response.headers['Cache-Control'] = 'private, no-store'
        same_origin(request)
        user = session_customer(db, request) if settings.otp_enabled else None
        if not user:
            raise HTTPException(401, 'ابتدا وارد حساب خود شوید.')
        return user.phone

    @app.get('/api/v1/salon/menu')
    def menu():
        with store() as data:
            return {'pages': PAGES, 'links': data.get('links', list(PAGES)[:7])}

    @app.put('/api/v1/admin/salon/menu', dependencies=admin)
    def configure_menu(body: Menu):
        if len(set(body.links)) != len(body.links) or not set(body.links) <= PAGES.keys():
            raise HTTPException(422, 'پیوند نامعتبر یا تکراری است.')
        with store() as data:
            data['links'] = body.links
        return body

    @app.put('/api/v1/admin/salon/replies/{identity}', dependencies=admin)
    def reply(identity: UUID, body: Reply, db=Depends(session)):
        row = db.get(Consultation, str(identity))
        if not row or row.topic != 'نظر مشتری':
            raise HTTPException(404, 'نظر یافت نشد.')
        with store() as data:
            data['replies'][row.id] = {**body.model_dump(), 'phone': row.phone}
        return body

    @app.get('/api/v1/admin/salon/replies/{identity}', dependencies=admin)
    def read_reply(identity: UUID):
        with store() as data:
            entry = data['replies'].get(str(identity))
            return {k: entry[k] for k in ('role','text')} if entry else {}

    @app.get('/api/v1/salon/inbox')
    def inbox(phone=Depends(customer), db=Depends(session)):
        ids = db.scalars(select(Consultation.id).where(
            Consultation.phone == phone, Consultation.topic == 'نظر مشتری')).all()
        with store() as data:
            return {'items': [{'role': entry['role'], 'text': entry['text']}
                              for key in ids if (entry := data['replies'].get(key))
                              and entry['phone'] == phone]}

    @app.get('/api/v1/admin/salon/prizes', dependencies=admin)
    def prizes():
        with store() as data:
            return {'rates': data['rates'], 'items': list(reversed(data['prizes'].values()))}

    @app.put('/api/v1/admin/salon/prizes', dependencies=admin)
    def configure(body: PrizeSettings):
        if not body.valid():
            raise HTTPException(422, 'سه درصد از ۱ تا ۱۰۰ یا سه صفر وارد کن.')
        with store() as data:
            data['rates'] = body.rates
        return body

    @app.post('/api/v1/admin/salon/redeem/{code}', dependencies=admin)
    def redeem(code: str):
        with store() as data:
            prize = next((p for p in data['prizes'].values() if p['code'] == code), None)
            if not prize or prize['used']:
                raise HTTPException(409, 'کد نامعتبر است یا قبلاً استفاده شده.')
            prize['used'] = True
            return prize

    @app.get('/api/v1/salon/game')
    def game(response: Response, request: Request, db=Depends(session)):
        response.headers['Cache-Control'] = 'private, no-store'
        user = session_customer(db, request) if settings.otp_enabled else None
        with store() as data:
            return {'active': bool(data['rates'][0]), 'logged': bool(user),
                    'prize': data['prizes'].get(user.phone) if user else None}

    @app.post('/api/v1/salon/game/start')
    def start(phone=Depends(customer)):
        with store() as data:
            if phone in data['prizes'] or not data['rates'][0]:
                raise HTTPException(409, 'جایزه جدیدی در دسترس نیست.')
            now = time.time()
            rates = data['rates'].copy()
            secrets.SystemRandom().shuffle(rates)
            data['games'] = {k:v for k,v in data['games'].items() if v['end'] + 600 > now}
            turn = data['games'][phone] = {'end': now + 40, 'score': 0, 'rates': rates,
                                           'position': secrets.randbelow(9)}
            return {'position': turn['position'], 'seconds': 40}

    @app.post('/api/v1/salon/game/tap')
    def tap(move: Move, phone=Depends(customer)):
        with store() as data:
            turn = data['games'].get(phone)
            if not turn or time.time() >= turn['end'] or turn['position'] != move.position:
                raise HTTPException(409, 'این گل جابه‌جا شده است.')
            turn['score'] += 1
            turn['position'] = (move.position + 1 + secrets.randbelow(8)) % 9
            return {'position': turn['position'], 'score': turn['score']}

    @app.post('/api/v1/salon/game/claim')
    def claim(choice: Choice, phone=Depends(customer)):
        with store() as data:
            if phone in data['prizes']:
                return data['prizes'][phone]
            turn = data['games'].get(phone)
            if not turn or turn['score'] < 6 or not turn['end'] <= time.time() <= turn['end'] + 600:
                raise HTTPException(409, 'دور بازی کامل نشده یا زمان انتخاب گذشته است.')
            prize = {'code': secrets.token_hex(6).upper(), 'phone': phone,
                     'percent': turn['rates'][choice.position], 'used': False}
            data['prizes'][phone] = prize
            del data['games'][phone]
            return prize
