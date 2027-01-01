import {$,api,report} from './api.mjs';
import {startPage} from './page.mjs';
import {EXTRA_HOP_COST,formatTime,pageSlice} from '/play/core.mjs';
import {routeGraph,renderRouteGraph,createGraphViewport} from '/play/route-graph.mjs';

const session=startPage();

function item(text){
  const li=document.createElement('li');
  li.textContent=text;
  return li;
}
function paged(id,rows,render){
  const pageSize=20;
  function show(index){
    const page=pageSlice(rows,index,pageSize);
    $(id).replaceChildren(...page.items.map(render));
    $(id).start=page.index*pageSize+1;
    $(id+'-page').textContent=rows.length?'Page '+(page.index+1)+' of '+page.pages:'No hops';
    $(id+'-prev').disabled=page.index===0;
    $(id+'-next').disabled=page.index+1===page.pages;
    $(id+'-prev').onclick=()=>show(page.index-1);
    $(id+'-next').onclick=()=>show(page.index+1);
  }
  show(0);
}
async function load(){
  await session;
  const {dossier:r}=await api('dossier');
  if(!r){$('empty').hidden=false;return;}
  $('report').hidden=false;
  const papers=new Map(r.papers.map(p=>[p.id,p]));
  $('outcome').textContent=(r.daily?'Daily · unranked · ':'')+r.status+' · '+(r.points===null?'Unscored':r.points+' points');
  $('context').textContent=r.hops+' hops · '+formatTime(r.elapsedMs,true)+' elapsed · shortest '+r.minimum+' · destination '+r.destination;
  $('breakdown').hidden=!r.cost;
  if(r.cost){
    const c=r.cost;
    $('cost').replaceChildren(...[
      'Route penalty: '+c.pathCost,'Time reward: '+c.timeReward+' / 400','Time penalty: '+c.timeCost,'Unassisted credit: '+c.hintCredit,
      'Assistance penalty: '+c.assistCost,'Extra hop deduction: '+(EXTRA_HOP_COST*(r.hops-r.minimum)),
      'Prediction credit: '+c.predictionCredit,'Prediction penalty: '+c.predictionPenalty
    ].map(item));
  }
  $('hop-stats').textContent=r.hops?'Fastest '+formatTime(r.fastest,true)+' · average '+formatTime(r.average,true)+
    ' · slowest '+formatTime(r.slowest,true):'No hops recorded.';
  paged('timeline',r.moves,m=>item(papers.get(m.from).title+' → '+papers.get(m.to).title+
    (m.backtrack?' · Return':'')+' · '+formatTime(m.ms,true)+' · elapsed '+formatTime(m.totalMs,true)));
  paged('papers',r.papers,p=>{
    const li=item([p.title,p.authors,p.year].filter(Boolean).join(' · '));
    if(p.counts)li.append(' · '+p.counts.references+' references · '+p.counts.citedBy+' citing papers in this edition');
    if(p.url){const a=document.createElement('a');a.href=p.url;a.textContent='Read paper';a.rel='noreferrer';a.target='_blank';li.append(' · ',a);}
    return li;
  });
  if(r.solution?.length){
    $('solution').hidden=false;
    $('steps').replaceChildren(...r.solution.map(item));
  }
  const viewport=createGraphViewport($('graph'),{toolbar:$('tools'),zoomIn:$('zoom-in'),zoomOut:$('zoom-out'),fitButton:$('fit'),readout:$('scale')});
  $('network').ontoggle=()=>{
    if(!$('network').open)return;
    const race={challenge:{start:r.route[0],target:r.target},moves:r.moves,current:r.route.at(-1),status:r.status};
    renderRouteGraph($('graph'),routeGraph({papers},race,[]),'dossier-network');
    viewport.refresh();viewport.reset();
  };
  $('download').onclick=()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='research-race-dossier.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
}
load().catch(report);
