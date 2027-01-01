import {EVIDENCE_KEY,EVIDENCE_FORMAT_KEY} from './evidence-store.mjs';
import {MODIFIERS,leaderboardKey,readLeaderboard,SCORE_KEY,THEME_KEY} from '../../shared/play/core.mjs';
import {GHOST_KEY,readGhosts} from '../../shared/play/ghost.mjs';
import {VISUAL_GHOST_KEY,purgePrivateVisualGhosts} from './visual-ghost.mjs';
import {BIB_KEY} from './bibliography.mjs';
import {PROGRESSION_KEY} from '../../shared/play/progression.mjs';
import {ACHIEVEMENTS_KEY} from '../../shared/play/achievements.mjs';
export const LAYOUT_KEY='research-race-lite-layout-v1';
export function readLayout(storage){
  try{
    const value=storage.getItem(LAYOUT_KEY);
    if(value==='mobile'||value==='desktop')return value;
  }catch{}
  return 'auto';
}
export const POLICY_KEY='research-race-lite-save-policy-v1';
const LOCK='research-race-lite-local-state-v1';
export const SCORE_KEYS=[SCORE_KEY,...Object.keys(MODIFIERS).map(leaderboardKey)];
export const LOCAL_GROUPS=[
  {name:'Replay evidence (source for verified local rewards)',keys:[EVIDENCE_KEY,EVIDENCE_FORMAT_KEY],limit:'1,000 validated finishes; 1,024 hops each; 1,500,000 characters'},
  {name:'Archived race records (all modifiers)',keys:SCORE_KEYS,limit:'50 recent finishes and 2,000 scopes per mode; 2,000,000 characters per mode'},
  {name:'Archived career',keys:[PROGRESSION_KEY],limit:'2,000 unique challenge scopes; 300,000 characters'},
  {name:'Archived achievements',keys:[ACHIEVEMENTS_KEY],limit:'10 optimal challenges, 50 papers, 7 UTC days, 4 one-time flags; 300,000 characters'},
  {name:'Archived ghosts',keys:[GHOST_KEY],limit:'64 records; 256 hops each; 200,000 characters'},
  {name:'Visual ghost cursor recordings',keys:[VISUAL_GHOST_KEY],limit:'8 fastest recorded traces; 250,000 characters total; 256 hops each'},
  {name:'Bibliography',keys:[BIB_KEY],limit:'100 papers; 500 citations; 250,000 characters'},
  {name:'Appearance and save preference',keys:[THEME_KEY,LAYOUT_KEY,POLICY_KEY],limit:'Three small settings'}
];
export const LOCAL_KEYS=LOCAL_GROUPS.flatMap(g=>g.keys);
export function readPolicy(storage){
  try{
    const raw=storage.getItem(POLICY_KEY);
    if(raw===null||raw===undefined)return {schemaVersion:1,epoch:'initial',save:true};
    const p=JSON.parse(raw);
    if(p?.schemaVersion===1&&typeof p.save==='boolean'&&typeof p.epoch==='string'&&/^[a-z0-9-]{1,64}$/.test(p.epoch))return {schemaVersion:1,epoch:p.epoch,save:p.save};
  }catch{}
  return null;
}
export function rotatePolicy(storage,save=readPolicy(storage)?.save??false,token=()=>globalThis.crypto.randomUUID()){
  const value={schemaVersion:1,epoch:token(),save};
  storage.setItem(POLICY_KEY,JSON.stringify(value));return value;
}
export function maySave(storage,epoch){const p=readPolicy(storage);return !!p?.save&&p.epoch===epoch;}
export function supportsLocalWrites(locks){return typeof locks?.request==='function';}
export async function withLocalWrite(locks,write){
  if(!supportsLocalWrites(locks))throw Error('Safe local storage writes require Web Locks. This browser is read-only for saved data.');
  return await locks.request(LOCK,{mode:'exclusive'},write);
}
// Mutating the private graph invalidates all its old versions. Keep only public
// records; remove the legacy key first to prevent stale migration on future reads.
export function purgePrivateResults(storage){
  const boards=Object.keys(MODIFIERS).filter(m=>storage.getItem(leaderboardKey(m))!=null||m==='standard'&&storage.getItem(SCORE_KEY)!=null)
    .map(m=>[leaderboardKey(m),readLeaderboard(storage,m)]);
  storage.removeItem(SCORE_KEY);
  for(const [key,board] of boards){
    for(const field of ['history','legacy','records','favorites'])board[field]=board[field].filter(x=>!x.version.startsWith('local-'));
    storage.setItem(key,JSON.stringify(board));
  }
  if(storage.getItem(GHOST_KEY)!=null)storage.setItem(GHOST_KEY,JSON.stringify({schemaVersion:1,records:readGhosts(storage).filter(x=>!x.key.startsWith('local-'))}));
  purgePrivateVisualGhosts(storage);
}
export function inventory(storage){
  return LOCAL_GROUPS.map(g=>({...g,bytes:g.keys.reduce((n,k)=>{const v=storage.getItem(k);return n+(typeof v==='string'?2*(k.length+v.length):0);},0)}));
}
export function exportLocalState(storage){
  const values={};
  for(const k of LOCAL_KEYS){const value=storage.getItem(k);if(typeof value==='string')values[k]=value;}
  return JSON.stringify({schemaVersion:1,description:'Research Race browser-local data; may contain private paper titles and identifiers.',values},null,2);
}
