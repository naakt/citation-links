import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {bookArt,decorativeTitle,CLASSICS,FICTIONALS,BINDINGS,ORNAMENTS,CHARACTER_STYLES} from '../../../../lite/play/library-mode/art-data.mjs';
import {SPINE_SIZE,spineUV,ATLAS_COLS,ATLAS_ROWS,CELL_H,CELL_W} from '../../../../lite/play/library-mode/art-textures.mjs';
import {playerModel,characterDetail,writePlayer,writeTome} from '../../../../lite/play/library-mode/character-art.mjs';
import {buildScholar,STRIDE,JOINTS} from '../../../../lite/play/library-mode/scholars.mjs';
import {poseScholar} from '../../../../lite/play/library-mode/scholar-motion.mjs';
import {buildSpineArtMesh} from '../../../../lite/play/library-mode/renderer.mjs';
import {validateLevels} from '../../../../lite/play/library-mode/content.mjs';
import {makeLayout} from '../../../../lite/play/library-mode/levels.mjs';
import {buildCatalog,LibraryGame,stackCode} from '../../../../lite/play/library-mode/engine.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL('../../../../lite/play/library-mode/'+p,import.meta.url)));
test('48 stable original bindings, bounded UVs and explicit decorative provenance',()=>{
 const styles=new Set(),titles=new Set();for(let i=0;i<5000;i++){const a=bookArt(i),b=decorativeTitle(i),uv=spineUV(i);assert.deepEqual(a,bookArt(i));assert.deepEqual(b,decorativeTitle(i));styles.add(a.index);titles.add(b.title);assert.ok(a.index>=0&&a.index<ATLAS_COLS*ATLAS_ROWS);assert.ok(uv.flat().every(x=>x>0&&x<1));assert.ok(b.kind==='classic'?CLASSICS.some(c=>c.title===b.title):FICTIONALS.includes(b.title))}
 assert.equal(styles.size,BINDINGS.length*ORNAMENTS.length);assert.equal(titles.size,CLASSICS.length+FICTIONALS.length);assert.equal(SPINE_SIZE,512);assert.ok(SPINE_SIZE**2*4/3<ATLAS_COLS*CELL_W*ATLAS_ROWS*CELL_H);
});
test('all seven rooms have one bounded atlas mesh, identical pickable slots, and decorative-only works',()=>{
 const levels=validateLevels(read('levels.json')),catalog=buildCatalog(read('catalog.json'));for(const l of levels){const layout=makeLayout(l),uv=buildSpineArtMesh(layout);assert.equal(uv.byteLength,layout.spines.length*120);assert.ok(uv.every(Number.isFinite));const g=new LibraryGame(l,layout,catalog,catalog.challenges[0],219);const decorative=layout.spines.find(f=>g.bookAtUid(f.book.uid).paperIndex===undefined).book;assert.equal(g.bookAtUid(decorative.uid),decorative);assert.equal(g.retrieve(decorative),false);assert.equal(g.current,null);assert.ok(g.selectedBook.title);assert.equal(catalog.papers[g.selectedBook.paperIndex].title,catalog.papers[g.challenge.start].title);assert.ok(layout.spines.some(f=>f.book.kind==='classic'))}
});
test('player mesh stays cached and animated; all three colours and detail ranges survive',()=>{
 assert.deepEqual(CHARACTER_STYLES.map(s=>s.coat),['#783c43','#424c68','#4e6653','#52636b']);
 const actor={pos:[0,0,0],yaw:0,phase:1.75,speed:1.3};
 for(const [d,cap] of [['low',1650],['medium',3800],['high',5000]]){
   const model=playerModel(d),idle=[],walking=[];
   assert.equal(model,playerModel(d));writePlayer(idle,{...actor,speed:0},d);writePlayer(walking,actor,d);
   assert.ok(walking.length/7<=cap&&walking.every(Number.isFinite));assert.notDeepEqual(walking,idle);
 }
 assert.equal(characterDetail('low',1),'low');assert.equal(characterDetail('high',5),'high');assert.equal(characterDetail('high',9),'medium');assert.equal(characterDetail('high',21),'low');assert.equal(characterDetail('medium',1),'medium');
});
test('all nine indexed scholar models have smooth unit normals, valid joints and bounded geometry',()=>{
 for(let role=0;role<3;role++){
   let previous=0;
   for(const [detail,cap,triangles] of [['low',1650,2600],['medium',3800,6000],['high',5000,8500]]){
     const {vertices:v,indices:e}=buildScholar(role,detail),n=v.length/STRIDE;
     assert.ok(n>previous&&n<=cap);previous=n;
     assert.ok(v.every(Number.isFinite));assert.ok(e instanceof Uint16Array&&e.every(k=>k<n));
     assert.ok(e.length%3===0&&e.length/3<=triangles);
     const used=new Set();
     for(let k=0;k<v.length;k+=STRIDE){
       assert.ok(Math.abs(Math.hypot(v[k+3],v[k+4],v[k+5])-1)<.0001);
       assert.ok(v[k+1]>=0&&v[k+1]<1.95);
       for(const bone of [v[k+9],v[k+10]]){
         assert.ok(Number.isInteger(bone)&&bone>=0&&bone<JOINTS);used.add(bone);
       }
       assert.ok(v[k+11]>=0&&v[k+11]<=1);
     }
     assert.equal(used.size,JOINTS);
   }
 }
});
test('walking, idle, blink, hint nod and reduced-motion poses use a fixed joint palette',()=>{
 for(let role=0;role<3;role++){
   const actor={role,pos:[.34,0,-1.7],yaw:1.3,phase:0,speed:0};
   const pose=(t,opts={},reduced=false)=>poseScholar(new Float32Array(JOINTS*16),{...actor,...opts},t,reduced);
   const still=pose(0),walk=pose(0,{phase:1.3,speed:1.35}),nod=pose(.4,{hintAt:0});
   assert.notDeepEqual(still,pose(2));assert.notDeepEqual(walk,still);
   assert.notDeepEqual(nod.slice(16,32),pose(.4).slice(16,32));
   assert.deepEqual(pose(0,{},true),pose(3,{hintAt:2.6},true));
   const blink=pose((4.1+role*.45)*2+.104-role*1.73-1.23);
   assert.ok(Math.hypot(...blink.slice(37,40))<.06);
   for(let i=0;i<32;i++){
     const p=pose(i/32,{phase:i*Math.PI/16,speed:1.35});
     assert.ok(p.every(Number.isFinite));assert.deepEqual(p.slice(-16),still.slice(-16));
   }
 }
});
test('hint turns take the short arc and end facing the reader, without changing the stack clue',()=>{
 const level=validateLevels(read('levels.json'))[0],catalog=buildCatalog(read('catalog.json'));
 const g=new LibraryGame(level,makeLayout(level),catalog,catalog.challenges[0],42);
 const npc=g.npcs[0];
 const next=g.reachable.map(k=>g.nav.coord(k)).find(p=>Math.hypot(p[0]-npc.pos[0],p[2]-npc.pos[2])<2&&Math.hypot(p[0]-npc.pos[0],p[2]-npc.pos[2])>.5&&g.nav.clearSegment(p,npc.pos));
 assert.ok(next);g.player.pos=next;
 const target=Math.atan2(next[0]-npc.pos[0],npc.pos[2]-next[2]);
 npc.yaw=target+1;
 assert.ok(g.talk(npc).includes(stackCode(g.selectedBook.ri)));assert.equal(npc.hintAt,g.age);
 g.update(.01);assert.ok(npc.yaw>target&&npc.yaw<target+1);
 for(let i=0;i<90;i++)g.update(.01);
 assert.ok(Math.abs(npc.yaw-target)<.001);assert.equal(g.hintCount,1);
});
test('falling tome components share a finite rigid transform at all qualities',()=>{
 for(const detail of ['low','medium','high']){const a=[],b=[];writeTome(a,{id:5,pos:[1,2,3],rot:0},detail);writeTome(b,{id:5,pos:[1,2,3],rot:1.4},detail);assert.equal(a.length,b.length);assert.ok(a.length<=600*7);assert.ok(b.every(Number.isFinite));assert.notDeepEqual(a,b);for(let i=0;i<a.length;i+=7){assert.ok(Math.abs(Math.hypot(a[i]-1,a[i+1]-2,a[i+2]-3)-Math.hypot(b[i]-1,b[i+1]-2,b[i+2]-3))<1e-6)}}
});

test('all profiles retain the embroidered cloth and enchanted stones, with a steady reduced-motion light',async()=>{
  const {JEWEL,VESTMENT,MANTLE,BINDING}=await import('../../../../lite/play/library-mode/scholars.mjs');
  const {spellLight}=await import('../../../../lite/play/library-mode/scholar-motion.mjs');
  for(const role of [0,1,2]){
    for(const detail of ['low','medium','high']){
      const {vertices}=buildScholar(role,detail);
      const materials=new Set();
      for(let i=12;i<vertices.length;i+=STRIDE)materials.add(vertices[i]);
      for(const tag of [JEWEL,VESTMENT,MANTLE])assert.ok(materials.has(tag));
      assert.equal(materials.has(BINDING),role>0);
    }
    const actor={role,hintAt:1};
    assert.ok(spellLight(actor,1.8,false)>spellLight(actor,0,false));
    assert.equal(spellLight(actor,1.8,true),spellLight(actor,0,true));
  }
});

test('dust has one bounded, reproducible seed buffer and tracks every room’s lamp rows',async()=>{
  const {dustSeeds,DUST_COUNTS}=await import('../../../../lite/play/library-mode/dust.mjs');
  const {pendantRows}=await import('../../../../lite/play/library-mode/levels.mjs');
  const dust=dustSeeds();
  assert.ok(dust.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  assert.deepEqual(dustSeeds(),dust);
  assert.equal(dust.length,DUST_COUNTS.high*7);
  assert.ok(dust.byteLength<=64*1024);
  assert.ok(DUST_COUNTS.low<DUST_COUNTS.medium&&DUST_COUNTS.medium<DUST_COUNTS.high);
  for(const level of validateLevels(read('levels.json'))){
    const {first,spacing,lastIndex,side,y}=pendantRows(level);
    assert.ok(first> -level.size[1]/2&&lastIndex>=0);
    assert.ok(first+lastIndex*spacing<level.size[1]/2-2);
    assert.ok(first+(lastIndex+1)*spacing>=level.size[1]/2-2);
    assert.equal(side,level.style==='double'?6:0);
    assert.ok(y>0&&y<level.height);
  }
});
