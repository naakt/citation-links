/** Browser-local evidence ledger. Nothing here contacts a server. */
import {evidenceShape,verifyRaceEvidence} from './race-evidence.mjs';
import {createScoreProjectionRecorder} from '../../shared/play/core.mjs';
import {recordProgression} from '../../shared/play/progression.mjs';
import {recordAchievements} from '../../shared/play/achievements.mjs';
import {recordGhost} from './ghost.mjs';
export const EVIDENCE_KEY='research-race-lite-evidence-v1';
export const EVIDENCE_FORMAT_KEY='research-race-lite-evidence-format';
const GENESIS='0'.repeat(64),HASH=/^[a-f0-9]{64}$/;
export const MAX_RECORDS=1000,MAX_CHARS=1500000;
export const CATEGORIES=Object.freeze(['scores','career','achievements','ghosts']);
const identity=e=>[e.schemaVersion,e.version,e.challenge,e.duration,e.modifier,e.targetHint,e.predictedHops,e.startedAt,e.moves,e.hints];
// Preserve the v4 canonical bytes for previously sealed evidence. New proofs
// commit scoring version to the integrity chain without changing old hashes.
const canonical=e=>JSON.stringify([...identity(e),...(e.costVersion===undefined?[]:[e.costVersion])]);
const duplicateKey=e=>JSON.stringify(identity(e));
const allowedCategories=e=>['scores',...(e.version.startsWith('local-')||e.modifier!=='standard'?[]:['career','achievements']),
  ...(e.modifier==='blind'||e.moves.length>256?[]:['ghosts'])];
const empty=()=>({rows:[],rejected:0,unreadable:false});
export function memoryStorage(entries=[]){
  const data=new Map(entries);
  return {fork:()=>memoryStorage(data),getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
}
function validRow(row){
  const e=row?.evidence,c=row?.categories;
  return evidenceShape(e)&&Array.isArray(c)&&c.length>0&&c.length<=CATEGORIES.length&&
    new Set(c).size===c.length&&c.every(x=>allowedCategories(e).includes(x));
}
function hex(bytes){return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');}
async function digest(previous,row){
  if(!globalThis.crypto?.subtle)throw Error('Local integrity checking requires Web Crypto');
  // Domain-separated, unkeyed SHA-256. Detects edits/corruption, not an attacker
  // who controls the browser and can recompute the entire chain.
  const text=JSON.stringify(['research-race-evidence-v2',previous,row.categories,canonical(row.evidence)]);
  return hex(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
}
async function sealedRows(rows,prefix=[]){
  const result=[...prefix];
  let previous=prefix.at(-1)?.hash??GENESIS;
  for(const row of rows.slice(prefix.length)){
    const hash=await digest(previous,row);
    result.push({evidence:row.evidence,categories:row.categories,previous,hash});
    previous=hash;
  }
  return {schemaVersion:2,rows:result,head:previous};
}
export async function readEvidence(storage){
  try{return await decodeEvidence(storage,storage.getItem(EVIDENCE_KEY));}
  catch{return {...empty(),unreadable:true};}
}
async function decodeEvidence(storage,raw,verified){
  try{
    if(raw===null)return empty();
    if(typeof raw!=='string'||raw.length>MAX_CHARS)return {...empty(),unreadable:true};
    const data=JSON.parse(raw);
    if(!Array.isArray(data?.rows)||data.rows.length>MAX_RECORDS||
      ![1,2].includes(data.schemaVersion)||(data.schemaVersion===1&&storage.getItem(EVIDENCE_FORMAT_KEY)==='2'))return {...empty(),unreadable:true};
    const sealed=data.schemaVersion===2;
    const seen=new Set(),rows=[];let rejected=0,previous=GENESIS;
    for(const row of data.rows){
      if(!validRow(row)){
        if(sealed)return {...empty(),unreadable:true};
        rejected++;continue;
      }
      if(sealed){
        if(row.previous!==previous||!HASH.test(row.hash)||await digest(previous,row)!==row.hash)return {...empty(),unreadable:true};
        verified?.push({evidence:row.evidence,categories:row.categories,previous,hash:row.hash});
        previous=row.hash;
      }
      const key=duplicateKey(row.evidence);if(seen.has(key)){if(sealed)return {...empty(),unreadable:true};rejected++;continue;}
      seen.add(key);rows.push({evidence:row.evidence,categories:[...row.categories]});
    }
    if(sealed&&data.head!==previous)return {...empty(),unreadable:true};
    return {rows,rejected,unreadable:false,needsSeal:!sealed};
  }catch{return {...empty(),unreadable:true};}
}
// Serialize all same-origin writes on supporting browsers. The fallback queues
// writes in this tab and compares the raw snapshot just before writing.
let pending=Promise.resolve();
function withLock(fn){
  if(globalThis.navigator?.locks?.request)return globalThis.navigator.locks.request(EVIDENCE_KEY,{mode:'exclusive'},fn);
  const next=pending.then(fn,fn);pending=next.catch(()=>{});return next;
}
async function mutate(storage,change){
  return withLock(async()=>{
    try{
      const raw=storage.getItem(EVIDENCE_KEY),verified=[];
      const state=await decodeEvidence(storage,raw,verified);
      if(state.unreadable)return {ok:false,reason:'unreadable'};
      const next=change(state.rows,raw);if(!next.ok)return next;
      if(next.rows.length>MAX_RECORDS)return {ok:false,reason:'full'};
      // An append can reuse the chain verified above. Category resets and
      // selective removal still regenerate the complete chain.
      const json=JSON.stringify(await sealedRows(next.rows,next.append?verified:[]));
      if(json.length>MAX_CHARS)return {ok:false,reason:'full'};
      if(storage.getItem(EVIDENCE_KEY)!==raw)return {ok:false,reason:'changed'};
      if(next.rows.length)storage.setItem(EVIDENCE_KEY,json);else storage.removeItem(EVIDENCE_KEY);
      // A best-effort migration marker discourages accidentally restoring v1.
      // It is not secret and can be altered by the browser owner.
      try{storage.setItem(EVIDENCE_FORMAT_KEY,'2');}catch{}
      return {ok:true};
    }catch{return {ok:false,reason:'unavailable'};}
  }).catch(()=>({ok:false,reason:'unavailable'}));
}
/** Seal the short-lived v1 evidence format, but do not import historical
 * aggregate-only records. The projection independently replays the evidence. */
export async function sealLegacyEvidence(storage){
  const state=await readEvidence(storage);
  if(!state.needsSeal)return {ok:!state.unreadable};
  return mutate(storage,rows=>({ok:true,rows}));
}
export async function saveEvidence(storage,evidence,model){
  if(!verifyRaceEvidence(evidence,evidence?.version,model))return {ok:false,reason:'invalid'};
  return mutate(storage,rows=>{
    if(rows.some(row=>duplicateKey(row.evidence)===duplicateKey(evidence)))return {ok:false,reason:'duplicate'};
    return {ok:true,append:true,rows:[...rows,{evidence,categories:allowedCategories(evidence)}]};
  });
}
export function historyCapacity(count,chars){
  return {
    count,chars,slots:Math.max(0,MAX_RECORDS-count),
    near:count>=MAX_RECORDS*0.9||chars>=MAX_CHARS*0.9,
    full:count>=MAX_RECORDS||chars>=MAX_CHARS
  };
}

// Bind the selection to the exact snapshot the player reviewed. Never remove
// a different race if another tab changes the ledger during confirmation.
export function removeFinish(storage,snapshot,index){
  return mutate(storage,(rows,raw)=>{
    if(raw!==snapshot)return {ok:false,reason:'changed'};
    if(!Number.isSafeInteger(index)||index<0||index>=rows.length)return {ok:false,reason:'invalid'};
    return {ok:true,rows:rows.filter((_,i)=>i!==index)};
  });
}
export async function clearEvidenceCategory(storage,category){
  if(!CATEGORIES.includes(category))return {ok:false,reason:'invalid'};
  return mutate(storage,rows=>({ok:true,rows:rows.map(row=>({...row,categories:row.categories.filter(c=>c!==category)})).filter(row=>row.categories.length)}));
}
export async function clearLocalEvidence(storage){
  return mutate(storage,rows=>({ok:true,rows:rows.filter(row=>!row.evidence.version.startsWith('local-'))}));
}
export async function clearAllEvidence(storage){
  return withLock(()=>{try{storage.removeItem(EVIDENCE_KEY);try{storage.setItem(EVIDENCE_FORMAT_KEY,'2');}catch{}return true;}catch{return false;}}).catch(()=>false);
}
/** Recalculate all derived stores in memory only. Unavailable snapshots are skipped,
 * not silently replaced by the latest collection. No aggregate from disk is trusted. */
function makeProjection(state,models,previous=null){
  const storage=previous?previous.storage.fork():memoryStorage();
  const recordScore=createScoreProjectionRecorder(storage);
  let rejected=state.rejected,unavailable=0,accepted=previous?.accepted??0;
  return {
    add({evidence:e,categories:c}){
      const model=models.get(e.version);
      if(!model){unavailable++;return;}
      const valid=verifyRaceEvidence(e,e.version,model);
      if(!valid){rejected++;return;}
      const {race,date}=valid;accepted++;
      if(c.includes('scores'))recordScore(e.version,race,model,date);
      if(c.includes('career'))recordProgression(storage,e.version,race,model);
      if(c.includes('achievements'))recordAchievements(storage,e.version,race,model,date);
      if(c.includes('ghosts'))recordGhost(storage,e.version,race,model);
    },
    finish(){return {storage,rejected,unavailable,accepted,unreadable:state.unreadable};}
  };
}
export function projectEvidence(state,models){
  const projection=makeProjection(state,models);
  for(const row of state.rows)projection.add(row);
  return projection.finish();
}
/** The UI publishes only the completed projection, but periodically returns
 * control to the browser so that navigation, input and race timers can run
 * even with a full ledger. This changes neither evidence nor score rules. */
export async function projectEvidenceAsync(state,models,{sliceMs=12,previous=null}={}){
  // Only extend a fully replayed, in-memory projection. The caller has
  // validated the entire new ledger and matched the catalogue and local ID.
  const reuse=previous&&!state.unreadable&&!state.rejected&&!previous.result.rejected&&
    !previous.result.unavailable&&!previous.result.unreadable&&
    previous.result.accepted===state.rows.length-1&&
    previous.prefix===JSON.stringify(state.rows.slice(0,-1));
  const projection=makeProjection(state,models,reuse?previous.result:null);
  let started=performance.now();
  for(let i=reuse?state.rows.length-1:0;i<state.rows.length;i++){
    projection.add(state.rows[i]);
    if(i+1<state.rows.length&&performance.now()-started>=sliceMs){
      await new Promise(resolve=>setTimeout(resolve,0));
      started=performance.now();
    }
  }
  return projection.finish();
}
