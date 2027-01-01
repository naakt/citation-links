import {randomInt} from 'node:crypto';
import {DURATIONS,MODIFIERS,modifiedChallenge,randomChallenge,availableHopLengths,validHopPrediction,validModifier} from '../public-dashboard/play/core.mjs';
import {requireThat} from './identity.mjs';

export const PRESENTATIONS=Object.freeze(['list','fog','metro','dungeon','graph','tree']);
export const random=()=>randomInt(0x100000000)/0x100000000;
// The public, digest-validated graph is small. Compute candidate pools once;
// requests filter by cap and never run an unbounded client-supplied graph.
export function createCatalog(model){
  const groups=new Map(Object.keys(MODIFIERS).map(modifier=>[modifier,[...model.challenges.values()]
    .map(c=>modifiedChallenge(model,c,modifier)).filter(Boolean)]));
  const cached=new Map();
  const options=modifier=>{
    requireThat(validModifier(modifier));
    const pool=groups.get(modifier);
    if(cached.has(modifier))return cached.get(modifier);
    const result={durationOptions:DURATIONS,modifiers:Object.entries(MODIFIERS).map(([id,m])=>({id,label:m.label})),
      modifier,hopLengths:availableHopLengths(pool),challenges:pool.map(c=>({id:c.id,minHops:c.minHops,direction:c.direction,
        start:model.papers.get(c.start).title,target:model.papers.get(c.target).title}))};
    cached.set(modifier,result);return result;
  };
  function configure(settings){
    requireThat(settings && typeof settings==='object' && !Array.isArray(settings));
    const keys=['modifier','duration','maxHops','challenge','targetHint','linkHints','predictedHops'];
    requireThat(Object.keys(settings).length===keys.length+Number(Object.hasOwn(settings,'view'))+Number(Object.hasOwn(settings,'edition'))&&keys.every(k=>Object.hasOwn(settings,k)));
    const {modifier,duration,maxHops,challenge,targetHint,linkHints,predictedHops,view='list'}=settings;
    requireThat(PRESENTATIONS.includes(view));
    requireThat(validModifier(modifier)&&DURATIONS.includes(duration)&&Number.isSafeInteger(maxHops)&&maxHops>=2&&maxHops<=model.papers.size&&
      (challenge===null||typeof challenge==='string')&&typeof targetHint==='boolean'&&typeof linkHints==='boolean');
    const eligible=groups.get(modifier).filter(c=>c.minHops<=maxHops);
    const chosen=challenge===null?randomChallenge(eligible,null,maxHops,random):groups.get(modifier).find(c=>c.id===challenge);
    requireThat(chosen && (challenge!==null||predictedHops===null)&&validHopPrediction(predictedHops,chosen.minHops)&&
      (predictedHops===null||linkHints)&&
      (modifier!=='limited'||predictedHops===null||predictedHops<=chosen.minHops+2));
    return {challenge:model.challenges.get(chosen.id),duration,targetHint,linkHints,predictedHops,modifier,view,ranked:false};
  }
  return {options,configure};
}
