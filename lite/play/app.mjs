import {starterPlan,routeLesson} from './race-coaching.mjs';
import {safeLink} from '../../shared/play/core.mjs';
import {citationMetadata,citationDirection,citationCard,CITATION_VIEWS,activeCitationView,citationContext,fogOppositeDirection} from '../../shared/play/citation-views.mjs';
import {LAYOUT_KEY,readLayout,POLICY_KEY,LOCAL_KEYS,readPolicy,rotatePolicy,maySave,withLocalWrite,supportsLocalWrites,purgePrivateResults,inventory,exportLocalState} from './local-state.mjs';
import {replayCheckpoint} from './race-checkpoint.mjs';
import {makeRaceEvidence,MAX_EVIDENCE_HOPS} from './race-evidence.mjs';
import {EVIDENCE_KEY,EVIDENCE_FORMAT_KEY,memoryStorage,readEvidence,sealLegacyEvidence,saveEvidence,clearEvidenceCategory,clearLocalEvidence,clearAllEvidence,projectEvidenceAsync} from './evidence-store.mjs';
import {pageSlice,MODIFIERS,validModifier,modifiedChallenge,modifierChallenges,raceCanReach} from '../../shared/play/core.mjs';
import {bestGhost,ghostHopCount,ghostSplit,clearGhosts,ghostScope} from './ghost.mjs';
import {VISUAL_GHOST_KEY,createVisualRecorder,bestVisualGhost,saveVisualGhost,clearVisualGhosts,visualPointAt} from './visual-ghost.mjs';
import {readAchievements,achievementProgress,clearAchievements} from '../../shared/play/achievements.mjs';
import {readProgression,careerProgress,clearProgression} from '../../shared/play/progression.mjs';
import {canResolve,resolveRace,resolvePoints,racePoints,EXTRA_HOP_COST,DURATIONS,THEME_KEY,normalizeTheme,readThemePreference,saveThemePreference,VERSION_RE,graphModel,paperCitationCounts,linked,shortest,newRace,expire,move,backtrackTarget,backtrack,report,formatTime,dailyChallenge,randomChallenge,availableHopLengths,shareFragment,parseFragment,readLeaderboard,personalRecords,favoritePaper,clearLeaderboard,raceCost,completedRaceCost,COST_LIMIT,PRACTICE_ROUTE,PRACTICE_STEPS,raceLinks,canReach,readBounded,legalRaceLinks,manualHintRemovalCount,useLinkHint,rescueActive,rescueThreshold,assistancePenalty,MANUAL_HINT_COST,RESCUE_COST} from '../../shared/play/core.mjs';
import {routeGraph,renderRouteGraph,createGraphViewport} from '../../shared/play/route-graph.mjs';
import {maxPredictedHops,validHopPrediction,hopPredictionOutcome,PREDICTION_EXACT_CREDIT,PREDICTION_ERROR_COST,PREDICTION_MAX_PENALTY} from '../../shared/play/core.mjs';
import {BIB_KEY,readBibliography,saveBibliography,clearBibliography,addLocalPaper,removeLocalPaper,addLocalCitation,removeLocalCitation,buildLocalCollection} from './bibliography.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const locks=navigator.locks;
const storage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)};
// The previous retry prediction is not a hop forecast; never reuse it.
try{sessionStorage.removeItem('research-race-lite-attempt-prediction-v1');}catch{}
function applyTheme(preference){
  const value=normalizeTheme(preference);
  if(value==='system')delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme=value;
  $('theme-select').value=value;$('settings-theme-select').value=value;
}
applyTheme(readThemePreference(storage));
// Use viewport and input capabilities, without identifying or tracking devices.
const mobileScreen=matchMedia('(max-width:820px), (pointer:coarse) and (max-width:1180px), (orientation:landscape) and (max-height:500px) and (max-width:1024px)');
const portrait=matchMedia('(orientation:portrait)');
function applyLayout(value){
  const mobile=value==='mobile'||(value==='auto'&&mobileScreen.matches);
  const layout=mobile?'mobile':'desktop';
  const previous=document.documentElement.dataset.layout;
  document.documentElement.dataset.layout=layout;
  if(previous&&previous!==layout)requestAnimationFrame(()=>{
    for(const viewport of Object.values(graphViewports))viewport.refresh();
  });
  $('layout-select').value=value;
  $('layout-status').textContent=(mobile?'Mobile':'Desktop')+' · '+(portrait.matches?'Portrait':'Landscape')+
    (value==='auto'?' · Adjusts when you rotate or resize.':'');
}
applyLayout(readLayout(storage));
for(const query of [mobileScreen,portrait])query.addEventListener('change',()=>applyLayout($('layout-select').value));
$('layout-select').addEventListener('change',()=>{
  const value=$('layout-select').value;
  applyLayout(value);
  withLocalWrite(locks,()=>{
    if(value==='auto')storage.removeItem(LAYOUT_KEY);
    else storage.setItem(LAYOUT_KEY,value);
    renderPrivacy();
  }).catch(()=>notice('Layout changed for this tab only. Local saving is unavailable.'));
});
for(const id of ['theme-select','settings-theme-select'])$(id).addEventListener('change',()=>{
  const value=normalizeTheme($(id).value);
  applyTheme(value);withLocalWrite(locks,()=>saveThemePreference(storage,value)).catch(()=>notice('Theme changed for this tab only; safe local saving is unavailable.'));
});
window.addEventListener('storage',event=>{
  if(event.key===null||event.key===LAYOUT_KEY)applyLayout(readLayout(storage));
  if(event.key===null||event.key===THEME_KEY)applyTheme(readThemePreference(storage));
});

let entries=[],entry=null,model=null,selected=null,race=null,view='menu',loading=false,loadGeneration=0;
let baseEntry=null,baseData=null,baseModel=null,bibliography=null,localCollection=null,bibBusy=false,bibReady=false,bibDirty=true,bibLoadedRaw=undefined;
let leaderboardSnapshot=null,leaderboardMode=null;
let proofStorage=memoryStorage(),proofRefresh=Promise.resolve(),projectionCache=null;
const publicModels=new Map();
function refreshProofs(){
  const update=async(retry=true)=>{
    let raw=null,marker=null,storageReadable=true;
    try{raw=storage.getItem(EVIDENCE_KEY);marker=storage.getItem(EVIDENCE_FORMAT_KEY);}catch{storageReadable=false;}
    const local=localCollection?.entry.id??null,catalogue=entries;
    const cached=projectionCache;
    if(storageReadable&&cached&&cached.raw===raw&&cached.marker===marker&&cached.local===local&&cached.entries===catalogue){
      renderCareer();refreshScores();updateBest();renderGhostSetup();return cached.result;
    }
    let state=await readEvidence(storage);
    if(state.needsSeal&&supportsLocalWrites(locks)){
      const sealed=await sealLegacyEvidence(storage);
      state=sealed.ok?await readEvidence(storage):{rows:[],rejected:0,unreadable:true};
      try{raw=storage.getItem(EVIDENCE_KEY);marker=storage.getItem(EVIDENCE_FORMAT_KEY);}catch{}
    }
    const models=new Map();
    for(const version of new Set(state.rows.map(row=>row.evidence.version))){
      if(version===localCollection?.entry.id){models.set(version,localCollection.model);continue;}
      const known=catalogue.find(x=>x.id===version&&x.corpus!=='demo');
      if(known)try{models.set(version,(await downloadPublic(known)).model);}catch{}
    }
    const p=await projectEvidenceAsync(state,models);
    // A sliced projection can finish after a cross-tab reset or catalogue
    // change. Never publish or cache results from an obsolete snapshot.
    let changed=catalogue!==entries||local!==(localCollection?.entry.id??null);
    if(storageReadable)try{changed ||= raw!==storage.getItem(EVIDENCE_KEY)||marker!==storage.getItem(EVIDENCE_FORMAT_KEY);}catch{changed=true;}
    if(changed){
      projectionCache=null;
      if(retry)return update(false);
      // The next storage/collection refresh will rebuild the new snapshot.
      proofStorage=memoryStorage();invalidateLeaderboard();
      for(const id of ['record-integrity-status','career-integrity-status'])$(id).textContent='Local records changed during replay. Refreshing on the next local-data check.';
      renderCareer();refreshScores();updateBest();renderGhostSetup();return null;
    }
    proofStorage=p.storage;
    projectionCache=storageReadable&&!p.unavailable&&!p.unreadable?{raw,marker,local,entries:catalogue,result:p}:null;
    const message=p.unreadable?'Stored race evidence could not be read. Clear all verified evidence to recover.':
      p.accepted+' locally replayed race(s)'+(p.rejected?' · '+p.rejected+' invalid or duplicate excluded':'')+
      (p.unavailable?' · '+p.unavailable+' unavailable snapshot(s)':'')+'. Not independently verified.';
    for(const id of ['record-integrity-status','career-integrity-status'])$(id).textContent=message;
    invalidateLeaderboard();renderCareer();refreshScores();updateBest();renderGhostSetup();
    return p;
  };
  proofRefresh=proofRefresh.then(()=>update(),()=>update());return proofRefresh;
}
async function resetCategory(category,clearLegacy){
  await resetLocal(async()=>{
    const result=await clearEvidenceCategory(storage,category);
    if(!result.ok)throw Error('Local evidence could not be changed. Retry or clear all verified evidence.');
    return clearLegacy(storage);
  },refreshProofs);
}
function currentLeaderboard(){const mode=currentModifier();if(leaderboardMode!==mode){leaderboardSnapshot=null;leaderboardMode=mode;}return leaderboardSnapshot??=readLeaderboard(proofStorage,mode);}
function invalidateLeaderboard(){leaderboardSnapshot=null;leaderboardMode=null;}
let practice=false,step=-1,visibleLimit=60,savedResult=false,noticeTimer=null;
let tourTargets=[],tourPrimary=null,tourFrame=0,tourFeedback='';
let prePractice=null,interaction='keyboard',copyReturn=null,copyGeneration=0;
let raceSaveEpoch=null,reportSnapshot=null,reportPages={timeline:0,dossier:0};
let predictionChallenge=null,raceStartDate=null,activeGhost=null,ghostDraftKey=null,challengePool=[];
let visualRecorder=null,activeVisual=null,visualDraftKey=null,visualCache=null,visualMarker=null,visualOpacity='30';
document.addEventListener('pointerdown',event=>{interaction=event.pointerType==='touch'||event.pointerType==='pen'?'touch':'pointer';},true);
document.addEventListener('keydown',()=>{interaction='keyboard';},true);
const touch=()=>interaction==='touch';
let graphText=null,graphTextPage=0;
let graphOpen=false,loadAbort=null,linkFrame=0,lastLinkRender=null,lastGraphRender=null;
let linkRenderRevision=0;
let viewSettings={};
let citationPreference='list',citationState=null,alternateChoices=null,fogRace=false,fogReturnDirection=null;
function setCitationPreference(requested){
  // Fog must be chosen before the race; switching views would disclose the map.
  if(view==='race'&&(fogRace||requested==='fog')){$('citation-view-select').value=fogRace?'fog':activeCitationView(citationPreference);return;}
  citationPreference=Object.hasOwn(CITATION_VIEWS,requested)?requested:'list';
  $('setup-citation-view').value=citationPreference;
  $('citation-view-select').value=citationPreference;
  citationState=null;lastLinkRender=null;
  $('setup-fog-note').hidden=citationPreference!=='fog';
  if(view==='race')renderLinks();
  else if(view==='setup'){renderVisualSetup();renderPredictionSetup();}
}
for(const id of ['setup-citation-view','citation-view-select']){
  const select=$(id);
  for(const [key,mode] of Object.entries(CITATION_VIEWS)){const option=node('option',mode.label);option.value=key;select.append(option);}
  select.addEventListener('change',()=>setCitationPreference(select.value));
}
for(const [key,mode] of Object.entries(CITATION_VIEWS)){
  const card=node('button',undefined,'game-mode-card');card.type='button';card.dataset.mode=key;
  const art=node('span',undefined,'game-mode-art '+key);art.setAttribute('aria-hidden','true');
  for(let i=0;i<(key==='fog'?9:5);i++)art.append(node('i'));
  card.append(art,node('strong',mode.label),node('span',mode.description,'game-mode-description'),node('span','Choose mode →','game-mode-action'));
  card.addEventListener('click',()=>{if(view==='modes'&&!practice){setCitationPreference(key);if(key==='fog')$('hint-select').value='off';navigateIdle('setup');}});
  $('open-library').before(card);
}
const controls=['dataset-select','challenge-select','shuffle-max','daily-button','random-button','duration-select','hint-select','start-button','share-button','setup-next'];
function notice(message,error=false){
  clearTimeout(noticeTimer);$('notice').hidden=!message;$('notice').textContent=message||'';$('notice').classList.toggle('error',error);
  if(message&&!error)noticeTimer=setTimeout(()=>{$('notice').hidden=true;},5000);
}
function renderPrivacy(){
  const p=readPolicy(storage),supported=supportsLocalWrites(locks);
  $('auto-save').checked=p?.save===true;$('auto-save').disabled=!supported;
  $('privacy-delete-all').disabled=!supported||bibBusy;
  $('privacy-status').textContent=!supported?'Safe writes unavailable (Web Locks unsupported). Play is still available; use browser settings to delete site data.':!p?'Invalid save preference; automatic saving is disabled. Change the preference to recover.':p.save?'Automatic race saving is on.':'Automatic race saving is off. Existing records remain until deleted.';
  const list=$('privacy-inventory');list.replaceChildren();
  try{for(const g of inventory(storage)){const li=node('li',g.name+' · '+Math.ceil(g.bytes/1024)+' KiB');li.append(node('p',g.limit,'muted small'));list.append(li);}}
  catch{list.append(node('li','Stored sizes unavailable.'));}
}
async function resetLocal(clear,after=()=>{}){
  try{
    await withLocalWrite(locks,async()=>{rotatePolicy(storage);if(await clear()===false)throw Error('Local data could not be completely cleared.');});
    await after();renderPrivacy();
  }catch(error){notice(error.message,true);}
}
$('auto-save').addEventListener('change',async()=>{
  const save=$('auto-save').checked;
  try{await withLocalWrite(locks,()=>rotatePolicy(storage,save));}
  catch(error){notice(error.message,true);}
  renderPrivacy();
});
function downloadText(text,name,type='text/plain'){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('privacy-export').addEventListener('click',()=>{
  try{downloadText(exportLocalState(storage),'research-race-local-data.json','application/json');}
  catch(error){notice(error.message,true);}
});
$('privacy-delete-all').addEventListener('click',()=>{
  if(!confirm('Delete all local race data, career, achievements, ghosts, bibliography and appearance? Your save preference is retained; races already running will not save.'))return;
  resetLocal(async()=>{if(!await clearAllEvidence(storage))return false;for(const key of LOCAL_KEYS)if(![POLICY_KEY,EVIDENCE_FORMAT_KEY,EVIDENCE_KEY].includes(key))storage.removeItem(key);return true;},async()=>{
    raceSaveEpoch=null;applyTheme('system');applyLayout('auto');projectionCache=null;await refreshProofs();bibDirty=true;await prepareBibliography();
  });
});
window.addEventListener('storage',event=>{
  if(event.key===null||event.key===POLICY_KEY){raceSaveEpoch=null;clearCheckpoint();visualRecorder=null;activeVisual=null;removeVisualMarker();renderVisualBanner();if(view==='settings')renderPrivacy();renderGhostSetup();}
  if(event.key===null||event.key===VISUAL_GHOST_KEY){visualCache=null;activeVisual=null;removeVisualMarker();renderVisualBanner();renderGhostSetup();}
  else if(LOCAL_KEYS.includes(event.key)){if(view==='settings')renderPrivacy();if(view==='leaderboard')updateBest();if(view==='career')renderCareer();}
});
let setupStep='catalogue',logReturn='menu';
const screens=['menu','modes','help','settings','setup','leaderboard','career','race','results'];
const idleHashes={menu:'',modes:'#other-game-modes',help:'#how-to-play',settings:'#settings',setup:'#play',leaderboard:'#lending-log',career:'#career'};
let idleUrl=location.href,idleState={rr:1,view:'menu',step:'catalogue'},guardUrl=null,restoringHistory=false;
function writeIdleHistory(url,next,step='catalogue',mode='replace'){
  idleUrl=String(url);idleState={rr:1,view:next,step};
  history[mode==='push'?'pushState':'replaceState'](idleState,'',idleUrl);
}
function guardRaceHistory(){
  if(guardUrl)return;
  guardUrl=location.href;
  history.pushState({rr:1,guard:true},'',guardUrl);
}

let menuVisit=0;
let beginLocalLoad;
function display(next,{snapshotLoad}={}){
  menuVisit++;
  if(next!=='menu' && beginLocalLoad){
    const begin=beginLocalLoad;
    beginLocalLoad=null;
    begin(snapshotLoad);
  }
  closeCopy(false);
  if(view==='race'&&next!=='race'){
    window.removeEventListener('beforeunload',beforeRaceUnload);clearCheckpoint();
    cancelAnimationFrame(linkFrame);linkFrame=0;
    // Cancelling pending work is not a completed render.
    $('links').setAttribute('aria-busy','false');
  }
  view=next;document.body.dataset.view=next;document.body.classList.toggle('race-active',next==='race');
  for(const name of screens)$(name).hidden=name!==next;
  window.scrollTo(0,0);
}
function setSetupStep(next,{focus=true,updateHash=true,historyMode='replace'}={}){
  if(setupStep!==next)closeCopy(false);
  setupStep=next;$('catalogue-step').hidden=next!=='catalogue';$('challenge-step').hidden=next!=='challenge';
  $('review-duration').textContent=currentDuration()/60+' minutes';
  if(updateHash){
    const url=new URL(location.href);
    // Public review URLs preserve the exact challenge; never put personal collection details in the URL.
    url.hash=next==='challenge'&&entry&&selected&&entry.corpus!=='local'&&!practice?
      shareFragment(entry.id,selected.id,currentDuration(),currentHint(),currentModifier()):'#play';
    writeIdleHistory(url,'setup',next,historyMode);
  }
  if(focus)window.scrollTo(0,0);
  if(focus)$(next==='catalogue'?'setup-title':'challenge-title').focus({preventScroll:true});
}
function openLeaderboard(from){
  if(view==='race'||practice||loading)return;
  logReturn=from; $('leaderboard-back').textContent=from==='setup'?'← Race setup':'← Main menu';
  navigateIdle('leaderboard');refreshScores();updateBest();
}
function navigateIdle(next,{historyMode='push'}={}){
  if(!Object.hasOwn(idleHashes,next)||view==='race'||practice||(view==='settings'&&bibBusy))return;
  // Keep the static application at one Pages URL; named fragments restore idle screens
  // on reload, while existing pinned dataset/challenge fragments remain supported.
  const url=new URL(location.href);url.hash=idleHashes[next];writeIdleHistory(url,next,'catalogue',historyMode);
  const initializingLocal=Boolean(beginLocalLoad);
  display(next);if(next==='setup')setSetupStep('catalogue',{updateHash:false});else $(next+'-title').focus({preventScroll:true});lockSetup();
  if(next==='settings')renderPrivacy();
  if(!initializingLocal && (next==='settings'||bibDirty))prepareBibliography();
  if(next==='career')renderCareer();
}
async function goMenu(){
  if(practice||(view==='settings'&&bibBusy))return;
  if(view==='race'){
    if(!confirm('Quit this race and return to the main menu? It will not be added to your scores.'))return;
    await returnHome();
  }else if(view==='results')await returnHome();
  navigateIdle('menu');
}
$('help-play').addEventListener('click',()=>$('menu-play').click());
$('quick-play').addEventListener('click',()=>openPublicRace());
$('first-race').addEventListener('click',()=>openPublicRace(0));
$('next-starter').addEventListener('click',async()=>{
  if(view!=='results'||practice||loading)return;
  const stage=Number($('next-starter').dataset.stage);
  prePractice=null;
  await returnHome(false,false);
  if(view!=='setup')return;
  setSetupStep('catalogue');
  await openPublicRace(stage);
});
async function openPublicRace(stage=null){
  if(view!=='setup'||setupStep!=='catalogue'||loading||practice||!baseEntry)return;
  // Leaving local setup during a download must not launch a delayed race.
  const ticket=menuVisit;
  if(entry!==baseEntry||!model){
    if(!await loadVersion(baseEntry.id)||view!=='setup'||setupStep!=='catalogue'||ticket!==menuVisit)return;
  }
  setCitationPreference('list');
  $('modifier-select').value='standard';
  $('duration-select').value='300';
  $('hint-select').value='on';
  $('prediction-guess').value='';
  for(const id of ['visual-enabled','visual-record','ghost-enabled'])$(id).checked=false;
  populateChallenges();
  if(!challengePool.length){notice('No challenges available. Choose a custom race.',true);return;}
  if(stage!==null){
    const starter=starterPlan(model)[stage];
    if(!starter){
      notice('This collection has no matching starter. Choose a challenge below.');
      return;
    }
    pick(starter);
    setSetupStep('challenge',{historyMode:'push'});
    return;
  }
  pick(randomChallenge(challengePool,null));
  display('setup');
  setSetupStep('challenge',{focus:false,historyMode:'push'});
  startRace();
}
$('menu-play').addEventListener('click',()=>{setCitationPreference('list');navigateIdle('setup');});
$('menu-modes').addEventListener('click',()=>navigateIdle('modes'));
function renderCareer(){
  const p=careerProgress(readProgression(proofStorage));
  const old=careerProgress(readProgression(storage)),oldBadges=achievementProgress(readAchievements(storage)).filter(a=>a.unlocked).length;
  $('legacy-career').textContent=old.xp.toLocaleString()+' previous XP · '+oldBadges+' previous badges (unverified, not included).';
  $('career-rank').textContent=p.rank;
  $('career-xp').textContent=p.xp.toLocaleString()+' XP · Rank '+p.level+' of 7';
  $('career-progress').max=p.goal;$('career-progress').value=p.progress;
  $('career-next').textContent=p.next?p.remaining+' XP to '+p.next:'Highest rank reached';
  $('career-completed').textContent=p.challenges.toLocaleString()+' distinct public challenges completed';
  const badges=achievementProgress(readAchievements(proofStorage));
  $('achievement-count').textContent=badges.filter(a=>a.unlocked).length+' of '+badges.length+' unlocked';
  const list=$('achievement-list');list.replaceChildren();
  for(const badge of badges){
    const card=node('article',undefined,'achievement-card');card.dataset.unlocked=String(badge.unlocked);
    const progress=node('progress');progress.max=badge.goal;progress.value=badge.value;progress.setAttribute('aria-label',badge.title+' progress');
    card.append(node('h3',badge.title),node('p',badge.description,'muted small'),progress,node('p',badge.unlocked?'Unlocked':badge.value+' / '+badge.goal,'achievement-state'));
    list.append(card);
  }
}
$('menu-career').addEventListener('click',()=>navigateIdle('career'));
$('career-back').addEventListener('click',goMenu);
$('career-clear').addEventListener('click',()=>{
  if(confirm('Reset your rank and XP in this browser? Race records and bibliography will not be changed.')){
    resetCategory('career',clearProgression);
  }
});
$('achievements-clear').addEventListener('click',()=>{
  if(confirm('Reset your achievement badges and milestones? Other local records will not change.')){
    resetCategory('achievements',clearAchievements);
  }
});
window.addEventListener('storage',event=>{if(event.key===null||event.key===EVIDENCE_KEY||event.key===EVIDENCE_FORMAT_KEY)refreshProofs();});
$('menu-leaderboard').addEventListener('click',()=>openLeaderboard('menu'));
$('setup-log').addEventListener('click',()=>openLeaderboard('setup'));
$('leaderboard-back').addEventListener('click',()=>{
  if(logReturn==='setup'){display('setup');setSetupStep(setupStep,{historyMode:'push'});lockSetup();}
  else navigateIdle('menu');
});
$('setup-next').addEventListener('click',()=>{if(view==='setup'&&!loading&&selected)setSetupStep('challenge',{historyMode:'push'});});
$('challenge-back').addEventListener('click',()=>{if(!practice)setSetupStep('catalogue',{historyMode:'push'});});
$('menu-help').addEventListener('click',()=>navigateIdle('help'));
$('menu-settings').addEventListener('click',()=>navigateIdle('settings'));
for(const id of ['main-menu-button','modes-back','help-back','settings-back','settings-done','setup-menu'])$(id).addEventListener('click',goMenu);
$('brand-menu').addEventListener('click',event=>{event.preventDefault();goMenu();});
function clearTourTargets(){
  for(const target of tourTargets){target.classList.remove('tour-target');target.removeAttribute('aria-describedby');}
  tourTargets=[];tourPrimary=null;
}
function clearTour(){
  document.body.classList.remove('tour-active');clearTourTargets();cancelAnimationFrame(tourFrame);tourFrame=0;tourFeedback='';
  for(const id of ['tour-shade','tour-hat','tour-popup'])$(id).hidden=true;
}
function positionTour(){
  tourFrame=0;
  if(!tourPrimary?.isConnected||$('tour-popup').hidden)return;
  const popup=$('tour-popup'),hat=$('tour-hat');
  const vv=window.visualViewport;
  const left=vv?.offsetLeft||0,top=vv?.offsetTop||0,right=left+(vv?.width||innerWidth),bottom=top+(vv?.height||innerHeight);
  const primary=tourPrimary.getBoundingClientRect();
  const rects=tourTargets.filter(t=>t.isConnected).map(t=>t.getBoundingClientRect());
  const group={left:Math.min(...rects.map(r=>r.left)),right:Math.max(...rects.map(r=>r.right)),top:Math.min(...rects.map(r=>r.top)),bottom:Math.max(...rects.map(r=>r.bottom))};
  const pad=12,gap=18;popup.style.maxHeight=Math.max(100,bottom-top-2*pad)+'px';
  const w=popup.offsetWidth,h=popup.offsetHeight;
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,Math.max(min,max)));
  let x,y;
  if(right-group.right>=w+gap+pad){x=group.right+gap;y=primary.top;}
  else if(group.left-left>=w+gap+pad){x=group.left-w-gap;y=primary.top;}
  else if(group.bottom+h+gap+pad<=bottom){x=group.right-w;y=group.bottom+gap;}
  else if(group.top-h-gap-pad>=top){x=group.right-w;y=group.top-h-gap;}
  else if(group.top-top>bottom-group.bottom){x=group.right-w;y=top+pad;}
  else{x=group.right-w;y=bottom-h-pad;}
  popup.style.left=clamp(x,left+pad,right-w-pad)+'px';
  popup.style.top=clamp(y,top+pad,bottom-h-pad)+'px';
  hat.hidden=primary.bottom<=top||primary.top>=bottom||primary.right<=left||primary.left>=right;
  if(!hat.hidden){
    hat.style.left=clamp(primary.right-hat.offsetWidth*.7,left+3,right-hat.offsetWidth-3)+'px';
    hat.style.top=clamp(primary.top-hat.offsetHeight*.73,top+3,bottom-hat.offsetHeight-3)+'px';
  }
}
function queueTourPosition(){if(!tourFrame)tourFrame=requestAnimationFrame(positionTour);}
function showTour({progress,title,message,primary,secondary=[],focus=null,feedback}){
  if(!primary?.isConnected)return;
  clearTourTargets();tourPrimary=primary;tourTargets=[...new Set([primary,...secondary.filter(Boolean)])];
  for(const target of tourTargets){target.classList.add('tour-target');target.setAttribute('aria-describedby','tour-instruction');}
  $('tour-progress').textContent=progress;$('tour-title').textContent=title;$('tour-instruction').textContent=message;
  if(feedback!==undefined)tourFeedback=feedback;
  $('tour-feedback').textContent=tourFeedback;$('tour-feedback').hidden=!tourFeedback;
  document.body.classList.add('tour-active');$('tour-shade').hidden=false;$('tour-popup').hidden=false;
  if(focus){
    primary.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    focus.focus({preventScroll:true});
  }
  positionTour();
}
window.addEventListener('scroll',queueTourPosition,{passive:true});
window.addEventListener('resize',queueTourPosition,{passive:true});
window.visualViewport?.addEventListener('resize',queueTourPosition,{passive:true});
window.visualViewport?.addEventListener('scroll',queueTourPosition,{passive:true});
document.addEventListener('keydown',event=>{
  if($('tour-popup').hidden)return;
  if(event.key==='Escape'){event.preventDefault();returnHome();return;}
  if(event.key!=='Tab')return;
  const targets=[...tourTargets.filter(t=>t.isConnected&&!t.disabled),$('tour-exit')];
  const index=targets.indexOf(document.activeElement);
  const next=event.shiftKey?(index<=0?targets.length-1:index-1):(index+1)%targets.length;
  event.preventDefault();targets[next]?.focus();
});
function lockSetup(){
  $('page-loading').hidden=!loading;
  $('first-race').disabled=loading||practice||!baseEntry||view!=='setup';
  $('quick-play').disabled=loading||practice||!baseEntry||view!=='setup';
  const blocked=loading||!model||!selected;
  $('preview-papers').hidden=blocked;
  $('setup-citation-view-control').hidden=practice;
  $('setup-fog-note').hidden=practice||citationPreference!=='fog';
  $('setup-citation-view').disabled=blocked||practice;
  for(const id of controls)$(id).disabled=blocked||(practice&&!['start-button'].includes(id));
  $('dataset-select').disabled=loading||!entries.length||practice;
  $('modifier-select').disabled=loading||!model||practice;$('leader-modifier').disabled=loading||!model||practice;
  if(currentModifier()==='hardcore'){$('hint-select').value='off';$('hint-select').disabled=true;}
  $('share-button').disabled=blocked||practice||entry?.corpus==='local';
  if(entry?.corpus==='local'&&(bibDirty||bibBusy))$('start-button').disabled=true;
  $('local-share-note').hidden=entry?.corpus!=='local';
  $('tutorial-button').disabled=practice||view==='race';
  $('practice-button').disabled=loading||!model||practice;
  $('challenge-back').disabled=practice||loading;
  $('setup-log').disabled=practice||loading;
  $('menu-leaderboard').disabled=loading;
  $('setup-menu').disabled=practice;
  $('guided-start').disabled=loading||!model||practice;
  $('main-menu-button').disabled=practice;
  renderGhostSetup();renderPredictionSetup();
}
function currentDuration(){return Number($('duration-select').value);}
function currentModifier(){const value=$('modifier-select').value;return validModifier(value)?value:'standard';}
function currentHint(){return currentModifier()!=='hardcore'&&$('hint-select').value!=='off';}
function directionLabel(direction){return direction==='references'?'References only (directed)':direction==='citing'?'Citing papers only (reverse direction)':'References and citing papers (two-way)';}
function challengeRules(modifier,challenge){
  const noHelp='No link hints, rescue or Auto-resolve';
  switch(modifier){
    case 'no-repeats':return ['No revisits or backtracking',noHelp];
    case 'limited':return [challenge?'Maximum '+(challenge.minHops+2)+' hops':'Shortest route + 2 hops',noHelp];
    case 'blind':return ['Shortest route hidden during play','No live ghost',noHelp];
    case 'hardcore':return ['No final-paper hint or backtracking',noHelp];
    case 'historical':return ['Papers through 2019 only',noHelp];
    default:return [];
  }
}
function renderModifier(){
  const m=currentModifier();
  const rules=challengeRules(m,selected);
  for(const id of ['modifier-help','review-rule']){
    $(id).replaceChildren(...rules.map(rule=>node('li',rule)));
    $(id).hidden=!rules.length;
  }
  $('modifier-count').textContent=challengePool.length+' solvable challenge'+(challengePool.length===1?'':'s');
  $('review-modifier').textContent=MODIFIERS[m].label;
  $('review-modifier').hidden=m==='standard';
  $('setup-warning').hidden=challengePool.length>0;
  $('setup-warning').textContent=challengePool.length?'':'No solvable challenges. Change the collection or modifier in Advanced options.';
  $('hint-help').hidden=m==='hardcore';
  renderAdvancedState();
}
function shortPaper(title){
  const chars=Array.from(title);
  return chars.length>24?chars.slice(0,23).join('').trimEnd()+'…':title;
}
function populateChallenges(pinned=null,shuffleCap='',warn=true){
  challengePool=model?modifierChallenges(model,currentModifier()):[];
  const select=$('challenge-select');select.replaceChildren();
  for(const c of challengePool){
    const opt=node('option',model.papers.get(c.start).title+' → '+model.papers.get(c.target).title+' ('+c.minHops+' hops, '+(c.direction==='both'?'two-way':c.direction)+')');opt.value=c.id;
    const direction=c.direction==='both'?'two-way':c.direction==='citing'?'citing only':'references only';
    opt.label=c.minHops+' hops · '+direction+' · '+shortPaper(model.papers.get(c.start).title)+' → '+shortPaper(model.papers.get(c.target).title);
    select.append(opt);
  }
  selected=null;
  const choice=pinned&&challengePool.find(c=>c.id===pinned)||dailyChallenge(entry.id,challengePool);
  if(choice)pick(choice);else{$('min-hops').textContent='—';$('start-title').textContent='—';$('target-title').textContent='—';$('start-meta').textContent='';$('target-meta').textContent='';$('challenge-mode').textContent='No valid challenge';}
  if(warn&&pinned&&choice?.id!==pinned)notice('The requested challenge is unavailable under these rules. Choose an eligible challenge; no race has started.',true);
  renderModifier();renderShuffleOptions(shuffleCap);refreshScores();updateBest();lockSetup();
}
function setupGhost(){
  return !practice&&currentModifier()!=='blind'&&entry&&selected?bestGhost(proofStorage,entry.id,selected.id,currentDuration(),currentHint(),currentModifier()):null;
}
function renderGhostSetup(){
  const ghost=setupGhost(),toggle=$('ghost-enabled'),key=ghost?.key??null;
  if(key!==ghostDraftKey){toggle.checked=false;ghostDraftKey=key;}
  $('ghost-setup').hidden=practice||entry?.corpus==='demo'||currentModifier()==='blind';
  toggle.disabled=!ghost||loading;
  renderVisualSetup();
  $('ghost-setup-status').textContent=ghost?'Fastest saved ghost: '+formatTime(ghost.times.at(-1),true)+' · '+ghost.times.length+' hops · '+helpLabel(ghost)+'.':'Finish this exact snapshot, challenge, modifier, time limit and final-paper hint setting to unlock a ghost.';
}

function visualScope(){
  return !practice&&citationPreference!=='fog'&&entry&&model&&selected&&entry.corpus!=='demo'&&currentModifier()!=='blind'?
    ghostScope(entry.id,selected.id,currentDuration(),currentHint(),currentModifier()):null;
}
function setupVisual(){
  const key=visualScope();if(!key)return null;
  let raw;try{raw=storage.getItem(VISUAL_GHOST_KEY);}catch{return null;}
  if(visualCache?.raw===raw&&visualCache.key===key&&visualCache.model===model)return visualCache.trace;
  const trace=raw?bestVisualGhost(storage,entry.id,selected.id,currentDuration(),currentHint(),currentModifier(),model):null;
  visualCache={raw,key,model,trace};return trace;
}
function renderVisualSetup(){
  const key=visualScope(),play=$('visual-enabled'),record=$('visual-record');
  if(key!==visualDraftKey){play.checked=false;record.checked=false;visualDraftKey=key;}
  const trace=key?setupVisual():null,canRecord=!!key&&!loading&&supportsLocalWrites(locks)&&readPolicy(storage)?.save===true;
  play.disabled=!trace||loading;
  if(play.disabled)play.checked=false;
  record.disabled=!canRecord||play.checked;
  if(record.disabled)record.checked=false;
  $('visual-opacity-control').hidden=!play.checked;
  renderGhostState();
  $('visual-ghost-status').textContent=citationPreference==='fog'?'Cursor recording and replay are unavailable in Fog Atlas.':trace?'Fastest cursor-recorded finish: '+formatTime(trace.elapsedMs,true)+' · '+(trace.visits.length-1)+' hops.':
    !canRecord?'No cursor recording available; automatic saving and safe local writes are required to record.':'No cursor recorded yet. Opt in above and complete this exact challenge to save your cursor.';
}
function renderGhostState(){
  const states=[];
  if($('ghost-enabled').checked)states.push('Timing ghost');
  if($('visual-record').checked)states.push('Recording on');
  if($('visual-enabled').checked)states.push('Replay · unscored');
  $('ghost-state').textContent=states.join(' · ')||'Optional';
}
for(const id of ['ghost-enabled','visual-record'])$(id).addEventListener('change',renderGhostState);
$('visual-enabled').addEventListener('change',()=>{renderVisualSetup();renderPredictionSetup();});
function removeVisualMarker(){visualMarker?.remove();visualMarker=null;}
function renderVisualBanner(){
  const banner=$('visual-ghost-race');
  banner.hidden=!(view==='race'&&(race?.visualGhost||visualRecorder));
  banner.textContent=race?.visualGhost?
    'Visual ghost · assisted practice (unscored). '+(activeVisual?'Cursor replay: '+formatTime(activeVisual.elapsedMs,true)+' · only on matching route and visible citation cards.':'Replay stopped; this run remains unscored.'):
    visualRecorder?'Recording cursor on citation cards only · saved only after a validated win.':'';
}
function captureVisual(event,kind){
  if(view!=='race'||race?.status!=='running'||!visualRecorder)return;
  const elapsed=performance.now()-race.startAt,hop=race.moves.length;
  const b=event?.target?.closest?.('button[data-paper-id]');
  if(kind==='hide'||!b||!$('links').contains(b)||b.disabled){
    visualRecorder.add(elapsed,hop,null,0,0,'hide');return;
  }
  const rect=b.getBoundingClientRect();if(!rect.width||!rect.height)return;
  visualRecorder.add(elapsed,hop,b.dataset.paperId,(event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height,kind);
}
$('links').addEventListener('pointermove',event=>{if(event.isTrusted&&event.pointerType!=='touch')captureVisual(event,'move');});
$('links').addEventListener('pointerleave',()=>captureVisual(null,'hide'));
window.addEventListener('blur',()=>captureVisual(null,'hide'));
document.addEventListener('visibilitychange',()=>{if(document.hidden){captureVisual(null,'hide');removeVisualMarker();}});
function renderVisualCursor(){
  if(view!=='race'||race?.status!=='running'||!activeVisual||document.hidden){removeVisualMarker();return;}
  const point=visualPointAt(activeVisual,race,performance.now()-race.startAt);
  // Only an already displayed legal option can carry the marker. Never
  // reveal a filtered/hidden card, auto-scroll, or inject a new choice.
  const button=point&&[...$('links').querySelectorAll('button[data-paper-id]')].find(b=>!b.disabled&&b.dataset.paperId===point.paper);
  if(!button){removeVisualMarker();return;}
  if(!visualMarker||visualMarker.parentElement!==button){removeVisualMarker();visualMarker=node('span',undefined,'visual-ghost-marker');visualMarker.setAttribute('aria-hidden','true');button.append(visualMarker);}
  visualMarker.style.left=(point.x*100)+'%';visualMarker.style.top=(point.y*100)+'%';visualMarker.style.opacity=String(Number(visualOpacity)/100);
  visualMarker.classList.toggle('is-click',point.click);visualMarker.classList.toggle('is-tap',point.tap);
}
function clearAllGhosts(store){const timing=clearGhosts(store),visual=clearVisualGhosts(store);visualCache=null;return timing&&visual;}
setInterval(()=>{if(activeVisual)renderVisualCursor();},100);

let lastGhostLive=null;
function renderGhostLive(){
  const panel=$('ghost-race');
  if(panel.hidden!==!activeGhost)panel.hidden=!activeGhost;
  if(!activeGhost||!race){lastGhostLive=null;return;}
  const elapsed=Math.max(0,performance.now()-race.startAt),count=ghostHopCount(activeGhost,elapsed);
  const player=race.moves.length;
  if(lastGhostLive?.ghost===activeGhost&&lastGhostLive?.race===race&&lastGhostLive?.count===count)return;
  lastGhostLive={ghost:activeGhost,race,count};
  const comparison=ghostSplit(activeGhost,race);
  $('ghost-player').textContent=player+' hops taken';$('ghost-player-bar').max=Math.max(activeGhost.times.length,player,1);$('ghost-player-bar').value=player;
  $('ghost-count').textContent=count+' of '+activeGhost.times.length+' hops'+(count===activeGhost.times.length?' · Finished':'');
  $('ghost-bar').max=activeGhost.times.length;$('ghost-bar').value=count;
  $('ghost-split').textContent=comparison===null?(player?'No matching ghost split.':'Your first transition will reveal a timed comparison.'):'Hop '+player+' split: '+(comparison===0?'Even':formatTime(Math.abs(comparison),true)+(comparison<0?' ahead':' behind'))+' (same hop number, not distance).';
}
function renderGhostResult(){
  const panel=$('ghost-result');panel.hidden=!activeGhost;
  $('ghost-split-details').open=false;$('ghost-splits').replaceChildren();
  if(!activeGhost)return;
  const elapsed=Math.round(race.endAt-race.startAt),difference=elapsed-activeGhost.times.at(-1);
  $('ghost-finish').textContent=race.status==='complete'?(difference===0?'Matched your ghost time':formatTime(Math.abs(difference),true)+(difference<0?' faster than your ghost':' slower than your ghost')):'Race not completed; ghost time unchanged.';
  $('ghost-detail').textContent='Ghost: '+formatTime(activeGhost.times.at(-1),true)+' · '+activeGhost.times.length+' hops · '+helpLabel(activeGhost)+'. Player: '+race.moves.length+' hops. Split times compare hop numbers, not paper identities. Ghosts use elapsed time, not Race Cost.';
}
function renderGhostSplits(){
  if(view!=='results'||!race||!activeGhost||!$('ghost-split-details').open||$('ghost-splits').children.length)return;
  const tbody=$('ghost-splits');
  for(let i=0;i<Math.max(race.moves.length,activeGhost.times.length);i++){
    // The full race timeline remains available; keep this comparison bounded.
    if(i>=256)break;
    const player=race.moves[i]?.totalMs,ghost=activeGhost.times[i];
    const tr=node('tr');tr.append(node('td',String(i+1)),node('td',player===undefined?'—':formatTime(player,true)),node('td',ghost===undefined?'—':formatTime(ghost,true)),node('td',player===undefined||ghost===undefined?'—':(player<ghost?'−':player>ghost?'+':'')+formatTime(Math.abs(player-ghost),true)));tbody.append(tr);
  }
}
$('ghost-split-details').addEventListener('toggle',renderGhostSplits);
$('ghost-clear').addEventListener('click',()=>{
  if(confirm('Clear all personal ghost replays in this browser? Race scores and career progress will remain.')){
    resetCategory('ghosts',clearAllGhosts);
  }
});


$('prediction-help').textContent='Predict the total citation hops in this run, or leave blank. Exact: earn up to '+PREDICTION_EXACT_CREDIT+' points. Each hop off loses '+PREDICTION_ERROR_COST+' (maximum '+PREDICTION_MAX_PENALTY+'). No monetary stakes.';
function guessText(n){return n+' hop'+(n===1?'':'s');}
function renderPredictionSetup(){
  const panel=$('prediction-setup'),input=$('prediction-guess');
  panel.hidden=practice;
  const key=entry&&selected?entry.id+'|'+selected.id+'|'+currentModifier():null;
  if(key!==predictionChallenge){input.value='';predictionChallenge=key;}
  const blocked=practice||loading||!model||!selected||$('visual-enabled').checked;
  input.disabled=blocked;
  if(!selected){$('prediction-status').textContent='';renderPredictionState();return;}
  const min=selected.minHops,max=currentModifier()==='limited'?Math.min(maxPredictedHops(min),min+2):maxPredictedHops(min);
  input.min=String(min);input.max=String(max);input.placeholder='e.g. '+min;
  $('prediction-status').textContent='Valid prediction: '+min+'–'+max+' hops (based on the shortest route'+(currentModifier()==='limited'?' and hop budget':' to twice that length')+').';
  renderPredictionState();
}
function renderPredictionState(){
  const input=$('prediction-guess');
  $('prediction-state').textContent=input.disabled?'Unavailable':
    !input.validity.valid?'Check prediction':input.value?input.value+' hops':'Optional';
}
$('prediction-guess').addEventListener('input',renderPredictionState);
function describePrediction(r,cost){
  if(r.predictedHops===null||r.predictedHops===undefined)return null;
  const guess=r.predictedHops,actual=r.moves.length;
  if(r.status!=='complete'||!cost)return {outcome:'timeout',label:'Prediction not scored',detail:'Predicted '+guessText(guess)+' · '+guessText(actual)+' taken before the race ended. No score or prediction adjustment.'};
  const result=hopPredictionOutcome(guess,actual,r.challenge.minHops);
  if(!result)return null;
  const labels={exact:'Prediction correct!',over:'More hops than predicted',under:'Fewer hops than predicted'};
  const adjustment=result.outcome==='exact'?'+'+cost.predictionCredit+' points': '−'+cost.predictionPenalty+' points';
  return {...result,label:labels[result.outcome],detail:'Predicted '+guessText(guess)+' · Actual '+guessText(actual)+' · '+adjustment+'.'};
}
function renderPredictionReport(cost){
  const result=describePrediction(race,cost),panel=$('result-prediction');
  panel.hidden=!result;
  if(!result){delete panel.dataset.outcome;return;}
  panel.dataset.outcome=result.outcome;$('prediction-outcome').textContent=result.label;
  $('prediction-result-detail').textContent=result.detail;
}
function predictionLabel(r){return r.predictedHops===null||r.predictedHops===undefined?'':' · Predicted '+guessText(r.predictedHops);}
const hintLabel=enabled=>enabled===false?'Unassisted':'Assisted';
const costLabel=cost=>cost.version>=6?racePoints(cost)+" points":(cost.assistCost||cost.predictionPenalty)?cost.total+' points':cost.total+' / '+COST_LIMIT;
const helpLabel=r=>[(r.manualHints||0)+' link hint'+(r.manualHints===1?'':'s'),r.rescueUsed?'rescue used':null].filter(Boolean).join(' · ');
function shuffleMax(){return $('shuffle-max').value===''?Infinity:Number($('shuffle-max').value);}
function renderAdvancedState(){
  const cap=shuffleMax();
  $('advanced-state').textContent=MODIFIERS[currentModifier()].label+(Number.isFinite(cap)?' · Shuffle ≤ '+cap+' hops':'');
}
function updateShuffleSummary(){
  renderAdvancedState();
  const challenges=model?challengePool:[];
  const lengths=availableHopLengths(challenges,shuffleMax());
  const count=challenges.filter(c=>lengths.includes(c.minHops)).length;
  $('shuffle-summary').textContent=lengths.length>1
    ?'Equal chance of '+lengths.join(', ')+' hops · '+count+' eligible challenges.'
    :lengths.length===1?'Only '+lengths[0]+' hops in range · '+count+' eligible '+(count===1?'challenge.':'challenges.')
    :'No eligible challenges.';
  $('random-button').disabled=loading||practice||!selected||!lengths.length;
}
function renderShuffleOptions(value=''){
  const select=$('shuffle-max');const lengths=availableHopLengths(challengePool);
  select.replaceChildren();
  const any=node('option','Any available');any.value='';select.append(any);
  for(const length of lengths){const opt=node('option','At most '+length+' hops');opt.value=String(length);select.append(opt);}
  select.value=lengths.includes(Number(value))?value:'';
  updateShuffleSummary();
}
function metadata(p){return [p.authors,p.year].filter(Boolean).join(' · ')||'Metadata unavailable';}
function pick(c){
  if(!c||!model?.challenges.has(c.id))return;
  c=challengePool.find(x=>x.id===c.id);if(!c)return;
  selected=c;$('challenge-select').value=c.id;
  const stage=entry===baseEntry&&currentModifier()==='standard'?starterPlan(model).indexOf(c):-1;
  $('starter-tip').hidden=stage<0;
  $('starter-tip').textContent=stage===0?'Choose any first paper. Every opening leads to the destination in two hops.':
    stage===1?'One opening gets you there in two hops. Look for a shared topic. You can follow a link back if you take a detour.':'';
  const start=model.papers.get(c.start),target=model.papers.get(c.target);
  $('start-title').textContent=start.title;$('start-meta').textContent=metadata(start);
  $('target-title').textContent=target.title;$('target-meta').textContent=metadata(target);
  $('preview-start-title').textContent=start.title;
  $('preview-target-title').textContent=target.title;
  $('paper-credits').open=false;
  $('challenge-mode').textContent=c.direction==='both'?'References or citing papers':c.direction==='references'?'References only':'Citing papers only';
  $('min-hops').textContent=c.minHops+' hops';renderModifier();updateBest();lockSetup();
}
function updateBest(){
  $('leader-modifier').value=currentModifier();
  const board=currentLeaderboard();
  const scope=selected&&entry&&entry.corpus!=='demo'?personalRecords(board,entry.id,selected.id,currentDuration(),selected.minHops):null;
  const b=scope?.best;
  if(view==='leaderboard'){
    const old=selected&&entry?personalRecords(readLeaderboard(storage,currentModifier()),entry.id,selected.id,currentDuration(),selected.minHops):null;
    $('legacy-leader').textContent=old?old.finishes.toLocaleString()+' previous finishes · fastest '+formatTime(old.fastestMs,true)+' · slowest '+formatTime(old.slowestMs,true)+(old.best?' · Cost v'+old.best.cost.version+': '+costLabel(old.best.cost):'')+' (unverified, not included).':'No archived records for the selected scope.';
  }
  $('review-duration').textContent=currentDuration()/60+' minutes';
  $('personal-best').textContent=b?(b.cost.version>=6?'Best local score: ':'Lowest local cost: ')+costLabel(b.cost)+' · v'+b.cost.version+' · '+formatTime(b.elapsedMs,true)+' · '+b.hops+' hops · '+hintLabel(b.targetHint)+' · '+helpLabel(b)+predictionLabel(b):entry?.corpus==='demo'?'Practice races are not added to local scores.':'No local finish yet for this challenge and time limit.';
  $('leader-fastest').textContent=scope?formatTime(scope.fastestMs,true):'—';
  $('leader-slowest').textContent=scope?formatTime(scope.slowestMs,true):'—';
  $('leader-cost').textContent=b?costLabel(b.cost):'—';
  $('leader-cost-version').textContent=b?(b.cost.version>=6?'Score v':'Race Cost v')+b.cost.version+(scope?.legacyBest&&b.cost.version!==4?' · Previous v4 best: '+costLabel(scope.legacyBest.cost):''):'';
  $('leader-finishes').textContent=scope?scope.finishes.toLocaleString():'0';
  $('leader-scope').textContent=entry?.corpus==='demo'?'Fictional practice is unranked.':'Selected challenge: '+(selected&&model?model.papers.get(selected.start).title+' → '+model.papers.get(selected.target).title:'None')+' · '+(entry?.title||'Collection loading')+(entry?' ('+entry.id+')':'')+' · '+currentDuration()/60+'-minute limit · '+MODIFIERS[currentModifier()].label+(currentModifier()==='hardcore'?' · final-paper hint off.':' · both hint settings.');
  const favorite=entry&&model?favoritePaper(board,entry.id,model):null;
  $('favorite-paper').textContent=favorite?favorite.title:'No linking-paper selections recorded yet.';
  $('favorite-count').textContent=favorite?favorite.count.toLocaleString()+' intermediate selection'+(favorite.count===1?'':'s')+' in this collection version.':'Counts intermediate papers chosen in completed real-paper races; not the required destination.';
}
function refreshScores(){
  const parent=$('score-list');parent.replaceChildren();
  const recent=currentLeaderboard().history.slice(0,5);
  if(!recent.length){parent.append(node('p','No completed real-paper races yet.','muted small'));return;}
  for(const r of recent){
    const el=node('div',undefined,'score');
    const knownOptimal=r.version===entry?.id?challengePool.find(c=>c.id===r.challenge)?.minHops:undefined;
    const cost=raceCost({...r,costVersion:r.costVersion??4,optimalHops:knownOptimal??r.optimalHops});
    const date=node('time',r.date.slice(0,10),'ledger-date');date.dateTime=r.date.slice(0,10);
    const paper=node('div',undefined,'ledger-paper');paper.append(node('strong',r.target),node('small',hintLabel(r.targetHint)+' · '+helpLabel(r)+predictionLabel(r)+(r.version.startsWith('local-')?' · My bibliography':'')));
    const stats=node('div',undefined,'ledger-stats');stats.append(node('strong',formatTime(r.elapsedMs,true)),node('small',r.hops+' hops · '+(cost?(cost.version>=6?'Score v':'Cost v')+cost.version+' · '+costLabel(cost):'Cost unavailable')));
    el.append(date,paper,stats);
    parent.append(el);
  }
}
function renderDatasetSelect(chosen){
  const list=$('dataset-select');list.replaceChildren();
  for(const e of [...entries,...(localCollection?[localCollection.entry]:[])].filter(x=>x.active||x.id===chosen)){
    const opt=node('option',e.title+(e.active?'':' (archived snapshot)'));opt.value=e.id;list.append(opt);
  }
  if(chosen)list.value=chosen;
}
function validateManifest(m){
  if(m?.schemaVersion!==1||!Array.isArray(m.datasets)||!m.datasets.length||m.datasets.length>60)throw Error('Manifest is unavailable or invalid');
  const ids=new Set();let total=0;
  for(const e of m.datasets){
    if(!VERSION_RE.test(e.id)||ids.has(e.id)||e.file!=='datasets/'+e.id+'.json'||!e.id.startsWith(e.corpus+'-')||!/^([a-f0-9]{64})$/.test(e.sha256)||!e.id.endsWith(e.sha256.slice(0,24))||!Number.isInteger(e.bytes)||e.bytes<=0||e.bytes>10*1024*1024)throw Error('Invalid public dataset entry');
    if(typeof e.active!=='boolean'||typeof e.title!=='string'||e.title.length>100||!Number.isInteger(e.paperCount)||e.paperCount<3||e.paperCount>10000||!Number.isInteger(e.edgeCount)||e.edgeCount<2||e.edgeCount>100000||!Number.isInteger(e.challengeCount)||e.challengeCount<1||e.challengeCount>500)throw Error('Invalid public dataset counts');
    total+=e.bytes;if(total>50*1024*1024)throw Error('Manifest exceeds retained dataset budget');
    ids.add(e.id);
  }
  if(!m.datasets.some(e=>e.active))throw Error('No active public collection');
  return m.datasets;
}
async function downloadPublic(chosen,signal){
  if(publicModels.has(chosen.id))return publicModels.get(chosen.id);
  if(chosen.id===baseEntry?.id&&baseData&&baseModel)return {data:baseData,model:baseModel};
  const response=await fetch('./'+chosen.file,{cache:'force-cache',signal});
  if(!response.ok)throw Error('Dataset could not be downloaded');
  const bytes=await readBounded(response,chosen.bytes);
  if(bytes.byteLength!==chosen.bytes||bytes.byteLength>10*1024*1024)throw Error('Dataset size differs from manifest');
  if(!globalThis.crypto?.subtle)throw Error('Open the GitHub Pages HTTPS site or localhost to verify the dataset');
  const actual=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(actual!==chosen.sha256)throw Error('Dataset checksum did not match; retry after publication finishes');
  const data=JSON.parse(new TextDecoder().decode(bytes));
  const g=graphModel(data);
  if(data.corpus!==chosen.corpus||g.papers.size!==chosen.paperCount||data.edges.length!==chosen.edgeCount||g.challenges.size!==chosen.challengeCount)throw Error('Dataset contents do not match manifest');
  if(chosen.id===baseEntry?.id){baseData=data;baseModel=g;}
  const result={data,model:g};publicModels.set(chosen.id,result);return result;
}
async function loadVersion(id,pinned=null,shuffleCap=''){
  const personal=id===localCollection?.entry.id?localCollection:null;
  const chosen=personal?.entry||entries.find(e=>e.id===id);
  if(!chosen){notice('That dataset version is no longer available. Select an available collection to start a new challenge.',true);return false;}
  loadAbort?.abort();const controller=new AbortController();loadAbort=controller;
  const generation=++loadGeneration; loading=true;model=null;selected=null;entry=null;challengePool=[];updateBest();lockSetup();renderDatasetSelect(id);
  $('setup-warning').hidden=true;$('dataset-kind').textContent='Loading…';
  $('dataset-summary').textContent='Loading and checking the snapshot…';
  $('shuffle-summary').textContent='';
  try{
    const {data,model:g}=personal||await downloadPublic(chosen,controller.signal);
    if(generation!==loadGeneration)return false;
    entry=chosen;model=g;await refreshProofs();if(generation!==loadGeneration)return false;loading=false;refreshScores();
    const isDemo=entry.corpus==='demo';$('dataset-kind').textContent=isDemo?'Fictional practice':entry.corpus==='arxiv'?'arXiv papers':entry.corpus==='local'?'My bibliography':'Computer science';
    $('dataset-kind').classList.toggle('demo',isDemo);
    $('dataset-summary').textContent=entry.paperCount.toLocaleString()+' papers · '+entry.edgeCount.toLocaleString()+' citation links · '+entry.challengeCount.toLocaleString()+(entry.corpus==='local'?' solvable local tasks. ':' verified solvable tasks. ')+data.sourceNote;
    populateChallenges(pinned,shuffleCap);
    return true;
  }catch(error){
    if(generation!==loadGeneration)return false;
    loading=false;practice=false;lockSetup();$('dataset-kind').textContent='Unavailable';$('dataset-summary').textContent='Snapshot unavailable. Choose a collection or reload.';
    notice(error.message,true);return false;
  }
}
function bibMessage(message,error=false){
  $('bib-status').textContent=message;
  $('bib-status').classList.toggle('error',error);
}
function lockBibliography(){
  const readOnly=!supportsLocalWrites(locks);
  const blocked=bibBusy||!bibReady;
  for(const id of ['bib-url','bib-title','bib-authors','bib-year','bib-add-paper'])$(id).disabled=readOnly||blocked;
  for(const id of ['bib-citing','bib-cited','bib-add-link'])$(id).disabled=readOnly||blocked||!bibliography?.papers.length;
  $('bib-clear').disabled=readOnly||bibBusy||!baseData||(!bibliography?.papers.length&&!bibliography?.edges.length&&bibReady);
  for(const id of ['settings-back','settings-done'])$(id).disabled=bibBusy;
  $('bib-play').disabled=blocked||!localCollection;
  for(const b of document.querySelectorAll('#bib-papers button,#bib-citations button'))b.disabled=readOnly||blocked;
  $('privacy-delete-all').disabled=readOnly||bibBusy;
}
function renderBibliography(){
  if(!bibliography||!baseData){lockBibliography();return;}
  const options=[...baseData.papers,...bibliography.papers].sort((a,b)=>a.title.localeCompare(b.title)||a.id.localeCompare(b.id));
  const names=new Map(options.map(p=>[p.id,p.title]));
  for(const id of ['bib-citing','bib-cited']){
    const select=$(id),previous=select.value;
    select.replaceChildren();const blank=node('option','Choose a paper');blank.value='';select.append(blank);
    for(const p of options){
      const o=node('option',p.title+(p.id.startsWith('LOCAL:')?' (my paper)':''));o.value=p.id;select.append(o);
    }
    if(names.has(previous))select.value=previous;
  }
  $('bib-papers').replaceChildren();$('bib-citations').replaceChildren();
  for(const p of bibliography.papers){
    const row=node('div',undefined,'bib-item'),info=node('div'),remove=node('button','Remove','secondary');
    const link=node('a',p.url);link.href=p.url;link.target='_blank';link.rel='noopener noreferrer';
    info.append(node('strong',p.title),node('small',metadata(p)),link,node('small',localCollection?.playableIds.has(p.id)?'Playable in local challenges':'Saved · no playable route yet'));
    remove.type='button';remove.setAttribute('aria-label','Remove '+p.title);remove.addEventListener('click',()=>{if(confirm('Remove this paper and its local citations? All private collection records and ghosts will also be cleared.'))changeBibliography(b=>removeLocalPaper(b,p.id));});
    row.append(info,remove);$('bib-papers').append(row);
  }
  for(const [from,to] of bibliography.edges){
    const row=node('div',undefined,'bib-item'),info=node('div'),remove=node('button','Remove','secondary');
    info.append(node('strong',(names.get(from)||'Unavailable paper')+' → '+(names.get(to)||'Unavailable paper')));
    if(!names.has(from)||!names.has(to))info.append(node('small','A paper is no longer in the active base; this citation is not playable.'));
    remove.type='button';remove.setAttribute('aria-label','Remove citation from '+(names.get(from)||'unavailable paper')+' to '+(names.get(to)||'unavailable paper'));
    remove.addEventListener('click',()=>changeBibliography(b=>removeLocalCitation(b,from,to)));row.append(info,remove);$('bib-citations').append(row);
  }
  if(!bibliography.papers.length)$('bib-papers').append(node('p','No saved papers yet.','muted small'));
  if(!bibliography.edges.length)$('bib-citations').append(node('p','No saved citations yet.','muted small'));
  bibMessage(bibliography.papers.length+' saved paper(s) · '+bibliography.edges.length+' saved citation(s) · '+(localCollection?.entry.challengeCount??0)+' playable local challenges.');
  lockBibliography();
}
async function rebuildBibliography(value,next=undefined){
  if(next===undefined)next=await buildLocalCollection(baseEntry,baseData,value);
  const old=entry?.corpus==='local'?entry.id:null;
  bibliography=value;localCollection=next;bibReady=true;
  renderDatasetSelect(entry?.id);
  // A modified collection has a different immutable fingerprint. Never silently
  // keep playing or scoring an older local graph after editing it in Settings.
  if(old&&old!==next?.entry.id&&view!=='race'&&view!=='results')await loadVersion(next?.entry.id||baseEntry.id);
  renderBibliography();await refreshProofs();
}
async function prepareBibliography(){
  if(!baseEntry||bibBusy||view==='race'||view==='results')return;
  bibBusy=true;lockBibliography();lockSetup();
  try{
    if(!baseData)await downloadPublic(baseEntry);
    do{
      bibDirty=false;
      const raw=storage.getItem(BIB_KEY);
      await rebuildBibliography(readBibliography({getItem:()=>raw}));
      bibLoadedRaw=raw;
    }while(bibDirty&&view!=='race'&&view!=='results');
  }catch(error){
    bibReady=false;bibliography=null;localCollection=null;
    if(entry?.corpus==='local'&&view!=='race'&&view!=='results')await loadVersion(baseEntry.id);
    renderDatasetSelect(entry?.id);
    $('bib-papers').replaceChildren();$('bib-citations').replaceChildren();
    bibMessage('Bibliography unavailable: '+error.message+' Clear it to recover from invalid stored data.',true);
  }finally{bibBusy=false;lockBibliography();lockSetup();}
}
async function changeBibliography(transform,{clear=false}={}){
  if(!supportsLocalWrites(locks)||bibBusy||!baseData||view!=='settings'||!bibReady&&!clear)return false;
  bibBusy=true;lockBibliography();lockSetup();
  try{
    const result=await withLocalWrite(locks,async()=>{
      if(clear){rotatePolicy(storage);const removed=await clearLocalEvidence(storage);if(!removed.ok)throw Error('Private race evidence could not be removed. Clear all verified evidence first.');purgePrivateResults(storage);return {value:clearBibliography(storage),next:null,raw:null};}
      const raw=storage.getItem(BIB_KEY),previous=readBibliography({getItem:()=>raw});
      const candidate=await transform(previous);
      const next=await buildLocalCollection(baseEntry,baseData,candidate);
      if(candidate.papers.length<previous.papers.length||candidate.edges.length<previous.edges.length){rotatePolicy(storage);const removed=await clearLocalEvidence(storage);if(!removed.ok)throw Error('Private race evidence could not be removed. Clear all verified evidence first.');purgePrivateResults(storage);}
      const value=saveBibliography(storage,candidate);
      return {value,next,raw:JSON.stringify(value)};
    });
    bibDirty=false;await rebuildBibliography(result.value,result.next);bibLoadedRaw=result.raw;
    invalidateLeaderboard();refreshScores();updateBest();renderPrivacy();return true;
  }catch(error){bibMessage(error.message||'Unable to save bibliography in this browser.',true);return false;}
  finally{
    bibBusy=false;lockBibliography();lockSetup();
    if(bibDirty&&view!=='race'&&view!=='results'){
      await prepareBibliography();
      notice('Your bibliography was refreshed after a change in another tab. Review it before continuing.');
    }
  }
}
window.addEventListener('storage',event=>{
  if(event.key!==null&&event.key!==BIB_KEY)return;
  bibDirty=true;
  if(view!=='race'&&view!=='results'&&!practice)prepareBibliography();
});
$('bib-paper-form').addEventListener('submit',async e=>{
  e.preventDefault();
  const input={url:$('bib-url').value,title:$('bib-title').value,authors:$('bib-authors').value,year:$('bib-year').value};
  if(await changeBibliography(b=>addLocalPaper(b,baseData,input)))$('bib-paper-form').reset();
});
$('bib-link-form').addEventListener('submit',e=>{
  e.preventDefault();const from=$('bib-citing').value,to=$('bib-cited').value;
  changeBibliography(b=>addLocalCitation(b,baseData,from,to));
});
$('bib-clear').addEventListener('click',()=>{
  if(confirm('Clear your saved bibliography and local citation links, including its validated local race evidence? Public records remain.'))changeBibliography(null,{clear:true});
});
$('bib-play').addEventListener('click',()=>{
  if(!localCollection||bibBusy)return;
  setCitationPreference('list');navigateIdle('setup');loadVersion(localCollection.entry.id);
});
function urlFor(){
  if(entry.corpus==='local')throw Error('Personal bibliography challenges cannot be shared.');
  const u=new URL(location.href);u.search='';u.hash=shareFragment(entry.id,selected.id,currentDuration(),race?.targetHint??currentHint(),race?.modifier??currentModifier());return u.href;
}
function closeCopy(restoreFocus=true){
  copyGeneration++;
  $('copy-fallback').hidden=true;$('copy-text').value='';
  if(restoreFocus&&copyReturn?.isConnected)copyReturn.focus({preventScroll:true});
  copyReturn=null;
}
async function copyText(text,message){
  closeCopy(false);
  const generation=copyGeneration,origin=document.activeElement;
  try{
    await navigator.clipboard.writeText(text);
    if(generation===copyGeneration)notice(message);
  }catch{
    if(generation!==copyGeneration)return;
    copyReturn=origin;$('copy-fallback').hidden=false;$('copy-text').value=text;$('copy-text').focus();$('copy-text').select();notice('Clipboard permission unavailable. Select and copy the displayed text.');
  }
}
function raceTour(focus=false,feedback){
  if(!practice||view!=='race')return;
  const action=PRACTICE_STEPS[step];
  if(!action)return;
  const title=model.papers.get(action.value).title;
  const input=$('filter');
  const card=[...$('links').querySelectorAll('[data-paper-id]')].find(el=>el.dataset.paperId===action.value);
  const hasQuery=Boolean(input.value.trim());
  let message;
  if(!card)message='The search does not show '+title+'. Clear the filter or search for another part of its title.';
  else if(action.search&&!hasQuery)message='Try searching for any part of '+title+' in the outlined search field, or select the highlighted paper directly.';
  else if(hasQuery)message='Select the highlighted '+title+' citation to move to that paper. You can still edit or clear your search.';
  else message='Select the highlighted citation, '+title+', to make your next hop.';
  const primary=card||input;
  showTour({progress:'Step '+(step+2)+' of 6',title:card?'Choose '+title.replace(/^Demo: /,''):'Find '+title.replace(/^Demo: /,''),message,primary,
    secondary:card?[input]:[],focus:focus?(action.search&&!touch()?input:primary):null,feedback});
}
async function practiceStart(returnEntry=entry){
  if(view==='race'||loading||practice)return;
  if(!prePractice&&returnEntry)prePractice={version:returnEntry.id,challenge:selected?.id??null,duration:currentDuration(),targetHint:currentHint(),shuffleCap:$('shuffle-max').value,returnView:view==='menu'?'menu':view==='help'?'help':'setup',returnStep:setupStep,modifier:currentModifier(),predictionDraft:$('prediction-guess').value};
  guardRaceHistory();clearTour();$('modifier-select').value='standard';practice=true;step=-1;display('setup');const demo=entries.find(e=>e.corpus==='demo'&&e.active);
  if(!demo){await returnHome();notice('No practice snapshot is published.',true);return;}
  if(!await loadVersion(demo.id)){practice=false;returnHome();return;}
  const canned=[...model.challenges.values()].find(c=>c.start===PRACTICE_ROUTE[0]&&c.target===PRACTICE_ROUTE.at(-1)&&c.direction==='both');
  if(!canned){practice=false;notice('The canned practice route is missing.',true);lockSetup();return;}
  pick(canned);$('duration-select').value='900';$('hint-select').value='on';updateBest();setSetupStep('challenge',{focus:false,updateHash:false});lockSetup();
  showTour({progress:'Step 1 of 6',title:'Start the practice race',message:'Select Play to practice with fictional papers. Follow the highlighted choices for four hops. Practice earns no points.',primary:$('start-button'),focus:$('start-button'),feedback:''});
}
const checkpointKey='research-race.active-tab.v1';
function clearCheckpoint(){
  try{sessionStorage.removeItem(checkpointKey);}catch{}
}
function saveCheckpoint(){
  if(view!=='race'||race?.status!=='running')return false;
  if(practice||visualRecorder||race.moves.length>MAX_EVIDENCE_HOPS||!maySave(storage,raceSaveEpoch)){clearCheckpoint();return false;}
  try{
    sessionStorage.setItem(checkpointKey,JSON.stringify({
      format:1,costVersion:race.costVersion,url:location.href,version:entry.id,challenge:race.challenge.id,epoch:raceSaveEpoch,
      start:performance.timeOrigin+race.startAt,written:performance.timeOrigin+performance.now(),
      duration:race.duration,modifier:race.modifier,targetHint:race.targetHint,prediction:race.predictedHops,
      moves:race.moves.map(m=>[m.to,m.at-race.startAt,Boolean(m.backtrack)]),hints:race.hintEvents,
      view:citationPreference,returnDirection:fogReturnDirection,ghost:!!activeGhost,visual:race.visualGhost,opacity:visualOpacity
    }));
    return true;
  }catch{clearCheckpoint();return false;}
}
function beforeRaceUnload(event){
  if(saveCheckpoint())return;
  event.preventDefault();event.returnValue=true;
}
window.addEventListener('pagehide',saveCheckpoint);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveCheckpoint();});
function readCheckpoint(){
  try{
    const raw=sessionStorage.getItem(checkpointKey);
    if(!history.state?.guard||performance.getEntriesByType('navigation')[0]?.type!=='reload'||!raw||raw.length>300000)return null;
    const saved=JSON.parse(raw);
    return saved.url===location.href&&maySave(storage,saved.epoch)?saved:null;
  }catch{return null;}
}
async function resumeCheckpoint(saved){
  if(!saved||!maySave(storage,saved.epoch)||view!=='setup')return;
  const personal=localCollection?.entry.id===saved.version;
  if(!personal&&entry?.id!==saved.version)return;
  $('modifier-select').value=saved.modifier;$('duration-select').value=String(saved.duration);$('hint-select').value=saved.targetHint?'on':'off';
  if(personal&&!await loadVersion(saved.version,saved.challenge))return;
  if(selected?.id!==saved.challenge||!maySave(storage,saved.epoch))return;
  const restored=replayCheckpoint(saved,model,performance.timeOrigin,performance.now());
  setCitationPreference(saved.view);
  setSetupStep('challenge',{focus:false,updateHash:false});
  guardUrl=location.href;history.replaceState({rr:1,guard:true},'',guardUrl);
  race={...restored,visualGhost:saved.visual===true};
  raceSaveEpoch=saved.epoch;raceStartDate=new Date(saved.start);activeGhost=saved.ghost?setupGhost():null;
  activeVisual=race.visualGhost?setupVisual():null;
  visualOpacity=['20','30','45'].includes(saved.opacity)?saved.opacity:'30';
  fogRace=saved.view==='fog';fogReturnDirection=saved.returnDirection;
  displayRace();
  if(race.status==='timeout')finish();
  else notice('Race resumed. The original timer is still running.');
}
function startRace(){
  if(view!=='setup'||setupStep!=='challenge'||!selected||!model||loading)return;
  if(entry.corpus==='local'){
    try{if(storage.getItem(BIB_KEY)!==bibLoadedRaw)bibDirty=true;}catch{bibDirty=true;}
    if(bibDirty||bibBusy){notice('Your bibliography is refreshing. Review the updated challenge before starting.');prepareBibliography();return;}
  }
  const original=model.challenges.get(selected.id),modifier=currentModifier(),checked=modifiedChallenge(model,original,modifier);
  if(!checked||checked.minHops!==selected.minHops||(modifier!=='historical'&&shortest(model,selected.start,selected.target,selected.direction)!==selected.minHops)){notice('This challenge failed its path check. Choose a different one.',true);return;}
  const input=$('prediction-guess'),visualSelected=!practice&&citationPreference!=='fog'&&$('visual-enabled').checked;
  const chosenVisual=visualSelected?setupVisual():null;
  if(visualSelected&&!chosenVisual){notice('The cursor recording is no longer available. Review the challenge before starting.');renderVisualSetup();return;}
  let predictedHops=null;
  if(!practice&&!visualSelected){
    if(!input.checkValidity()){$('prediction-setup').open=true;input.reportValidity();return;}
    predictedHops=input.value===''?null:Number(input.value);
    if(!validHopPrediction(predictedHops,selected.minHops)||(modifier==='limited'&&predictedHops!==null&&predictedHops>selected.minHops+2)){
      notice('Choose a whole number between '+selected.minHops+' and '+Number(input.max)+' hops, or leave the prediction blank.',true);
      $('prediction-setup').open=true;input.focus();return;
    }
  }
  if(!practice)setSetupStep('challenge',{focus:false});
  guardRaceHistory();
  race=newRace(model,original,currentDuration(),performance.now(),practice||currentHint(),!practice,predictedHops,modifier);
  graphOpen=false;
  $('paper-notes').open=false;
  raceSaveEpoch=readPolicy(storage)?.epoch??null;raceStartDate=new Date();activeGhost=$('ghost-enabled').checked?setupGhost():null;
  activeVisual=chosenVisual;visualOpacity=['20','30','45'].includes($('visual-opacity').value)?$('visual-opacity').value:'30';
  race={...race,visualGhost:!!activeVisual,guided:practice};
  viewSettings={};
  fogRace=!practice&&citationPreference==='fog';fogReturnDirection=null;
  visualRecorder=!practice&&!fogRace&&!activeVisual&&$('visual-record').checked&&visualScope()&&supportsLocalWrites(locks)&&maySave(storage,raceSaveEpoch)?createVisualRecorder(model,race.duration):null;
  $('visual-record').checked=false;
  displayRace();
}
function displayRace(){
  const modifier=race.modifier;
  window.addEventListener('beforeunload',beforeRaceUnload);
  $('prediction-guess').value='';citationState=null;alternateChoices=null;
  savedResult=false;reportSnapshot=null;$('result-career').hidden=true;$('new-achievements').hidden=true;visibleLimit=60;$('filter').value='';clearTour();
  if(practice)step=0;display('race');renderVisualBanner();$('race-title').textContent=practice?'Guided practice':race.visualGhost?'Visual ghost practice':fogRace?'Fog Atlas':'Race in progress';$('race-corpus').textContent=entry.title+(practice?' · fictional':' · '+hintLabel(race.targetHint)+' · '+MODIFIERS[modifier].label);
  $('destination-details').open=false;
  $('mobile-target').textContent=model.papers.get(selected.target).title;
  $('race-target').textContent=model.papers.get(selected.target).title;$('race-target-meta').textContent=metadata(model.papers.get(selected.target));$('race-min').textContent=modifier==='blind'?'Hidden':selected.minHops;
  $('race-rule').hidden=modifier==='standard';$('race-rule').textContent=MODIFIERS[modifier].label+' · '+MODIFIERS[modifier].description;
  renderRace();lockSetup();
  if(practice)raceTour(true,'Each linked paper is one hop.');else if(touch()){
    if(document.documentElement.dataset.layout==='mobile')$('race').scrollIntoView({block:'start',behavior:'instant'});
    $('race-title').focus({preventScroll:true});
  }else focusChoices();
}
function renderClock(){
  if(!race||view!=='race')return;
  const left=Math.max(0,race.deadline-performance.now()),text=formatTime(Math.ceil(left/1000)*1000);
  if($('clock').textContent!==text)$('clock').textContent=text;
  $('clock').classList.toggle('urgent',left<30000);renderGhostLive();
}
function renderRace(){
  const p=model.papers.get(race.current);
  $('current-title').textContent=p.title;$('current-meta').textContent=metadata(p);
  $('current-excerpt').textContent=p.excerpt?p.excerpt+' — '+p.excerptSource:'';
  $('hop-count').textContent=race.hopBudget===null?race.moves.length:race.moves.length+' / '+race.hopBudget;
  $('race-prediction').hidden=race.predictedHops===null;
  $('race-prediction').textContent=race.predictedHops===null?'':'Hop prediction: '+guessText(race.predictedHops)+(race.moves.length>race.predictedHops?' · Prediction exceeded':'');
  const route=$('route-list');route.replaceChildren();
  const first=Math.max(0,race.moves.length+1-30);
  route.start=first;$('route-omitted').hidden=first===0;
  for(let i=first;i<=race.moves.length;i++){
    const m=i>0?race.moves[i-1]:null;
    route.append(node('li',model.papers.get(m?.to??selected.start).title+(m?.backtrack?' · Backtrack':'')));
  }
  const deadEnd=race.status==='running'&&!raceCanReach(model,race);
  $('jump-choices').hidden=practice||race.visualGhost||deadEnd;
  $('unreachable-warning').hidden=!deadEnd;
  const previous=practice?null:backtrackTarget(model,race);
  $('backtrack-button').hidden=previous===null;
  $('backtrack-help').hidden=previous===null;
  $('backtrack-help').textContent=previous===null?'':'Return to '+model.papers.get(previous).title+'. The return counts as a hop; your timer and route history continue.';
  renderClock();renderLinks();
}
const graphViewports=Object.fromEntries(['race','results'].map(name=>[name,createGraphViewport($(name+'-graph'),{
  toolbar:$(name+'-graph-zoom'),zoomIn:$(name+'-zoom-in'),zoomOut:$(name+'-zoom-out'),fitButton:$(name+'-zoom-fit'),readout:$(name+'-zoom-level')
})]));
function refreshRouteGraph(){
  for(const name of ['race','results']){
    const toggle=$(name+'-graph-toggle'),panel=$(name+'-graph-panel');
    toggle.textContent=graphOpen?'Hide route graph':'Show route graph';
    toggle.setAttribute('aria-expanded',String(graphOpen&&view===name));
    panel.hidden=!(graphOpen&&view===name&&race);
  }
  if(!graphOpen||!race||!['race','results'].includes(view))return;
  const live=view==='race';
  const all=live?legalRaceLinks(model,race):[];
  const displayed=live?(alternateChoices??raceLinks(all,$('filter').value,race.challenge.target,race.targetHint).slice(0,visibleLimit)):[];
  // The graph receives only the current displayed frontier; previous unvisited neighbors disappear.
  const choices=displayed;
  const choiceKey=choices.map(x=>x.paper.id).join('|');
  if(lastGraphRender?.race===race&&lastGraphRender?.view===view&&lastGraphRender?.key===choiceKey)return;
  lastGraphRender={race,view,key:choiceKey};
  const graph=routeGraph(model,race,choices);
  graphText={view,graph};graphTextPage=0;renderGraphText();
  const directions=graph.edges.filter(e=>e.count).length;
  $(view+'-graph-summary').textContent=graph.visitedCount+' visited '+(graph.visitedCount===1?'paper':'papers')+' · '+race.moves.length+' hops across '+directions+' travelled '+(directions===1?'direction':'directions')+(live?(fogRace?' · '+graph.choiceCount+' local citation tiles shown; other neighborhoods hidden':' · '+graph.choiceCount+' of '+all.length+' adjacent choices shown'):'');
  if(graph.nodes.length>250||graph.edges.length>1000){
    $(view+'-graph').replaceChildren(node('p','This route is too large to draw readably. The full route is preserved in the results timeline.','muted'));
  }else renderRouteGraph($(view+'-graph'),graph,view+'-network');
  graphViewports[view].refresh();
}
// Describe the legal move even when the underlying citation is reciprocal.
function renderGraphText(){
  if(!graphText||graphText.view!==view||!$(view+'-graph-text').open)return;
  const {graph}=graphText,page=pageSlice(graph.edges,graphTextPage,40);
  graphTextPage=page.index;
  const list=$(view+'-graph-text-list');list.replaceChildren();
  $(view+'-graph-text-context').textContent='Start: '+model.papers.get(race.challenge.start).title+' · Current / last: '+model.papers.get(race.current).title+' · '+graph.visitedCount+' distinct visited papers.';
  for(const e of page.items){
    const from=model.papers.get(e.from).title,to=model.papers.get(e.to).title;
    const steps=e.steps.slice(0,20).map(n=>'#'+n).join(', ');
    const detail=e.count?e.count+' travelled '+(e.count===1?'hop':'hops')+' · '+steps+(e.steps.length>20?' and '+(e.steps.length-20)+' more':'')+(e.backtrackSteps.length?' · '+e.backtrackSteps.length+' dead-end return(s)':''):'Available next hop, not travelled';
    list.append(node('li',from+' → '+to+' · '+detail+(e.available&&e.count?' · Currently available':'')));
  }
  if(!page.total)list.append(node('li','No transitions yet.'));
  $(view+'-graph-text-status').textContent=page.total?(page.start+1)+'–'+page.end+' of '+page.total+' directions':'No directions';
  $(view+'-graph-text-previous').disabled=page.index===0;$(view+'-graph-text-next').disabled=page.index===page.pages-1;
  $(view+'-graph-text-pages').hidden=page.pages===1;
}
for(const name of ['race','results']){
  $(name+'-graph-text').addEventListener('toggle',()=>{if(view===name)renderGraphText();});
  for(const [suffix,delta] of [['previous',-1],['next',1]])$(name+'-graph-text-'+suffix).addEventListener('click',()=>{graphTextPage+=delta;renderGraphText();});
}
function toggleRouteGraph(){
  if(!race||!['race','results'].includes(view))return;
  graphOpen=!graphOpen;lastGraphRender=null;refreshRouteGraph();
  if(graphOpen){graphViewports[view].reset();$(view+'-graph-panel').scrollIntoView({block:'start',behavior:'instant'});if(interaction==='keyboard')$(view+'-graph-text').querySelector('summary').focus({preventScroll:true});}
}
$('jump-choices').addEventListener('click',()=>{
  if(view!=='race'||practice||!race||race.status!=='running')return;
  if($('links').getAttribute('aria-busy')==='true')renderLinks();
  const choice=$('links').querySelector('button[data-paper-id]:not(:disabled),button[data-inspect-id]:not(:disabled)')||$('filter');
  const destination=$('mobile-target').closest('details');
  if(destination)destination.open=false;
  choice.focus({preventScroll:true});
  const offset=choice.getBoundingClientRect().top-$('race-sticky').getBoundingClientRect().height-8;
  window.scrollBy({top:offset,behavior:'instant'});
});
$('race-graph-toggle').addEventListener('click',toggleRouteGraph);
$('results-graph-toggle').addEventListener('click',toggleRouteGraph);
$('graph-back').addEventListener('click',()=>{const el=choiceControl();el.scrollIntoView({block:'center',behavior:'instant'});if(!touch())el.focus({preventScroll:true});});
function renderLinkAssist(available){
  const panel=$('link-assistance'),button=$('link-hint-button'),status=$('link-hint-status');
  panel.hidden=!race.linkHints;
  if(panel.hidden)return;
  const rescue=rescueActive(race),removed=race.hiddenLinks.length,n=manualHintRemovalCount(model,race);
  const filtering=Boolean($('filter').value.trim());
  // Avoid charging for a hint against a different set of links than the player sees.
  panel.hidden=!rescue&&!removed&&(filtering||!n)&&!assistancePenalty(race);
  button.hidden=rescue||filtering||!n;
  button.disabled=!n;
  button.textContent=n?'Hint: hide '+n+' choice'+(n===1?'':'s')+' (−'+MANUAL_HINT_COST+' points)':'Link hint (−50 points)';
  const label=rescue?'Rescue mode: '+removed+' removed, '+available+' remain. '+(race.rescueUsed?'One-time deduction of '+RESCUE_COST+' points.':'No rescue penalty unless links are removed.'):
    removed?'Link hint: '+removed+' removed, '+available+' remain.':n?'Remove 30% of choices (rounded down), once per paper visit.':'Not enough eligible links to use a hint.';
  const penalty=assistancePenalty(race);
  status.textContent=rescue||removed?label+' · Assistance: −'+penalty:
    [!filtering&&n?'Rescue at '+rescueThreshold(race)+' hops':'',penalty?'Assistance: −'+penalty:''].filter(Boolean).join(' · ');
}
function choiceControl(){
  const mode=$('links').dataset.citationView;
  if(mode==='dungeon'||mode==='fog'){
    const door=$('links').querySelector('[data-paper-id]');
    if(door)return door;
    if(!$('backtrack-button').hidden)return $('backtrack-button');
    if(!$('restart-dead-end').closest('#unreachable-warning').hidden)return $('restart-dead-end');
    $('current-title').tabIndex=-1;return $('current-title');
  }
  return $('filter').getClientRects().length?$('filter'):$('links').querySelector('button')||$('filter');
}
function focusChoices(){choiceControl().focus();}
function orientAfterHop(){
  if(!touch()){focusChoices();return;}
  const title=$('current-title');title.tabIndex=-1;title.focus({preventScroll:true});
  if($('links').dataset.citationView==='list')return;
  // A tapped tile may have been far down the page. Return to the new room
  // with the sticky destination/timer still visible, including landscape.
  const panel=title.closest('.current-panel'),sticky=$('race-sticky');
  const top=getComputedStyle(sticky).position==='sticky'?sticky.getBoundingClientRect().height:0;
  window.scrollBy({top:panel.getBoundingClientRect().top-top-8,behavior:'instant'});
}
function renderChoiceCard(item){
  const {paper:p,relation}=item;const highlighted=race.targetHint&&p.id===race.challenge.target;
  const b=citationCard(p,citationMetadata(p),citationDirection(relation),highlighted);
  if(practice)b.disabled=PRACTICE_STEPS[step]?.value!==p.id;
  return b;
}
function renderEmptyChoices(links,all,filtered){
  if(!filtered.length){
    links.append(node('p',all.length?'No matches among these choices.':'No legal next paper under these rules.','muted'));
    if(all.length&&!practice){
      const clear=node('button','Clear filter','secondary');
      clear.type='button';clear.id='clear-filter';
      clear.addEventListener('click',()=>{
        $('filter').value='';visibleLimit=60;renderLinks();
        if(touch()){$('current-title').tabIndex=-1;$('current-title').focus({preventScroll:true});}
        else focusChoices();
      });
      links.append(clear);
    }
  }
}
function renderLinks(){
  cancelAnimationFrame(linkFrame);linkFrame=0;
  const links=$('links');
  if(view!=='race'||!race){links.setAttribute('aria-busy','false');return;}
  links.setAttribute('aria-busy','true');
  const all=legalRaceLinks(model,race),mode=fogRace?'fog':activeCitationView(citationPreference,{practice,visual:!!(race.visualGhost||visualRecorder)});
  const fog=mode==='fog';
  $('filter').hidden=fog;$('filter').disabled=fog;$('filter-label').hidden=fog;
  if(fog)$('filter').value='';
  // A filtered list of one still needs its search field for recovery.
  const only=!practice&&!race.visualGhost&&all.length===1&&!$('filter').value;
  $('next-move').textContent=fog?'Explore the frontier':only?'Follow the only link':race.challenge.direction==='references'?'Choose a reference':
    race.challenge.direction==='citing'?'Choose a citing paper':'Choose your next paper';
  $('filter').closest('article').classList.toggle('only-link',only);
  renderLinkAssist(all.length);
  $('resolve').hidden=!canResolve(race);
  if(canResolve(race))$('resolve').textContent='Auto-resolve ('+resolvePoints(race)+' points)';
  const filtered=fog?all:raceLinks(all,$('filter').value,race.challenge.target,race.targetHint);
  $('link-count').textContent=fog?all.length+' reachable '+(all.length===1?'tile':'tiles'):filtered.length+' of '+all.length+' links';
  const query=$('filter').value;
  $('citation-view-control').hidden=practice||!!(race.visualGhost||visualRecorder);
  $('citation-view-select').value=mode;
  $('citation-view-select').disabled=fog;
  $('citation-view-select').querySelector('option[value="fog"]').disabled=!fog;
  $('race-fog-note').hidden=!fog;
  links.dataset.citationView=mode;
  alternateChoices=null;
  if(mode!=='list'){
    if(citationState?.race!==race||citationState.query!==query||citationState.mode!==mode)citationState={race,query,mode,page:0,inspect:null};
    const ctx=citationContext(model,race,filtered,mode,citationState.page,viewSettings);
    citationState.page=ctx.page.index;
    const rerender=(changes,focus)=>{Object.assign(citationState,changes);renderLinks();if(focus)(links.querySelector(focus)||links.querySelector('[data-paper-id], [data-inspect-id]'))?.focus();};
    if(mode!=='metro')links.replaceChildren();
    CITATION_VIEWS[mode].render(links,ctx,{card:renderChoiceCard,inspect:citationState.inspect,returnDirection:fogReturnDirection,
      changeLayout:(settings,focus)=>{Object.assign(viewSettings,settings);rerender({page:0},focus);},
      page:(index,side)=>rerender({page:index,inspect:null},side==='dungeon'?'[data-dungeon-pages]':'[data-citation-page="'+side+'"]:not(:disabled)' ),
      select:id=>rerender({inspect:id},'[data-preview-commit]'),
      clear:()=>rerender({inspect:null},'[data-inspect-id]')});
    renderEmptyChoices(links,all,filtered);
    alternateChoices=ctx.page.visible;
    lastLinkRender=null;
    $('more-links').hidden=true;
    refreshRouteGraph();renderVisualCursor();
    links.dataset.renderRevision=String(++linkRenderRevision);
    links.setAttribute('aria-busy','false');
    return;
  }
  const append=lastLinkRender?.race===race&&lastLinkRender.query===query&&lastLinkRender.limit<visibleLimit;
  const offset=append?lastLinkRender.limit:0;
  if(!append)$('links').replaceChildren();
  lastLinkRender={race,query,limit:visibleLimit};
  for(const item of filtered.slice(offset,visibleLimit))links.append(renderChoiceCard(item));
  if(!append)renderEmptyChoices(links,all,filtered);
  $('more-links').hidden=filtered.length<=visibleLimit||practice;
  refreshRouteGraph();renderVisualCursor();
  // Publish completion only after cards, count, pagination and graph are current.
  // A monotonic DOM revision is observable even if a listener arrives late.
  links.dataset.renderRevision=String(++linkRenderRevision);
  links.setAttribute('aria-busy','false');
}
function follow(id,atlasDirection=null){
  if(view!=='race'||!race||race.status!=='running')return;
  if(practice&&PRACTICE_STEPS[step]?.value!==id)return;
  try{
    const before=race;race=move(model,race,id,performance.now());
    if(fogRace&&race.moves.length>before.moves.length)fogReturnDirection=fogOppositeDirection(atlasDirection);
    $('filter').value='';visibleLimit=60;
    if(race.status==='timeout'){finish();return;}
    if(practice){
      step++;
      if(race.status==='complete'){finish(true);return;}
      renderRace();raceTour(true,'Hop '+step+' complete. You followed a citation.');
    }else{
      renderRace();
      if(race.status!=='running')finish();else orientAfterHop();
    }
  }catch(error){notice(error.message,true);}
}
function resultText(){
  const r=report(model,race);
  const cost=completedRaceCost(race);
  const costText=race.guided?'Guided practice complete. No score saved.\n':race.status==='resolved'?'Auto-resolved: '+resolvePoints(race)+' points (unranked).\n':cost?'Score v'+cost.version+': '+costLabel(cost)+' (extra hop deduction '+EXTRA_HOP_COST*(r.hops-race.challenge.minHops)+', path '+cost.pathCost+'/600, time reward '+cost.timeReward+'/400, time penalty '+cost.timeCost+'/400, unassisted credit +'+cost.hintCredit+', assistance −'+cost.assistCost+', prediction penalty −'+cost.predictionPenalty+', prediction credit +'+cost.predictionCredit+'; shortest '+race.challenge.minHops+' hops)\n':race.visualGhost?'Race cost: not scored (visual ghost assisted practice).\n':'Race cost: not scored (target not reached within the race rules).\n';
  const prediction=describePrediction(race,cost);
  const predicted=prediction?'Hop prediction: '+prediction.label+' — '+prediction.detail+'\n':'';
  const returns=r.moves.filter(m=>m.backtrack).length;
  const returned=returns?'Backtracks: '+returns+' (included in hops and time)\n':'';
  return 'Research Race Lite — '+entry.title+'\n'+model.papers.get(selected.start).title+' → '+model.papers.get(selected.target).title+'\n'+(race.status==='complete'?'Finished':race.status==='resolved'?'Auto-resolved':race.status==='failed'?'Hop budget exhausted':'Time expired')+': '+formatTime(r.elapsedMs,true)+' · '+r.hops+' hops · limit '+race.duration/60+' min\n'+'Modifier: '+MODIFIERS[race.modifier].label+'\n'+'Final-paper hint: '+hintLabel(race.targetHint)+'\nLink assistance: '+helpLabel(race)+'\n'+costText+predicted+returned+(entry.corpus==='demo'?'Fictional practice; unranked.\n':'')+(entry.corpus==='local'?'Browser-measured, unverified personal collection; no shareable challenge link.':'Browser-measured, unverified. Compare identical pinned challenges, modifiers and time limits.\n'+urlFor());
}
function renderReportPage(kind){
  if(!reportSnapshot||view!=='results')return;
  const r=reportSnapshot,isAcademic=['arxiv','computer','local'].includes(model.data.corpus);
  const page=pageSlice(kind==='timeline'?r.moves:r.papers,reportPages[kind],kind==='timeline'?40:12);
  reportPages[kind]=page.index;
  $(kind+'-pagination').hidden=page.pages===1;
  $(kind+'-page-status').textContent=page.total?(page.start+1)+'–'+page.end+' of '+page.total:'No items';
  $(kind+'-previous').disabled=page.index===0;$(kind+'-next').disabled=page.index===page.pages-1;
  if(kind==='timeline'){
  const tbody=$('timeline');tbody.replaceChildren();
  for(const [offset,m] of page.items.entries()){const tr=node('tr');tr.append(node('td','#'+(page.start+offset+1)+' · '+model.papers.get(m.from).title+' → '+model.papers.get(m.to).title+(m.backtrack?' (Backtrack)':'')),node('td',formatTime(m.ms,true)),node('td',formatTime(m.totalMs,true)));tbody.append(tr);}
  if(!r.moves.length){const tr=node('tr'),td=node('td','No hops before time expired.');td.colSpan=3;tr.append(td);tbody.append(tr);}
  }else{
  $('reading-list').replaceChildren();
  for(const p of page.items){
    const card=node('div',undefined,'reading-paper');card.dataset.readingPaper=p.id;
    card.append(node('h3',p.title),node('p',metadata(p),'muted'));
    if(isAcademic){
      const counts=paperCitationCounts(model,p.id),dl=node('dl',undefined,'paper-citation-counts');
      for(const [label,value,cls] of [['References in dataset',counts?.references,'paper-references'],['Citing papers in dataset',counts?.citedBy,'paper-cited-by']]){
        const item=node('div');item.append(node('dt',label),node('dd',value===undefined?'Not available':value.toLocaleString(),cls));dl.append(item);
      }
      card.append(dl);
    }
    if(p.excerpt)card.append(node('p',(p.excerptKind==='abstract'?'Abstract excerpt':p.excerptKind==='practice'?'Fictional practice description':'Curator summary (not abstract)')+': '+p.excerpt),node('p','Source: '+p.excerptSource,'muted small'));
    else card.append(node('p','No abstract excerpt included in this public snapshot.','muted'));
    const link=safeLink(p);if(link){const a=node('a','Open paper ↗');a.href=link;a.target='_blank';a.rel='noopener noreferrer';card.append(a);}
    $('reading-list').append(card);
  }
  }
}
for(const kind of ['timeline','dossier'])for(const [suffix,delta] of [['previous',-1],['next',1]])$(kind+'-'+suffix).addEventListener('click',()=>{reportPages[kind]+=delta;renderReportPage(kind);});
$('dossier-export').addEventListener('click',()=>{
  if(view!=='results'||!reportSnapshot)return;
  const r=reportSnapshot;
  const lines=[resultText(),'','Complete transition timeline',...r.moves.map((m,i)=>(i+1)+'. '+model.papers.get(m.from).title+' → '+model.papers.get(m.to).title+(m.backtrack?' (Backtrack)':'')+' | '+formatTime(m.ms,true)+' | total '+formatTime(m.totalMs,true)),'','Complete reading dossier'];
  for(const p of r.papers){
    const c=paperCitationCounts(model,p.id);lines.push('',p.title,metadata(p));
    if(entry.corpus!=='demo'&&c)lines.push('Snapshot references: '+c.references+' | Citing papers: '+c.citedBy);
    if(p.excerpt)lines.push(p.excerptKind+': '+p.excerpt,'Source: '+p.excerptSource);
    const link=safeLink(p);if(link)lines.push(link);
  }
  try{downloadText(lines.join('\n'),'research-race-dossier.txt');}catch(error){notice(error.message,true);}
});
function renderLesson(){
  const lesson=routeLesson(model,race);
  $('lesson-title').textContent=race.status==='complete'&&race.moves.length===race.challenge.minHops
    ?'How these papers connect':'A shorter route to try';
  $('lesson-text').textContent=lesson;
  const next=$('next-starter');
  next.hidden=true;
  if(race.status==='complete'&&baseEntry){
    const [first,second]=entry===baseEntry?starterPlan(model):[];
    const advance=race.modifier==='standard'&&first?.id===race.challenge.id&&second;
    if(race.guided||advance){
      next.dataset.stage=advance?'1':'0';
      next.textContent=advance?'Try a new two-hop challenge':'Try a two-hop race with real papers';
      next.hidden=false;
    }
  }
  $('route-lesson').hidden=!lesson&&next.hidden;
}
function renderReport(){
  renderLesson();
  for(const id of ['score-details','hop-times','papers-read'])$(id).open=false;
  const r=report(model,race);
  $('result-mode').textContent=MODIFIERS[race.modifier].label+' · '+directionLabel(race.challenge.direction)+(race.visualGhost?' · Visual ghost practice (unscored)':'');
  $('result-time').textContent=formatTime(r.elapsedMs,true);$('result-hops').textContent=r.hops;$('result-average').textContent=formatTime(r.average,true);
  const cost=race.guided?null:completedRaceCost(race);
  renderPredictionReport(cost);renderGhostResult();
  const resolved=race.status==='resolved';
  $('solution-panel').hidden=!resolved;
  $('solution').replaceChildren(...(race.solution??[]).map(id=>node('li',model.papers.get(id).title)));
  $('cost-heading').nextElementSibling.hidden=!cost;
  $('result-cost').textContent=resolved?resolvePoints(race)+' points':cost?costLabel(cost):'Not scored';
  $('cost-breakdown').hidden=!cost;
  $('score-details').hidden=!cost;
  $('cost-path').textContent=cost?cost.pathCost+' / 600':'—';
  $('cost-time').textContent=cost?cost.timeReward+' / 400':'—';
  $('cost-hint-component').hidden=!cost||race.targetHint;
  $('cost-hint').textContent=cost?'+'+cost.hintCredit+' points':'—';
  $('cost-assist-component').hidden=!cost||!cost.assistCost;
  $('cost-assist').textContent=cost?'−'+cost.assistCost+' points':'—';
  $('cost-prediction-component').hidden=!cost||race.predictedHops===null;
  $('cost-prediction').textContent=cost?(cost.predictionPenalty?'−'+cost.predictionPenalty:'+'+cost.predictionCredit)+' points':'—';
  $('cost-prediction-detail').textContent=race.predictedHops===null?'':'Predicted '+guessText(race.predictedHops)+' · actual '+guessText(r.hops);
  $('cost-assist-detail').textContent=helpLabel(race)+' · '+race.manualHints+' × '+MANUAL_HINT_COST+(race.rescueUsed?' + '+RESCUE_COST:'');
  $('result-hint-mode').textContent='Final-paper hint: '+hintLabel(race.targetHint)+' · '+helpLabel(race);
  $('cost-route-detail').textContent=r.hops+' hops taken · '+race.challenge.minHops+' shortest · '+(r.hops-race.challenge.minHops)+' extra × '+EXTRA_HOP_COST+' points';
  $('cost-time-detail').textContent=formatTime(r.elapsedMs,true)+' elapsed · '+race.duration/60+' min limit'+(cost?' · Time penalty '+cost.timeCost:'');
  $('cost-note').textContent=race.guided?'Guided practice is unranked. Nothing was saved.':resolved?'Auto-resolve costs 150 points plus 50 per extra hop. No win, XP or record saved.':cost?(entry.corpus==='demo'?'Practice score — unranked and not saved.':entry.corpus==='local'?'Score v'+cost.version+' · personal collection; compare the same local version, challenge and time limit. Browser-measured, unverified.':'Score v'+cost.version+' · compare the same pinned challenge, modifier and time limit. Browser-measured, unverified.'):race.visualGhost?'Visual ghost assisted practice: no score, XP, badges or ghost recordings are saved.':'No cost is awarded: the target must be reached within the race rules.';
  $('timing-details').textContent=r.hops?'Fastest: '+formatTime(r.fastest,true)+' · Slowest: '+formatTime(r.slowest,true):'No citation transitions were recorded.';
  reportSnapshot=r;reportPages={timeline:0,dossier:0};
  const isAcademic=['arxiv','computer','local'].includes(model.data.corpus);
  $('dossier-source').textContent=entry.title+' · '+entry.id;
  $('dossier-scope').textContent=isAcademic?(entry.corpus==='local'?'Counts reflect the public base and your user-entered citations, not worldwide counts.':'Counts reflect links captured in this dataset version, not total worldwide references or citations.'):'Fictional practice: these papers and links are synthetic, not academic citation statistics.';
  $('dossier-last').textContent=model.papers.get(race.current).title;
  $('dossier-target').textContent=model.papers.get(race.challenge.target).title;
  $('dossier-unreached').hidden=race.status==='complete';
  renderReportPage('timeline');renderReportPage('dossier');
  if(!savedResult){
    savedResult=true;
    $('result-career').hidden=true;$('new-achievements').hidden=true;
    if(race.status==='complete'&&entry.corpus!=='demo'&&!race.visualGhost)saveCompletedEvidence(entry,model,race,raceStartDate,raceSaveEpoch,bibLoadedRaw,visualRecorder?.finish(entry.id,race)??null);
    visualRecorder=null;
  }
  $('result-copy').textContent=entry.corpus==='local'?'Copy local result':'Copy result and challenge link';
  refreshScores();updateBest();$('report-content').hidden=false;$('review-button').hidden=true;refreshRouteGraph();
}
async function saveCompletedEvidence(finishedEntry,finishedModel,finishedRace,startDate,epoch,localRaw,cursorRecord=null){
  const proof=makeRaceEvidence(finishedEntry.id,finishedRace,finishedModel,startDate);
  if(!proof){notice('Race complete. This route could not be locally validated for records; copy your result if desired.');return;}
  try{
    const outcome=await withLocalWrite(locks,async()=>{
      if(!maySave(storage,epoch))return {skipped:true};
      if(finishedEntry.corpus==='local'&&storage.getItem(BIB_KEY)!==localRaw)return {skipped:true};
      await refreshProofs();
      const before=careerProgress(readProgression(proofStorage));
      const beforeBadges=new Set(achievementProgress(readAchievements(proofStorage)).filter(x=>x.unlocked).map(x=>x.id));
      const result=await saveEvidence(storage,proof,finishedModel);
      const cursorSaved=cursorRecord&&result.ok?saveVisualGhost(storage,cursorRecord):null;
      if(cursorRecord)visualCache=null;
      await refreshProofs();
      const after=careerProgress(readProgression(proofStorage)),unlocked=achievementProgress(readAchievements(proofStorage)).filter(x=>x.unlocked&&!beforeBadges.has(x.id));
      return {result,before,after,unlocked,cursorSaved};
    });
    renderPrivacy();
    if(view!=='results'||race!==finishedRace)return;
    if(outcome.skipped){notice('Race complete. Automatic saving is off or saved data was reset.');return;}
    const {result,before,after,unlocked,cursorSaved}=outcome;
    if(!result.ok){notice(result.reason==='duplicate'?'This exact race evidence is already recorded.':'Race complete. Local evidence was not saved ('+result.reason+'); copy your result if desired.');return;}
    if(cursorSaved===false)notice('Race saved, but the optional cursor recording could not be stored.');
    else if(cursorSaved===true)notice('Visual ghost cursor recording saved locally (fastest recording retained).');
    if(finishedEntry.corpus==='local'||finishedRace.modifier!=='standard')return;
    const earned=Math.max(0,after.xp-before.xp);
    $('new-achievements').hidden=!unlocked.length;
    $('new-achievement-list').replaceChildren(...unlocked.map(a=>node('li',a.title)));
    $('result-career').hidden=false;
    $('result-career-xp').textContent=earned?'+'+earned+' XP':'0 new XP';
    $('result-career-detail').textContent=(before.rank!==after.rank?'Promoted to ':'Career rank: ')+after.rank+' · '+after.xp+' total XP';
  }catch(error){if(view==='results'&&race===finishedRace)notice(error.message,true);}
}
function finish(guided=false){
  if(view!=='race')return;activeVisual=null;removeVisualMarker();clearTour();display('results');
  $('results-title').textContent=guided?'Practice complete':race.status==='complete'?'Destination reached':race.status==='resolved'?'Auto-resolved':race.status==='failed'?'Hop budget exhausted':'Time expired';
  $('results').dataset.outcome=race.status==='complete'?'win':'timeout';
  const hops=race.moves.length,minimum=race.challenge.minHops,extra=hops-minimum;
  const count=n=>n+(n===1?' hop':' hops');
  $('result-caption').textContent=race.status==='complete'?
    (extra===0?'Shortest route matched in '+count(hops)+'.':
      count(hops)+' taken · '+count(extra)+' beyond the shortest route ('+minimum+').'):
    race.status==='resolved'?'Solution revealed after '+count(hops)+'. Your own route is shown separately.':
    'No score this time. Review your route or try the same challenge again.';
  $('review-button').disabled=false;
  if(practice&&guided&&race.status==='complete'){
    $('report-content').hidden=true;$('review-button').hidden=false;
    showTour({progress:'Step 6 of 6',title:'Review your route',message:'Select Review my route to see your hop-by-hop timing and reading list.',primary:$('review-button'),focus:$('review-button'),feedback:'Four hops complete. You reached the destination.'});
  }else{practice=false;step=-1;renderReport();$('results-title').focus({preventScroll:true});}
  lockSetup();
}
async function returnHome(restore=true,updateHash=true){
  guardUrl=null;visualRecorder=null;activeVisual=null;removeVisualMarker();
  cancelAnimationFrame(linkFrame);linkFrame=0;lastLinkRender=null;lastGraphRender=null;citationState=null;alternateChoices=null;
  $('review-button').disabled=false;clearTour();practice=false;step=-1;race=null;fogRace=false;fogReturnDirection=null;reportSnapshot=null;graphOpen=false;graphText=null;for(const name of ['race','results']){$(name+'-graph-text').open=false;$(name+'-graph-text-list').replaceChildren();}display('setup');setSetupStep('challenge',{focus:false,updateHash});for(const viewport of Object.values(graphViewports))viewport.reset();refreshRouteGraph();refreshScores();lockSetup();
  if(restore!==false&&prePractice){
    const saved=prePractice;prePractice=null;$('modifier-select').value=saved.modifier||'standard';$('duration-select').value=String(saved.duration);$('hint-select').value=saved.targetHint?'on':'off';await loadVersion(saved.version,saved.challenge,saved.shuffleCap);updateBest();
    if(selected&&saved.predictionDraft!==''&&validHopPrediction(Number(saved.predictionDraft),selected.minHops))$('prediction-guess').value=saved.predictionDraft;
    renderPredictionState();
    if(saved.returnView==='menu'){
      if(updateHash){navigateIdle('menu');$('menu-help').focus();}
      return;
    }
    if(saved.returnView==='help'){if(updateHash)navigateIdle('help');return;}
    setSetupStep(saved.returnStep||'catalogue',{focus:false,updateHash});
  }
  if(bibDirty&&!practice)await prepareBibliography();
  if(restore!==false&&view==='setup')$(setupStep==='catalogue'?'setup-title':'challenge-title').focus({preventScroll:true});
}
$('tour-exit').addEventListener('click',returnHome);
$('dataset-select').addEventListener('change',()=>loadVersion($('dataset-select').value));
$('daily-button').addEventListener('click',()=>{pick(dailyChallenge(entry.id,challengePool));notice('Today’s UTC challenge for this collection and modifier is selected.');});
$('shuffle-max').addEventListener('change',updateShuffleSummary);
$('random-button').addEventListener('click',()=>{if(model&&selected)pick(randomChallenge(challengePool,selected.id,shuffleMax()));});
$('challenge-select').addEventListener('change',()=>pick(model.challenges.get($('challenge-select').value)));
$('modifier-select').addEventListener('change',()=>{if(model&&!loading&&!practice){populateChallenges(selected?.id,$('shuffle-max').value,false);if(view==='setup'&&setupStep==='challenge')setSetupStep('challenge',{focus:false});}});
$('leader-modifier').addEventListener('change',()=>{if(model&&!loading&&!practice){$('modifier-select').value=$('leader-modifier').value;populateChallenges(selected?.id,$('shuffle-max').value,false);}});
$('duration-select').addEventListener('change',()=>{updateBest();renderGhostSetup();renderPredictionSetup();});
$('hint-select').addEventListener('change',()=>{closeCopy(false);renderGhostSetup();renderPredictionSetup();if(view==='setup'&&setupStep==='challenge')setSetupStep('challenge',{focus:false});});
$('start-button').addEventListener('click',startRace);
$('share-button').addEventListener('click',()=>copyText(urlFor(),'Challenge link copied. Friends will open the same dataset version, path, time limit, modifier and final-paper hint setting.'));
$('practice-button').addEventListener('click',()=>practiceStart());$('guided-start').addEventListener('click',()=>practiceStart());
$('tutorial-button').addEventListener('click',async()=>{if(view==='race'||practice)return;if(view==='results')await returnHome();navigateIdle('help');});
$('filter').addEventListener('input',()=>{
  visibleLimit=60;
  if(practice){renderLinks();raceTour(false);}
  else{
    // Mark pending synchronously, before the next animation frame replaces cards.
    $('links').setAttribute('aria-busy','true');
    cancelAnimationFrame(linkFrame);linkFrame=requestAnimationFrame(renderLinks);
  }
});
$('links').addEventListener('click',event=>{const b=event.target.closest('button[data-paper-id]');if(b&&!b.disabled&&$('links').contains(b)){if(event.isTrusted&&event.detail>0)captureVisual(event,touch()?'tap':'click');follow(b.dataset.paperId,b.dataset.atlasDirection);}});
$('backtrack-button').addEventListener('click',()=>{
  if(view!=='race'||!race||practice)return;
  try{
    const before=race;race=backtrack(model,race,performance.now());
    if(race.status!=='running'){finish();return;}
    if(race===before)return;
    if(fogRace)fogReturnDirection=null;
    $('filter').value='';visibleLimit=60;renderRace();
    // Keep focus on the next return action if the player is still in a dead end.
    if(!$('backtrack-button').hidden)$('backtrack-button').focus({preventScroll:true});
    else orientAfterHop();
  }catch(error){notice(error.message,true);}
});
async function restartSameRace(){
  const version=entry?.id,id=selected?.id,modifier=currentModifier(),duration=currentDuration(),hint=currentHint(),wasVisual=race?.visualGhost===true;
  await returnHome(false);
  if(wasVisual){if(!setupVisual()){notice('Visual ghost no longer available. Review the challenge before starting another run.');return;} $('visual-enabled').checked=true;renderVisualSetup();}
  if(entry?.id===version&&selected?.id===id&&currentModifier()===modifier&&currentDuration()===duration&&currentHint()===hint)startRace();
  else notice('Your collection changed. Review the updated challenge before starting.');
}
$('restart-dead-end').addEventListener('click',()=>{if(confirm('Restart this challenge with a fresh timer?'))restartSameRace();});
$('more-links').addEventListener('click',()=>{visibleLimit+=60;renderLinks();});
$('resolve').addEventListener('click',()=>{
  if(view!=='race'||!race||!canResolve(race))return;
  if(!confirm('End this race for '+resolvePoints(race)+' points and see a shortest route? This will not count as a win.'))return;
  race=resolveRace(model,race,performance.now());
  if(race.status!=='running')finish();
});
$('link-hint-button').addEventListener('click',()=>{
  if($('filter').value.trim())return;
  if(view!=='race'||!race)return;
  const previous=race;race=useLinkHint(model,race,performance.now());
  if(race.status==='timeout'){finish();return;}
  if(race!==previous){visibleLimit=60;$('filter').value='';renderLinks();if(!touch())focusChoices();}
});
$('leave-button').addEventListener('click',()=>{if(confirm('Quit this race? It will not be added to your scores.'))returnHome();});
$('home-button').addEventListener('click',returnHome);
$('review-button').addEventListener('click',()=>{if(!practice||view!=='results')return;clearTour();practice=false;step=-1;renderReport();lockSetup();notice('Practice complete. Try choosing the next paper on your own.');($('next-starter').hidden?$('home-button'):$('next-starter')).focus();});
$('result-copy').addEventListener('click',()=>copyText(resultText(),entry.corpus==='local'?'Local result copied.':'Result and pinned challenge link copied.'));
$('replay-button').addEventListener('click',restartSameRace);

$('clear-scores').addEventListener('click',()=>{if(confirm('Clear all local Research Race Lite records, recent finishes and favorite-paper statistics across every modifier on this browser? Ghosts and career progress are separate.')){resetCategory('scores',clearLeaderboard);}});
$('clear-evidence').addEventListener('click',async()=>{
  if(confirm('Clear ALL verified races, scores, career XP, achievements and ghosts? This cannot be undone. Bibliography and theme remain.')){
    await resetLocal(async()=>{if(!await clearAllEvidence(storage))return false;const scores=clearLeaderboard(storage),career=clearProgression(storage),badges=clearAchievements(storage),ghosts=clearAllGhosts(storage);return scores&&career&&badges&&ghosts;},refreshProofs);
  }
});
$('close-copy').addEventListener('click',()=>closeCopy());
setInterval(()=>{
  if(view!=='race'||!race)return;
  race=expire(race,performance.now());
  if(race.status==='timeout'){finish();return;}
  renderClock();
},200);

async function restoreHistory(target,state){
  const hash=new URL(target).hash,screen=Object.keys(idleHashes).find(name=>idleHashes[name]===hash);
  if(screen){
    // Private review history holds no paper ID or metadata; only an in-memory selection can restore it.
    if(screen==='setup'&&state?.rr===1&&state.step==='challenge'&&model&&selected){
      display('setup');setSetupStep('challenge',{updateHash:false});writeIdleHistory(target,'setup','challenge');lockSetup();
    }else{
      navigateIdle(screen,{historyMode:'replace'});
      if(screen==='leaderboard'){logReturn='menu';$('leaderboard-back').textContent='← Main menu';refreshScores();updateBest();}
    }
    return;
  }
  let pinned;
  try{pinned=parseFragment(hash);}catch(error){navigateIdle('setup',{historyMode:'replace'});notice(error.message+' — choose a fresh challenge.',true);return;}
  const record=entries.find(e=>e.id===pinned.version);
  if(!record){navigateIdle('setup',{historyMode:'replace'});notice('Shared snapshot no longer available. Choose a fresh challenge.',true);return;}
  $('modifier-select').value=pinned.modifier||'standard';$('duration-select').value=String(pinned.duration);$('hint-select').value=pinned.targetHint?'on':'off';
  $('prediction-guess').value='';
  const snapshotLoad=loadVersion(record.id,pinned.challenge);
  display('setup',{snapshotLoad});setSetupStep('catalogue',{focus:false,updateHash:false});
  const loaded=await snapshotLoad;
  if(loaded&&selected?.id===pinned.challenge){setSetupStep('challenge',{updateHash:false});writeIdleHistory(target,'setup','challenge');}
  else {setSetupStep('catalogue');notice('The selected challenge is unavailable. Choose a fresh challenge.',true);}
  lockSetup();
}
window.addEventListener('popstate',async event=>{
  const target=location.href,state=event.state;
  if(restoringHistory||loading||view==='settings'&&bibBusy){
    history.pushState(view==='race'||practice?{rr:1,guard:true}:idleState,'',guardUrl||idleUrl);
    notice('Please wait for the collection or settings update to finish.');return;
  }
  restoringHistory=true;
  try{
    if(view==='race'||practice){
      // Restore the same-document guard before asking; cancellation preserves
      // the live route, deadline, filter and prediction without starting a new race.
      history.pushState({rr:1,guard:true},'',guardUrl||idleUrl);
      if(!confirm(practice?'Leave guided practice?':'Quit this race? It will not be added to your scores.'))return;
      await returnHome(true,false);
    }else if(view==='results')await returnHome(true,false);
    guardUrl=null;
    await restoreHistory(target,state);
  }finally{restoringHistory=false;}
});
async function init(){
  const initialHash=location.hash,saved=readCheckpoint();
  if(!saved)clearCheckpoint();
  const initialScreen=Object.keys(idleHashes).find(name=>idleHashes[name]===initialHash);
  display(initialScreen||'setup');
  const arrival=new URL(location.href);
  if(initialScreen==='modes'&&arrival.searchParams.get('from')==='library'){
    arrival.searchParams.delete('from');
    history.replaceState(history.state,'',arrival);
    $('open-library').focus();
  }
  if(!saved)writeIdleHistory(location.href,initialScreen||'setup','catalogue');
  renderCareer();renderPrivacy();loading=true;lockSetup();refreshScores();
  try{
    const r=await fetch('./manifest.json',{cache:'no-cache'});if(!r.ok)throw Error('Could not load the public manifest');
    const onlineMenu=r.headers.get('X-Race-Menu');
    if(onlineMenu==='play'||onlineMenu==='returning'){
      import('./vps-menu-entry.mjs').then(module=>module.addOnlineEntry(onlineMenu==='returning')).catch(()=>{});
    }
    entries=validateManifest(JSON.parse(new TextDecoder().decode(await readBounded(r,65536))));
    const defaultEntry=entries.find(e=>e.active&&e.corpus==='arxiv')||entries.find(e=>e.active&&e.corpus!=='demo')||entries.find(e=>e.active);
    baseEntry=defaultEntry?.corpus!=='demo'?defaultEntry:null;
    let pinned=null;
    if(!initialScreen)try{pinned=parseFragment(initialHash);}catch(e){notice(e.message+' — choose a fresh challenge.',true);}
    const record=pinned&&entries.find(e=>e.id===pinned.version);
    if(pinned&&!record){notice('Shared snapshot no longer available. A current dataset is selected instead; choose a fresh challenge.',true);pinned=null;}
    if(pinned){$('modifier-select').value=pinned.modifier||'standard';$('duration-select').value=String(pinned.duration);$('hint-select').value=pinned.targetHint?'on':'off';}
    const guideUrl=new URL(location.href);
    if(!saved && initialScreen==='help' && view==='help' && guideUrl.searchParams.get('practice')==='guided'){
      guideUrl.searchParams.delete('practice');
      writeIdleHistory(guideUrl,'help');
      loading=false;
      await practiceStart(defaultEntry);
      return;
    }
    const loadInitial=()=>loadVersion(record?.id||defaultEntry.id,pinned?.challenge);
    let loaded;
    if((onlineMenu==='play'||onlineMenu==='returning') && view==='menu' && !saved && !pinned){
      // A pinned history entry starts its own snapshot load as the menu opens.
      loading=false;
      lockSetup();
      loaded=await new Promise(resolve=>{
        beginLocalLoad=snapshotLoad=>resolve(snapshotLoad??loadInitial());
      });
    }else loaded=await loadInitial();
    if(pinned&&loaded&&selected?.id===pinned.challenge&&view==='setup'){setSetupStep('challenge',{focus:false,updateHash:false});if(!saved)writeIdleHistory(location.href,'setup','challenge');}
    if(baseEntry)await prepareBibliography();else bibMessage('No academic base collection is available.',true);
    if(saved&&loaded){
      try{await resumeCheckpoint(saved);}catch{notice('The saved race could not be restored. Choose a challenge to play again.',true);}
      if(view!=='race'){clearCheckpoint();if(view==='setup')writeIdleHistory(location.href,'setup',setupStep);}
    }
    const entryUrl=new URL(location.href);
    if(loaded&&initialScreen==='setup'&&entryUrl.searchParams.get('open')==='ghost'&&selected){
      setSetupStep('challenge',{focus:false});
      $('ghost-setup').open=true;$('ghost-setup').querySelector('summary').focus();
    }
    const panel={bibliography:'bibliography-details',privacy:'privacy-details'}[entryUrl.searchParams.get('open')];
    if(initialScreen==='settings' && typeof panel==='string'){
      $(panel).open=true;
      $(panel).querySelector('summary').focus();
    }
  }catch(e){loading=false;lockSetup();notice(e.message+' — try reloading the page.',true);}
}
init();
