import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,current,raceRequest,model,personalPace,personalRecords,forgetPlayer} from '../races.mjs';
import {shortest} from '../../shared/play/core.mjs';

test('a guest can compare retained verified splits only on a matching custom challenge',t=>{
  const {db}=identities(':memory:');
  t.after(()=>db.close());
  initRaces(db);
  for(const name of ['alice','bob'])db.prepare('INSERT INTO players VALUES (?,?,9999999999999)').run(name,name);
  let now=1000;
  const send=(input,user='alice')=>raceRequest(db,user,input,now).race;
  let race=send({action:'start'});
  const challenge=current(db,'alice',now).race.challenge;
  assert.equal(personalPace(db,'alice',now),null);
  const times=[];
  while(race.status==='running'){
    now+=1000;
    const hop=race.choices.find(c=>shortest(model,c.id,challenge.target,'both')===race.minimum-race.hops-1);
    race=send({action:'move',sequence:race.sequence,id:race.id,destination:hop.id});
    times.push(now-1000);
  }
  assert.equal(personalRecords(db,'alice')[0].fastest,times.at(-1));
  assert.deepEqual(personalRecords(db,'bob'),[]);
  const settings={challenge:challenge.id,modifier:'standard',maxHops:challenge.minHops,duration:300,targetHint:true,linkHints:true,predictedHops:null};
  race=send({action:'daily'});
  assert.equal(personalPace(db,'alice',now),null);
  send({action:'quit',id:race.id,sequence:race.sequence});
  race=send({action:'start',settings:{...settings,paceEnabled:false}});
  assert.equal(personalPace(db,'alice',now),null);
  // A pre-opt-in race also stays opted out when an existing player reconnects.
  db.prepare("UPDATE races SET state=json_remove(state,'$.paceEnabled') WHERE player=?").run('alice');
  assert.equal(personalPace(db,'alice',now),null);
  send({action:'quit',id:race.id,sequence:race.sequence});
  settings.paceEnabled=true;
  race=send({action:'start',settings});
  assert.equal(send({action:'state'}).paceEnabled,true);
  assert.deepEqual(personalPace(db,'alice',now),{id:race.id,times});
  send({action:'start',settings},'bob');
  assert.deepEqual(personalPace(db,'bob',now).times,[]);
  send({action:'quit',id:race.id,sequence:race.sequence});
  send({action:'start',settings:{...settings,duration:180}});
  assert.deepEqual(personalPace(db,'alice',now).times,[]);
  forgetPlayer(db,'alice');
  assert.deepEqual(personalRecords(db,'alice'),[]);
});
