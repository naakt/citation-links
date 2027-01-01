/** A local replay proves rule consistency, NOT who played or real elapsed time. */
import {COST_VERSION,DURATIONS,validModifier,newRace,move,backtrack,useLinkHint,completedRaceCost,modifiedChallenge,shortest} from '../../shared/play/core.mjs';

export const EVIDENCE_VERSION=1;
export const MAX_EVIDENCE_HOPS=1024;
const VERSION=/^(?:arxiv|computer|local)-[a-f0-9]{24}$/;
const CHALLENGE=/^c-[a-f0-9]{20}$/;
const isoDate=s=>typeof s==='string'&&s.length===24&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const elapsed=(n,d)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<d*1000;
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const fields=['schemaVersion','version','challenge','duration','modifier','targetHint','predictedHops','startedAt','moves','hints'];

/** Reject implausible/malformed evidence before allocating or replaying. */
export function evidenceShape(e){
  if(!(shape(e,fields)||shape(e,[...fields,"costVersion"])&&[5,COST_VERSION].includes(e.costVersion))||e.schemaVersion!==EVIDENCE_VERSION||typeof e.version!=='string'||!VERSION.test(e.version)||
    typeof e.challenge!=='string'||!CHALLENGE.test(e.challenge)||!DURATIONS.includes(e.duration)||!validModifier(e.modifier)||
    typeof e.targetHint!=='boolean'||(e.modifier==='hardcore'&&e.targetHint)||
    !(e.predictedHops===null||Number.isSafeInteger(e.predictedHops)&&e.predictedHops>0)||!isoDate(e.startedAt)||
    !Array.isArray(e.moves)||e.moves.length<1||e.moves.length>MAX_EVIDENCE_HOPS||
    !Array.isArray(e.hints)||e.hints.length>e.moves.length)return false;
  let previous=0;
  for(const m of e.moves){
    if(!Array.isArray(m)||m.length!==3||typeof m[0]!=='string'||!m[0].length||m[0].length>128||
      !elapsed(m[1],e.duration)||m[1]<previous||typeof m[2]!=='boolean')return false;
    previous=m[1];
  }
  let previousHop=-1;
  for(const h of e.hints){
    if(!Array.isArray(h)||h.length!==2||!Number.isSafeInteger(h[0])||h[0]<=previousHop||h[0]<0||h[0]>=e.moves.length||
      !elapsed(h[1],e.duration)||h[1]<(h[0]?e.moves[h[0]-1][1]:0)||h[1]>e.moves[h[0]][1])return false;
    previousHop=h[0];
  }
  return true;
}

/** Rebuild the race from its pinned challenge using the production rules. */
export function verifyRaceEvidence(e,version,model){
  if(!evidenceShape(e)||e.version!==version||!e.version.startsWith(model?.data?.corpus+'-'))return null;
  try{
    const challenge=model.challenges.get(e.challenge),configured=modifiedChallenge(model,challenge,e.modifier);
    if(!configured||configured.minHops<1||(e.modifier!=='historical'&&shortest(model,configured.start,configured.target,configured.direction)!==configured.minHops))return null;
    let race={...newRace(model,challenge,e.duration,0,e.targetHint,true,e.predictedHops,e.modifier),costVersion:e.costVersion??4},hintIndex=0;
    for(let i=0;i<e.moves.length;i++){
      if(race.status!=='running')return null;
      const hint=e.hints[hintIndex];
      if(hint?.[0]===i){
        const before=race;race=useLinkHint(model,race,hint[1]);hintIndex++;
        if(race===before||race.status!=='running')return null;
      }
      const [to,time,returned]=e.moves[i],before=race;
      race=returned?backtrack(model,race,time):move(model,race,to,time);
      if(race===before||race.current!==to||Boolean(race.moves.at(-1)?.backtrack)!==returned)return null;
    }
    const cost=completedRaceCost(race);
    return cost&&hintIndex===e.hints.length?{race,cost,date:new Date(e.startedAt)}:null;
  }catch{return null;}
}

/** Capture only rule data (no titles, names, URL or free text); exact relative times
 * preserve deadline/hint ordering. The UTC date is client-supplied, not authoritative. */
export function makeRaceEvidence(version,race,model,startedAt){
  if(!race||race.status!=='complete'||race.visualGhost===true||!Array.isArray(race.moves)||race.moves.length>MAX_EVIDENCE_HOPS||
    !(startedAt instanceof Date)||!Number.isFinite(startedAt.getTime()))return null;
  const e={schemaVersion:EVIDENCE_VERSION,version,challenge:race.challenge.id,duration:race.duration,
    modifier:race.modifier??'standard',targetHint:race.targetHint,predictedHops:race.predictedHops??null,
    startedAt:startedAt.toISOString(),moves:race.moves.map(m=>[m.to,m.at-race.startAt,Boolean(m.backtrack)]),
    hints:(race.hintEvents??[]).map(h=>[...h]),...(race.costVersion===4?{}:{costVersion:race.costVersion??COST_VERSION})};
  const verified=verifyRaceEvidence(e,version,model);
  if(!verified||verified.race.manualHints!==race.manualHints||verified.race.rescueUsed!==race.rescueUsed||
    verified.race.endAt!==race.endAt-race.startAt||verified.race.current!==race.current)return null;
  return e;
}
