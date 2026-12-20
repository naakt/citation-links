/** Synthetic hub benchmark; descriptive measurements, not hard CI timing gates. */
import {performance} from 'node:perf_hooks';
import {graphModel,linked,move,newRace,filterLinks} from '../../../public-dashboard/play/core.mjs';
const papers=Array.from({length:10000},(_,i)=>({id:String(i),title:'Paper '+String(i).padStart(5,'0'),authors:'Synthetic',year:2020}));
const edges=Array.from({length:9999},(_,i)=>['0',String(i+1)]);
const c={id:'synthetic',start:'0',target:'9999',direction:'both',minHops:1};
const start=performance.now();const model=graphModel({schemaVersion:1,papers,edges,challenges:[c]});
const setup=performance.now()-start;
function measure(fn,n=200){const timings=[];for(let i=0;i<n;i++){const t=performance.now();fn();timings.push(performance.now()-t);}timings.sort((a,b)=>a-b);return {p50:timings[Math.floor(n*.5)],p95:timings[Math.floor(n*.95)]};}
const cold=performance.now();linked(model,'0','both');const first=performance.now()-cold;
const race=newRace(model,c,300,0);
console.log(JSON.stringify({papers:papers.length,edges:edges.length,setupMs:setup,firstNeighborsMs:first,filter:measure(()=>filterLinks(linked(model,'0','both'),'paper 000')),move:measure(()=>move(model,race,'1',1))},null,2));
