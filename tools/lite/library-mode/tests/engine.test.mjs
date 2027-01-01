import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makeLayout,distance} from '../../../../lite/play/library-mode/levels.mjs';
import {validateLevels} from '../../../../lite/play/library-mode/content.mjs';
const LEVELS=validateLevels(JSON.parse(fs.readFileSync(new URL('../../../../lite/play/library-mode/levels.json',import.meta.url),'utf8')));
import {CAMERAS,buildCatalog,LibraryGame,NavGrid,stackCode,stackName,updateActor,prepareLibrary,GRAPH_LIMITS} from '../../../../lite/play/library-mode/engine.mjs';
import {buildStaticMesh,cameraFrame,cameraRay,rayBook} from '../../../../lite/play/library-mode/renderer.mjs';
const raw=JSON.parse(fs.readFileSync(new URL('../../../../lite/play/library-mode/catalog.json',import.meta.url),'utf8'));
const catalog=buildCatalog(raw),layoutCache=LEVELS.map(makeLayout);
const challenge=catalog.challenges.find(c=>c.direction==='both');
function make(i,seed=8234,c=challenge){return new LibraryGame(LEVELS[i],layoutCache[i],catalog,c,seed)}
function travel(g){if(g.nearBook(g.selectedBook))return;assert.equal(g.walk(),true);for(let n=0;n<9000&&g.auto.length;n++)g.update(1/60);assert.ok(g.nearBook(g.selectedBook),`failed reaching ${g.level.key} ${g.selectedBook?.ri}`)}
test('seven isolated levels, only two perspectives, audited compact catalogue',()=>{assert.ok(LEVELS.length>=7);assert.deepEqual(CAMERAS,['first','third']);assert.equal(catalog.papers.length,121);assert.equal(raw.edges.length,155);assert.equal(catalog.challenges.length,500);assert.ok(LEVELS.every(l=>CAMERAS.includes(l.defaultView)));assert.ok(LEVELS.some(l=>l.key==='cornell')&&LEVELS.some(l=>l.key==='trinity'));assert.equal(new Set(LEVELS.map(l=>l.key)).size,LEVELS.length)});
test('all 500 challenges match stated shortest paths; malformed graphs fail closed',()=>{for(let c of catalog.challenges)assert.equal(catalog.distances(c.start,c.direction)[c.target],c.minHops);assert.throws(()=>buildCatalog({...raw,edges:[...raw.edges,raw.edges[0]]}));assert.throws(()=>buildCatalog({...raw,challenges:[["bad",0,1,"both",999]]}));assert.equal(catalog.search('nonexistent-string',catalog.adj.both[0]).length,0)});
for(let i=0;i<LEVELS.length;i++)test(`${LEVELS[i].key}: all papers placed on unique accessible books; full citation journey`,()=>{let g=make(i);assert.equal(g.slots.size,121);assert.equal(new Set([...g.slots.values()].map(b=>b.uid)).size,121);assert.ok(g.layout.spines.length>800);for(let b of g.slots.values()){assert.ok(g.nav.clear(b.approach[0],b.approach[2]));assert.ok(g.nav.path(g.player.pos,b.approach).length);assert.match(stackCode(b.ri),/^\d{3}\.\d{2}$/)}assert.equal(g.retrieve(g.selectedBook),false);travel(g);assert.equal(g.retrieve(g.selectedBook),true);assert.equal(g.hops,0);let path=catalog.distances(challenge.target,'both');while(!g.done){let next=g.legal().find(i=>path[i]===path[g.current]-1);assert.ok(g.choose(next));travel(g);assert.ok(g.retrieve(g.selectedBook));}assert.equal(g.hops,challenge.minHops);assert.ok(g.done);assert.equal(g.current,challenge.target);});
test('roaming NPCs, reachable contextual hints, deterministic falling decorative books',()=>{let g=make(3,123);const start=g.npcs.map(n=>[...n.pos]);for(let i=0;i<900;i++)g.update(1/60);assert.ok(g.npcs.some((n,i)=>distance(n.pos,start[i])>.5));assert.ok(g.npcs.every(n=>g.nav.clear(n.pos[0],n.pos[2])));let n=g.npcs[0];g.player.pos=n.pos.slice();let clue=g.talk(n);assert.ok(clue.includes(stackCode(g.selectedBook.ri)));assert.ok(clue.includes(stackName(g.selectedBook.ri)));assert.equal(g.hintCount,1);g.nextFall=g.age;g.update(.03);assert.ok(g.falling.length>=1&&g.falling.length<=2);let y=g.falling[0].pos[1];for(let i=0;i<30;i++)g.update(.02);assert.ok(g.falling[0].pos[1]<y);g.effects=false;for(let i=0;i<500;i++)g.update(.02);assert.equal(g.falling.length,0);});
test('walking acceleration/deceleration, collision and frame-rate stability',()=>{let g=make(0,42),a=g.player,start=a.pos.slice();updateActor(a,g.nav,1/60,{x:0,z:-1});assert.ok(a.speed<3.2&&a.speed>0);for(let i=0;i<90;i++)updateActor(a,g.nav,1/60,{x:0,z:-1});assert.ok(distance(start,a.pos)>1);assert.ok(g.nav.clear(a.pos[0],a.pos[2]));for(let i=0;i<180;i++)updateActor(a,g.nav,1/60,{x:1,z:0});assert.ok(g.nav.clear(a.pos[0],a.pos[2]));for(let i=0;i<60;i++)updateActor(a,g.nav,1/60,{x:0,z:0});assert.ok(a.speed<.002);let b=make(0,43).player,c=make(0,44).player;for(let i=0;i<60;i++)updateActor(b,g.nav,1/60,{x:0,z:-1});for(let i=0;i<30;i++)updateActor(c,g.nav,1/30,{x:0,z:-1});assert.ok(distance(b.pos,c.pos)<.12);});
test('static GPU mesh uploads are finite, bounded, and real individual spine ray picks',()=>{for(let i=0;i<LEVELS.length;i++){const layout=layoutCache[i],mesh=buildStaticMesh(layout);assert.equal(mesh.length%21,0);assert.ok(mesh.length>10000&&mesh.byteLength<20*1024*1024);assert.ok(mesh.every(Number.isFinite));let g=make(i),b=g.selectedBook,origin=[b.approach[0],b.center[1],b.approach[2]],dir=b.normal.map(v=>-v),hit=rayBook(layout,origin,dir);assert.equal(hit?.book.uid,b.uid);for(let view of CAMERAS){let cam=cameraFrame(g,view,0,0,1.8);assert.ok(cam.eye.every(Number.isFinite));assert.ok(Math.abs(Math.hypot(...cameraRay(cam,0,0))-1)<1e-6)}}});

test('only a dead end allows physical retracing, including consecutive returns',()=>{
  const graph=buildCatalog({...raw,papers:raw.papers.slice(0,5),
    edges:[[0,1],[1,2],[0,3],[3,4]],challenges:[['trap',0,4,'references',2]]});
  const g=new LibraryGame(LEVELS[2],layoutCache[2],graph,graph.challenges[0],200);
  function collect(i){
    assert.equal(g.selected,i);
    travel(g);
    assert.ok(g.retrieve(g.selectedBook));
  }
  collect(0);
  assert.ok(g.choose(1));collect(1);
  assert.ok(g.choose(2));collect(2);
  assert.ok(g.backtrack());collect(1);
  assert.ok(g.backtrack());collect(0);
  assert.ok(g.choose(3));collect(3);
  assert.equal(g.backtrack(),false);
  assert.ok(g.choose(4));collect(4);
  assert.ok(g.done);
  assert.equal(g.hops,6);
});

test('each entrance has three distinct reachable scholars with shelf-specific clues',()=>{
  for(let i=0;i<LEVELS.length;i++){
    const g=make(i),start=g.player.pos.slice(),hints=new Set();
    assert.equal(g.nearestNPC(),g.npcs[0],g.level.key);
    assert.equal(new Set(g.npcs.map(n=>n.pos.join())).size,3);
    for(const npc of g.npcs){
      assert.ok(g.nav.path(start,npc.pos).length);
      g.player.pos=npc.pos.slice();
      const clue=g.talk(npc);
      assert.ok(clue.includes(stackCode(g.selectedBook.ri)));
      hints.add(clue);
    }
    assert.equal(hints.size,3);
    assert.equal(g.hops,0);
    assert.equal(g.current,null);
  }
});

test('seven layouts survive multiple seeded placements and directed challenge journeys',()=>{for(let i=0;i<LEVELS.length;i++)for(let seed=1;seed<=3;seed++){let c=catalog.challenges[(i*71+seed*37)%catalog.challenges.length],g=make(i,seed*9103,c);assert.ok(g.slots.size===121);travel(g);assert.ok(g.retrieve(g.selectedBook));while(!g.done){let d=catalog.distances(g.current,c.direction)[c.target],next=g.legal().find(n=>catalog.distances(n,c.direction)[c.target]===d-1);assert.ok(g.choose(next));travel(g);assert.ok(g.retrieve(g.selectedBook));}assert.equal(g.hops,c.minHops);assert.equal(g.current,c.target);assert.ok(g.npcs.every(n=>g.nav.clear(n.pos[0],n.pos[2])));}});
test('moving actor, falling-book cap and retained history do not mutate citation graph',()=>{let g=make(5,999);let before=JSON.stringify(catalog.adj);g.nextFall=0;for(let i=0;i<1500;i++)g.update(1/60);assert.ok(g.falling.length<=2);assert.equal(JSON.stringify(catalog.adj),before);assert.equal(g.current,null);assert.equal(g.hops,0);assert.ok(g.npcs.every(n=>g.nav.clear(n.pos[0],n.pos[2])));});

test('large on-demand graph preserves legal physical retrieval and bounded slots across eviction',()=>{
 const level=LEVELS.find(l=>l.key==='prague'),layout=makeLayout(level),prepared=prepareLibrary(level,layout),n=1500;
 const c=buildCatalog({schema:1,source:'fictional synthetic test graph',papers:Array.from({length:n},(_,i)=>['test-'+i,'Mathematics exercise '+i,2026,'Fictional test author']),edges:Array.from({length:n-1},(_,i)=>[i,i+1]),challenges:[['chain',0,n-1,'references',n-1]]});
 const g=new LibraryGame(level,layout,c,c.challenges[0],77,prepared);
 assert.ok(g.assignments.onDemand);assert.ok(g.slots.size<10);const first=g.selectedBook,target=g.slots.get(n-1);
 for(let i=0;i<n;i++){if(i>0)assert.ok(g.choose(i));const b=g.selectedBook;assert.ok(g.nav.clear(b.approach[0],b.approach[2]));g.player.pos=b.approach.slice();assert.ok(g.retrieve(b));assert.ok(g.slots.size<=prepared.eligible.length);assert.equal(g.slots.get(n-1),target);assert.equal(g.slots.get(i),b)}
 assert.ok(g.done);assert.equal(g.hops,n-1);assert.equal(g.visitedSet.size,n);assert.ok(!g.slots.has(0));assert.equal(g.retrieve(first),false);
 assert.equal(new Set([...g.slots.values()].map(b=>b.uid)).size,g.slots.size);
 assert.ok(layout.spines.every(f=>f.book.paperIndex===undefined));assert.ok(c.cacheSize()<=GRAPH_LIMITS.distanceRows);
 const again=new LibraryGame(level,layout,c,c.challenges[0],77,prepared);assert.equal(again.selectedBook.uid,first.uid);assert.equal(again.selectedBook.paperIndex,0);assert.equal(g.slots.get(n-1),target);
});
test('large graph runtime checks selected shortest path and bounds BFS cache',()=>{
 const n=10000,data={schema:1,source:'synthetic maximum nodes',papers:Array.from({length:n},(_,i)=>['x'+i,'Paper '+i,2026,'Test']),edges:Array.from({length:n-1},(_,i)=>[i,i+1]),challenges:[['path',0,n-1,'references',n-1]]};
 const c=buildCatalog(data,{verifyAll:false});assert.equal(c.cacheSize(),0);assert.equal(c.checkChallenge(c.challenges[0]).minHops,n-1);for(let i=0;i<40;i++)c.distances(i,'both');assert.equal(c.cacheSize(),GRAPH_LIMITS.distanceRows);assert.equal(c.search('paper 9999',[9998,9999]).length,1);
 const bad=buildCatalog({...data,challenges:[['bad',0,n-1,'references',2]]},{verifyAll:false});assert.throws(()=>bad.checkChallenge(bad.challenges[0]));
});
test('exact collision rejects thin obstacle between sampled endpoints',()=>{
 const nav=new NavGrid({size:[12,12]},[[0.01,.02,-1,1,1]],.5,.01);
 assert.equal(nav.clearSegment([-.1,0,0],[.1,0,0]),false);assert.equal(nav.clearSegment([-.1,0,2],[.1,0,2]),true);
 assert.ok(nav.path([-1,0,0],[1,0,0]).length>2);
});
