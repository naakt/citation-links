import {DURATIONS,VERSION_RE,completedRaceCost,validModifier} from '../../shared/play/core.mjs';
export const GHOST_KEY='research-race-lite-ghosts-v1';
const MAX_RECORDS=64,MAX_HOPS=256,MAX_CHARS=200000;
const validVersion=v=>typeof v==='string'&&(VERSION_RE.test(v)&&!v.startsWith('demo-')||/^local-[0-9a-f]{24}$/.test(v));
export function ghostScope(version,challenge,duration,targetHint,modifier='standard'){
  if(!validVersion(version)||!/^c-[0-9a-f]{20}$/.test(challenge)||!DURATIONS.includes(duration)||typeof targetHint!=='boolean'||!validModifier(modifier))return null;
  return version+'|'+challenge+'|'+duration+'|'+(targetHint?'on':'off')+'|'+modifier;
}
function decode(item){
  if(!item||typeof item.key!=='string')return null;
  const [version,challenge,duration,hint,modifier,...rest]=item.key.split('|');
  if(rest.length||!['on','off'].includes(hint)||ghostScope(version,challenge,Number(duration),hint==='on',modifier)!==item.key)return null;
  const times=item.times;
  if(!Array.isArray(times)||!times.length||times.length>MAX_HOPS||!times.every((n,i)=>Number.isSafeInteger(n)&&n>=0&&n<=Number(duration)*1000&&(i===0||n>=times[i-1])))return null;
  if(!Number.isSafeInteger(item.manualHints)||item.manualHints<0||item.manualHints>times.length||typeof item.rescueUsed!=='boolean')return null;
  return {key:item.key,times:[...times],manualHints:item.manualHints,rescueUsed:item.rescueUsed};
}
export function readGhosts(storage){
  try{
    const raw=storage.getItem(GHOST_KEY);
    if(typeof raw!=='string'||raw.length>MAX_CHARS)return [];
    const data=JSON.parse(raw);if(data?.schemaVersion!==1||!Array.isArray(data.records))return [];
    const seen=new Set(),records=[];
    for(const entry of data.records.slice(0,MAX_RECORDS)){const r=decode(entry);if(r&&!seen.has(r.key)){seen.add(r.key);records.push(r);}}
    return records;
  }catch{return [];}
}
export function bestGhost(storage,version,challenge,duration,targetHint,modifier='standard'){
  const key=ghostScope(version,challenge,duration,targetHint,modifier);
  return key?readGhosts(storage).find(r=>r.key===key)??null:null;
}
/** Only the elapsed transition timestamps are stored; paper identities are never revealed. */
export function recordGhost(storage,version,race,model){
  if(!completedRaceCost(race)||!validVersion(version)||!version.startsWith(model?.data?.corpus+'-')||race.moves.length>MAX_HOPS)return null;
  const key=ghostScope(version,race.challenge.id,race.duration,race.targetHint,race.modifier??'standard');
  const candidate=decode({key,times:race.moves.map(m=>m.totalMs),manualHints:race.manualHints,rescueUsed:race.rescueUsed});
  if(!candidate)return null;
  const records=readGhosts(storage),old=records.find(r=>r.key===key),elapsed=candidate.times.at(-1);
  if(old&&(elapsed>old.times.at(-1)||(elapsed===old.times.at(-1)&&candidate.times.length>=old.times.length)))return false;
  try{
    storage.setItem(GHOST_KEY,JSON.stringify({schemaVersion:1,records:[candidate,...records.filter(r=>r.key!==key)].slice(0,MAX_RECORDS)}));
    return true;
  }catch{return null;}
}
export function ghostHopCount(ghost,elapsed){
  if(!ghost||!Number.isFinite(elapsed))return 0;
  let lo=0,hi=ghost.times.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(ghost.times[mid]<=elapsed)lo=mid+1;else hi=mid;}
  return lo;
}
export function ghostSplit(ghost,race){
  const n=race.moves.length;
  return ghost&&n>0&&n<=ghost.times.length?race.moves[n-1].totalMs-ghost.times[n-1]:null;
}
export function clearGhosts(storage){try{storage.removeItem(GHOST_KEY);return true;}catch{return false;}}
