/** Browser-local evidence ledger. Nothing here contacts a server. */
import {evidenceShape,verifyRaceEvidence} from './race-evidence.mjs';
import {recordScore} from './core.mjs';
import {recordProgression} from './progression.mjs';
import {recordAchievements} from './achievements.mjs';
import {recordGhost} from './ghost.mjs';
export const EVIDENCE_KEY='research-race-lite-evidence-v1';
export const MAX_RECORDS=1000,MAX_CHARS=1500000;
export const CATEGORIES=Object.freeze(['scores','career','achievements','ghosts']);
const canonical=e=>JSON.stringify([e.schemaVersion,e.version,e.challenge,e.duration,e.modifier,e.targetHint,e.predictedHops,e.startedAt,e.moves,e.hints]);
const allowedCategories=e=>['scores',...(e.version.startsWith('local-')||e.modifier!=='standard'?[]:['career','achievements']),
  ...(e.modifier==='blind'||e.moves.length>256?[]:['ghosts'])];
const empty=()=>({rows:[],rejected:0,unreadable:false});
export function memoryStorage(){
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
}
export async function readEvidence(storage){
  try{
    const raw=storage.getItem(EVIDENCE_KEY);
    if(raw===null)return empty();
    if(typeof raw!=='string'||raw.length>MAX_CHARS)return {...empty(),unreadable:true};
    const data=JSON.parse(raw);
    if(data?.schemaVersion!==1||!Array.isArray(data.rows)||data.rows.length>MAX_RECORDS)return {...empty(),unreadable:true};
    const seen=new Set(),rows=[];let rejected=0;
    for(const row of data.rows){
      const e=row?.evidence,c=row?.categories;
      if(!evidenceShape(e)||!Array.isArray(c)||!c.length||c.length>CATEGORIES.length||new Set(c).size!==c.length||
        c.some(x=>!allowedCategories(e).includes(x))){rejected++;continue;}
      const key=canonical(e);if(seen.has(key)){rejected++;continue;}
      seen.add(key);rows.push({evidence:e,categories:[...c]});
    }
    return {rows,rejected,unreadable:false};
  }catch{return {...empty(),unreadable:true};}
}
async function mutate(storage,change){
  try{
    const raw=storage.getItem(EVIDENCE_KEY),state=await readEvidence(storage);
    if(state.unreadable)return {ok:false,reason:'unreadable'};
    const next=change(state.rows);if(!next.ok)return next;
    const json=JSON.stringify({schemaVersion:1,rows:next.rows});
    if(next.rows.length>MAX_RECORDS||json.length>MAX_CHARS)return {ok:false,reason:'full'};
    // Compare with the original snapshot; a concurrent edit must not be overwritten.
    if(storage.getItem(EVIDENCE_KEY)!==raw)return {ok:false,reason:'changed'};
    if(next.rows.length)storage.setItem(EVIDENCE_KEY,json);else storage.removeItem(EVIDENCE_KEY);
    return {ok:true};
  }catch{return {ok:false,reason:'unavailable'};}
}
export async function saveEvidence(storage,evidence,model){
  if(!verifyRaceEvidence(evidence,evidence?.version,model))return {ok:false,reason:'invalid'};
  return mutate(storage,rows=>{
    if(rows.some(row=>canonical(row.evidence)===canonical(evidence)))return {ok:false,reason:'duplicate'};
    return {ok:true,rows:[...rows,{evidence,categories:allowedCategories(evidence)}]};
  });
}
export async function clearEvidenceCategory(storage,category){
  if(!CATEGORIES.includes(category))return {ok:false,reason:'invalid'};
  return mutate(storage,rows=>({ok:true,rows:rows.map(row=>({...row,categories:row.categories.filter(c=>c!==category)})).filter(row=>row.categories.length)}));
}
export async function clearLocalEvidence(storage){
  return mutate(storage,rows=>({ok:true,rows:rows.filter(row=>!row.evidence.version.startsWith('local-'))}));
}
export function clearAllEvidence(storage){
  try{storage.removeItem(EVIDENCE_KEY);return true;}catch{return false;}
}
/** Recalculate all derived stores in memory only. Unavailable snapshots are skipped,
 * not silently replaced by the latest collection. No aggregate from disk is trusted. */
export function projectEvidence(state,models){
  const storage=memoryStorage();let rejected=state.rejected,unavailable=0,accepted=0;
  for(const {evidence:e,categories:c} of state.rows){
    const model=models.get(e.version);
    if(!model){unavailable++;continue;}
    const valid=verifyRaceEvidence(e,e.version,model);
    if(!valid){rejected++;continue;}
    const {race,date}=valid;accepted++;
    if(c.includes('scores'))recordScore(storage,e.version,race,model,date);
    if(c.includes('career'))recordProgression(storage,e.version,race,model);
    if(c.includes('achievements'))recordAchievements(storage,e.version,race,model,date);
    if(c.includes('ghosts'))recordGhost(storage,e.version,race,model);
  }
  return {storage,rejected,unavailable,accepted,unreadable:state.unreadable};
}
