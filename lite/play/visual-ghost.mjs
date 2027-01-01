/** Optional visual-practice ghosts. Browser-local, not evidence or a score source.
 * Six bytes/sample: 14-bit elapsed 100ms tick + 2-bit kind, 8-bit hop,
 * 14-bit paper ordinal + two 5-bit card-relative coordinates. */
import {ghostScope} from '../../shared/play/ghost.mjs';

export const VISUAL_GHOST_KEY='research-race-lite-visual-ghost-v1';
export const VISUAL_MAX_RECORDS=8,VISUAL_MAX_CHARS=250000,VISUAL_MAX_SAMPLES=9257,VISUAL_MAX_HOPS=256;
const TICK_MS=100,MAX_TICK=9000,MAX_PAPERS=10000;
const MOVE=0,CLICK=1,TAP=2,HIDE=3;
const bounded=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
const tick=ms=>Math.floor(ms/TICK_MS);
const clamp=n=>Math.max(0,Math.min(1,n));
function encode(bytes){
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
function decode(s,maxBytes,width){
  if(typeof s!=='string'||!s.length||s.length>Math.ceil(maxBytes/3)*4||s.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))return null;
  try{
    const b=atob(s);
    if(!b.length||b.length>maxBytes||b.length%width!==0)return null;
    const bytes=Uint8Array.from(b,c=>c.charCodeAt(0));
    return encode(bytes)===s?bytes:null;
  }catch{return null;}
}
function ordinals(model){
  const ids=[...model.papers.keys()].sort();
  if(!ids.length||ids.length>MAX_PAPERS)return null;
  return {ids,index:new Map(ids.map((id,i)=>[id,i]))};
}
export function packVisualSamples(samples){
  if(!Array.isArray(samples)||!samples.length||samples.length>VISUAL_MAX_SAMPLES)return null;
  const bytes=new Uint8Array(samples.length*6);
  let previous=-1,previousHop=0;
  for(let i=0;i<samples.length;i++){
    const s=samples[i],{t,hop,paper,x,y,kind}=s??{};
    if(!bounded(t,MAX_TICK)||t<previous||!bounded(hop,VISUAL_MAX_HOPS-1)||hop<previousHop||!bounded(kind,3)||
      !bounded(paper,MAX_PAPERS-1)||!bounded(x,31)||!bounded(y,31)||(kind===HIDE&&(paper||x||y)))return null;
    previous=t;previousHop=hop;
    const offset=i*6,word=t|(kind<<14),tail=paper|(x<<14)|(y<<19);
    bytes[offset]=word&255;bytes[offset+1]=word>>>8;bytes[offset+2]=hop;
    bytes[offset+3]=tail&255;bytes[offset+4]=(tail>>>8)&255;bytes[offset+5]=tail>>>16;
  }
  return encode(bytes);
}
export function unpackVisualSamples(s){
  const b=decode(s,VISUAL_MAX_SAMPLES*6,6);if(!b)return null;
  const samples=[];let previous=-1,previousHop=0;
  for(let i=0;i<b.length;i+=6){
    const word=b[i]|(b[i+1]<<8),tail=b[i+3]|(b[i+4]<<8)|(b[i+5]<<16);
    const q={t:word&16383,kind:word>>>14,hop:b[i+2],paper:tail&16383,x:(tail>>>14)&31,y:(tail>>>19)&31};
    if(q.t>MAX_TICK||q.t<previous||q.hop<previousHop||q.paper>=MAX_PAPERS||(q.kind===HIDE&&(q.paper||q.x||q.y)))return null;
    samples.push(q);previous=q.t;previousHop=q.hop;
  }
  return samples;
}
function packRoute(route){
  const bytes=new Uint8Array(route.length*4);
  for(let i=0;i<route.length;i++){const {paper,t}=route[i],j=i*4;bytes[j]=paper&255;bytes[j+1]=paper>>>8;bytes[j+2]=t&255;bytes[j+3]=t>>>8;}
  return encode(bytes);
}
function unpackRoute(s){
  const b=decode(s,(VISUAL_MAX_HOPS+1)*4,4);if(!b||b.length<8)return null;
  const route=[];let previous=0;
  for(let i=0;i<b.length;i+=4){
    const paper=b[i]|(b[i+1]<<8),t=b[i+2]|(b[i+3]<<8);
    if(paper>=MAX_PAPERS||t>MAX_TICK||t<previous||(i===0&&t!==0))return null;
    route.push({paper,t});previous=t;
  }
  return route;
}
/** Capture only card-relative positions, not absolute screen coordinates,
 * text, typed keys, search contents, identifiers or external activity. */
export function createVisualRecorder(model,duration){
  const order=ordinals(model);if(!order)return null;
  const samples=[];let lastTick=-1,lastHop=-1;
  return {
    add(elapsed,hop,paper,x,y,kind='move'){
      if(!Number.isFinite(elapsed)||elapsed<0||elapsed>=duration*1000||!bounded(hop,VISUAL_MAX_HOPS-1)||samples.length>=VISUAL_MAX_SAMPLES)return;
      const k={move:MOVE,click:CLICK,tap:TAP,hide:HIDE}[kind],id=k===HIDE?0:order.index.get(paper);
      if(!bounded(k,3)||id===undefined||!Number.isFinite(x)||!Number.isFinite(y))return;
      const t=tick(elapsed),p=samples.at(-1),q={t,hop,paper:id,x:k===HIDE?0:Math.round(clamp(x)*31),y:k===HIDE?0:Math.round(clamp(y)*31),kind:k};
      if(t<lastTick||hop<lastHop)return;
      if(k===HIDE&&(!p||p.kind===HIDE||p.kind===CLICK||p.kind===TAP))return;
      if(k===MOVE&&p&&p.hop===hop&&p.kind===MOVE&&p.paper===id&&p.x===q.x&&p.y===q.y)return;
      // At most one non-click sample per tick per hop; replace the last
      // point (including leave) rather than accumulating pointer events.
      if(p&&p.t===t&&p.hop===hop&&p.kind!==CLICK&&p.kind!==TAP&&k!==CLICK&&k!==TAP)samples[samples.length-1]=q;
      else samples.push(q);
      lastTick=t;lastHop=hop;
    },
    finish(version,race){
      if(race?.status!=='complete'||race.visualGhost||race.moves.length<1||race.moves.length>VISUAL_MAX_HOPS||!samples.some(s=>s.kind!==HIDE))return null;
      const key=ghostScope(version,race.challenge.id,race.duration,race.targetHint,race.modifier);
      if(!key||race.modifier==='blind')return null;
      const elapsedMs=Math.round(race.endAt-race.startAt),route=[{paper:order.index.get(race.challenge.start),t:0},
        ...race.moves.map(m=>({paper:order.index.get(m.to),t:tick(m.at-race.startAt)}))];
      if(!bounded(elapsedMs,race.duration*1000)||route.some(q=>q.paper===undefined))return null;
      const record={key,elapsedMs,route:packRoute(route),points:packVisualSamples(samples)};
      return parseRecord(record)?record:null;
    }
  };
}
function parseRecord(record){
  if(!record||typeof record.key!=='string'||record.key.length>180||Object.keys(record).length!==4)return null;
  const [version,challenge,duration,hint,modifier,...rest]=record.key.split('|'),seconds=Number(duration);
  if(rest.length||modifier==='blind'||!['on','off'].includes(hint)||ghostScope(version,challenge,seconds,hint==='on',modifier)!==record.key||
    !bounded(record.elapsedMs,seconds*1000))return null;
  const route=unpackRoute(record.route),points=unpackVisualSamples(record.points);
  if(!route||!points||route.at(-1).t>tick(record.elapsedMs)||tick(record.elapsedMs)-route.at(-1).t>1||!points.some(s=>s.kind!==HIDE))return null;
  for(const s of points)if(s.hop>=route.length-1||s.t<route[s.hop].t||s.t>route[s.hop+1].t)return null;
  return {key:record.key,elapsedMs:record.elapsedMs,route,points};
}
export function readVisualGhosts(storage){
  try{
    const raw=storage.getItem(VISUAL_GHOST_KEY);
    if(typeof raw!=='string'||raw.length>VISUAL_MAX_CHARS)return [];
    const data=JSON.parse(raw);
    if(data?.schemaVersion!==1||!Array.isArray(data.records)||data.records.length>VISUAL_MAX_RECORDS)return [];
    const seen=new Set(),records=[];
    for(const r of data.records){if(!parseRecord(r)||seen.has(r.key))continue;seen.add(r.key);records.push({key:r.key,elapsedMs:r.elapsedMs,route:r.route,points:r.points});}
    return records;
  }catch{return [];}
}
/** Caller must hold the local write lock and check save policy/reset epoch.
 * Never called for visual-assisted, timed out, or unvalidated completions. */
export function saveVisualGhost(storage,record){
  if(!parseRecord(record))return false;
  try{
    const old=readVisualGhosts(storage),prior=old.find(r=>r.key===record.key);
    if(prior&&prior.elapsedMs<=record.elapsedMs)return true;
    const records=[record,...old.filter(r=>r.key!==record.key)].slice(0,VISUAL_MAX_RECORDS);
    let json=JSON.stringify({schemaVersion:1,records});
    while(json.length>VISUAL_MAX_CHARS&&records.length>1){records.pop();json=JSON.stringify({schemaVersion:1,records});}
    if(json.length>VISUAL_MAX_CHARS)return false;
    storage.setItem(VISUAL_GHOST_KEY,json);return true;
  }catch{return false;}
}
export function clearVisualGhosts(storage){try{storage.removeItem(VISUAL_GHOST_KEY);return true;}catch{return false;}}
export function purgePrivateVisualGhosts(storage){
  if(storage.getItem(VISUAL_GHOST_KEY)===null)return;
  const records=readVisualGhosts(storage).filter(r=>!r.key.startsWith('local-'));
  if(records.length)storage.setItem(VISUAL_GHOST_KEY,JSON.stringify({schemaVersion:1,records}));
  else storage.removeItem(VISUAL_GHOST_KEY);
}
export function bestVisualGhost(storage,version,challenge,duration,targetHint,modifier,model){
  const key=ghostScope(version,challenge,duration,targetHint,modifier),order=ordinals(model);
  if(!key||!order||modifier==='blind')return null;
  const record=readVisualGhosts(storage).find(r=>r.key===key),parsed=parseRecord(record);
  const c=model.challenges.get(challenge);
  if(!parsed||!c||parsed.route[0].paper!==order.index.get(c.start)||parsed.route.at(-1).paper!==order.index.get(c.target)||
     parsed.route.some(q=>q.paper>=order.ids.length)||parsed.points.some(q=>q.kind!==HIDE&&q.paper>=order.ids.length))return null;
  const visits=parsed.route.map(q=>order.ids[q.paper]),byHop=Array.from({length:visits.length-1},()=>[]);
  for(const q of parsed.points){
    // Accept only real neighbor anchors in the pinned snapshot. Backtracks
    // are recorded in the route but do not expose non-citation controls.
    if(q.kind!==HIDE){
      const from=visits[q.hop],to=order.ids[q.paper];
      if(!model.outgoing.get(from)?.has(to)&&!model.incoming.get(from)?.has(to))return null;
    }
    byHop[q.hop].push(q);
  }
  return {key,elapsedMs:parsed.elapsedMs,visits,route:parsed.route,byHop,ids:order.ids};
}
/** Lookup only the same route prefix and same hop; a divergent player never
 * sees coordinates or paper choices from a different branch. */
export function visualPointAt(trace,race,elapsed){
  if(!trace||!race||!Number.isFinite(elapsed)||elapsed<0||elapsed>trace.elapsedMs+400)return null;
  const hop=race.moves.length,list=trace.byHop[hop];
  if(!list?.length||trace.visits[0]!==race.challenge.start||trace.visits[hop]!==race.current||
    race.moves.some((m,i)=>trace.visits[i+1]!==m.to))return null;
  const t=tick(elapsed);let lo=0,hi=list.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(list[mid].t<=t)lo=mid+1;else hi=mid;}
  const q=list[lo-1];if(!q||q.kind===HIDE)return null;
  const age=t-q.t,click=q.kind===CLICK||q.kind===TAP;
  if((click&&age>4)||(!click&&t>trace.route[hop+1].t))return null;
  return {paper:trace.ids[q.paper],x:q.x/31,y:q.y/31,click,tap:q.kind===TAP};
}
