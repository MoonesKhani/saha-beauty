"""Local salon integration, no external services or real codes."""
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect


def check(base, token):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get('SAHA_CHROMIUM','/usr/bin/chromium'), args=['--no-sandbox'])
        page = browser.new_page(viewport={'width':390,'height':850},reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_default_timeout(12000)
        q = page.locator
        page.goto(base)
        q('#services .svc').first.wait_for()
        q('#services').screenshot(path='/tmp/services.png')
        q('.compact-show-services').click()
        q('[data-group=nails]').click()
        assert q('#service-cards .svc:visible').count() >= 1
        assert not q('#service-cards .svc:not([data-kind=nails]):visible').count()
        q('#services').screenshot(path='/tmp/expanded.png')
        for i in range(4):
            card = q('#package-cards .card3').nth(i)
            before = card.evaluate('(c)=>[c.offsetWidth,c.offsetHeight]')
            card.locator('.package-turn').click()
            expect(card.locator('p').first).to_be_visible()
            assert before == card.evaluate('(c)=>[c.offsetWidth,c.offsetHeight]')
            if i == 0:
                q('#packages').screenshot(path='/tmp/cards.png')
        page.goto(base+'/discounts.html')
        page.clock.install()
        q('#play').click()
        for _ in range(6):
            q('#garden button:enabled').click()
        page.clock.fast_forward(40500)
        q('.beauty-petals').wait_for()
        page.screenshot(path='/tmp/petals.png')
        q('[data-beauty-petal="1"]').click()
        expect(q('.beauty-game-result')).to_contain_text('گلبرگ')
        print('services, fixed package dimensions and game passed',flush=True)
        page = browser.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_default_timeout(12000)
        q = page.locator
        review = {'customer_name':'مینا','phone':'09123456789','message':'عالی بود','request_id':str(uuid4())}
        assert page.request.post(base+'/api/v1/reviews',data=review).ok
        page.goto(base+'/admin')
        q('#admin-token').fill(token)
        q('#login-form button').click()
        q('[data-section=consultations]').click()
        page.get_by_role('button',name='پاسخ',exact=True).first.click()
        q('dialog[open] textarea').fill('سپاس از شما')
        page.get_by_text('ارسال پاسخ خصوصی',exact=True).click()
        expect(q('#page-feedback')).to_contain_text('حساب مشتری')
        q('[data-section=menu]').click()
        q('input[value="/login.html"]').check()
        page.get_by_text('ذخیره منو',exact=True).click()
        expect(q('#page-feedback')).to_contain_text('منوی سایت ذخیره شد')
        landing = browser.new_page()
        landing.goto(base)
        landing.locator('.saha-more summary').click()
        expect(landing.locator('.saha-more a[href="/login.html"]')).to_be_visible()
        landing.close()
        q('[data-section=prizes]').click()
        for i in range(3):
            q('#dashboard-view input[type=number]').nth(i).fill(str(i+1))
        page.get_by_text('ذخیره درصدها').click()
        expect(q('#page-feedback')).to_contain_text('ذخیره شدند')
        assert page.request.get(base+'/api/v1/salon/game').json()['active']
        q('[data-section=gallery]').click()
        q('#add-record').click()
        q('#field-title').fill('دوره شینیون')
        q('#field-category').select_option('course')
        q('#field-src').fill('/assets/saha-beauty-portrait.jpg')
        q('#save-record').click()
        q('#record-dialog').wait_for(state='hidden')
        page.goto(base+'/certificates.html')
        expect(q('#gallery-grid h2')).to_have_text('دوره شینیون')
        assert not errors,errors
        print('private reply, prize settings and published course passed')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        token = secrets.token_hex(32)
        env = dict(os.environ, DATABASE_URL=f'sqlite:///{tmp}/test.db', ADMIN_API_TOKEN=token, SAHA_GALLERY_UPLOAD_DIR=tmp+'/gallery')
        subprocess.run([sys.executable,'frontend/build.py'],check=True)
        subprocess.run([sys.executable,'-m','backend.app.cli','init-db'],env=env,check=True,stdout=subprocess.DEVNULL)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        server = subprocess.Popen([sys.executable,'-m','uvicorn','backend.app.main:app','--port',str(port),'--log-level','warning'], env=env)
        try:
            for _ in range(100):
                try:
                    with urlopen(base+'/health/ready') as r:
                        break
                except OSError:
                    time.sleep(.1)
            check(base,token)
        finally:
            server.terminate()
            server.wait()
