import {openGuide} from './guide.mjs';
import {randomChallenge,maxPredictedHops,filterLinks,pageSlice} from '/play/core.mjs';
import {citationCard,CITATION_VIEWS,citationContext,fogOppositeDirection} from '/play/citation-views.mjs';
import {routeGraph,renderRouteGraph,createGraphViewport} from '/play/route-graph.mjs';
import {projection} from './projection.mjs';
import {bindAppearance} from './preferences.mjs';
const $=id=>document.getElementById(id);
let playerName;
bindAppearance($('theme'),$('layout'));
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
  const {catalogVersion}=await api('health');
  $('collection').textContent=catalogVersion.startsWith('computer-')?'Active scholarly catalogue edition':'Bundled arXiv research collection';
  $('collection').title=catalogVersion;
  await play();
  if(location.hash==='#how-to-play' && !$('guide-start').hidden && !$('menu').hidden)openGuide();
}
async function refreshLeaderboard(){
  const rows=await api('leaderboard');
  $('leaderboard').replaceChildren(...rows.map(r=>element('li',r.name+' · '+r.points+' points · '+r.hops+' hops')));
  if(!rows.length)$('leaderboard').append(element('li','No completed races yet.'));
}
$('rankings').ontoggle=()=>{if($('rankings').open)refreshLeaderboard().catch(report);};
async function refreshProgress(){
  const {career,achievements}=await api('progress');
  $('career').textContent=career.rank+' · '+career.xp+' XP · '+career.challenges+' distinct challenges'+(career.next?' · '+career.remaining+' XP to '+career.next:'');
  $('badges').replaceChildren(...achievements.map(a=>element('li',a.title+' · '+a.value+'/'+a.goal+(a.unlocked?' · Unlocked':'')+' — '+a.description)));
}
$('progress').ontoggle=()=>{if($('progress').open)refreshProgress().catch(report);};

let busy=false,clock,poll,queued,lastRace,invite,inQueue=false;
function element(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
function action(label,fn){
  const button=element('button',label);
  button.className='secondary';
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
$('daily').onclick=()=>play({action:'daily'});
$('guide-start').onclick=openGuide;
let viewSettings={};
let viewMode='list',viewRaceId=null,returnDirection=null;
function setupView(){
  const view=$('citation-view').value;
  $('view-description').textContent=CITATION_VIEWS[view]?.description??'Search and select a legal citation from the classic list.';
  if(view==='fog')$('target-hint').checked=false;
}
$('citation-view').onchange=setupView;
for(const option of $('citation-view').options)$('race-views').append(option.cloneNode(true));
$('explore-view').onchange=()=>{
  const selected=$('explore-view').value;
  if(!selected)return;
  $('explore-view').value='';
  if(['hubs','paper','path'].includes(selected)){
    location.assign('./explore.html#'+selected);
    return;
  }
  $('custom').open=true;
  $('citation-view').value=selected;
  setupView();
  $('citation-view').focus();
};
setupView();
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
    maxHops:Number($('cap').value),challenge:$('challenge').value,view:$('citation-view').value,targetHint:$('target-hint').checked,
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
let routeState=null,routePage=0,routeId=null;
const viewport=createGraphViewport($('route-graph'),{toolbar:$('graph-tools'),zoomIn:$('zoom-in'),zoomOut:$('zoom-out'),fitButton:$('zoom-fit'),readout:$('zoom-level')});
function drawTimeline(){
  if(!routeState)return;
  const {trail,papers,returns}=routeState.route,paperMap=new Map(papers.map(p=>[p.id,p.title]));
  const page=pageSlice(trail,routePage,20);routePage=page.index;
  $('route-list').start=page.start+1;
  $('route-list').replaceChildren(...page.items.map((id,i)=>element('li',paperMap.get(id)+(returns.includes(page.start+i)?' · Return':''))));
  $('route-page').textContent='Page '+(page.index+1)+' of '+page.pages;
  $('route-prev').disabled=page.index===0;$('route-next').disabled=page.index===page.pages-1;
}
function drawGraph(){
  if(!routeState||!$('route-toggle').open)return;
  const data=projection(routeState);
  renderRouteGraph($('route-graph'),routeGraph(data.model,data.race,data.choices),'online-network');
  viewport.refresh();
}
$('route-toggle').ontoggle=()=>{if($('route-toggle').open){drawGraph();viewport.reset();}};
$('route-prev').onclick=()=>{routePage--;drawTimeline();};
$('route-next').onclick=()=>{routePage++;drawTimeline();};
function updateRoute(race){
  const previousLength=routeState?.route.trail.length??0;
  const wasLatest=routePage===Math.max(0,Math.ceil(previousLength/20)-1);
  routeState=race?.route?race:null;$('route-review').hidden=!routeState;
  if(!routeState)return;
  $('route-toggle').hidden=race.presentation==='fog'&&race.status==='running';
  if($('route-toggle').hidden)$('route-toggle').open=false;
  if(routeId!==race.id){routeId=race.id;routePage=0;$('route-toggle').open=false;}
  if(wasLatest || routeState.route.trail.length<previousLength)routePage=Math.floor((routeState.route.trail.length-1)/20);
  drawTimeline();drawGraph();
}
function renderChoices(panel,serverRace,submit){
  const data=projection(serverRace),{choices,race,model}=data;
  if(viewRaceId!==serverRace.id){viewRaceId=serverRace.id;viewSettings={};viewMode=serverRace.presentation;returnDirection=null;}
  const locked=serverRace.presentation==='fog';
  if(locked)viewMode='fog';
  const label=element('label','Citation view');label.htmlFor='race-view';
  const select=element('select','');select.id='race-view';
  const modes=locked?['fog']:['list','metro','dungeon','graph',...(serverRace.presentation==='tree'?['tree']:[])];
  replaceOptions(select,modes.map(m=>[m,CITATION_VIEWS[m]?.label??'Classic list']),viewMode);
  select.disabled=locked;
  const viewControl=element('div','');
  viewControl.className='citation-view-control';
  viewControl.append(label,select);
  panel.append(viewControl);
  const search=element('input','');search.type='search';search.placeholder='Search title, author or year';search.setAttribute('aria-label','Filter reachable papers');
  const controls=element('p',''),field=element('div','');field.className='links online-choices';
  const paging=element('div','');paging.className='online-paging';
  let index=0,inspect=null,preview=null,previewToken=0;
  function clear(){inspect=null;preview=null;previewToken++;draw();}
  async function inspectChoice(candidate){
    inspect=candidate;preview={pending:true};const token=++previewToken;draw();
    field.querySelector('[data-preview-commit]')?.focus();
    try{
      const {preview:result}=await api('race',{action:'preview',id:serverRace.id,sequence:serverRace.sequence,destination:candidate});
      if(token!==previewToken||!field.isConnected||result.id!==serverRace.id||result.sequence!==serverRace.sequence||result.candidate!==inspect)return;
      const focused=document.activeElement;
      const focusSelector=focused?.hasAttribute('data-preview-commit')?'[data-preview-commit]':
        focused?.hasAttribute('data-preview-cancel')?'[data-preview-cancel]':null;
      preview={total:result.total,items:result.choices.map(paper=>({paper}))};draw();
      if(focusSelector)field.querySelector(focusSelector)?.focus({preventScroll:true});
    }catch(error){if(token===previewToken&&field.isConnected){preview=null;draw();report(error);}}
  }
  function card({paper,relation}){
    const b=citationCard(paper,[paper.authors,paper.year].filter(Boolean).join(' · '),relation,paper.goal);
    b.classList.add('choice');
    b.onclick=()=>submit(paper.id);
    return b;
  }
  function draw(){
    search.hidden=locked;
    const filtered=locked?choices:filterLinks(choices,search.value);
    controls.textContent=filtered.length+' of '+choices.length+' legal links';
    field.dataset.citationView=viewMode;field.replaceChildren();paging.hidden=true;
    if(viewMode!=='list'){
      const ctx=citationContext(model,race,filtered,viewMode,index,viewSettings);index=ctx.page.index;
      CITATION_VIEWS[viewMode].render(field,ctx,{card,page:(n,side)=>{index=n;clear();if(side==='dungeon')field.querySelector('[data-dungeon-pages]')?.focus();},returnDirection,
        changeLayout:(settings,focus)=>{Object.assign(viewSettings,settings);index=0;clear();field.querySelector(focus)?.focus();},
        canInspect:serverRace.canInspect,inspect,select:inspectChoice,clear,preview:id=>id===inspect?preview:null});
      if(!filtered.length&&viewMode!=='fog')field.append(element('p','No matching legal links.'));
    }else{
      const page=pageSlice(filtered,index,40);index=page.index;
      field.append(...page.items.map(card));if(!page.items.length)field.append(element('p','No matching legal links.'));
      const prev=action('Previous',()=>{index--;draw();}),next=action('Next',()=>{index++;draw();});
      prev.disabled=index===0;next.disabled=index===page.pages-1;
      paging.replaceChildren(prev,element('span','Page '+(index+1)+' of '+page.pages),next);paging.hidden=page.pages<2;
    }
  }
  // Fog uses the shared compass's delegated click/keyboard behavior. No local move.
  field.onclick=event=>{const tile=event.target.closest('button[data-atlas-direction][data-paper-id]');if(!tile||viewMode!=='fog')return;
    if(!choices.some(x=>x.paper.id===tile.dataset.paperId))return;
    returnDirection=fogOppositeDirection(tile.dataset.atlasDirection);submit(tile.dataset.paperId);
  };
  select.onchange=()=>{viewMode=select.value;index=0;clear();};
  search.oninput=()=>{index=0;clear();};panel.append(search,controls,paging,field);draw();
}
function render({race,recent,room,waiting}){
  inQueue=waiting;
  $('queue-status').hidden=$('dequeue').hidden=!waiting;
  $('queue-status').textContent=waiting?'Waiting for another anonymous player. Keep this tab open.':'';
  $('enqueue').hidden=!!waiting;
  $('create').hidden=$('join').hidden=!!waiting;
  if(waiting && !document.hidden)poll=setTimeout(()=>play({action:'queue-pulse'}),3000);
  $('room').hidden=!room;
  $('menu').hidden=!!room || ['running','starting'].includes(race?.status);
  $('solo').hidden=$('custom').hidden=$('view-picker').hidden=$('guide-start').hidden=!!waiting;
  if(waiting)$('multi').open=true;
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
  const wasChoosing=$('race').contains(document.activeElement);
  const panel=$('race');
  panel.replaceChildren();
  updateRoute(race);

  $('screen-title').textContent=!race?'Online Play':['running','starting'].includes(race.status)?'Race in progress':'Race summary';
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
  const objective=element('section','');
  objective.className='panel online-objective target';
  const label=element('p','Destination');
  label.className='route-label';
  objective.append(label,element('h2',race.destination));
  const metrics=element('div','');
  metrics.className='metric-strip';
  function metric(label,value){
    const cell=element('div',''),readout=element('strong',value);
    cell.append(element('span',label),readout);
    metrics.append(cell);
    return readout;
  }
  const time=race.status==='running'?metric('Time left',''):null;
  if(time)time.setAttribute('role','timer');
  metric('Hops taken',race.hops+(race.hops===1?' hop':' hops'));
  metric('Shortest route',race.minimum===null?'Hidden':String(race.minimum));
  if(race.hopBudget!==null)metric('Hop budget',String(race.hopBudget));
  objective.append(element('small',race.ranked?'ranked':'custom'));
  panel.append(objective,metrics);
  const content=element('section','');
  content.className='panel current-panel';
  panel.append(content);
  if(race.status!=='running'){
    if($('rankings').open)refreshLeaderboard().catch(report);
    if($('progress').open)refreshProgress().catch(report);
    content.append(element('h2',({complete:'Finished',quit:'Quit',timeout:'Time expired',resolved:'Auto-resolved',failed:'Hop budget exhausted'})[race.status]),
      element('p',race.points===null?'Unscored':race.points+' points'));
    if(race.cost)content.append(element('p','Time reward '+race.cost.timeReward+'/400 · prediction credit +'+race.cost.predictionCredit+' · prediction penalty −'+race.cost.predictionPenalty));
    if(race.solution){
      const route=element('ol','');
      route.append(...race.solution.map(title=>element('li',title)));
      content.append(route);
    }
    return;
  }
  const end=performance.now()+race.remaining;
  const tick=()=>{
    const seconds=Math.max(0,Math.ceil((end-performance.now())/1000));
    time.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    if(!seconds){clearInterval(clock);play();}
  };
  clock=setInterval(tick,500);
  tick();
  const currentLabel=element('p','Current paper');
  currentLabel.className='route-label';
  const currentTitle=element('h2',race.current);
  currentTitle.tabIndex=-1;
  content.append(currentLabel,currentTitle,element('h3','Choose a citation'));
  if(race.prediction!==null)content.append(element('p','Predicted '+race.prediction+' hops'));
  if(race.hint>0)content.append(action('Link hint (−50 points)',()=>play({id,sequence,action:'hint'})));
  if(race.backtrack)content.append(action('Return along your route',()=>play({id,sequence,action:'backtrack'})));
  if(race.rescue)content.append(element('p','Rescue narrowed the choices (−150 points).'));
  renderChoices(content,race,destination=>play({id,sequence,action:'move',destination}));
  if(wasChoosing)currentTitle.focus();
  if(race.resolve!==null)content.append(action('Auto-resolve ('+race.resolve+' points)',()=>{
    if(confirm('End this race and see the solution?'))play({id,sequence,action:'resolve'});
  }));
  content.append(action('Quit race',()=>{if(confirm('Quit without scoring?'))play({id,sequence,action:'quit'});}));
}

boot().catch(report);
