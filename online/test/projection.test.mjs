import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,raceRequest,current,model,latestDossier} from '../races.mjs';
import {projection} from '../ui/projection.mjs';
import {routeGraph} from '../../shared/play/route-graph.mjs';
test('server projection includes only own route and legal frontier; reciprocal travel is preserved',t=>{
  const {db}=identities(':memory:');t.after(()=>db.close());initRaces(db);
  db.prepare('INSERT INTO players VALUES (?,?,?)').run('guest','hash',9999999999999);
  let now=1000,{race}=raceRequest(db,'guest',{action:'start'},now);
  const from=race.route.trail[0],to=race.choices.find(c=>!c.goal).id;
  for(const destination of [to,from,to]){now+=1000;race=raceRequest(db,'guest',{action:'move',id:race.id,sequence:race.sequence,destination},now).race;}
  assert.deepEqual(race.route.trail,[from,to,from,to]);assert.equal(race.route.papers.length,2);
  assert.equal(latestDossier(db,'guest',now),null);
  const data=projection(race),network=routeGraph(data.model,data.race,data.choices);
  assert.equal(network.edges.find(e=>e.from===from&&e.to===to).count,2);
  assert.equal(network.edges.find(e=>e.from===to&&e.to===from).reciprocal,true);
  assert.ok(network.nodes.every(n=>[from,to,...race.choices.map(c=>c.id)].includes(n.id)));
  assert.equal(data.model.outgoing,undefined);
  assert.equal(current(db,'guest',now).race.moves.length,3);
  assert.ok(model.papers.size>data.model.papers.size);
  raceRequest(db,'guest',{action:'quit',id:race.id,sequence:race.sequence},now+1000);
  const dossier=latestDossier(db,'guest',now+1000);
  assert.deepEqual(dossier.route,[from,to,from,to]);
  assert.deepEqual(dossier.moves.map(m=>m.ms),[1000,1000,1000]);
  assert.equal(dossier.papers[0].counts.references,model.outgoing.get(from).size);
  assert.equal(latestDossier(db,'another-player',now+1000),null);
});

test('Online names the engine return through a two-paper dead end',t=>{
  const {db}=identities(':memory:');t.after(()=>db.close());initRaces(db);
  db.prepare('INSERT INTO players VALUES (?,?,?)').run('guest','hash',9999999999999);
  // A verified references-only challenge and side branch in the bundled edition.
  const challenge='c-c54ebfec94442319f2e4';
  const settings={challenge,modifier:'standard',view:'metro',duration:300,maxHops:2,
    targetHint:true,linkHints:false,predictedHops:null};
  let now=1000;
  let {race}=raceRequest(db,'guest',{action:'start',settings},now);
  const start=race.currentId;
  assert.equal(race.backtrackTarget,null);
  function act(action,extra={}){
    race=raceRequest(db,'guest',{action,id:race.id,sequence:race.sequence,...extra},++now).race;
  }
  act('move',{destination:'ARXIV:2106.03535'});
  act('move',{destination:'ARXIV:1710.10903'});
  act('backtrack');
  assert.equal(race.backtrack,true);
  assert.notEqual(race.backtrackTarget,race.route.trail.at(-2));
  assert.equal(race.backtrackTarget,start);
  assert.ok(race.route.papers.some(p=>p.id===race.backtrackTarget));
  act('backtrack');
  assert.equal(race.currentId,start);
  assert.equal(race.hops,4);
  assert.equal(race.backtrackTarget,null);
});
