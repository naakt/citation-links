import {COST_VERSION,completedRaceCost,expire,racePoints,resolvePoints} from '../shared/play/core.mjs';
import {requireThat} from './identity.mjs';

export function readRace(row,now){
  if(!row)return null;
  const race=JSON.parse(row.state);
  if(race.costVersion!==COST_VERSION)return null;
  requireThat(now>=(race.moves.at(-1)?.at??0),409);
  return {...row,race:expire(race,now)};
}

export function points(race){
  if(race.status==='resolved')return resolvePoints(race);
  const cost=completedRaceCost(race);
  return cost?racePoints(cost):null;
}
