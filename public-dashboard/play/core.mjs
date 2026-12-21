/** Browser-only game rules. No network, accounts, or server score authority. */
export const DURATIONS = Object.freeze([180,300,600,900]);
export const THEME_KEY='research-race-lite-theme-v1';
export function normalizeTheme(value){return ['light','dark','system'].includes(value)?value:'system';}
export function readThemePreference(storage){
  try{return normalizeTheme(storage.getItem(THEME_KEY));}catch{return 'system';}
}
export function saveThemePreference(storage,value){
  try{storage.setItem(THEME_KEY,normalizeTheme(value));return true;}catch{return false;}
}

export const VERSION_RE = /^(computer|arxiv|demo)-[0-9a-f]{24}$/;
const CHALLENGE_RE = /^c-[0-9a-f]{20}$/;
// Optional, non-monetary attempt prediction, separate from race cost and scores.
// Count full race starts, not hops; persist at most one unfinished prediction
// in this browser tab. Guided practice never calls these transitions.
export const PREDICTION_KEY='research-race-lite-attempt-prediction-v1';
export const MAX_ATTEMPT_GUESS=99;
function validPredictionScope(s){
  return s&&typeof s.version==='string'&&(VERSION_RE.test(s.version)||/^local-[0-9a-f]{24}$/.test(s.version))&&
    typeof s.challenge==='string'&&CHALLENGE_RE.test(s.challenge)&&
    DURATIONS.includes(s.duration)&&typeof s.targetHint==='boolean';
}
function predictionScope(s){
  return {version:s.version,challenge:s.challenge,duration:s.duration,targetHint:s.targetHint};
}
function normalizePrediction(p){
  if(!validPredictionScope(p)||!Number.isInteger(p.guess)||p.guess<1||p.guess>MAX_ATTEMPT_GUESS||
     !Number.isSafeInteger(p.attempts)||p.attempts<1)return null;
  return {...predictionScope(p),guess:p.guess,attempts:p.attempts};
}
export function samePredictionScope(a,b){
  return Boolean(validPredictionScope(a)&&validPredictionScope(b)&&a.version===b.version&&
    a.challenge===b.challenge&&a.duration===b.duration&&a.targetHint===b.targetHint);
}
export function readAttemptPrediction(storage){
  try{
    const raw=storage.getItem(PREDICTION_KEY);
    return typeof raw==='string'&&raw.length<=512?normalizePrediction(JSON.parse(raw)):null;
  }catch{return null;}
}
export function saveAttemptPrediction(storage,prediction){
  try{
    if(prediction===null)storage.removeItem(PREDICTION_KEY);
    else{
      const p=normalizePrediction(prediction);
      if(!p)return false;
      storage.setItem(PREDICTION_KEY,JSON.stringify(p));
    }
    return true;
  }catch{return false;}
}
export function startPredictionAttempt(active,scope,guess=null){
  if(!validPredictionScope(scope))throw Error('Invalid attempt prediction scope');
  if(active!==null){
    const p=normalizePrediction(active);
    if(!p)throw Error('Invalid active attempt prediction');
    if(!samePredictionScope(p,scope))return {active:p,attempt:null};
    if(p.attempts===Number.MAX_SAFE_INTEGER)throw Error('Attempt counter limit reached; end the prediction to start another');
    const next={...p,attempts:p.attempts+1};
    return {active:next,attempt:next};
  }
  if(guess===null)return {active:null,attempt:null};
  if(!Number.isInteger(guess)||guess<1||guess>MAX_ATTEMPT_GUESS)
    throw Error('Enter a whole number from 1 to '+MAX_ATTEMPT_GUESS+' attempts, or leave it blank');
  const next={...predictionScope(scope),guess,attempts:1};
  return {active:next,attempt:next};
}
export function predictionOutcome(attempt,status){
  const p=normalizePrediction(attempt);
  if(!p||!['complete','timeout'].includes(status))return null;
  const outcome=status==='complete'?(p.attempts===p.guess?'exact':p.attempts<p.guess?'early':'late'):
    p.attempts>=p.guess?'exceeded':'pending';
  return {guess:p.guess,attempts:p.attempts,outcome,points:status==='complete'?(outcome==='exact'?100:-100):null};
}
export function graphModel(data) {
  if (data.schemaVersion!==1 || !Array.isArray(data.papers) || !Array.isArray(data.edges) || !Array.isArray(data.challenges)) throw Error('Unsupported dataset');
  const papers=new Map(data.papers.map(p=>[p.id,p]));
  if(papers.size!==data.papers.length || papers.size>10000 || data.edges.length>100000) throw Error('Dataset exceeds game limits');
  const outgoing=new Map([...papers.keys()].map(id=>[id,new Set()]));
  const incoming=new Map([...papers.keys()].map(id=>[id,new Set()]));
  for (const [a,b] of data.edges) {
    if(!papers.has(a)||!papers.has(b)||a===b)throw Error('Invalid edge');
    outgoing.get(a).add(b); incoming.get(b).add(a);
  }
  const challenges=new Map(data.challenges.map(c=>[c.id,c]));
  if(!challenges.size||challenges.size!==data.challenges.length) throw Error('Invalid challenges');
  for(const c of challenges.values()) if(!papers.has(c.start)||!papers.has(c.target)||c.start===c.target||!['both','references'].includes(c.direction))throw Error('Invalid challenge endpoints');
  return {data,papers,outgoing,incoming,challenges,neighbors:new Map(),reachability:new Map()};
}
/** Snapshot-local citation degrees, independent of route traversal or race direction. */
export function paperCitationCounts(model,id){
  if(!model||!['arxiv','computer','local'].includes(model.data?.corpus)||!model.papers?.has(id))return null;
  const outgoing=model.outgoing?.get(id),incoming=model.incoming?.get(id);
  if(!(outgoing instanceof Set)||!(incoming instanceof Set))return null;
  return {references:outgoing.size,citedBy:incoming.size};
}
export function linked(model,id,direction='both') {
  if(!model.papers.has(id))return [];
  const key=direction+'|'+id;
  if(model.neighbors.has(key))return model.neighbors.get(key);
  const out=model.outgoing.get(id), inc=model.incoming.get(id);
  const ids=new Set(out);
  if(direction==='both')for(const v of inc)ids.add(v);
  const items=Object.freeze([...ids].map(v=>Object.freeze({paper:model.papers.get(v),relation:out.has(v)&&inc.has(v)?'Both directions':out.has(v)?'Reference':'Citing paper'}))
    .sort((a,b)=>a.paper.title.localeCompare(b.paper.title)||a.paper.id.localeCompare(b.paper.id)));
  // Bound cached lists; a move itself never needs this ordering.
  if(model.neighbors.size>=256)model.neighbors.delete(model.neighbors.keys().next().value);
  model.neighbors.set(key,items);return items;
}
// Reverse BFS gives the exact remaining distance in the chosen citation direction.
function targetDistances(model,target,direction) {
  const key=direction+'|'+target;
  let distances=model.reachability.get(key);
  if(!distances){
    distances=new Map([[target,0]]);const queue=[target];
    for(let i=0;i<queue.length;i++){
      const id=queue[i],next=distances.get(id)+1;
      for(const from of model.incoming.get(id))if(!distances.has(from)){distances.set(from,next);queue.push(from);}
      if(direction==='both')for(const from of model.outgoing.get(id))if(!distances.has(from)){distances.set(from,next);queue.push(from);}
    }
    if(model.reachability.size>=8)model.reachability.delete(model.reachability.keys().next().value);
    model.reachability.set(key,distances);
  }
  return distances;
}
export function canReach(model,current,target,direction) {
  return model.papers.has(current)&&model.papers.has(target)&&targetDistances(model,target,direction).has(current);
}
export const MANUAL_HINT_PERCENT=30, RESCUE_PERCENT=80, RESCUE_MULTIPLIER=3;
export const MANUAL_HINT_COST=50, RESCUE_COST=150;
export function rescueThreshold(race){return race.challenge.minHops*RESCUE_MULTIPLIER;}
export function rescueActive(race){return race.linkHints&&race.status==='running'&&race.moves.length>=rescueThreshold(race);}
export function assistancePenalty(race){return race.manualHints*MANUAL_HINT_COST+(race.rescueUsed?RESCUE_COST:0);}
// Select how many to hide from the entire legal neighbor set, not just the
// filtered page. Keep nearer options first, using alphabetical order as the
// deterministic tie-break. At least one shortest next hop survives.
function reduction(model,race,percent){
  const all=linked(model,race.current,race.challenge.direction);
  const distances=targetDistances(model,race.challenge.target,race.challenge.direction);
  const count=Math.floor(all.length*percent/100);
  if(!count||!distances.has(race.current))return [];
  const ranked=[...all].sort((a,b)=>(distances.get(a.paper.id)??Infinity)-(distances.get(b.paper.id)??Infinity)||0);
  return ranked.slice(all.length-count).map(x=>x.paper.id);
}
export function legalRaceLinks(model,race){
  const all=linked(model,race.current,race.challenge.direction);
  if(!race.hiddenLinks.length)return all;
  const hidden=new Set(race.hiddenLinks);
  return all.filter(x=>!hidden.has(x.paper.id));
}
export function manualHintRemovalCount(model,race){
  if(!race.linkHints||race.status!=='running'||rescueActive(race)||race.hiddenLinks.length)return 0;
  if(!canReach(model,race.current,race.challenge.target,race.challenge.direction))return 0;
  return Math.floor(linked(model,race.current,race.challenge.direction).length*MANUAL_HINT_PERCENT/100);
}
export function useLinkHint(model,race,now){
  const r=expire(race,now);
  if(!manualHintRemovalCount(model,r))return r;
  const previous=r.moves.at(-1)?.at??r.startAt;
  if(!Number.isFinite(now)||now<previous)throw Error('Invalid hint time');
  return {...r,hiddenLinks:reduction(model,r,MANUAL_HINT_PERCENT),manualHints:r.manualHints+1};
}
function applyRescue(model,race){
  if(!rescueActive(race))return race;
  const hiddenLinks=reduction(model,race,RESCUE_PERCENT);
  return {...race,hiddenLinks,rescueUsed:race.rescueUsed||hiddenLinks.length>0};
}
/** Bounded streaming read; never allocate a complete unchecked network response. */
export async function readBounded(response,limit) {
  if(!Number.isSafeInteger(limit)||limit<=0||!response.body?.getReader)throw Error('Bounded download unavailable');
  const reader=response.body.getReader(),buffer=new Uint8Array(limit);let size=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(size+value.byteLength>limit)throw Error('Downloaded data exceeds allowed size');
      buffer.set(value,size);size+=value.byteLength;
    }
    return buffer.subarray(0,size);
  }catch(error){try{await reader.cancel();}catch{}throw error;}
  finally{reader.releaseLock();}
}
export function shortest(model,start,target,direction) {
  const d=new Map([[start,0]]), q=[start];
  for(let i=0;i<q.length;i++) {
    const u=q[i];if(u===target)return d.get(u);
    const ids=new Set(model.outgoing.get(u));
    if(direction==='both')for(const v of model.incoming.get(u))ids.add(v);
    for(const v of ids)if(!d.has(v)){d.set(v,d.get(u)+1);q.push(v);}
  }
  return null;
}
export function newRace(model,challenge,duration,now,targetHint=true,linkHints=true) {
  if(!model.challenges.has(challenge.id)||model.challenges.get(challenge.id)!==challenge||!DURATIONS.includes(duration)||!Number.isFinite(now)||typeof targetHint!=='boolean'||typeof linkHints!=='boolean')throw Error('Invalid race');
  return {challenge,duration,targetHint,linkHints,manualHints:0,rescueUsed:false,hiddenLinks:[],startAt:now,deadline:now+duration*1000,current:challenge.start,moves:[],status:'running',endAt:null};
}
export function expire(race,now) {
  return race.status==='running'&&now>=race.deadline?{...race,status:'timeout',endAt:race.deadline}:race;
}
export function move(model,race,destination,now) {
  const r=expire(race,now);
  if(r.status!=='running')return r;
  const from=r.current;
  if(!model.outgoing.get(from).has(destination)&&!(r.challenge.direction==='both'&&model.incoming.get(from).has(destination)))throw Error('Only adjacent citation links are legal');
  if(r.hiddenLinks.includes(destination))throw Error('That citation was removed by a link hint');
  const previous=r.moves.at(-1)?.at??r.startAt;
  if(!Number.isFinite(now)||now<previous)throw Error('Invalid transition time');
  const finished=destination===r.challenge.target;
  return applyRescue(model,{...r,current:destination,hiddenLinks:[],moves:[...r.moves,{from,to:destination,at:now,ms:Math.round(now-previous),totalMs:Math.round(now-r.startAt)}],status:finished?'complete':'running',endAt:finished?now:null});
}
export function report(model,race,now=race.endAt??race.startAt) {
  const route=[race.challenge.start,...race.moves.map(m=>m.to)];
  const papers=[...new Set(route)].map(id=>model.papers.get(id));
  const times=race.moves.map(m=>m.ms);
  return {status:race.status,elapsedMs:Math.max(0,Math.round((race.endAt??now)-race.startAt)),hops:times.length,
    fastest:times.length?Math.min(...times):null,slowest:times.length?Math.max(...times):null,average:times.length?Math.round(times.reduce((a,b)=>a+b,0)/times.length):null,route,papers,moves:race.moves};
}
export function formatTime(ms,precise=false) {
  if(ms===null||!Number.isFinite(ms))return '—';
  const rounded=Math.max(0,Math.floor(ms)), seconds=Math.floor(rounded/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+(precise?'.'+String(Math.floor(rounded%1000/100)):'');
}
export function dailyChallenge(version,challenges,date=new Date()) {
  const sorted=[...challenges].sort((a,b)=>a.id.localeCompare(b.id));
  const key=date.toISOString().slice(0,10)+'|'+version;
  let hash=2166136261;
  for(let i=0;i<key.length;i++){hash=Math.imul(hash^key.charCodeAt(i),16777619)>>>0;}
  return sorted[hash%sorted.length];
}
export function availableHopLengths(challenges,maxHops=Infinity) {
  return [...new Set(challenges.map(c=>c.minHops).filter(n=>Number.isSafeInteger(n)&&n>0&&n<=maxHops))].sort((a,b)=>a-b);
}
export function randomChallenge(challenges,previous,maxHops=Infinity,rng=Math.random) {
  const lengths=availableHopLengths(challenges,maxHops);
  if(!lengths.length)return null;
  // Draw the route length first, so dense short-hop groups cannot dominate.
  const length=lengths[Math.floor(rng()*lengths.length)];
  const bucket=challenges.filter(c=>c.minHops===length);
  const alternatives=bucket.filter(c=>c.id!==previous);
  // A singleton must remain eligible to preserve equal odds across lengths.
  const pool=alternatives.length?alternatives:bucket;
  return pool[Math.floor(rng()*pool.length)];
}
export function shareFragment(version,id,duration,targetHint=true) {
  if(!VERSION_RE.test(version)||!CHALLENGE_RE.test(id)||!DURATIONS.includes(duration)||typeof targetHint!=='boolean')throw Error('Invalid challenge link');
  return '#'+new URLSearchParams({dataset:version,challenge:id,seconds:String(duration),...(!targetHint?{hint:'off'}:{})});
}
export function parseFragment(fragment) {
  if(!fragment||fragment==='#')return null;
  const p=new URLSearchParams(fragment.replace(/^#/,''));
  const keys=[...p.keys()];
  if(new Set(keys).size!==keys.length||keys.length!==(p.has('hint')?4:3)||(p.has('hint')&&p.get('hint')!=='off')||!VERSION_RE.test(p.get('dataset')||'')||!CHALLENGE_RE.test(p.get('challenge')||'')||!DURATIONS.includes(Number(p.get('seconds'))))throw Error('Malformed share link');
  return {version:p.get('dataset'),challenge:p.get('challenge'),duration:Number(p.get('seconds')),targetHint:!p.has('hint')};
}
// Race cost v3: base v2 formula plus explicit link-assistance penalties.
export const COST_VERSION=3;
export const NO_HINT_DISCOUNT=0.2;
export const COST_LIMIT=1000;
export function raceCost({optimalHops,hops,elapsedMs,duration,targetHint=true,manualHints=0,rescueUsed=false}={}){
  if(!Number.isSafeInteger(optimalHops)||optimalHops<=0||!Number.isSafeInteger(hops)||hops<optimalHops||
     typeof targetHint!=='boolean'||!Number.isSafeInteger(manualHints)||manualHints<0||manualHints>hops||manualHints>optimalHops*RESCUE_MULTIPLIER||typeof rescueUsed!=='boolean'||(rescueUsed&&hops<=optimalHops*RESCUE_MULTIPLIER)||!DURATIONS.includes(duration)||!Number.isSafeInteger(elapsedMs)||elapsedMs<0||elapsedMs>duration*1000)return null;
  const pathCost=Math.round(600*(1-optimalHops/hops));
  const timeCost=Math.round(400*elapsedMs/(duration*1000));
  const hintCredit=targetHint?0:Math.round(timeCost*NO_HINT_DISCOUNT);
  const assistCost=assistancePenalty({manualHints,rescueUsed});
  return {version:COST_VERSION,pathCost,timeCost,hintCredit,assistCost,total:pathCost+timeCost-hintCredit+assistCost};
}
export function completedRaceCost(race){
  if(race?.status!=='complete'||!Number.isFinite(race.startAt)||!Number.isFinite(race.endAt)||!Number.isFinite(race.deadline)||race.endAt<race.startAt||race.endAt>=race.deadline)return null;
  return raceCost({optimalHops:race.challenge.minHops,hops:race.moves.length,
    elapsedMs:Math.round(race.endAt-race.startAt),duration:race.duration,targetHint:race.targetHint,manualHints:race.manualHints,rescueUsed:race.rescueUsed});
}
export const SCORE_KEY='research-race-lite-scores-v1'; // legacy, read on migration only
export const LEADERBOARD_KEY='research-race-lite-leaderboard-v1';
const MAX_RECENT=50, MAX_RECORDS=2000, MAX_COLLECTIONS=4, MAX_PAPERS=10000, MAX_LOCAL_CHARS=2000000;
const realVersion=v=>typeof v==='string'&&(VERSION_RE.test(v)&&!v.startsWith('demo-')||/^local-[0-9a-f]{24}$/.test(v));
const validScope=r=>r&&realVersion(r.version)&&typeof r.challenge==='string'&&CHALLENGE_RE.test(r.challenge)&&DURATIONS.includes(r.duration);
const validTime=(n,d)=>Number.isSafeInteger(n)&&n>=0&&n<=d*1000;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const paperId=id=>typeof id==='string'&&id.length>0&&id.length<=128&&!/[\x00-\x1f\x7f]/.test(id)&&(/^(ARXIV:|OPENALEX:|S2:|CS:|W[0-9])/.test(id)||/^[A-Za-z0-9][A-Za-z0-9:._/-]*$/.test(id));
function cleanRows(rows){
  if(!Array.isArray(rows))return [];
  const valid=[];
  for(const r of rows){
    if(!validScope(r)||!validTime(r.elapsedMs,r.duration)||!positive(r.hops)||
       typeof r.date!=='string'||r.date.length>30||typeof r.target!=='string'||r.target.length>400)continue;
    const item={version:r.version,challenge:r.challenge,duration:r.duration,elapsedMs:r.elapsedMs,
      hops:r.hops,target:r.target,date:r.date};
    const scored=scoredRecord(r);
    if(scored){item.costVersion=COST_VERSION;item.optimalHops=scored.optimalHops;item.targetHint=scored.targetHint;item.manualHints=scored.manualHints;item.rescueUsed=scored.rescueUsed;}
    else if(r.costVersion!==undefined||r.optimalHops!==undefined||r.targetHint!==undefined||r.manualHints!==undefined||r.rescueUsed!==undefined)continue;
    valid.push(item);
    if(valid.length===MAX_RECENT)break;
  }
  return valid;
}
function readLocal(storage,key){
  const raw=storage.getItem(key);
  return typeof raw==='string'&&raw.length<=MAX_LOCAL_CHARS?JSON.parse(raw):null;
}
const scopeKey=r=>r.version+'|'+r.challenge+'|'+r.duration;
const emptyBoard=()=>({schemaVersion:1,history:[],legacy:[],records:[],favorites:[]});
function scoreInputs(r){
  if(!r)return null;
  if(r.costVersion===COST_VERSION)return typeof r.targetHint==='boolean'&&Number.isSafeInteger(r.manualHints)&&typeof r.rescueUsed==='boolean'?
    {targetHint:r.targetHint,manualHints:r.manualHints,rescueUsed:r.rescueUsed}:null;
  if(r.manualHints!==undefined||r.rescueUsed!==undefined)return null;
  if(r.costVersion===2&&typeof r.targetHint==='boolean')return {targetHint:r.targetHint,manualHints:0,rescueUsed:false};
  if((r.costVersion===1||r.costVersion===undefined)&&r.targetHint===undefined)return {targetHint:true,manualHints:0,rescueUsed:false};
  return null;
}
function scoredRecord(r){
  const inputs=scoreInputs(r);
  return inputs&&raceCost({...r,...inputs})?
    {elapsedMs:r.elapsedMs,hops:r.hops,optimalHops:r.optimalHops,costVersion:COST_VERSION,...inputs}:null;
}
function isBetter(a,b,duration){
  if(!a)return false;if(!b)return true;
  return raceCost({...a,duration}).total<raceCost({...b,duration}).total||
    (raceCost({...a,duration}).total===raceCost({...b,duration}).total&&
      (a.hops<b.hops||(a.hops===b.hops&&a.elapsedMs<b.elapsedMs)));
}
function addRecord(board,r){
  const key=scopeKey(r),i=board.records.findIndex(x=>scopeKey(x)===key);
  const old=i<0?null:board.records.splice(i,1)[0],best=scoredRecord(r);
  board.records.unshift({version:r.version,challenge:r.challenge,duration:r.duration,
    fastestMs:Math.min(r.elapsedMs,old?.fastestMs??r.elapsedMs),slowestMs:Math.max(r.elapsedMs,old?.slowestMs??r.elapsedMs),
    finishes:Math.min(Number.MAX_SAFE_INTEGER,(old?.finishes??0)+1),
    best:isBetter(best,old?.best,r.duration)?best:old?.best??null});
  board.records.length=Math.min(board.records.length,MAX_RECORDS);
}
function decodeBoard(raw){
  if(raw?.schemaVersion!==1||!Array.isArray(raw.history)||!Array.isArray(raw.records)||!Array.isArray(raw.favorites)||!Array.isArray(raw.legacy))return null;
  const board=emptyBoard(),scopes=new Set(),versions=new Set();
  board.history=cleanRows(raw.history);board.legacy=cleanRows(raw.legacy).filter(r=>r.costVersion===undefined);
  for(const r of raw.records.slice(0,MAX_RECORDS)){
    if(!validScope(r)||scopes.has(scopeKey(r))||!validTime(r.fastestMs,r.duration)||!validTime(r.slowestMs,r.duration)||
       r.fastestMs>r.slowestMs||!positive(r.finishes))continue;
    scopes.add(scopeKey(r));
    const best=scoredRecord({...r.best,duration:r.duration});
    board.records.push({version:r.version,challenge:r.challenge,duration:r.duration,fastestMs:r.fastestMs,
      slowestMs:r.slowestMs,finishes:r.finishes,best:best&&best.elapsedMs>=r.fastestMs&&best.elapsedMs<=r.slowestMs?best:null});
  }
  for(const g of raw.favorites.slice(0,MAX_COLLECTIONS)){
    if(!g||!realVersion(g.version)||versions.has(g.version)||!Array.isArray(g.counts))continue;
    versions.add(g.version);const counts=new Map();
    for(const item of g.counts.slice(0,MAX_PAPERS)){
      if(Array.isArray(item)&&item.length===2&&paperId(item[0])&&positive(item[1])&&!counts.has(item[0]))counts.set(item[0],item[1]);
    }
    board.favorites.push({version:g.version,counts:[...counts]});
  }
  return board;
}
/** Browser-only, bounded migration of prior 50 finishes. No invented popularity data. */
export function readLeaderboard(storage){
  try{const b=decodeBoard(readLocal(storage,LEADERBOARD_KEY));if(b)return b;}catch{}
  const board=emptyBoard();
  try{board.history=cleanRows(readLocal(storage,SCORE_KEY));}catch{}
  board.legacy=board.history.filter(r=>r.costVersion===undefined);
  for(const r of board.history.slice().reverse())addRecord(board,r);
  return board;
}
export function readScores(storage){return readLeaderboard(storage).history;}
function addFavorites(board,version,race,model){
  const i=board.favorites.findIndex(g=>g.version===version);
  const old=i<0?null:board.favorites.splice(i,1)[0],counts=new Map(old?.counts??[]);
  for(const m of race.moves){
    // Count only deliberately chosen intermediate linking papers, not automatically
    // assigned starting papers or the required final destination.
    if(m.to===race.challenge.target||!model.papers.has(m.to)||!paperId(m.to))continue;
    if(counts.has(m.to)||counts.size<MAX_PAPERS)counts.set(m.to,Math.min(Number.MAX_SAFE_INTEGER,(counts.get(m.to)??0)+1));
  }
  board.favorites.unshift({version,counts:[...counts]});
  board.favorites.length=Math.min(board.favorites.length,MAX_COLLECTIONS);
}
export function recordScore(storage,version,race,model,date=new Date()) {
  const cost=completedRaceCost(race);
  if(!cost||!realVersion(version)||!version.startsWith(model.data.corpus+'-')||model.data.corpus==='demo'||!model.papers.has(race.challenge.target))return false;
  const r=report(model,race);
  const item={version,challenge:race.challenge.id,duration:race.duration,elapsedMs:r.elapsedMs,hops:r.hops,
    target:model.papers.get(race.challenge.target).title,date:date.toISOString(),
    costVersion:COST_VERSION,optimalHops:race.challenge.minHops,targetHint:race.targetHint!==false,manualHints:race.manualHints,rescueUsed:race.rescueUsed};
  if(!cleanRows([item]).length)return false;
  try{
    const board=readLeaderboard(storage);board.history.unshift(item);board.history.length=Math.min(board.history.length,MAX_RECENT);
    addRecord(board,item);addFavorites(board,version,race,model);
    let json=JSON.stringify(board);
    // Keep the most recently played snapshot and challenge records when nearing storage limits.
    while(json.length>MAX_LOCAL_CHARS&&board.favorites.length>1){board.favorites.pop();json=JSON.stringify(board);}
    while(json.length>MAX_LOCAL_CHARS&&board.records.length>1){board.records.pop();json=JSON.stringify(board);}
    if(json.length>MAX_LOCAL_CHARS)return false;
    storage.setItem(LEADERBOARD_KEY,json);return true;
  }catch{return false;}
}
export function bestScore(scores,version,id,duration,optimalHops) {
  return scores.filter(s=>s.version===version&&s.challenge===id&&s.duration===duration)
    .map(s=>{
      const inputs=scoreInputs(s);
      return {...s,...inputs,cost:inputs?raceCost({...s,optimalHops:optimalHops??s.optimalHops,...inputs}):null};
    })
    .filter(s=>s.cost)
    .sort((a,b)=>a.cost.total-b.cost.total||a.hops-b.hops||a.elapsedMs-b.elapsedMs)[0]||null;
}
/** Best/slowest finish and lowest cost for the exact challenge/time/snapshot. */
export function personalRecords(board,version,id,duration,optimalHops){
  const r=board.records.find(s=>s.version===version&&s.challenge===id&&s.duration===duration);
  if(!r)return null;
  const aggregate=r.best&&r.best.optimalHops===optimalHops?[{...r.best,version,challenge:id,duration}]:[];
  const best=bestScore([...aggregate,...board.history,...board.legacy],version,id,duration,optimalHops);
  return {fastestMs:r.fastestMs,slowestMs:r.slowestMs,finishes:r.finishes,best};
}
export function favoritePaper(board,version,model){
  if(!realVersion(version)||!model||model.data.corpus==='demo')return null;
  const counts=board.favorites.find(g=>g.version===version)?.counts??[];
  let favorite=null;
  for(const [id,count] of counts){
    const p=model.papers.get(id);if(!p)continue;
    if(!favorite||count>favorite.count||(count===favorite.count&&id<favorite.id))favorite={id,title:p.title,count};
  }
  return favorite;
}
export function clearLeaderboard(storage){
  // Clear legacy first, so a failed second deletion cannot re-import old scores later.
  try{storage.removeItem(SCORE_KEY);storage.removeItem(LEADERBOARD_KEY);return true;}catch{return false;}
}
export const PRACTICE_ROUTE=['DEMO_0','DEMO_2','DEMO_4','DEMO_6','DEMO_7'];
// Each guided action is a real citation hop. Filtering is optional, never a gate.
export const PRACTICE_STEPS=[
  {value:'DEMO_2',search:true},
  {value:'DEMO_4',search:false},
  {value:'DEMO_6',search:true},
  {value:'DEMO_7',search:false}
];
const SEARCH_TEXT=new WeakMap();
export function filterLinks(items,query){
  const q=query.trim().toLowerCase();if(!q)return items;
  return items.filter(({paper:p})=>{
    if(!SEARCH_TEXT.has(p))SEARCH_TEXT.set(p,[p.title,p.authors,p.year].join(' ').toLowerCase());
    return SEARCH_TEXT.get(p).includes(q);
  });
}

// Keep the cached alphabetical list immutable. Pin only a legal target that matches
// the active filter, before pagination, so the list and live graph agree.
export function raceLinks(items,query,target,targetHint=true){
  const filtered=filterLinks(items,query);
  if(!targetHint)return filtered;
  const index=filtered.findIndex(x=>x.paper.id===target);
  return index<=0?filtered:[filtered[index],...filtered.slice(0,index),...filtered.slice(index+1)];
}
