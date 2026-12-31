// Adapt only the server's own route and legal frontier for shared presentation.
// There is deliberately no outgoing/incoming adjacency model in this client.
export function projection(serverRace){
  const {trail,papers,returns,target}=serverRace.route;
  const byId=new Map(papers.map(p=>[p.id,p]));
  for(const p of serverRace.choices)byId.set(p.id,p);
  const backtracks=new Set(returns);
  const race={challenge:{start:trail[0],target},current:trail.at(-1),status:serverRace.status,
    targetHint:target!==null,moves:trail.slice(1).map((to,i)=>({from:trail[i],to,backtrack:backtracks.has(i+1)}))};
  return {model:{papers:byId},race,choices:serverRace.choices.map(p=>({paper:byId.get(p.id),relation:p.relation}))};
}
