import {$,api,identity,report} from './page.mjs';

async function enter(action,page){
  $('quick').disabled=$('friends').disabled=true;
  try{
    await identity;
    await api('race',{action});
    location.assign(page);
  }catch(error){
    if(error.status===409){location.assign(page);return;}
    report(error);
    $('quick').disabled=$('friends').disabled=false;
  }
}
$('quick').onclick=()=>enter('start','./solo.html');
$('friends').onclick=()=>enter('create','./multiplayer.html');
