import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,raceRequest,current,catalog} from '../races.mjs';
function fixture(t){const {db}=identities(':memory:');t.after(()=>db.close());initRaces(db);
  for(const name of ['alice','bob'])db.prepare('INSERT INTO players VALUES (?,?,?)').run(name,name,9999999999999);
  return db;
}
function settings(modifier='standard',view='tree'){
  const c=catalog.options(modifier).challenges.find(c=>c.direction==='both');
  return {modifier,view,duration:300,maxHops:c.minHops,challenge:c.id,targetHint:true,linkHints:true,predictedHops:null};
}
test('preview is bounded, read-only, own-current-race and explicitly unranked Tree only',t=>{
  const db=fixture(t),send=(input,who='alice',now=1000)=>raceRequest(db,who,input,now);
  const {race}=send({action:'start',settings:settings()});
  const destination=race.choices.find(x=>!x.goal).id;
  const input={action:'preview',id:race.id,sequence:race.sequence,destination};
  const before=current(db,'alice',1000);
  const {preview}=send(input);
  assert.equal(preview.candidate,destination);assert.ok(preview.choices.length<=6);
  assert.equal(preview.choices.length,Math.min(6,preview.total));
  assert.deepEqual(current(db,'alice',1000),before);
  assert.throws(()=>send(input,'bob'));
  assert.throws(()=>send({...input,destination:'invalid'}));
  assert.throws(()=>send({...input,sequence:99}));
  assert.throws(()=>send({...input,points:999}));
  send({action:'move',id:race.id,sequence:race.sequence,destination});
  assert.throws(()=>send(input));
  const ranked=send({action:'start'},'bob').race;
  assert.equal(ranked.canInspect,false);
  assert.throws(()=>send({action:'preview',id:ranked.id,sequence:ranked.sequence,destination:ranked.choices[0].id},'bob'));
});
test('Blind and Hardcore disable branch preview; timeout cannot preview',t=>{
  const db=fixture(t);
  for(const [name,modifier] of [['alice','blind'],['bob','hardcore']]){
    const {race}=raceRequest(db,name,{action:'start',settings:settings(modifier)},1000);
    assert.equal(race.canInspect,false);
    assert.throws(()=>raceRequest(db,name,{action:'preview',id:race.id,sequence:race.sequence,destination:race.choices[0].id},1001));
  }
  const {race}=raceRequest(db,'alice',{action:'start',settings:settings()},301000);
  assert.throws(()=>raceRequest(db,'alice',{action:'preview',id:race.id,sequence:race.sequence,destination:race.choices[0].id},601000));
});
