/** Descriptive published and synthetic benchmarks; no wall-clock CI gates. */
import {performance} from 'node:perf_hooks';
import {readFileSync} from 'node:fs';
import {graphModel,linked,move,newRace,filterLinks,report,pageSlice,shortest,legalRaceLinks} from '../../../public-dashboard/play/core.mjs';
import {makeRaceEvidence} from '../../../public-dashboard/play/race-evidence.mjs';
import {projectEvidence,projectEvidenceAsync,CATEGORIES,MAX_RECORDS} from '../../../public-dashboard/play/evidence-store.mjs';
import {citationRouteNeighborhood,citationRouteSegment,citationRoutePage,citationRouteLayout} from '../../../public-dashboard/play/explore-core.mjs';
import {routeGraph,layoutRouteGraph} from '../../../public-dashboard/play/route-graph.mjs';
const root=new URL('../../../public-dashboard/play/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8'));
function measure(fn,n=100){const timings=[];for(let i=0;i<n;i++){const t=performance.now();fn();timings.push(performance.now()-t);}timings.sort((a,b)=>a-b);return {p50:timings[Math.floor(n*.5)],p95:timings[Math.floor(n*.95)]};}
function sample(name,data){
  globalThis.gc?.();const before=process.memoryUsage();
  const t=performance.now(),model=graphModel(data),setupMs=performance.now()-t,c=data.challenges[0];
  globalThis.gc?.();const after=process.memoryUsage();
  const cold=performance.now();const links=linked(model,c.start,c.direction);const firstNeighborsMs=performance.now()-cold;
  const race=newRace(model,c,300,0);
  const exploration=citationRouteNeighborhood(model,c.start,c.target,c.direction);
  const exploreSegment=citationRouteSegment(model,exploration);
  return {name,papers:data.papers.length,edges:data.edges.length,setupMs,firstNeighborsMs,heapDeltaBytes:after.heapUsed-before.heapUsed,rssDeltaBytes:after.rss-before.rss,forcedGC:typeof globalThis.gc==='function',
    exploreBfsAndNeighborhood:measure(()=>citationRouteNeighborhood(model,c.start,c.target,c.direction),20),
    exploreSegment:measure(()=>citationRouteSegment(model,exploration),10),
    exploreGraphPage:measure(()=>citationRouteLayout(citationRoutePage(exploreSegment))),
    verify:measure(()=>shortest(model,c.start,c.target,c.direction),20),
    filter:measure(()=>filterLinks(linked(model,c.start,c.direction),'paper 000')),
    move:measure(()=>move(model,race,links[0].paper.id,1))};
}
const published=manifest.datasets.map(e=>sample(e.id,JSON.parse(readFileSync(new URL(e.file,root),'utf8'))));
const papers=Array.from({length:10000},(_,i)=>({id:String(i),title:'Paper '+String(i).padStart(5,'0'),authors:'Synthetic',year:2020}));
const hub=Array.from({length:9999},(_,i)=>['0',String(i+1)]);
const c={id:'synthetic',start:'0',target:'9999',direction:'both',minHops:1};
const dense=[...hub];
for(let step=1;dense.length<100000;step++)for(let i=1;i<10000&&dense.length<100000;i++)dense.push([String(i),String(1+(i-1+step)%9999)]);
const synthetic=[sample('10k hub',{schemaVersion:1,papers,edges:hub,challenges:[c]}),sample('10k/100k',{schemaVersion:1,papers,edges:dense,challenges:[c]})];
const model=graphModel({schemaVersion:1,papers,edges:hub,challenges:[c]});
const chain=Array.from({length:10000},(_,i)=>({from:String(i%2),to:String(1-i%2),ms:1,totalMs:i+1}));
const race={challenge:c,current:'0',moves:chain,startAt:0,endAt:10000,status:'timeout',targetHint:false};
const dossier=report(model,race);
// Fill the real evidence retention limit with deterministic, legal short races.
const entry=manifest.datasets.find(e=>e.corpus==='arxiv'&&e.active);
const academic=graphModel(JSON.parse(readFileSync(new URL(entry.file,root),'utf8')));
const pool=[...academic.challenges.values()],evidenceRows=[];
for(let i=0;i<MAX_RECORDS;i++){
  const challenge=pool[i%pool.length];
  let race=newRace(academic,challenge,[180,300,600,900][Math.floor(i/pool.length)%4],0,true);
  while(race.status==='running'){
    const remaining=shortest(academic,race.current,challenge.target,challenge.direction);
    const next=legalRaceLinks(academic,race).find(x=>shortest(academic,x.paper.id,challenge.target,challenge.direction)===remaining-1);
    race=move(academic,race,next.paper.id,(race.moves.length+1)*1000);
  }
  const proof=makeRaceEvidence(entry.id,race,academic,new Date(Date.UTC(2026,0,1,0,i)));
  if(!proof)throw Error('Invalid benchmark proof');
  evidenceRows.push({evidence:proof,categories:CATEGORIES});
}
const lookup=new Map([[entry.id,academic]]),state={rows:evidenceRows,rejected:0,unreadable:false};
let replayStart=performance.now();const syncReplay=projectEvidence(state,lookup),syncMs=performance.now()-replayStart;
let timerCallbacks=0;const ticker=setInterval(()=>timerCallbacks++,10);
replayStart=performance.now();const slicedReplay=await projectEvidenceAsync(state,lookup),slicedMs=performance.now()-replayStart;
clearInterval(ticker);
if(syncReplay.accepted!==MAX_RECORDS||slicedReplay.accepted!==MAX_RECORDS)throw Error('Incomplete benchmark replay');
const replay={records:MAX_RECORDS,syncMs,slicedMs,timerCallbacks};
console.log(JSON.stringify({published,synthetic,replay,largeReport:{hops:chain.length,fullTimelineRows:dossier.moves.length,firstPageRows:pageSlice(dossier.moves).items.length,report:measure(()=>report(model,race)),firstPage:measure(()=>pageSlice(dossier.moves)),graph:measure(()=>layoutRouteGraph(routeGraph(model,race))) }},null,2));
