import {shareFragment,parseFragment,MODIFIERS,noLinkHelp,randomChallenge,maxPredictedHops,filterLinks,pageSlice} from '/play/core.mjs';
import {citationCard,CITATION_VIEWS,citationContext,fogOppositeDirection} from '/play/citation-views.mjs';
import {$,api,identity,report} from './page.mjs';
import {projection} from './projection.mjs';
let playerName;
const mode=location.pathname.split('/').pop().replace('.html','');
const pageTitle=$('screen-title').textContent;
let wasRacing=false;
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
if(mode==='solo'){
  $('start').onclick=()=>play({action:'start'});
  $('daily').onclick=()=>play({action:'daily'});
}
let viewSettings={};
let viewMode='list',viewRaceId=null,returnDirection=null;
function setupView(){
  const view=$('citation-view').value;
  $('view-description').textContent=CITATION_VIEWS[view]?.description??'Search and select a legal citation from the classic list.';
  if(view==='fog')$('target-hint').checked=false;
}
let challengeOptions=[],optionsRequest=0,edition;
let selectionNotice='';
function setupRules(){
  const modifier=$('modifier').value;
  $('rule-description').textContent=MODIFIERS[modifier].description;
  $('target-hint').disabled=modifier==='hardcore';
  if($('target-hint').disabled)$('target-hint').checked=false;
  $('link-hints').disabled=noLinkHelp(modifier);
  if($('link-hints').disabled)$('link-hints').checked=false;
}
function sharedSettings(){
  const params=new URLSearchParams(location.hash.slice(1));
  const view=params.get('view')??'list',links=params.get('links')??'on';
  if(params.getAll('view').length>1||params.getAll('links').length>1||
    !Array.from($('citation-view').options).some(o=>o.value===view)||!['on','off'].includes(links))throw Error('Invalid shared challenge settings.');
  params.delete('view');params.delete('links');
  const pin=parseFragment('#'+params);
  if(!pin)throw Error('Invalid shared challenge.');
  return {...pin,view,linkHints:links==='on'};
}
async function copyChallenge(){
  const challenge=selectedChallenge();
  if(!challenge)return;
  const url=new URL('./custom.html',location.href);
  const params=new URLSearchParams(shareFragment(edition,challenge.id,Number($('duration').value),
    $('target-hint').checked,$('modifier').value).slice(1));
  params.set('view',$('citation-view').value);params.set('links',$('link-hints').checked?'on':'off');
  url.hash=params.toString();
  try{await navigator.clipboard.writeText(url.href);$('message').textContent='Challenge link copied.';}
  catch{
    $('copy-label').hidden=$('challenge-url').hidden=false;
    $('challenge-url').value=url.href;$('challenge-url').focus();$('challenge-url').select();
  }
}
function replaceOptions(select,items,value){
  select.replaceChildren(...items.map(([id,label])=>{const option=element('option',label);option.value=id;return option;}));
  if(items.some(([id])=>String(id)===String(value)))select.value=value;
}
function selectedChallenge(){return challengeOptions.find(c=>c.id===$('challenge').value);}
function refreshPrediction(){
  const c=selectedChallenge(),p=$('prediction');
  p.value='';p.disabled=!c||!$('link-hints').checked;
  if(c){p.min=c.minHops;p.max=Math.min(maxPredictedHops(c.minHops),$('modifier').value==='limited'?c.minHops+2:Infinity);}
  $('challenge-info').textContent=c?c.start+' → '+c.target+' · '+c.minHops+' hops · '+c.direction:(selectionNotice||'No valid challenge under these rules.');
  $('share-challenge').disabled=$('custom-start').disabled=!c;
}
function fillChallenges(shuffle=false){
  const eligible=challengeOptions.filter(c=>c.minHops<=Number($('cap').value));
  const chosen=shuffle?randomChallenge(eligible,$('challenge').value,Number($('cap').value))?.id:$('challenge').value;
  replaceOptions($('challenge'),challengeOptions.map(c=>[c.id,c.minHops+' hops · '+c.start+' → '+c.target]),chosen);
  if(selectionNotice){
    const placeholder=new Option('Choose a challenge','',true,true);
    placeholder.disabled=true;
    $('challenge').prepend(placeholder);
    $('challenge').value='';
  }
  refreshPrediction();
}
async function loadOptions(pinned=null){
  const request=++optionsRequest;
  challengeOptions=[];
  $('custom-start').disabled=$('share-challenge').disabled=true;
  $('challenge').replaceChildren();
  $('challenge-url').hidden=$('copy-label').hidden=true;
  const modifier=pinned?(pinned.modifier??'standard'):$('modifier').value;
  const data=await api('options?modifier='+encodeURIComponent(modifier));
  if(request!==optionsRequest)return;
  edition=data.version;
  challengeOptions=data.challenges;
  replaceOptions($('modifier'),data.modifiers.map(m=>[m.id,m.label]),data.modifier);
  replaceOptions($('cap'),data.hopLengths.map(n=>[n,'Up to '+n+' hops']),data.hopLengths.at(-1));
  setupRules();
  if(pinned && (pinned.version!==edition || !challengeOptions.some(c=>c.id===pinned.challenge))){
    selectionNotice='This shared edition or challenge is unavailable. Choose a challenge or shuffle.';
  }
  fillChallenges(!pinned&&!selectionNotice);
  if(pinned&&!selectionNotice){
    $('challenge').value=pinned.challenge;
    $('duration').value=String(pinned.duration);
    $('citation-view').value=pinned.view;setupView();
    $('target-hint').checked=pinned.targetHint;
    $('link-hints').checked=pinned.linkHints;
    setupRules();refreshPrediction();
  }
}
function setupCustom(){
  $('share-challenge').onclick=()=>copyChallenge().catch(report);
  $('custom-form').addEventListener('change',()=>{$('challenge-url').hidden=$('copy-label').hidden=true;});
  $('citation-view').onchange=setupView;
  setupView();
  $('modifier').onchange=()=>loadOptions().catch(report);
  $('cap').onchange=()=>{$('challenge-url').hidden=$('copy-label').hidden=true;};
  $('challenge').onchange=()=>{selectionNotice='';refreshPrediction();};
  $('link-hints').onchange=refreshPrediction;
  $('shuffle').onclick=()=>{selectionNotice='';$('challenge-url').hidden=$('copy-label').hidden=true;fillChallenges(true);};
  $('custom-form').onsubmit=event=>{
    event.preventDefault();
    if(!selectedChallenge()||!$('custom-form').reportValidity())return;
    play({action:'start',settings:{edition,modifier:$('modifier').value,duration:Number($('duration').value),
      maxHops:Number($('cap').value),challenge:$('challenge').value,view:$('citation-view').value,targetHint:$('target-hint').checked,
      linkHints:$('link-hints').checked,predictedHops:$('prediction').disabled||$('prediction').value===''?null:Number($('prediction').value)}});
  };
  function openSharedChallenge(){
    selectionNotice='';
    let pin;
    if(location.hash){
      try{pin=sharedSettings();}
      catch{selectionNotice='This shared link is invalid. Choose a challenge or shuffle.';}
    }
    loadOptions(pin).catch(report);
  }
  window.addEventListener('hashchange',openSharedChallenge);
  openSharedChallenge();
}
if(mode==='multiplayer'){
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
}
for(const name of ['launch','leave'])$(name).onclick=()=>play({action:name,code:invite});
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
function render({race,room,waiting}){
  if((room || waiting) && mode!=='multiplayer'){
    location.replace('./multiplayer.html');
    return;
  }
  inQueue=waiting;
  if(mode==='multiplayer'){
    $('queue-status').hidden=$('dequeue').hidden=!waiting;
    $('queue-status').textContent=waiting?'Waiting for another anonymous player. Keep this tab open.':'';
    $('enqueue').hidden=$('private').hidden=!!waiting;
    if(waiting && !document.hidden)poll=setTimeout(()=>play({action:'queue-pulse'}),3000);
  }
  const active=['running','starting'].includes(race?.status);
  $('room').hidden=!room;
  $('setup').hidden=!!room || active;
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
  const wasChoosing=$('race').contains(document.activeElement);
  const panel=$('race');
  panel.replaceChildren();
  $('screen-title').textContent=active?'Race in progress':pageTitle;
  if(!active){
    if(wasRacing && race){
      const outcome=({complete:'Finished',quit:'Race ended',timeout:'Time expired',resolved:'Race ended',failed:'Hop budget exhausted'})[race.status];
      $('message').textContent=outcome+(race.points===null?'': ' · '+race.points+' points');
    }
    wasRacing=false;
    return;
  }
  wasRacing=true;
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
  const objective=element('p','Destination · '+race.destination);
  objective.className='race-destination';
  const metrics=element('div','');
  metrics.className='metric-strip';
  function metric(label,value){
    const cell=element('div',''),readout=element('strong',value);
    cell.append(element('span',label),readout);
    metrics.append(cell);
    return readout;
  }
  const time=metric('Time left','');
  time.setAttribute('role','timer');
  metric('Hops taken',race.hops+(race.hops===1?' hop':' hops'));
  metric('Shortest route',race.minimum===null?'Hidden':String(race.minimum));
  if(race.hopBudget!==null)metric('Hop budget',String(race.hopBudget));
  objective.append(element('small',race.ranked?' · ranked':' · custom'));
  panel.append(objective,metrics);
  const content=element('section','');
  content.className='panel current-panel';
  panel.append(content);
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
  content.append(action('Quit race',()=>{if(confirm('Quit without scoring?'))play({id,sequence,action:'quit'});}));
}

window.addEventListener('pageshow', event=>{if(event.persisted && playerName)play();});

async function boot(){
  playerName=await identity;
  $('home').hidden=false;
  await play();
  if(mode==='custom')setupCustom();
}
boot().catch(report);
