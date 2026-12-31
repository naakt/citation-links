import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,current,raceRequest,model} from '../races.mjs';
import {shortest} from '../../public-dashboard/play/core.mjs';

function fixture(t){
  const {db}=identities(':memory:');
  t.after(()=>db.close());
  initRaces(db);
  for(let n=1;n<=9;n++)db.prepare("INSERT INTO players VALUES (?, ?, 9999999999999)").run('user'+n,'hash'+n);
  let now=1000;
  const send=(n,action='state',fields={})=>raceRequest(db,'user'+n,{action,...fields},now);
  return {send,advance:ms=>{now+=ms;},read:n=>current(db,'user'+n,now).race};
}

test('private lobby access, cap, host departure and expiry',t=>{
  const {send,advance}=fixture(t);
  const {code}=send(1,'create').room;
  assert.equal(send(2).room,null);
  assert.throws(()=>send(1,'launch',{code}));
  assert.throws(()=>send(2,'join',{code:'invalid'}));
  for(let n=2;n<=8;n++)send(n,'join',{code});
  assert.throws(()=>send(9,'join',{code}));
  assert.throws(()=>send(2,'launch',{code}));
  assert.throws(()=>send(2,'start'));
  send(1,'leave',{code});
  assert.equal(send(2).room,null);
  send(2,'create');
  advance(900000);
  assert.equal(send(2).room,null);
});

test('one challenge and clock, separate progress, ranked results, timeout and exit',t=>{
  const {send,advance,read}=fixture(t);
  const {code}=send(1,'create').room;
  send(2,'join',{code});
  let {race}=send(1,'launch',{code});
  assert.throws(()=>send(3,'join',{code}));
  assert.throws(()=>send(1,'leave',{code}));
  assert.deepEqual(read(1),read(2));
  assert.notEqual(race.id,send(2).race.id);
  while(race.status==='running'){
    advance(500);
    const target=read(1).challenge.target;
    const destination=race.choices.find(c=>shortest(model,c.id,target,'both')===race.minimum-race.hops-1).id;
    race=send(1,'move',{id:race.id,sequence:race.sequence,destination}).race;
  }
  assert.equal(race.status,'complete');
  const other=send(2);
  assert.equal(other.race.hops,0);
  assert.equal(other.recent.length,0);
  assert.deepEqual(other.room.players[0],{name:'user1',points:race.points,status:'complete',hops:race.hops});
  advance(300000);
  assert.equal(send(1).room.phase,'finished');
  assert.equal(send(2).race.status,'timeout');
  send(1,'leave',{code});
  assert.equal(send(1).recent.length,1);
  send(2,'leave',{code});
  assert.equal(send(2,'start').race.status,'running');
});
