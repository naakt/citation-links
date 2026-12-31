// Descriptive CPU and byte-count benchmark, independent of GPU, not a timing gate.
import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import {validateLevels} from './content.mjs';
import {makeLayout} from './levels.mjs';
import {prepareLibrary,buildCatalog,LibraryGame} from './engine.mjs';
import {buildSpineArtMesh,buildStaticMesh} from './renderer.mjs';
const levels=validateLevels(JSON.parse(fs.readFileSync(new URL('./levels.json',import.meta.url))));
const c=buildCatalog(JSON.parse(fs.readFileSync(new URL('./catalog.json',import.meta.url))));
for(const l of levels){
 const t=performance.now(),layout=makeLayout(l),a=performance.now(),prepared=prepareLibrary(l,layout),b=performance.now(),g=new LibraryGame(l,layout,c,c.challenges[0],42,prepared),d=performance.now();
 const paths=performance.now();for(let i=0;i<100;i++)g.nav.path(g.player.pos,g.nav.coord(g.reachable[(i*79)%g.reachable.length]));
 const pathMs=performance.now()-paths,meshes={};
 for(const detail of ['low','medium','high']){const start=performance.now(),mesh=buildStaticMesh(layout,detail);meshes[detail]={vertices:mesh.length/7,mib:+(mesh.byteLength/1048576).toFixed(2),ms:Math.round(performance.now()-start)}}
 const atlasMesh=buildSpineArtMesh(layout);
 console.log(JSON.stringify({atlasMeshMiB:+(atlasMesh.byteLength/1048576).toFixed(2),level:l.key,geometryMs:Math.round(a-t),navigationMs:Math.round(b-a),sessionMs:Math.round(d-b),hundredPathsMs:Math.round(pathMs),physicalSlots:prepared.eligible.length,meshes}));
}
