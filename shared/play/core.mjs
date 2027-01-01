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
export const MODIFIERS=Object.freeze({
  standard:Object.freeze({label:'Standard',description:'Original citation directions and assistance.'}),
  references:Object.freeze({label:'Citation Purist',description:'Follow references only.'}),
  citing:Object.freeze({label:'Forward in Time',description:'Follow citing papers only (reverse citation links).'}),
  'no-repeats':Object.freeze({label:'No Repeats',description:'Do not visit any paper twice. Link hints, rescue and backtracking are disabled.'}),
  limited:Object.freeze({label:'Limited Hops',description:'Reach the destination within the shortest route plus two hops. Link hints and rescue are disabled.'}),
  blind:Object.freeze({label:'Blind Navigation',description:'Hide the shortest route during play. Link hints, rescue and live ghosts are disabled.'}),
  hardcore:Object.freeze({label:'Hardcore',description:'No final-paper hint, link hints, rescue or backtracking.'}),
  historical:Object.freeze({label:'Historical Research',description:'Traverse only papers published by 2019. Link hints and rescue are disabled.'})
});
export const validModifier=m=>typeof m==='string'&&Object.hasOwn(MODIFIERS,m);
export const noLinkHelp=m=>['no-repeats','limited','blind','hardcore','historical'].includes(m);
const noReturn=m=>['no-repeats','hardcore'].includes(m);
const historicalPaper=(model,id)=>Number.isInteger(model.papers.get(id)?.year)&&model.papers.get(id).year<=2019;

// Optional per-run hop prediction. The shortest route establishes a realistic
// range; actual movement remains unlimited. No separate points balance.
export const PREDICTION_EXACT_CREDIT=25;
export const PREDICTION_ERROR_COST=25;
export const PREDICTION_MAX_PENALTY=150;
export function maxPredictedHops(optimalHops){
  return Number.isSafeInteger(optimalHops)&&optimalHops>0?Math.min(Number.MAX_SAFE_INTEGER,optimalHops*2):0;
}
export function validHopPrediction(predictedHops,optimalHops){
  return predictedHops===null||(maxPredictedHops(optimalHops)>0&&Number.isSafeInteger(predictedHops)&&predictedHops>=optimalHops&&
    predictedHops<=maxPredictedHops(optimalHops));
}
export function hopPredictionOutcome(predictedHops,actualHops,optimalHops){
  if(predictedHops===null||!validHopPrediction(predictedHops,optimalHops)||!Number.isSafeInteger(actualHops)||actualHops<optimalHops)return null;
  const difference=actualHops-predictedHops;
  return {guess:predictedHops,actual:actualHops,difference,outcome:difference===0?'exact':difference>0?'over':'under',
    penalty:Math.min(PREDICTION_MAX_PENALTY,Math.abs(difference)*PREDICTION_ERROR_COST)};
}
export function graphModel(data) {
  if(data?.schemaVersion!==1||!Array.isArray(data.papers)||!Array.isArray(data.edges)||!Array.isArray(data.challenges))throw Error('Unsupported dataset');
  // Bound allocation before indexing; the publication gate is stricter, but
  // a malformed local or downloaded snapshot must not crash the browser.
  if(data.papers.length<2||data.papers.length>10000||data.edges.length>100000||!data.challenges.length||data.challenges.length>500)throw Error('Dataset exceeds game limits');
  const validText=(v,limit)=>typeof v==='string'&&v.length>0&&v.length<=limit;
  const papers=new Map();
  for(const p of data.papers){
    if(!p||!validText(p.id,128)||!validText(p.title,400)||papers.has(p.id))throw Error('Invalid or duplicate paper');
    papers.set(p.id,p);
  }
  const outgoing=new Map([...papers.keys()].map(id=>[id,new Set()]));
  const incoming=new Map([...papers.keys()].map(id=>[id,new Set()]));
  for(const edge of data.edges){
    if(!Array.isArray(edge)||edge.length!==2)throw Error('Invalid edge');
    const [a,b]=edge;
    if(!papers.has(a)||!papers.has(b)||a===b||outgoing.get(a).has(b))throw Error('Invalid or duplicate edge');
    outgoing.get(a).add(b);incoming.get(b).add(a);
  }
  const challenges=new Map();
  for(const c of data.challenges){
    if(!c||!validText(c.id,128)||challenges.has(c.id)||!papers.has(c.start)||!papers.has(c.target)||c.start===c.target||!['both','references'].includes(c.direction)||!Number.isSafeInteger(c.minHops)||c.minHops<1||c.minHops>=papers.size)throw Error('Invalid challenge');
    challenges.set(c.id,c);
  }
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
  const ids=new Set(direction==='citing'?inc:out);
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
      if(direction!=='citing')for(const from of model.incoming.get(id))if(!distances.has(from)){distances.set(from,next);queue.push(from);}
      if(direction!=='references')for(const from of model.outgoing.get(id))if(!distances.has(from)){distances.set(from,next);queue.push(from);}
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
  if(!race.hiddenLinks.length&&!['no-repeats','historical'].includes(race.modifier))return all;
  const hidden=new Set(race.hiddenLinks),visited=race.modifier==='no-repeats'?new Set([race.challenge.start,...race.moves.map(m=>m.to)]):null;
  return all.filter(x=>!hidden.has(x.paper.id)&&!visited?.has(x.paper.id)&&(race.modifier!=='historical'||historicalPaper(model,x.paper.id)));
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
  return {...r,hiddenLinks:reduction(model,r,MANUAL_HINT_PERCENT),manualHints:r.manualHints+1,
    hintEvents:[...(r.hintEvents??[]),[r.moves.length,now-r.startAt]]};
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
export function shortest(model,start,target,direction,allowed=null) {
  if(!model.papers.has(start)||!model.papers.has(target))return null;
  if(!allowed)return targetDistances(model,target,direction).get(start)??null;
  if(!allowed(start)||!allowed(target))return null;
  const d=new Map([[start,0]]), q=[start];
  for(let i=0;i<q.length;i++) {
    const u=q[i];if(u===target)return d.get(u);
    const ids=new Set(direction==='citing'?model.incoming.get(u):model.outgoing.get(u));
    if(direction==='both')for(const v of model.incoming.get(u))ids.add(v);
    for(const v of ids)if(!d.has(v)&&allowed(v)){d.set(v,d.get(u)+1);q.push(v);}
  }
  return null;
}
/** Derive from the immutable, verified dataset challenge; never advertise an impossible variant. */
export function modifiedChallenge(model,challenge,modifier='standard'){
  if(!validModifier(modifier)||!challenge||model.challenges.get(challenge.id)!==challenge)return null;
  if(modifier==='standard')return challenge;
  const direction=modifier==='references'?'references':modifier==='citing'?'citing':challenge.direction;
  const allowed=modifier==='historical'?id=>historicalPaper(model,id):undefined;
  const minHops=shortest(model,challenge.start,challenge.target,direction,allowed);
  // Maintain the existing two-or-more-hop challenge convention.
  if(minHops===null||minHops<2)return null;
  return {...challenge,direction,minHops};
}
export function modifierChallenges(model,modifier='standard'){
  return [...model.challenges.values()].map(c=>modifiedChallenge(model,c,modifier)).filter(Boolean);
}
export function raceCanReach(model,race){
  const m=race.modifier??'standard',c=race.challenge;
  if(!['no-repeats','historical','limited'].includes(m))return canReach(model,race.current,c.target,c.direction);
  const visited=m==='no-repeats'?new Set([c.start,...race.moves.map(x=>x.to)]):null;
  visited?.delete(race.current);
  const remaining=shortest(model,race.current,c.target,c.direction,id=>!visited?.has(id)&&(m!=='historical'||historicalPaper(model,id)));
  return remaining!==null&&(m!=='limited'||remaining<=race.hopBudget-race.moves.length);
}
export function newRace(model,challenge,duration,now,targetHint=true,linkHints=true,predictedHops=null,modifier='standard') {
  const configured=modifiedChallenge(model,challenge,modifier);
  if(!configured||!DURATIONS.includes(duration)||!Number.isFinite(now)||typeof targetHint!=='boolean'||typeof linkHints!=='boolean'||(!linkHints&&predictedHops!==null)||!validHopPrediction(predictedHops,configured.minHops)||(modifier==='limited'&&predictedHops!==null&&predictedHops>configured.minHops+2))throw Error('Invalid race');
  return {challenge:configured,costVersion:COST_VERSION,modifier,hopBudget:modifier==='limited'?configured.minHops+2:null,duration,targetHint:modifier==='hardcore'?false:targetHint,linkHints:linkHints&&!noLinkHelp(modifier),predictedHops,manualHints:0,hintEvents:[],rescueUsed:false,hiddenLinks:[],startAt:now,deadline:now+duration*1000,current:configured.start,moves:[],status:'running',endAt:null};
}
export function expire(race,now) {
  return race.status==='running'&&now>=race.deadline?{...race,status:'timeout',endAt:race.deadline}:race;
}
export function move(model,race,destination,now) {
  const r=expire(race,now);
  if(r.status!=='running')return r;
  const from=r.current;
  const direction=r.challenge.direction;
  if(!(direction!=='citing'&&model.outgoing.get(from).has(destination))&&!(direction!=='references'&&model.incoming.get(from).has(destination)))throw Error('Only adjacent citation links are legal');
  if(r.modifier==='no-repeats'&&(destination===r.challenge.start||r.moves.some(m=>m.to===destination)))throw Error('No Repeats forbids visiting a paper twice');
  if(r.modifier==='historical'&&!historicalPaper(model,destination))throw Error('Historical Research requires a publication year of 2019 or earlier');
  if(r.hiddenLinks.includes(destination))throw Error('That citation was removed by a link hint');
  return recordTransition(model,r,destination,now);
}
// A return retraces the most recent unresolved excursion, rather than the
// last chronological hop (which would bounce between two dead-end papers).
export function backtrackTarget(model,race){
  if(race.status!=='running'||!race.moves.length||noReturn(race.modifier)||raceCanReach(model,race))return null;
  const trail=[];
  for(const m of race.moves){
    if(m.backtrack)trail.pop();
    else trail.push(m.from);
  }
  return trail.at(-1)??null;
}
export function backtrack(model,race,now){
  const r=expire(race,now);
  const destination=backtrackTarget(model,r);
  if(destination===null)return r;
  // This is a return along an already-travelled trail, never an arbitrary
  // reverse citation or a new candidate link. Normal move() rules stay strict.
  return recordTransition(model,r,destination,now,true);
}
function recordTransition(model,r,destination,now,isBacktrack=false){
  const previous=r.moves.at(-1)?.at??r.startAt;
  if(!Number.isFinite(now)||now<previous)throw Error('Invalid transition time');
  const finished=destination===r.challenge.target;
  const transition={from:r.current,to:destination,at:now,ms:Math.round(now-previous),totalMs:Math.round(now-r.startAt)};
  if(isBacktrack)transition.backtrack=true;
  const exhausted=!finished&&r.hopBudget!==null&&r.hopBudget!==undefined&&r.moves.length+1>=r.hopBudget;
  return applyRescue(model,{...r,current:destination,hiddenLinks:[],moves:[...r.moves,transition],status:finished?'complete':exhausted?'failed':'running',endAt:finished||exhausted?now:null});
}
export function report(model,race,now=race.endAt??race.startAt) {
  const route=[race.challenge.start,...race.moves.map(m=>m.to)];
  const papers=[...new Set(route)].map(id=>model.papers.get(id));
  let fastest=Infinity,slowest=0,total=0;
  for(const m of race.moves){fastest=Math.min(fastest,m.ms);slowest=Math.max(slowest,m.ms);total+=m.ms;}
  const hops=race.moves.length;
  return {status:race.status,elapsedMs:Math.max(0,Math.round((race.endAt??now)-race.startAt)),hops,
    fastest:hops?fastest:null,slowest:hops?slowest:null,average:hops?Math.round(total/hops):null,route,papers,moves:race.moves};
}
/** Bound visible result lists without losing the underlying ordered data. */
export function pageSlice(items,page=0,size=40){
  if(!Array.isArray(items)||!Number.isSafeInteger(size)||size<1)throw Error('Invalid result page');
  const pages=Math.max(1,Math.ceil(items.length/size)),index=Math.max(0,Math.min(pages-1,Number.isSafeInteger(page)?page:0));
  const start=index*size,end=Math.min(items.length,start+size);
  return {items:items.slice(start,end),start,end,index,pages,total:items.length};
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
export function shareFragment(version,id,duration,targetHint=true,modifier='standard') {
  if(!VERSION_RE.test(version)||!CHALLENGE_RE.test(id)||!DURATIONS.includes(duration)||typeof targetHint!=='boolean'||!validModifier(modifier))throw Error('Invalid challenge link');
  return '#'+new URLSearchParams({dataset:version,challenge:id,seconds:String(duration),...(!targetHint||modifier==='hardcore'?{hint:'off'}:{}),...(modifier!=='standard'?{modifier}:{})});
}
export function parseFragment(fragment) {
  if(!fragment||fragment==='#')return null;
  if(typeof fragment!=='string'||fragment.length>512)throw Error('Malformed share link');
  const p=new URLSearchParams(fragment.replace(/^#/,''));
  const keys=[...p.keys()],modifier=p.get('modifier')??'standard';
  if(new Set(keys).size!==keys.length||keys.some(k=>!['dataset','challenge','seconds','hint','modifier'].includes(k))||keys.length!==3+Number(p.has('hint'))+Number(p.has('modifier'))||(p.has('hint')&&p.get('hint')!=='off')||!validModifier(modifier)||!VERSION_RE.test(p.get('dataset')||'')||!CHALLENGE_RE.test(p.get('challenge')||'')||!DURATIONS.map(String).includes(p.get('seconds')))throw Error('Malformed share link');
  return {version:p.get('dataset'),challenge:p.get('challenge'),duration:Number(p.get('seconds')),targetHint:modifier!=='hardcore'&&!p.has('hint'),...(modifier!=='standard'?{modifier}:{})};
}
// v6 adds a fixed deduction so the penalty keeps growing even on long detours.
export const COST_VERSION=6;
export const EXTRA_HOP_COST=50;
export const racePoints=cost=>COST_LIMIT-cost.total;
export const NO_HINT_DISCOUNT=0.2;
export const COST_LIMIT=1000;
export const AUTO_RESOLVE_HOPS=9;
export function canResolve(race){
  return race.status==='running'&&race.linkHints&&!race.visualGhost&&race.moves.length>=AUTO_RESOLVE_HOPS;
}
export function resolvePoints(race){
  return -150-EXTRA_HOP_COST*Math.max(0,race.moves.length-race.challenge.minHops);
}
// Trace one shortest solution from the original start, even at a dead end.
// Keep it separate from the player's actual moves and completed-race evidence.
export function resolveRace(model,race,now){
  const current=expire(race,now);
  if(!canResolve(current))return current;
  const {start,target,direction,minHops}=current.challenge;
  const distance=targetDistances(model,target,direction),solution=[start];
  for(let n=minHops;n>0;n--){
    const next=linked(model,solution.at(-1),direction).find(x=>distance.get(x.paper.id)===n-1);
    if(!next)return current;
    solution.push(next.paper.id);
  }
  if(solution.at(-1)!==target)return current;
  return {...current,status:'resolved',endAt:now,solution};
}
export function raceCost({optimalHops,hops,elapsedMs,duration,targetHint=true,manualHints=0,rescueUsed=false,predictedHops=null,costVersion=COST_VERSION}={}){
  if(![4,5,COST_VERSION].includes(costVersion)||!Number.isSafeInteger(optimalHops)||optimalHops<=0||!Number.isSafeInteger(hops)||hops<optimalHops||
     typeof targetHint!=='boolean'||!Number.isSafeInteger(manualHints)||manualHints<0||manualHints>hops||manualHints>optimalHops*RESCUE_MULTIPLIER||typeof rescueUsed!=='boolean'||(rescueUsed&&hops<=optimalHops*RESCUE_MULTIPLIER)||!DURATIONS.includes(duration)||!Number.isSafeInteger(elapsedMs)||elapsedMs<0||elapsedMs>duration*1000||!validHopPrediction(predictedHops,optimalHops))return null;
  const pathCost=Math.round(600*(1-optimalHops/hops));
  const timeCost=Math.round(400*elapsedMs/(duration*1000));
  const timeReward=400-timeCost;
  const hintCredit=targetHint?0:Math.round((costVersion===4?timeCost:timeReward)*NO_HINT_DISCOUNT);
  const assistCost=assistancePenalty({manualHints,rescueUsed});
  const base=Math.max(0,pathCost+timeCost-hintCredit)+assistCost;
  const outcome=hopPredictionOutcome(predictedHops,hops,optimalHops);
  const predictionPenalty=outcome?.penalty??0;
  // Exact guesses earn at most 25 cost credit, never a negative total and
  // never any extra credit for choosing more hops.
  const predictionCredit=outcome?.outcome==='exact'?Math.min(PREDICTION_EXACT_CREDIT,base):0;
  return {version:costVersion,pathCost,timeCost,timeReward,hintCredit,assistCost,predictionPenalty,predictionCredit,
    total:base+predictionPenalty-predictionCredit+(costVersion>=6?EXTRA_HOP_COST*(hops-optimalHops):0)};
}
export function completedRaceCost(race){
  if(race?.status!=='complete'||race.visualGhost===true||!Number.isFinite(race.startAt)||!Number.isFinite(race.endAt)||!Number.isFinite(race.deadline)||race.endAt<race.startAt||race.endAt>=race.deadline)return null;
  return raceCost({optimalHops:race.challenge.minHops,hops:race.moves.length,
    elapsedMs:Math.round(race.endAt-race.startAt),duration:race.duration,costVersion:race.costVersion??COST_VERSION,targetHint:race.targetHint,manualHints:race.manualHints,rescueUsed:race.rescueUsed,predictedHops:race.predictedHops??null});
}
export const SCORE_KEY='research-race-lite-scores-v1'; // legacy, read on migration only
export const LEADERBOARD_KEY='research-race-lite-leaderboard-v1';
export function leaderboardKey(modifier='standard'){
  if(!validModifier(modifier))throw Error('Invalid leaderboard mode');
  return modifier==='standard'?LEADERBOARD_KEY:LEADERBOARD_KEY+'-'+modifier;
}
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
    if(scored){item.costVersion=scored.costVersion;item.optimalHops=scored.optimalHops;item.targetHint=scored.targetHint;item.manualHints=scored.manualHints;item.rescueUsed=scored.rescueUsed;item.predictedHops=scored.predictedHops;}
    else if(r.costVersion!==undefined||r.optimalHops!==undefined||r.targetHint!==undefined||r.manualHints!==undefined||r.rescueUsed!==undefined||r.predictedHops!==undefined)continue;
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
  if([3,4,5,COST_VERSION].includes(r.costVersion)){
    if(typeof r.targetHint!=='boolean'||!Number.isSafeInteger(r.manualHints)||typeof r.rescueUsed!=='boolean')return null;
    if(r.costVersion===3&&r.predictedHops!==undefined)return null;
    if(r.costVersion!==3&&r.predictedHops!==null&&!Number.isSafeInteger(r.predictedHops))return null;
    return {costVersion:Math.max(4,r.costVersion),targetHint:r.targetHint,manualHints:r.manualHints,rescueUsed:r.rescueUsed,predictedHops:r.costVersion===3?null:r.predictedHops};
  }
  if(r.manualHints!==undefined||r.rescueUsed!==undefined||r.predictedHops!==undefined)return null;
  if(r.costVersion===2&&typeof r.targetHint==='boolean')return {costVersion:4,targetHint:r.targetHint,manualHints:0,rescueUsed:false,predictedHops:null};
  if((r.costVersion===1||r.costVersion===undefined)&&r.targetHint===undefined)return {costVersion:4,targetHint:true,manualHints:0,rescueUsed:false,predictedHops:null};
  return null;
}
function scoredRecord(r){
  const inputs=scoreInputs(r);
  return inputs&&raceCost({...r,...inputs})?
    {elapsedMs:r.elapsedMs,hops:r.hops,optimalHops:r.optimalHops,...inputs}:null;
}
function isBetter(a,b,duration){
  if(!a)return false;if(!b)return true;
  if(a.costVersion!==b.costVersion)return a.costVersion>b.costVersion;
  const ac=raceCost({...a,duration}).total,bc=raceCost({...b,duration}).total;
  return ac<bc||
    (ac===bc&&
      (a.hops<b.hops||(a.hops===b.hops&&a.elapsedMs<b.elapsedMs)));
}
function addRecord(board,r){
  const key=scopeKey(r),i=board.records.findIndex(x=>scopeKey(x)===key);
  const old=i<0?null:board.records.splice(i,1)[0],best=scoredRecord(r);
  const previousLegacy=old?.best?.costVersion===4?old.best:old?.legacyBest;
  const legacyBest=best?.costVersion===4&&isBetter(best,previousLegacy,r.duration)?best:previousLegacy??null;
  board.records.unshift({version:r.version,challenge:r.challenge,duration:r.duration,
    fastestMs:Math.min(r.elapsedMs,old?.fastestMs??r.elapsedMs),slowestMs:Math.max(r.elapsedMs,old?.slowestMs??r.elapsedMs),
    finishes:Math.min(Number.MAX_SAFE_INTEGER,(old?.finishes??0)+1),
    best:isBetter(best,old?.best,r.duration)?best:old?.best??null,legacyBest});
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
    const legacyBest=scoredRecord({...r.legacyBest,duration:r.duration});
    board.records.push({version:r.version,challenge:r.challenge,duration:r.duration,fastestMs:r.fastestMs,
      slowestMs:r.slowestMs,finishes:r.finishes,best:best&&best.elapsedMs>=r.fastestMs&&best.elapsedMs<=r.slowestMs?best:null,legacyBest:legacyBest?.costVersion===4&&legacyBest.elapsedMs>=r.fastestMs&&legacyBest.elapsedMs<=r.slowestMs?legacyBest:null});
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
export function readLeaderboard(storage,modifier='standard'){
  try{const b=decodeBoard(readLocal(storage,leaderboardKey(modifier)));if(b)return b;}catch{}
  const board=emptyBoard();
  if(modifier!=='standard')return board;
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
    // assigned starting papers, explicit backtrack returns or the required final destination.
    if(m.backtrack||m.to===race.challenge.target||!model.papers.has(m.to)||!paperId(m.to))continue;
    if(counts.has(m.to)||counts.size<MAX_PAPERS)counts.set(m.to,Math.min(Number.MAX_SAFE_INTEGER,(counts.get(m.to)??0)+1));
  }
  board.favorites.unshift({version,counts:[...counts]});
  board.favorites.length=Math.min(board.favorites.length,MAX_COLLECTIONS);
}
function writeScore(storage,version,race,model,date,boards) {
  const cost=completedRaceCost(race);
  if(!cost||!realVersion(version)||!version.startsWith(model.data.corpus+'-')||model.data.corpus==='demo'||!model.papers.has(race.challenge.target))return false;
  const r=report(model,race);
  const item={version,challenge:race.challenge.id,duration:race.duration,elapsedMs:r.elapsedMs,hops:r.hops,
    target:model.papers.get(race.challenge.target).title,date:date.toISOString(),
    costVersion:cost.version,optimalHops:race.challenge.minHops,targetHint:race.targetHint!==false,manualHints:race.manualHints,rescueUsed:race.rescueUsed,predictedHops:race.predictedHops??null};
  if(!cleanRows([item]).length)return false;
  const modifier=race.modifier??'standard';
  try{
    const board=boards?.get(modifier)??readLeaderboard(storage,modifier);board.history.unshift(item);board.history.length=Math.min(board.history.length,MAX_RECENT);
    addRecord(board,item);addFavorites(board,version,race,model);
    let json=JSON.stringify(board);
    // Keep the most recently played snapshot and challenge records when nearing storage limits.
    while(json.length>MAX_LOCAL_CHARS&&board.favorites.length>1){board.favorites.pop();json=JSON.stringify(board);}
    while(json.length>MAX_LOCAL_CHARS&&board.records.length>1){board.records.pop();json=JSON.stringify(board);}
    if(json.length>MAX_LOCAL_CHARS){boards?.delete(modifier);return false;}
    storage.setItem(leaderboardKey(modifier),json);
    boards?.set(modifier,board);return true;
  }catch{boards?.delete(modifier);return false;}
}
export function recordScore(storage,version,race,model,date=new Date()){
  return writeScore(storage,version,race,model,date);
}
/** Only for an isolated, in-memory evidence projection. Reuse trusted decoded
 * boards within one replay, never across persistent storage changes. Keep
 * per-entry size caps, pruning and scoring identical to recordScore. */
export function createScoreProjectionRecorder(storage){
  const boards=new Map();
  return (version,race,model,date)=>writeScore(storage,version,race,model,date,boards);
}
export function bestScore(scores,version,id,duration,optimalHops,scoreVersion=null) {
  return scores.filter(s=>s.version===version&&s.challenge===id&&s.duration===duration)
    .map(s=>{
      const inputs=scoreInputs(s);
      return {...s,...inputs,cost:inputs?raceCost({...s,optimalHops:optimalHops??s.optimalHops,...inputs}):null};
    })
    .filter(s=>s.cost&&(scoreVersion===null||s.cost.version===scoreVersion))
    .sort((a,b)=>b.cost.version-a.cost.version||a.cost.total-b.cost.total||a.hops-b.hops||a.elapsedMs-b.elapsedMs)[0]||null;
}
/** Best/slowest finish and lowest cost for the exact challenge/time/snapshot. */
export function personalRecords(board,version,id,duration,optimalHops){
  const r=board.records.find(s=>s.version===version&&s.challenge===id&&s.duration===duration);
  if(!r)return null;
  const aggregate=r.best&&r.best.optimalHops===optimalHops?[{...r.best,version,challenge:id,duration}]:[];
  if(r.legacyBest&&r.legacyBest.optimalHops===optimalHops)aggregate.push({...r.legacyBest,version,challenge:id,duration});
  const candidates=[...aggregate,...board.history,...board.legacy];
  const best=bestScore(candidates,version,id,duration,optimalHops);
  const legacyBest=bestScore(candidates,version,id,duration,optimalHops,4);
  return {fastestMs:r.fastestMs,slowestMs:r.slowestMs,finishes:r.finishes,best,legacyBest};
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
  try{storage.removeItem(SCORE_KEY);for(const modifier of Object.keys(MODIFIERS))storage.removeItem(leaderboardKey(modifier));return true;}catch{return false;}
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

export function safeLink(p){
  if(typeof p.url!=='string'||/[%\\]/.test(p.url)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(p.url))return null;
  try{
    const u=new URL(p.url);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash)return null;
    const doi=/^\/10\.[0-9]{4,9}\/[A-Za-z0-9._;()/:+\-]+$/;
    const arxiv=/^\/abs\/(?:[0-9]{4}\.[0-9]{4,5}|[a-z-]+(?:\.[a-z-]+)?\/[0-9]{7})$/i;
    if((u.hostname==='doi.org'&&doi.test(u.pathname))||(u.hostname==='arxiv.org'&&arxiv.test(u.pathname))||(u.hostname==='openalex.org'&&/^\/W[0-9]+$/.test(u.pathname)))return u.href;
  }catch{}
  return null;
}
