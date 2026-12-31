import {randomChallenge,maxPredictedHops} from '/play/core.mjs';
import {THEME_KEY,LAYOUT_KEY,normalizeTheme,normalizeLayout,readPreference,savePreference} from './preferences.mjs';
const $=id=>document.getElementById(id);
let playerName;
function appearance(){
  const theme=$('theme'),layout=$('layout'),root=document.documentElement;
  let storage;try{storage=localStorage;}catch{}
  theme.value=readPreference(storage,THEME_KEY,normalizeTheme);
  layout.value=readPreference(storage,LAYOUT_KEY,normalizeLayout);
  function apply(){
    if(theme.value==='system')delete root.dataset.theme;else root.dataset.theme=theme.value;
    if(layout.value==='auto')delete root.dataset.layout;else root.dataset.layout=layout.value;
  }
  theme.onchange=()=>{savePreference(storage,THEME_KEY,theme.value,normalizeTheme);apply();};
  layout.onchange=()=>{savePreference(storage,LAYOUT_KEY,layout.value,normalizeLayout);apply();};
  apply();
}
appearance();
async function api(path,body) {
  const response=await fetch('./'+path,{
    // Same-origin only. Explicit same-origin referrer policy preserves the
    // browser's Origin on POST despite the site's no-referrer default.
    mode:'same-origin',credentials:'same-origin',referrerPolicy:'same-origin',
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  });
  if(!response.ok)throw Error(({401:'Your browser identity expired. Refresh to continue.',409:body?.action==='join'?'Check the code. The room may be full, started or expired.':path==='race'?'Race changed. Refresh to continue.':'Request conflicts with current state.',
    429:'Please wait a minute before trying again.',503:'Server capacity reached. Try again shortly.'})[response.status] || 'Request failed. Check your details and retry.');
  return response.json();
}
function report(error){$('message').textContent=error.message;}
async function boot(){
  await api('identity',{});
  const {player}=await api('me');
  if(!player)throw Error('Enable first-party cookies to play online, or play Lite instead.');
  playerName=player;
  $('home').hidden=false;
  $('welcome').textContent='Playing as '+player;
  await play();
}
async function refreshLeaderboard(){
  const rows=await api('leaderboard');
  $('leaderboard').replaceChildren(...rows.map(r=>element('li',r.name+' · '+r.points+' points · '+r.hops+' hops')));
  if(!rows.length)$('leaderboard').append(element('li','No completed races yet.'));
}
$('rankings').ontoggle=()=>{if($('rankings').open)refreshLeaderboard().catch(report);};

let busy=false,clock,poll,queued,lastRace,invite,inQueue=false;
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
  if(busy){
    if(input.action!=='state')queued=input;
    return;
  }
  clearTimeout(poll);
  busy=true;
  try{
    const state=await api('race',input);
    $('message').textContent='';
    render(state);
  }catch(error){
    report(error);
    $('message').append(' ',action('Refresh',()=>location.reload()));
    if(inQueue && !document.hidden)poll=setTimeout(()=>play({action:'queue-pulse'}),5000);
   }finally{
    busy=false;
    if(queued){
      const next=queued;
      queued=null;
      play(next);
    }
  }
}
$('start').onclick=()=>play({action:'start'});
let challengeOptions=[],optionsRequest=0;
function replaceOptions(select,items,value){
  select.replaceChildren(...items.map(([id,label])=>{const option=element('option',label);option.value=id;return option;}));
  if(items.some(([id])=>String(id)===String(value)))select.value=value;
}
function selectedChallenge(){return challengeOptions.find(c=>c.id===$('challenge').value);}
function refreshPrediction(){
  const c=selectedChallenge(),p=$('prediction');
  p.value='';p.disabled=!c||!$('link-hints').checked;
  if(c){p.min=c.minHops;p.max=Math.min(maxPredictedHops(c.minHops),$('modifier').value==='limited'?c.minHops+2:Infinity);}
  $('challenge-info').textContent=c?c.start+' → '+c.target+' · '+c.minHops+' hops · '+c.direction:'No valid challenge under these rules.';
  $('custom-start').disabled=!c;
}
function fillChallenges(shuffle=false){
  const eligible=challengeOptions.filter(c=>c.minHops<=Number($('cap').value));
  const chosen=shuffle?randomChallenge(eligible,$('challenge').value,Number($('cap').value))?.id:$('challenge').value;
  replaceOptions($('challenge'),eligible.map(c=>[c.id,c.minHops+' hops · '+c.start+' → '+c.target]),chosen);
  refreshPrediction();
}
async function loadOptions(){
  const request=++optionsRequest; $('custom-start').disabled=true;
  const data=await api('options?modifier='+encodeURIComponent($('modifier').value));
  if(request!==optionsRequest)return;
  challengeOptions=data.challenges;
  replaceOptions($('modifier'),data.modifiers.map(m=>[m.id,m.label]),data.modifier);
  replaceOptions($('cap'),data.hopLengths.map(n=>[n,'Up to '+n+' hops']),data.hopLengths.at(-1));
  fillChallenges(true);
}
$('custom').ontoggle=()=>{if($('custom').open&&!challengeOptions.length)loadOptions().catch(report);};
$('modifier').onchange=()=>loadOptions().catch(report);
$('cap').onchange=()=>fillChallenges(true);
$('challenge').onchange=refreshPrediction;
$('link-hints').onchange=refreshPrediction;
$('shuffle').onclick=()=>fillChallenges(true);
$('custom-form').onsubmit=event=>{
  event.preventDefault();
  if(!selectedChallenge()||!$('custom-form').reportValidity())return;
  play({action:'start',settings:{modifier:$('modifier').value,duration:Number($('duration').value),
    maxHops:Number($('cap').value),challenge:$('challenge').value,targetHint:$('target-hint').checked,
    linkHints:$('link-hints').checked,predictedHops:$('prediction').disabled||$('prediction').value===''?null:Number($('prediction').value)}});
};
$('enqueue').onclick=()=>play({action:'enqueue'});
$('dequeue').onclick=()=>play({action:'dequeue'});
document.addEventListener('visibilitychange',()=>{
  if(inQueue && !document.hidden)play({action:'queue-pulse'});
});
$('create').onclick=()=>play({action:'create'});
$('join').onsubmit=event=>{
  event.preventDefault();
  play({action:'join',code:$('code').value.trim().toLowerCase()});
};
for(const name of ['launch','leave'])$(name).onclick=()=>play({action:name,code:invite});
function render({race,recent,room,waiting}){
  inQueue=waiting;
  $('queue-status').hidden=$('dequeue').hidden=!waiting;
  $('queue-status').textContent=waiting?'Waiting for another anonymous player. Keep this tab open.':'';
  $('enqueue').hidden=!!waiting;
  $('create').hidden=$('join').hidden=!!waiting;
  if(waiting && !document.hidden)poll=setTimeout(()=>play({action:'queue-pulse'}),3000);
  $('room').hidden=!room;
  $('multi').hidden=!!room || race?.status==='running';
  $('solo').hidden=!!waiting || !!room || ['running','starting'].includes(race?.status);
  document.body.dataset.racing=String(['running','starting'].includes(race?.status));
  if(room){
    invite=room.code;
    const waiting=room.phase==='waiting';
    const host=room.kind==='private' && room.host===playerName;
    $('phase').textContent=room.phase==='waiting'?'Waiting for players':room.phase==='finished'?'Final scores':room.kind==='queue'?'Anonymous duel · live scores':'Live scores';
    $('invite').textContent=waiting?'Share code '+invite+' · '+(host?'Start when everyone has joined.':'The host starts the race.'):
      room.phase==='racing'?'Stay until everyone finishes or time runs out.':'You can leave now.';
    $('launch').hidden=!waiting || !host;
    $('launch').disabled=room.players.length<2;
    $('leave').hidden=room.phase==='racing';
    $('leave').textContent=waiting && host?'Close room':'Leave room';
    const lines=room.players.map(p=>p.name+(p.name===playerName?' (you)':'')+
      (waiting?'':' · '+p.status+' · '+p.hops+(p.hops===1?' hop':' hops')+(p.points==null?'':' · '+p.points+' points')));
    if($('players').textContent!==lines.join(''))$('players').replaceChildren(...lines.map(line=>element('li',line)));
    if(room.phase!=='finished')poll=setTimeout(()=>play(),document.hidden?10000:3000);
  }
  // Keep focus and scroll position while polling other players.
  const key=JSON.stringify([race?.id,race?.sequence,race?.status]);
  if(key===lastRace && race?.status!=='starting')return;
  lastRace=key;
  clearInterval(clock);
  $('recent').replaceChildren(...recent.map(r=>element('li',r.points+' points · '+r.hops+' hops · '+r.status+' · v'+r.formula+(r.ranked?'':' · custom'))));
  const panel=$('race');
  panel.replaceChildren();

  if(!race)return;
  const {id,sequence}=race;
  if(race.status==='starting'){
    const countdown=element('h2','Preparing race');
    panel.append(countdown);
    const start=performance.now()+race.startsIn;
    const tick=()=>{
      const seconds=Math.max(0,Math.ceil((start-performance.now())/1000));
      countdown.textContent='Race starts in '+seconds+'…';
      if(!seconds){clearInterval(clock);play();}
    };
    clock=setInterval(tick,250);
    tick();
    return;
  }
  panel.append(element('h2','Destination'),element('p',race.destination),
    element('p',race.hops+(race.hops===1?' hop':' hops')+(race.minimum===null?' · shortest hidden':' · shortest '+race.minimum)+(race.hopBudget===null?'':' · budget '+race.hopBudget)+(race.ranked?' · ranked':' · custom')));
  if(race.status!=='running'){
    if($('rankings').open)refreshLeaderboard().catch(report);
    panel.append(element('h2',({complete:'Finished',quit:'Quit',timeout:'Time expired',resolved:'Auto-resolved',failed:'Hop budget exhausted'})[race.status]),
      element('p',race.points===null?'Unscored':race.points+' points'));
    if(race.cost)panel.append(element('p','Time reward '+race.cost.timeReward+'/400 · prediction credit +'+race.cost.predictionCredit+' · prediction penalty −'+race.cost.predictionPenalty));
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
  if(race.prediction!==null)panel.append(element('p','Predicted '+race.prediction+' hops'));
  if(race.hint>0)panel.append(action('Link hint (−50 points)',()=>play({id,sequence,action:'hint'})));
  if(race.backtrack)panel.append(action('Return along your route',()=>play({id,sequence,action:'backtrack'})));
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

boot().catch(report);
