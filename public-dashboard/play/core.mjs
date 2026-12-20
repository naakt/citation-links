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
  return {data,papers,outgoing,incoming,challenges};
}
export function linked(model,id,direction='both') {
  if(!model.papers.has(id))return [];
  const out=model.outgoing.get(id), inc=model.incoming.get(id);
  const ids=new Set(out);
  if(direction==='both')for(const v of inc)ids.add(v);
  return [...ids].map(v=>({paper:model.papers.get(v),relation:out.has(v)&&inc.has(v)?'Both directions':out.has(v)?'Reference':'Citing paper'}))
    .sort((a,b)=>a.paper.title.localeCompare(b.paper.title)||a.paper.id.localeCompare(b.paper.id));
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
  if(!linked(model,from,r.challenge.direction).some(item=>item.paper.id===destination))throw Error('Only adjacent citation links are legal');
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
export function randomChallenge(challenges,previous) {
  const pool=challenges.length>1?challenges.filter(c=>c.id!==previous):challenges;
  return pool[Math.floor(Math.random()*pool.length)];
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
export const SCORE_KEY='research-race-lite-scores-v1';
export function readScores(storage) {
  try {
    const rows=JSON.parse(storage.getItem(SCORE_KEY)||'[]');
    if(!Array.isArray(rows))return [];
    return rows.filter(r=>r&&VERSION_RE.test(r.version)&&CHALLENGE_RE.test(r.challenge)&&DURATIONS.includes(r.duration)&&Number.isSafeInteger(r.elapsedMs)&&r.elapsedMs>=0&&r.elapsedMs<=r.duration*1000&&Number.isSafeInteger(r.hops)&&r.hops>0&&typeof r.date==='string'&&r.date.length<=30&&typeof r.target==='string'&&r.target.length<=400).slice(0,50);
  }catch{return [];}
}
export function recordScore(storage,version,race,model,date=new Date()) {
  if(race.status!=='complete'||model.data.corpus==='demo')return false;
  const r=report(model,race);
  const item={version,challenge:race.challenge.id,duration:race.duration,elapsedMs:r.elapsedMs,hops:r.hops,target:model.papers.get(race.challenge.target).title,date:date.toISOString()};
  try{storage.setItem(SCORE_KEY,JSON.stringify([item,...readScores(storage)].slice(0,50)));return true;}catch{return false;}
}
export function bestScore(scores,version,id,duration) {
  return scores.filter(s=>s.version===version&&s.challenge===id&&s.duration===duration).sort((a,b)=>a.elapsedMs-b.elapsedMs||a.hops-b.hops)[0]||null;
}
export const PRACTICE_ROUTE=['DEMO_0','DEMO_2','DEMO_4','DEMO_6','DEMO_7'];
export const PRACTICE_STEPS=[
  {kind:'filter',value:'navigation',hint:'Type “navigation” to filter the reachable papers.'},
  {kind:'hop',value:'DEMO_2',hint:'Select Demo: Navigation Algorithms.'},
  {kind:'hop',value:'DEMO_4',hint:'Follow the citation to Demo: Neural Networks.'},
  {kind:'filter',value:'attention',hint:'Type “attention” to find your next link.'},
  {kind:'hop',value:'DEMO_6',hint:'Select Demo: Attention Mechanisms.'},
  {kind:'hop',value:'DEMO_7',hint:'Select the target: Demo: Transformer Architectures.'}
];
