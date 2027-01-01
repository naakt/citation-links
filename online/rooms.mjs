import {COST_VERSION} from '../shared/play/core.mjs';
import {requireThat} from './identity.mjs';
import {points,readRace} from './race-state.mjs';

export const roomRules=version=>version+'-'+COST_VERSION;
export const privateRoomCapacity=6;
export function members(db,code){
  return db.prepare('SELECT player FROM members WHERE code=? ORDER BY player').all(code);
}
export function standings(db,player,now,version,rows=new Map()){
  const rules=roomRules(version);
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

// The caller owns the race transaction, including capacity checks and the new round.
export function updateRematch(db,room,player,input,now,startRound){
  requireThat(room?.kind==='private' && room.code===input.code && room.phase==='finished',409);
  if(input.action==='ready'){
    requireThat(typeof input.ready==='boolean');
    if(input.ready)db.prepare('INSERT OR IGNORE INTO rematch_ready(player) VALUES (?)').run(player);
    else db.prepare('DELETE FROM rematch_ready WHERE player=?').run(player);
    return;
  }
  requireThat(player===room.host && room.ready.includes(player) && room.ready.length>=2 && room.ready.length<=privateRoomCapacity,409);
  startRound(room.ready);
  for(const {name} of room.players){
    if(room.ready.includes(name))db.prepare('DELETE FROM rematch_ready WHERE player=?').run(name);
    else db.prepare('DELETE FROM members WHERE player=?').run(name);
  }
  db.prepare('UPDATE rooms SET expires=? WHERE code=?').run(now+900000,room.code);
}
