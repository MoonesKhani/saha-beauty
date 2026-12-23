"""Landing interactions with a simulated OTP session. Run from repository root."""
import os
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlsplit
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('SAHA_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 for width in [390,1440]:
  page=b.new_page(viewport=dict(width=width,height=850))
  page.set_default_timeout(6000)
  page.on('pageerror',lambda e: print('ERROR',e))
  logged=False
  def route(r):
   path=urlsplit(r.request.url).path
   if path.endswith('/capabilities'):return r.fulfill(json={'enabled':True})
   if path.endswith('/me'):return r.fulfill(status=200 if logged else 401,json={'phone':'09121111111'})
   if path.endswith('/reviews'):
    assert 'سهام' in r.request.post_data_json['message']
    return r.fulfill(json={'status':'received'})
   f=Path(path.strip('/') or 'index.html').resolve()
   assert f.is_relative_to(Path.cwd())
   if f.is_file():return r.fulfill(path=f)
   r.fulfill(status=404,json={})
  page.route('**/*',route)
  page.goto('https://saha-test.invalid/')
  q=page.locator
  q('.why-plus').first.wait_for()
  assert q('.why-plus').count()==3 and q('.package-turn').count()==4
  assert 'معصومه صیدی' in q('#team').inner_text() and 'نرجس' not in q('#team').inner_text()
  q('.why-plus').first.click();q('.why-articles[open]').wait_for();page.keyboard.press('Escape')
  q('.package-turn').first.click();q('.turned .ph').wait_for();page.wait_for_timeout(800)
  q('.turned .package-turn').click()
  q('[data-like]').first.click();assert q('[data-like]').first.get_attribute('aria-pressed')=='true'
  q('[data-member]').first.click();page.wait_for_url('**/login.html*')
  assert 'review%3D01' in page.url
  logged=True
  page.reload()
  q('#customer-review-dialog[open]').wait_for()
  q('#customer-review-form [name=customer_name]').fill('آزمون')
  q('#customer-review-form textarea').fill('بسیار عالی')
  q('#customer-review-form [type=submit]').click()
  page.wait_for_function("document.querySelector('#customer-review-status').textContent.includes('رسید')")
  print(width,'passed',flush=True)
  page.close()
