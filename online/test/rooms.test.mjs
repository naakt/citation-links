import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {identities} from '../identity.mjs';
import {initRaces,current,leaderboard,maintain,raceRequest,model} from '../races.mjs';
import {createApp} from '../server.mjs';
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
  const {db,send,advance,read}=fixture(t);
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
  const board=leaderboard(db);
  assert.equal(board.length,1);
  assert.equal(board[0].name,'user1');
  assert.equal(board[0].points,race.points);
  send(1,'leave',{code});
  assert.equal(send(1).recent.length,1);
  send(2,'leave',{code});
  assert.deepEqual(leaderboard(db),board);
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

test('queue count includes live waiters and excludes paired, cancelled and expired leases',t=>{
  const {send,advance}=fixture(t);
  const lobby=()=>send(3,'state',{includeQueueCount:true});
  assert.equal(lobby().queueCount,0);
  assert.equal(Object.hasOwn(send(3),'queueCount'),false);
  assert.equal(send(1,'enqueue').queueCount,1);
  assert.equal(lobby().queueCount,1);
  assert.equal(send(1,'dequeue').queueCount,0);
  send(1,'enqueue');
  advance(20000);
  assert.equal(lobby().queueCount,0);
  send(1,'enqueue');
  const matched=send(2,'enqueue');
  assert.equal(matched.room.kind,'queue');
  assert.equal(Object.hasOwn(matched,'queueCount'),false);
  assert.equal(lobby().queueCount,0);
});

test('abandoned private round expires from launch and maintenance releases room seats',t=>{
  const {db,send,advance}=fixture(t);
  const {code}=send(1,'create').room;
  for(let n=2;n<=6;n++)send(n,'join',{code});
  advance(60000);
  send(1,'launch',{code});
  const started=61000;
  advance(300000);
  assert.equal(send(1).room.phase,'finished');
  advance(599999);
  assert.equal(send(1).room.players.length,6);
  advance(1);
  assert.equal(send(1).room,null);
  maintain(db,started+900000);
  for(const table of ['rooms','members','rematch_ready']){
    assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM players').get().n,9);
});

test('six concurrent HTTP quits finish a private room and six concurrent leaves release it',async t=>{
  const origin='https://game.example.org';
  const directory=mkdtempSync(join(tmpdir(),'citation-room-exits-'));
  const file=join(directory,'state.sqlite');
  const app=createApp({file,origin});
  const stored=new DatabaseSync(file,{readOnly:true});
  t.after(async()=>{
    stored.close();
    await new Promise(resolve=>app.close(resolve));
    rmSync(directory,{recursive:true,force:true});
  });
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+app.address().port+'/online/';
  const post=(path,input,cookie='')=>fetch(base+path,{
    method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(input)
  });
  const guests=await Promise.all(Array.from({length:6},async()=>{
    const res=await post('identity',{});
    assert.equal(res.status,200);
    await res.json();
    return res.headers.get('set-cookie').split(';')[0];
  }));
  async function race(cookie,action,fields={}){
    const res=await post('race',{action,...fields},cookie);
    assert.equal(res.status,200,action);
    return res.json();
  }
  const {room:{code}}=await race(guests[0],'create');
  await Promise.all(guests.slice(1).map(cookie=>race(cookie,'join',{code})));
  await race(guests[0],'launch',{code});
  const states=await Promise.all(guests.map(cookie=>race(cookie,'state')));
  await Promise.all(guests.map((cookie,i)=>{
    const {id,sequence}=states[i].race;
    return race(cookie,'quit',{id,sequence});
  }));
  const finished=await race(guests[0],'state');
  assert.equal(finished.room.phase,'finished');
  assert.equal(finished.room.players.length,6);
  assert.ok(finished.room.players.every(p=>p.status==='quit'));
  await Promise.all(guests.map((cookie,i)=>race(cookie,'ready',{code,id:states[i].race.id,ready:true})));
  assert.equal(stored.prepare('SELECT count(*) AS n FROM rematch_ready').get().n,6);
  const response=await post('identity',{});
  assert.equal(response.status,200);
  const other=response.headers.get('set-cookie').split(';')[0];
  const second=await race(other,'create');
  const unrelated=stored.prepare('SELECT player FROM members WHERE code=?').all(second.room.code);
  assert.equal(unrelated.length,1);
  const names=stored.prepare('SELECT player FROM members WHERE code=?').all(code).map(row=>row.player);
  assert.equal(names.length,6);
  const left=await Promise.all(guests.map(cookie=>race(cookie,'leave',{code})));
  assert.ok(left.every(s=>s.room===null));
  // An empty finished room rejects joins but would still count against the 16-room limit.
  for(const table of ['rooms','members']){
    assert.equal(stored.prepare('SELECT count(*) AS n FROM '+table+' WHERE code=?').get(code).n,0,table);
  }
  for(const table of ['rematch_ready','results']){
    assert.equal(stored.prepare('SELECT count(*) AS n FROM '+table+' WHERE player IN (?,?,?,?,?,?)').get(...names).n,0,table);
  }
  assert.deepEqual(stored.prepare('SELECT player FROM members WHERE code=?').all(second.room.code),unrelated);
  assert.equal((await race(other,'state')).room.code,second.room.code);
  assert.ok(left.every((state,i)=>state.race?.status==='quit' && state.race.id===states[i].race.id));
  const expiredInvite=await post('race',{action:'join',code},guests[0]);
  assert.equal(expiredInvite.status,409);
  const fresh=(await race(guests[0],'create')).room.code;
  await Promise.all(guests.slice(1).map(cookie=>race(cookie,'join',{code:fresh})));
  // In a waiting lobby the host closes the whole room. Later arrivals see 409.
  const closes=await Promise.all(guests.map(cookie=>post('race',{action:'leave',code:fresh},cookie)));
  assert.equal(closes[0].status,200);
  assert.ok(closes.every(res=>res.status===200||res.status===409));
  const idle=await Promise.all(guests.map(cookie=>race(cookie,'state')));
  assert.ok(idle.every(state=>state.room===null));
});

test('unchanged room polls reuse the viewer state while peers, deadlines and rematches advance',t=>{
  const {send,advance}=fixture(t);
  const {code}=send(1,'create').room;
  send(2,'join',{code});
  const {race}=send(1,'launch',{code});
  const since={id:race.id,sequence:race.sequence,status:race.status};
  const poll=()=>send(1,'room-poll',since);
  assert.deepEqual(Object.keys(poll()).sort(),['room','sameRace']);
  const peer=send(2).race;
  send(2,'move',{id:peer.id,sequence:peer.sequence,destination:peer.choices[0].id});
  assert.equal(poll().room.players.find(p=>p.name==='user2').hops,1);
  advance(301000);
  const ended=poll();
  assert.equal(ended.race.status,'timeout');
  assert.equal(ended.room.phase,'finished');
  for(const n of [1,2])send(n,'ready',{code,id:send(n).race.id,ready:true});
  send(1,'rematch',{code,id:race.id});
  assert.notEqual(poll().race.id,race.id);
});

test('switching from the queue is atomic and keeps a committed match or a retried solo',t=>{
  const {send}=fixture(t);
  send(1,'enqueue');
  const solo=send(1,'queue-to-solo');
  assert.equal(solo.waiting,false);
  assert.equal(solo.race.mode,'solo');
  assert.equal(send(1,'queue-to-solo').race.id,solo.race.id);
  send(2,'enqueue');
  const duel=send(3,'enqueue');
  assert.equal(send(2,'queue-to-solo').room.code,duel.room.code);
  assert.throws(()=>send(4,'queue-to-solo'),{status:409});
});
