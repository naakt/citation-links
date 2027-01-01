import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {forgetPlayer,initRaces,maintain,raceRequest} from '../races.mjs';
import {createApp} from '../server.mjs';
test('guest deletion is scoped and leaves unrelated guest intact',t=>{
  const {db}=identities(':memory:');t.after(()=>db.close());initRaces(db);
  for(const name of ['a','b']){db.prepare('INSERT INTO players VALUES (?,?,?)').run(name,'hash-'+name,9999999999999);raceRequest(db,name,{action:'start'},1000);}
  forgetPlayer(db,'a');
  assert.equal(db.prepare('SELECT count(*) n FROM players WHERE name=?').get('a').n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM races WHERE player=?').get('a').n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM races WHERE player=?').get('b').n,1);
  assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined);
});
test('deletion endpoint requires cookie, exact same origin and empty body, clears only current identity',async t=>{
  const origin='https://game.example.org',app=createApp({file:':memory:',origin,privacyContact:'https://game.example.org/contact'});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.address().port+'/online/';
  const post=(path,input,cookie='',from=origin)=>fetch(base+path,{method:'POST',headers:{origin:from,cookie,'content-type':'application/json'},body:JSON.stringify(input)});
  assert.equal((await post('forget',{})).status,401);
  const a=await post('identity',{}),b=await post('identity',{}),cookie=a.headers.get('set-cookie').split(';')[0],other=b.headers.get('set-cookie').split(';')[0];
  const info=await fetch(base+'privacy-info').then(r=>r.json());assert.equal(info.contact,'https://game.example.org/contact');
  assert.equal((await post('forget',{},cookie,'https://other.invalid')).status,403);
  assert.equal((await post('forget',{player:'b'},cookie)).status,400);
  const deleted=await post('forget',{},cookie);
  assert.equal(deleted.status,200);assert.match(deleted.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await fetch(base+'me',{headers:{cookie}}).then(r=>r.json())).player,null);
  assert.ok((await fetch(base+'me',{headers:{cookie:other}}).then(r=>r.json())).player);
});

for(const removal of ['delete','expire']){
  test('last anonymous duel member releases its room on identity '+removal,t=>{
    const {db}=identities(':memory:');
    t.after(()=>db.close());
    initRaces(db);
    const now=1000;
    for(const name of ['first','second','host']){
      db.prepare('INSERT INTO players VALUES (?,?,?)').run(name,'hash-'+name,now+100000);
    }
    const send=(player,action)=>raceRequest(db,player,{action},now);
    const privateCode=send('host','create').room.code;
    send('first','enqueue');
    const duelCode=send('second','enqueue').room.code;
    function remove(player){
      if(removal==='delete')forgetPlayer(db,player);
      else{
        db.prepare('UPDATE players SET expires=? WHERE name=?').run(now,player);
        maintain(db,now);
      }
    }
    remove('first');
    const remaining=send('second','state').room;
    assert.equal(remaining.code,duelCode);
    assert.deepEqual(remaining.players.map(p=>p.name),['second']);
    remove('second');
    assert.equal(db.prepare('SELECT code FROM rooms WHERE code=?').get(duelCode),undefined);
    assert.equal(send('host','state').room.code,privateCode);
    assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined);
  });
}
