(() => {
'use strict';
const status=document.getElementById('admin-availability');
async function check(){
 for(const path of ['/api/v1/health/ready','/health/ready']){
  try{const r=await fetch(path,{cache:'no-store'});if(r.ok&&(await r.json()).database==='ready'){status.textContent='';document.getElementById('admin-login-link').hidden=false;return;}}catch(_){}
 }
 try{const r=await fetch('/api/v1/catalog',{cache:'no-store'});const data=r.ok?await r.json():null;if(Array.isArray(data?.services)&&Array.isArray(data?.team)){status.textContent='';document.getElementById('admin-login-link').hidden=false;return;}}catch(_){}
 status.textContent='اتصال برقرار نشد. دوباره تلاش کنید.';
}
check();
})();
