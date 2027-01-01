import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {model} from '../races.mjs';
import {shortest} from '../../shared/play/core.mjs';

test('anonymous cookie identity, origin, no chosen name, and isolation',async t=>{
  const origin='https://game.example.org';
  const app=createApp({file:':memory:',origin});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.address().port+'/online/';
  const post=(path,input={},cookie='',from=origin)=>fetch(base+path,{method:'POST',
    headers:{origin:from,cookie,'content-type':'application/json'},body:JSON.stringify(input)});
  const me=cookie=>fetch(base+'me',{headers:{cookie}}).then(r=>r.json());
  assert.equal((await me('')).player,null);
  assert.equal((await post('identity',{},'','https://other.invalid')).status,403);
  assert.equal((await post('identity',{},'','null')).status,403);
  assert.equal((await post('identity',{name:'chosen'})).status,400);
  assert.equal((await post('race',{action:'start'})).status,401);
  assert.equal((await post('account',{action:'register'})).status,401);
  const a=await post('identity');
  assert.equal(a.status,200);
  const cookie=a.headers.get('set-cookie');
  assert.match(cookie,/^__Host-race-guest=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000$/);
  const first=cookie.split(';')[0];
  const {player}=await a.json();
  assert.match(player,/^[A-Z][a-z]+-[a-f0-9]{12}$/);
  assert.equal((await me(first)).player,player);
  assert.equal((await post('identity',{},first).then(r=>r.json())).player,player);
  const b=await post('identity');
  const second=b.headers.get('set-cookie').split(';')[0];
  assert.notEqual((await b.json()).player,player);
  assert.equal((await me(first.slice(0,-1)+(first.endsWith('A')?'B':'A'))).player,null);
  const {race}=await post('race',{action:'start'},first).then(r=>r.json());
  assert.equal((await post('race',{action:'move',id:race.id,sequence:0,destination:race.choices[0].id},second)).status,409);
  assert.equal((await fetch(base+'recent-scores')).status,401);
  const recent=cookie=>fetch(base+'recent-scores',{headers:{cookie}}).then(r=>r.json());
  assert.deepEqual(await fetch(base+'leaderboard',{headers:{cookie:first}}).then(r=>r.json()),[]);
  let state={race};
  while(state.race.status==='running'){
    const {choices,targetId,minimum,hops,id,sequence}=state.race;
    const next=choices.find(c=>shortest(model,c.id,targetId,'both')===minimum-hops-1);
    state=await post('race',{action:'move',id,sequence,destination:next.id},first).then(r=>r.json());
  }
  assert.equal(state.race.status,'complete');
  assert.equal(state.recent.length,1);
  assert.deepEqual(await recent(first),state.recent);
  assert.deepEqual(await recent(second),[]);
  assert.equal((await fetch(base+'leaderboard')).status,401);
});

test('two server-assigned cookies join the queue, while outsiders cannot inspect or join the match',async t=>{
  const origin='https://game.example.org';
  const app=createApp({file:':memory:',origin});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.address().port+'/online/';
  const post=(path,input={},cookie='')=>fetch(base+path,{method:'POST',
    headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(input)});
  const client=async()=>{
    const r=await post('identity');
    assert.equal(r.status,200);
    const cookie=r.headers.get('set-cookie').split(';')[0];
    const {player}=await r.json();
    return {player,send:(action,fields={})=>post('race',{action,...fields},cookie)};
  };
  const [a,b,c]=await Promise.all([client(),client(),client()]);
  assert.equal((await a.send('enqueue').then(r=>r.json())).waiting,true);
  const match=await b.send('enqueue').then(r=>r.json());
  assert.equal(match.room.kind,'queue');
  assert.equal(match.race.status,'starting');
  assert.equal(match.race.current,undefined);
  assert.deepEqual(match.room.players.map(p=>p.name).sort(),[a.player,b.player].sort());
  assert.equal((await c.send('state').then(r=>r.json())).room,null);
  assert.equal((await c.send('join',{code:match.room.code})).status,409);
  assert.equal((await a.send('state').then(r=>r.json())).room.code,match.room.code);
});
