(() => {
'use strict';
async function garden(){
 const root=document.querySelector('.beauty-game');
 const find=s=>root.querySelector(s);
 const start=find('#play'),board=find('#garden'),result=find('.beauty-game-result');
 const petals=find('.beauty-petals'),meter=find('#garden-meter'),count=find('#garden-count');
 const number=n=>n.toLocaleString('fa-IR');
 const flower='<svg viewBox="0 0 80 80" aria-hidden="true">'+Array.from({length:6},(_,i)=>
  '<path transform="rotate('+i*60+' 40 40)" fill="url(#silk)" stroke="#fff9" d="M40 42 Q15 5 40 4 Q65 5 40 42"/>').join('')+
  '<circle cx="40" cy="40" r="9" fill="#ffe2aa"/><path fill="#fff" d="M39 31l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"/></svg>';
 const api=async(path,body)=>{
  const response=await fetch('/api/v1/salon/game'+path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const data=await response.json();
  if(!response.ok)throw Error(data.detail||'اتصال برقرار نشد.');
  return data;
 };
 let settings,active=false,busy=false,position,score,deadline,timer;
 function prize(item){
  petals.hidden=true;start.hidden=true;
  result.textContent=item.used?'کد تخفیفت استفاده شده.':'هدیه‌ات '+number(item.percent)+'٪ تخفیف است. این کد را به سالن نشان بده ';
  if(!item.used){
   const code=document.createElement('strong');code.dir='ltr';code.textContent=item.code;result.append(code);
  }
 }
 function paint(){
  count.textContent=number(score)+' گل از ۶';
  cells.forEach((cell,i)=>{
   cell.disabled=i!==position;
   cell.innerHTML=i===position?flower:'';
  });
 }
 function tick(){
  const left=Math.max(0,Math.ceil((deadline-performance.now())/1000));
  meter.value=left;
  find('#seconds').textContent=number(left)+' ثانیه';
  if(left||busy)return;
  clearInterval(timer);board.hidden=true;
  if(score>=6){
   petals.hidden=false;result.textContent='باغت شکفت! یک گلبرگ انتخاب کن.';
  }else{
   result.textContent='تا شکفتن باغ فقط '+number(6-score)+' گل مانده بود!';
   start.hidden=false;
  }
 }
 const cells=Array.from({length:9},(_,i)=>{
  const cell=document.createElement('button');cell.type='button';
  cell.setAttribute('aria-label','چیدن گل '+number(i+1));
  cell.onclick=async event=>{
   if(busy||performance.now()>=deadline)return;
   busy=true;
   try{
    const next=active?await api('/tap',{position:i}):{score:score+1,position:(i+1+Math.floor(Math.random()*8))%9};
    position=next.position;score=next.score;result.textContent='';paint();
    if(event.detail===0)cells[position].focus({preventScroll:true});
   }catch{result.textContent='دوباره روی گل بزن.';}finally{busy=false;}
  };
  board.append(cell);return cell;
 });
 for(const [i,button] of [...petals.children].entries()){
  button.onclick=async()=>{
   if(busy)return;
   busy=true;
   try{
    if(active)prize(await api('/claim',{position:i}));
    else{
     petals.hidden=true;start.hidden=false;
     result.textContent=['گلبرگ شادی','گلبرگ آرامش','گلبرگ لبخند'][i]+' سهم تو شد ♡';
    }
   }catch(e){result.textContent=e.message;start.hidden=false;}finally{busy=false;}
  };
 }
 start.onclick=async()=>{
  if(active&&!settings.logged){location.assign('/login.html?return_to=%2Fdiscounts.html');return;}
  start.disabled=true;
  try{
   const round=active?await api('/start',{}):{position:Math.floor(Math.random()*9),seconds:40};
   score=0;position=round.position;deadline=performance.now()+round.seconds*1000;
   start.hidden=true;board.hidden=false;petals.hidden=true;
   result.textContent='';paint();tick();timer=setInterval(tick,150);cells[position].focus({preventScroll:true});
  }catch(e){result.textContent=e.message;}finally{start.disabled=false;}
 };
 try{
  settings=await api('');
  if(settings.prize){prize(settings.prize);return;}
  active=settings.active;
  start.textContent=active&&!settings.logged?'ورود و شروع بازی':'شروع بازی';
  result.textContent=active?'هر شماره یک جایزه می‌گیرد.':'بازی آزاد · تخفیف فعالی نداریم';
  start.disabled=false;
 }catch{
  result.textContent='بازی آزاد · اتصال به بخش جایزه برقرار نشد.';
  start.disabled=false;
 }
}
if(document.body.dataset.collection==='discounts'){garden();return;}
if(['daily','certificates','trends'].includes(document.body.dataset.collection)){
 const host=document.querySelector('#gallery-grid');
 const names={daily:'روزمره',certificate:'مدرک',course:'دوره',trend:'ترند'};
 let signature;
 async function update(){
  try{
   const r=await fetch('/api/v1/gallery?collection='+document.body.dataset.collection,{cache:'no-store'});
   if(!r.ok)throw Error();
   const {items}=await r.json();
   const latest=JSON.stringify(items);
   if(signature===latest)return;
   signature=latest;
   host.replaceChildren();
   for(const item of items){
    const card=document.createElement('article'),image=new Image(),title=document.createElement('h2'),type=document.createElement('small');
    image.src=item.src;image.alt=item.title;image.loading='lazy';
    type.textContent=names[item.category];title.textContent=item.title;
    card.append(image,type,title);host.append(card);
   }
   if(!items.length&&document.body.dataset.collection!=='trends')host.textContent='هنوز مطلبی منتشر نشده است.';
  }catch{if(!signature)host.textContent='دریافت تصاویر ممکن نشد.';}
 }
 update();setInterval(()=>{if(!document.hidden)update();},15000);
 window.addEventListener('storage',e=>{if(e.key==='saha-content-revision')update();});
 return;
}
const staffCode=new URLSearchParams(location.search).get('staff');let items=[],category=new URLSearchParams(location.search).get('category')||'all';const host=document.getElementById('gallery-grid'),empty=document.getElementById('gallery-empty'),status=document.getElementById('gallery-status');
function render(){document.querySelectorAll('[data-gallery-category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.galleryCategory===category)));host.replaceChildren();const list=items.filter(item=>(category==='all'||item.category===category)&&(!staffCode||item.staff_code===staffCode));empty.hidden=list.length>0;status.textContent=list.length?new Intl.NumberFormat('fa-IR').format(list.length)+' نمونه‌کار':'';list.forEach(item=>{const article=document.createElement('article'),image=document.createElement('img'),title=document.createElement('h2');image.src=item.src;image.alt=item.title;image.loading='lazy';image.decoding='async';title.textContent=item.title;article.append(image,title);image.addEventListener('error',()=>{image.remove();const text=document.createElement('p');text.textContent='تصویر این نمونه در دسترس نیست.';article.prepend(text);});host.append(article);});}
document.querySelectorAll('[data-gallery-category]').forEach(button=>button.addEventListener('click',()=>{category=button.dataset.galleryCategory;document.querySelectorAll('[data-gallery-category]').forEach(other=>other.setAttribute('aria-pressed',String(other===button)));render();}));
let refreshing=false,lastGalleryContent='';
async function refresh(initial=false){if(refreshing)return;refreshing=true;try{let response=await fetch('/api/v1/gallery',{cache:'no-store'});let data;if(response.ok)data=(await response.json()).items;else if(initial){response=await fetch('/assets/saha-gallery.json',{cache:'no-store'});if(!response.ok)throw Error();data=await response.json();}else throw Error();
if(!Array.isArray(data))throw Error();const nextItems=data.slice(0,200).filter(item=>item&&typeof item.title==='string'&&item.title.length<=120&&typeof item.src==='string'&&/^(?:\/assets\/|\/media\/gallery\/|\/api\/v1\/gallery-media\/|https:\/\/)[^\s]+\.(jpg|jpeg|png|webp|avif)$/i.test(item.src)&&['hair','nails','makeup','skin','bride','other'].includes(item.category));const signature=JSON.stringify(nextItems);if(signature!==lastGalleryContent){lastGalleryContent=signature;items=nextItems;render();}}catch(_){if(initial){render();status.textContent='بانک تصاویر فعلاً در دسترس نیست؛ کمی بعد دوباره امتحان کن.';}}finally{refreshing=false;}}
refresh(true);setInterval(()=>{if(!document.hidden)refresh();},15000);window.addEventListener('storage',e=>{if(e.key==='saha-content-revision')refresh();});document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
})();
