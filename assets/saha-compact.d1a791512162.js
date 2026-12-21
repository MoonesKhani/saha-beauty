(() => {
'use strict';
if(window.__sahaCompactCleanup)window.__sahaCompactCleanup();
let frame=0,adminClicks=0,adminStarted=0;
function syncArrows(){
 frame=0;
 document.querySelectorAll('[data-track]').forEach(arrow=>{
  const track=document.getElementById(arrow.dataset.track);if(!track)return;
  const max=Math.max(0,track.scrollWidth-track.clientWidth),position=Math.abs(track.scrollLeft);
  arrow.disabled=max<=1||(arrow.dataset.step==='prev'?position<=1:position>=max-1);
  if(arrow.dataset.track==='package-cards'){
   const label=arrow.closest('.compact-controls')?.querySelector('span');
   const text=max<=1?'همه پکیج‌ها اینجا هستن':'برای دیدن پکیج‌ها ورق بزن';
   if(label&&label.textContent!==text)label.textContent=text;
  }
 });
}
function schedule(){if(!frame)frame=requestAnimationFrame(syncArrows);}
function filterServices(kind){
 const track=document.getElementById('service-cards');
 document.querySelectorAll('.service-groups button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.group===kind)));
 track.querySelectorAll('[data-kind]').forEach(card=>card.hidden=kind!=='all'&&card.dataset.kind!==kind);
 track.scrollLeft=0;
 schedule();
}
function click(event){
 if(!(event.target instanceof Element))return;
 const group=event.target.closest('.service-groups button');
 if(group)filterServices(group.dataset.group);
 if(event.target.closest('.compact-show-services'))filterServices('all');
 if(event.target.closest('footer [data-admin-entry-logo]')){
  const now=performance.now();
  if(!adminClicks||now-adminStarted>3000){adminClicks=0;adminStarted=now;}
  if(++adminClicks===5){adminClicks=0;window.location.assign('/admin');return;}
 }else adminClicks=0;
 if(event.target.closest('[data-review-close]'))document.getElementById('customer-review-dialog')?.close();
 const link=event.target.closest('a[href^="#"]');
 if(link){const target=document.getElementById(link.getAttribute('href').slice(1)),fold=target?.closest('.compact-fold');if(fold)fold.open=true;}
 const arrow=event.target.closest('[data-track]');
 if(arrow&&!arrow.disabled){const track=document.getElementById(arrow.dataset.track);if(track)track.scrollBy({left:(arrow.dataset.step==='next'?-1:1)*Math.min(track.clientWidth*.8,330),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
 document.querySelectorAll('.saha-more[open]').forEach(menu=>{if(!menu.contains(event.target)||event.target.closest('a'))menu.open=false;});
}
function key(event){if(event.key==='Escape')document.querySelectorAll('.saha-more[open]').forEach(menu=>{menu.open=false;menu.querySelector('summary').focus();});}
let reviewSaving=false,reviewId=null,reviewFingerprint=null;
async function submitReview(event){
 if(event.target.id!=='customer-review-form')return;event.preventDefault();if(reviewSaving)return;
 const form=event.target,status=document.getElementById('customer-review-status'),button=form.querySelector('[type="submit"]'),fields=new FormData(form),payload={customer_name:fields.get('customer_name').trim(),phone:fields.get('phone').trim(),message:fields.get('message').trim()};
 if(!payload.customer_name||!payload.phone||payload.message.length<2){status.textContent='نام، شماره همراه و نظرت را کامل کن.';return;}
 const member=form.closest('dialog').dataset.member;
 if(member)payload.message='['+member+'] '+payload.message;
 const fingerprint=JSON.stringify(payload);if(fingerprint!==reviewFingerprint){reviewId=crypto.randomUUID();reviewFingerprint=fingerprint;}reviewSaving=true;button.disabled=true;status.textContent='در حال ارسال…';
 try{const response=await fetch('/api/v1/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,request_id:reviewId})});const data=await response.json();if(!response.ok||data.status!=='received')throw new Error(typeof data.detail==='string'?data.detail:'نظر ارسال نشد؛ اتصال به سرور سالن را بررسی کن.');status.textContent='نظرت به سالن رسید ♡';form.reset();reviewId=null;reviewFingerprint=null;}catch(e){status.textContent=e instanceof SyntaxError?'نظر ارسال نشد؛ سرور دریافت نظر هنوز متصل نیست.':e.message;}finally{reviewSaving=false;button.disabled=false;}
}
document.addEventListener('submit',submitReview);
const observer=new MutationObserver(schedule);observer.observe(document.documentElement,{childList:true,subtree:true});
document.addEventListener('click',click);document.addEventListener('keydown',key);document.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);schedule();
window.__sahaCompactCleanup=()=>{document.removeEventListener('submit',submitReview);observer.disconnect();cancelAnimationFrame(frame);document.removeEventListener('click',click);document.removeEventListener('keydown',key);document.removeEventListener('scroll',schedule,true);window.removeEventListener('resize',schedule);};
})();

(() => {
 async function refreshMenu(){
  const nav=document.querySelector('.saha-more nav');
  if(!nav)return;
  try{
   const response=await fetch('/api/v1/salon/menu',{cache:'no-store'});
   if(!response.ok)return;
   const {links,pages}=await response.json();
   if(!Array.isArray(links)||!pages)return;
   const existing=[...nav.querySelectorAll('a')];
   if(existing.length===links.length&&existing.every((a,i)=>a.getAttribute('href')===links[i]&&a.textContent===pages[links[i]]))return;
   const fragment=document.createDocumentFragment();
   for(const path of links){
    if(!/^\/[a-z-]+\.html$/.test(path)||!pages[path])continue;
    const link=document.createElement('a');link.href=path;link.textContent=pages[path];fragment.append(link);
   }
   existing.forEach(a=>a.remove());nav.prepend(fragment);
  }catch{}
 }
 refreshMenu();
 document.addEventListener('toggle',event=>{
  if(event.target.matches('.saha-more[open]'))refreshMenu();
 },true);
 window.addEventListener('storage',event=>{if(event.key==='saha-content-revision')refreshMenu();});
 const likes=new Set();
 try {
  for(const code of JSON.parse(localStorage.getItem('saha-team-likes')||'[]')) likes.add(code);
 } catch {}
 let pending=new URLSearchParams(location.search).get('review');
 function sync(){
  document.querySelectorAll('[data-like]').forEach(button=>{
   button.setAttribute('aria-pressed',String(likes.has(button.dataset.like)));
  });
  document.querySelectorAll('.package-turn:not([aria-label])').forEach(button=>{
   button.setAttribute('aria-label','جزئیات '+button.parentElement.querySelector('h3').textContent);
  });
  if(pending){
   const opener=[...document.querySelectorAll('[data-review-open]')].find(el=>(el.dataset.member||'salon')===pending);
   if(opener){
    pending=null;
    history.replaceState(null,'','/');
    opener.click();
   }
  }
 }
 function flip(card){
  if(card.dataset.busy)return;
  const button=card.querySelector('.package-turn');
  function turn(){
   const open=card.classList.toggle('turned');
   button.setAttribute('aria-expanded',String(open));
   button.setAttribute('aria-label',(open?'بازگشت به عنوان ':'جزئیات ')+card.querySelector('h3').textContent);
  }
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return turn();
  card.dataset.busy='1';
  const face='perspective(950px) rotateY(0deg)';
  card.animate([{transform:face},{transform:'perspective(950px) rotateY(90deg)'}],
    {duration:280,easing:'ease-in'}).onfinish=()=>{
   turn();
   card.animate([{transform:'perspective(950px) rotateY(-90deg)'},{transform:face}],
     {duration:340,easing:'ease-out'}).onfinish=()=>delete card.dataset.busy;
  };
 }
 async function enter(opener,link){
  let me;
  const capability=await fetch('/api/v1/auth/capabilities',{cache:'no-store'}).then(r=>r.json()).catch(()=>null);
  if(capability?.enabled){
   const response=await fetch('/api/v1/auth/me',{cache:'no-store'});
   if(response.status===401){
    const target=link ? link.pathname+link.search : '/?review='+(opener.dataset.member||'salon');
    location.assign('/login.html?return_to='+encodeURIComponent(target));
    return;
   }
   if(!response.ok)throw Error();
   me=await response.json();
  }
  if(link)return location.assign(link.href);
  const dialog=document.getElementById('customer-review-dialog');
  const member=opener.closest('.team-member-card')?.querySelector('.team-member-name').textContent||'';
  const form=dialog.querySelector('form');
  if(dialog.dataset.member!==member)form.reset();
  dialog.dataset.member=member;
  dialog.querySelector('h3').textContent=member?'نظر دربارهٔ '+member:'نظرت رو برامون بنویس ♡';
  form.elements.message.maxLength=member?1997-member.length:2000;
  form.elements.phone.readOnly=!!me;
  if(me)form.elements.phone.value=me.phone;
  document.getElementById('customer-review-status').textContent='';
  dialog.closest('details').open=true;
  dialog.showModal();
 }
 document.addEventListener('click',event=>{
  const like=event.target.closest('[data-like]');
  if(like){
   event.stopPropagation();
   const code=like.dataset.like;
   if(likes.has(code))likes.delete(code);else likes.add(code);
   try{localStorage.setItem('saha-team-likes',JSON.stringify([...likes]));}catch{}
   sync();
   return;
  }
  const card=event.target.closest('#package-cards>.card3');
  if(card&&!event.target.closest('a,details'))return flip(card);
  const opener=event.target.closest('[data-review-open]');
  const link=event.target.closest('a[href]');
  if(!opener&&(!link||link.origin!==location.origin||!['/booking.html','/bridal.html','/birthday.html'].includes(link.pathname)))return;
  event.preventDefault();
  event.stopPropagation();
  enter(opener,link).catch(()=>alert('اتصال برقرار نشد؛ دوباره تلاش کنید.'));
 },true);
 new MutationObserver(sync).observe(document.body,{childList:true,subtree:true});
 sync();
})();
