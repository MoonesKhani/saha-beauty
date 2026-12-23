(() => {
'use strict';
const $=s=>document.querySelector(s),demo=document.body.dataset.mode==='demo',clone=x=>JSON.parse(JSON.stringify(x));
const raw=JSON.parse($('#saha-demo-data').textContent),labels={dashboard:'داشبورد',services:'مدیریت خدمات',prices:'قیمت خدمات',team:'کارکنان',appointments:'نوبت‌ها',consultations:'درخواست‌های مشاوره',buffet:'منوی بوفه',playlist:'پلی‌لیست',products:'محصولات مراقبتی'};
if(!demo){labels.packages='خدمات و قیمت پکیج‌ها';labels.gallery='نمونه‌کار و محتوای سایت';labels.menu='منوی سایت';labels.prizes='کدهای صادرشده';labels.consultations='نظرات و مشاوره';}
if(demo && window.SahaGroups) labels.groups='مراجعه‌های گروهی';
if(demo && window.SahaBookings) labels.localBookings='رزروهای محلی آزمایشی';
const paths={dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',services:'M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M8 15v6',prices:'M12 3v18M17 7H9a3 3 0 000 6h6a3 3 0 010 6H6',team:'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 3a4 4 0 110 8 4 4 0 010-8M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75',appointments:'M4 5h16v16H4zM8 2v6M16 2v6M4 10h16M8 14h3M8 17h6',consultations:'M3 4h18v13H9l-6 4zM7 9h10M7 12h7',buffet:'M4 7h12v7a5 5 0 01-5 5H9a5 5 0 01-5-5V7M16 9h2a3 3 0 010 6h-2M8 2v2M12 2v2',playlist:'M9 18V5l11-2v13M9 18a3 3 0 11-3-3 3 3 0 013 3M20 16a3 3 0 11-3-3 3 3 0 013 3',products:'M5 8h14l2 13H3zM8 8V6a4 4 0 018 0v2'};
const statuses={pending:'منتظر تأیید',confirmed:'تأییدشده',completed:'انجام‌شده',cancelled:'لغوشده',new:'جدید',contacted:'تماس گرفته‌شده',closed:'بسته‌شده',active:'فعال',inactive:'بایگانی'};
const descriptions={services:'خدمات و توضیح هر کدام را مرتب نگه دار.',prices:'قیمت ثبت‌نشده، بدون مبلغ نمایش داده می‌شود.',team:'معرفی و وضعیت همکاری اعضای تیم.',appointments:'برنامه نوبت‌ها و همکار مسئول هر مراجعه.',consultations:'درخواست‌ها را مرور کن و وضعیت پیگیری را تغییر بده.',buffet:'گزینه‌های منو را برای مهمان‌های سالن آماده کن.',playlist:'فقط موسیقی مجاز کتابخانه سها قابل انتخاب است.',products:'محصولات ثبت‌شده را معرفی کن؛ پرداخت آنلاین هنوز فعال نیست.',groups:'درخواست‌های محلی مراجعه گروهی؛ هنوز نوبتی قطعی نشده.'};
let uploadSequence=0,galleryUploading=false;
let memory,section='dashboard',token='',pageNo=1,total=0,rows=[],lookup={services:[],team:[]},editing=null,archiving=null,sequence=0,searchTimer,saving=false;
const icon=name=>{const el=document.createElementNS('http://www.w3.org/2000/svg','svg');el.setAttribute('viewBox','0 0 24 24');el.setAttribute('aria-hidden','true');const path=document.createElementNS(el.namespaceURI,'path');path.setAttribute('d',paths[name]||paths.services);el.append(path);return el;};
const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;};
const num=x=>new Intl.NumberFormat('fa-IR').format(x),money=x=>x===null||x===undefined?'ثبت نشده':num(x)+' تومان';
function parts(value){return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));}
function localTime(value){const p=parts(value);return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;}
function tehranISO(value){const nums=value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);if(!nums)throw new Error('تاریخ و ساعت معتبر وارد کن.');const wanted=Date.UTC(+nums[1],+nums[2]-1,+nums[3],+nums[4],+nums[5]);let guess=wanted;for(let i=0;i<3;i++){const p=parts(guess);guess+=wanted-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute);}if(localTime(guess)!==value)throw new Error('این ساعت در منطقه زمانی تهران معتبر نیست.');return new Date(guess).toISOString();}
const dayKey=v=>localTime(v).slice(0,10),timeLabel=v=>new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',dateStyle:'medium',timeStyle:'short'}).format(new Date(v));
function resetMemory(){memory=clone(raw);memory.appointments.forEach((row)=>{const date=dayKey(Date.now()+row.day_offset*86400000);row.starts_at=tehranISO(`${date}T${String(row.starts_hour).padStart(2,'0')}:00`);row.ends_at=new Date(Date.parse(row.starts_at)+3600000).toISOString();delete row.day_offset;delete row.starts_hour;});}
const entity=()=>section==='prices'?'services':['buffet','playlist','products'].includes(section)?'offers':section;
const id=row=>row.code||row.id;
const noticeBanner=$('#booking-alert'), allowNotices=$('#allow-notices');
let displayedIds=new Set(),noticeRequest=0;
if(allowNotices && 'Notification' in window){
 allowNotices.hidden=Notification.permission!=='default';
 allowNotices.onclick=async()=>{
  const permission=await Notification.requestPermission();
  allowNotices.hidden=permission!=='default';
  feedback(permission==='granted'?'تا وقتی پنل باز است اعلان دریافت می‌کنی.':'اعلان‌ها داخل پنل نمایش داده می‌شوند.');
 };
}
if(noticeBanner)noticeBanner.onclick=()=>setSection('appointments');
async function bookingNotifications(){
 if(demo||!token)return;
 const current=++noticeRequest;
 try{
  const {ids}=await request('/booking-notifications');
  if(current!==noticeRequest||!token)return;
  const fresh=ids.filter(id=>!displayedIds.has(id));
  displayedIds=new Set(ids);
  const label=document.querySelector('[data-section=appointments] span');
  if(label)label.textContent='نوبت‌ها'+(ids.length?' · '+num(ids.length)+' جدید':'');
  if(noticeBanner){
   noticeBanner.hidden=!ids.length;
   noticeBanner.textContent=num(ids.length)+' نوبت قطعی جدید · مشاهده نوبت‌ها';
  }
  if(fresh.length&&'Notification' in window&&Notification.permission==='granted'){
   const note=new Notification('سها · نوبت جدید',{body:num(fresh.length)+' نوبت قطعی ثبت شد.',tag:'saha-appointments'});
   note.onclick=()=>{window.focus();if(token)setSection('appointments');note.close();};
  }
 }catch(error){if(error.status===401&&current===noticeRequest)logout();}
}
setInterval(bookingNotifications,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)bookingNotifications();});
function notifySite(){try{localStorage.setItem('saha-content-revision',String(Date.now()));}catch(_){}window.dispatchEvent(new Event('saha-content-changed'));}
function feedback(message,error=false){$('#page-feedback').textContent=message;$('#page-feedback').classList.toggle('error',error);}
async function request(path,options={}){let response;try{response=await fetch('/api/v1/admin'+path,{...options,headers:{'Authorization':'Bearer '+token,...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},cache:'no-store'});}catch(_){throw new Error('ارتباط با سرور برقرار نشد؛ دوباره تلاش کن.');}let body={};try{body=await response.json();}catch(_){}if(!response.ok){let message=body.detail;if(Array.isArray(message))message=message.map(x=>(x.message||x.msg||'ورودی نامعتبر').replace('Value error, ','')).join(' · ');const error=new Error(typeof message==='string'?message:'انجام درخواست ممکن نشد.');error.status=response.status;throw error;}return body;}
async function listing(type,options={}){if(!demo){const query=new URLSearchParams({size:String(options.size||20),page:String(options.page||1),q:options.q||''});if(options.kind)query.set('kind',options.kind);return request('/'+type+'?'+query);}
let list=memory[type].filter(r=>!options.kind||r.kind===options.kind);if(options.q){const q=options.q.toLowerCase();list=list.filter(r=>Object.values(r).some(v=>String(v).toLowerCase().includes(q)));}const size=options.size||20,start=((options.page||1)-1)*size;return {items:clone(list.slice(start,start+size)),total:list.length};}
async function overview(){if(!demo)return request('/overview');const now=Date.now();return {services:memory.services.filter(r=>r.is_active).length,team:memory.team.filter(r=>r.is_active).length,today:memory.appointments.filter(r=>dayKey(r.starts_at)===dayKey(now)&&r.status!=='cancelled').length,pending:memory.appointments.filter(r=>r.status==='pending').length,consultations:memory.consultations.filter(r=>r.status==='new').length,upcoming:clone(memory.appointments.filter(r=>Date.parse(r.starts_at)>=now&&['pending','confirmed'].includes(r.status)).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)).slice(0,6))};}
async function mutate(type,record,payload,archive=false){if(!demo){const identity=record?id(record):null;return request('/'+type+(identity?'/'+identity:'')+(archive?'?revision='+record.revision:''),{method:archive?'DELETE':identity?'PUT':'POST',...(archive?{}:{body:JSON.stringify({...payload,...(record?{revision:record.revision}:{})})})});}
if(archive){const row=memory[type].find(r=>id(r)===id(record));if(!row||row.revision!==record.revision)throw new Error('رکورد تغییر کرده؛ تازه‌سازی کن.');if('is_active'in row)row.is_active=false;else row.status=type==='appointments'?'cancelled':'closed';row.revision++;return;}
if(record){const index=memory[type].findIndex(r=>id(r)===id(record));if(index<0||memory[type][index].revision!==record.revision)throw new Error('رکورد تغییر کرده؛ تازه‌سازی کن.');memory[type][index]={...memory[type][index],...payload,revision:record.revision+1};return clone(memory[type][index]);}
const identity='demo-'+Date.now()+'-'+Math.random().toString(16).slice(2);const value={...payload,[['services','team'].includes(type)?'code':'id']:identity,revision:1};memory[type].push(value);return clone(value);}
function badge(value){return node('span',statuses[value]||value,'status-badge '+value);}
function setSection(next){section=next;$('#group-requests-view')?.remove();$('#local-bookings-view')?.remove();pageNo=1;$('#record-search').value='';feedback('');document.querySelectorAll('.nav-item').forEach(e=>{e.classList.toggle('active',e.dataset.section===next);e.setAttribute('aria-current',e.dataset.section===next?'page':'false');});$('#page-title').textContent=labels[next];$('#page-description').textContent=descriptions[next]||'برنامه و حال‌وهوای امروز سالن در یک نگاه.';$('#page-eyebrow').textContent=next==='dashboard'?'یک نگاه به روزهای سالن':'همه چیز، مرتب و در دسترس';$('#dashboard-view').hidden=!['dashboard','prizes','menu'].includes(next);$('#records-view').hidden=['dashboard','prizes','menu'].includes(next)||next==='groups'||next==='localBookings';$('#add-record').hidden=['dashboard','prizes','menu'].includes(next)||next==='prices'||next==='groups';$('#add-record').textContent='افزودن '+({services:'خدمت',team:'همکار',appointments:'نوبت',consultations:'درخواست',buffet:'گزینه منو',playlist:'قطعه',products:'محصول'}[next]||'مورد');load();}
function renderGroupRequests(){
let host=$('#group-requests-view');if(!host){host=node('section');host.id='group-requests-view';$('#records-view').after(host);}host.replaceChildren();
host.append(node('p','فقط درخواست‌های ذخیره‌شده روی همین مرورگر و همین دامنه دیده می‌شن؛ این‌ها رزرو قطعی یا درخواست ارسال‌شده به سالن نیستند.'));
try{const requests=window.SahaGroups.read();if(!requests.length)host.append(node('p','هنوز درخواست گروهی در این مرورگر ثبت نشده.'));
requests.forEach(request=>{const card=node('article',undefined,'panel-card');card.style.marginBottom='18px';card.style.overflowWrap='anywhere';card.append(node('h2',request.people.map(p=>p.name).join('، ')),node('p','کد درخواست: '+request.id),node('p',timeLabel(request.createdAt)));
request.people.forEach(person=>{card.append(node('strong',person.name));const list=node('ul');person.services.forEach(selection=>{const service=window.SahaGroupCatalog.services.find(x=>x.code===selection.service),staff=window.SahaGroupCatalog.team.find(x=>x.code===selection.staff);list.append(node('li',service.name+' · '+(staff?staff.name:'با پیشنهاد سالن')));});card.append(list);});host.append(card);});
}catch(_){host.append(node('p','خواندن اطلاعات محلی ممکن نیست؛ تنظیمات مرورگر یا داده ذخیره‌شده رو بررسی کن.'));}
}
window.addEventListener('storage',event=>{if(demo&&section==='groups'&&(event.key===window.SahaGroups?.key||event.key===null))renderGroupRequests();});
function renderDashboard(data){const host=$('#dashboard-view');host.replaceChildren();const welcome=node('div',undefined,'welcome-card');const copy=node('div');copy.append(node('span','سها، تجربه یک زیبایی','eyebrow saha-slogan'),node('h2','یه روز قشنگ، با یه برنامه مرتب ♡'),node('p','نوبت‌ها رو مرور کن، درخواست‌ها رو پیگیری کن و جزئیات سالن رو به‌روز نگه دار.'));welcome.append(copy,node('div','سَها','welcome-mark'));host.append(welcome);const grid=node('div',undefined,'metrics-grid');[['appointments','نوبت‌های امروز',data.today],['consultations','پیام‌های جدید',data.consultations],['services','خدمات فعال',data.services],['team','همکاران فعال',data.team]].forEach(([kind,label,value])=>{const card=node('div',undefined,'metric-card'),info=node('div');info.append(node('small',label),node('strong',num(value)));const symbol=node('span',undefined,'metric-symbol');symbol.append(icon(kind));card.append(info,symbol);grid.append(card);});host.append(grid);const cols=node('div',undefined,'dashboard-columns'),schedule=node('section',undefined,'panel-card');schedule.append(node('h2','نوبت‌های پیش رو'));if(!data.upcoming.length)schedule.append(node('p','فعلاً نوبت پیش رویی ثبت نشده.'));data.upcoming.forEach(row=>{const line=node('div',undefined,'appointment-mini'),info=node('div');info.append(node('strong',row.customer_name),node('p',(lookup.services.find(x=>x.code===row.service_code)?.name||'خدمت')+' · '+(lookup.team.find(x=>x.code===row.staff_code)?.name||'بدون همکار مشخص')));line.append(info,node('span',timeLabel(row.starts_at),'time-chip'));schedule.append(line);});const quick=node('section',undefined,'panel-card');quick.append(node('h2','کارهای دم دست'));const links=node('div',undefined,'quick-links');[['appointments','برنامه نوبت‌ها'],['consultations',num(data.consultations)+' درخواست برای پیگیری'],['prices','به‌روزرسانی قیمت خدمات'],['buffet','مرتب‌کردن منوی بوفه']].forEach(([name,label])=>{const button=node('button',label+' ←');button.type='button';button.addEventListener('click',()=>setSection(name));links.append(button);});quick.append(links);const note=node('div',undefined,'quick-note');note.append(node('strong','یادآوری کوچک ♡'),node('p',demo?'این داده‌ها نمونه‌اند؛ هر تغییری دوست داری امتحان کن.':'رزرو و درخواست‌های این پنل خصوصی‌اند؛ پس از پایان کار از حساب خارج شو.'));quick.append(note);cols.append(schedule,quick);host.append(cols);}
const columns={packages:['پکیج','خدمات','قیمت پایه','وضعیت','عملیات'],gallery:['عنوان','دسته‌بندی','متخصص','وضعیت','عملیات'],services:['خدمت','توضیحات','قیمت','وضعیت','عملیات'],prices:['خدمت','قیمت به تومان','وضعیت','عملیات'],team:['نام همکار','تخصص','معرفی','وضعیت','عملیات'],appointments:['مراجعه‌کننده','شماره تماس','خدمت / همکار','زمان نوبت','وضعیت','عملیات'],consultations:['متقاضی','شماره تماس','موضوع / پیام','وضعیت','عملیات'],offers:['عنوان','توضیحات','قیمت','وضعیت','عملیات']};
function renderRows(){const type=entity(),cols=columns[section]||columns[type];$('#records-head').replaceChildren();const head=node('tr');cols.forEach(x=>head.append(node('th',x)));$('#records-head').append(head);$('#records-body').replaceChildren();for(const row of rows){const tr=node('tr');const add=(value,cl)=>{const td=node('td',undefined,cl);if(value instanceof Node)td.append(value);else td.textContent=value;tr.append(td);};if(type==='packages'){add(node('strong',row.name));add(row.service_codes.map(c=>lookup.services.find(s=>s.code===c)?.name||c).join('، ')||'خدمات هنوز تعریف نشده');add(money(row.price_toman));add(badge(row.is_active?'active':'inactive'));}else if(type==='gallery'){const preview=node('div'),image=node('img');image.src=row.src;image.alt=row.title;image.loading='lazy';image.style.cssText='width:72px;height:72px;object-fit:cover;border-radius:12px;display:block';preview.append(image,node('strong',row.title));add(preview);add(({hair:'مو',nails:'ناخن',makeup:'میکاپ',skin:'پوست',bride:'عروس',other:'سایر',certificate:'مدرک',course:'دوره',trend:'ترند',daily:'روزمره'})[row.category]);add(lookup.team.find(m=>m.code===row.staff_code)?.name||'همه');add(badge(row.is_active?'active':'inactive'));}else if(type==='services'){add(node('strong',row.name));if(section!=='prices')add(row.description,'description-cell');add(money(row.price_toman));add(badge(row.is_active?'active':'inactive'));}else if(type==='team'){add(node('strong',row.name));add(row.role);add(row.bio,'description-cell');add(badge(row.is_active?'active':'inactive'));}else if(type==='appointments'){add(node('strong',row.customer_name));add(row.phone);const info=node('div');info.append(node('strong',(row.service_codes||[row.service_code]).map(code=>lookup.services.find(x=>x.code===code)?.name||'خدمت بایگانی').join('، ')),node('div',lookup.team.find(x=>x.code===row.staff_code)?.name||'تعیین نشده'));add(info);add(timeLabel(row.starts_at));add(badge(row.status));}else if(type==='consultations'){add(node('strong',row.customer_name));add(row.phone);const info=node('div');info.append(node('strong',row.topic),node('div',row.message||''));add(info,'description-cell');add(badge(row.status));}else{add(node('strong',row.title));add(row.description,'description-cell');add(row.kind==='playlist'?'—':money(row.price_toman));add(badge(row.is_active?'active':'inactive'));}const actions=node('div',undefined,'row-actions');const edit=node('button','ویرایش');edit.type='button';edit.setAttribute('aria-label','ویرایش '+(row.name||row.title||row.customer_name));edit.addEventListener('click',()=>openEditor(row));actions.append(edit);
if(!demo&&type==='consultations'&&row.topic==='نظر مشتری'){
 const reply=node('button','پاسخ');reply.type='button';reply.onclick=()=>answerReview(row);actions.append(reply);
}
if(row.is_active!==false&&!['cancelled','closed'].includes(row.status)){const button=node('button',type==='appointments'?'لغو نوبت':type==='consultations'?'بستن':'بایگانی','archive-button');button.type='button';button.addEventListener('click',()=>{archiving=clone(row);$('#archive-dialog').showModal();});actions.append(button);}add(actions);$('#records-body').append(tr);}$('#record-count').textContent=num(total)+' مورد';$('#empty-records').hidden=!!rows.length;$('.table-shell').hidden=!rows.length;$('#page-number').textContent='صفحه '+num(pageNo);$('#previous-page').disabled=pageNo===1;$('#next-page').disabled=pageNo*20>=total;}
async function answerReview(row){
 const path='/salon/replies/'+encodeURIComponent(row.id);
 try{
  const previous=await request(path);
  if(!token)return;
  const dialog=node('dialog',undefined,'salon-reply');
  const form=node('form'),role=node('select'),text=node('textarea'),status=node('p');
  for(const name of ['مدیر','پشتیبان','ادمین'])role.add(new Option(name,name));
  role.value=previous.role||'مدیر';
  role.setAttribute('aria-label','عنوان پاسخ‌دهنده');
  text.required=true;text.maxLength=1500;text.rows=5;text.value=previous.text||'';
  text.setAttribute('aria-label','متن پاسخ');
  const submit=node('button','ارسال پاسخ خصوصی','primary'),close=node('button','بستن');
  close.type='button';close.onclick=()=>dialog.close();
  form.append(node('h3','پاسخ به '+row.customer_name),node('p',row.message),role,text,submit,close,status);
  dialog.append(form);document.body.append(dialog);
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
  form.onsubmit=async event=>{
   event.preventDefault();submit.disabled=true;
   try{
    await request(path,{method:'PUT',body:JSON.stringify({role:role.value,text:text.value.trim()})});
    dialog.close();feedback('پاسخ در حساب مشتری قرار گرفت.');
   }catch(e){status.textContent=e.message;submit.disabled=false;}
  };
 }catch(e){feedback(e.message,true);}
}

async function showMenu(current){
 const host=$('#dashboard-view');
 host.replaceChildren();
 try{
  const response=await fetch('/api/v1/salon/menu',{cache:'no-store'});
  if(!response.ok)throw Error('منو بارگیری نشد.');
  const {pages,links}=await response.json();
  if(current!==sequence)return;
  const form=node('form',undefined,'salon-settings');
  form.append(node('h3','لینک‌های منوی «بیشتر»'));
  for(const [path,title] of Object.entries(pages)){
   const label=node('label'),input=node('input');
   input.type='checkbox';input.name='links';input.value=path;input.checked=links.includes(path);
   label.append(input,document.createTextNode(title));form.append(label);
  }
  const save=node('button','ذخیره منو','primary');
  form.append(save);host.append(form);
  form.onsubmit=async event=>{
   event.preventDefault();save.disabled=true;
   try{
    await request('/salon/menu',{method:'PUT',body:JSON.stringify({links:new FormData(form).getAll('links')})});
    notifySite();feedback('منوی سایت ذخیره شد.');
   }catch(e){feedback(e.message,true);}finally{save.disabled=false;}
  };
 }catch(e){feedback(e.message,true);}
}
async function showPrizes(current){
 const host=$('#dashboard-view');
 host.replaceChildren();
 try{
  const data=await request('/salon/prizes');
  if(current!==sequence)return;
  const search=node('input'),list=node('div');
  search.placeholder='جست‌وجوی کد یا شماره همراه';search.type='search';
  host.append(node('h3','کدهای تخفیف'),search,list);
  search.oninput=()=>{
   list.replaceChildren();
   for(const item of data.items){
    if(!(item.phone+' '+item.code).includes(search.value.trim().toUpperCase()))continue;
    const line=node('p',item.phone+' · '+item.code+' · '+num(item.percent)+'٪ ');
    const use=node('button',item.used?'مصرف شده':'ثبت مصرف');
    use.disabled=item.used;
    use.onclick=async()=>{
     if(!confirm('تخفیف '+item.code+' مصرف شود؟'))return;
     use.disabled=true;
     try{await request('/salon/redeem/'+item.code,{method:'POST'});item.used=true;use.textContent='مصرف شده';}
     catch(e){feedback(e.message,true);use.disabled=false;}
    };
    line.append(use);list.append(line);
   }
  };
  search.oninput();
 }catch(e){feedback(e.message,true);}
}
async function load(){const current=++sequence;if(section==='menu')return showMenu(current);if(section==='prizes')return showPrizes(current);if(section==='localBookings'&&demo){let host=$('#local-bookings-view');if(!host){host=node('section');host.id='local-bookings-view';$('#records-view').after(host);}window.SahaBookings.renderAdmin(host);return;}if(section==='groups'&&demo){renderGroupRequests();return;}try{const [services,team]=await Promise.all([listing('services',{size:200}),listing('team',{size:200})]);if(current!==sequence)return;lookup={services:services.items,team:team.items};if(section==='dashboard'){const data=await overview();if(current===sequence)renderDashboard(data);}else{const data=await listing(entity(),{page:pageNo,q:$('#record-search').value,kind:['buffet','playlist','products'].includes(section)?section:null});if(current!==sequence)return;rows=data.items;total=data.total;renderRows();if(!demo&&section==='appointments'){await request('/booking-notifications/seen',{method:'POST',body:JSON.stringify(rows.map(r=>r.id))});bookingNotifications();}}}catch(error){if(current!==sequence)return;feedback(error.message,true);if(error.status===401)logout();}}
function field(name,label,type='text',value='',options={}){const wrap=node('label',label,options.wide?'wide':'');const input=document.createElement(type==='textarea'?'textarea':type==='select'?'select':'input');input.name=name;input.id='field-'+name;if(!['textarea','select'].includes(type))input.type=type;if(type==='select'){for(const [key,text] of options.choices||[]){const option=node('option',text);option.value=key;input.append(option);}}if(type==='checkbox'){input.checked=!!value;wrap.classList.add('checkbox-field');}else input.value=value===null||value===undefined?'':value;input.required=!!options.required;if(options.min!==undefined)input.min=options.min;if(options.max!==undefined)input.max=options.max;if(type==='number')input.step='1';if(['text','textarea','tel'].includes(type))input.maxLength=options.length||(type==='textarea'?2000:120);if(type==='tel')input.inputMode='tel';wrap.append(input);$('#record-fields').append(wrap);return input;}
function openEditor(row=null){uploadSequence++;galleryUploading=false;$('#save-record').disabled=false;editing=row?clone(row):null;$('#record-fields').replaceChildren();$('#form-error').textContent='';$('#record-dialog-title').textContent=(row?'ویرایش ':'افزودن ')+(section==='prices'?'قیمت خدمت':labels[section]);const type=entity(),x=row||{};
if(type==='packages'){
field('name','نام پکیج','text',x.name,{required:true});field('category','دسته','select',x.category||'bride',{choices:[['bride','عروس'],['engagement','عروس عقدی'],['companion','همراه عروس'],['birthday','تولد']]});field('tier','سطح','text',x.tier,{required:true});field('price_toman','قیمت پایه به تومان · خالی یعنی جمع تعرفه خدمات','number',x.price_toman,{min:0,max:2000000000});field('description','توضیحات','textarea',x.description,{required:true,wide:true});
const group=node('fieldset');group.className='wide package-options';group.append(node('legend','خدمات شامل پکیج'));lookup.services.filter(s=>(s.is_active&&!['01','06','07'].includes(s.code))||(x.service_codes||[]).includes(s.code)).forEach(service=>{const label=node('label',service.name),input=node('input');input.type='checkbox';input.dataset.packageService=service.code;input.checked=(x.service_codes||[]).includes(service.code);label.append(input);group.append(label);});$('#record-fields').append(group);field('is_active','نمایش پکیج','checkbox',x.is_active!==false);
}else if(type==='gallery'){
field('title','عنوان تصویر','text',x.title,{required:true});field('src','نشانی تصویر یا فایل بارگذاری‌شده','text',x.src,{required:true,length:500,wide:true});
const uploadLabel=node('label','بارگذاری تصویر از گوشی یا کامپیوتر','wide'),file=node('input'),uploadStatus=node('p');file.type='file';file.id='gallery-file';file.accept='image/jpeg,image/png,image/webp';uploadStatus.id='gallery-upload-status';uploadStatus.setAttribute('role','status');uploadStatus.textContent='JPG، PNG یا WebP تا ۱۰ مگابایت؛ پس از ذخیره در گالری نمایش داده می‌شود.';uploadLabel.append(file,uploadStatus);$('#record-fields').append(uploadLabel);
file.addEventListener('change',async()=>{const image=file.files[0];if(!image)return;const sequence=++uploadSequence;if(image.size>10*1024*1024){uploadStatus.textContent='حداکثر اندازه تصویر ۱۰ مگابایت است.';file.value='';galleryUploading=false;$('#save-record').disabled=false;return;}galleryUploading=true;$('#save-record').disabled=true;uploadStatus.textContent='در حال بارگذاری تصویر…';try{const r=await fetch('/api/v1/admin/gallery-upload',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':image.type},body:image});const data=await r.json();if(!r.ok)throw Error(typeof data.detail==='string'?data.detail:'بارگذاری انجام نشد.');if(sequence!==uploadSequence)return;$('#field-src').value=data.src;uploadStatus.textContent='تصویر بارگذاری شد؛ برای نمایش در سایت، ذخیره را بزن.';}catch(error){if(sequence===uploadSequence)uploadStatus.textContent=error.message;}finally{if(sequence===uploadSequence){galleryUploading=false;$('#save-record').disabled=false;}}});field('category','دسته تصویر','select',x.category||'bride',{choices:[['bride','عروس'],['hair','مو'],['nails','ناخن'],['makeup','میکاپ'],['skin','پوست'],['other','سایر'],['certificate','مدرک'],['course','دوره'],['trend','ترند'],['daily','روزمره']]});field('staff_code','عضو تیم','select',x.staff_code||'',{choices:[['','بدون عضو مشخص'],...lookup.team.map(m=>[m.code,m.name])]});field('is_active','نمایش تصویر','checkbox',x.is_active!==false);
}else if(type==='services'){field('name','نام خدمت','text',x.name,{required:true});field('price_toman','قیمت (تومان) · خالی یعنی ثبت نشده','number',x.price_toman,{min:0,max:2000000000});field('description','توضیح خدمت','textarea',x.description,{required:true,wide:true});field('is_active','نمایش خدمت در سایت','checkbox',x.is_active!==false);}else if(type==='team'){field('name','نام همکار','text',x.name,{required:true});field('role','تخصص / نقش','text',x.role,{required:true});if(lookup.team.some(member=>Object.hasOwn(member,'parent_code')))field('parent_code','سرپرست · برای دستیار','select',x.parent_code||'',{choices:[['','عضو مستقل'],...lookup.team.filter(m=>m.code!==x.code).map(m=>[m.code,m.name])]});field('bio','معرفی کوتاه','textarea',x.bio,{required:true,wide:true});field('is_active','همکار فعال','checkbox',x.is_active!==false);}else if(type==='appointments'){field('customer_name','نام مراجعه‌کننده','text',x.customer_name,{required:true});field('phone','شماره همراه','tel',x.phone,{required:true,length:20});field('service_code','خدمت','select',x.service_code,{required:true,choices:lookup.services.filter(s=>s.is_active||s.code===x.service_code).map(s=>[s.code,s.name])});field('staff_code','همکار مسئول','select',x.staff_code||'',{choices:[['','هنوز تعیین نشده'],...lookup.team.filter(s=>s.is_active||s.code===x.staff_code).map(s=>[s.code,s.name])]});field('starts_at','شروع نوبت · وقت تهران','datetime-local',x.starts_at?localTime(x.starts_at):'',{required:true});field('duration','مدت نوبت (دقیقه)','number',x.starts_at?Math.round((Date.parse(x.ends_at)-Date.parse(x.starts_at))/60000):'',{required:true,min:1});field('status','وضعیت','select',x.status||'pending',{choices:['pending','confirmed','completed','cancelled'].map(k=>[k,statuses[k]])});}else if(type==='consultations'){field('customer_name','نام متقاضی','text',x.customer_name,{required:true});field('phone','شماره همراه','tel',x.phone,{required:true,length:20});field('topic','موضوع مشاوره','text',x.topic,{required:true});field('status','وضعیت پیگیری','select',x.status||'new',{choices:['new','contacted','closed'].map(k=>[k,statuses[k]])});field('message','پیام / توضیحات','textarea',x.message,{wide:true});}else{field('title','عنوان','text',x.title,{required:true});if(section!=='playlist')field('price_toman','قیمت (تومان) · خالی یعنی ثبت نشده','number',x.price_toman,{min:0,max:2000000000});else field('audio_url','موسیقی مجاز','select',x.audio_url||'',{choices:[['','بدون فایل'],['/assets/saha-quiet-bloom.mp3','قطعه اختصاصی سها · مجوز آزاد']]});field('description','توضیحات','textarea',x.description,{required:true,wide:true});field('is_active','نمایش در صفحه عمومی','checkbox',x.is_active!==false);}
$('#record-dialog').showModal();}
function payload(){const form=$('#record-form'),data={};form.querySelectorAll('[name]').forEach(e=>{data[e.name]=e.type==='checkbox'?e.checked:e.type==='number'?(e.value===''?null:Number(e.value)):e.value.trim();});if(entity()==='packages')data.service_codes=[...form.querySelectorAll('[data-package-service]:checked')].map(e=>e.dataset.packageService);if(entity()==='team'){if(lookup.team.some(member=>Object.hasOwn(member,'parent_code'))){if(!data.parent_code)data.parent_code=null;}else delete data.parent_code;}if(entity()==='gallery'&&!data.staff_code)data.staff_code=null;if(entity()==='appointments'){data.starts_at=tehranISO(data.starts_at);data.ends_at=new Date(Date.parse(data.starts_at)+data.duration*60000).toISOString();delete data.duration;if(!data.staff_code)data.staff_code=null;}if(entity()==='consultations'&&!data.message)data.message=null;if(entity()==='offers'){data.kind=section;if(!data.audio_url)data.audio_url=null;if(section==='playlist')data.price_toman=null;}return data;}
$('#record-form').addEventListener('invalid',event=>event.target.setCustomValidity('این مورد را کامل و درست وارد کن.'),true);
$('#record-form').addEventListener('input',event=>event.target.setCustomValidity(''));
$('#record-form').addEventListener('change',event=>event.target.setCustomValidity(''));
$('#record-form').addEventListener('submit',async event=>{event.preventDefault();if(saving||galleryUploading)return;saving=true;$('#save-record').disabled=true;$('#form-error').textContent='';try{await mutate(entity(),editing,payload());if(!demo)notifySite();$('#record-dialog').close();feedback(demo?'تغییر نمایشی انجام شد؛ فقط تا بازبودن همین صفحه می‌ماند.':'تغییرات ذخیره شد.');await load();}catch(e){$('#form-error').textContent=e.message;}finally{saving=false;$('#save-record').disabled=false;}});
$('#confirm-archive').addEventListener('click',async()=>{if(saving)return;saving=true;$('#confirm-archive').disabled=true;try{await mutate(entity(),archiving,null,true);if(!demo)notifySite();$('#archive-dialog').close();feedback(demo?'تغییر در نسخه نمونه انجام شد.':'وضعیت به‌روز شد.');await load();}catch(e){feedback(e.message,true);$('#archive-dialog').close();}finally{saving=false;$('#confirm-archive').disabled=false;}});
$('#record-dialog').addEventListener('close',()=>{uploadSequence++;galleryUploading=false;});
function logout(){noticeRequest++;displayedIds.clear();if(noticeBanner)noticeBanner.hidden=true;sequence++;token='';editing=null;archiving=null;$('#record-form').reset();$('#record-fields').replaceChildren();rows=[];lookup={services:[],team:[]};$('#records-body').replaceChildren();$('#dashboard-view').replaceChildren();$('#admin-app').hidden=true;$('#admin-login').hidden=false;document.querySelectorAll('dialog[open]').forEach(d=>d.close());}
async function enter(){const stats=await overview();$('#admin-login').hidden=true;$('#admin-app').hidden=false;$('#demo-banner').hidden=!demo;$('#logout').hidden=demo;$('#connection-label').textContent=demo?'آزمایشی · بدون اتصال':'مدیریت سها';setSection('dashboard');bookingNotifications();}
$('#login-form').addEventListener('submit',async e=>{e.preventDefault();token=$('#admin-token').value;$('#admin-token').value='';$('#login-error').textContent='';try{await enter();}catch(error){token='';$('#login-error').textContent=error.message;}});
for(const [name,label] of Object.entries(labels)){const button=node('button',undefined,'nav-item');button.type='button';button.dataset.section=name;button.append(icon(name),node('span',label));button.addEventListener('click',()=>setSection(name));$('#admin-nav').append(button);}
$('#today-label').textContent=new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',dateStyle:'full'}).format(new Date());$('#logout').addEventListener('click',logout);$('#add-record').addEventListener('click',()=>openEditor());$('#refresh-data').addEventListener('click',()=>{feedback('');load();});$('#record-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{pageNo=1;load();},250);});$('#previous-page').addEventListener('click',()=>{pageNo--;load();});$('#next-page').addEventListener('click',()=>{pageNo++;load();});document.querySelectorAll('[data-close-dialog]').forEach(e=>e.addEventListener('click',()=>$('#record-dialog').close()));document.querySelectorAll('[data-close-archive]').forEach(e=>e.addEventListener('click',()=>$('#archive-dialog').close()));$('#reset-demo').addEventListener('click',()=>{resetMemory();setSection('dashboard');feedback('داده‌های نمونه بازنشانی شدند.');});
if(location.protocol==='file:')document.querySelectorAll('a[href="/"]').forEach(a=>{a.href='https://sahabeauty.ir/';a.target='_blank';a.rel='noopener';});
if(!demo){const link=node('a','تخصص‌ها و برنامه کاری','nav-item');link.href='/scheduling.html';$('#admin-nav').append(link);}
if(demo){resetMemory();enter();}else{window.addEventListener('pagehide',logout);logout();}
})();
