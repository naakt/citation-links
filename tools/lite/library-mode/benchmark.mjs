// Descriptive CPU and byte-count benchmark, independent of GPU, not a timing gate.
import fs from 'node:fs';
import {LightField} from '../../../lite/play/library-mode/shafts.mjs';
import {performance} from 'node:perf_hooks';
import {validateLevels} from '../../../lite/play/library-mode/content.mjs';
import {makeLayout} from '../../../lite/play/library-mode/levels.mjs';
import {prepareLibrary,buildCatalog,LibraryGame} from '../../../lite/play/library-mode/engine.mjs';
import {buildSpineArtMesh,buildStaticMesh} from '../../../lite/play/library-mode/renderer.mjs';
const levels=validateLevels(JSON.parse(fs.readFileSync(new URL('../../../lite/play/library-mode/levels.json',import.meta.url))));
const c=buildCatalog(JSON.parse(fs.readFileSync(new URL('../../../lite/play/library-mode/catalog.json',import.meta.url))));
for(const l of levels){
 const t=performance.now(),layout=makeLayout(l),a=performance.now(),prepared=prepareLibrary(l,layout),b=performance.now(),g=new LibraryGame(l,layout,c,c.challenges[0],42,prepared),d=performance.now();
 const paths=performance.now();for(let i=0;i<100;i++)g.nav.path(g.player.pos,g.nav.coord(g.reachable[(i*79)%g.reachable.length]));
 const pathMs=performance.now()-paths,meshes={};
 for(const detail of ['low','medium','high']){const start=performance.now(),mesh=buildStaticMesh(layout,detail);meshes[detail]={vertices:mesh.length/7,mib:+(mesh.byteLength/1048576).toFixed(2),ms:Math.round(performance.now()-start)}}
 const atlasMesh=buildSpineArtMesh(layout);
 for(const detail of Object.keys(meshes)){
   const field=new LightField(l,layout.obstacles,detail);
   field.update(8.49);
   const times=[];
   for(let i=0;i<16;i++){
     const start=performance.now();
     field.update(8.5+i/180);
     times.push(performance.now()-start);
   }
   Object.assign(meshes[detail],{
     lightBufferKiB:Math.round((field.beams.byteLength+field.motes.byteLength+field.patches.byteLength)/1024),
     lightUpdateMedianMs:+times.sort((a,b)=>a-b)[8].toFixed(2)
   });
 }
 console.log(JSON.stringify({atlasMeshMiB:+(atlasMesh.byteLength/1048576).toFixed(2),level:l.key,geometryMs:Math.round(a-t),navigationMs:Math.round(b-a),sessionMs:Math.round(d-b),hundredPathsMs:Math.round(pathMs),physicalSlots:prepared.eligible.length,meshes}));
}
