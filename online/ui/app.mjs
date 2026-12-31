const $=id=>document.getElementById(id);
let registering=false;
async function api(path,body) {
  const response=await fetch('./'+path,body?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }:{});
  if(!response.ok)throw Error(({401:'Sign in again or check your credentials.',409:'That alias is taken.',
    429:'Please wait a minute before trying again.'})[response.status] || 'Request failed. Check your details and retry.');
  return response.json();
}
function report(error){$('message').textContent=error.message;}
$('switch').onclick=()=>{
  registering=!registering;
  $('heading').textContent=$('submit').textContent=registering?'Create account':'Sign in';
  $('switch').textContent=registering?'Use existing account':'Create account';
  $('secret').autocomplete=registering?'new-password':'current-password';
};
$('account').onsubmit=async event=>{
  event.preventDefault();
  $('submit').disabled=true;
  try{
    await api('account',{action:registering?'register':'login',name:$('alias').value,password:$('secret').value});
    location.reload();
  }catch(error){report(error);}
  finally{$('submit').disabled=false;}
};
$('logout').onclick=()=>api('account',{action:'logout'}).then(()=>location.reload()).catch(report);
async function boot(){
  const {player,signup}=await api('me');
  $('switch').hidden=!signup;
  $('account').hidden=!!player;
  $('home').hidden=$('logout').hidden=!player;
  if(player)$('welcome').textContent='Signed in as '+player;
}
boot().catch(report);
