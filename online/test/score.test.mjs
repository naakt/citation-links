import test from 'node:test';
import assert from 'node:assert/strict';
import {accounts} from '../accounts.mjs';
import {initRaces,current,raceRequest,model} from '../races.mjs';
import {shortest,racePoints,completedRaceCost} from '../../public-dashboard/play/core.mjs';

test('authoritative clock, owner, legal moves, sequence, one finish and timeout',t=>{
  const {db}=accounts(':memory:',false);
  t.after(()=>db.close());
  initRaces(db);
  for(const name of ['alice','bob'])db.prepare("INSERT INTO players VALUES (?, '', '')").run(name);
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
