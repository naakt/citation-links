import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,current,raceRequest,model} from '../races.mjs';
import {shortest} from '../../shared/play/core.mjs';

function fixture(t){
  const {db}=identities(':memory:');
  t.after(()=>db.close());
  initRaces(db);
  for(let n=1;n<=9;n++)db.prepare("INSERT INTO players VALUES (?, ?, 9999999999999)").run('user'+n,'hash'+n);
  let now=1000;
  const send=(n,action='state',fields={})=>raceRequest(db,'user'+n,{action,...fields},now);
  return {db,send,advance:ms=>{now+=ms;},read:n=>current(db,'user'+n,now).race};
}

test('private lobby access, cap, host departure and expiry',t=>{
  const {send,advance}=fixture(t);
  const {code}=send(1,'create').room;
  assert.equal(send(2).room,null);
  assert.throws(()=>send(1,'launch',{code}));
  assert.throws(()=>send(2,'join',{code:'invalid'}));
  for(let n=2;n<=6;n++)send(n,'join',{code});
  assert.equal(send(1).room.capacity,6);
  assert.throws(()=>send(7,'join',{code}),{status:429,code:'room_full'});
  assert.equal(send(7).room,null);
  assert.equal(send(1).room.players.length,6);
  send(6,'leave',{code});
  assert.equal(send(7,'join',{code}).room.players.length,6);
  assert.throws(()=>send(2,'launch',{code}));
  assert.throws(()=>send(2,'start'));
  send(1,'leave',{code});
  assert.equal(send(2).room,null);
  send(2,'create');
  advance(900000);
  assert.equal(send(2).room,null);
});

test('six can launch and an older oversized lobby must shrink before launch',t=>{
  const {db,send}=fixture(t);
  const {code}=send(1,'create').room;
  for(let n=2;n<=6;n++)send(n,'join',{code});
  db.prepare('INSERT INTO members VALUES (?,?)').run('user7',code);
  assert.throws(()=>send(1,'launch',{code}),{status:409});
  send(7,'leave',{code});
  assert.equal(send(1,'launch',{code}).room.players.length,6);
  for(let n=1;n<=6;n++)assert.equal(send(n).race.status,'running');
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

test('anonymous FIFO queue pairs only opted-in guests with concealed shared start and isolated state',t=>{
  const {send,advance,read}=fixture(t);
  const a=send(1,'enqueue');
  assert.equal(a.waiting,true);
  assert.equal(a.room,null);
  assert.equal(a.race,null);
  assert.equal(send(3).waiting,false);
  assert.throws(()=>send(1,'start'));
  assert.throws(()=>send(1,'create'));
  assert.throws(()=>send(1,'enqueue',{opponent:'user2'}));
  assert.equal(send(1,'enqueue').waiting,true); // idempotent
  const b=send(2,'enqueue');
  assert.equal(b.waiting,false);
  assert.equal(b.room.kind,'queue');
  assert.equal(b.room.host,null);
  assert.equal(b.race.status,'starting');
  assert.equal(b.race.choices,undefined);
  assert.equal(b.race.destination,undefined);
  const first=send(1,'queue-pulse');
  assert.equal(first.room.code,b.room.code);
  assert.equal(first.race.startsIn,b.race.startsIn);
  assert.deepEqual(read(1),read(2));
  assert.throws(()=>send(3,'join',{code:b.room.code}));
  assert.throws(()=>send(2,'launch',{code:b.room.code}));
  assert.throws(()=>send(2,'move',{id:b.race.id,sequence:0,destination:'invalid'}));
  assert.equal(send(1,'dequeue').room.code,b.room.code); // raced before cancel arrived
  assert.equal(send(3).room,null);
  advance(5000);
  assert.equal(send(1).race.status,'running');
  assert.equal(send(1).race.destination,send(2).race.destination);
  assert.equal(send(1).race.remaining,300000);
  const one=send(1).race;
  send(1,'move',{id:one.id,sequence:one.sequence,destination:one.choices[0].id});
  assert.equal(send(2).race.hops,0);
  assert.equal(send(1).race.hops,1);
});
test('queue lease, explicit cancel, reconnect and private-room exclusivity',t=>{
  const {send,advance}=fixture(t);
  send(1,'enqueue');
  advance(15000);
  assert.equal(send(1,'queue-pulse').waiting,true);
  advance(15000);
  assert.equal(send(1).waiting,true);
  assert.equal(send(1,'dequeue').waiting,false);
  send(2,'enqueue');
  advance(20001);
  assert.equal(send(2).waiting,false);
  assert.equal(send(2,'queue-pulse').waiting,false); // pulse never creates a new entry
  assert.equal(send(3,'enqueue').waiting,true);
  assert.equal(send(3).room,null);
  const room=send(4,'create').room;
  assert.throws(()=>send(4,'enqueue'));
  assert.throws(()=>send(3,'join',{code:room.code}));
  assert.equal(send(5,'enqueue').room.kind,'queue');
  assert.equal(send(2).room,null);
});

test('private rematches require current-round consent and keep only ready players',t=>{
  const {send}=fixture(t);
  const {code}=send(1,'create').room;
  for(const n of [2,3])send(n,'join',{code});
  send(1,'launch',{code});
  const rounds=[null,...[1,2,3].map(n=>send(n).race.id)];
  const ready=(n,value)=>send(n,'ready',{code,id:rounds[n],ready:value});
  const replay=n=>send(n,'rematch',{code,id:rounds[n]});
  assert.throws(()=>ready(1,true));
  for(const n of [1,2,3])send(n,'quit',{id:rounds[n],sequence:0});
  ready(2,true);ready(2,true);
  assert.throws(()=>replay(1));
  ready(1,true);ready(3,true);ready(3,false);
  assert.throws(()=>replay(2));
  assert.deepEqual(send(1).room.ready,['user1','user2']);
  const next=replay(1);
  assert.equal(next.room.code,code);
  assert.equal(next.room.phase,'racing');
  assert.equal(next.room.players.length,2);
  assert.notEqual(next.race.id,rounds[1]);
  assert.equal(send(3).room,null);
  assert.equal(send(3).race.id,rounds[3]);
  assert.throws(()=>replay(1));
  for(const n of [1,2])send(n,'quit',{id:send(n).race.id,sequence:0});
  assert.throws(()=>ready(2,true));
  assert.deepEqual(send(2).room.ready,[]);
  send(1,'leave',{code});
  assert.equal(send(2).room.host,'user2');
});
