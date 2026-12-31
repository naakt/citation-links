const $=id=>document.getElementById(id);
let registering=false;
async function api(path,body) {
  const response=await fetch('./'+path,body?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }:{});
  if(!response.ok)throw Error(({401:'Sign in again or check your credentials.',409:path==='race'?'Race changed. Refresh to continue.':'That alias is taken.',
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
  if(player)await play();
}
boot().catch(report);

let busy=false,clock;
function element(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
function action(label,fn){
  const button=element('button',label);
  button.onclick=fn;
  return button;
}
async function play(input={action:'state'}){
  if(busy)return;
  busy=true;
  try{
    const state=await api('race',input);
    $('message').textContent='';
    render(state);
  }catch(error){
    report(error);
    $('message').append(' ',action('Refresh',()=>location.reload()));
  }finally{busy=false;}
}
$('start').onclick=()=>play({action:'start'});
function render({race,recent}){
  clearInterval(clock);
  $('recent').replaceChildren(...recent.map(r=>element('li',r.points+' points · '+r.hops+' hops · '+r.status+' · v'+r.formula)));
  const panel=$('race');
  panel.replaceChildren();
  $('start').hidden=race?.status==='running';
  if(!race)return;
  const {id,sequence}=race;
  panel.append(element('h2','Destination'),element('p',race.destination),
    element('p',race.hops+(race.hops===1?' hop':' hops')+' · shortest '+race.minimum));
  if(race.status!=='running'){
    panel.append(element('h2',({complete:'Finished',quit:'Quit',timeout:'Time expired',resolved:'Auto-resolved'})[race.status]),
      element('p',race.points===null?'Unscored':race.points+' points'));
    if(race.solution){
      const route=element('ol','');
      route.append(...race.solution.map(title=>element('li',title)));
      panel.append(route);
    }
    return;
  }
  const time=element('strong','');
  const end=performance.now()+race.remaining;
  const tick=()=>{
    const seconds=Math.max(0,Math.ceil((end-performance.now())/1000));
    time.textContent=seconds+' seconds left';
    if(!seconds){clearInterval(clock);play();}
  };
  clock=setInterval(tick,500);
  tick();
  panel.append(time,element('h2','Current paper'),element('p',race.current),element('h2','Choose a citation'));
  if(race.rescue)panel.append(element('p','Rescue narrowed the choices (−150 points).'));
  for(const item of race.choices){
    const button=action((item.goal?'Destination · ':'')+item.title,()=>play({id,sequence,action:'move',destination:item.id}));
    button.className='choice';
    panel.append(button);
  }
  if(race.resolve!==null)panel.append(action('Auto-resolve ('+race.resolve+' points)',()=>{
    if(confirm('End this race and see the solution?'))play({id,sequence,action:'resolve'});
  }));
  panel.append(action('Quit race',()=>{if(confirm('Quit without scoring?'))play({id,sequence,action:'quit'});}));
}
