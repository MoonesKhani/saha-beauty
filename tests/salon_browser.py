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
        assert not q('a[href="/discounts.html"]').count()
        assert page.request.get(base+'/discounts.html').status==404
        for service, name in [('hair-updo','ساجده'), ('10','معصومه صیدی'), ('04','سهام شحیتی'),
                              ('03','سهام شحیتی'), ('facial','سهام شحیتی'), ('hair-keratin','ندا عبدالخانی')]:
            page.goto(base+'/booking.html?service='+service)
            expect(q('.specialist-options')).to_contain_text(name)
        page.goto(base+'/booking.html?service=mani-pedi')
        expect(q('.nail-pair input')).to_have_count(2)
        page.goto(base+'/booking.html?service=hair-scalp')
        expect(q('.reservation-choice')).to_contain_text('ماساژ')
        print('service filters and fixed package dimensions passed',flush=True)
        page = browser.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_default_timeout(12000)
        q = page.locator
        review = {'customer_name':'مینا','phone':'09123456789','message':'عالی بود','request_id':str(uuid4())}
        assert page.request.post(base+'/api/v1/reviews',data=review).ok
        appointment=dict(customer_name='مینا',phone='09123456789',service_code='04',staff_code='01',
                         starts_at='2027-06-22T13:00:00+03:30',ends_at='2027-06-22T14:00:00+03:30',status='confirmed')
        assert page.request.post(base+'/api/v1/admin/appointments',data=appointment,
                                 headers={'Authorization':'Bearer '+token}).ok
        page.goto(base+'/admin')
        q('#admin-token').fill(token)
        q('#login-form button').click()
        q('#booking-alert').click()
        expect(q('#records-body')).to_contain_text('09123456789')
        expect(q('#booking-alert')).to_be_hidden()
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
        q('[data-section=packages]').click()
        page.get_by_role('button',name='ویرایش عروس · VIP',exact=True).click()
        color=q('[data-package-service="hair-color"]')
        assert not color.is_checked()
        color.check()
        q('#field-price_toman').fill('25500000')
        q('#save-record').click()
        q('#record-dialog').wait_for(state='hidden')
        package=next(item for item in page.request.get(base+'/api/v1/packages').json()['items'] if item['code']=='bride-vip')
        assert package['price_toman']==25500000 and 'hair-color' in package['service_codes']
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
        print('private reply, package settings and published course passed')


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
