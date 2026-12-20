/** Browser-only game rules. No network, accounts, or server score authority. */
export const DURATIONS = Object.freeze([180,300,600,900]);
export const VERSION_RE = /^(computer|arxiv|demo)-[0-9a-f]{24}$/;
const CHALLENGE_RE = /^c-[0-9a-f]{20}$/;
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
export function canReach(model,current,target,direction) {
  const key=direction+'|'+target;
  if(!model.papers.has(current)||!model.papers.has(target))return false;
  let reachable=model.reachability.get(key);
  if(!reachable){
    reachable=new Set([target]);const queue=[target];
    for(let i=0;i<queue.length;i++){
      const id=queue[i];
      for(const from of model.incoming.get(id))if(!reachable.has(from)){reachable.add(from);queue.push(from);}
      if(direction==='both')for(const from of model.outgoing.get(id))if(!reachable.has(from)){reachable.add(from);queue.push(from);}
    }
    if(model.reachability.size>=8)model.reachability.delete(model.reachability.keys().next().value);
    model.reachability.set(key,reachable);
  }
  return reachable.has(current);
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
export function newRace(model,challenge,duration,now) {
  if(!model.challenges.has(challenge.id)||model.challenges.get(challenge.id)!==challenge||!DURATIONS.includes(duration)||!Number.isFinite(now))throw Error('Invalid race');
  return {challenge,duration,startAt:now,deadline:now+duration*1000,current:challenge.start,moves:[],status:'running',endAt:null};
}
export function expire(race,now) {
  return race.status==='running'&&now>=race.deadline?{...race,status:'timeout',endAt:race.deadline}:race;
}
export function move(model,race,destination,now) {
  const r=expire(race,now);
  if(r.status!=='running')return r;
  const from=r.current;
  if(!model.outgoing.get(from).has(destination)&&!(r.challenge.direction==='both'&&model.incoming.get(from).has(destination)))throw Error('Only adjacent citation links are legal');
  const previous=r.moves.at(-1)?.at??r.startAt;
  if(!Number.isFinite(now)||now<previous)throw Error('Invalid transition time');
  const finished=destination===r.challenge.target;
  return {...r,current:destination,moves:[...r.moves,{from,to:destination,at:now,ms:Math.round(now-previous),totalMs:Math.round(now-r.startAt)}],status:finished?'complete':'running',endAt:finished?now:null};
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
export function shareFragment(version,id,duration) {
  if(!VERSION_RE.test(version)||!CHALLENGE_RE.test(id)||!DURATIONS.includes(duration))throw Error('Invalid challenge link');
  return '#'+new URLSearchParams({dataset:version,challenge:id,seconds:String(duration)});
}
export function parseFragment(fragment) {
  if(!fragment||fragment==='#')return null;
  const p=new URLSearchParams(fragment.replace(/^#/,''));
  if([...p.keys()].length!==3||!VERSION_RE.test(p.get('dataset')||'')||!CHALLENGE_RE.test(p.get('challenge')||'')||!DURATIONS.includes(Number(p.get('seconds'))))throw Error('Malformed share link');
  return {version:p.get('dataset'),challenge:p.get('challenge'),duration:Number(p.get('seconds'))};
}
// Race cost v1: lower is better. Compare only the same snapshot/challenge/time limit.
export const COST_VERSION=1;
export const COST_LIMIT=1000;
export function raceCost({optimalHops,hops,elapsedMs,duration}={}){
  if(!Number.isSafeInteger(optimalHops)||optimalHops<=0||!Number.isSafeInteger(hops)||hops<optimalHops||
     !DURATIONS.includes(duration)||!Number.isSafeInteger(elapsedMs)||elapsedMs<0||elapsedMs>duration*1000)return null;
  const pathCost=Math.round(600*(1-optimalHops/hops));
  const timeCost=Math.round(400*elapsedMs/(duration*1000));
  return {version:COST_VERSION,pathCost,timeCost,total:pathCost+timeCost};
}
export function completedRaceCost(race){
  if(race?.status!=='complete'||!Number.isFinite(race.startAt)||!Number.isFinite(race.endAt)||!Number.isFinite(race.deadline)||race.endAt<race.startAt||race.endAt>=race.deadline)return null;
  return raceCost({optimalHops:race.challenge.minHops,hops:race.moves.length,
    elapsedMs:Math.round(race.endAt-race.startAt),duration:race.duration});
}
export const SCORE_KEY='research-race-lite-scores-v1';
export function readScores(storage) {
  try {
    const rows=JSON.parse(storage.getItem(SCORE_KEY)||'[]');
    if(!Array.isArray(rows))return [];
    const valid=[];
    for(const r of rows){
      if(!r||!VERSION_RE.test(r.version)||!CHALLENGE_RE.test(r.challenge)||!DURATIONS.includes(r.duration)||
         !Number.isSafeInteger(r.elapsedMs)||r.elapsedMs<0||r.elapsedMs>r.duration*1000||
         !Number.isSafeInteger(r.hops)||r.hops<=0||typeof r.date!=='string'||r.date.length>30||
         typeof r.target!=='string'||r.target.length>400)continue;
      // Preserve older records. Recompute cost from known shortest hops instead of trusting a stored total.
      const item={version:r.version,challenge:r.challenge,duration:r.duration,elapsedMs:r.elapsedMs,
        hops:r.hops,target:r.target,date:r.date};
      if(r.costVersion===COST_VERSION&&raceCost(r)){
        item.costVersion=COST_VERSION;item.optimalHops=r.optimalHops;
      }else if(r.costVersion!==undefined||r.optimalHops!==undefined)continue;
      valid.push(item);
      if(valid.length===50)break;
    }
    return valid;
  }catch{return [];}
}
export function recordScore(storage,version,race,model,date=new Date()) {
  const cost=completedRaceCost(race);
  if(!cost||model.data.corpus==='demo'||!VERSION_RE.test(version))return false;
  const r=report(model,race);
  const item={version,challenge:race.challenge.id,duration:race.duration,elapsedMs:r.elapsedMs,hops:r.hops,
    target:model.papers.get(race.challenge.target).title,date:date.toISOString(),
    costVersion:COST_VERSION,optimalHops:race.challenge.minHops};
  try{storage.setItem(SCORE_KEY,JSON.stringify([item,...readScores(storage)].slice(0,50)));return true;}catch{return false;}
}
export function bestScore(scores,version,id,duration,optimalHops) {
  return scores.filter(s=>s.version===version&&s.challenge===id&&s.duration===duration)
    .map(s=>({...s,cost:raceCost({...s,optimalHops:optimalHops??s.optimalHops})}))
    .filter(s=>s.cost)
    .sort((a,b)=>a.cost.total-b.cost.total||a.hops-b.hops||a.elapsedMs-b.elapsedMs)[0]||null;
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
