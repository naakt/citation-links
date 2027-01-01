import {shareFragment,parseFragment,MODIFIERS,noLinkHelp,randomChallenge,maxPredictedHops,filterLinks,pageSlice} from '/play/core.mjs';
import {citationDirection,citationCard,CITATION_VIEWS,citationContext,fogOppositeDirection} from '/play/citation-views.mjs';
import {$,api,report} from './api.mjs';
import {startPage} from './page.mjs';
import {ghostHopCount} from '/play/pace.mjs';
import {projection} from './projection.mjs';

const session=startPage();
let playerName;
const mode=location.pathname.split('/').pop().replace('.html','');
const pageTitle=$('screen-title').textContent;
let wasRacing=false,displayedRace=null,paceRequest,paceRace;
function paceFor(race){
  if(mode!=='custom'||race.ranked||race.modifier==='blind'||!race.paceEnabled)return null;
  if(paceRace!==race.id){
    paceRace=race.id;
    paceRequest=api('pace').then(({pace})=>pace?.id===race.id?pace:null);
  }
  return paceRequest;
}
let activeRequest=null,clock,poll,queued,lastRace,invite,inQueue=false;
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
function reportWithRefresh(error){
  report(error);
  $('message').append(' ',action('Refresh',()=>location.reload()));
}
async function explainJoinConflict(joinUrl){
  if(location.href!==joinUrl)return;
  let activity;
  try{
    activity=await api('activity');
  }catch{
    if(location.href===joinUrl)$('message').textContent='Could not check your current game. Try joining again.';
    return;
  }
  if(location.href!==joinUrl)return;
  if(activity.mode){
    $('message').textContent='Finish or leave your current activity, then try joining this room again.';
    return;
  }
  $('message').textContent='This room may have started or closed. Try again or ask the host for a new link.';
}
function changesRace(input){
  return input?.sequence!==undefined&&input.action!=='room-poll';
}
async function play(input=mode==='multiplayer'?{action:'state',includeQueueCount:true}:{action:'state'}){
  const raceAction=changesRace(input);
  if(raceAction){
    const race=currentState?.race;
    if(race?.id!==input.id||race.sequence!==input.sequence||race.status!=='running')return;
    if(changesRace(activeRequest)||changesRace(queued))return;
    const status=$('race-action-status');
    if(status)status.textContent=input.action==='move'||input.action==='backtrack'?'Confirming hop…':'Updating race…';
  }
  if(activeRequest){
    // Polls can run again after the pending request; preserve the player's queued action.
    if(!['state','room-poll','queue-pulse'].includes(input.action)&&!changesRace(queued))queued=input;
    return;
  }
  const requestUrl=location.href;
  clearTimeout(poll);
  activeRequest=input;
  try{
    const foreground=!['queue-pulse','room-poll'].includes(input.action)&&(input.action!=='state'||!currentState);
    const state=await api('race',input,foreground);
    if(!['state','room-poll'].includes(input.action)||!lastRace)$('message').textContent='';
    if(input.action==='queue-to-solo' && !state.room && state.race?.status==='running'){
      location.assign(state.race.mode==='custom'?'./custom.html':'./solo.html');
      return;
    }
    render(state.sameRace?{...currentState,room:state.room}:state);
  }catch(error){
    if(error.code==='room_full'){
      if(location.href===requestUrl&&input.code===(invitationCode()??$('code').value.trim().toLowerCase())){
        const back=element('a','Back to multiplayer options');
        back.href='./multiplayer.html';
        back.onclick=event=>{
          if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
          event.preventDefault();
          dismissInvite();
          $('code').value='';
          $('message').replaceChildren();
          $('enqueue').focus();
        };
        const notice=element('span',error.message+' (HTTP 429)');
        notice.id='room-full-notice';
        back.setAttribute('aria-describedby',notice.id);
        $('message').replaceChildren(notice,' ',back);
        back.focus();
      }
    }else if(raceAction&&error.status===409){
      queued={action:'state'};
    }else if(input.action==='join'&&error.status===409){
      await explainJoinConflict(requestUrl);
    }else{
      reportWithRefresh(error);
    }
    if(inQueue && !document.hidden)poll=setTimeout(()=>play({action:'queue-pulse'}),5000);
  }finally{
    if(raceAction){
      const status=$('race-action-status');
      if(status)status.textContent='';
    }
    activeRequest=null;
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
  $('challenge-info').textContent=c?c.start+' → '+c.target+' · '+c.minHops+' hops · '+c.direction:(selectionNotice||'No matching challenges. Clear the title search or raise the hop limit.');
  $('share-challenge').disabled=$('custom-start').disabled=!c;
}
function fillChallenges(shuffle=false){
  const query=$('challenge-search').value.trim().toLowerCase();
  const eligible=challengeOptions.filter(c=>c.minHops<=Number($('cap').value)&&(!query||(c.start+' '+c.target).toLowerCase().includes(query)));
  const chosen=shuffle&&eligible.length?randomChallenge(eligible,$('challenge').value,Number($('cap').value))?.id:$('challenge').value;
  replaceOptions($('challenge'),eligible.map(c=>[c.id,c.minHops+' hops · '+c.start+' → '+c.target]),chosen);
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
  function filterChallenges(){
    selectionNotice='';$('challenge-url').hidden=$('copy-label').hidden=true;fillChallenges();
  }
  $('cap').onchange=filterChallenges;
  $('challenge-search').oninput=filterChallenges;
  $('challenge-search').onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
  $('challenge').onchange=()=>{selectionNotice='';refreshPrediction();};
  $('link-hints').onchange=refreshPrediction;
  $('shuffle').onclick=()=>{selectionNotice='';$('challenge-url').hidden=$('copy-label').hidden=true;fillChallenges(true);};
  $('custom-form').onsubmit=event=>{
    event.preventDefault();
    if(!selectedChallenge()||!$('custom-form').reportValidity())return;
    play({action:'start',settings:{edition,modifier:$('modifier').value,duration:Number($('duration').value),
      maxHops:Number($('cap').value),challenge:$('challenge').value,view:$('citation-view').value,targetHint:$('target-hint').checked,
      paceEnabled:$('pace-enabled').checked,linkHints:$('link-hints').checked,predictedHops:$('prediction').disabled||$('prediction').value===''?null:Number($('prediction').value)}});
  };
  function openSharedChallenge(){
    selectionNotice='';$('challenge-search').value='';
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
let currentState;
function invitationCode(){
  return /^#join=([a-f0-9]{16})$/i.exec(location.hash)?.[1].toLowerCase();
}
function clearFullRoomNotice(){
  if($('room-full-notice'))$('message').replaceChildren();
}
function dismissInvite(){
  clearFullRoomNotice();
  history.replaceState(null,'',location.pathname+location.search);
  $('invitation').hidden=true;
  if($('join'))$('join').hidden=false;
}
function presentInvitation(){
  if(!currentState)return;
  const code=invitationCode();
  const {room,race,waiting}=currentState;
  $('invitation').hidden=!code;
  if($('join'))$('join').hidden=!!code;
  if(!code)return;
  if(room?.code===code){dismissInvite();return;}
  const occupied=room||waiting||['running','starting'].includes(race?.status);
  $('accept-invite').disabled=Boolean(occupied);
  $('invite-detail').textContent=occupied?'Finish or leave your current activity to join this room.':'Join your friend in room '+code+'. The host starts the race.';
  $('accept-invite').onclick=()=>play({action:'join',code});
}
window.addEventListener('hashchange',()=>{
  clearFullRoomNotice();
  presentInvitation();
});
$('dismiss-invite').onclick=dismissInvite;
$('invite-link').onclick=event=>event.target.select();
$('share-room').onclick=async()=>{
  const url=$('invite-link').value;
  if(!url)return;
  if(navigator.share){
    try{await navigator.share({title:'Join my Research Race room',url});return;}
    catch(error){if(error.name==='AbortError')return;}
  }
  try{
    await navigator.clipboard.writeText(url);
    $('share-status').textContent='Invite link copied.';
  }catch{
    $('invite-link').focus();
    $('invite-link').select();
    $('share-status').textContent='Copy the selected link to invite your friends.';
  }
};
if(mode==='multiplayer'){
  $('enqueue').onclick=()=>play({action:'enqueue'});
  $('queue-solo').onclick=()=>play({action:'queue-to-solo'});
  $('dequeue').onclick=()=>play({action:'dequeue'});
  document.addEventListener('visibilitychange',()=>{
    if(inQueue && !document.hidden)play({action:'queue-pulse'});
  });
  $('create').onclick=()=>play({action:'create'});
  $('code').addEventListener('input',clearFullRoomNotice);
  $('join').onsubmit=event=>{
    event.preventDefault();
    play({action:'join',code:$('code').value.trim().toLowerCase()});
  };
}
$('ready').onclick=()=>play({action:'ready',id:currentState.race.id,code:invite,ready:!currentState.room.ready.includes(playerName)});
$('rematch').onclick=()=>play({action:'rematch',id:currentState.race.id,code:invite});
for(const name of ['launch','leave'])$(name).onclick=()=>play({action:name,code:invite});
function renderChoices(panel,serverRace,submit){
  const data=projection(serverRace),{choices,race,model}=data;
  if(viewRaceId!==serverRace.id){
    viewRaceId=serverRace.id;viewSettings={};viewMode=serverRace.presentation;returnDirection=null;}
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
  const tools=element('div','');
  tools.id='citation-tools';
  tools.setAttribute('role','group');
  tools.setAttribute('aria-label','Citation controls');
  tools.append(viewControl);
  if(serverRace.hint>0)tools.append(action('Link hint (−50 points)',()=>play({id:serverRace.id,sequence:serverRace.sequence,action:'hint'})));
  panel.before(tools);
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
    const b=citationCard(paper,[paper.authors,paper.year].filter(Boolean).join(' · '),citationDirection(relation),paper.goal);
    b.classList.add('choice');
    b.onclick=()=>submit(paper.id);
    return b;
  }
  function draw(){
    search.hidden=locked||choices.length===1&&!search.value;
    const filtered=locked?choices:filterLinks(choices,search.value);
    const count=choices.length;
    const summary=search.value?filtered.length+' of '+count+' citations':count+(count===1?' citation':' citations');
    controls.textContent=summary+' · One hop per citation';
    field.dataset.citationView=viewMode;
    if(viewMode!=='metro')field.replaceChildren();
    paging.hidden=true;
    if(viewMode!=='list'){
      const ctx=citationContext(model,race,filtered,viewMode,index,viewSettings);index=ctx.page.index;
      CITATION_VIEWS[viewMode].render(field,ctx,{card,page:(n,side)=>{
        index=n;
        clear();
        const selector=side==='dungeon'?'[data-dungeon-pages]':'[data-citation-page="'+side+'"]:enabled';
        (field.querySelector(selector)??field.querySelector('[data-paper-id]'))?.focus({preventScroll:true});
      },returnDirection,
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
    if(!filtered.length && search.value){
      const reset=action('Clear filter',()=>{search.value='';index=0;clear();search.focus();});
      field.append(reset);
    }
  }
  // Fog uses the shared compass's delegated click/keyboard behavior. No local move.
  field.onclick=event=>{const tile=event.target.closest('button[data-atlas-direction][data-paper-id]');if(!tile||viewMode!=='fog')return;
    if(!choices.some(x=>x.paper.id===tile.dataset.paperId))return;
    returnDirection=fogOppositeDirection(tile.dataset.atlasDirection);submit(tile.dataset.paperId);
  };
  select.onchange=()=>{viewMode=select.value;index=0;clear();};
  search.oninput=()=>{index=0;clear();};
  const filters=element('div','');
  filters.className='citation-filters';
  filters.append(controls,search);
  panel.append(filters,field,paging);
  draw();
}
function appendRouteHistory(panel,route){
  if(route.trail.length<2)return;
  const titles=new Map(route.papers.map(paper=>[paper.id,paper.title]));
  const previous=element('p','From '+titles.get(route.trail.at(-2)));
  previous.className='previous-paper';
  const details=element('details','');
  details.className='travelled-route';
  details.append(element('summary','View route'));
  // Build just one page after the rider opens the route. Repeated paper IDs
  // are separate visits. The server numbers Backtrack events by arrival hop.
  details.addEventListener('toggle',()=>{
    if(!details.open||details.querySelector('ol'))return;
    const returns=new Set(route.returns);
    const list=element('ol','');
    list.setAttribute('aria-label','Travelled papers by hop');
    const pageSize=12;
    let index=Math.floor((route.trail.length-1)/pageSize);
    const earlier=action('Earlier stops',()=>{index--;draw();if(earlier.disabled)later.focus();});
    const later=action('Later stops',()=>{index++;draw();if(later.disabled)earlier.focus();});
    function draw(){
      const page=pageSlice(route.trail,index,pageSize);
      list.start=page.start;
      list.replaceChildren(...page.items.map((id,offset)=>{
        const hop=page.start+offset;
        const item=element('li',titles.get(id)+(returns.has(hop)?' · Backtrack':''));
        if(hop===route.trail.length-1)item.setAttribute('aria-current','step');
        return item;
      }));
      earlier.disabled=index===0;
      later.disabled=index===page.pages-1;
    }
    details.append(list);
    if(route.trail.length>pageSize)details.append(earlier,later);
    draw();
  });
  panel.append(previous,details);
}
function render(state){
  currentState=state;
  presentInvitation();
  const {race,room,waiting}=state;
  const shareable=room?.kind==='private' && room.phase==='waiting';
  const link=shareable?new URL('./multiplayer.html#join='+room.code,location.href).href:'';
  if($('invite-link').value!==link){
    $('invite-link').value=link;
    $('share-status').textContent='';
  }
  $('room-sharing').hidden=!shareable;

  if((room || waiting) && mode!=='multiplayer'){
    location.replace('./multiplayer.html');
    return;
  }
  inQueue=waiting;
  if(mode==='multiplayer'){
    const count=$('queue-count');
    count.hidden=!Number.isInteger(state.queueCount);
    if(!count.hidden){
      const label=state.queueCount===1?'player':'players';
      const text=state.queueCount+' '+label+' waiting at last check'+(waiting?' (including you).':'.');
      if(count.textContent!==text)count.textContent=text;
    }
    $('queue-status').hidden=$('dequeue').hidden=$('queue-solo').hidden=!waiting;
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
    if(waiting&&room.kind==='private'){
      const count=room.players.length;
      const capacity=room.capacity;
      $('invite').append(' · '+count+' of '+capacity+' players'+(count===capacity?' · Room full':''));
      if(count>capacity)$('invite').append('. Players must leave until six remain before starting.');
    }
    $('launch').disabled=room.players.length<2||room.players.length>room.capacity;
    const finishedPrivate=room.phase==='finished' && room.kind==='private';
    $('rematch-panel').hidden=!finishedPrivate;
    if(finishedPrivate){
      const ready=room.ready.includes(playerName);
      $('ready').textContent=ready?'Cancel ready':'Ready for another round';
      $('rematch').hidden=!host;
      $('rematch').disabled=!ready||room.ready.length<2||room.ready.length>room.capacity;
      const count=room.ready.length+' of '+room.players.length+' ready';
      if($('ready-count').textContent!==count)$('ready-count').textContent=count;
      $('invite').textContent=host?'Start when at least two players, including you, are ready.':'Choose Ready to join the next round with this host.';
    }
    $('leave').hidden=room.phase==='racing';
    $('leave').textContent=waiting && host?'Close room':'Leave room';
    const lines=room.players.map(p=>p.name+(p.name===playerName?' (you)':'')+
      (finishedPrivate && room.ready.includes(p.name)?' · Ready':'')+(waiting?'':' · '+p.status+' · '+p.hops+(p.hops===1?' hop':' hops')+(p.points==null?'':' · '+p.points+' points')));
    if($('players').textContent!==lines.join(''))$('players').replaceChildren(...lines.map(line=>element('li',line)));
    if(room.phase!=='finished'||finishedPrivate){
      const request=race?{action:'room-poll',id:race.id,sequence:race.sequence,status:race.status}:undefined;
      poll=setTimeout(()=>play(request),document.hidden?10000:3000);
    }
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
      $('message').textContent=(race.mode==='solo'&&!race.ranked?'Daily · unranked · ':'')+outcome+(race.points===null?'': ' · '+race.points+' points');
      const review=element('a','Review my route');
      review.href='./dossier.html';
      $('message').append(' · ',review);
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
  const firstRunningFrame=displayedRace!==id;
  displayedRace=id;
  const objective=element('section','');
  objective.className='panel race-destination';
  const goalLabel=element('p','Your goal · Reach this paper');
  goalLabel.className='route-label';
  objective.append(goalLabel,element('h2',race.destination));
  const currentPaper=element('section','');
  currentPaper.className='panel current-panel';
  const currentLabel=element('p','You are here · Current paper');
  currentLabel.className='route-label';
  currentLabel.id='current-paper-label';
  const currentTitle=element('h2',race.current);
  currentTitle.tabIndex=-1;
  currentTitle.setAttribute('aria-describedby',currentLabel.id);
  currentPaper.append(currentLabel,currentTitle);
  if(race.currentMeta)currentPaper.append(element('p',race.currentMeta));
  const skip=element('a','See choices ↓');
  skip.href='#next-citation';skip.className='choices-shortcut';
  skip.onclick=event=>{
    event.preventDefault();
    const first=panel.querySelector('.online-choices :is(.choice,[data-atlas-direction][data-paper-id],[data-inspect-id]):enabled');
    const target=first??$('next-citation');
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center'});
  };
  appendRouteHistory(currentPaper,race.route);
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
  const kind=race.ranked?'ranked':race.mode==='solo'?'Daily · unranked':'custom';
  objective.append(element('small',kind));
  panel.append(objective,currentPaper,skip,metrics);
  const content=element('section','');
  content.className='panel citation-panel';
  content.setAttribute('aria-labelledby','next-citation');
  panel.append(content);
  const request=paceFor(race);
  let comparison;
  const paceText=element('p','');
  if(request){
    content.append(paceText);
    request.then(pace=>{
      if(!paceText.isConnected)return;
      comparison=pace;
      if(!pace?.times.length)paceText.textContent='Finish this challenge with these settings to record a pace.';
    }).catch(()=>{paceText.textContent='Pace unavailable.';paceRace=null;});
  }
  const end=performance.now()+race.remaining;
  const tick=()=>{
    const seconds=Math.max(0,Math.ceil((end-performance.now())/1000));
    time.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    if(comparison?.times.length){
      const elapsed=race.duration*1000-Math.max(0,end-performance.now());
      const hops=ghostHopCount(comparison,elapsed);
      paceText.textContent='Your best pace: '+hops+' hops · now: '+race.hops+' hops';
    }
    if(!seconds){clearInterval(clock);play();}
  };
  clock=setInterval(tick,500);
  tick();
  if(race.unreachable)content.append(element('p',race.backtrack?'Dead end. Return along your route to try a different citation.':'The destination is unreachable under these rules.'));
  const next=element('h2',race.choices.length===1?'Follow the only citation':'Choose your next citation');
  next.id='next-citation';next.tabIndex=-1;
  const actionStatus=element('span','');
  actionStatus.id='race-action-status';
  actionStatus.setAttribute('role','status');
  content.append(next,actionStatus);
  if(race.hops===0 && race.presentation==='list')content.append(element('p','Choose a linked paper below to move one hop toward the destination.'));
  if(race.prediction!==null)content.append(element('p','Predicted '+race.prediction+' hops'));
  if(race.backtrack){
    const target=race.route.papers.find(paper=>paper.id===race.backtrackTarget);
    const label=target?'Retrace route to '+target.title+' · 1 hop':'Return along your route · 1 hop';
    content.append(action(label,()=>play({id,sequence,action:'backtrack'})));
  }
  if(race.rescue)content.append(element('p','Rescue narrowed the choices (−150 points).'));
  renderChoices(content,race,destination=>play({id,sequence,action:'move',destination}));
  if(firstRunningFrame){
    currentTitle.focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
  }else if(wasChoosing)currentTitle.focus();
  panel.append(action('Quit race',()=>{if(confirm('Quit without scoring?'))play({id,sequence,action:'quit'});}));
}

window.addEventListener('pageshow', event=>{if(event.persisted && playerName)play();});

async function boot(){
  const {player,state}=await session;
  playerName=player;
  $('home').hidden=false;
  if(state)render(state);
  else await play();
  if(mode==='custom')setupCustom();
}
boot().catch(reportWithRefresh);
