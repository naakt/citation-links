import {readFileSync} from 'node:fs';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {report,paperCitationCounts,safeLink,raceCanReach,COST_VERSION,graphModel,shortest,newRace,expire,move,legalRaceLinks,completedRaceCost,
  racePoints,resolveRace,resolvePoints,canResolve,randomChallenge,manualHintRemovalCount,useLinkHint,backtrackTarget,backtrack,dailyChallenge} from '../shared/play/core.mjs';
import {requireThat} from './identity.mjs';
import {branchPreview,canInspectBranches} from '../shared/play/citation-views.mjs';
import {createCatalog,random} from './options.mjs';
import {loadCatalog} from './catalog.mjs';
import {ghostScope} from '../shared/play/pace.mjs';
import {initProgress,updateProgress} from './progress.mjs';

function bundledGraph(){
  const play=new URL('../shared/play/',import.meta.url);
  const manifest=JSON.parse(readFileSync(new URL('manifest.json',play)));
  const dataset=manifest.datasets.find(d=>d.active && d.corpus==='arxiv');
  const bytes=readFileSync(new URL(dataset.file,play));
  if(createHash('sha256').update(bytes).digest('hex')!==dataset.sha256)throw Error('Graph digest mismatch');
  return {version:dataset.id,model:graphModel(JSON.parse(bytes))};
}
// Operator-controlled configuration only; never accept a path or target from
// HTTP. Missing/invalid configured catalogue fails startup rather than silently
// switching ranking scope. Lite does not import this module.
const edition=process.env.CITATION_CATALOG?loadCatalog(process.env.CITATION_CATALOG):bundledGraph();
export const {model,version}=edition;
const pool=[...model.challenges.values()].filter(c=>c.direction==='both' && c.minHops>=2 &&
  shortest(model,c.start,c.target,c.direction)===c.minHops);
if(!pool.length)throw Error('No verified two-way challenges');
export const choose=()=>randomChallenge(pool,null,Infinity,random);
export const catalog=createCatalog(model);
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
    CREATE INDEX IF NOT EXISTS ranked ON results(version,formula,status,player,points DESC,elapsed,finished);
    CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, host TEXT, phase TEXT, expires INTEGER, rules TEXT);
    CREATE TABLE IF NOT EXISTS members(player TEXT PRIMARY KEY REFERENCES players(name), code TEXT REFERENCES rooms(code) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS rematch_ready(
      player TEXT PRIMARY KEY REFERENCES members(player) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS roster ON members(code);
    CREATE INDEX IF NOT EXISTS results_age ON results(finished);
    CREATE INDEX IF NOT EXISTS room_expiry ON rooms(expires);
    CREATE TABLE IF NOT EXISTS waiting(
      player TEXT PRIMARY KEY REFERENCES players(name) ON DELETE CASCADE,
      joined INTEGER NOT NULL, expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS waiting_order ON waiting(joined,player);
  `);
  // Preserve old scores and old sessions; custom runs cannot enter the standard board.
  if(!db.prepare('PRAGMA table_info(results)').all().some(c=>c.name==='ranked'))db.exec('ALTER TABLE results ADD COLUMN ranked INTEGER NOT NULL DEFAULT 1');
  if(!db.prepare('PRAGMA table_info(results)').all().some(c=>c.name==='pace_scope')){
    atomic(db,()=>{
      db.exec('ALTER TABLE results ADD COLUMN pace_scope TEXT');
      db.exec('ALTER TABLE results ADD COLUMN split_times TEXT');
    });
  }
  initProgress(db);
}
export function start(db,player,challenge,now,config=null) {
  const race={...(config?newRace(model,challenge,config.duration,now,config.targetHint,config.linkHints,config.predictedHops,config.modifier):newRace(model,challenge,300,now,true,true)),ranked:!config,presentation:config?.view??'list'};
  race.mode=config && !config.daily?'custom':'solo';
  race.paceEnabled=config?.paceEnabled===true;
  db.prepare('INSERT OR REPLACE INTO races VALUES (?,?,?,?,?)')
    .run(player,randomUUID(),version,0,JSON.stringify(race));
}
export function current(db,player,now) {
  const row=db.prepare('SELECT * FROM races WHERE player=? AND version=?').get(player,version);
  return readRace(row,now);
}
function readRace(row,now){
  if(!row)return null;
  const race=JSON.parse(row.state);
  if(race.costVersion!==COST_VERSION)return null;
  requireThat(now>=(race.moves.at(-1)?.at??0),409);
  return {...row,race:expire(race,now)};
}
export function act(db,row,input,now) {
  const {race,id,sequence,player}=row;
  const moving=input.action==='move';
  exact(input,'id','sequence','action',...(moving?['destination']:[]));
  requireThat(id===input.id && sequence===input.sequence && race.status==='running' && now>=race.startAt,409);
  let next;
  if(moving){
    requireThat(typeof input.destination==='string' && race.moves.length<1024);
    requireThat(legalRaceLinks(model,race).some(link=>link.paper.id===input.destination));
    next=move(model,race,input.destination,now);
  }else if(input.action==='hint'){
    requireThat(manualHintRemovalCount(model,race)>0);
    next=useLinkHint(model,race,now);
  }else if(input.action==='backtrack'){
    requireThat(race.moves.length<1024 && backtrackTarget(model,race)!==null);
    next=backtrack(model,race,now);
  }else if(input.action==='resolve' && canResolve(race)){
    next=resolveRace(model,race,now);
    requireThat(next.status==='resolved');
  }else{
    requireThat(input.action==='quit');
    next={...race,status:'quit',endAt:now};
  }
  db.prepare('UPDATE races SET sequence=sequence+1,state=? WHERE id=?').run(JSON.stringify(next),id);
  if(['complete','resolved'].includes(next.status)){
    updateProgress(db,player,version,next,model);
    db.prepare('INSERT INTO results (id,player,version,formula,challenge,points,hops,elapsed,finished,status,ranked) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(id,player,version,COST_VERSION,
      next.challenge.id,points(next),next.moves.length,now-next.startAt,now,next.status,Number(next.ranked!==false));
    if(next.status==='complete' && next.moves.length<=256){
      const scope=ghostScope(version,next.challenge.id,next.duration,next.targetHint,next.modifier);
      db.prepare('UPDATE results SET pace_scope=?,split_times=? WHERE id=?')
        .run(scope,JSON.stringify(next.moves.map(m=>m.totalMs)),id);
    }
    // Keep at most the latest 20 results and the best eligible result.
    db.prepare(`DELETE FROM results WHERE player=? AND id NOT IN (
      SELECT id FROM results WHERE player=? ORDER BY finished DESC,id DESC LIMIT 20
    ) AND id NOT IN (
      SELECT id FROM results WHERE player=? AND status='complete' AND ranked=1 AND version=? AND formula=?
      ORDER BY points DESC,elapsed,finished,id LIMIT 1
    )`).run(player,player,player,version,COST_VERSION);
  }
}
export function points(race){
  if(race.status==='resolved')return resolvePoints(race);
  const cost=completedRaceCost(race);
  return cost?racePoints(cost):null;
}
// One result per active race keeps repeated state reads off the graph traversal path.
const reachabilityByRace=new Map();
function isUnreachable(row){
  const cached=reachabilityByRace.get(row.id);
  if(cached?.sequence===row.sequence)return cached.unreachable;
  const unreachable=!raceCanReach(model,row.race);
  if(!cached && reachabilityByRace.size>=64)reachabilityByRace.delete(reachabilityByRace.keys().next().value);
  reachabilityByRace.set(row.id,{sequence:row.sequence,unreachable});
  return unreachable;
}
export function view(row,now){
  if(!row)return null;
  const {race,id,sequence}=row;
  if(now<race.startAt)return {id,sequence,status:'starting',startsIn:race.startAt-now};
  const title=id=>model.papers.get(id).title;
  const target=race.challenge.target;
  const choices=race.status==='running'?legalRaceLinks(model,race).map(({paper,relation})=>({
    id:paper.id,title:paper.title,authors:paper.authors,year:paper.year,relation,goal:race.targetHint&&paper.id===target
  })).sort((a,b)=>Number(b.goal)-Number(a.goal)):[];
  const returnTo=backtrackTarget(model,race);
  const trail=[race.challenge.start,...race.moves.map(m=>m.to)];
  const route={trail,papers:[...new Set(trail)].map(id=>({id,title:title(id)})),
    returns:race.moves.flatMap((m,i)=>m.backtrack?[i+1]:[]),target:race.status!=='running'||race.targetHint?target:null};
  return {id,sequence,route,status:race.status,duration:race.duration,remaining:Math.max(0,race.deadline-(race.endAt??now)),
    current:title(race.current),destination:title(target),currentId:race.current,targetId:route.target,catalogVersion:version,hops:race.moves.length,
    minimum:race.modifier==='blind'&&race.status==='running'?null:race.challenge.minHops,choices,points:points(race),rescue:race.rescueUsed,
    ranked:race.ranked!==false,presentation:race.presentation??'list',modifier:race.modifier,
    currentMeta:[model.papers.get(race.current).authors,model.papers.get(race.current).year].filter(Boolean).join(' · '),
    unreachable:race.status==='running'&&isUnreachable(row),
    mode:race.mode??(race.ranked===false?'custom':'solo'),paceEnabled:race.paceEnabled===true,
    canInspect:race.ranked===false&&race.presentation==='tree'&&canInspectBranches(race),prediction:race.predictedHops,hopBudget:race.hopBudget,
    hint:manualHintRemovalCount(model,race),backtrack:returnTo!==null,backtrackTarget:returnTo,cost:completedRaceCost(race),
    resolve:canResolve(race)?resolvePoints(race):null,solution:race.solution?.map(title)};
}
// A dossier belongs to the authenticated player and the currently loaded edition.
export function latestDossier(db,player,now=Date.now()){
  const row=current(db,player,now);
  if(!row||row.race.status==='running')return null;
  const {race}=row;
  const summary=report(model,race,now);
  const papers=summary.papers.map(p=>({id:p.id,title:p.title,authors:p.authors,year:p.year,
    url:safeLink(p),counts:paperCitationCounts(model,p.id)}));
  return {...summary,papers,version,daily:race.mode==='solo'&&race.ranked===false,challenge:race.challenge.id,minimum:race.challenge.minHops,
    destination:model.papers.get(race.challenge.target).title,target:race.challenge.target,
    modifier:race.modifier,duration:race.duration,targetHint:race.targetHint,points:points(race),
    cost:completedRaceCost(race),prediction:race.predictedHops,solution:race.solution?.map(id=>model.papers.get(id).title)};
}
const rules=version+'-'+COST_VERSION;
const privateRoomCapacity=6;
function members(db,code){
  return db.prepare('SELECT player FROM members WHERE code=? ORDER BY player').all(code);
}
function standings(db,player,now,rows=new Map()){
  const room=db.prepare('SELECT rooms.* FROM rooms JOIN members USING(code) WHERE player=? AND expires>? AND rules=?').get(player,now,rules);
  if(!room)return null;
  const {code,host,phase}=room;
  const players=phase==='waiting'?members(db,code).map(member=>({name:member.player})):
    db.prepare(`SELECT races.* FROM members JOIN races USING(player)
      WHERE members.code=? AND races.version=? ORDER BY player`).all(code,version).map(record=>{
      const row=readRace(record,now);
      rows.set(record.player,row);
      const {race}=row;
      return {name:record.player,hops:race.moves.length,status:now<race.startAt?'starting':race.status,points:points(race)};
    });
  players.sort((a,b)=>(b.points??-Infinity)-(a.points??-Infinity));
  const finished=phase==='racing' && players.every(p=>p.status!=='running'&&p.status!=='starting');
  const ready=finished && host!==null
    ? db.prepare('SELECT player FROM rematch_ready JOIN members USING(player) WHERE code=? ORDER BY player').all(code).map(r=>r.player)
    : [];
  return {code,host,ready,...(host===null?{}:{capacity:privateRoomCapacity}),kind:host===null?'queue':'private',players,phase:finished?'finished':phase};
}
// A single bounded, opt-in FIFO queue. No public room list, names while
// waiting, ratings, chat, user-selected opponents, or joinable invite code.
const queueLease=20000;
function isWaiting(db,player,now){
  return !!db.prepare('SELECT 1 FROM waiting WHERE player=? AND expires>?').get(player,now);
}
// Lobby visits need only a destination and timer, not projections of every legal citation.
export function currentActivity(db,player,now=Date.now()){
  const room=db.prepare('SELECT 1 FROM members JOIN rooms USING(code) WHERE player=? AND expires>? AND rules=?').get(player,now,rules);
  if(room||isWaiting(db,player,now))return {mode:'multiplayer'};
  const race=current(db,player,now)?.race;
  if(race?.status!=='running')return {mode:null};
  return {mode:race.mode??(race.ranked===false?'custom':'solo'),remaining:Math.max(0,race.deadline-now)};
}
function pairWaiting(db,now){
  const pair=db.prepare('SELECT player FROM waiting WHERE expires>? ORDER BY joined,player LIMIT 2').all(now);
  if(pair.length!==2)return;
  if(db.prepare('SELECT count(*) AS n FROM rooms').get().n>=16 || !hasCapacity(db,2,now))return;
  const code=randomBytes(8).toString('hex');
  const challenge=choose();
  db.prepare("INSERT INTO rooms VALUES (?,NULL,'racing',?,?)").run(code,now+900000,rules);
  for(const {player} of pair){
    db.prepare('DELETE FROM waiting WHERE player=?').run(player);
    db.prepare('INSERT INTO members VALUES (?,?)').run(player,code);
    start(db,player,challenge,now+5000);
  }
}
export function raceRequest(db,player,input,now=Date.now()){
  // Read only: no SQLite write transaction or sequence mutation for previews.
  if(input.action==='preview'){
    exact(input,'action','id','sequence','destination');
    const row=current(db,player,now);
    requireThat(row&&row.id===input.id&&row.sequence===input.sequence&&now>=row.race.startAt&&
      row.race.ranked===false&&row.race.presentation==='tree'&&canInspectBranches(row.race),409);
    requireThat(typeof input.destination==='string'&&legalRaceLinks(model,row.race).some(x=>x.paper.id===input.destination));
    const links=branchPreview(model,row.race,input.destination);
    requireThat(links!==null,409);
    return {preview:{id:row.id,sequence:row.sequence,candidate:input.destination,total:links.length,
      choices:links.slice(0,6).map(({paper})=>({id:paper.id,title:paper.title}))}};
  }
  if(input.action==='state'){
    if(Object.hasOwn(input,'includeQueueCount')){
      exact(input,'action','includeQueueCount');
      requireThat(input.includeQueueCount===true);
    }else exact(input,'action');
    return stateView(db,player,now,input);
  }
  if(input.action==='room-poll'){
    exact(input,'action','id','sequence','status');
    requireThat(typeof input.id==='string' && input.id.length<=64 &&
      Number.isSafeInteger(input.sequence) && input.sequence>=0 && typeof input.status==='string');
    return stateView(db,player,now,input);
  }
  const work=()=>{
    db.prepare('DELETE FROM rooms WHERE expires<=? OR rules<>?').run(now,rules);
    db.prepare('DELETE FROM waiting WHERE expires<=?').run(now);
    const row=current(db,player,now);
    const room=standings(db,player,now);
    const {action,code}=input;
    if(action==='queue-to-solo'){
      exact(input,'action');
      // A pairing that already committed wins. A retried switch resumes its solo race.
      if(!room && row?.race.status!=='running'){
        requireThat(isWaiting(db,player,now),409);
        requireCapacity(db,1,now);
        db.prepare('DELETE FROM waiting WHERE player=?').run(player);
        start(db,player,choose(),now);
      }
    }else if(['enqueue','dequeue','queue-pulse'].includes(action)){
      exact(input,'action');
      if(action==='enqueue'){
        // Retrying enqueue after a lost reply must not start another race.
        if(room?.kind!=='queue'){
          requireThat(!room && row?.race.status!=='running',409);
          if(!isWaiting(db,player,now)){
            requireThat(db.prepare('SELECT count(*) AS n FROM waiting').get().n<32,503);
            db.prepare('INSERT INTO waiting VALUES (?,?,?)').run(player,now,now+queueLease);
          }else db.prepare('UPDATE waiting SET expires=? WHERE player=?').run(now+queueLease,player);
          pairWaiting(db,now);
        }
      }else if(action==='dequeue'){
        // If a match already began, the player should see it rather than
        // silently leaving an opponent in an in-progress race.
        db.prepare('DELETE FROM waiting WHERE player=?').run(player);
      }else if(isWaiting(db,player,now)){
        db.prepare('UPDATE waiting SET expires=? WHERE player=?').run(now+queueLease,player);
        pairWaiting(db,now);
      }
    }else if(['start','daily','create','join'].includes(action)){
      exact(input,'action',...(action==='join'?['code']:action==='start'&&Object.hasOwn(input,'settings')?['settings']:[]));
      requireThat(!room && !isWaiting(db,player,now) && row?.race.status!=='running',409);
      if(action==='start'){
        requireCapacity(db,1,now);
        if(input.settings && Object.hasOwn(input.settings,'edition'))requireThat(input.settings.edition===version,409);
        const config=Object.hasOwn(input,'settings')?catalog.configure(input.settings):null;
        start(db,player,config?.challenge??choose(),now,config);
      }
      else if(action==='daily'){
        requireCapacity(db,1,now);
        const challenge=dailyChallenge(version,[...model.challenges.values()],new Date(now));
        start(db,player,challenge,now,{daily:true,duration:300,targetHint:true,linkHints:true,predictedHops:null,modifier:'standard',view:'list'});
      }else{
        const invite=action==='create'?randomBytes(8).toString('hex'):code;
        requireThat(typeof invite==='string' && /^[a-f0-9]{16}$/.test(invite));
        if(action==='create'){
          requireThat(db.prepare('SELECT count(*) AS n FROM rooms').get().n<16,503);
          db.prepare("INSERT INTO rooms VALUES (?,?,'waiting',?,?)").run(invite,player,now+900000,rules);
        }
        requireThat(db.prepare("SELECT 1 FROM rooms WHERE code=? AND phase='waiting'").get(invite),409);
        if(members(db,invite).length>=privateRoomCapacity){
          throw Object.assign(new Error('This multiplayer room is full. All '+privateRoomCapacity+' seats are taken.'),{status:429,code:'room_full'});
        }
        db.prepare('INSERT INTO members VALUES (?,?)').run(player,invite);
      }
    }else if(action==='launch'){
      exact(input,'action','code');
      requireThat(room && room.code===code && room.phase==='waiting' && room.host===player && room.players.length>=2 && room.players.length<=privateRoomCapacity,409);
      requireCapacity(db,room.players.length,now);
      const challenge=choose();
      for(const {name} of room.players)start(db,name,challenge,now);
      db.prepare("UPDATE rooms SET phase='racing', expires=? WHERE code=?").run(now+900000,code);
    }else if(action==='ready'||action==='rematch'){
      exact(input,'action','code','id',...(action==='ready'?['ready']:[]));
      requireThat(room?.kind==='private' && room.code===code && room.phase==='finished' && row?.id===input.id,409);
      if(action==='ready'){
        requireThat(typeof input.ready==='boolean');
        if(input.ready)db.prepare('INSERT OR IGNORE INTO rematch_ready(player) VALUES (?)').run(player);
        else db.prepare('DELETE FROM rematch_ready WHERE player=?').run(player);
      }else{
        requireThat(player===room.host && room.ready.includes(player) && room.ready.length>=2 && room.ready.length<=privateRoomCapacity,409);
        requireCapacity(db,room.ready.length,now);
        const challenge=choose();
        for(const {name} of room.players){
          if(room.ready.includes(name)){
            start(db,name,challenge,now);
            db.prepare('DELETE FROM rematch_ready WHERE player=?').run(name);
          }else db.prepare('DELETE FROM members WHERE player=?').run(name);
        }
        db.prepare('UPDATE rooms SET expires=? WHERE code=?').run(now+900000,code);
      }
    }else if(action==='leave'){
      exact(input,'action','code');
      requireThat(room && room.code===code && room.phase!=='racing',409);
      db.prepare('DELETE FROM members WHERE player=?').run(player);
      if(room.players.length===1 || (room.host===player && room.phase==='waiting')){
        db.prepare('DELETE FROM rooms WHERE code=?').run(code);
      }else if(room.host===player){
        const nextHost=members(db,code)[0].player;
        db.prepare('UPDATE rooms SET host=? WHERE code=?').run(nextHost,code);
      }
    }else{
      requireThat(row && room?.phase!=='waiting',409);
      act(db,row,input,now);
    }
    return stateView(db,player,now,input);
  };
  return atomic(db,work);
}

function stateView(db,player,now,input){
  const rows=new Map();
  const room=standings(db,player,now,rows);
  const waiting=!room && isWaiting(db,player,now);
  const row=waiting || room?.phase==='waiting'?null:rows.get(player)??current(db,player,now);
  if(input.action==='room-poll' && room && row?.id===input.id && row.sequence===input.sequence){
    const status=now<row.race.startAt?'starting':row.race.status;
    if(status===input.status)return {sameRace:true,room};
  }
  const race=view(row,now);
  const response={race,room,waiting,recent:recentScores(db,player)};
  const showQueue=input.includeQueueCount||['room-poll','enqueue','dequeue','queue-pulse','leave'].includes(input.action);
  if(showQueue&&!room&&race?.status!=='running'&&race?.status!=='starting'){
    response.queueCount=db.prepare('SELECT count(*) AS n FROM waiting WHERE expires>?').get(now).n;
  }
  return response;
}

export function recentScores(db,player){
  return db.prepare('SELECT points,hops,elapsed,status,formula,ranked FROM results WHERE player=? ORDER BY finished DESC LIMIT 5').all(player);
}

// The public board is scoped to the current dataset and scoring formula.
// Only the best verified completed race per pseudonym is ranked.
export function leaderboard(db){
  return db.prepare(`
    WITH best AS (
      SELECT player AS name,points,hops,elapsed,finished,
        ROW_NUMBER() OVER (PARTITION BY player ORDER BY points DESC, elapsed, finished, id) AS rank
      FROM results WHERE version=? AND formula=? AND status='complete' AND ranked=1
    )
    SELECT name,points,hops,elapsed FROM best WHERE rank=1
    ORDER BY points DESC,elapsed,finished,name LIMIT 20
  `).all(version,COST_VERSION);
}

// Keep comparisons within the existing result retention window and current edition.
export function personalRecords(db,player){
  return db.prepare(`SELECT challenge,COUNT(*) AS finishes,MAX(points) AS best,
    MIN(elapsed) AS fastest,MAX(elapsed) AS slowest FROM results
    WHERE player=? AND version=? AND formula=? AND status='complete' AND ranked=1
    GROUP BY challenge ORDER BY MAX(finished) DESC,challenge`).all(player,version,COST_VERSION).map(row=>{
      const c=model.challenges.get(row.challenge);
      return {...row,start:model.papers.get(c.start).title,target:model.papers.get(c.target).title};
    });
}
export function personalPace(db,player,now=Date.now()){
  const row=current(db,player,now);
  const r=row?.race;
  if(r?.mode!=='custom'||r.paceEnabled!==true||r.status!=='running'||r.ranked!==false||r.modifier==='blind')return null;
  const scope=ghostScope(version,r.challenge.id,r.duration,r.targetHint,r.modifier);
  const best=db.prepare(`SELECT split_times FROM results WHERE player=? AND version=? AND
    formula=? AND status='complete' AND pace_scope=? ORDER BY elapsed,hops,id LIMIT 1`)
    .get(player,version,COST_VERSION,scope);
  return {id:row.id,times:best?JSON.parse(best.split_times):[]};
}

function hasCapacity(db,additional,now){
  const count=db.prepare(`SELECT count(*) AS n FROM races
    WHERE version=? AND json_extract(state,'$.status')='running'
      AND json_extract(state,'$.deadline')>?`).get(version,now).n;
  return count+additional<=64;
}
function requireCapacity(db,additional,now){requireThat(hasCapacity(db,additional,now),503);}
function releaseEmptyDuels(db){
  db.prepare(`DELETE FROM rooms WHERE host IS NULL AND NOT EXISTS (
    SELECT 1 FROM members WHERE members.code=rooms.code
  )`).run();
}
// Delete only the authenticated guest. Host-owned rooms close, but other players' scores remain.
export function forgetPlayer(db,player){
  atomic(db,()=>{
    db.prepare('DELETE FROM rooms WHERE host=?').run(player);
    db.prepare('DELETE FROM waiting WHERE player=?').run(player);
    db.prepare('DELETE FROM members WHERE player=?').run(player);
    db.prepare('DELETE FROM races WHERE player=?').run(player);
    db.prepare('DELETE FROM results WHERE player=?').run(player);
    db.prepare('DELETE FROM progress WHERE player=?').run(player);
    db.prepare('DELETE FROM players WHERE name=?').run(player);
    releaseEmptyDuels(db);
  });
}
export function maintain(db,now=Date.now()){
  atomic(db,()=>{
    db.prepare('DELETE FROM rooms WHERE expires<=? OR rules<>?').run(now,rules);
    db.prepare('DELETE FROM waiting WHERE expires<=?').run(now);
    db.prepare('DELETE FROM results WHERE finished<?').run(now-30*86400000);
    // Expired identities cannot be used; remove all their related data.
    db.prepare('DELETE FROM rooms WHERE host IN (SELECT name FROM players WHERE expires<=?)').run(now);
    db.prepare('DELETE FROM members WHERE player IN (SELECT name FROM players WHERE expires<=?)').run(now);
    db.prepare('DELETE FROM races WHERE player IN (SELECT name FROM players WHERE expires<=?)').run(now);
    db.prepare('DELETE FROM results WHERE player IN (SELECT name FROM players WHERE expires<=?)').run(now);
    db.prepare('DELETE FROM players WHERE expires<=?').run(now);
    releaseEmptyDuels(db);
  });
}
