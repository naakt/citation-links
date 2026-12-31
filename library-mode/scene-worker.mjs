import {generateScene} from './scene-loader.mjs';
self.onmessage=({data:{level,detail,meshOnly}})=>{
  try{
    const scene=generateScene(level,detail,meshOnly),transfer=[scene.mesh.buffer];
    if(scene.prepared){const n=scene.prepared.nav;transfer.push(n.free.buffer,n.parent.buffer,n.queue.buffer)}
    self.postMessage(scene,transfer);
  }catch(e){self.postMessage({error:e.message||'Scene generation failed'})}
};
