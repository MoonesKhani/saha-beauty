(() => {
'use strict';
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
