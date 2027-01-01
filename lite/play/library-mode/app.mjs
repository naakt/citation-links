import {LibraryClock} from './daylight.mjs';
import {distance} from './levels.mjs';
import {loadManifest,loadLevels,loadCatalogue} from './content.mjs';
import {createScene} from './scene-loader.mjs';
import {PROFILES,resolveProfile,AdaptiveQuality} from './graphics.mjs';
import {buildCatalog,LibraryGame,prepareLibrary,angleDelta,clamp,stackCode} from './engine.mjs';
import {Renderer} from './renderer.mjs';
import {bookArt} from './art-data.mjs';
import {drawBookCover} from './art-textures.mjs';
const $=id=>document.getElementById(id),scene=$('scene'),map=$('map'),mc=map.getContext('2d');const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const clock=new LibraryClock(reduced);
let lastMinute=-1;
function showClock(){
  if(lastMinute===clock.minutes)return;
  lastMinute=clock.minutes;
  $('hour').value=String(lastMinute);
  $('hour').setAttribute('aria-valuetext',clock.label);
  $('clock').textContent=clock.label;
}
$('time-mode').value=clock.mode;
$('time-mode').addEventListener('change',()=>{
  clock.mode=$('time-mode').value;
  clock.advance(0);
  showClock();
  preview();
});
$('hour').addEventListener('input',()=>{
  clock.setMinutes(Number($('hour').value));
  $('time-mode').value=clock.mode;
  showClock();
  preview();
});
showClock();
const KEY={w:'w',a:'a',s:'s',d:'d',arrowup:'w',arrowdown:'s',arrowleft:'a',arrowright:'d'};
const hints={coarse:matchMedia('(pointer: coarse)').matches,memory:navigator.deviceMemory||0,cores:navigator.hardwareConcurrency||0};
let manifest,LEVELS=[],catalogueId,renderer,catalog,game,levelIndex=0,challengeIndex=0,focus=null,camera='first',yaw=0,pitch=0,targetYaw=0,targetPitch=0,lantern=true,dust=true,effects=!reduced,routeOn=true,keys=new Set(),drag=null,loadRevision=0,last=0,uiTime=0,lastRender=0,nextRender=0,raf=0,page=0,loadedLayout=null,loadedPrepared=null,loadedIndex=-1,loadedDetail=null,accumulator=0,loadController=null,suspended=false,contextLost=false;
let profileName=resolveProfile('auto',hints),profile=PROFILES[profileName],adaptive=new AdaptiveQuality(profile);
let previewKey=null;
const PAGE_SIZE=8,seed=()=>Math.floor(Math.random()*0xffffffff)>>>0;

let panel=null,stick=null,speaker=null,noticeTimer,objectiveTimer;
const visible=()=>game&&!document.hidden&&!suspended&&!contextLost;
function setText(id,value){
  if($(id).textContent!==value)$(id).textContent=value;
}
function status(message){
  clearTimeout(noticeTimer);
  if(panel===$('pause-menu')){
    $('pause-message').textContent=message;
    return;
  }
  $('status').textContent=message;
  $('status').hidden=false;
  $('interact').hidden=true;
  noticeTimer=setTimeout(()=>{$('status').hidden=true},3200);
}
function showLoading(message){
  $('loading').hidden=false;
  $('load-state').textContent=message;
  $('load-state').hidden=false;
  $('retry').hidden=true;
  $('library-exit').hidden=true;
  $('pause-message').textContent=message;
}
function fail(message){
  closePage();
  showLoading(message);
  $('retry').hidden=false;
  $('library-exit').hidden=false;
}
function choiceText(i){return catalog.papers[i].title}
function button(text,action,attrs={}){const b=document.createElement('button');b.type='button';b.textContent=text;for(let [k,v] of Object.entries(attrs))b.setAttribute(k,v);b.addEventListener('click',action);return b}
function setControls(busy){for(const id of ['level','new-game','graphics','catalogue'])$(id).disabled=busy;for(const id of ['camera','interact','walk','retrieve'])$(id).disabled=busy}
function resetClock(){last=0;lastRender=0;nextRender=0;uiTime=0;accumulator=0}

function clearInput(){
  keys.clear();
  drag=null;
  stick=null;
  $('stick').hidden=true;
}
function stopFrames(){
  clearInput();
  if(raf)cancelAnimationFrame(raf);
  raf=0;
  resetClock();
}
function schedule(){
  if(visible()&&!panel&&!raf)raf=requestAnimationFrame(frame);
}
// While paused, paint one frame only when a setting changes.
function preview(){
  if(visible()&&panel&&!raf)raf=requestAnimationFrame(()=>{
    raf=0;
    if(visible())renderer.render(game,camera,yaw,pitch,0,lantern,clock.hour);
  });
}
function suspend(){suspended=true;stopFrames()}
function hideClue(){
  speaker=null;
  $('npc-dialog').hidden=true;
}
function openPage(id){
  if(!visible())return;
  stopFrames();
  hideClue();
  $('status').hidden=true;
  $('objective').classList.remove('reveal');
  if(panel)panel.close();
  panel=$(id);
  $('hud').hidden=true;
  panel.showModal();
  panel.scrollTop=0;
}
function closePage(){
  if(!panel)return;
  stopFrames();
  if(panel===$('journal'))$('plan').open=false;
  panel.close();
  panel=null;
  $('hud').hidden=!game||suspended;
  if(!visible())return;
  focus=null;
  updateHUD();
  scene.focus({preventScroll:true});
  schedule();
}
function pause(){
  showClock();
  showSmoothing();
  $('pause-message').textContent='';
  openPage('pause-menu');
}
function journal(showPlan=false){
  if(!visible())return;
  updateJournal();
  openPage('journal');
  $('plan').open=showPlan;
  if(showPlan){
    $('plan').querySelector('summary').focus();
    $('plan').scrollIntoView({block:'nearest'});
  }
}
function beginLoad(message){
  loadController?.abort();
  loadController=new AbortController();
  suspend();
  setControls(true);
  showLoading(message);
  return {rev:++loadRevision,signal:loadController.signal};
}
function showSmoothing(){
  $('smoothing').textContent=renderer.useEdgeFilter&&!renderer.edgeFilter.failed?'Adaptive edge smoothing enabled.':
    renderer.antialias?'Native anti-aliasing enabled.':'Texture smoothing enabled.';
}
function completeLoad(){
  setControls(false);
  $('load-state').hidden=true;
  $('loading').hidden=true;
  $('pause-message').textContent='';
  showSmoothing();
  suspended=false;
  $('hud').hidden=!!panel;
  if(panel)preview();
  else schedule();
}
function catalogueDetails(){
  $('catalog-info').textContent=`${catalog.papers.length.toLocaleString()} public paper records · ${catalog.challenges.length.toLocaleString()} audited challenges · ${catalog.source}. Literary and imagined books are decorative. ${game?.assignments.onDemand?'Large collection: papers are assigned to shelves as you select citations.':'Every catalogue paper has a physical book.'}`;
}
function selectChallenge(){if(!catalog)return;const previous=challengeIndex;challengeIndex=Math.floor(Math.random()*catalog.challenges.length);if(challengeIndex===previous&&catalog.challenges.length>1)challengeIndex=(challengeIndex+1)%catalog.challenges.length;}
async function startLevel(index,newChallenge=false){
 const {rev,signal}=beginLoad('Preparing '+LEVELS[index].name+'…');if(newChallenge)selectChallenge();
 game=null;focus=null;hideClue();closePage();
 try{
   const level=LEVELS[index],reuse=loadedIndex===index&&loadedLayout!==null&&loadedDetail===profile.detail;
   let layout=loadedLayout,prepared=loadedPrepared,mesh;
   if(!reuse){const generated=await createScene(level,profile.detail,signal);if(rev!==loadRevision)return;layout=generated.layout;mesh=generated.mesh;prepared=generated.prepared}
   if(rev!==loadRevision||contextLost)return;
   const nextGame=new LibraryGame(level,layout,catalog,catalog.challenges[challengeIndex],seed(),prepared);
   if(!reuse){renderer.upload(level,layout,mesh);loadedLayout=layout;loadedPrepared=prepared;loadedIndex=index;loadedDetail=profile.detail}else renderer.resetScene();
   game=nextGame;levelIndex=index;game.routeOn=routeOn;game.effects=effects;game.dust=dust;game.reduceMotion=reduced;

   camera=level.defaultView;
   $('camera').value=camera;
   yaw=targetYaw=level.yaw;
   pitch=targetPitch=0;
   page=0;
   $('filter').value='';
   $('level').value=String(index);
   $('level-name').textContent=level.name+' · '+level.shelf.toFixed(1)+' m shelves';
   document.documentElement.style.setProperty('--accent',level.accent);
   catalogueDetails();
   completeLoad();
   $('hop-count').textContent='0';
   $('status').hidden=true;
   $('interact').hidden=true;
   announceTask();
   scene.focus({preventScroll:true});
 }catch(e){
   if(rev!==loadRevision||signal.aborted)return;
   fail('Could not open this library. '+e.message);
 }
}
async function changeGraphics(mode){
 if(!renderer||!game||contextLost||suspended)return;
 const name=resolveProfile(mode,hints),next=PROFILES[name];if(name===profileName)return;
 const {rev,signal}=beginLoad('Adjusting graphics…');
 try{
   // Keep the entire session, navigation and shelf assignments. Only replace GPU detail.
   const sceneData=await createScene(game.level,next.detail,signal,true);if(rev!==loadRevision||contextLost)return;
   renderer.setProfile(next);renderer.upload(game.level,game.layout,sceneData.mesh);profileName=name;profile=next;adaptive=new AdaptiveQuality(next);loadedDetail=next.detail;
   completeLoad();
 }catch(e){if(rev!==loadRevision||signal.aborted)return;renderer.setProfile(profile);$('graphics').value=profileName;completeLoad();status('Graphics change failed: '+e.message)}
}
async function changeCatalogue(id){
 if(!manifest||id===catalogueId||contextLost||suspended)return;
 const entry=manifest.catalogues.find(e=>e.id===id);if(!entry)return;
 const {rev,signal}=beginLoad('Loading '+entry.name+'…');
 try{
   const next=buildCatalog(await loadCatalogue(entry,signal),{verifyAll:false});if(rev!==loadRevision)return;
   catalog=next;catalogueId=id;challengeIndex=0;await startLevel(levelIndex,true);
 }catch(e){if(rev!==loadRevision||signal.aborted)return;$('catalogue').value=catalogueId;completeLoad();status('Catalogue unavailable: '+e.message)}
}

function announceTask(){
  const task=game.done?'Journey complete':game.selected===null?'Choose a citation':game.current===null?'Find the first paper':game.returning?'Retrace your steps':'Find this paper';
  $('task').textContent=task;
  $('next-title').textContent=game.selected===null?choiceText(game.current):choiceText(game.selected);
  clearTimeout(objectiveTimer);
  $('objective').classList.add('reveal');
  objectiveTimer=setTimeout(()=>$('objective').classList.remove('reveal'),6500);
}
function choose(i){
  if(suspended||!game?.choose(i))return;
  closePage();
  announceTask();
}
function inspect(book){
  focus=book;
  updateBook();
  openPage('book');
}
function retrieve(){
  if(suspended||!game||!game.retrieve(focus))return;
  focus=null;
  page=0;
  $('filter').value='';
  announceTask();
  journal();
}
function talk(npc){
  const hint=game.talk(npc);
  if(!hint){status('Move closer to ask for a clue.');return}
  game.stopAuto();
  speaker=npc;
  $('npc-name').textContent=npc.name;
  $('npc-hint').textContent=hint;
  $('status').hidden=true;
  $('npc-dialog').hidden=false;
  $('interact').hidden=true;
  $('close-dialog').focus({preventScroll:true});
}
function nearbyScholar(){
  let best=null,range=2.2;
  for(const npc of game.npcs){
    const d=distance(npc.pos,game.player.pos);
    if(d>range)continue;
    const screen=renderer.project([npc.pos[0],1.3,npc.pos[2]]);
    if(!screen||Math.abs(screen[0]-50)>39||!game.nav.clearSegment(npc.pos,game.player.pos))continue;
    best=npc;
    range=d;
  }
  return best;
}
function action(){
  if(game.auto.length)return 'Stop walking';
  if(game.nearBook(game.selectedBook))return 'Inspect paper';
  if(game.selected===null)return game.done?'View journey':'Choose a citation';
  return nearbyScholar()?'Ask for a clue':'';
}
function interact(){
  if(!visible()||panel)return;
  if(speaker){hideClue();scene.focus();return}
  if(game.auto.length){game.stopAuto();updateHUD();return}
  if(game.nearBook(game.selectedBook)){inspect(game.selectedBook);return}
  if(game.selected===null){journal();return}
  const npc=nearbyScholar();
  if(npc){talk(npc);return}
  const hit=renderer.pick(game,0,0);
  if(hit?.book)inspect(hit.book);
  else status('Approach a book or scholar. Open the journal for a floor plan.');
}
function updateChoices(){if(!game||suspended)return;const legal=game.legal(),filtered=catalog.search($('filter').value,legal),root=$('choices'),pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));page=clamp(page,0,pages-1);root.replaceChildren();$('choice-count').textContent=`${filtered.length} / ${legal.length}`;$('filter').hidden=legal.length<2;$('choice-pages').hidden=pages===1;$('previous').disabled=page===0;$('next').disabled=page===pages-1;$('page-count').textContent=`${page+1} / ${pages}`;if(!filtered.length){let p=document.createElement('p');p.className='muted';p.textContent=game.done?'Journey complete.':game.current===null?'Retrieve the starting paper.':legal.length?'No matching citations.':'No outgoing connections. Retrace to the previous paper.';root.append(p);return}for(let i of filtered.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)){let b=button('',()=>choose(i),{'aria-pressed':String(game.selected===i)});b.className='choice';let name=document.createElement('span'),tag=document.createElement('small');name.textContent=choiceText(i);tag.textContent=game.relation(i)+(i===game.target?' · Target':game.visitedSet.has(i)?' · Visited':'');b.append(name,tag);root.append(b)}}
function updateBook(){
 const cover=$('book-preview'),design=$('book-design');
 const p=catalog.papers[focus.paperIndex],title=p?p.title:focus.title,art=bookArt(focus.uid),call=`${stackCode(focus.ri)} · Row ${focus.row+1} · ${focus.call}`;
 const category=p?'ACADEMIC PAPER':focus.kind==='classic'?'HISTORIC WORK':'IMAGINED ARCHIVE';
 $('book-title').textContent=title;
 $('book-meta').textContent=p?`${p.authors} · ${p.year} · ${call}`:`${focus.kind==='classic'?'Historical reference · '+focus.author+' · '+focus.period:'Fictional archival tome'} · Decorative only · ${call}`;
 design.textContent=`${art.binding.name} · ${art.pattern}`;design.hidden=false;
 const key=JSON.stringify([focus.uid,title,category]);if(key!==previewKey){cover.hidden=!drawBookCover(cover,focus.uid,title,category);previewKey=key}

 const selected=p&&focus.paperIndex===game.selected;
 const eligible=selected&&game.nearBook(focus);
 $('book-kind').textContent=category;
 $('retrieve').hidden=$('retrieve').disabled=!eligible;
 $('book-note').textContent=eligible?'':selected?'Move closer to retrieve this paper.':
   !p?'':game.legal().includes(focus.paperIndex)?'Choose this citation in your journal to follow it.':'This paper is outside the current citation trail.';
}
function updateTrail(){const trail=$('trail');trail.replaceChildren();const a=game.visited.slice(-24);if(game.visited.length>a.length){let li=document.createElement('li');li.textContent=`${game.visited.length-a.length} earlier papers`;trail.append(li)}for(let i of a){let li=document.createElement('li');li.textContent=choiceText(i);trail.append(li)}$('hints-count').textContent=game.hintCount?`${game.hintCount} hints`:'';}

function updateJournal(){
  const b=game.selectedBook,r=game.route(),near=game.nearBook(b);
  const d=r.reduce((n,p,i)=>i?n+distance(r[i-1],p):0,0);
  $('entry-label').textContent=game.done?'Journey complete':game.current===null?'Starting paper':'Current paper';
  $('current-paper').textContent=choiceText(game.current??game.selected);
  $('hop-count').textContent=String(game.hops);
  $('target-paper').textContent='Target · '+choiceText(game.target);
  $('challenge-rule').textContent=`${game.challenge.direction==='references'?'Follow references only':'Follow references and citing papers'} · optimum ${game.challenge.minHops} hops · unranked`;
  $('route-distance').textContent=game.done?`Reached in ${game.hops} hops with ${game.hintCount} clues.`:
    !b?'':(game.current===null?'':(game.returning?'Retracing · ':'Next · ')+choiceText(game.selected)+' · ')+
    (near?'At the shelf':game.routeOn?`${Math.round(d)} m along the route`:'Route hidden · ask a scholar');
  $('walk').hidden=$('walk').disabled=!b||(!game.auto.length&&(near||!r.length));
  $('walk').textContent=game.auto.length?'Stop walking':'Walk route';
  $('again').hidden=!game.done;
  $('backtrack').hidden=!game.canBacktrack()||game.returning;
  $('citations').hidden=game.done||game.current===null||game.returning;
  if(!$('citations').hidden)updateChoices();
  updateTrail();
}
function updateHUD(){
  if(!visible()||panel)return;
  if(speaker&&distance(speaker.pos,game.player.pos)>2.5)hideClue();
  const prompt=speaker||!$('status').hidden?'':action();
  setText('interaction-prompt',prompt);
  if($('interact').hidden===!!prompt)$('interact').hidden=!prompt;
}
function drawMap(route){let w=map.width,h=map.height,s=Math.min((w-10)/game.level.size[0],(h-10)/game.level.size[1]),P=(x,z)=>[w/2+x*s,h/2+z*s];mc.fillStyle='#132525';mc.fillRect(0,0,w,h);let base=P(-game.level.size[0]/2,-game.level.size[1]/2);mc.strokeStyle='#89b0a96a';mc.strokeRect(base[0],base[1],game.level.size[0]*s,game.level.size[1]*s);for(let r of game.level.racks){let p=P(r.x,r.z);mc.fillStyle='#a5a18e';mc.fillRect(p[0]-(r.axis==='x'?r.L:1.2)*s/2,p[1]-(r.axis==='x'?1.2:r.L)*s/2,(r.axis==='x'?r.L:1.2)*s,(r.axis==='x'?1.2:r.L)*s)}for(let r of game.level.tables){let p=P(r.x,r.z);mc.fillStyle='#657570';mc.fillRect(p[0]-(r.axis==='x'?r.L:1.35)*s/2,p[1]-(r.axis==='x'?1.35:r.L)*s/2,(r.axis==='x'?r.L:1.35)*s,(r.axis==='x'?1.35:r.L)*s)}function path(list,col){mc.beginPath();mc.strokeStyle=col;mc.lineWidth=1.6;list.forEach((p,i)=>{let a=P(p[0],p[2]);i?mc.lineTo(...a):mc.moveTo(...a)});mc.stroke()}for(let p of game.history)path(p,'#ffb96a88');if(game.routeOn)path(route,game.level.accent);for(let n of game.npcs){let p=P(n.pos[0],n.pos[2]);mc.fillStyle='#efe4b7';mc.fillRect(p[0]-2,p[1]-2,4,4)}for(const [i,b] of game.markers()){let p=P(b.center[0],b.center[2]);mc.fillStyle=i===game.selected?game.level.accent:game.visitedSet.has(i)?'#ffbb69':'#bfa3f1';if(game.visitedSet.has(i)||game.routeOn)mc.fillRect(p[0]-2,p[1]-2,4,4)}let p=P(game.player.pos[0],game.player.pos[2]);mc.beginPath();mc.fillStyle='#fff';mc.arc(p[0],p[1],4,0,Math.PI*2);mc.fill();mc.strokeStyle='#fff';mc.lineWidth=1.5;mc.beginPath();mc.moveTo(...p);mc.lineTo(p[0]+Math.sin(yaw)*8,p[1]-Math.cos(yaw)*8);mc.stroke();}

function controls(){
  const across=Number(keys.has('d'))-Number(keys.has('a'))+(stick?.dx||0);
  const forward=Number(keys.has('w'))-Number(keys.has('s'))-(stick?.dy||0);
  const magnitude=Math.max(1,Math.hypot(across,forward));
  return {x:(across*Math.cos(yaw)+forward*Math.sin(yaw))/magnitude,
    z:(across*Math.sin(yaw)-forward*Math.cos(yaw))/magnitude};
}
function frame(ts){
 raf=0;if(!visible()||panel)return;
 const dt=last?Math.min(.2,Math.max(0,(ts-last)/1000)):1/60;last=ts;
 clock.advance(dt);
 targetYaw+=(Number(keys.has('r'))-Number(keys.has('q')))*dt*1.95;
 const auto=game.auto.length>0,cmd=controls();accumulator=Math.min(.2,accumulator+dt);
 while(accumulator>=1/120){game.update(1/120,cmd);accumulator-=1/120}
 if(auto&&game.auto.length&&!drag&&!keys.size){targetYaw=game.player.yaw;targetPitch=0}
 const k=1-Math.exp(-dt*18);yaw+=angleDelta(yaw,targetYaw)*k;pitch+=(targetPitch-pitch)*k;
 const interval=1000/profile.fps;
 if(!lastRender||ts>=nextRender-.8){const elapsed=lastRender?ts-lastRender:interval;lastRender=ts;nextRender=nextRender?Math.max(ts-interval,nextRender)+interval:ts+interval;const start=performance.now();renderer.render(game,camera,yaw,pitch,Math.min(.2,elapsed/1000),lantern,clock.hour);renderer.quality=adaptive.observe(elapsed,performance.now()-start);
   if(adaptive.useEdgeFilter)renderer.useEdgeFilter=true;
 }
 if(ts-uiTime>100){updateHUD();uiTime=ts}
 raf=requestAnimationFrame(frame)
}

// Touch on the left becomes a floating stick only after a drag. A tap on
// either half still picks a single spine or scholar, even in third person.
scene.addEventListener('pointerdown',e=>{
  if(!visible()||panel||e.button!==0)return;
  scene.focus({preventScroll:true});
  const p={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
  if(e.pointerType==='touch'&&p.x<scene.clientWidth/2&&!stick){
    stick={...p,dx:0,dy:0};
  }else if(!drag)drag={...p,yaw:targetYaw,pitch:targetPitch};
  else return;
  scene.setPointerCapture(e.pointerId);
});
scene.addEventListener('pointermove',e=>{
  const p=e.pointerId===stick?.id?stick:e.pointerId===drag?.id?drag:null;
  if(!p)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y,length=Math.hypot(dx,dy);
  if(!p.moved&&length<(e.pointerType==='touch'?8:4))return;
  p.moved=true;
  if(p===stick){
    hideClue();
    const m=Math.max(40,length);
    p.dx=dx/m;
    p.dy=dy/m;
    $('stick').hidden=false;
    $('stick').style.left=p.x+'px';
    $('stick').style.top=p.y+'px';
    $('thumb').style.transform=`translate(${p.dx*32}px,${p.dy*32}px)`;
  }else{
    targetYaw=p.yaw+dx*.0046;
    targetPitch=clamp(p.pitch-dy*.0042,-.68,.64);
  }
});
function pointerEnd(e){
  let p;
  if(e.pointerId===stick?.id){
    p=stick;
    stick=null;
    $('stick').hidden=true;
  }else if(e.pointerId===drag?.id){
    p=drag;
    drag=null;
  }
  if(!p||p.moved||e.type!=='pointerup'||!visible()||panel)return;
  const rect=scene.getBoundingClientRect();
  const hit=renderer.pick(game,(e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
  hideClue();
  if(hit?.npc)talk(hit.npc);
  else if(hit?.book)inspect(hit.book);
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])scene.addEventListener(type,pointerEnd);

function movementKey(e){
  const k=e.key.toLowerCase();
  return k==='q'||k==='r'?k:KEY[k];
}
window.addEventListener('keydown',e=>{
  if(!visible()||e.metaKey||e.ctrlKey||e.altKey||e.defaultPrevented)return;
  const key=e.key.toLowerCase();
  if(panel){
    if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
    if(e.repeat)return;
    if(panel===$('book')&&key==='e'&&!$('retrieve').disabled)retrieve();
    else if(panel===$('journal')&&key==='j')closePage();
    else if(panel===$('journal')&&key==='m')$('plan').open=!$('plan').open;
    return;
  }
  const k=movementKey(e);
  if(k){
    e.preventDefault();
    keys.add(k);
    game.stopAuto();
    hideClue();
    $('status').hidden=true;
    return;
  }
  if(e.repeat)return;
  if(key==='escape'){
    e.preventDefault();
    if(speaker){hideClue();scene.focus()}
    else pause();
  }else if(key==='e')interact();
  else if(key==='j'||key==='m')journal(key==='m');
});
window.addEventListener('keyup',e=>keys.delete(movementKey(e)));
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{
  stopFrames();
  if(panel)preview();
  else schedule();
});
for(const dialog of document.querySelectorAll('dialog')){
  dialog.addEventListener('cancel',e=>{e.preventDefault();closePage()});
}
for(const b of document.querySelectorAll('[data-close]'))b.addEventListener('click',closePage);
$('retry').addEventListener('click',()=>location.reload());
$('open-journal').addEventListener('click',()=>journal());
$('pause').addEventListener('click',pause);
$('plan').addEventListener('toggle',()=>{
  if($('plan').open&&panel===$('journal')&&game)drawMap(game.route());
});
$('level').addEventListener('change',()=>startLevel(Number($('level').value)));
for(const id of ['new-game','again'])$(id).addEventListener('click',()=>startLevel(levelIndex,true));
$('camera').addEventListener('change',()=>{
  camera=$('camera').value;
  renderer.last=null;
  preview();
});
function toggle(id,apply){
  const button=$(id);
  button.addEventListener('click',()=>{
    const enabled=button.getAttribute('aria-pressed')!=='true';
    button.setAttribute('aria-pressed',String(enabled));
    apply(enabled);
    preview();
  });
}
toggle('route-toggle',value=>game.routeOn=routeOn=value);
toggle('lantern-toggle',value=>lantern=value);
toggle('dust-toggle',value=>game.dust=dust=value);
toggle('effects-toggle',value=>game.effects=effects=value);
$('walk').addEventListener('click',()=>{
  if(game.auto.length)game.stopAuto();
  else game.walk();
  closePage();
});
$('interact').addEventListener('click',interact);
$('retrieve').addEventListener('click',retrieve);
$('filter').addEventListener('input',()=>{page=0;updateChoices()});
$('previous').addEventListener('click',()=>{page--;updateChoices()});
$('next').addEventListener('click',()=>{page++;updateChoices()});
$('backtrack').addEventListener('click',()=>{
  if(!suspended&&game?.backtrack()){closePage();announceTask()}
});
$('close-dialog').addEventListener('click',()=>{hideClue();scene.focus()});
$('graphics').addEventListener('change',()=>changeGraphics($('graphics').value));
$('catalogue').addEventListener('change',()=>changeCatalogue($('catalogue').value));
scene.addEventListener('webglcontextlost',e=>{
 e.preventDefault();contextLost=true;loadController?.abort();loadRevision++;suspend();closePage();setControls(true);showLoading('Graphics context lost. Waiting for recovery…');status('The browser lost the graphics context. Your journey is retained if it recovers.');
});
scene.addEventListener('webglcontextrestored',async()=>{
 contextLost=false;renderer?.resizeObserver?.disconnect();
 try{
   renderer=new Renderer(scene,profile);loadedIndex=-1;
   if(!game){await startLevel(levelIndex);return}
   const {rev,signal}=beginLoad('Restoring graphics…'),data=await createScene(game.level,profile.detail,signal,true);if(rev!==loadRevision)return;
   renderer.upload(game.level,game.layout,data.mesh);loadedIndex=levelIndex;loadedDetail=profile.detail;loadedLayout=game.layout;loadedPrepared??=prepareLibrary(game.level,game.layout);adaptive=new AdaptiveQuality(profile);completeLoad();status('Graphics restored. Continue the same journey.');
 }catch(e){fail('Unable to restore graphics. '+e.message)}
});
(async()=>{
 $('effects-toggle').setAttribute('aria-pressed',String(effects));
 try{
   manifest=await loadManifest();catalogueId=manifest.defaultCatalogue;
   const entry=manifest.catalogues.find(e=>e.id===catalogueId),[levels,data]=await Promise.all([loadLevels(manifest.levels),loadCatalogue(entry)]);
   LEVELS=levels;catalog=buildCatalog(data,{verifyAll:false});
   for(const [i,l] of LEVELS.entries()){const o=document.createElement('option');o.value=String(i);o.textContent=l.name+' · '+l.ref.split('·').at(-1).trim();$('level').append(o)}
   for(const item of manifest.catalogues){const o=document.createElement('option');o.value=item.id;o.textContent=item.name;$('catalogue').append(o)}
   $('catalogue').value=catalogueId;$('catalogue-picker').hidden=manifest.catalogues.length===1;
   renderer=new Renderer(scene,profile);selectChallenge();await startLevel(0);
 }catch(e){fail(e.message+' Enable WebGL and try again.');}
})();
