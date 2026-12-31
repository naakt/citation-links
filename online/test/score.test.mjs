import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,current,raceRequest,model} from '../races.mjs';
import {shortest,racePoints,completedRaceCost} from '../../public-dashboard/play/core.mjs';

test('authoritative clock, owner, legal moves, sequence, one finish and timeout',t=>{
  const {db}=identities(':memory:');
  t.after(()=>db.close());
  initRaces(db);
  for(const name of ['alice','bob'])db.prepare("INSERT INTO players VALUES (?, ?, 9999999999999)").run(name,name);
  let now=1000;
  const send=(input,user='alice')=>raceRequest(db,user,input,now);
  let {race}=send({action:'start'});
  send({action:'start'},'bob');
  const message={action:'move',sequence:0,id:race.id,destination:race.choices[0].id};
  assert.throws(()=>send(message,'bob'));
  assert.throws(()=>send({...message,points:9999}));
  assert.throws(()=>send({...message,destination:'invalid'}));
  while(race.status==='running'){
    now+=1000;
    const goal=current(db,'alice',now).race.challenge.target;
    const hop=race.choices.find(c=>shortest(model,c.id,goal,'both')===race.minimum-race.hops-1);
    const input={...message,sequence:race.sequence,destination:hop.id};
    race=send(input).race;
    assert.throws(()=>send(input));
  }
  assert.equal(race.status,'complete');
  assert.equal(race.points,racePoints(completedRaceCost(current(db,'alice',now).race)));
  assert.equal(send({action:'state'}).recent.length,1);
  now=301000;
  assert.equal(send({action:'state'},'bob').race.status,'timeout');
  assert.equal(send({action:'state'},'bob').recent.length,0);
});

test('server board only shows each guest’s best completed score on current rules',async t=>{
  const {leaderboard,version}=await import('../races.mjs');
  const {COST_VERSION}=await import('../../public-dashboard/play/core.mjs');
  const {db}=identities(':memory:');
  t.after(()=>db.close());
  initRaces(db);
  for(const name of ['alice','bob'])db.prepare('INSERT INTO players VALUES (?,?,?)').run(name,name,9999999999999);
  const insert=db.prepare('INSERT INTO results (id,player,version,formula,challenge,points,hops,elapsed,finished,status) VALUES (?,?,?,?,?,?,?,?,?,?)');
  insert.run('one','alice',version,COST_VERSION,'c',100,2,1000,1,'complete');
  insert.run('two','alice',version,COST_VERSION,'c',200,3,2000,2,'complete');
  insert.run('three','bob',version,COST_VERSION,'c',200,2,1000,3,'complete');
  insert.run('four','bob',version,COST_VERSION,'c',999,2,500,4,'resolved');
  insert.run('five','bob','old',COST_VERSION,'c',999,2,500,5,'complete');
  assert.deepEqual(leaderboard(db).map(r=>[r.name,r.points]),[['bob',200],['alice',200]]);
});

test('retention expires identities and their dependent data, while retaining recent players',async t=>{
  const {maintain}=await import('../races.mjs');
  const {db}=identities(':memory:');
  t.after(()=>db.close());
  initRaces(db);
  db.prepare('INSERT INTO players VALUES (?,?,?)').run('old','hash-old',500);
  db.prepare('INSERT INTO players VALUES (?,?,?)').run('new','hash-new',99999999);
  raceRequest(db,'old',{action:'create'},100);
  raceRequest(db,'new',{action:'join',code:raceRequest(db,'old',{action:'state'},100).room.code},100);
  maintain(db,1000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM players').get().n,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM rooms').get().n,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM members').get().n,0);
});
