/** Disposable single-process baseline. Never opens an existing database. */
import {mkdtempSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {identities} from '../identity.mjs';
import {activeRaceCountSQL,initRaces,model,version} from '../races.mjs';
import {linked,shortest,newRace,move} from '../../shared/play/core.mjs';
import assert from 'node:assert/strict';

const now=1_000_000;
const challenge=[...model.challenges.values()].find(c=>c.direction==='both'&&c.minHops===4);
assert.ok(challenge,'Run with the bundled starter edition');
const initial=newRace(model,challenge,300,now);
let race=initial;
const states=[];
while(race.status==='running'){
  const {paper}=linked(model,race.current).find(({paper})=>
    shortest(model,paper.id,challenge.target,'both')===challenge.minHops-race.moves.length-1);
  race=move(model,race,paper.id,now+1000*(race.moves.length+1));
  states.push(JSON.stringify(race));
}
function measure(n,operation){
  const times=[];
  for(let i=0;i<n;i++){
    const t=performance.now();
    operation(i);
    times.push(performance.now()-t);
  }
  times.sort((a,b)=>a-b);
  return [0.5,0.95].map(p=>Number(times[Math.ceil(n*p)-1].toFixed(4)));
}
function run(indexed){
  const directory=mkdtempSync(join(tmpdir(),'race-capacity-'));
  const file=join(directory,'fixture.db');
  const {db}=identities(file);
  try{
    initRaces(db);
    if(!indexed)db.exec('DROP INDEX race_deadlines');
    const add=db.prepare('INSERT INTO players VALUES(?,?,?)');
    const put=db.prepare('INSERT INTO races VALUES(?,?,?,?,?)');
    const active=JSON.stringify(initial);
    db.exec('BEGIN');
    for(let i=0;i<5000;i++){
      const player='fixture'+i;
      add.run(player,player,now+86400000);
      const shift=310000+i*100;
      const previous=i<99?initial:race;
      const saved={...previous,startAt:previous.startAt-shift,deadline:previous.deadline-shift,
        endAt:previous.endAt===null?null:previous.endAt-shift,
        moves:previous.moves.map(m=>({...m,at:m.at-shift}))};
      put.run(player,player,version,previous.moves.length,i<64?active:JSON.stringify(saved));
    }
    db.exec('COMMIT');
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const count=db.prepare(activeRaceCountSQL);
    const reads=measure(60,()=>assert.equal(count.get(version,now).n,64));
    const update=db.prepare('UPDATE races SET state=?,sequence=sequence+1 WHERE player=?');
    const writes=measure(256,i=>update.run(states[Math.floor(i/64)],'fixture'+i%64));
    assert.equal(count.get(version,now).n,0);
    return {indexed,reads,writes,walBytes:statSync(file+'-wal').size};
  }finally{
    db.close();
    rmSync(directory,{recursive:true,force:true});
  }
}
console.log('Read and write [median, p95] in ms. WAL bytes after 256 writes.');
for(const indexed of [false,true])console.log(run(indexed));
