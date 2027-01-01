import {formatTime} from '/play/core.mjs';
import {$,api,report} from './api.mjs';
import {startPage} from './page.mjs';

const session=startPage();
function element(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
async function refreshLeaderboard(){
  await session;
  const rows=await api('leaderboard');
  $('leaderboard').replaceChildren(...rows.map(r=>element('li',r.name+' · '+r.points+' points · '+r.hops+' hops')));
  if(!rows.length)$('leaderboard').append(element('li','No completed races yet.'));
}
$('rankings').ontoggle=()=>{if($('rankings').open)refreshLeaderboard().catch(report);};
async function refreshProgress(){
  await session;
  const {career,achievements}=await api('progress');
  $('career').textContent=career.rank+' · '+career.xp+' XP · '+career.challenges+' distinct challenges'+(career.next?' · '+career.remaining+' XP to '+career.next:'');
  $('badges').replaceChildren(...achievements.map(a=>element('li',a.title+' · '+a.value+'/'+a.goal+(a.unlocked?' · Unlocked':'')+' — '+a.description)));
}
$('progress').ontoggle=()=>{if($('progress').open)refreshProgress().catch(report);};

async function loadAccount(){
  await session;
  // Native disclosures can be opened before this module has finished loading.
  for(const panel of document.querySelectorAll('details[open]'))panel.ontoggle?.();
  const {catalogVersion}=await api('health');
  $('collection').textContent=catalogVersion.startsWith('computer-')?'Active scholarly catalogue edition':'Bundled arXiv research collection';
  $('collection').title=catalogVersion;
}
let recentRequested=false;
async function showRecentScores(){
  if(!$('recent-scores').open||recentRequested)return;
  recentRequested=true;
  try{
    await session;
    const recent=await api('recent-scores');
    $('recent').replaceChildren(...recent.map(r=>element('li',r.points+' points · '+r.hops+' hops · '+r.status+(r.ranked?'':' · unranked'))));
    if(!recent.length)$('recent').append(element('li','No recent scores yet.'));
  }catch(error){recentRequested=false;report(error);}
}
$('recent-scores').ontoggle=showRecentScores;
function openRecentScores(){if(location.hash==='#recent-scores')$('recent-scores').open=true;}
openRecentScores();window.addEventListener('hashchange',openRecentScores);
loadAccount().catch(report);

$('records').ontoggle=async()=>{
  if(!$('records').open)return;
  try{
    await session;
    const rows=await api('personal-records');
    $('record-list').replaceChildren(...rows.map(r=>element('li',r.start+' → '+r.target+' · '+r.finishes+' finishes · best '+r.best+' points · fastest '+formatTime(r.fastest,true)+' · slowest '+formatTime(r.slowest,true))));
    if(!rows.length)$('record-list').append(element('li','Complete a ranked race to set a record.'));
  }catch(error){report(error);}
};
