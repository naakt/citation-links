import {dailyChallenge,VERSION_RE,shareFragment,linked,completedRaceCost,racePoints,formatTime} from '../../shared/play/core.mjs';

export const setSize=3;
export function challengeIndex(model){
  return [...model.challenges.values()].map(challenge=>{
    const start=model.papers.get(challenge.start).title;
    const target=model.papers.get(challenge.target).title;
    const openings=linked(model,challenge.start,challenge.direction).length;
    return {challenge,start,target,openings,search:(start+' '+target).toLowerCase()};
  });
}
export function findChallenges(index,query,direction,choices){
  const words=query.trim().toLowerCase().split(/\s+/);
  return index.filter(({challenge,search,openings})=>
    (!direction||challenge.direction===direction)&&
    (!choices||choices===(openings===1?'one':openings<=4?'few':'many'))&&
    words.every(word=>search.includes(word)));
}

// A class link carries a version and exactly three public challenge IDs.
// It has no route, player identity, search terms or personal bibliography.
export function setFragment(version,ids){
  if(!VERSION_RE.test(version)||version.startsWith('demo-')||ids.length!==setSize||new Set(ids).size!==setSize)
    throw Error('Choose three different public challenges.');
  for(const id of ids)shareFragment(version,id,300);
  return '#'+new URLSearchParams({dataset:version,set:ids.join(',')});
}
export function readSet(hash){
  if(!hash)return null;
  if(hash.length>256)throw Error('This set link is too long.');
  const fields=new URLSearchParams(hash.slice(1));
  const version=fields.get('dataset'),ids=fields.get('set')?.split(',')??[];
  if(fields.size!==2||setFragment(version,ids)!==hash)throw Error('Check the complete set link.');
  return {version,ids};
}

export function dailyResult(entry,model,race,date,ghost){
  if(!entry.active||!['arxiv','computer'].includes(entry.corpus)||race.status!=='complete'||
     race.modifier!=='standard'||race.duration!==300||!race.targetHint||race.predictedHops!==null||
     ghost||race.visualGhost||race.manualHints||race.rescueUsed)return null;
  const daily=dailyChallenge(entry.id,[...model.challenges.values()],date);
  if(daily.id!==race.challenge.id)return null;
  const cost=completedRaceCost(race);
  if(!cost)return null;
  return [
    'Research Race Lite · '+date.toISOString().slice(0,10)+' UTC',
    racePoints(cost)+' points · '+race.moves.length+' hops · '+formatTime(race.endAt-race.startAt,true),
    'Standard · 5 minutes · final-paper hint on · no extra assistance · local score v'+cost.version,
    'Browser result, unverified. Compare the same challenge and settings.'
  ].join('\n');
}
