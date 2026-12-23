"""Salon replies and previously issued codes on the existing persistent upload volume."""
from contextlib import contextmanager
import fcntl
import json
import os
import tempfile
from typing import Literal
from uuid import UUID

from fastapi import Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from .customer_auth import same_origin, session_customer
from .models import Consultation


PAGES = {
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
                'replies': {}, 'prizes': {}}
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
            return {'pages': PAGES, 'links': [path for path in data.get('links', list(PAGES)[:6]) if path in PAGES]}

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
            return {'items': list(reversed(data['prizes'].values()))}

    @app.post('/api/v1/admin/salon/redeem/{code}', dependencies=admin)
    def redeem(code: str):
        with store() as data:
            prize = next((p for p in data['prizes'].values() if p['code'] == code), None)
            if not prize or prize['used']:
                raise HTTPException(409, 'کد نامعتبر است یا قبلاً استفاده شده.')
            prize['used'] = True
            return prize
