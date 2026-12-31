import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';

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
  assert.deepEqual(await fetch(base+'leaderboard').then(r=>r.json()),[]);
});
