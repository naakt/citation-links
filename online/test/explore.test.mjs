import test from 'node:test';
import assert from 'node:assert/strict';
import {createExplorer,blockingActivity} from '../explore.mjs';
import {model,version,initRaces,raceRequest,currentActivity} from '../races.mjs';
import {identities} from '../identity.mjs';
import {shortest} from '../../shared/play/core.mjs';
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
  assert.equal(blockingActivity(db,'guest',1000,version),null);
  const {race}=raceRequest(db,'guest',{action:'start'},1000);
  assert.equal(blockingActivity(db,'guest',1000,version),'solo');
  raceRequest(db,'guest',{action:'quit',id:race.id,sequence:race.sequence},2000);
  raceRequest(db,'guest',{action:'enqueue'},2001);
  assert.equal(blockingActivity(db,'guest',2001,version),'multiplayer');
  raceRequest(db,'guest',{action:'dequeue'},2002);assert.equal(blockingActivity(db,'guest',2002,version),null);
  const {room}=raceRequest(db,'guest',{action:'create'},2003);
  assert.equal(blockingActivity(db,'guest',2003,version),'multiplayer');
  assert.equal(blockingActivity(db,'other',2003,version),null);
  raceRequest(db,'guest',{action:'leave',code:room.code},2004);
  assert.equal(blockingActivity(db,'guest',2004,version),null);
  const daily=raceRequest(db,'guest',{action:'daily'},2005).race;
  assert.equal(currentActivity(db,'guest',2005).mode,'solo');
  assert.equal(blockingActivity(db,'guest',2005,version),currentActivity(db,'guest',2005).mode);
  raceRequest(db,'guest',{action:'quit',id:daily.id,sequence:daily.sequence},2006);
  const settings={duration:300,maxHops:model.papers.size,modifier:'standard',challenge:null,
    targetHint:true,linkHints:true,predictedHops:null};
  const custom=raceRequest(db,'guest',{action:'start',settings},2007).race;
  assert.equal(blockingActivity(db,'guest',2007,version),'custom');
  // Older custom races can have a ranked flag without an explicit mode.
  db.prepare("UPDATE races SET state=json_remove(state,'$.mode') WHERE player=?").run('guest');
  assert.equal(blockingActivity(db,'guest',2007,version),'custom');
  assert.equal(blockingActivity(db,'guest',2007,version),currentActivity(db,'guest',2007).mode);
  const deadline=2007+custom.duration*1000;
  assert.equal(blockingActivity(db,'guest',deadline,version),null);
  db.prepare('INSERT INTO players VALUES (?,?,?)').run('peer','peer-hash',9999999999999);
  const {room:rematchRoom}=raceRequest(db,'peer',{action:'create'},deadline+1);
  raceRequest(db,'guest',{action:'join',code:rematchRoom.code},deadline+2);
  raceRequest(db,'peer',{action:'launch',code:rematchRoom.code},deadline+3);
  for(const name of ['peer','guest']){
    const {race}=raceRequest(db,name,{action:'state'},deadline+6000);
    raceRequest(db,name,{action:'quit',id:race.id,sequence:race.sequence},deadline+6001);
  }
  assert.equal(raceRequest(db,'guest',{action:'state'},deadline+6002).room.phase,'finished');
  assert.equal(currentActivity(db,'guest',deadline+6002).mode,'multiplayer');
  assert.equal(blockingActivity(db,'guest',deadline+6002,version),currentActivity(db,'guest',deadline+6002).mode);
  for(const name of ['guest','peer'])raceRequest(db,name,{action:'leave',code:rematchRoom.code},deadline+6003);
  raceRequest(db,'guest',{action:'enqueue'},deadline+6004);
  raceRequest(db,'peer',{action:'enqueue'},deadline+6005);
  assert.equal(blockingActivity(db,'guest',deadline+6006,version),'multiplayer');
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
  const blocked=await post('explore',input,cookie);
  assert.equal(blocked.status,409);
  assert.deepEqual(await blocked.json(),{error:409,mode:'solo'});
  const state=await post('race',{action:'state'},cookie).then(r=>r.json());
  assert.equal(state.race.sequence,race.sequence);assert.equal(state.race.hops,race.hops);
  await post('race',{action:'quit',id:race.id,sequence:race.sequence},cookie);
  assert.equal((await post('explore',input,cookie)).status,200);
  assert.equal((await post('explore',{...input,query:'x'.repeat(161)},cookie)).status,400);
});
