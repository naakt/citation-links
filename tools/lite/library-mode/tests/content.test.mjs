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

test('native edge smoothing falls back cleanly and keeps camera buffers discardable',async()=>{
 const {gameContext,filterAtlas}=await import('../../../../lite/play/library-mode/graphics.mjs');
 for(const available of [true,false]){
   const attempts=[],gl={};
   const canvas={getContext(kind,options){
     assert.equal(kind,'webgl');
     assert.equal(options.preserveDrawingBuffer,false);
     assert.equal(options.alpha,false);
     attempts.push(options.antialias);
     return options.antialias&&!available?null:gl;
   }};
   assert.equal(gameContext(canvas),gl);
   assert.deepEqual(attempts,available?[true]:[true,false]);
 }
 const calls=[];
 filterAtlas({TEXTURE_2D:1,TEXTURE_MIN_FILTER:2,LINEAR_MIPMAP_LINEAR:3,
   generateMipmap:t=>calls.push([t]),texParameteri:(...args)=>calls.push(args)});
 assert.deepEqual(calls.slice(0,2),[[1],[1,2,3]]);
});

test('adaptive resolution reduces work on displays already above the pixel budget',()=>{
 for(const profile of Object.values(PROFILES)){
   const size=scale=>renderSize(3840,2160,3,profile,scale);
   const full=size(1),a=new AdaptiveQuality(profile);
   for(let i=0;i<48;i++)a.observe(70,4);
   const slow=size(a.scale);
   assert.ok(slow[0]<full[0]&&slow[1]<full[1]);
   assert.ok(full[0]*full[1]<=profile.pixels);
   assert.ok(Math.abs(slow[0]/slow[1]-16/9)<.01);
 }
});

test('edge smoothing responds to sustained stalls and degrades safely on allocation failure',async()=>{
 const {EdgeFilter}=await import('../../../../lite/play/library-mode/graphics.mjs');
 const a=new AdaptiveQuality(PROFILES.balanced);
 a.observe(90,1);
 for(let i=0;i<90;i++)a.observe(16,3);
 assert.equal(a.useEdgeFilter,false);
 for(let i=0;i<32;i++)a.observe(65,3);
 assert.equal(a.useEdgeFilter,true);
 for(let i=0;i<300;i++)a.observe(16,3);
 assert.equal(a.useEdgeFilter,true);
 let attempts=0,restored=false;
 const filter=new EdgeFilter({bindFramebuffer:(_,f)=>{restored=f===null}},()=>{attempts++;throw Error('Unsupported')});
 assert.equal(filter.begin(400,200),false);
 assert.equal(filter.begin(400,200),false);
 assert.ok(restored);
 assert.equal(attempts,1);
});
