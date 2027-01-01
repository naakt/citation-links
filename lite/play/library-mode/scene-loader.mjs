import {makeLayout} from './levels.mjs';
import {buildStaticMesh} from './static-mesh.mjs';
import {NavGrid,prepareLibrary} from './engine.mjs';

// Transfer only the picking/collision geometry and the upload buffer, not the
// decorative geometry objects or functions. The worker is ephemeral per scene.
export function generateScene(level,detail,meshOnly=false){
  const full=makeLayout(level),mesh=buildStaticMesh(full,detail);
  if(meshOnly)return {mesh};
  const layout={spines:full.spines,obstacles:full.obstacles,booksByRack:full.booksByRack};
  return {layout,mesh,prepared:prepareLibrary(level,layout)};
}
export function hydrateScene(scene){
  if(scene.prepared)Object.setPrototypeOf(scene.prepared.nav,NavGrid.prototype);
  return scene;
}
function abortError(){return new DOMException('Scene creation canceled','AbortError')}
export async function createScene(level,detail,signal,meshOnly=false){
  if(signal?.aborted)throw abortError();
  if(typeof Worker==='function'){
    let worker;
    try{worker=new Worker(new URL('./scene-worker.mjs',import.meta.url),{type:'module'})}catch{}
    if(worker){
      try{return hydrateScene(await new Promise((resolve,reject)=>{
        const onAbort=()=>{finish();reject(abortError())};
        const timer=setTimeout(()=>{finish();reject(Error('Scene generation timed out'))},20000);
        const finish=()=>{clearTimeout(timer);signal?.removeEventListener('abort',onAbort)};
        signal?.addEventListener('abort',onAbort,{once:true});
        worker.onmessage=e=>{finish();e.data.error?reject(Error(e.data.error)):resolve(e.data)};
        worker.onerror=e=>{e.preventDefault?.();finish();reject(Error('Scene worker unavailable'))};
        worker.postMessage({level,detail,meshOnly});
        if(signal?.aborted)onAbort();
      }));}catch(e){if(signal?.aborted||e.name==='AbortError'||e.message!=='Scene worker unavailable')throw e}
      finally{worker.terminate()}
    }
  }
  // Old browsers without module workers still play; yield before synchronous fallback.
  await new Promise(resolve=>setTimeout(resolve,0));if(signal?.aborted)throw abortError();return generateScene(level,detail,meshOnly);
}
