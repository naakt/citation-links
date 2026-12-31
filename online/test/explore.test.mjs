import test from 'node:test';
import assert from 'node:assert/strict';
import {createExplorer,canExplore} from '../explore.mjs';
import {model,version,initRaces,raceRequest} from '../races.mjs';
import {identities} from '../identity.mjs';
import {shortest} from '../../public-dashboard/play/core.mjs';
test('edition explorer bounds search, one-hop citation directions and BFS route pages',()=>{
  const read=createExplorer(model,version),c=[...model.challenges.values()].find(c=>c.direction==='both');
  const search=read({action:'search',query:'',page:0});assert.ok(search.items.length<=12);
  const paper=read({action:'paper',id:c.start,page:0});assert.ok(paper.items.length<=12);
  for(const edge of paper.edges)assert.ok(model.outgoing.get(edge.from).has(edge.to));
  const path=read({action:'path',start:c.start,end:c.target,direction:'both',segment:0,page:0});
  assert.equal(path.hops,shortest(model,c.start,c.target,'both'));assert.ok(path.path.length<=5);assert.ok(path.items.length<=12);
  for(const edge of path.neighborEdges)assert.ok(model.outgoing.get(edge.from).has(edge.to));
  assert.throws(()=>read({action:'search',query:'x'.repeat(161),page:0}));
  assert.throws(()=>read({action:'path',start:'invalid',end:c.target,direction:'both',segment:0,page:0}));
  assert.throws(()=>read({action:'hubs',direction:'both',minimum:1,page:999999}));
  assert.throws(()=>read({action:'paper',id:c.start,page:0,path:'/etc/passwd'}));
});
test('exploration is unavailable while same anonymous identity races or queues',t=>{
  const {db}=identities(':memory:');t.after(()=>db.close());initRaces(db);
  db.prepare('INSERT INTO players VALUES (?,?,?)').run('guest','hash',9999999999999);
  assert.equal(canExplore(db,'guest',1000,version),true);
  const {race}=raceRequest(db,'guest',{action:'start'},1000);
  assert.equal(canExplore(db,'guest',1000,version),false);
  raceRequest(db,'guest',{action:'quit',id:race.id,sequence:race.sequence},2000);
  raceRequest(db,'guest',{action:'enqueue'},2001);
  assert.equal(canExplore(db,'guest',2001,version),false);
  raceRequest(db,'guest',{action:'dequeue'},2002);assert.equal(canExplore(db,'guest',2002,version),true);
});

import {createApp} from '../server.mjs';
test('explorer HTTP is cookie-authenticated, origin-checked, read-only and unavailable during a race',async t=>{
  const origin='https://game.example.org';
  const app=createApp({file:':memory:',origin});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.address().port+'/online/';
  const post=(path,input,cookie='',from=origin)=>fetch(base+path,{method:'POST',
    headers:{origin:from,cookie,'content-type':'application/json'},body:JSON.stringify(input)});
  const input={action:'search',query:'',page:0};
  assert.equal((await post('explore',input)).status,401);
  const identity=await post('identity',{});
  const cookie=identity.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('explore',input,cookie,'https://other.invalid')).status,403);
  const search=await post('explore',input,cookie);
  assert.equal(search.status,200);assert.equal((await search.json()).version,version);
  const {race}=await post('race',{action:'start'},cookie).then(r=>r.json());
  assert.equal((await post('explore',input,cookie)).status,409);
  const state=await post('race',{action:'state'},cookie).then(r=>r.json());
  assert.equal(state.race.sequence,race.sequence);assert.equal(state.race.hops,race.hops);
  await post('race',{action:'quit',id:race.id,sequence:race.sequence},cookie);
  assert.equal((await post('explore',input,cookie)).status,200);
  assert.equal((await post('explore',{...input,query:'x'.repeat(161)},cookie)).status,400);
});
