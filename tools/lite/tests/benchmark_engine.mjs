/** Descriptive published and synthetic benchmarks; no wall-clock CI gates. */
import {performance} from 'node:perf_hooks';
import {readFileSync} from 'node:fs';
import {graphModel,linked,move,newRace,filterLinks,report,pageSlice,shortest} from '../../../public-dashboard/play/core.mjs';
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
  return {name,papers:data.papers.length,edges:data.edges.length,setupMs,firstNeighborsMs,heapDeltaBytes:after.heapUsed-before.heapUsed,rssDeltaBytes:after.rss-before.rss,forcedGC:typeof globalThis.gc==='function',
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
console.log(JSON.stringify({published,synthetic,largeReport:{hops:chain.length,fullTimelineRows:dossier.moves.length,firstPageRows:pageSlice(dossier.moves).items.length,report:measure(()=>report(model,race)),firstPage:measure(()=>pageSlice(dossier.moves)),graph:measure(()=>layoutRouteGraph(routeGraph(model,race))) }},null,2));
