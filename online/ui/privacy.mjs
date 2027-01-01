import {bindAppearance} from './preferences.mjs';
bindAppearance();
const $=id=>document.getElementById(id);
let active=false,busy=false;
const sync=()=>{$('delete-data').disabled=!active||busy||!$('confirm-delete').checked;};
$('confirm-delete').addEventListener('change',sync);
async function get(path){
  const res=await fetch(path,{credentials:'same-origin',mode:'same-origin',referrerPolicy:'same-origin'});
  if(!res.ok)throw Error('Request failed');return res.json();
}
(async()=>{
  try{
    const [me,info]=await Promise.all([get('./me'),get('./privacy-info')]);
    if(info.contact){
      const a=document.createElement('a');a.textContent='Contact the site operator';a.href=info.contact;a.rel='noreferrer';$('privacy-contact').replaceChildren(a);
    }
    active=Boolean(me.player);$('privacy-status').textContent=active?'Your current anonymous identity is available.':'No active online identity in this browser.';sync();
  }catch{$('privacy-status').textContent='Unable to check identity. Try again later.';}
  finally{$('privacy-status').classList.remove('book-loading');}
})();
$('delete-data').addEventListener('click',async()=>{
  if(!active||busy||!$('confirm-delete').checked)return;
  busy=true;sync();
  try{
    const response=await fetch('./forget',{method:'POST',credentials:'same-origin',mode:'same-origin',referrerPolicy:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});
    if(!response.ok)throw Error('Request failed');
    active=false;$('confirm-delete').checked=false;$('privacy-status').textContent='Online data deleted and guest cookie cleared. Opening the online game creates a new identity.';
  }catch{$('privacy-status').textContent='Deletion did not complete; retry or contact the operator.';}
  finally{busy=false;sync();}
});
