import {linked,shortest} from '../../shared/play/core.mjs';

// Prefer the two reviewed examples in this edition. Recheck the links so a new
// snapshot can use its own papers without copying challenges into game code.
const examples=['c-218784f3dad27b1b72a0','c-1213975ad8d5cd9bfe24'];
const plans=new WeakMap();
export function starterPlan(model){
  if(plans.has(model))return plans.get(model);
  const groups=[[],[]];
  for(const challenge of model.challenges.values()){
    const {start,target,minHops,direction}=challenge;
    if(minHops!==2||direction!=='both')continue;
    const options=linked(model,start);
    if(options.length<2||options.length>3)continue;
    const good=options.filter(({paper})=>model.outgoing.get(paper.id).has(target)||model.incoming.get(paper.id).has(target));
    if(good.length===options.length)groups[0].push(challenge);
    else if(good.length===1)groups[1].push(challenge);
  }
  const plan=groups.map((group,i)=>group.find(c=>c.id===examples[i])||group[0]||null);
  plans.set(model,plan);
  return plan;
}

function connection(model,from,to){
  const title=id=>'“'+model.papers.get(id).title+'”';
  return model.outgoing.get(from).has(to)
    ?title(from)+' cites '+title(to)+'.'
    :title(to)+' cites '+title(from)+'.';
}

// Only Standard uses the unrestricted graph here. A shortest continuation
// under another modifier may depend on the complete visit history.
export function routeLesson(model,race){
  if(race.modifier!=='standard'||race.status==='running'||race.status==='resolved')return '';
  const {start,target,direction,minHops}=race.challenge;
  let from=start,remaining=minHops;
  for(let i=0;remaining>0;i++){
    const move=race.moves[i];
    if(!move||shortest(model,move.to,target,direction)!==remaining-1){
      const option=linked(model,from,direction).find(({paper})=>shortest(model,paper.id,target,direction)===remaining-1);
      if(!option)return '';
      const point=move?'On hop '+(i+1)+', you chose “'+model.papers.get(move.to).title+'”. ':'From your last paper, ';
      return point+(move?'Try ':'try ')+'“'+option.paper.title+'” for a shortest route. '+connection(model,from,option.paper.id);
    }
    remaining--;
    from=move.to;
  }
  const via=race.moves[0]?.to;
  if(!via)return '';
  return connection(model,start,via)+(race.moves.length>1?' '+connection(model,via,race.moves[1].to):'');
}
