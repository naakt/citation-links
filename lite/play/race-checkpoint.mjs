// A checkpoint contains replay inputs, never a trusted race or a score.
import {COST_VERSION,newRace,move,useLinkHint,backtrack,expire} from '../../shared/play/core.mjs';
import {MAX_EVIDENCE_HOPS} from './race-evidence.mjs';

export function replayCheckpoint(saved,model,origin,now){
  const start=saved.start-origin;
  if(saved.format!==1||saved.costVersion!==COST_VERSION||!Number.isFinite(saved.start)||!Number.isFinite(start)||!Number.isFinite(saved.written)||saved.written<saved.start||
    saved.written>origin+now+1||!Array.isArray(saved.moves)||saved.moves.length>MAX_EVIDENCE_HOPS||
    !Array.isArray(saved.hints)||saved.hints.length>saved.moves.length+1)throw Error('Invalid local checkpoint');
  let race=newRace(model,model.challenges.get(saved.challenge),saved.duration,start,saved.targetHint,true,saved.prediction,saved.modifier);
  let previous=0,hint=0;
  function at(offset){
    if(!Number.isFinite(offset)||offset<previous||offset>=saved.duration*1000||saved.start+offset>saved.written+1)throw Error('Invalid checkpoint time');
    previous=offset;
    return start+offset;
  }
  for(let hop=0;hop<=saved.moves.length;hop++){
    if(saved.hints[hint]?.[0]===hop){
      const prior=race;
      race=useLinkHint(model,race,at(saved.hints[hint++][1]));
      if(race===prior)throw Error('Invalid checkpoint hint');
    }
    if(hop===saved.moves.length)break;
    const [paper,offset,returned]=saved.moves[hop];
    if(typeof returned!=='boolean'||typeof paper!=='string')throw Error('Invalid checkpoint move');
    const before=race;
    race=returned?backtrack(model,race,at(offset)):move(model,race,paper,at(offset));
    if(race===before||race.current!==paper||race.status!=='running')throw Error('Invalid checkpoint route');
  }
  if(hint!==saved.hints.length)throw Error('Invalid checkpoint hints');
  return expire(race,now);
}
