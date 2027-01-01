import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,activeRaceCountSQL,raceRequest,version} from '../races.mjs';

test('upgrade indexes running races by edition and releases a slot exactly at the deadline',t=>{
  const {db}=identities(':memory:');
  t.after(()=>db.close());
  initRaces(db);
  db.exec('DROP INDEX race_deadlines');
  const player=db.prepare('INSERT INTO players VALUES(?,?,?)');
  const add=db.prepare('INSERT INTO races VALUES(?,?,?,?,?)');
  for(let i=0;i<67;i++){
    const name='fixture'+i;
    player.run(name,name,9999999999);
    const status=i===65?'complete':'running';
    const deadline=i===0?100:i===66?99:200;
    add.run(name,name,i===64?'previous':version,0,JSON.stringify({status,deadline}));
  }
  player.run('waiting','waiting',9999999999);
  initRaces(db);
  initRaces(db);
  const plan=db.prepare('EXPLAIN QUERY PLAN '+activeRaceCountSQL).all(version,99);
  assert.ok(plan.some(row=>/SEARCH .*race_deadlines/.test(row.detail)));
  const count=db.prepare(activeRaceCountSQL);
  assert.equal(count.get(version,99).n,64);
  assert.throws(()=>raceRequest(db,'waiting',{action:'daily'},99),{status:503});
  assert.equal(count.get(version,100).n,63);
  raceRequest(db,'waiting',{action:'start'},100);
  assert.equal(count.get(version,100).n,64);
  db.prepare("UPDATE races SET state=json_set(state,'$.status','complete') WHERE player=?").run('waiting');
  assert.equal(count.get(version,100).n,63);
  assert.equal(count.get('previous',100).n,1);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
