import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,raceRequest,current,catalog,model,leaderboard} from '../races.mjs';
import {shortest,validHopPrediction} from '../../public-dashboard/play/core.mjs';
function fixture(t){const {db}=identities(':memory:');t.after(()=>db.close());initRaces(db);db.prepare('INSERT INTO players VALUES (?,?,?)').run('guest','hash',9999999999999);return db;}
test('catalog advertises only valid bounded choices for each modifier',()=>{
  const {modifiers}=catalog.options('standard');
  for(const {id} of modifiers){const {challenges,hopLengths}=catalog.options(id);
    for(const c of challenges){assert.ok(c.minHops>=2);assert.ok(hopLengths.includes(c.minHops));if(id!=='historical')assert.equal(shortest(model,model.challenges.get(c.id).start,model.challenges.get(c.id).target,c.direction),c.minHops);}
  }
  assert.throws(()=>catalog.options('__proto__'));
});
test('custom config rejects forged settings and excludes verified custom points from standard board',t=>{
  const db=fixture(t),c=catalog.options('standard').challenges.find(c=>c.direction==='both');
  const settings={modifier:'standard',duration:180,maxHops:c.minHops,challenge:c.id,targetHint:false,linkHints:true,predictedHops:c.minHops};
  for(const bad of [{...settings,edition:'retired-edition'},{...settings,duration:1},{...settings,predictedHops:99},{...settings,maxHops:1},{...settings,ranked:true},{...settings,challenge:'missing'},{...settings,challenge:null}])assert.throws(()=>raceRequest(db,'guest',{action:'start',settings:bad},1000));
  let now=1000,{race}=raceRequest(db,'guest',{action:'start',settings},now);
  assert.equal(race.ranked,false);assert.equal(race.remaining,180000);assert.ok(race.choices.every(c=>!c.goal));
  while(race.status==='running'){now+=1000;const state=current(db,'guest',now).race;const next=race.choices.find(c=>shortest(model,c.id,state.challenge.target,state.challenge.direction)===state.challenge.minHops-race.hops-1);
    race=raceRequest(db,'guest',{action:'move',id:race.id,sequence:race.sequence,destination:next.id},now).race;}
  assert.equal(race.status,'complete');assert.ok(validHopPrediction(settings.predictedHops,race.minimum));assert.equal(race.cost.predictionPenalty,0);
  assert.ok(race.cost.timeReward>390);assert.deepEqual(leaderboard(db),[]);
  assert.equal(raceRequest(db,'guest',{action:'state'},now).recent[0].ranked,0);
});
test('old results schema upgrades without dropping existing scores',t=>{
  const {db}=identities(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE results(id TEXT PRIMARY KEY, player TEXT, version TEXT, formula INTEGER, challenge TEXT, points INTEGER,hops INTEGER,elapsed INTEGER,finished INTEGER,status TEXT)');
  db.exec("INSERT INTO results VALUES ('id','g','v',6,'c',10,2,1000,1,'complete')");
  initRaces(db);initRaces(db);assert.equal(db.prepare('SELECT ranked FROM results').get().ranked,1);
});
test('Fog Atlas selection is server-persisted and not switchable via race action',t=>{
  const db=fixture(t),c=catalog.options('standard').challenges.find(c=>c.direction==='both');
  const settings={modifier:'standard',duration:300,maxHops:c.minHops,challenge:c.id,targetHint:false,linkHints:true,predictedHops:null,view:'fog'};
  assert.throws(()=>raceRequest(db,'guest',{action:'start',settings:{...settings,view:'bad'}},1000));
  const {race}=raceRequest(db,'guest',{action:'start',settings},1000);
  assert.equal(race.presentation,'fog');assert.equal(race.route.target,null);
  assert.equal(raceRequest(db,'guest',{action:'state'},2000).race.presentation,'fog');
  assert.throws(()=>raceRequest(db,'guest',{action:'move',id:race.id,sequence:race.sequence,destination:race.choices[0].id,view:'list'},2000));
});
