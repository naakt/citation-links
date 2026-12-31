import {readFileSync} from 'node:fs';
import {randomUUID,randomInt,createHash} from 'node:crypto';
import {COST_VERSION,graphModel,shortest,newRace,expire,move,legalRaceLinks,completedRaceCost,
  racePoints,resolveRace,resolvePoints,canResolve} from '../public-dashboard/play/core.mjs';
import {requireThat} from './accounts.mjs';

const play=new URL('../public-dashboard/play/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',play)));
const dataset=manifest.datasets.find(d=>d.active && d.corpus==='arxiv');
const bytes=readFileSync(new URL(dataset.file,play));
if(createHash('sha256').update(bytes).digest('hex')!==dataset.sha256)throw Error('Graph digest mismatch');
export const model=graphModel(JSON.parse(bytes));
const pool=[...model.challenges.values()].filter(c=>c.direction==='both' && c.minHops>=2 &&
  shortest(model,c.start,c.target,c.direction)===c.minHops);
if(!pool.length)throw Error('No verified two-way challenges');
export const choose=()=>pool[randomInt(pool.length)];
export const version=dataset.id;
export function exact(input,...names) {
  requireThat(Object.keys(input).length===names.length && names.every(k=>Object.hasOwn(input,k)));
}
export function atomic(db,fn) {
  db.exec('BEGIN IMMEDIATE');
  try {const value=fn();db.exec('COMMIT');return value;}
  catch(error){db.exec('ROLLBACK');throw error;}
}
export function initRaces(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS races(
      player TEXT PRIMARY KEY REFERENCES players(name), id TEXT UNIQUE, version TEXT,
      sequence INTEGER, state TEXT
    );
    CREATE TABLE IF NOT EXISTS results(
      id TEXT PRIMARY KEY, player TEXT REFERENCES players(name), version TEXT, formula INTEGER,
      challenge TEXT, points INTEGER, hops INTEGER, elapsed INTEGER, finished INTEGER, status TEXT
    );
    CREATE INDEX IF NOT EXISTS recent ON results(player,finished DESC);
  `);
}
export function start(db,player,challenge,now) {
  const race=newRace(model,challenge,300,now,true,true);
  db.prepare('INSERT OR REPLACE INTO races VALUES (?,?,?,?,?)')
    .run(player,randomUUID(),version,0,JSON.stringify(race));
}
export function current(db,player,now) {
  const row=db.prepare('SELECT * FROM races WHERE player=? AND version=?').get(player,version);
  if(!row)return null;
  const race=JSON.parse(row.state);
  if(race.costVersion!==COST_VERSION)return null;
  requireThat(now>=race.startAt && now>=(race.moves.at(-1)?.at??0),409);
  return {...row,race:expire(race,now)};
}
export function act(db,row,input,now) {
  const {race,id,sequence,player}=row;
  const moving=input.action==='move';
  exact(input,'id','sequence','action',...(moving?['destination']:[]));
  requireThat(id===input.id && sequence===input.sequence && race.status==='running',409);
  let next;
  if(moving){
    requireThat(typeof input.destination==='string' && race.moves.length<1024);
    requireThat(legalRaceLinks(model,race).some(link=>link.paper.id===input.destination));
    next=move(model,race,input.destination,now);
  }else if(input.action==='resolve' && canResolve(race)){
    next=resolveRace(model,race,now);
    requireThat(next.status==='resolved');
  }else{
    requireThat(input.action==='quit');
    next={...race,status:'quit',endAt:now};
  }
  db.prepare('UPDATE races SET sequence=sequence+1,state=? WHERE id=?').run(JSON.stringify(next),id);
  if(['complete','resolved'].includes(next.status)){
    db.prepare('INSERT INTO results VALUES (?,?,?,?,?,?,?,?,?,?)').run(id,player,version,COST_VERSION,
      next.challenge.id,points(next),next.moves.length,now-next.startAt,now,next.status);
  }
}
export function points(race){
  if(race.status==='resolved')return resolvePoints(race);
  const cost=completedRaceCost(race);
  return cost?racePoints(cost):null;
}
export function view(row,now){
  if(!row)return null;
  const {race,id,sequence}=row;
  const title=id=>model.papers.get(id).title;
  const target=race.challenge.target;
  const choices=race.status==='running'?legalRaceLinks(model,race).map(({paper})=>({
    id:paper.id,title:paper.title,goal:paper.id===target
  })).sort((a,b)=>Number(b.goal)-Number(a.goal)):[];
  return {id,sequence,status:race.status,remaining:Math.max(0,race.deadline-(race.endAt??now)),
    current:title(race.current),destination:title(target),hops:race.moves.length,
    minimum:race.challenge.minHops,choices,points:points(race),rescue:race.rescueUsed,
    resolve:canResolve(race)?resolvePoints(race):null,solution:race.solution?.map(title)};
}
export function raceRequest(db,player,input,now=Date.now()){
  return atomic(db,()=>{
    const row=current(db,player,now);
    if(input.action==='start'){
      exact(input,'action');
      requireThat(row?.race.status!=='running',409);
      start(db,player,choose(),now);
    }else if(input.action==='state')exact(input,'action');
    else{
      requireThat(row,409);
      act(db,row,input,now);
    }
    const recent=db.prepare('SELECT points,hops,elapsed,status,formula FROM results WHERE player=? ORDER BY finished DESC LIMIT 5').all(player);
    return {race:view(current(db,player,now),now),recent};
  });
}
