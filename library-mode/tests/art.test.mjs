import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {bookArt,decorativeTitle,CLASSICS,FICTIONALS,BINDINGS,ORNAMENTS,CHARACTER_STYLES} from '../art-data.mjs';
import {spineUV,ATLAS_COLS,ATLAS_ROWS,CELL_H,CELL_W} from '../art-textures.mjs';
import {characterModel,characterVertexCount,characterDetail,writeCharacter,writeTome} from '../character-art.mjs';
import {buildSpineArtMesh} from '../renderer.mjs';
import {validateLevels} from '../content.mjs';
import {makeLayout} from '../levels.mjs';
import {buildCatalog,LibraryGame} from '../engine.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url)));
test('48 stable original bindings, bounded UVs and explicit decorative provenance',()=>{
 const styles=new Set(),titles=new Set();for(let i=0;i<5000;i++){const a=bookArt(i),b=decorativeTitle(i),uv=spineUV(i);assert.deepEqual(a,bookArt(i));assert.deepEqual(b,decorativeTitle(i));styles.add(a.index);titles.add(b.title);assert.ok(a.index>=0&&a.index<ATLAS_COLS*ATLAS_ROWS);assert.ok(uv.flat().every(x=>x>0&&x<1));assert.ok(b.kind==='classic'?CLASSICS.some(c=>c.title===b.title):FICTIONALS.includes(b.title))}
 assert.equal(styles.size,BINDINGS.length*ORNAMENTS.length);assert.equal(titles.size,CLASSICS.length+FICTIONALS.length);assert.equal(ATLAS_COLS*CELL_W*ATLAS_ROWS*CELL_H*4,1572864);
});
test('all seven rooms have one bounded atlas mesh, identical pickable slots, and decorative-only works',()=>{
 const levels=validateLevels(read('levels.json')),catalog=buildCatalog(read('catalog.json'));for(const l of levels){const layout=makeLayout(l),uv=buildSpineArtMesh(layout);assert.equal(uv.byteLength,layout.spines.length*120);assert.ok(uv.every(Number.isFinite));const g=new LibraryGame(l,layout,catalog,catalog.challenges[0],219);const decorative=layout.spines.find(f=>g.bookAtUid(f.book.uid).paperIndex===undefined).book;assert.equal(g.bookAtUid(decorative.uid),decorative);assert.equal(g.retrieve(decorative),false);assert.equal(g.current,null);assert.ok(g.selectedBook.title);assert.equal(catalog.papers[g.selectedBook.paperIndex].title,catalog.papers[g.challenge.start].title);assert.ok(layout.spines.some(f=>f.book.kind==='classic'))}
});
test('four actor archetypes use cached finite meshes with bounded distance LOD and real movement',()=>{
 assert.equal(CHARACTER_STYLES.length,4);for(let r=0;r<4;r++){let previous=0;for(const [detail,cap] of [['low',1650],['medium',3800],['high',5000]]){const m=characterModel(r,detail),n=characterVertexCount(r,detail);assert.equal(m,characterModel(r,detail));assert.ok(n>previous&&n<=cap);previous=n;const a={pos:[0,0,0],yaw:0,phase:1.75,speed:1.3},idle=[],walking=[];writeCharacter(idle,{...a,speed:0},r,detail);writeCharacter(walking,a,r,detail);assert.equal(walking.length,n*7);assert.ok(walking.every(Number.isFinite));assert.notDeepEqual(walking,idle);assert.ok(walking.filter((_,i)=>i%7===1).every(y=>y>-.13&&y<1.95))}}
 assert.equal(characterDetail('low',1),'low');assert.equal(characterDetail('high',5),'high');assert.equal(characterDetail('high',9),'medium');assert.equal(characterDetail('high',21),'low');assert.equal(characterDetail('medium',1),'medium');
});
test('falling tome components share a finite rigid transform at all qualities',()=>{
 for(const detail of ['low','medium','high']){const a=[],b=[];writeTome(a,{id:5,pos:[1,2,3],rot:0},detail);writeTome(b,{id:5,pos:[1,2,3],rot:1.4},detail);assert.equal(a.length,b.length);assert.ok(a.length<=600*7);assert.ok(b.every(Number.isFinite));assert.notDeepEqual(a,b);for(let i=0;i<a.length;i+=7){assert.ok(Math.abs(Math.hypot(a[i]-1,a[i+1]-2,a[i+2]-3)-Math.hypot(b[i]-1,b[i+1]-2,b[i+2]-3))<1e-6)}}
});
