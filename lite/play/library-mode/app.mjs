import {LibraryClock} from './daylight.mjs';
import {distance} from './levels.mjs';
import {loadManifest,loadLevels,loadCatalogue} from './content.mjs';
import {createScene} from './scene-loader.mjs';
import {PROFILES,resolveProfile,AdaptiveQuality} from './graphics.mjs';
import {buildCatalog,LibraryGame,prepareLibrary,angleDelta,clamp,stackCode,stackName} from './engine.mjs';
import {Renderer} from './renderer.mjs';
import {bookArt,CHARACTER_STYLES} from './art-data.mjs';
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
});
$('hour').addEventListener('input',()=>{
  clock.setMinutes(Number($('hour').value));
  $('time-mode').value=clock.mode;
  showClock();
});
showClock();
const KEY={w:'w',a:'a',s:'s',d:'d',arrowup:'w',arrowdown:'s',arrowleft:'a',arrowright:'d'};
const hints={coarse:matchMedia('(pointer: coarse)').matches,memory:navigator.deviceMemory||0,cores:navigator.hardwareConcurrency||0};
let manifest,LEVELS=[],catalogueId,renderer,catalog,game,levelIndex=0,challengeIndex=0,focus=null,camera='first',yaw=0,pitch=0,targetYaw=0,targetPitch=0,lantern=true,dust=true,effects=!reduced,routeOn=true,keys=new Set(),drag=null,loadRevision=0,last=0,uiTime=0,lastRender=0,nextRender=0,raf=0,page=0,loadedLayout=null,loadedPrepared=null,loadedIndex=-1,loadedDetail=null,accumulator=0,loadController=null,suspended=false,contextLost=false;
let profileName=resolveProfile('auto',hints),profile=PROFILES[profileName],adaptive=new AdaptiveQuality(profile);
let previewKey=null;
const PAGE_SIZE=8,seed=()=>Math.floor(Math.random()*0xffffffff)>>>0;
function status(s){$('status').textContent=s}
function showLoading(s){$('load-state').textContent=s;$('load-state').hidden=false}
function choiceText(i){return catalog.papers[i].title}
function button(text,action,attrs={}){const b=document.createElement('button');b.type='button';b.textContent=text;for(let [k,v] of Object.entries(attrs))b.setAttribute(k,v);b.addEventListener('click',action);return b}
function setControls(busy){for(const id of ['level','new-game','graphics','catalogue'])$(id).disabled=busy;for(const id of ['camera','interact','walk','retrieve'])$(id).disabled=busy}
function resetClock(){last=0;lastRender=0;nextRender=0;uiTime=0;accumulator=0}
function resume(){suspended=false;resetClock();if(!document.hidden&&!raf&&game&&!contextLost)raf=requestAnimationFrame(frame)}
function suspend(){suspended=true;cancelInput();if(raf)cancelAnimationFrame(raf);raf=0}
function beginLoad(message){loadController?.abort();loadController=new AbortController();suspend();setControls(true);showLoading(message);return {rev:++loadRevision,signal:loadController.signal}}
function completeLoad(){setControls(false);$('load-state').hidden=true;$('camera').disabled=false;resume();updateHUD()}
function catalogueDetails(){
  $('catalog-info').textContent=`${catalog.papers.length.toLocaleString()} public paper records · ${catalog.challenges.length.toLocaleString()} audited challenges · ${catalog.source}. Literary and imagined books are decorative. ${game?.assignments.onDemand?'Large collection: papers are assigned to shelves as you select citations.':'Every catalogue paper has a physical book.'}`;
}
function cancelInput(){keys.clear();drag=null;if(game)game.stopAuto()}
function selectChallenge(){if(!catalog)return;const previous=challengeIndex;challengeIndex=Math.floor(Math.random()*catalog.challenges.length);if(challengeIndex===previous&&catalog.challenges.length>1)challengeIndex=(challengeIndex+1)%catalog.challenges.length;}
async function startLevel(index,newChallenge=false){
 const {rev,signal}=beginLoad('Preparing '+LEVELS[index].name+'…');if(newChallenge)selectChallenge();
 game=null;focus=null;$('npc-dialog').hidden=true;
 try{
   const level=LEVELS[index],reuse=loadedIndex===index&&loadedLayout!==null&&loadedDetail===profile.detail;
   let layout=loadedLayout,prepared=loadedPrepared,mesh;
   if(!reuse){const generated=await createScene(level,profile.detail,signal);if(rev!==loadRevision)return;layout=generated.layout;mesh=generated.mesh;prepared=generated.prepared}
   if(rev!==loadRevision||contextLost)return;
   const nextGame=new LibraryGame(level,layout,catalog,catalog.challenges[challengeIndex],seed(),prepared);
   if(!reuse){renderer.upload(level,layout,mesh);loadedLayout=layout;loadedPrepared=prepared;loadedIndex=index;loadedDetail=profile.detail}else renderer.resetScene();
   game=nextGame;levelIndex=index;game.routeOn=routeOn;game.effects=effects;game.dust=dust;game.reduceMotion=reduced;
   camera=level.defaultView;$('camera').value=camera;$('crosshair').hidden=camera!=='first';yaw=targetYaw=level.yaw;pitch=targetPitch=0;page=0;$('filter').value='';$('level').value=String(index);$('level-name').textContent=level.name+' · '+level.shelf.toFixed(1)+' m shelves';document.documentElement.style.setProperty('--accent',level.accent);
   createNPCLabels();catalogueDetails();completeLoad();updateUI();status('Find the highlighted start paper. Choose Route or ask a roaming librarian for a clue.');scene.focus({preventScroll:true});
 }catch(e){if(rev!==loadRevision||signal.aborted)return;showLoading('Could not open this library: '+e.message);setControls(false);$('camera').disabled=true;status('Choose another level or reload.')}
}
async function changeGraphics(mode){
 if(!renderer||!game||contextLost||suspended)return;
 const name=resolveProfile(mode,hints),next=PROFILES[name];if(name===profileName)return;
 const {rev,signal}=beginLoad('Adjusting graphics…');
 try{
   // Keep the entire session, navigation and shelf assignments. Only replace GPU detail.
   const sceneData=await createScene(game.level,next.detail,signal,true);if(rev!==loadRevision||contextLost)return;
   renderer.setProfile(next);renderer.upload(game.level,game.layout,sceneData.mesh);profileName=name;profile=next;adaptive=new AdaptiveQuality(next);loadedDetail=next.detail;
   completeLoad();status(`Graphics: ${name}. Your journey is unchanged.`);scene.focus({preventScroll:true});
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
function createNPCLabels(){const root=$('npc-labels');root.replaceChildren();game.npcs.forEach((npc,i)=>{const b=button(npc.name,()=>talk(npc),{'aria-label':'Talk to '+npc.name});b.id='npc-'+i;b.hidden=true;root.append(b)})}
function choose(i){if(suspended||!game?.choose(i))return;$('npc-dialog').hidden=true;focus=null;updateUI();status(game.visitedSet.has(i)?'This paper is already in your trail. You may retrieve it again, or choose another connection.':'Citation selected. Follow the route or locate its stack with a librarian’s help.');scene.focus({preventScroll:true})}
function inspect(book){if(!book){status('Aim at a visible individual book or approach a librarian.');return}focus=book;const i=book.paperIndex;$('npc-dialog').hidden=true;if(Number.isInteger(i)&&i===game.selected&&game.nearBook(book)){status('The selected paper is within reach. Retrieve it to advance.')}else if(Number.isInteger(i)&&game.legal().includes(i)){status('This book is a connected citation. Select it from the citation list to track its route.')}else{status(Number.isInteger(i)?'Paper inspected. It is not a legal next citation.':'Background book inspected. Only indexed academic papers can advance the journey.')}updateBook();}
function retrieve(book=focus){if(suspended||!game||!game.retrieve(book)){status('Select a connected citation and stand next to its book before retrieving it.');return}focus=book;page=0;$('filter').value='';updateUI();status(game.done?`Target reached in ${game.hops} hops with ${game.hintCount} librarian hints. Start a new challenge to play again.`:'Paper retrieved. Select one of its connected citations.');}
function talk(npc){if(!game||suspended)return;const hint=game.talk(npc);if(!hint){status('Approach this person before asking for a hint.');return}$('npc-name').textContent=npc.name;$('npc-attire').textContent=CHARACTER_STYLES[npc.role].description;$('npc-hint').textContent=hint;$('npc-dialog').hidden=false;status('Librarian provided a stack clue.');updateTrail();}
function interact(hit=null){if(!game||suspended)return;if(hit?.npc){talk(hit.npc);return}if(hit?.book){if(hit.book.paperIndex===game.selected&&game.nearBook(hit.book)){if(focus===hit.book)retrieve(hit.book);else inspect(hit.book)}else inspect(hit.book);return}let b=game.selectedBook;if(b&&game.nearBook(b)){if(focus===b)retrieve(b);else inspect(b);return}const npc=game.nearestNPC();if(npc){talk(npc);return}const pick=renderer.pick(game,0,0);if(pick){interact(pick);return}status('Move close to an illuminated paper or a librarian, then press E.');}
function updateChoices(){if(!game||suspended)return;const legal=game.legal(),filtered=catalog.search($('filter').value,legal),root=$('choices'),pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));page=clamp(page,0,pages-1);root.replaceChildren();$('choice-count').textContent=`${filtered.length} / ${legal.length}`;$('backtrack').hidden=!game.canBacktrack();$('backtrack').textContent=game.returning?'Retracing to previous paper':'Retrace to previous paper';$('filter').disabled=legal.length<2;$('choice-pages').hidden=pages===1;$('previous').disabled=page===0;$('next').disabled=page===pages-1;$('page-count').textContent=`${page+1} / ${pages}`;if(!filtered.length){let p=document.createElement('p');p.className='muted';p.textContent=game.done?'Journey complete.':game.current===null?'Retrieve the starting paper.':legal.length?'No matching citations.':'No outgoing connections. Retrace to the previous paper.';root.append(p);return}for(let i of filtered.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)){let b=button('',()=>choose(i),{'aria-pressed':String(game.selected===i)});b.className='choice';let name=document.createElement('span'),tag=document.createElement('small');name.textContent=choiceText(i);tag.textContent=game.relation(i)+(i===game.target?' · Target':game.visitedSet.has(i)?' · Visited':'');b.append(name,tag);root.append(b)}}
function updateBook(){if(!game)return;const cover=$('book-preview'),design=$('book-design');
 if(!focus){$('book-title').textContent='Inspect any book';$('book-meta').textContent='Click a spine or approach and press E.';cover.hidden=true;design.hidden=true;previewKey=null;$('retrieve').disabled=true;return}
 const p=catalog.papers[focus.paperIndex],title=p?p.title:focus.title,art=bookArt(focus.uid),call=`${stackCode(focus.ri)} · Row ${focus.row+1} · ${focus.call}`;
 const category=p?'ACADEMIC PAPER':focus.kind==='classic'?'HISTORIC WORK':'IMAGINED ARCHIVE';
 $('book-title').textContent=title;
 $('book-meta').textContent=p?`${p.authors} · ${p.year} · ${call}`:`${focus.kind==='classic'?'Historical reference · '+focus.author+' · '+focus.period:'Fictional archival tome'} · Decorative only · ${call}`;
 design.textContent=`${art.binding.name} · ${art.pattern}`;design.hidden=false;
 const key=JSON.stringify([focus.uid,title,category]);if(key!==previewKey){cover.hidden=!drawBookCover(cover,focus.uid,title,category);previewKey=key}
 $('retrieve').disabled=focus.paperIndex!==game.selected||!game.nearBook(focus);
}
function updateTrail(){const trail=$('trail');trail.replaceChildren();const a=game.visited.slice(-24);if(game.visited.length>a.length){let li=document.createElement('li');li.textContent=`${game.visited.length-a.length} earlier papers`;trail.append(li)}for(let i of a){let li=document.createElement('li');li.textContent=choiceText(i);trail.append(li)}$('hints-count').textContent=game.hintCount?`${game.hintCount} hints`:'';}
function updateUI(){if(!game)return;$('next-title').textContent=game.done?'Target paper reached':game.selected===null?'Choose the next citation':choiceText(game.selected);$('current-paper').textContent=game.current===null?'Find the starting paper':choiceText(game.current);$('hop-count').textContent=String(game.hops);$('target-paper').textContent='Target: '+choiceText(game.target);$('challenge-rule').textContent=`${game.challenge.direction==='references'?'Follow references only':'Follow references and citing papers'} · optimum ${game.challenge.minHops} hops · unranked`;updateChoices();updateBook();updateTrail();updateHUD();}
function updateHUD(){if(!game)return;let b=game.selectedBook,r=game.route(),d=r.reduce((n,p,i)=>i?n+distance(r[i-1],p):0,0);$('route-distance').textContent=game.done?'Journey complete':!b?'No active route':game.nearBook(b)?'At the shelf · interact':game.routeOn?`${Math.round(d)} m along the route`:'Route hidden · ask a librarian';$('walk').disabled=!b||game.nearBook(b)||!r.length;$('walk').textContent=game.auto.length?'Stop walking':'Walk route';$('retrieve').disabled=!focus||focus.paperIndex!==game.selected||!game.nearBook(focus);$('interact').disabled=false;const near=game.nearestNPC();$('interaction-prompt').textContent=b&&game.nearBook(b)?'E · Inspect / retrieve paper':near?'E · Talk to '+near.name:'WASD · drag to look · E to interact';drawMap(r);for(let i=0;i<game.npcs.length;i++){const n=game.npcs[i],label=$('npc-'+i),p=renderer.project([n.pos[0],1.95,n.pos[2]]),close=distance(n.pos,game.player.pos)<9.5&&game.nav.clearSegment(n.pos,game.player.pos);if(p&&close){label.style.left=p[0]+'%';label.style.top=p[1]+'%';label.hidden=false}else label.hidden=true}}
function drawMap(route){let w=map.width,h=map.height,s=Math.min((w-10)/game.level.size[0],(h-10)/game.level.size[1]),P=(x,z)=>[w/2+x*s,h/2+z*s];mc.fillStyle='#132525';mc.fillRect(0,0,w,h);let base=P(-game.level.size[0]/2,-game.level.size[1]/2);mc.strokeStyle='#89b0a96a';mc.strokeRect(base[0],base[1],game.level.size[0]*s,game.level.size[1]*s);for(let r of game.level.racks){let p=P(r.x,r.z);mc.fillStyle='#a5a18e';mc.fillRect(p[0]-(r.axis==='x'?r.L:1.2)*s/2,p[1]-(r.axis==='x'?1.2:r.L)*s/2,(r.axis==='x'?r.L:1.2)*s,(r.axis==='x'?1.2:r.L)*s)}for(let r of game.level.tables){let p=P(r.x,r.z);mc.fillStyle='#657570';mc.fillRect(p[0]-(r.axis==='x'?r.L:1.35)*s/2,p[1]-(r.axis==='x'?1.35:r.L)*s/2,(r.axis==='x'?r.L:1.35)*s,(r.axis==='x'?1.35:r.L)*s)}function path(list,col){mc.beginPath();mc.strokeStyle=col;mc.lineWidth=1.6;list.forEach((p,i)=>{let a=P(p[0],p[2]);i?mc.lineTo(...a):mc.moveTo(...a)});mc.stroke()}for(let p of game.history)path(p,'#ffb96a88');if(game.routeOn)path(route,game.level.accent);for(let n of game.npcs){let p=P(n.pos[0],n.pos[2]);mc.fillStyle='#efe4b7';mc.fillRect(p[0]-2,p[1]-2,4,4)}for(const [i,b] of game.markers()){let p=P(b.center[0],b.center[2]);mc.fillStyle=i===game.selected?game.level.accent:game.visitedSet.has(i)?'#ffbb69':'#bfa3f1';if(game.visitedSet.has(i)||game.routeOn)mc.fillRect(p[0]-2,p[1]-2,4,4)}let p=P(game.player.pos[0],game.player.pos[2]);mc.beginPath();mc.fillStyle='#fff';mc.arc(p[0],p[1],4,0,Math.PI*2);mc.fill();mc.strokeStyle='#fff';mc.lineWidth=1.5;mc.beginPath();mc.moveTo(...p);mc.lineTo(p[0]+Math.sin(yaw)*8,p[1]-Math.cos(yaw)*8);mc.stroke();}
function controls(){let x=0,z=0;for(let k of keys){if(k==='w'){x+=Math.sin(yaw);z-=Math.cos(yaw)}if(k==='s'){x-=Math.sin(yaw);z+=Math.cos(yaw)}if(k==='a'){x-=Math.cos(yaw);z-=Math.sin(yaw)}if(k==='d'){x+=Math.cos(yaw);z+=Math.sin(yaw)}}let m=Math.hypot(x,z)||1;return{x:x/m,z:z/m};}
function frame(ts){
 raf=0;if(!game||suspended||contextLost||document.hidden)return;
 const dt=last?Math.min(.2,Math.max(0,(ts-last)/1000)):1/60;last=ts;
 clock.advance(dt);showClock();
 const auto=game.auto.length>0,cmd=controls();accumulator=Math.min(.2,accumulator+dt);
 while(accumulator>=1/120){game.update(1/120,cmd);accumulator-=1/120}
 if(auto&&game.auto.length&&!drag&&!keys.size){targetYaw=game.player.yaw;targetPitch=0}
 const k=1-Math.exp(-dt*18);yaw+=angleDelta(yaw,targetYaw)*k;pitch+=(targetPitch-pitch)*k;
 const interval=1000/profile.fps;
 if(!lastRender||ts>=nextRender-.8){const elapsed=lastRender?ts-lastRender:interval;lastRender=ts;nextRender=nextRender?Math.max(ts-interval,nextRender)+interval:ts+interval;const start=performance.now();renderer.render(game,camera,yaw,pitch,Math.min(.2,elapsed/1000),lantern,clock.hour);renderer.quality=adaptive.observe(elapsed,performance.now()-start)}
 if(ts-uiTime>100){updateHUD();uiTime=ts}
 raf=requestAnimationFrame(frame)
}
function pointerLook(e){if(!drag)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>3||drag.moved){drag.moved=true;targetYaw=drag.yaw+dx*.0046;targetPitch=clamp(drag.pitch-dy*.0042,-.68,.64)}}
scene.addEventListener('pointerdown',e=>{if(!game||suspended)return;scene.focus({preventScroll:true});drag={x:e.clientX,y:e.clientY,yaw:targetYaw,pitch:targetPitch,moved:false};scene.setPointerCapture(e.pointerId)});scene.addEventListener('pointermove',pointerLook);scene.addEventListener('pointerup',e=>{if(!drag)return;if(!drag.moved){let r=scene.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*2-1,y=1-(e.clientY-r.top)/r.height*2;interact(renderer.pick(game,x,y));}drag=null});scene.addEventListener('pointercancel',()=>drag=null);
window.addEventListener('keydown',e=>{if(!game||suspended||e.metaKey||e.ctrlKey||e.altKey||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))return;let k=KEY[e.key.toLowerCase()];if(k){e.preventDefault();keys.add(k);game.stopAuto()}else if(e.key.toLowerCase()==='e'&&!e.repeat){e.preventDefault();interact()}else if(e.key==='Escape'){cancelInput();$('npc-dialog').hidden=true}});window.addEventListener('keyup',e=>{let k=KEY[e.key.toLowerCase()];if(k)keys.delete(k)});window.addEventListener('blur',cancelInput);document.addEventListener('visibilitychange',()=>{cancelInput();last=0;accumulator=0;if(!document.hidden&&game&&!suspended&&!contextLost&&!raf){resetClock();raf=requestAnimationFrame(frame)}});
for(let b of document.querySelectorAll('[data-move]')){let k=b.dataset.move;const stop=()=>keys.delete(k);b.addEventListener('pointerdown',e=>{e.preventDefault();if(!game||suspended)return;b.setPointerCapture(e.pointerId);keys.add(k);game.stopAuto()});b.addEventListener('pointerup',stop);b.addEventListener('pointercancel',stop);b.addEventListener('lostpointercapture',stop);b.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();keys.add(k)}});b.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter')stop()})}
$('level').addEventListener('change',()=>startLevel(Number($('level').value)));$('new-game').addEventListener('click',()=>startLevel(levelIndex,true));$('camera').addEventListener('change',()=>{if(!renderer||suspended)return;camera=$('camera').value;renderer.last=null;$('crosshair').hidden=camera!=='first';scene.focus({preventScroll:true})});$('route-toggle').addEventListener('click',()=>{routeOn=!routeOn;if(game)game.routeOn=routeOn;$('route-toggle').setAttribute('aria-pressed',String(routeOn));updateHUD()});$('lantern-toggle').addEventListener('click',()=>{lantern=!lantern;$('lantern-toggle').setAttribute('aria-pressed',String(lantern))});$('dust-toggle').addEventListener('click',()=>{
  dust=!dust;
  if(game)game.dust=dust;
  $('dust-toggle').setAttribute('aria-pressed',String(dust));
});
$('effects-toggle').addEventListener('click',()=>{effects=!effects;if(game)game.effects=effects;$('effects-toggle').setAttribute('aria-pressed',String(effects))});$('walk').addEventListener('click',()=>{if(!game||suspended)return;if(game.auto.length)game.stopAuto();else game.walk();scene.focus({preventScroll:true})});$('interact').addEventListener('click',()=>interact());$('retrieve').addEventListener('click',()=>retrieve());$('turn-left').addEventListener('click',()=>{targetYaw-=.30;scene.focus({preventScroll:true})});$('turn-right').addEventListener('click',()=>{targetYaw+=.30;scene.focus({preventScroll:true})});$('filter').addEventListener('input',()=>{page=0;updateChoices()});$('previous').addEventListener('click',()=>{page--;updateChoices()});$('next').addEventListener('click',()=>{page++;updateChoices()});$('backtrack').addEventListener('click',()=>{if(!suspended&&game?.backtrack()){focus=null;updateUI();status('Retrace physically to the previously visited paper. Retrieving it counts as a hop.');scene.focus({preventScroll:true})}});$('close-dialog').addEventListener('click',()=>{$('npc-dialog').hidden=true;scene.focus({preventScroll:true})});
$('graphics').addEventListener('change',()=>changeGraphics($('graphics').value));
$('catalogue').addEventListener('change',()=>changeCatalogue($('catalogue').value));
scene.addEventListener('webglcontextlost',e=>{
 e.preventDefault();contextLost=true;loadController?.abort();loadRevision++;suspend();setControls(true);showLoading('Graphics context lost. Waiting for recovery…');status('The browser lost the graphics context. Your journey is retained if it recovers.');
});
scene.addEventListener('webglcontextrestored',async()=>{
 contextLost=false;renderer?.resizeObserver?.disconnect();
 try{
   renderer=new Renderer(scene,profile);loadedIndex=-1;
   if(!game){await startLevel(levelIndex);return}
   const {rev,signal}=beginLoad('Restoring graphics…'),data=await createScene(game.level,profile.detail,signal,true);if(rev!==loadRevision)return;
   renderer.upload(game.level,game.layout,data.mesh);loadedIndex=levelIndex;loadedDetail=profile.detail;loadedLayout=game.layout;loadedPrepared??=prepareLibrary(game.level,game.layout);adaptive=new AdaptiveQuality(profile);completeLoad();status('Graphics restored. Continue the same journey.');
 }catch(e){showLoading('Unable to restore graphics: '+e.message);setControls(false);status('Select another library or reload.')}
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
 }catch(e){showLoading(e.message);status('Unable to start. Serve this folder via localhost or HTTPS with WebGL enabled.');}
})();
