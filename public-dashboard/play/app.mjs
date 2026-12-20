import {DURATIONS,VERSION_RE,graphModel,linked,shortest,newRace,expire,move,report,formatTime,dailyChallenge,randomChallenge,shareFragment,parseFragment,readScores,recordScore,bestScore,SCORE_KEY,PRACTICE_ROUTE,PRACTICE_STEPS} from './core.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const storage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)};
let entries=[],entry=null,model=null,selected=null,race=null,view='setup',loading=false,loadGeneration=0;
let practice=false,step=-1,pending=false,feedbackTimer=null,visibleLimit=60,savedResult=false,noticeTimer=null;
const controls=['dataset-select','challenge-select','daily-button','random-button','duration-select','start-button','share-button'];
function notice(message,error=false){
  clearTimeout(noticeTimer);$('notice').hidden=!message;$('notice').textContent=message||'';$('notice').classList.toggle('error',error);
  if(message&&!error)noticeTimer=setTimeout(()=>{$('notice').hidden=true;},5000);
}
function display(next){view=next;for(const name of ['setup','race','results'])$(name).hidden=name!==next;window.scrollTo(0,0);}
function cancelFeedback(){clearTimeout(feedbackTimer);pending=false;for(const e of document.querySelectorAll('.highlight'))e.classList.remove('highlight');}
function lockSetup(){
  const blocked=loading||!model||!selected;
  for(const id of controls)$(id).disabled=blocked||(practice&&!['start-button'].includes(id));
  $('dataset-select').disabled=loading||!entries.length||practice;
  $('tutorial-button').disabled=loading||view==='race'||(practice&&view==='results');
  $('practice-button').disabled=loading||practice;
}
function currentDuration(){return Number($('duration-select').value);}
function metadata(p){return [p.authors,p.year].filter(Boolean).join(' · ')||'Metadata unavailable';}
function pick(c){
  if(!c||!model.challenges.has(c.id))return;
  selected=c;$('challenge-select').value=c.id;
  const start=model.papers.get(c.start),target=model.papers.get(c.target);
  $('start-title').textContent=start.title;$('start-meta').textContent=metadata(start);
  $('target-title').textContent=target.title;$('target-meta').textContent=metadata(target);
  $('challenge-mode').textContent=c.direction==='references'?'References only (directed)':'References and citing papers (two-way)';
  $('min-hops').textContent=c.minHops+' hops';updateBest();lockSetup();
}
function updateBest(){
  if(!selected||!entry)return;
  const b=bestScore(readScores(storage),entry.id,selected.id,currentDuration());
  $('personal-best').textContent=b?'Your local best: '+formatTime(b.elapsedMs,true)+' · '+b.hops+' hops':entry.corpus==='demo'?'Practice races are not added to local scores.':'No local finish yet for this challenge and time limit.';
}
function refreshScores(){
  const parent=$('score-list');parent.replaceChildren();
  const recent=readScores(storage).slice(0,5);
  if(!recent.length){parent.append(node('p','No completed real-paper races yet.','muted small'));return;}
  for(const r of recent){const el=node('div',undefined,'score');el.append(node('strong',r.target),node('small',formatTime(r.elapsedMs,true)+' · '+r.hops+' hops · '+r.date.slice(0,10)));parent.append(el);}
}
function renderDatasetSelect(chosen){
  const list=$('dataset-select');list.replaceChildren();
  for(const e of entries.filter(x=>x.active||x.id===chosen)){
    const opt=node('option',e.title+(e.active?'':' (archived snapshot)'));opt.value=e.id;list.append(opt);
  }
  if(chosen)list.value=chosen;
}
function validateManifest(m){
  if(m.schemaVersion!==1||!Array.isArray(m.datasets)||!m.datasets.length||m.datasets.length>60)throw Error('Manifest is unavailable or invalid');
  const ids=new Set();
  for(const e of m.datasets){
    if(!VERSION_RE.test(e.id)||ids.has(e.id)||e.file!=='datasets/'+e.id+'.json'||!e.id.startsWith(e.corpus+'-')||!/^([a-f0-9]{64})$/.test(e.sha256)||!e.id.endsWith(e.sha256.slice(0,24))||!Number.isInteger(e.bytes)||e.bytes<=0||e.bytes>10*1024*1024)throw Error('Invalid public dataset entry');
    ids.add(e.id);
  }
  return m.datasets;
}
async function loadVersion(id,pinned=null){
  const chosen=entries.find(e=>e.id===id);
  if(!chosen){notice('That dataset version is no longer published. Select an available collection to start a new challenge.',true);return false;}
  const generation=++loadGeneration; loading=true;model=null;selected=null;entry=null;lockSetup();renderDatasetSelect(id);
  $('dataset-summary').textContent='Loading and checking the snapshot…';
  try{
    const response=await fetch('./'+chosen.file,{cache:'force-cache'});
    if(!response.ok)throw Error('Dataset could not be downloaded');
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength!==chosen.bytes||bytes.byteLength>10*1024*1024)throw Error('Dataset size differs from manifest');
    if(!globalThis.crypto?.subtle)throw Error('Open the GitHub Pages HTTPS site or localhost to verify the dataset');
    const actual=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
    if(actual!==chosen.sha256)throw Error('Dataset checksum did not match; retry after publication finishes');
    const data=JSON.parse(new TextDecoder().decode(bytes));
    const g=graphModel(data);
    if(data.corpus!==chosen.corpus||g.papers.size!==chosen.paperCount||data.edges.length!==chosen.edgeCount||g.challenges.size!==chosen.challengeCount)throw Error('Dataset contents do not match manifest');
    if(generation!==loadGeneration)return false;
    entry=chosen;model=g;loading=false;
    const isDemo=entry.corpus==='demo';$('dataset-kind').textContent=isDemo?'Fictional practice':entry.corpus==='arxiv'?'arXiv papers':'Computer science';
    $('dataset-kind').classList.toggle('demo',isDemo);
    $('dataset-summary').textContent=entry.paperCount.toLocaleString()+' papers · '+entry.edgeCount.toLocaleString()+' citation links · '+entry.challengeCount.toLocaleString()+' verified solvable tasks. '+data.sourceNote;
    $('challenge-select').replaceChildren();
    for(const c of model.challenges.values()){
      const opt=node('option',model.papers.get(c.start).title+' → '+model.papers.get(c.target).title+' ('+c.minHops+' hops, '+(c.direction==='both'?'two-way':'references')+')');opt.value=c.id;$('challenge-select').append(opt);
    }
    const challenge=pinned?model.challenges.get(pinned):dailyChallenge(chosen.id,[...model.challenges.values()]);
    if(!challenge){
      pick(dailyChallenge(chosen.id,[...model.challenges.values()]));
      notice('The requested challenge is not in this version. Choose another challenge; the requested race was not started.',true);
    }else pick(challenge);
    lockSetup();
    return true;
  }catch(error){
    if(generation!==loadGeneration)return false;
    loading=false;practice=false;lockSetup();$('dataset-summary').textContent='Snapshot unavailable. Choose a collection or reload.';
    notice(error.message,true);return false;
  }
}
function urlFor(){
  const u=new URL(location.href);u.search='';u.hash=shareFragment(entry.id,selected.id,currentDuration());return u.href;
}
async function copyText(text,message){
  try{await navigator.clipboard.writeText(text);notice(message);}catch{
    $('copy-fallback').hidden=false;$('copy-text').value=text;$('copy-text').focus();$('copy-text').select();notice('Clipboard permission unavailable. Select and copy the displayed text.');
  }
}
function updateGuide(target,text,success=false){
  const e=$(target);e.hidden=!text;e.textContent=text||'';e.classList.toggle('success',success);
}
function guidePhase(){
  for(const e of document.querySelectorAll('.highlight'))e.classList.remove('highlight');
  if(!practice){updateGuide('race-guide','');return;}
  if(pending)return;
  const s=PRACTICE_STEPS[step];
  if(s){updateGuide('race-guide',s.hint);if(s.kind==='filter'){$('filter').classList.add('highlight');$('filter').focus();}}
}
function affirmative(next,actionDone,guideId='race-guide'){
  pending=true;updateGuide(guideId,'✓ NOICE! '+actionDone,true);
  renderLinks();
  feedbackTimer=setTimeout(()=>{pending=false;next();},850);
}
async function practiceStart(){
  if(view==='race'||loading)return;
  cancelFeedback();practice=true;step=-1;display('setup');const demo=entries.find(e=>e.corpus==='demo'&&e.active);
  if(!demo){practice=false;notice('No practice snapshot is published.',true);lockSetup();return;}
  if(!await loadVersion(demo.id)){practice=false;lockSetup();return;}
  const canned=[...model.challenges.values()].find(c=>c.start===PRACTICE_ROUTE[0]&&c.target===PRACTICE_ROUTE.at(-1)&&c.direction==='both');
  if(!canned){practice=false;notice('The canned practice route is missing.',true);lockSetup();return;}
  pick(canned);$('duration-select').value='900';updateBest();
  updateGuide('practice-guide','Practice race: select Start race to begin the guided 4-hop challenge.');$('start-button').classList.add('highlight');$('start-button').focus();lockSetup();
}
function startRace(){
  if(!selected||!model||loading)return;
  if(shortest(model,selected.start,selected.target,selected.direction)!==selected.minHops){notice('This challenge failed its path check. Choose a different one.',true);return;}
  race=newRace(model,selected,currentDuration(),performance.now());savedResult=false;visibleLimit=60;$('filter').value='';$('start-button').classList.remove('highlight');
  if(practice)step=0;display('race');$('race-title').textContent=practice?'Guided practice':'Race in progress';$('race-corpus').textContent=entry.title+(practice?' · fictional':'');
  $('race-target').textContent=model.papers.get(selected.target).title;$('race-target-meta').textContent=metadata(model.papers.get(selected.target));$('race-min').textContent=selected.minHops;
  renderRace();lockSetup();
  if(practice)affirmative(()=>{guidePhase();renderLinks();},'You started the race.');else $('filter').focus();
}
function renderClock(){
  if(!race||view!=='race')return;
  const left=Math.max(0,race.deadline-performance.now());$('clock').textContent=formatTime(Math.ceil(left/1000)*1000);$('clock').classList.toggle('urgent',left<30000);
}
function renderRace(){
  const p=model.papers.get(race.current);
  $('current-title').textContent=p.title;$('current-meta').textContent=metadata(p);
  $('current-excerpt').textContent=p.excerpt?p.excerpt+' — '+p.excerptSource:'';
  $('hop-count').textContent=race.moves.length;
  const route=$('route-list');route.replaceChildren();
  for(const id of [selected.start,...race.moves.map(m=>m.to)].slice(-30))route.append(node('li',model.papers.get(id).title));
  if(race.moves.length>=30)route.prepend(node('li','Earlier hops shown in results','muted'));
  renderClock();renderLinks();
}
function renderLinks(){
  if(view!=='race'||!race)return;
  const all=linked(model,race.current,selected.direction);
  const query=$('filter').value.trim().toLowerCase();
  const filtered=all.filter(x=>[x.paper.title,x.paper.authors,x.paper.year].join(' ').toLowerCase().includes(query));
  $('link-count').textContent=filtered.length+' of '+all.length+' links';$('links').replaceChildren();
  const s=practice?PRACTICE_STEPS[step]:null;
  $('filter').disabled=practice&&(pending||s?.kind!=='filter');
  for(const item of filtered.slice(0,visibleLimit)){
    const {paper:p,relation}=item;const b=node('button',undefined,'link-button'+(p.id===selected.target?' is-target':''));
    b.type='button';b.dataset.paperId=p.id;
    b.append(node('strong',p.title),node('small',metadata(p)),node('small',relation+(p.id===selected.target?' · TARGET':'') ,'relation'));
    if(practice){
      b.disabled=pending||s?.kind!=='hop'||s.value!==p.id;
      if(!b.disabled)b.classList.add('highlight');
    }
    b.addEventListener('click',()=>follow(p.id));$('links').append(b);
  }
  if(!filtered.length)$('links').append(node('p','No matching citations. '+(all.length?'Try a different filter.':'This paper is a dead end in this direction.'),'muted'));
  $('more-links').hidden=filtered.length<=visibleLimit||practice;
}
function follow(id){
  if(view!=='race'||pending||!race||race.status!=='running')return;
  if(practice&&(PRACTICE_STEPS[step]?.kind!=='hop'||PRACTICE_STEPS[step].value!==id))return;
  try{
    race=move(model,race,id,performance.now());$('filter').value='';visibleLimit=60;renderRace();
    if(race.status==='timeout'){finish();return;}
    if(practice){
      affirmative(()=>{step++;if(race.status==='complete'){finish(true);return;}guidePhase();renderLinks();if(PRACTICE_STEPS[step]?.kind==='hop')document.querySelector('.link-button.highlight')?.focus();},race.status==='complete'?'Destination reached!':'Valid citation hop.');
    }else if(race.status!=='running')finish();
    else $('filter').focus();
  }catch(error){notice(error.message,true);}
}
function resultText(){
  const r=report(model,race);
  return 'Research Race Lite — '+entry.title+'\n'+model.papers.get(selected.start).title+' → '+model.papers.get(selected.target).title+'\n'+(race.status==='complete'?'Finished':'Time expired')+': '+formatTime(r.elapsedMs,true)+' · '+r.hops+' hops · limit '+race.duration/60+' min\nBrowser-measured, unverified.\n'+urlFor();
}
function safeLink(p){
  if(typeof p.url!=='string')return null;
  try{const u=new URL(p.url);if(u.protocol==='https:'&&['doi.org','arxiv.org','openalex.org'].includes(u.hostname)&&!u.username&&!u.password)return u.href;}catch{}
  return null;
}
function renderReport(){
  const r=report(model,race);
  $('result-time').textContent=formatTime(r.elapsedMs,true);$('result-hops').textContent=r.hops;$('result-average').textContent=formatTime(r.average,true);
  $('timing-details').textContent=r.hops?'Fastest: '+formatTime(r.fastest,true)+' · Slowest: '+formatTime(r.slowest,true):'No citation transitions were recorded.';
  const tbody=$('timeline');tbody.replaceChildren();
  for(const m of r.moves){const tr=node('tr');tr.append(node('td',model.papers.get(m.from).title+' → '+model.papers.get(m.to).title),node('td',formatTime(m.ms,true)),node('td',formatTime(m.totalMs,true)));tbody.append(tr);}
  if(!r.moves.length){const tr=node('tr'),td=node('td','No hops before time expired.');td.colSpan=3;tr.append(td);tbody.append(tr);}
  $('reading-list').replaceChildren();
  for(const p of r.papers){
    const card=node('div',undefined,'reading-paper');card.append(node('h3',p.title),node('p',metadata(p),'muted'));
    if(p.excerpt)card.append(node('p',(p.excerptKind==='abstract'?'Abstract excerpt':p.excerptKind==='practice'?'Fictional practice description':'Curator summary (not abstract)')+': '+p.excerpt),node('p','Source: '+p.excerptSource,'muted small'));
    else card.append(node('p','No abstract excerpt included in this public snapshot.','muted'));
    const link=safeLink(p);if(link){const a=node('a','Open paper ↗');a.href=link;a.target='_blank';a.rel='noopener noreferrer';card.append(a);}
    $('reading-list').append(card);
  }
  if(!savedResult){const ok=recordScore(storage,entry.id,race,model);savedResult=true;if(!ok&&race.status==='complete'&&entry.corpus!=='demo')notice('Race complete. Local storage was unavailable; copy your result to keep it.');}
  refreshScores();updateBest();$('report-content').hidden=false;$('review-button').hidden=true;
}
function finish(guided=false){
  if(view!=='race')return;cancelFeedback();display('results');
  $('results-title').textContent=race.status==='complete'?'You reached the target!':'Time’s up';
  $('result-caption').textContent=race.status==='complete'?'Route recorded. Review how you navigated the citation graph.':'Your visited papers and recorded transitions are still available.';
  $('review-button').disabled=false;
  if(practice&&guided&&race.status==='complete'){
    $('report-content').hidden=true;$('review-button').hidden=false;updateGuide('review-guide','Select Review my route to learn where your timing and reading list appear.');$('review-button').classList.add('highlight');$('review-button').focus();
  }else{updateGuide('review-guide','');renderReport();}
  lockSetup();
}
function returnHome(){
  $('review-button').disabled=false;cancelFeedback();practice=false;step=-1;race=null;updateGuide('practice-guide','');updateGuide('race-guide','');updateGuide('review-guide','');display('setup');refreshScores();lockSetup();
}
$('dataset-select').addEventListener('change',()=>loadVersion($('dataset-select').value));
$('daily-button').addEventListener('click',()=>{pick(dailyChallenge(entry.id,[...model.challenges.values()]));notice('Today’s UTC challenge for this dataset version is selected.');});
$('random-button').addEventListener('click',()=>pick(randomChallenge([...model.challenges.values()],selected.id)));
$('challenge-select').addEventListener('change',()=>pick(model.challenges.get($('challenge-select').value)));
$('duration-select').addEventListener('change',updateBest);
$('start-button').addEventListener('click',startRace);
$('share-button').addEventListener('click',()=>copyText(urlFor(),'Challenge link copied. Friends will open the same dataset version, path and time limit.'));
$('practice-button').addEventListener('click',practiceStart);$('tutorial-button').addEventListener('click',practiceStart);
$('filter').addEventListener('input',()=>{
  visibleLimit=60;renderLinks();
  if(practice&&!pending){const s=PRACTICE_STEPS[step];if(s?.kind==='filter'&&$('filter').value.trim().toLowerCase()===s.value)affirmative(()=>{step++;guidePhase();renderLinks();document.querySelector('.link-button.highlight')?.focus();},'You filtered the reachable citations.');}
});
$('more-links').addEventListener('click',()=>{visibleLimit+=60;renderLinks();});
$('leave-button').addEventListener('click',()=>{if(confirm('Quit this race? It will not be added to your scores.'))returnHome();});
$('home-button').addEventListener('click',returnHome);
$('review-button').addEventListener('click',()=>{if(pending)return;pending=true;$('review-button').disabled=true;updateGuide('review-guide','✓ NOICE! Practice complete.',true);feedbackTimer=setTimeout(()=>{pending=false;$('review-button').disabled=false;renderReport();practice=false;lockSetup();},850);});
$('result-copy').addEventListener('click',()=>copyText(resultText(),'Result and pinned challenge link copied.'));
$('replay-button').addEventListener('click',()=>{returnHome();startRace();});
$('clear-scores').addEventListener('click',()=>{if(confirm('Clear the local Research Race Lite scores on this browser?')){try{storage.removeItem(SCORE_KEY);refreshScores();updateBest();}catch{notice('Local storage could not be cleared.',true);}}});
$('close-copy').addEventListener('click',()=>{$('copy-fallback').hidden=true;});
setInterval(()=>{
  if(view!=='race'||!race)return;
  race=expire(race,performance.now());
  if(race.status==='timeout'){finish();return;}
  renderClock();
},200);

async function init(){
  loading=true;lockSetup();refreshScores();
  try{
    const r=await fetch('./manifest.json',{cache:'no-cache'});if(!r.ok)throw Error('Could not load the public manifest');
    entries=validateManifest(await r.json());
    const defaultEntry=entries.find(e=>e.active&&e.corpus==='arxiv')||entries.find(e=>e.active&&e.corpus!=='demo')||entries.find(e=>e.active);
    let pinned=null;
    try{pinned=parseFragment(location.hash);}catch(e){notice(e.message+' — choose a fresh challenge.',true);}
    const record=pinned&&entries.find(e=>e.id===pinned.version);
    if(pinned&&!record){notice('Shared snapshot no longer available. A current dataset is selected instead; choose a fresh challenge.',true);pinned=null;}
    if(pinned)$('duration-select').value=String(pinned.duration);
    await loadVersion(record?.id||defaultEntry.id,pinned?.challenge);
  }catch(e){loading=false;lockSetup();notice(e.message+' — try reloading the page.',true);}
}
init();
