import test from 'node:test';
import assert from 'node:assert/strict';
import {identities} from '../identity.mjs';
import {initRaces,raceRequest,current,model,version,maintain} from '../races.mjs';
import {progressView} from '../progress.mjs';
import {dailyChallenge,shortest} from '../../public-dashboard/play/core.mjs';
test('UTC challenge is consistent, progress is private, not farmable and expires with identity',t=>{
  const {db}=identities(':memory:');t.after(()=>db.close());initRaces(db);
  for(const name of ['alice','bob'])db.prepare('INSERT INTO players VALUES (?,?,?)').run(name,name,9999999999999);
  let now=Date.UTC(2026,0,1,12);
  const expected=dailyChallenge(version,[...model.challenges.values()],new Date(now));
  const finish=()=>{
    let {race}=raceRequest(db,'alice',{action:'daily'},now);
    assert.equal(race.ranked,false);assert.equal(current(db,'alice',now).race.challenge.id,expected.id);
    while(race.status==='running'){now+=1000;
      const state=current(db,'alice',now).race;
      const hop=race.choices.find(c=>shortest(model,c.id,state.challenge.target,state.challenge.direction)===state.challenge.minHops-race.hops-1);
      race=raceRequest(db,'alice',{action:'move',id:race.id,sequence:race.sequence,destination:hop.id},now).race;
    }
    assert.equal(race.status,'complete');
  };
  finish();const first=progressView(db,'alice',version);
  assert.ok(first.career.xp>0);assert.equal(first.achievements.find(a=>a.id==='daily').value,1);
  finish();assert.deepEqual(progressView(db,'alice',version),first);
  assert.equal(progressView(db,'bob',version).career.xp,0);
  assert.throws(()=>raceRequest(db,'alice',{action:'daily',xp:999},now));
  db.prepare('UPDATE players SET expires=? WHERE name=?').run(now,'alice');maintain(db,now);
  assert.equal(db.prepare('SELECT count(*) AS n FROM progress').get().n,0);
});
