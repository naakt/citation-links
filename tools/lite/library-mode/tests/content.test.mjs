import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {validateLevels,validateManifest,CONTENT_LIMITS} from '../../../../lite/play/library-mode/content.mjs';
import {generateScene,hydrateScene,createScene} from '../../../../lite/play/library-mode/scene-loader.mjs';
import {prepareLibrary,LibraryGame,buildCatalog} from '../../../../lite/play/library-mode/engine.mjs';
import {makeLayout} from '../../../../lite/play/library-mode/levels.mjs';
import {buildStaticMesh,rayBook} from '../../../../lite/play/library-mode/renderer.mjs';
import {PROFILES,resolveProfile,renderSize,AdaptiveQuality} from '../../../../lite/play/library-mode/graphics.mjs';
const read=p=>fs.readFileSync(new URL('../../../../lite/play/library-mode/'+p,import.meta.url));
const manifest=validateManifest(JSON.parse(read('content-manifest.json')));
const levels=validateLevels(JSON.parse(read(manifest.levels.file)));
test('registered content integrity and bounded local manifest paths',()=>{
 for(const item of [manifest.levels,...manifest.catalogues]){const data=read(item.file);assert.equal(data.length,item.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),item.sha256)}
 const raw=JSON.parse(read('content-manifest.json'));for(const file of ['../private.json','https://other.invalid/catalog.json','//other.invalid/catalog.json','catalog.json?x=1'])assert.throws(()=>validateManifest({...raw,levels:{...raw.levels,file}}));
 assert.throws(()=>validateManifest({...raw,catalogues:[{...raw.catalogues[0],bytes:CONTENT_LIMITS.catalogue+1}]}));
});
test('new data-only level works without changing core code; bad descriptors fail closed',()=>{
 const first=levels[0],annex={...first,key:'new-annex',name:'New Research Annex',palette:first.palette.slice().reverse()};
 const validated=validateLevels({schema:1,levels:[...levels,annex]});assert.equal(validated.length,levels.length+1);
 const layout=makeLayout(validated.at(-1)),prepared=prepareLibrary(annex,layout);assert.ok(prepared.eligible.length>121);
 for(const invalid of [{...annex,size:[1000,30]},{...annex,palette:['bad']},{...annex,racks:[...annex.racks,{x:900,z:0,L:2,axis:'x'}]},{...annex,key:first.key}])assert.throws(()=>validateLevels({schema:1,levels:[first,invalid]}));
});
test('all profiles lower mesh size without deleting individual pickable spines',()=>{
 for(const l of levels){const layout=makeLayout(l),lo=buildStaticMesh(layout,'low'),mid=buildStaticMesh(layout,'medium'),hi=buildStaticMesh(layout,'high');
 assert.ok(lo.byteLength<hi.byteLength*.5);assert.ok(lo.byteLength<mid.byteLength&&mid.byteLength<hi.byteLength);
 const prep=prepareLibrary(l,layout),b=prep.eligible[0];assert.equal(rayBook(layout,[b.approach[0],b.center[1],b.approach[2]],b.normal.map(v=>-v))?.book.uid,b.uid)}
});
test('graphics presets cap render resolution and adapt with hysteresis',()=>{
 assert.equal(resolveProfile('auto',{coarse:true}),'low');assert.equal(resolveProfile('auto',{memory:2}),'low');assert.equal(resolveProfile('auto',{}),'balanced');assert.equal(resolveProfile('high',{coarse:true}),'high');
 for(const p of Object.values(PROFILES)){for(const [w,h,dpr] of [[3840,2160,3],[360,780,3],[100000,100,4]]){const [x,y]=renderSize(w,h,dpr,p,1,2048);assert.ok(x*y<=p.pixels&&x<=2048&&y<=2048&&x>0&&y>0)}const a=new AdaptiveQuality(p);for(let i=0;i<500;i++)a.observe(130,100);assert.equal(a.scale,p.minScale);for(let i=0;i<2000;i++)a.observe(1000/p.fps,4);assert.ok(a.scale>p.minScale&&a.scale<=1)}
});
test('worker payload transfer rehydrates exact navigation and same physical objects',async()=>{
 const level=levels[0],scene=generateScene(level,'low'),nav=scene.prepared.nav;
 const clone=hydrateScene(structuredClone(scene,{transfer:[scene.mesh.buffer,nav.free.buffer,nav.parent.buffer,nav.queue.buffer]}));
 assert.equal(scene.mesh.byteLength,0);assert.ok(clone.mesh.byteLength>0);
 const b=clone.prepared.eligible[0];assert.equal(b,clone.layout.spines[b.uid].book);assert.ok(clone.prepared.nav.path(clone.prepared.start,b.approach).length);
 const catalog=buildCatalog(JSON.parse(read('catalog.json'))),g=new LibraryGame(level,clone.layout,catalog,catalog.challenges[0],11,clone.prepared);
 assert.ok(g.selectedBook);const only=generateScene(level,'medium',true);assert.equal(only.layout,undefined);assert.ok(only.mesh.byteLength>clone.mesh.byteLength);
 const abort=new AbortController();abort.abort();await assert.rejects(createScene(level,'low',abort.signal),{name:'AbortError'});
});
