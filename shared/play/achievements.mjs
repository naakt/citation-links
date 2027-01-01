import {dailyChallenge} from './core.mjs';
import {eligibleResearchRace} from './progression.mjs';
export const ACHIEVEMENTS_KEY='research-race-lite-achievements-v1';
export const ACHIEVEMENTS=Object.freeze([
  {id:'prediction',title:'Perfect Prediction',description:'Correctly predict your final hops.',goal:1},
  {id:'optimal',title:'The Optimal Path',description:'Complete 10 distinct public challenges optimally.',goal:10},
  {id:'speed',title:'Speed Scholar',description:'Complete a four-hop challenge in 30 seconds or less.',goal:1},
  {id:'unassisted',title:'No Assistance',description:'Win without the final-paper hint, link hints or rescue.',goal:1},
  {id:'comeback',title:'The Comeback',description:'Recover from a dead end using Back to previous paper and win.',goal:1},
  {id:'curator',title:'The Curator',description:'Visit 50 distinct public papers in completed races.',goal:50},
  {id:'daily',title:'Dedicated Researcher',description:'Complete seven UTC daily challenges on different days.',goal:7}
].map(Object.freeze));
const KEYS=['prediction','speed','unassisted','comeback'];
const empty=()=>({schemaVersion:1,flags:[],optimal:[],papers:[],days:[]});
function unique(value,limit,valid){
  return Array.isArray(value)?[...new Set(value.slice(0,limit).filter(v=>typeof v==='string'&&valid(v)))]:[];
}
export function readAchievements(storage){
  try{
    const raw=storage.getItem(ACHIEVEMENTS_KEY);
    if(typeof raw!=='string'||raw.length>300000)return empty();
    const d=JSON.parse(raw);if(d?.schemaVersion!==1)return empty();
    return {schemaVersion:1,flags:unique(d.flags,KEYS.length,v=>KEYS.includes(v)),
      optimal:unique(d.optimal,10,v=>/^(?:arxiv|computer)-[0-9a-f]{24}\|c-[0-9a-f]{20}$/.test(v)),
      papers:unique(d.papers,50,v=>/^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/.test(v)),
      days:unique(d.days,7,v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)};
  }catch{return empty();}
}
export function achievementProgress(data){
  return ACHIEVEMENTS.map(a=>{
    const value=a.id==='optimal'?data.optimal.length:a.id==='curator'?data.papers.length:a.id==='daily'?data.days.length:Number(data.flags.includes(a.id));
    return {...a,value:Math.min(a.goal,value),unlocked:value>=a.goal};
  });
}
function appendUnique(list,v,limit){if(list.length<limit&&!list.includes(v))list.push(v);}
export function recordAchievements(storage,version,race,model,startDate){
  if(!eligibleResearchRace(version,race,model))return null;
  const data=readAchievements(storage),before=new Set(achievementProgress(data).filter(a=>a.unlocked).map(a=>a.id));
  const hops=race.moves.length,optimum=race.challenge.minHops;
  if(race.predictedHops===hops)appendUnique(data.flags,'prediction',KEYS.length);
  if(hops===optimum)appendUnique(data.optimal,version+'|'+race.challenge.id,10);
  if(optimum===4&&race.endAt-race.startAt<=30000)appendUnique(data.flags,'speed',KEYS.length);
  if(!race.targetHint&&!race.manualHints&&!race.rescueUsed)appendUnique(data.flags,'unassisted',KEYS.length);
  if(race.moves.some(m=>m.backtrack))appendUnique(data.flags,'comeback',KEYS.length);
  for(const id of [race.challenge.start,...race.moves.map(m=>m.to)])if(model.papers.has(id))appendUnique(data.papers,id,50);
  if(startDate instanceof Date&&Number.isFinite(startDate.getTime())&&dailyChallenge(version,[...model.challenges.values()],startDate)?.id===race.challenge.id){
    appendUnique(data.days,startDate.toISOString().slice(0,10),7);
  }
  try{
    storage.setItem(ACHIEVEMENTS_KEY,JSON.stringify(data));
    return achievementProgress(data).filter(a=>a.unlocked&&!before.has(a.id));
  }catch{return null;}
}
export function clearAchievements(storage){try{storage.removeItem(ACHIEVEMENTS_KEY);return true;}catch{return false;}}
