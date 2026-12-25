import {completedRaceCost,VERSION_RE} from './core.mjs';

export const PROGRESSION_KEY='research-race-lite-progression-v1';
export const RANKS=Object.freeze([
  ['Undergraduate Researcher',0],['Graduate Researcher',200],
  ['Doctoral Candidate',600],['Postdoctoral Researcher',1200],
  ['Assistant Professor',2200],['Professor',3600],['Distinguished Scholar',5500]
].map(([title,xp])=>Object.freeze({title,xp})));
const LIMIT=2000;
const scopePattern=/^(?:arxiv|computer)-[0-9a-f]{24}\|c-[0-9a-f]{20}$/;
const empty=()=>({schemaVersion:1,entries:[]});
export function eligibleResearchRace(version,race,model){
  return typeof version==='string'&&VERSION_RE.test(version)&&/^(arxiv|computer)-/.test(version)
    &&version.startsWith(model?.data?.corpus+'-')&&(race?.modifier??'standard')==='standard'&&completedRaceCost(race)!==null;
}
export function readProgression(storage){
  try{
    const raw=storage.getItem(PROGRESSION_KEY);
    if(typeof raw!=='string'||raw.length>300000)return empty();
    const data=JSON.parse(raw);
    if(data?.schemaVersion!==1||!Array.isArray(data.entries))return empty();
    const seen=new Set(),entries=[];
    for(const entry of data.entries.slice(0,LIMIT)){
      if(!entry||!scopePattern.test(entry.key)||seen.has(entry.key)||!Number.isSafeInteger(entry.base)
        ||entry.base<50||entry.base>150||entry.base%25!==0||typeof entry.optimal!=='boolean')continue;
      seen.add(entry.key);entries.push({key:entry.key,base:entry.base,optimal:entry.optimal});
    }
    return {schemaVersion:1,entries};
  }catch{return empty();}
}
export function careerProgress(data){
  const xp=data.entries.reduce((sum,e)=>sum+e.base+(e.optimal?50:0),0);
  const index=RANKS.findLastIndex(r=>r.xp<=xp),rank=RANKS[index],next=RANKS[index+1]??null;
  return {xp,rank:rank.title,level:index+1,next:next?.title??null,
    progress:next?xp-rank.xp:1,goal:next?next.xp-rank.xp:1,remaining:next?next.xp-xp:0,
    challenges:data.entries.length};
}
/** A first public challenge win earns 25 XP per optimum hop (50–150),
 * and its first optimal finish earns 50 XP, even on a later retry.
 * No repeat farming or XP from practice, private, timed-out or quit races.
 */
export function recordProgression(storage,version,race,model){
  const data=readProgression(storage),before=careerProgress(data);
  if(!eligibleResearchRace(version,race,model))return null;
  const key=version+'|'+race.challenge.id;
  if(!scopePattern.test(key))return null;
  const optimal=race.moves.length===race.challenge.minHops;
  const existing=data.entries.find(e=>e.key===key);
  if(existing){if(optimal)existing.optimal=true;}
  else if(data.entries.length<LIMIT)data.entries.push({key,base:Math.max(50,Math.min(150,25*race.challenge.minHops)),optimal});
  const after=careerProgress(data),earned=after.xp-before.xp;
  try{
    if(earned)storage.setItem(PROGRESSION_KEY,JSON.stringify(data));
    return {earned,promoted:before.rank!==after.rank,progress:after,full:!existing&&data.entries.length===LIMIT&&!data.entries.some(e=>e.key===key)};
  }catch{return null;}
}
export function clearProgression(storage){
  try{storage.removeItem(PROGRESSION_KEY);return true;}catch{return false;}
}
