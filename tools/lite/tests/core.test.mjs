import {replayCheckpoint} from '../../../lite/play/race-checkpoint.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {THEME_KEY,normalizeTheme,readThemePreference,saveThemePreference,graphModel,paperCitationCounts,linked,shortest,newRace,move,backtrackTarget,backtrack,expire,report,dailyChallenge,randomChallenge,availableHopLengths,shareFragment,parseFragment,recordScore,readScores,bestScore,raceCost,completedRaceCost,COST_VERSION,SCORE_KEY,LEADERBOARD_KEY,readLeaderboard,personalRecords,favoritePaper,clearLeaderboard,PRACTICE_ROUTE,PRACTICE_STEPS,filterLinks,raceLinks,canReach,readBounded,legalRaceLinks,manualHintRemovalCount,useLinkHint,rescueActive,rescueThreshold,assistancePenalty} from '../../../shared/play/core.mjs';
import {routeGraph,layoutRouteGraph,graphFitScale} from '../../../shared/play/route-graph.mjs';
import {maxPredictedHops,validHopPrediction,hopPredictionOutcome,PREDICTION_EXACT_CREDIT,PREDICTION_ERROR_COST,PREDICTION_MAX_PENALTY} from '../../../shared/play/core.mjs';
import {canonicalPaperURL,readBibliography,saveBibliography,clearBibliography,addLocalPaper,removeLocalPaper,addLocalCitation,removeLocalCitation,buildLocalCollection,BIB_KEY} from '../../../lite/play/bibliography.mjs';
const root=new URL('../../../shared/play/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8'));
const records=manifest.datasets.filter(e=>e.active);
const models=records.map(e=>[e,graphModel(JSON.parse(readFileSync(new URL(e.file,root),'utf8')))]);
const [demo,practice]=models.find(([e])=>e.corpus==='demo');
const c=[...practice.challenges.values()].find(c=>c.start===PRACTICE_ROUTE[0]&&c.target===PRACTICE_ROUTE.at(-1)&&c.direction==='both');
test('every shipped challenge including archived shared links has exactly its advertised shortest path',()=>{for(const e of manifest.datasets){const m=graphModel(JSON.parse(readFileSync(new URL(e.file,root),'utf8')));for(const c of m.challenges.values())assert.equal(shortest(m,c.start,c.target,c.direction),c.minHops);}});
test('directed references do not permit reverse traversal',()=>{assert.equal(linked(practice,'DEMO_2','references').some(x=>x.paper.id==='DEMO_0'),false);assert.equal(linked(practice,'DEMO_2','both').some(x=>x.paper.id==='DEMO_0'),true);});
test('illegal moves rejected; four legal practice transitions and timing recorded',()=>{let r=newRace(practice,c,300,1000);assert.throws(()=>move(practice,r,'DEMO_7',1001));for(let i=1;i<PRACTICE_ROUTE.length;i++)r=move(practice,r,PRACTICE_ROUTE[i],1000+1200*i);assert.equal(r.status,'complete');const stats=report(practice,r);assert.equal(stats.hops,4);assert.equal(stats.elapsedMs,4800);assert.equal(stats.average,1200);assert.equal(stats.papers.length,5);assert.equal(move(practice,r,'DEMO_6',9999),r);});
test('local checkpoint replays legal moves and keeps the original deadline across time origins',()=>{
  const saved={format:1,costVersion:newRace(practice,c,180,0).costVersion,start:10000,written:11000,challenge:c.id,duration:180,targetHint:true,
    prediction:null,modifier:'standard',moves:[[PRACTICE_ROUTE[1],500,false]],hints:[]};
  const restored=replayCheckpoint(saved,practice,11000,800);
  assert.equal(restored.current,PRACTICE_ROUTE[1]);
  assert.equal(restored.moves[0].at-restored.startAt,500);
  assert.equal(restored.deadline+11000,190000);
  assert.equal(replayCheckpoint(saved,practice,200000,1).status,'timeout');
  assert.throws(()=>replayCheckpoint({...saved,moves:[['missing',200,false]]},practice,11000,800));
  assert.throws(()=>replayCheckpoint({...saved,hints:[[2,10]]},practice,11000,800));
});
test('timer expiry cannot be bypassed with a late legal move',()=>{const r=newRace(practice,c,180,0);assert.equal(move(practice,r,'DEMO_2',180000).status,'timeout');assert.equal(expire(r,180000).endAt,180000);assert.equal(report(practice,expire(r,180001)).hops,0);});
test('daily challenge deterministic for UTC date and snapshot; share link round trips',()=>{const list=[...practice.challenges.values()];const day=new Date('2026-04-04T00:01:00Z');assert.equal(dailyChallenge(demo.id,list,day).id,dailyChallenge(demo.id,list,new Date('2026-04-04T23:59:59Z')).id);assert.deepEqual(parseFragment(shareFragment(demo.id,c.id,600)),{version:demo.id,challenge:c.id,duration:600,targetHint:true});assert.throws(()=>parseFragment('#dataset=../../private&challenge=x&seconds=5'));});
test('Shuffle draws each available hop length with equal probability despite unequal bucket sizes',()=>{
  const counts={2:91,3:28,4:1};
  const challenges=Object.entries(counts).flatMap(([h,n])=>Array.from({length:n},(_,i)=>({id:h+'-'+i,minHops:Number(h)})));
  assert.deepEqual(availableHopLengths(challenges),[2,3,4]);
  const observed={2:0,3:0,4:0};
  // Sweep deterministic equal-width quantiles of the first draw instead of flaky sampling.
  for(let i=0;i<3000;i++){
    const draws=[(i+.5)/3000,.99];
    observed[randomChallenge(challenges,'4-0',Infinity,()=>draws.shift()).minHops]++;
  }
  assert.deepEqual(observed,{2:1000,3:1000,4:1000});
  assert.equal(randomChallenge(challenges,'4-0',Infinity,()=>.99).id,'4-0');
  assert.equal(randomChallenge(challenges,'2-0',2,()=>0).id,'2-1');
  assert.equal(randomChallenge(challenges,null,2,()=>0).id,'2-0');
  assert.equal(randomChallenge(challenges,null,2,()=>.99).id,'2-90');
});
test('Shuffle caps and skips absent lengths, including single-length and empty pools',()=>{
  const challenges=[{id:'a',minHops:2},{id:'b',minHops:5},{id:'c',minHops:5},{id:'invalid',minHops:NaN}];
  assert.deepEqual(availableHopLengths(challenges),[2,5]);
  assert.deepEqual(availableHopLengths(challenges,4),[2]);
  assert.equal(randomChallenge(challenges,'a',4,()=>.99).id,'a');
  assert.equal(randomChallenge(challenges,'b',5,()=>.99).id,'c');
  assert.equal(randomChallenge(challenges,null,1),null);
  assert.equal(randomChallenge([],null),null);
});
test('every published hop bucket remains reachable under any eligible cap',()=>{
  for(const [,m] of models){
    const challenges=[...m.challenges.values()],lengths=availableHopLengths(challenges);
    for(const maxHops of lengths){
      const eligible=lengths.filter(h=>h<=maxHops);
      for(const [i,expected] of eligible.entries()){
        const draws=[(i+.5)/eligible.length,.5];
        const chosen=randomChallenge(challenges,null,maxHops,()=>draws.shift());
        assert.equal(chosen.minHops,expected);
        assert.equal(m.challenges.get(chosen.id),chosen);
      }
    }
  }
});
test('only completed real races are recorded locally and personal best is scoped',()=>{const store=new Map();const storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};let r=newRace(practice,c,300,0);assert.equal(recordScore(storage,demo.id,r,practice),false);const [real,m]=models.find(([e])=>e.corpus==='arxiv');const ch=[...m.challenges.values()][0];r=newRace(m,ch,300,0);const queue=[[ch.start]],seen=new Set([ch.start]);let path;while(queue.length){const p=queue.shift(),u=p.at(-1);if(u===ch.target){path=p;break;}for(const x of linked(m,u,ch.direction)){const v=x.paper.id;if(!seen.has(v)){seen.add(v);queue.push([...p,v]);}}}path.slice(1).forEach((v,i)=>{r=move(m,r,v,1000*(i+1));});assert.equal(recordScore(storage,real.id,r,m),true);assert.equal(readScores(storage).length,1);assert.equal(bestScore(readScores(storage),real.id,ch.id,300).hops,ch.minHops);assert.equal(bestScore(readScores(storage),real.id,ch.id,180),null);});

test('guided actions are real adjacent hops; filtering accepts partial and complete titles',()=>{assert.deepEqual(PRACTICE_STEPS.map(s=>s.value),PRACTICE_ROUTE.slice(1));for(let i=0;i<PRACTICE_STEPS.length;i++){const items=linked(practice,PRACTICE_ROUTE[i],c.direction),next=PRACTICE_STEPS[i].value;assert.ok(items.some(x=>x.paper.id===next));assert.ok(filterLinks(items,practice.papers.get(next).title).some(x=>x.paper.id===next));}const bees=linked(practice,'DEMO_0','both');assert.equal(bees.length,2);assert.ok(filterLinks(bees,'  NAVIGATION ').some(x=>x.paper.id==='DEMO_2'));assert.ok(filterLinks(bees,'demo: navigation algorithms').some(x=>x.paper.id==='DEMO_2'));assert.equal(filterLinks(bees,'missing paper').length,0);});

// Test path geometry against unrelated card rectangles, not just endpoint IDs.
function intersectsCard(a,b,n){
  let lo=0,hi=1;
  for(const [origin,delta,min,max] of [[a.x,b.x-a.x,n.x,n.x+n.w],[a.y,b.y-a.y,n.y,n.y+n.h]]){
    if(delta===0){if(origin<min||origin>max)return false;continue;}
    const t1=(min-origin)/delta,t2=(max-origin)/delta;
    lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));
    if(lo>hi)return false;
  }
  return true;
}
function assertClearEdges(layout){
  for(const edge of layout.edges)for(const card of layout.nodes){
    if(card.id===edge.from||card.id===edge.to)continue;
    for(let i=1;i<edge.points.length;i++)
      assert.equal(intersectsCard(edge.points[i-1],edge.points[i],card),false,edge.from+' → '+edge.to+' crosses '+card.id);
  }
}
test('reported Neural Representation to Graph Theory edge bypasses intermediate Neural Networks card',()=>{
  const challenge=[...practice.challenges.values()].find(c=>c.start==='DEMO_8'&&c.target==='DEMO_12'&&c.direction==='both');
  let race=newRace(practice,challenge,300,0);
  ['DEMO_4','DEMO_8','DEMO_13'].forEach((id,i)=>{race=move(practice,race,id,(i+1)*1000);});
  const g=routeGraph(practice,race,linked(practice,race.current,challenge.direction));
  const l=layoutRouteGraph(g);
  assert.deepEqual(g.nodes.find(n=>n.id==='DEMO_8').visits,[0,2]);
  assert.deepEqual(g.nodes.find(n=>n.id==='DEMO_4').visits,[1]);
  assert.deepEqual(g.nodes.find(n=>n.id==='DEMO_13').visits,[3]);
  assert.deepEqual(g.edges.find(e=>e.from==='DEMO_8'&&e.to==='DEMO_4').steps,[1]);
  assert.deepEqual(g.edges.find(e=>e.from==='DEMO_4'&&e.to==='DEMO_8').steps,[2]);
  const edge=l.edges.find(e=>e.from==='DEMO_8'&&e.to==='DEMO_13');
  assert.deepEqual(edge.steps,[3]);assert.equal(edge.kind,'gutter');
  assert.ok(!g.edges.some(e=>e.from==='DEMO_4'&&e.to==='DEMO_13'));
  assertClearEdges(l);
});
test('all representative serpentine-grid links avoid unrelated card bounds',()=>{
  // Exercise every directed pair over several rows (including reciprocal and row turns).
  const nodes=Array.from({length:15},(_,i)=>({id:String(i),title:'Paper '+i,visits:[i]}));
  const edges=nodes.flatMap(a=>nodes.filter(b=>a.id!==b.id).map(b=>({from:a.id,to:b.id,count:1,steps:[1],reciprocal:true})));
  const l=layoutRouteGraph({nodes,edges});
  assertClearEdges(l);
  for(const e of l.edges)for(const p of e.points){
    assert.ok(p.x>=0&&p.x<=l.width&&p.y>=0&&p.y<=l.height,'edge remains within viewbox');
  }
});

test('route graph deduplicates cycle nodes, counts reciprocal hops, and preserves outgoing branches',()=>{
  const start='DEMO_9',dna='DEMO_10',branch='DEMO_5';
  const race={challenge:{start,target:'DEMO_13',direction:'both'},current:start,moves:[
    {from:start,to:dna},{from:dna,to:start},{from:start,to:dna},{from:dna,to:start}
  ]};
  const choices=linked(practice,race.current,'both');
  assert.ok(choices.some(x=>x.paper.id===branch));
  let g=routeGraph(practice,race,choices),layout=layoutRouteGraph(g);
  assert.equal(g.visitedCount,2);
  assert.equal(g.nodes.filter(n=>n.id===start).length,1);
  assert.equal(g.nodes.filter(n=>n.id===dna).length,1);
  assert.equal(g.edges.find(e=>e.from===start&&e.to===dna).count,2);
  assert.equal(g.edges.find(e=>e.from===dna&&e.to===start).count,2);
  assert.deepEqual(g.edges.find(e=>e.from===start&&e.to===dna).steps,[1,3]);
  assert.deepEqual(g.edges.find(e=>e.from===dna&&e.to===start).steps,[2,4]);
  assert.deepEqual(g.nodes.find(n=>n.id===start).visits,[0,2,4]);
  assert.deepEqual(g.nodes.find(n=>n.id===dna).visits,[1,3]);
  assert.deepEqual(g.nodes.find(n=>n.id===branch).visits,[]);
  assert.ok(g.edges.find(e=>e.from===start&&e.to===branch&&e.count===0));
  const f=layout.edges.find(e=>e.from===start&&e.to===dna),r=layout.edges.find(e=>e.from===dna&&e.to===start);
  assert.ok(f.reciprocal&&r.reciprocal);assert.notEqual(f.d,r.d);assert.notEqual(f.label.y,r.label.y);
  race.moves.push({from:start,to:branch});race.current=branch;
  g=routeGraph(practice,race,linked(practice,branch,'both'));
  assert.equal(g.visitedCount,3);
  assert.equal(g.edges.find(e=>e.from===start&&e.to===branch).count,1);
  assert.equal(g.edges.find(e=>e.from===start&&e.to===dna).count,2);
  assert.equal(g.edges.find(e=>e.from===dna&&e.to===start).count,2);
  assert.equal(g.nodes.filter(n=>n.current).length,1);
  assert.equal(g.nodes.find(n=>n.current).id,branch);
});

test('race cost v2 assisted mode preserves v1 and rewards both shortest paths and faster finishes',()=>{
  const cost=(hops,elapsedMs)=>raceCost({optimalHops:4,hops,elapsedMs,duration:300});
  assert.deepEqual(cost(4,90000),{version:COST_VERSION,pathCost:0,timeCost:120,timeReward:280,hintCredit:0,assistCost:0,predictionPenalty:0,predictionCredit:0,total:120});
  assert.deepEqual(cost(6,30000),{version:COST_VERSION,pathCost:200,timeCost:40,timeReward:360,hintCredit:0,assistCost:0,predictionPenalty:0,predictionCredit:0,total:340});
  assert.equal(cost(5,30000).total,210);
  assert.equal(cost(4,150000).total,200);
  assert.ok(cost(5,30000).total>cost(4,150000).total,'detours carry an additional deduction');
  assert.ok(cost(4,30000).total<cost(5,30000).total,'same time rewards fewer hops');
  assert.ok(cost(4,30000).total<cost(4,90000).total,'same route rewards faster arrival');
  assert.equal(cost(4,0).total,0);
  assert.equal(cost(4,300000).timeCost,400);
  assert.ok(cost(1000,300000).total>1000);
  for(const [h,t] of [[3,100],[4,-1],[4,300001],[NaN,100],[4,Infinity]])assert.equal(cost(h,t),null);
  assert.equal(raceCost({optimalHops:0,hops:4,elapsedMs:1,duration:300}),null);
  assert.equal(raceCost({optimalHops:4,hops:4,elapsedMs:1,duration:0}),null);
});

test('completed races score every hop, including revisits; incomplete runs do not score',()=>{
  let r=newRace(practice,c,300,0);
  assert.equal(completedRaceCost(r),null);
  assert.equal(completedRaceCost(expire(r,300000)),null);
  const route=['DEMO_2','DEMO_0',...PRACTICE_ROUTE.slice(1)];
  route.forEach((v,i)=>{r=move(practice,r,v,(i+1)*5000);});
  assert.equal(r.status,'complete');assert.equal(r.moves.length,6);
  assert.deepEqual(completedRaceCost(r),{version:COST_VERSION,pathCost:200,timeCost:40,timeReward:360,hintCredit:0,assistCost:0,predictionPenalty:0,predictionCredit:0,total:340});
  assert.equal(completedRaceCost({...r,endAt:r.deadline}),null);
});

test('lowest-cost local best is scoped to the pinned snapshot, challenge and time limit, with deterministic ties',()=>{
  const [real,m]=models.find(([e])=>e.corpus==='arxiv');
  const ch=[...m.challenges.values()][0];
  const base={version:real.id,challenge:ch.id,duration:300,date:'2026-01-01',target:'Test paper',optimalHops:4,costVersion:1};
  const rows=[
    {...base,hops:4,elapsedMs:150000},
    {...base,hops:5,elapsedMs:30000},
    {...base,hops:4,elapsedMs:1,duration:180},
    {...base,hops:4,elapsedMs:1,version:demo.id},
    {...base,hops:4,elapsedMs:1,challenge:'c-'+'0'.repeat(20)},
  ];
  let b=bestScore(rows,base.version,base.challenge,300,4);
  assert.equal(b.hops,5);assert.equal(b.cost.total,160);
  rows.push({...base,hops:4,elapsedMs:120000}); // tie at 160 points; shortest route wins
  b=bestScore(rows,base.version,base.challenge,300,4);
  assert.equal(b.hops,4);assert.equal(b.elapsedMs,120000);
  rows.push({...base,hops:4,elapsedMs:119999}); // same rounded cost; faster finish wins
  assert.equal(bestScore(rows,base.version,base.challenge,300,4).elapsedMs,119999);
  assert.equal(bestScore(rows,base.version,base.challenge,900,4),null);
});

test('legacy finishes remain readable and obtain cost when the pinned shortest route is known',()=>{
  const [real,m]=models.find(([e])=>e.corpus==='arxiv');
  const ch=[...m.challenges.values()][0];
  const legacy={version:real.id,challenge:ch.id,duration:300,elapsedMs:90000,hops:ch.minHops,target:'Test paper',date:'2026-01-01'};
  const rows=[legacy,{...legacy,costVersion:1,optimalHops:ch.minHops,cost:{total:-999}},
    {...legacy,costVersion:1,optimalHops:ch.minHops+1},{...legacy,costVersion:999,optimalHops:ch.minHops}];
  const store=new Map([[SCORE_KEY,JSON.stringify(rows)]]),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const read=readScores(storage);
  assert.equal(read.length,2);
  assert.equal(read[0].optimalHops,undefined);
  assert.equal(read[1].cost,undefined);
  assert.equal(bestScore(read,real.id,ch.id,300,ch.minHops).cost.total,120);
  assert.equal(bestScore([read[0]],real.id,ch.id,300,ch.minHops).cost.total,120);
  assert.equal(raceCost(read[0]),null);
  assert.equal(recordScore(storage,real.id,newRace(m,ch,300,0),m),false);
  assert.equal(recordScore(storage,real.id,expire(newRace(m,ch,300,0),300000),m),false);
});

test('cached neighbor order and direct move preserve all legal directions',()=>{
  for(const [,m] of models){
    for(const id of m.papers.keys()){
      for(const direction of ['both','references']){
        const links=linked(m,id,direction);
        assert.equal(linked(m,id,direction),links);
        assert.deepEqual(new Set(links.map(x=>x.paper.id)),new Set([...m.outgoing.get(id),...(direction==='both'?m.incoming.get(id):[])]));
      }
    }
  }
  assert.equal(filterLinks(linked(practice,'DEMO_0','both'),'2020').length,2);
});
test('reverse reachability agrees with shortest path for every published node and challenge',()=>{
  for(const [,m] of models)for(const ch of m.challenges.values())for(const id of m.papers.keys()){
    assert.equal(canReach(m,id,ch.target,ch.direction),shortest(m,id,ch.target,ch.direction)!==null);
  }
});
test('streamed response strictly bounds data and rejects oversized chunks',async()=>{
  assert.deepEqual([...await readBounded(new Response(new Uint8Array([1,2,3])),3)],[1,2,3]);
  assert.equal((await readBounded(new Response('ab'),4)).byteLength,2);
  let cancelled=false;
  const body=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(4));},cancel(){cancelled=true;}});
  await assert.rejects(readBounded(new Response(body),3),/exceeds allowed size/);
  assert.equal(cancelled,true);
});

const lbVersion='arxiv-'+'1'.repeat(24),lbId='c-'+'1'.repeat(20);
const lbModel=graphModel({schemaVersion:1,corpus:'arxiv',papers:['start','linkA','linkB','target'].map(id=>({id,title:id})),
  edges:[['start','linkA'],['start','linkB'],['linkB','linkA'],['linkA','target']],
  challenges:[{id:lbId,start:'start',target:'target',direction:'both',minHops:2}]});
const lbChallenge=lbModel.challenges.get(lbId);
function lbFinish(route,elapsed,duration=300,targetHint=true){
  let r=newRace(lbModel,lbChallenge,duration,0,targetHint);
  route.forEach((v,i)=>{r=move(lbModel,r,v,Math.round(elapsed*(i+1)/route.length));});return r;
}
function lbStorage(){
  const data=new Map();
  return {data,getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
test('leaderboard preserves old extrema and lowest cost after 50 recent finishes roll off',()=>{
  const storage=lbStorage(),date=new Date('2026-01-01');
  const save=(path,t,d=300)=>assert.equal(recordScore(storage,lbVersion,lbFinish(path,t,d),lbModel,date),true);
  save(['linkB','linkA','target'],1000);save(['linkA','target'],120000);save(['linkA','target'],10000);
  for(let i=0;i<55;i++)save(['linkA','target'],30000);
  const board=readLeaderboard(storage),s=personalRecords(board,lbVersion,lbId,300,2);
  assert.equal(board.history.length,50);assert.equal(s.finishes,58);assert.equal(s.fastestMs,1000);assert.equal(s.slowestMs,120000);
  assert.equal(s.best.elapsedMs,10000);assert.equal(s.best.cost.total,13);
  assert.equal(personalRecords(board,lbVersion,lbId,180,2),null);
  assert.equal(personalRecords(board,'arxiv-'+'2'.repeat(24),lbId,300,2),null);
  assert.equal(personalRecords(board,lbVersion,'c-'+'2'.repeat(20),300,2),null);
  assert.deepEqual(favoritePaper(board,lbVersion,lbModel),{id:'linkA',title:'linkA',count:58});
  assert.equal(storage.getItem(SCORE_KEY),undefined);assert.ok(storage.getItem(LEADERBOARD_KEY));
  save(['linkA','target'],20000,180);assert.equal(personalRecords(readLeaderboard(storage),lbVersion,lbId,180,2).finishes,1);
});
test('leaderboard migration keeps legacy times and derives old scores without inventing favorite data',()=>{
  const storage=lbStorage(),base={version:lbVersion,challenge:lbId,duration:300,target:'target',date:'2026-01-01',hops:2};
  storage.setItem(SCORE_KEY,JSON.stringify([{...base,elapsedMs:2000},{...base,elapsedMs:50000,optimalHops:2,costVersion:1}]));
  let board=readLeaderboard(storage),s=personalRecords(board,lbVersion,lbId,300,2);
  assert.equal(s.fastestMs,2000);assert.equal(s.slowestMs,50000);assert.equal(s.best.elapsedMs,2000);assert.equal(s.finishes,2);
  assert.equal(favoritePaper(board,lbVersion,lbModel),null);
  assert.equal(recordScore(storage,lbVersion,lbFinish(['linkA','target'],30000),lbModel),true);
  board=readLeaderboard(storage);s=personalRecords(board,lbVersion,lbId,300,2);
  assert.equal(s.finishes,3);assert.equal(s.best.elapsedMs,30000);assert.equal(s.legacyBest.elapsedMs,2000);assert.equal(favoritePaper(board,lbVersion,lbModel).count,1);
  assert.equal(clearLeaderboard(storage),true);assert.equal(readScores(storage).length,0);assert.equal(readLeaderboard(storage).records.length,0);
  assert.equal(storage.getItem(SCORE_KEY),undefined);assert.equal(storage.getItem(LEADERBOARD_KEY),undefined);
});
test('favorite only counts selected intermediate links, including legitimate revisits; incomplete/demo races never mutate storage',()=>{
  const storage=lbStorage();
  const loop=lbFinish(['linkA','start','linkA','target'],5000);
  assert.equal(recordScore(storage,lbVersion,loop,lbModel),true);
  assert.deepEqual(favoritePaper(readLeaderboard(storage),lbVersion,lbModel),{id:'linkA',title:'linkA',count:2});
  const counts=readLeaderboard(storage).favorites[0].counts;assert.deepEqual(counts,[['linkA',2],['start',1]]);
  const before=storage.getItem(LEADERBOARD_KEY);
  assert.equal(recordScore(storage,lbVersion,expire(newRace(lbModel,lbChallenge,300,0),300000),lbModel),false);
  assert.equal(recordScore(storage,demo.id,newRace(practice,c,300,0),practice),false);
  assert.equal(storage.getItem(LEADERBOARD_KEY),before);
  const failing={getItem:()=>{throw Error('disabled')},setItem:()=>{throw Error('quota')},removeItem:()=>{throw Error('disabled')}};
  assert.deepEqual(readLeaderboard(failing).history,[]);
  assert.equal(recordScore(failing,lbVersion,loop,lbModel),false);assert.equal(clearLeaderboard(failing),false);
  storage.setItem(LEADERBOARD_KEY,'{broken');assert.deepEqual(readLeaderboard(storage).history,[]);
});

test('paper citation counts are directed snapshot degrees, not visits, with real zero and missing distinguished',()=>{
  const m=graphModel({schemaVersion:1,corpus:'arxiv',papers:['A','B','C','D'].map(id=>({id,title:id})),
    edges:[['A','B'],['A','C'],['D','A']],challenges:[{id:'one',start:'A',target:'B',direction:'both',minHops:1}]});
  assert.deepEqual(paperCitationCounts(m,'A'),{references:2,citedBy:1});
  assert.deepEqual(paperCitationCounts(m,'B'),{references:0,citedBy:1});
  assert.deepEqual(paperCitationCounts(m,'D'),{references:1,citedBy:0});
  assert.equal(paperCitationCounts(m,'unknown'),null);
  assert.equal(paperCitationCounts(null,'A'),null);
  assert.equal(paperCitationCounts(practice,PRACTICE_ROUTE[0]),null);
  const [,real]=models.find(([e])=>e.corpus==='arxiv');
  const archived=manifest.datasets.find(e=>e.corpus==='arxiv'&&!e.active);
  const old=graphModel(JSON.parse(readFileSync(new URL(archived.file,root),'utf8')));
  for(const [id,refs,oldCited,newCited] of [['ARXIV:1706.03762',13,3,9],['ARXIV:1810.04805',2,1,5]]){
    assert.deepEqual(paperCitationCounts(old,id),{references:refs,citedBy:oldCited});
    assert.deepEqual(paperCitationCounts(real,id),{references:refs,citedBy:newCited});
  }
});

test('theme preference is independent of scores, valid, persistent, and resilient to denied storage',()=>{
  const storage=lbStorage();assert.equal(readThemePreference(storage),'system');
  assert.equal(saveThemePreference(storage,'dark'),true);
  assert.equal(storage.getItem(THEME_KEY),'dark');assert.equal(readThemePreference(storage),'dark');
  assert.equal(saveThemePreference(storage,'light'),true);assert.equal(readThemePreference(storage),'light');
  assert.equal(normalizeTheme('unknown'),'system');storage.setItem(THEME_KEY,'unexpected');assert.equal(readThemePreference(storage),'system');
  assert.equal(saveThemePreference(storage,'system'),true);clearLeaderboard(storage);assert.equal(readThemePreference(storage),'system');
  const failing={getItem:()=>{throw Error('disabled')},setItem:()=>{throw Error('disabled')}};
  assert.equal(readThemePreference(failing),'system');assert.equal(saveThemePreference(failing,'dark'),false);
});

test('target hint pins only a matching, legally adjacent target ahead of pagination; no hint preserves alphabetical order',()=>{
  const items=Object.freeze(Array.from({length:80},(_,i)=>({paper:{id:'p'+i,title:'Paper '+String(i).padStart(2,'0')},relation:'Reference'})));
  assert.equal(raceLinks(items,'','p79',true)[0].paper.id,'p79');
  assert.equal(raceLinks(items,'','p79',false),items);
  assert.equal(items[0].paper.id,'p0');
  assert.equal(raceLinks(items,'Paper 0','p79',true).length,10);
  assert.equal(raceLinks(items,'Paper 7','p79',true)[0].paper.id,'p79');
  assert.equal(raceLinks(items,'','missing',true),items);
  const directed=linked(practice,'DEMO_2','references');
  assert.ok(!raceLinks(directed,'','DEMO_0',true).some(x=>x.paper.id==='DEMO_0'));
});
test('unassisted mode hides the live graph target marker and stays fixed on transitions',()=>{
  let race=newRace(lbModel,lbChallenge,300,0,false);
  race=move(lbModel,race,'linkA',1000);
  assert.equal(race.targetHint,false);
  const choices=linked(lbModel,race.current,'both');
  assert.equal(routeGraph(lbModel,race,choices).nodes.find(n=>n.id==='target').target,false);
  assert.equal(routeGraph(lbModel,{...race,targetHint:true},choices).nodes.find(n=>n.id==='target').target,true);
  race=move(lbModel,race,'target',2000);
  assert.equal(routeGraph(lbModel,race).nodes.find(n=>n.id==='target').target,true);
});
test('shared URLs retain hint setting; old URLs default assisted; reject invalid or duplicate hint values',()=>{
  const old=shareFragment(demo.id,c.id,300);
  assert.equal(parseFragment(old).targetHint,true);
  const hard=shareFragment(demo.id,c.id,300,false);
  assert.equal(hard,old+'&hint=off');
  assert.deepEqual(parseFragment(hard),{version:demo.id,challenge:c.id,duration:300,targetHint:false});
  for(const suffix of ['&hint=bad','&hint=off&hint=off','&extra=off','&seconds=300'])assert.throws(()=>parseFragment(old+suffix));
});
test('unassisted credit is rounded 20% of remaining time reward, not hops; completed races only',()=>{
  const cost=raceCost({optimalHops:4,hops:5,elapsedMs:90000,duration:300,targetHint:false});
  assert.deepEqual(cost,{version:COST_VERSION,pathCost:120,timeCost:120,timeReward:280,hintCredit:56,assistCost:0,predictionPenalty:0,predictionCredit:0,total:234});
  assert.equal(raceCost({optimalHops:4,hops:4,elapsedMs:0,duration:300,targetHint:false}).total,0);
  assert.equal(raceCost({optimalHops:4,hops:4,elapsedMs:300000,duration:300,targetHint:false}).hintCredit,0);
  assert.equal(raceCost({optimalHops:4,hops:4,elapsedMs:90000,duration:300,targetHint:'off'}),null);
  const hard=lbFinish(['linkA','target'],90000,300,false);
  assert.equal(completedRaceCost(hard).total,64);
  assert.equal(completedRaceCost(expire(newRace(lbModel,lbChallenge,300,0,false),300000)),null);
});
test('v1 durable best migrates as assisted, v2 unassisted credit survives history rollover',()=>{
  const storage=lbStorage(),base={version:lbVersion,challenge:lbId,duration:300,target:'target',date:'2026-01-01',hops:2,optimalHops:2,costVersion:1,elapsedMs:90000};
  storage.setItem(LEADERBOARD_KEY,JSON.stringify({schemaVersion:1,history:[base],legacy:[],favorites:[],records:[
    {version:lbVersion,challenge:lbId,duration:300,fastestMs:90000,slowestMs:90000,finishes:1,best:base}
  ]}));
  let board=readLeaderboard(storage);
  assert.equal(board.history[0].targetHint,true);
  assert.equal(personalRecords(board,lbVersion,lbId,300,2).best.cost.total,120);
  assert.equal(recordScore(storage,lbVersion,lbFinish(['linkA','target'],100000,300,false),lbModel),true);
  for(let i=0;i<52;i++)assert.equal(recordScore(storage,lbVersion,lbFinish(['linkA','target'],120000),lbModel),true);
  board=readLeaderboard(storage);
  const r=personalRecords(board,lbVersion,lbId,300,2);
  assert.equal(r.finishes,54);assert.equal(r.fastestMs,90000);assert.equal(r.slowestMs,120000);
  assert.equal(r.best.targetHint,false);assert.equal(r.best.cost.total,80);
  assert.equal(board.history.some(x=>x.targetHint===false),false);
});

test('graph overview fits both axes without enlarging small graphs',()=>{
  assert.equal(graphFitScale(1200,600,300,450),.25);
  assert.equal(graphFitScale(1200,2400,300,420),.175);
  assert.equal(graphFitScale(1200,600,800,195),.325);
  assert.equal(graphFitScale(204,108,500,450),1);
  assert.equal(graphFitScale(1200,600,0,450),1);
  const layout=layoutRouteGraph({nodes:Array.from({length:48},(_,i)=>({id:String(i)})),edges:[]});
  for(const [w,h] of [[250,400],[320,445],[780,240]]){
    const scale=graphFitScale(layout.width,layout.height,w,h);
    assert.ok(Math.floor(layout.width*scale)<=w);
    assert.ok(Math.floor(layout.height*scale)<=h);
  }
});


const aidId='c-'+'2'.repeat(20);
const aidModel=graphModel({schemaVersion:1,corpus:'arxiv',
  papers:['start','middle','target',...Array.from({length:9},(_,i)=>'leaf'+i)].map(id=>({id,title:id})),
  edges:[['start','middle'],['middle','target'],...Array.from({length:9},(_,i)=>['start','leaf'+i])],
  challenges:[{id:aidId,start:'start',target:'target',direction:'both',minHops:2},
    {id:'directed',start:'start',target:'target',direction:'references',minHops:2}]});
const aidChallenge=aidModel.challenges.get(aidId);
test('manual hint floors 30% of full legal links, keeps a shortest hop and cannot re-roll or bypass hidden options',()=>{
  let r=newRace(aidModel,aidChallenge,300,0,false);
  assert.equal(manualHintRemovalCount(aidModel,r),3);
  const old=linked(aidModel,'start','both');
  r=useLinkHint(aidModel,r,100);
  assert.equal(r.hiddenLinks.length,3);assert.equal(r.manualHints,1);
  assert.equal(legalRaceLinks(aidModel,r).length,7);
  assert.equal(linked(aidModel,'start','both'),old);
  assert.ok(legalRaceLinks(aidModel,r).some(x=>x.paper.id==='middle'));
  assert.equal(useLinkHint(aidModel,r,200),r);
  assert.equal(assistancePenalty(r),50);
  assert.equal(raceLinks(legalRaceLinks(aidModel,r),r.hiddenLinks[0],r.challenge.target,false).length,0);
  assert.throws(()=>move(aidModel,r,r.hiddenLinks[0],200),/removed/);
  r=move(aidModel,r,'middle',1000);
  assert.equal(r.hiddenLinks.length,0);
  assert.equal(manualHintRemovalCount(aidModel,r),0);
  assert.equal(useLinkHint(aidModel,r,1100),r);
  r=move(aidModel,r,'target',90000);
  assert.equal(completedRaceCost(r).total,114);
  assert.equal(completedRaceCost(r).assistCost,50);
  const store=lbStorage();assert.ok(recordScore(store,lbVersion,r,aidModel));
  const history=readScores(store);
  assert.equal(history[0].manualHints,1);
  assert.equal(history[0].rescueUsed,false);
  assert.equal(personalRecords(readLeaderboard(store),lbVersion,aidId,300,2).best.cost.total,114);
});
test('automatic rescue starts at exactly 3x shortest hops, floors 80%, retains route and charges once',()=>{
  let r=newRace(aidModel,aidChallenge,300,0);
  assert.equal(rescueThreshold(r),6);
  for(let i=1;i<=5;i++)r=move(aidModel,r,i%2?'leaf0':'start',i*1000);
  assert.equal(rescueActive(r),false);assert.equal(assistancePenalty(r),0);
  r=move(aidModel,r,'start',6000);assert.equal(rescueActive(r),true);
  assert.equal(r.hiddenLinks.length,8);assert.equal(legalRaceLinks(aidModel,r).length,2);
  assert.equal(r.rescueUsed,true);assert.equal(assistancePenalty(r),150);
  assert.equal(manualHintRemovalCount(aidModel,r),0);
  assert.equal(useLinkHint(aidModel,r,6100),r);
  assert.ok(legalRaceLinks(aidModel,r).some(x=>x.paper.id==='middle'));
  r=move(aidModel,r,'middle',7000);assert.equal(legalRaceLinks(aidModel,r).length,1);
  assert.equal(legalRaceLinks(aidModel,r)[0].paper.id,'target');
  assert.equal(assistancePenalty(r),150);
  r=move(aidModel,r,'target',90000);assert.equal(completedRaceCost(r).assistCost,150);
  assert.equal(completedRaceCost(r).total,1020);
  const storage=lbStorage();assert.ok(recordScore(storage,lbVersion,r,aidModel));
  assert.equal(readScores(storage)[0].rescueUsed,true);
  assert.equal(personalRecords(readLeaderboard(storage),lbVersion,aidId,300,2).best.cost.total,1020);
});
test('assistance respects direction, no fee on an unreachable paper or disabled guided practice, and no scoring on expiry',()=>{
  let r=newRace(aidModel,aidModel.challenges.get('directed'),300,0,true);
  r=useLinkHint(aidModel,r,100);
  assert.equal(r.hiddenLinks.length,3);assert.ok(legalRaceLinks(aidModel,r).some(x=>x.paper.id==='middle'));
  const leaf=legalRaceLinks(aidModel,r).find(x=>x.paper.id!=='middle').paper.id;
  r=move(aidModel,r,leaf,200);
  assert.equal(manualHintRemovalCount(aidModel,r),0);
  assert.equal(useLinkHint(aidModel,r,300),r);
  assert.equal(completedRaceCost(useLinkHint(aidModel,r,r.deadline)),null);
  let guided=newRace(aidModel,aidChallenge,300,0,true,false);
  assert.equal(useLinkHint(aidModel,guided,100),guided);
  for(let i=1;i<=6;i++)guided=move(aidModel,guided,i%2?'leaf0':'start',i*1000);
  assert.equal(rescueActive(guided),false);assert.equal(guided.hiddenLinks.length,0);
});
test('v2 storage migrates unchanged and v3 assistance penalties cannot disappear or overflow the base cap',()=>{
  const storage=lbStorage(),base={version:lbVersion,challenge:lbId,duration:300,target:'target',date:'2026-01-01',hops:2,optimalHops:2,costVersion:2,targetHint:false,elapsedMs:90000};
  storage.setItem(SCORE_KEY,JSON.stringify([base,{...base,costVersion:3,manualHints:-1,rescueUsed:false}]));
  const rows=readScores(storage);assert.equal(rows.length,1);assert.equal(rows[0].manualHints,0);
  assert.equal(bestScore(rows,lbVersion,lbId,300,2).cost.total,96);
  const input={optimalHops:2,hops:12,elapsedMs:299999,duration:300,manualHints:3,rescueUsed:true};
  assert.equal(raceCost(input).total,1700);
  assert.equal(raceCost({...input,manualHints:7}),null);
  assert.equal(raceCost({...input,hops:6,rescueUsed:true}),null);
});

test('hop prediction uses the verified shortest route and rejects unrealistic, fractional and stale guesses',()=>{
  assert.equal(maxPredictedHops(4),8);
  assert.equal(maxPredictedHops(2),4);
  assert.equal(validHopPrediction(null,4),true);
  for(const guess of [0,3,-1,4.5,NaN,Infinity,'4',9,99])assert.equal(validHopPrediction(guess,4),false);
  for(const guess of [4,5,8])assert.equal(validHopPrediction(guess,4),true);
  assert.equal(validHopPrediction(1,0),false);
  assert.equal(raceCost({optimalHops:4,hops:4,elapsedMs:90000,duration:300,predictedHops:99}),null);
  assert.throws(()=>newRace(practice,c,300,0,true,true,99),/Invalid race/);
});
test('exact prediction earns a fixed capped credit, never negative or higher for extra hops',()=>{
  const cost=(hops,guess,elapsedMs=90000)=>raceCost({optimalHops:4,hops,elapsedMs,duration:300,predictedHops:guess});
  assert.equal(cost(4,null).total,120);
  assert.equal(cost(4,4).predictionCredit,PREDICTION_EXACT_CREDIT);
  assert.equal(cost(4,4).total,95);
  assert.equal(cost(8,8).predictionCredit,PREDICTION_EXACT_CREDIT);
  assert.ok(cost(8,8).total>cost(4,4).total);
  assert.equal(cost(4,4,0).total,0);
  assert.equal(cost(4,4,0).predictionCredit,0);
  assert.equal(cost(4,4,750).predictionCredit,1);
});
test('overshooting and undershooting incur the same absolute-error cost; large errors are capped',()=>{
  const base={optimalHops:4,elapsedMs:90000,duration:300};
  const under=raceCost({...base,hops:4,predictedHops:6}),over=raceCost({...base,hops:8,predictedHops:6});
  assert.equal(under.predictionPenalty,2*PREDICTION_ERROR_COST);
  assert.equal(over.predictionPenalty,under.predictionPenalty);
  assert.equal(under.predictionCredit,0);assert.equal(over.predictionCredit,0);
  assert.deepEqual(hopPredictionOutcome(6,4,4),{guess:6,actual:4,difference:-2,outcome:'under',penalty:50});
  assert.equal(hopPredictionOutcome(6,8,4).outcome,'over');
  assert.equal(raceCost({...base,hops:99,predictedHops:4}).predictionPenalty,PREDICTION_MAX_PENALTY);
  assert.equal(raceCost({...base,hops:99,predictedHops:null}).predictionPenalty,0);
});
test('prediction is locked in the race, counts every citation transition, never scores timeout or guided practice',()=>{
  let r=newRace(practice,c,300,0,true,true,4);
  assert.equal(r.predictedHops,4);assert.equal(completedRaceCost(r),null);
  assert.equal(completedRaceCost(expire(r,300000)),null);
  const route=['DEMO_2','DEMO_0',...PRACTICE_ROUTE.slice(1)];
  route.forEach((v,i)=>{r=move(practice,r,v,(i+1)*5000);});
  assert.equal(r.status,'complete');assert.equal(r.predictedHops,4);
  assert.equal(r.moves.length,6);assert.equal(completedRaceCost(r).predictionPenalty,50);
  assert.equal(newRace(practice,c,300,0).predictedHops,null);
  assert.throws(()=>newRace(practice,c,300,0,true,false,4),/Invalid race/);
});
test('v3 migration preserves older scores as unpredicted, v4 stores and validates actual guess and compares adjusted cost',()=>{
  const storage=lbStorage(),base={version:lbVersion,challenge:lbId,duration:300,target:'target',date:'2026-01-01',hops:2,optimalHops:2,costVersion:3,targetHint:true,manualHints:0,rescueUsed:false,elapsedMs:90000};
  const exact={...base,costVersion:4,predictedHops:2,date:'2026-01-02'};
  const miss={...exact,predictedHops:4,date:'2026-01-03'};
  storage.setItem(SCORE_KEY,JSON.stringify([miss,exact,base,{...exact,predictedHops:99},{...exact,predictedHops:undefined}]));
  const board=readLeaderboard(storage);
  assert.equal(board.history.length,3);
  assert.deepEqual(board.history.map(x=>x.predictedHops),[4,2,null]);
  assert.ok(board.history.every(x=>x.costVersion===4));
  assert.equal(raceCost(board.history[2]).total,120);
  assert.equal(personalRecords(board,lbVersion,lbId,300,2).best.cost.total,95);
  assert.equal(raceCost(board.history[0]).total,170);
});
test('completed academic prediction survives persistence and personal best migration',()=>{
  const storage=lbStorage(),[real,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  let r=newRace(m,ch,300,0,true,true,ch.minHops);
  for(let i=0;i<ch.minHops;i++){
    const next=linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===ch.minHops-i-1);
    assert.ok(next);r=move(m,r,next.paper.id,(i+1)*5000);
  }
  assert.ok(recordScore(storage,real.id,r,m));
  const board=readLeaderboard(storage),saved=board.history[0],best=personalRecords(board,real.id,ch.id,300,ch.minHops).best;
  assert.equal(saved.predictedHops,ch.minHops);
  assert.equal(best.predictedHops,ch.minHops);
  assert.deepEqual(best.cost,completedRaceCost(r));
});

test('bibliography normalizes identifiers, rejects unsafe links and duplicates, and persists only allowlisted metadata',async()=>{
  const [entry,model]=models.find(([e])=>e.corpus==='arxiv'),base=model.data,storage=lbStorage();
  assert.equal(canonicalPaperURL('arXiv:1706.03762v7'),'https://arxiv.org/abs/1706.03762');
  assert.equal(canonicalPaperURL('https://arxiv.org/pdf/1706.03762v7.pdf'),'https://arxiv.org/abs/1706.03762');
  assert.equal(canonicalPaperURL('DOI:10.1234/Example'),'https://doi.org/10.1234/example');
  for(const url of ['javascript:alert(1)','https://example.org/a','https://arxiv.org.evil.invalid/abs/1706.03762','https://doi.org/10.1234/example?token=x','https://user@doi.org/10.1234/example','https://doi.org/10.1234/example#x'])assert.equal(canonicalPaperURL(url),null);
  const empty=readBibliography(storage);
  await assert.rejects(addLocalPaper(empty,base,{url:'1706.03762v2',title:'Duplicate'}),/already/);
  const bib=await addLocalPaper(empty,base,{url:'10.1234/synthetic-fixture',title:'Synthetic local paper',authors:'Fixture author',year:'2024',extra:'ignored'});
  assert.equal(bib.papers[0].year,2024);assert.equal(bib.papers[0].extra,undefined);
  await assert.rejects(addLocalPaper(bib,base,{url:'https://doi.org/10.1234/SYNTHETIC-FIXTURE',title:'Duplicate'}),/already/);
  await assert.rejects(addLocalPaper(bib,base,{url:'10.1234/other',title:'',year:2024}),/title/);
  saveBibliography(storage,bib);assert.deepEqual(readBibliography(storage),bib);
  const original=storage.getItem(BIB_KEY);
  assert.throws(()=>saveBibliography(storage,{...bib,edges:[[bib.papers[0].id,bib.papers[0].id]]}),/Invalid/);
  assert.equal(storage.getItem(BIB_KEY),original);
  storage.setItem(BIB_KEY,'bad');assert.throws(()=>readBibliography(storage));
  assert.deepEqual(clearBibliography(storage),empty);
  assert.equal(storage.getItem(BIB_KEY),undefined);
});
test('local collection creates only solvable added-paper challenges and isolates scoring and URL sharing',async()=>{
  const [baseEntry,baseModel]=models.find(([e])=>e.corpus==='arxiv'),base=baseModel.data;
  const before=JSON.stringify(base);
  const storage=lbStorage();
  let bib=await addLocalPaper(readBibliography(storage),base,{url:'10.1234/synthetic-fixture',title:'Synthetic local paper',year:2024});
  const id=bib.papers[0].id,baseId='ARXIV:1706.03762';
  assert.equal(await buildLocalCollection(baseEntry,base,bib),null);
  assert.throws(()=>addLocalCitation(bib,base,baseId,baseId),/different/);
  assert.throws(()=>addLocalCitation(bib,base,id,'not-a-paper'),/different/);
  bib=addLocalCitation(bib,base,id,baseId);
  assert.throws(()=>addLocalCitation(bib,base,id,baseId),/already/);
  const built=await buildLocalCollection(baseEntry,base,bib);
  assert.equal(built.entry.paperCount,base.papers.length+1);assert.equal(built.entry.edgeCount,base.edges.length+1);
  assert.equal(JSON.stringify(base),before);
  assert.ok(built.playableIds.has(id));
  assert.equal((await buildLocalCollection(baseEntry,base,bib)).entry.id,built.entry.id);
  for(const c of built.data.challenges){
    assert.ok(c.start===id||c.target===id);
    assert.equal(shortest(built.model,c.start,c.target,c.direction),c.minHops);
  }
  assert.deepEqual(paperCitationCounts(built.model,id),{references:1,citedBy:0});
  assert.equal(built.model.outgoing.get(id).has(baseId),true);assert.equal(built.model.outgoing.get(baseId).has(id),false);
  const c=built.data.challenges.find(c=>c.start===id&&c.direction==='references'&&c.minHops===2);
  assert.ok(c);
  let r=newRace(built.model,c,300,0,true,true,2);r=move(built.model,r,baseId,1000);r=move(built.model,r,c.target,2000);
  assert.equal(completedRaceCost(r).predictionPenalty,0);
  assert.ok(recordScore(storage,built.entry.id,r,built.model));
  assert.equal(personalRecords(readLeaderboard(storage),built.entry.id,c.id,300,c.minHops).finishes,1);
  assert.equal(personalRecords(readLeaderboard(storage),baseEntry.id,c.id,300,c.minHops),null);
  assert.throws(()=>shareFragment(built.entry.id,c.id,300),/Invalid/);
  assert.throws(()=>parseFragment('#dataset='+built.entry.id+'&challenge='+c.id+'&seconds=300'),/Malformed/);
  assert.equal(await buildLocalCollection(baseEntry,base,removeLocalCitation(bib,id,baseId)),null);
  assert.equal(removeLocalPaper(bib,id).edges.length,0);
  assert.equal(await buildLocalCollection(baseEntry,base,removeLocalPaper(bib,id)),null);
  const modified=addLocalCitation(bib,base,baseId,id);
  assert.notEqual((await buildLocalCollection(baseEntry,base,modified)).entry.id,built.entry.id);
});

const returnId='c-'+'9'.repeat(20);
const returnModel=graphModel({schemaVersion:1,corpus:'arxiv',papers:['start','middle','target','trapA','trapB'].map(id=>({id,title:id})),
  edges:[['start','middle'],['middle','target'],['start','trapA'],['trapA','trapB']],
  challenges:[{id:returnId,start:'start',target:'target',direction:'references',minHops:2}]});
const returnChallenge=returnModel.challenges.get(returnId);
test('dead-end return is restricted, preserves time and every hop, and unwinds a multi-paper detour',()=>{
  let r=newRace(returnModel,returnChallenge,180,1000,true,true,2);
  assert.equal(backtrackTarget(returnModel,r),null);
  assert.equal(backtrack(returnModel,r,1100),r);
  r=move(returnModel,r,'trapA',2000);
  assert.equal(backtrackTarget(returnModel,r),'start');
  assert.throws(()=>move(returnModel,r,'start',2001),/adjacent/);
  r=move(returnModel,r,'trapB',3000);
  assert.equal(backtrackTarget(returnModel,r),'trapA');
  assert.throws(()=>backtrack(returnModel,r,2999),/time/);
  const old=r;
  r=backtrack(returnModel,r,4000);
  assert.equal(old.moves.length,2);
  assert.equal(r.current,'trapA');
  assert.equal(backtrackTarget(returnModel,r),'start');
  r=backtrack(returnModel,r,5000);
  assert.equal(r.current,'start');assert.equal(r.deadline,181000);assert.equal(r.startAt,1000);
  assert.equal(backtrackTarget(returnModel,r),null);
  assert.equal(backtrack(returnModel,r,5001),r);
  assert.deepEqual(report(returnModel,r,5000).route,['start','trapA','trapB','trapA','start']);
  assert.deepEqual(r.moves.slice(2).map(m=>[m.backtrack,m.ms,m.totalMs]),[[true,1000,3000],[true,1000,4000]]);
  const network=routeGraph(returnModel,r,legalRaceLinks(returnModel,r));
  assert.deepEqual(network.edges.find(e=>e.from==='trapB'&&e.to==='trapA').backtrackSteps,[3]);
  assert.deepEqual(network.edges.find(e=>e.from==='trapA'&&e.to==='start').backtrackSteps,[4]);
  assert.deepEqual(network.nodes.find(n=>n.id==='trapA').visits,[1,3]);
  assert.deepEqual(network.nodes.find(n=>n.id==='start').visits,[0,4]);
  assert.equal(linked(returnModel,'trapA','references').some(x=>x.paper.id==='start'),false);
  r=move(returnModel,r,'middle',6000);r=move(returnModel,r,'target',7000);
  assert.equal(r.status,'complete');assert.equal(report(returnModel,r).hops,6);
  assert.equal(report(returnModel,r).elapsedMs,6000);
  const cost=completedRaceCost(r);
  assert.ok(cost.pathCost>0);assert.ok(cost.predictionPenalty>0);
  assert.equal(backtrack(returnModel,r,8000),r);
  const storage=lbStorage();assert.equal(recordScore(storage,lbVersion,r,returnModel),true);
  assert.equal(readScores(storage)[0].hops,6);
  const fav=readLeaderboard(storage).favorites[0].counts;
  assert.equal(new Map(fav).get('trapA'),1);
  assert.equal(new Map(fav).has('start'),false);
});
test('expired dead-end return cannot evade timeout; filtering or a valid route cannot enable backtrack',()=>{
  let r=newRace(returnModel,returnChallenge,180,0);
  r=move(returnModel,r,'trapA',1000);
  const expired=backtrack(returnModel,r,180000);
  assert.equal(expired.status,'timeout');assert.equal(expired.current,'trapA');
  assert.equal(expired.moves.length,1);assert.equal(completedRaceCost(expired),null);
  r=backtrack(returnModel,r,1001);r=move(returnModel,r,'middle',1002);
  assert.equal(backtrackTarget(returnModel,r),null);
  assert.equal(backtrack(returnModel,r,1003),r);
});

test('graph indexing rejects malformed shapes, duplicates and oversized challenge collections before play',()=>{
  const base={schemaVersion:1,papers:[{id:'a',title:'A'},{id:'b',title:'B'}],edges:[['a','b']],challenges:[{id:'test',start:'a',target:'b',direction:'references',minHops:1}]};
  const get=(patch)=>graphModel({...base,...patch});
  for(const patch of [
    {papers:[{id:'a',title:'A'},{id:'a',title:'A'}]},
    {papers:[{id:'a',title:4},{id:'b',title:'B'}]},
    {edges:[['a','b','b']]},{edges:[['a','b'],['a','b']]},{edges:['ab']},
    {challenges:[{...base.challenges[0],minHops:0}]},{challenges:Array(501).fill(base.challenges[0])}
  ])assert.throws(()=>get(patch),/Invalid|limits/);
  const model=get({});assert.equal(shortest(model,'a','b','references'),1);
  assert.equal(shortest(model,'b','a','references'),null);
  assert.equal(shortest(model,'missing','b','references'),null);
});
test('share fragment and bibliography links reject ambiguous or oversized encodings',()=>{
  const fragment=shareFragment(demo.id,c.id,300);
  for(const value of ['#'+ 'x'.repeat(513),fragment.replace('300','3e2'),fragment.replace('300','%20300')])assert.throws(()=>parseFragment(value),/Malformed/);
  for(const value of ['10.1234/one/../two','https://doi.org/10.1234/one/../two','https://doi.org/10.1234/one/%2e%2e/two','https://doi.org/10.1234/one/./two',String.raw`https://doi.org\10.1234/two`])assert.equal(canonicalPaperURL(value),null);
  assert.equal(canonicalPaperURL('10.1234/a.b/c'),'https://doi.org/10.1234/a.b/c');
  assert.throws(()=>readBibliography({getItem:()=>'{invalid private fixture'}),/not valid JSON/);
});
test('large route report does not exceed JavaScript argument limits',()=>{
  const base=newRace(practice,c,300,0);
  const moves=Array.from({length:130000},(_,i)=>({from:base.current,to:base.current,ms:i%2?2:1,at:i,totalMs:i}));
  const r=report(practice,{...base,moves},195000);
  assert.equal(r.hops,130000);assert.equal(r.fastest,1);assert.equal(r.slowest,2);assert.equal(r.average,2);
});

import {PROGRESSION_KEY,readProgression,careerProgress,recordProgression,clearProgression} from '../../../shared/play/progression.mjs';
test('career XP is separate, bounded and awarded only once per public challenge and optimal finish',()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv');
  const ch=[...m.challenges.values()].find(c=>c.direction==='both');
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const finish=(detour=false)=>{
    let r=newRace(m,ch,300,0);let t=0;
    if(detour){const v=linked(m,ch.start,'both').find(x=>x.paper.id!==ch.target).paper.id;r=move(m,r,v,++t*1000);r=move(m,r,ch.start,++t*1000);}
    while(r.status==='running'){const remaining=shortest(m,r.current,ch.target,ch.direction);const v=linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id;r=move(m,r,v,++t*1000);}
    return r;
  };
  assert.equal(recordProgression(storage,entry.id,newRace(m,ch,300,0),m),null);
  const first=recordProgression(storage,entry.id,finish(true),m);assert.equal(first.earned,25*ch.minHops);
  assert.equal(recordProgression(storage,entry.id,finish(true),m).earned,0);
  assert.equal(recordProgression(storage,entry.id,finish(),m).earned,50);
  assert.equal(recordProgression(storage,entry.id,finish(),m).earned,0);
  assert.equal(careerProgress(readProgression(storage)).challenges,1);
  assert.equal(recordProgression(storage,demo.id,finish(),m),null);
  assert.equal(recordProgression(storage,'local-'+'a'.repeat(24),finish(),m),null);
  assert.equal(clearProgression(storage),true);assert.equal(careerProgress(readProgression(storage)).xp,0);
  data.set(PROGRESSION_KEY,'{broken');assert.equal(careerProgress(readProgression(storage)).xp,0);
});

import {ACHIEVEMENTS_KEY,readAchievements,achievementProgress,recordAchievements,clearAchievements} from '../../../shared/play/achievements.mjs';
test('achievement milestones deduplicate challenges, paper visits and UTC days; exclude practice and incomplete races',()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv');
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const day=new Date('2026-12-25T23:59:59Z'),ch=dailyChallenge(entry.id,[...m.challenges.values()],day);
  let r=newRace(m,ch,300,0,false,true,ch.minHops);
  assert.equal(recordAchievements(storage,entry.id,r,m,day),null);
  while(r.status==='running'){const remaining=shortest(m,r.current,ch.target,ch.direction);const v=linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id;r=move(m,r,v,(r.moves.length+1)*1000);}
  const unlocked=recordAchievements(storage,entry.id,r,m,day);
  assert.ok(unlocked.some(a=>a.id==='prediction'));assert.ok(unlocked.some(a=>a.id==='unassisted'));
  assert.deepEqual(recordAchievements(storage,entry.id,r,m,day),[]);
  const badges=achievementProgress(readAchievements(storage));
  assert.equal(badges.find(a=>a.id==='daily').value,1);assert.equal(badges.find(a=>a.id==='optimal').value,1);
  assert.equal(badges.find(a=>a.id==='curator').value,ch.minHops+1);
  assert.equal(recordAchievements(storage,demo.id,r,m,day),null);
  data.set(ACHIEVEMENTS_KEY,JSON.stringify({schemaVersion:1,flags:['prediction','prediction','invalid'],days:['2026-02-31','2026-02-28','2026-02-28']}));
  assert.deepEqual(readAchievements(storage).flags,['prediction']);assert.deepEqual(readAchievements(storage).days,['2026-02-28']);
  assert.ok(clearAchievements(storage));assert.equal(achievementProgress(readAchievements(storage)).filter(a=>a.unlocked).length,0);
});

import {GHOST_KEY,readGhosts,bestGhost,recordGhost,ghostHopCount,ghostSplit,clearGhosts} from '../../../lite/play/ghost.mjs';
test('Lite reads an existing timing record and keeps its public pace helpers',async()=>{
  const legacy=await import('../../../lite/play/ghost.mjs');
  const shared=await import('../../../shared/play/pace.mjs');
  const version='arxiv-'+'1'.repeat(24), challenge='c-'+'2'.repeat(20);
  const key=[version,challenge,300,'on','standard'].join('|');
  const record={key,times:[110,110,310],manualHints:0,rescueUsed:false};
  const storage={getItem:name=>name==='research-race-lite-ghosts-v1'
    ?JSON.stringify({schemaVersion:1,records:[record]}):null};
  assert.equal(legacy.ghostScope,shared.ghostScope);
  assert.equal(legacy.ghostHopCount,shared.ghostHopCount);
  assert.equal(shared.ghostScope(version,challenge,300,true),key);
  assert.deepEqual(legacy.bestGhost(storage,version,challenge,300,true),record);
  assert.equal(shared.ghostHopCount(record,110),2);
});
test('ghost snapshots retain fastest times, isolate exact scope and reveal only timed hop counts',()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  function complete(ms){let r=newRace(m,ch,300,100);while(r.status==='running'){const remaining=shortest(m,r.current,ch.target,ch.direction);const v=linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id;r=move(m,r,v,100+(r.moves.length+1)*ms);}return r;}
  assert.equal(recordGhost(storage,entry.id,newRace(m,ch,300,0),m),null);
  const first=complete(1200);assert.equal(recordGhost(storage,entry.id,first,m),true);
  const ghost=bestGhost(storage,entry.id,ch.id,300,true);
  assert.deepEqual(ghost.times,first.moves.map(m=>m.totalMs));
  assert.equal(ghostHopCount(ghost,1199),0);assert.equal(ghostHopCount(ghost,1200),1);
  assert.equal(ghostHopCount(ghost,900000),ch.minHops);
  assert.equal(ghostSplit(ghost,complete(1000)),-200*ch.minHops);
  assert.equal(recordGhost(storage,entry.id,complete(1500),m),false);
  assert.equal(recordGhost(storage,entry.id,complete(1000),m),true);
  assert.equal(ghost.times[0],1200);
  assert.equal(bestGhost(storage,entry.id,ch.id,180,true),null);
  assert.equal(bestGhost(storage,entry.id,ch.id,300,false),null);
  assert.equal(bestGhost(storage,entry.id,ch.id,300,true,'hardcore'),null);
  assert.ok(!data.get(GHOST_KEY).includes(ch.start));
  data.set(GHOST_KEY,JSON.stringify({schemaVersion:1,records:[{...ghost,times:[20,10]}]}));assert.equal(readGhosts(storage).length,0);
  assert.ok(clearGhosts(storage));
});

import {MODIFIERS,modifiedChallenge,modifierChallenges,raceCanReach,leaderboardKey} from '../../../shared/play/core.mjs';
function auditDistance(data,c,modifier){
  const adj=new Map(data.papers.map(p=>[p.id,[]]));
  const years=new Map(data.papers.map(p=>[p.id,p.year]));
  const direction=modifier==='references'?'references':modifier==='citing'?'citing':c.direction;
  const allowed=id=>modifier!=='historical'||Number.isInteger(years.get(id))&&years.get(id)<=2019;
  for(const [a,b] of data.edges){
    if(!allowed(a)||!allowed(b))continue;
    if(direction!=='citing')adj.get(a).push(b);
    if(direction!=='references')adj.get(b).push(a);
  }
  if(!allowed(c.start)||!allowed(c.target))return null;
  const seen=new Set([c.start]),queue=[[c.start,0]];
  for(let i=0;i<queue.length;i++){const [id,n]=queue[i];if(id===c.target)return n;for(const next of adj.get(id))if(!seen.has(next)){seen.add(next);queue.push([next,n+1]);}}
  return null;
}
test('every modifier pool, including archived datasets, exposes only independently verified solvable challenges with correct minima',()=>{
  for(const e of manifest.datasets){
    const data=JSON.parse(readFileSync(new URL(e.file,root),'utf8')),m=graphModel(data);
    for(const mode of Object.keys(MODIFIERS)){
      const pool=modifierChallenges(m,mode),byId=new Map(pool.map(c=>[c.id,c]));
      for(const c of data.challenges){
        const expected=auditDistance(data,c,mode);
        if(expected===null||expected<2)assert.equal(byId.has(c.id),false,e.id+' '+mode+' '+c.id);
        else assert.equal(byId.get(c.id)?.minHops,expected,e.id+' '+mode+' '+c.id);
      }
    }
  }
});
test('modifiers enforce engine direction, no repeats, historical dates and hop budgets; hardcore denies assistance',()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv');
  const ch=[...m.challenges.values()].find(c=>c.direction==='both'&&c.minHops>=2);
  const next=linked(m,ch.start,'both').find(x=>x.paper.id!==ch.target).paper.id;
  let r=newRace(m,ch,300,0,true,true,null,'no-repeats');
  r=move(m,r,next,1000);assert.ok(!legalRaceLinks(m,r).some(x=>x.paper.id===ch.start));assert.throws(()=>move(m,r,ch.start,2000),/twice/);assert.equal(backtrackTarget(m,r),null);assert.equal(manualHintRemovalCount(m,r),0);
  r=newRace(m,ch,300,0,true,true,null,'limited');assert.equal(r.hopBudget,ch.minHops+2);
  for(let i=0;i<r.hopBudget;i++)r=move(m,r,i%2===0?next:ch.start,(i+1)*1000);
  assert.equal(r.status,'failed');assert.equal(completedRaceCost(r),null);assert.equal(move(m,r,next,9900),r);
  if(ch.minHops>2)assert.throws(()=>newRace(m,ch,300,0,true,true,ch.minHops+3,'limited'));
  const strict=newRace(m,ch,300,0,true,true,null,'hardcore');assert.equal(strict.targetHint,false);assert.equal(strict.linkHints,false);assert.equal(backtrackTarget(m,strict),null);
  for(const mode of ['references','citing','historical']){
    const variant=modifierChallenges(m,mode)[0];assert.ok(variant,mode);
    r=newRace(m,m.challenges.get(variant.id),300,0,true,true,null,mode);
    assert.ok(raceCanReach(m,r));
    while(r.status==='running'){
      const choices=legalRaceLinks(m,r);
      if(mode==='references')assert.ok(choices.every(x=>m.outgoing.get(r.current).has(x.paper.id)));
      if(mode==='citing')assert.ok(choices.every(x=>m.incoming.get(r.current).has(x.paper.id)));
      if(mode==='historical')assert.ok(choices.every(x=>x.paper.year<=2019));
      const remaining=auditDistance(m.data,{...r.challenge,start:r.current},mode);
      const next=choices.find(x=>auditDistance(m.data,{...r.challenge,start:x.paper.id},mode)===remaining-1);
      assert.ok(next,mode);r=move(m,r,next.paper.id,(r.moves.length+1)*1000);
    }
    assert.equal(r.status,'complete');assert.equal(r.moves.length,variant.minHops);
  }
});
test('modifier scopes never change standard records, career or achievements; shares pin rules',()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  let r=newRace(m,ch,300,0,true,true,null,'hardcore');
  while(r.status==='running'){const remaining=shortest(m,r.current,ch.target,ch.direction);const v=linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id;r=move(m,r,v,(r.moves.length+1)*1000);}
  assert.ok(recordScore(storage,entry.id,r,m));assert.equal(readLeaderboard(storage).records.length,0);assert.equal(readLeaderboard(storage,'hardcore').records.length,1);
  assert.ok(store.has(leaderboardKey('hardcore')));assert.ok(!store.has(LEADERBOARD_KEY));
  assert.equal(recordProgression(storage,entry.id,r,m),null);assert.equal(recordAchievements(storage,entry.id,r,m,new Date()),null);
  assert.ok(recordGhost(storage,entry.id,r,m));assert.ok(bestGhost(storage,entry.id,ch.id,300,false,'hardcore'));assert.equal(bestGhost(storage,entry.id,ch.id,300,false),null);
  const link=shareFragment(entry.id,ch.id,300,true,'hardcore');assert.deepEqual(parseFragment(link),{version:entry.id,challenge:ch.id,duration:300,targetHint:false,modifier:'hardcore'});
  for(const invalid of ['&modifier=bad','&modifier=hardcore','&modifier=__proto__'])assert.throws(()=>parseFragment(link+invalid));
  assert.throws(()=>shareFragment(entry.id,ch.id,300,true,'unknown'));
  assert.ok(clearLeaderboard(storage));assert.equal(readLeaderboard(storage,'hardcore').records.length,0);
});

import {makeRaceEvidence,verifyRaceEvidence,evidenceShape,MAX_EVIDENCE_HOPS} from '../../../lite/play/race-evidence.mjs';
test('race evidence replays exact challenge, timing, prediction and assistance; rejects direct tampering',()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv');
  const ch=[...m.challenges.values()].find(c=>c.direction==='both'&&linked(m,c.start,'both').length>=4);
  const date=new Date('2026-12-25T01:02:03.456Z');
  let r=newRace(m,ch,300,123.25,true,true,ch.minHops);
  r=useLinkHint(m,r,125.5);
  while(r.status==='running'){
    const remaining=shortest(m,r.current,ch.target,ch.direction);
    const next=legalRaceLinks(m,r).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1);
    r=move(m,r,next.paper.id,123.25+(r.moves.length+1)*1000.125);
  }
  const proof=makeRaceEvidence(entry.id,r,m,date);
  assert.ok(proof);assert.equal(proof.hints.length,1);
  const verified=verifyRaceEvidence(proof,entry.id,m);
  assert.deepEqual(verified.cost,completedRaceCost(r));assert.equal(verified.race.manualHints,1);
  for(const patch of [
    {duration:123},{version:'arxiv-'+'0'.repeat(24)},{challenge:'c-'+'0'.repeat(20)},
    {moves:[[ch.target,1,false]]},{moves:proof.moves.map((x,i)=>i===0?[x[0],300000,false]:x)},
    {moves:proof.moves.map((x,i)=>i===1?[x[0],0,false]:x)},
    {hints:[[0,90000]]},{hints:[[0,1],[0,2]]},{modifier:'hardcore'},
    {moves:[...proof.moves,[ch.target,299999,false]]},{xp:5500}
  ])assert.equal(verifyRaceEvidence({...proof,...patch},entry.id,m),null);
  assert.equal(evidenceShape({...proof,moves:Array(MAX_EVIDENCE_HOPS+1).fill(proof.moves[0])}),false);
  assert.equal(makeRaceEvidence(entry.id,{...r,manualHints:0},m,date),null);
  assert.equal(makeRaceEvidence(entry.id,{...r,status:'timeout'},m,date),null);
});

import {EVIDENCE_KEY,EVIDENCE_FORMAT_KEY,memoryStorage,readEvidence,sealLegacyEvidence,saveEvidence,clearEvidenceCategory,clearAllEvidence,projectEvidence,projectEvidenceAsync} from '../../../lite/play/evidence-store.mjs';
import {historyCapacity,removeFinish,MAX_CHARS,MAX_RECORDS} from '../../../lite/play/evidence-store.mjs';
import {capacityText,saveReceipt,removalPreview} from '../../../lite/play/saved-races.mjs';

function historyFixture(){
  const [entry,model]=models.find(([e])=>e.corpus==='arxiv');
  const challenge=[...model.challenges.values()][0];
  let race=newRace(model,challenge,300,0);
  while(race.status==='running'){
    const next=linked(model,race.current,challenge.direction).find(({paper})=>
      shortest(model,paper.id,challenge.target,challenge.direction)===challenge.minHops-race.moves.length-1);
    race=move(model,race,next.paper.id,1000*(race.moves.length+1));
  }
  const proof=makeRaceEvidence(entry.id,race,model,new Date('2026-12-25T01:00:00Z'));
  return {model,lookup:new Map([[entry.id,model]]),proof,storage:memoryStorage()};
}

test('storage warnings cover both caps and distinguish opt-out, failed and successful saves',()=>{
  assert.equal(historyCapacity(899,0).near,false);
  assert.equal(historyCapacity(900,0).near,true);
  assert.equal(historyCapacity(1,MAX_CHARS*0.9).near,true);
  assert.equal(historyCapacity(MAX_RECORDS,5).full,true);
  assert.equal(historyCapacity(1,MAX_CHARS).full,true);
  assert.match(capacityText({unreadable:true},null),/unavailable/);
  assert.match(saveReceipt({skipped:true}),/Automatic saving is off/);
  assert.match(saveReceipt({skipped:true,reset:true}),/was reset/);
  assert.match(saveReceipt({result:{reason:'full'}}),/Not saved/);
  assert.match(saveReceipt({result:{ok:true}}),/Race saved/);
});
test('incremental replay matches full replay, including after a category reset',async()=>{
  const {storage,proof,model,lookup}=historyFixture();
  let previous=null;
  for(let i=0;i<5;i++){
    if(i===3)await clearEvidenceCategory(storage,'career');
    const replay={...proof,startedAt:new Date(Date.UTC(2026,1,1,0,i)).toISOString()};
    assert.ok((await saveEvidence(storage,replay,model)).ok);
    const state=await readEvidence(storage);
    const result=await projectEvidenceAsync(state,lookup,{previous});
    const full=projectEvidence(state,lookup);
    assert.equal(result.accepted,i+1);
    for(const key of [PROGRESSION_KEY,ACHIEVEMENTS_KEY,LEADERBOARD_KEY,GHOST_KEY]){
      assert.equal(result.storage.getItem(key),full.storage.getItem(key));
    }
    if(previous)assert.equal(readLeaderboard(previous.result.storage).history.length,i);
    previous={result,state,prefix:JSON.stringify(state.rows)};
  }
  const damaged=JSON.parse(storage.getItem(EVIDENCE_KEY));
  damaged.rows[0].categories=[];
  storage.setItem(EVIDENCE_KEY,JSON.stringify(damaged));
  assert.equal((await saveEvidence(storage,proof,model)).reason,'unreadable');
});
test('reviewing a removal is read-only and a stale tab cannot delete a different finish',async()=>{
  const {storage,proof,model,lookup}=historyFixture();
  await saveEvidence(storage,proof,model);
  const old=storage.getItem(EVIDENCE_KEY),state=await readEvidence(storage);
  const impact=await removalPreview({state,models:lookup,result:projectEvidence(state,lookup)},0);
  assert.match(impact,/XP [1-9]\d* → 0/);
  assert.equal(storage.getItem(EVIDENCE_KEY),old);
  const other={...proof,startedAt:new Date('2026-12-26T01:00:00Z').toISOString()};
  await saveEvidence(storage,other,model);
  const updated=storage.getItem(EVIDENCE_KEY);
  assert.equal((await removeFinish(storage,old,0)).reason,'changed');
  assert.equal((await removeFinish(storage,updated,-1)).reason,'invalid');
  assert.equal(storage.getItem(EVIDENCE_KEY),updated);
  assert.ok((await removeFinish(storage,updated,0)).ok);
  assert.deepEqual((await readEvidence(storage)).rows.map(r=>r.evidence),[other]);
  assert.ok((await removeFinish(storage,storage.getItem(EVIDENCE_KEY),0)).ok);
  assert.equal(storage.getItem(EVIDENCE_KEY),null);
});

test('evidence-backed records ignore edited legacy aggregates, deduplicate, recompute rewards and reset independently',async()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  const storage=memoryStorage();let r=newRace(m,ch,300,0,false,true,ch.minHops);
  while(r.status==='running'){
    const remaining=shortest(m,r.current,ch.target,ch.direction);
    r=move(m,r,linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id,(r.moves.length+1)*1000);
  }
  const proof=makeRaceEvidence(entry.id,r,m,new Date('2026-12-25T01:00:00.000Z')),lookup=new Map([[entry.id,m]]);
  storage.setItem(PROGRESSION_KEY,JSON.stringify({schemaVersion:1,entries:[{key:entry.id+'|'+ch.id,base:150,optimal:true}]}));
  assert.equal(careerProgress(readProgression(projectEvidence(await readEvidence(storage),lookup).storage)).xp,0);
  assert.deepEqual(await saveEvidence(storage,proof,m),{ok:true});
  assert.equal((await saveEvidence(storage,proof,m)).reason,'duplicate');
  let p=projectEvidence(await readEvidence(storage),lookup);
  assert.equal(p.accepted,1);
  assert.equal(readLeaderboard(p.storage).records[0].finishes,1);
  assert.equal(careerProgress(readProgression(p.storage)).xp,Math.max(50,Math.min(150,25*ch.minHops))+50);
  assert.ok(achievementProgress(readAchievements(p.storage)).find(x=>x.id==='prediction').unlocked);
  assert.ok(bestGhost(p.storage,entry.id,ch.id,300,false));
  assert.ok((await clearEvidenceCategory(storage,'career')).ok);
  p=projectEvidence(await readEvidence(storage),lookup);
  assert.equal(careerProgress(readProgression(p.storage)).xp,0);
  assert.equal(readLeaderboard(p.storage).records[0].finishes,1);
  assert.equal(projectEvidence(await readEvidence(storage),new Map()).unavailable,1);
  const tampered=JSON.parse(storage.getItem(EVIDENCE_KEY));
  tampered.rows[0].evidence.moves=[[ch.target,1,false]];
  storage.setItem(EVIDENCE_KEY,JSON.stringify(tampered));
  p=projectEvidence(await readEvidence(storage),lookup);
  assert.equal(p.unreadable,true);assert.equal(readLeaderboard(p.storage).records.length,0);
  storage.setItem(EVIDENCE_KEY,'{broken');
  assert.equal((await readEvidence(storage)).unreadable,true);
  assert.equal((await saveEvidence(storage,proof,m)).reason,'unreadable');
  assert.ok(await clearAllEvidence(storage));assert.equal((await readEvidence(storage)).rows.length,0);
});

test('SHA-256 chain detects content, order, suffix and category edits; v1 seal and serialized writes',async()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  const storage=memoryStorage();let r=newRace(m,ch,300,0);
  while(r.status==='running'){
    const remaining=shortest(m,r.current,ch.target,ch.direction);
    r=move(m,r,linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id,(r.moves.length+1)*1000);
  }
  const first=makeRaceEvidence(entry.id,r,m,new Date('2026-12-25T01:00:00.000Z'));
  const second=makeRaceEvidence(entry.id,r,m,new Date('2026-12-25T01:05:00.000Z'));
  const old=JSON.stringify({schemaVersion:1,rows:[{evidence:first,categories:['scores','career']}]});
  storage.setItem(EVIDENCE_KEY,old);
  assert.equal((await readEvidence(storage)).needsSeal,true);
  assert.ok((await sealLegacyEvidence(storage)).ok);
  assert.equal(storage.getItem(EVIDENCE_FORMAT_KEY),'2');
  const results=await Promise.all([saveEvidence(storage,second,m),saveEvidence(storage,second,m)]);
  assert.equal(results.filter(x=>x.ok).length,1);assert.equal(results.find(x=>!x.ok).reason,'duplicate');
  const good=storage.getItem(EVIDENCE_KEY),parsed=JSON.parse(good);
  assert.equal(parsed.schemaVersion,2);assert.equal(parsed.rows.length,2);
  assert.match(parsed.head,/^[a-f0-9]{64}$/);
  for(const tamper of [
    q=>q.rows[0].evidence.moves[0][1]++,
    q=>q.rows[0].categories.pop(),
    q=>q.rows.reverse(),
    q=>q.rows.pop(),
    q=>q.head='a'.repeat(64)
  ]){
    const bad=JSON.parse(good);tamper(bad);storage.setItem(EVIDENCE_KEY,JSON.stringify(bad));
    assert.equal((await readEvidence(storage)).unreadable,true);
    assert.equal((await saveEvidence(storage,first,m)).reason,'unreadable');
  }
  storage.setItem(EVIDENCE_KEY,old);
  assert.equal((await readEvidence(storage)).unreadable,true);
  assert.ok(await clearAllEvidence(storage));assert.equal((await readEvidence(storage)).rows.length,0);
});

import {createRankedVerifier} from '../ranked-reference/verifier.mjs';
test('unused ranked server reference fails closed and verifies authenticated, sequenced actions with server time',async()=>{
  assert.throws(()=>createRankedVerifier(),/trusted server adapters/);
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  const sessions=new Map();
  // Test-only identity adapter and atomic transaction model. No real accounts,
  // secrets, HTTP endpoints, or assertion that a browser-supplied ID authenticates.
  const owner=Object.freeze({}),other=Object.freeze({});
  let now=10000,queue=Promise.resolve();
  const repository={
    create:async session=>{assert.ok(!sessions.has(session.id));sessions.set(session.id,structuredClone(session));},
    transact:(id,fn)=>{
      const next=queue.then(async()=>{const update=await fn(sessions.get(id));sessions.set(id,structuredClone(update.session));return update.result;});
      queue=next.catch(()=>{});return next;
    }
  };
  const server=createRankedVerifier({authenticate:async context=>context===owner?{subject:'fixture-one'}:context===other?{subject:'fixture-two'}:null,
    loadTrustedSnapshot:async version=>version===entry.id?{bytes:readFileSync(new URL(entry.file,root)),sha256:entry.sha256}:null,repository,now:()=>now});
  const config={version:entry.id,challenge:ch.id,duration:300,modifier:'standard',targetHint:false,predictedHops:ch.minHops};
  await assert.rejects(server.start(null,config),/Authentication required/);
  await assert.rejects(server.start({subject:'fixture-one'},config),/Authentication required/);
  await assert.rejects(server.start(owner,{...config,elapsedMs:0}),/Invalid ranked configuration/);
  await assert.rejects(server.start(owner,{...config,version:'local-'+'a'.repeat(24)}),/Invalid ranked configuration/);
  const corrupted=createRankedVerifier({authenticate:async()=>({subject:'fixture-one'}),loadTrustedSnapshot:async()=>({bytes:new Uint8Array([0]),sha256:entry.sha256}),repository,now:()=>now});
  await assert.rejects(corrupted.start(owner,config),/Pinned public snapshot unavailable/);
  const session=await server.start(owner,config);
  const action={sessionId:session.sessionId,sequence:1,action:'move',destination:ch.target};
  await assert.rejects(server.step(other,action),/session unavailable/);
  await assert.rejects(server.step(owner,{...action,elapsedMs:1}),/Invalid ranked action/);
  await assert.rejects(server.step(owner,{...action,sequence:2}),/Stale/);
  await assert.rejects(server.step(owner,action),/adjacent/);
  let current=ch.start,seq=0,last;
  while(current!==ch.target){
    const remaining=shortest(m,current,ch.target,ch.direction);
    const destination=linked(m,current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id;
    now+=1000;
    const req={sessionId:session.sessionId,sequence:++seq,action:'move',destination};
    if(seq===1){
      const duplicate=await Promise.allSettled([server.step(owner,req),server.step(owner,req)]);
      assert.equal(duplicate.filter(r=>r.status==='fulfilled').length,1);last=duplicate.find(r=>r.status==='fulfilled').value;
    }else last=await server.step(owner,req);
    current=last.current;
  }
  assert.equal(last.status,'complete');assert.equal(last.hops,ch.minHops);
  assert.deepEqual(last.cost,raceCost({optimalHops:ch.minHops,hops:ch.minHops,elapsedMs:seq*1000,duration:300,targetHint:false,predictedHops:ch.minHops}));
  await assert.rejects(server.step(owner,{...action,sequence:seq+1}),/Stale or completed/);
  const timed=await server.start(owner,config);now+=300000;
  const expired=await server.step(owner,{...action,sessionId:timed.sessionId});
  assert.equal(expired.status,'timeout');assert.equal(expired.cost,null);
});

 test('v5 rewards faster finishes in both modes and never mixes historical best costs',()=>{
  for(const hint of [true,false]){
    let previous=null;
    for(let ms=0;ms<=300000;ms+=1000){
      const score=raceCost({optimalHops:4,hops:5,elapsedMs:ms,duration:300,targetHint:hint});
      if(previous){assert.ok(score.timeReward<=previous.timeReward);assert.ok(score.total>=previous.total);assert.ok(score.hintCredit<=previous.hintCredit);}
      previous=score;
    }
  }
  const input={optimalHops:4,hops:4,elapsedMs:90000,duration:300,targetHint:false};
  assert.equal(raceCost({...input,costVersion:4}).total,96);
  assert.equal(raceCost(input).total,64);
  assert.equal(raceCost({...input,elapsedMs:0,manualHints:1}).total,50);
});
test('sealed historical v4 evidence retains hash and cost beside v6 proof',async()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  const storage=memoryStorage();let r=newRace(m,ch,300,0,false);
  while(r.status==='running'){const remaining=shortest(m,r.current,ch.target,ch.direction);r=move(m,r,linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id,(r.moves.length+1)*5000);}
  const newer=makeRaceEvidence(entry.id,r,m,new Date('2026-12-25T01:00:00.000Z'));
  const historical={...newer,startedAt:'2026-12-24T01:00:00.000Z'};delete historical.costVersion;
  const previous='0'.repeat(64),categories=['scores'];
  const canonical=JSON.stringify([historical.schemaVersion,historical.version,historical.challenge,historical.duration,historical.modifier,historical.targetHint,historical.predictedHops,historical.startedAt,historical.moves,historical.hints]);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['research-race-evidence-v2',previous,categories,canonical])));
  const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  storage.setItem(EVIDENCE_KEY,JSON.stringify({schemaVersion:2,rows:[{evidence:historical,categories,previous,hash}],head:hash}));
  storage.setItem(EVIDENCE_FORMAT_KEY,'2');
  assert.equal((await readEvidence(storage)).unreadable,false);
  assert.equal(verifyRaceEvidence(historical,entry.id,m).cost.version,4);
  assert.equal(verifyRaceEvidence({...newer,costVersion:5},entry.id,m).cost.version,5);
  assert.equal(verifyRaceEvidence(newer,entry.id,m).cost.version,6);
  assert.ok((await saveEvidence(storage,newer,m)).ok);
  const p=projectEvidence(await readEvidence(storage),new Map([[entry.id,m]]));
  const result=personalRecords(readLeaderboard(p.storage),entry.id,ch.id,300,ch.minHops);
  assert.equal(result.finishes,2);assert.equal(result.best.cost.version,6);assert.equal(result.legacyBest.cost.version,4);
  assert.equal(JSON.parse(storage.getItem(EVIDENCE_KEY)).rows[0].hash,hash);
});

import {LAYOUT_KEY,readLayout,POLICY_KEY,readPolicy,rotatePolicy,maySave,withLocalWrite,purgePrivateResults,inventory,exportLocalState} from '../../../lite/play/local-state.mjs';
test('layout is local, allowlisted, exported and defaults to automatic on invalid or blocked storage',()=>{
  const storage=lbStorage();
  assert.equal(readLayout(storage),'auto');
  assert.equal(readLayout({getItem(){throw Error('blocked');}}),'auto');
  for(const mode of ['mobile','desktop']){
    storage.setItem(LAYOUT_KEY,mode);
    assert.equal(readLayout(storage),mode);
    assert.equal(JSON.parse(exportLocalState(storage)).values[LAYOUT_KEY],mode);
    assert.ok(inventory(storage).some(group=>group.keys.includes(LAYOUT_KEY)&&group.bytes>0));
  }
  storage.setItem(LAYOUT_KEY,'unknown');
  assert.equal(readLayout(storage),'auto');
});

test('local lifecycle serializes independent writers and a reset invalidates a queued finish',async()=>{
  const storage=lbStorage();let tail=Promise.resolve();
  const locks={request:(key,options,fn)=>{const job=tail.then(fn);tail=job.catch(()=>{});return job;}};
  const epoch=readPolicy(storage).epoch;
  await Promise.all([1,2].map(()=>withLocalWrite(locks,()=>recordScore(storage,lbVersion,lbFinish(['linkA','target'],30000),lbModel))));
  assert.equal(personalRecords(readLeaderboard(storage),lbVersion,lbId,300,2).finishes,2);
  const reset=withLocalWrite(locks,()=>{rotatePolicy(storage,true,()=> 'reset-1');clearLeaderboard(storage);});
  const stale=withLocalWrite(locks,()=>maySave(storage,epoch)&&recordScore(storage,lbVersion,lbFinish(['linkA','target'],30000),lbModel));
  await reset;assert.equal(await stale,false);assert.equal(readLeaderboard(storage).history.length,0);
  rotatePolicy(storage,false,()=> 'paused');assert.equal(maySave(storage,'paused'),false);
  storage.setItem(POLICY_KEY,'{broken');assert.equal(readPolicy(storage),null);assert.equal(maySave(storage,'initial'),false);
  await assert.rejects(withLocalWrite(null,()=>{throw Error('must not run');}),/read-only/);
});
test('private data purge keeps public records and exports only owned keys',()=>{
  const storage=lbStorage(),base={version:lbVersion,challenge:lbId,duration:300,target:'target',date:'2026-01-01',hops:2,elapsedMs:30000};
  storage.setItem(SCORE_KEY,JSON.stringify([base,{...base,version:'local-'+'a'.repeat(24),target:'Private'}]));
  storage.setItem('unrelated','secret');
  purgePrivateResults(storage);
  assert.equal(readLeaderboard(storage).history.length,1);assert.equal(readLeaderboard(storage).history[0].version,lbVersion);
  assert.equal(storage.getItem(SCORE_KEY),undefined);
  assert.ok(inventory(storage).some(g=>g.bytes>0));assert.ok(!exportLocalState(storage).includes('secret'));assert.ok(!exportLocalState(storage).includes('Private'));
});
test('epoch guards the sealed evidence ledger against stale race saves',async()=>{
  const storage=memoryStorage();let queue=Promise.resolve();
  const locks={request:(key,options,fn)=>{const job=queue.then(fn);queue=job.catch(()=>{});return job;}};
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  let r=newRace(m,ch,300,0);while(r.status==='running'){const remaining=shortest(m,r.current,ch.target,ch.direction);r=move(m,r,linked(m,r.current,ch.direction).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id,(r.moves.length+1)*1000);}
  const epoch=readPolicy(storage).epoch,p1=makeRaceEvidence(entry.id,r,m,new Date('2026-12-25T01:00:00Z')),p2=makeRaceEvidence(entry.id,r,m,new Date('2026-12-25T01:01:00Z'));
  const save=p=>withLocalWrite(locks,()=>maySave(storage,epoch)?saveEvidence(storage,p,m):{ok:false,reason:'reset'});
  const results=await Promise.all([save(p1),save(p2)]);assert.ok(results.every(x=>x.ok));
  assert.equal((await readEvidence(storage)).rows.length,2);
  const reset=withLocalWrite(locks,async()=>{rotatePolicy(storage,true,()=> 'reset-new');return clearEvidenceCategory(storage,'scores');});
  const stale=save({...p2,startedAt:'2026-12-25T01:02:00.000Z'});assert.ok((await reset).ok);assert.equal((await stale).reason,'reset');
  const projected=projectEvidence(await readEvidence(storage),new Map([[entry.id,m]]));
  assert.equal(readLeaderboard(projected.storage).records.length,0);assert.ok(careerProgress(readProgression(projected.storage)).xp>0);
});

import {pageSlice} from '../../../shared/play/core.mjs';
test('large report pages preserve every item and bound visible rows',()=>{
  const data=Array.from({length:10001},(_,i)=>i);
  for(const size of [40,12]){
    const all=[]; const first=pageSlice(data,0,size);
    for(let i=0;i<first.pages;i++){const p=pageSlice(data,i,size);assert.ok(p.items.length<=size);all.push(...p.items);}
    assert.deepEqual(all,data);assert.equal(pageSlice(data,Infinity,size).index,0);assert.equal(pageSlice(data,99999,size).end,data.length);
  }
  assert.deepEqual(pageSlice([],0,40).items,[]);
});

test('achievement boundaries: four-hop optimum with detour, paid hints, backtrack and UTC start date',()=>{
  const storage=lbStorage(),id='c-'+'a'.repeat(20);
  const m=graphModel({schemaVersion:1,corpus:'arxiv',papers:['s','p1','p2','p3','t'].map(id=>({id,title:id})),
    edges:[['s','p1'],['p1','p2'],['p2','p3'],['p3','t']],challenges:[{id,start:'s',target:'t',direction:'both',minHops:4}]});
  const ch=m.challenges.get(id),startDate=new Date('2026-12-25T23:59:59Z');
  function detour(elapsed){
    let r=newRace(m,ch,300,0,true);
    ['p1','s','p1','p2','p3','t'].forEach((v,i)=>{r=move(m,r,v,Math.round(elapsed*(i+1)/6));});
    return r;
  }
  recordAchievements(storage,lbVersion,detour(30001),m,startDate);
  assert.ok(!readAchievements(storage).flags.includes('speed'));
  recordAchievements(storage,lbVersion,detour(30000),m,startDate);
  assert.ok(readAchievements(storage).flags.includes('speed'));assert.deepEqual(readAchievements(storage).days,['2026-12-25']);
  recordAchievements(storage,lbVersion,detour(30000),m,new Date('2026-12-26T00:00:00Z'));
  assert.deepEqual(readAchievements(storage).days,['2026-12-25','2026-12-26']);
  let assisted=newRace(aidModel,aidChallenge,300,0,false);
  assisted=useLinkHint(aidModel,assisted,10);assisted=move(aidModel,assisted,'middle',100);assisted=move(aidModel,assisted,'target',200);
  recordAchievements(storage,lbVersion,assisted,aidModel,startDate);
  assert.ok(!readAchievements(storage).flags.includes('unassisted'));
  let comeback=newRace(returnModel,returnChallenge,300,0,false);
  comeback=move(returnModel,comeback,'trapA',100);comeback=backtrack(returnModel,comeback,200);comeback=move(returnModel,comeback,'middle',300);comeback=move(returnModel,comeback,'target',400);
  recordAchievements(storage,lbVersion,comeback,returnModel,startDate);
  assert.ok(readAchievements(storage).flags.includes('unassisted'));assert.ok(readAchievements(storage).flags.includes('comeback'));
});

test('batched replay preserves exact rewards across snapshots, modifiers and scoring versions',async()=>{
  const publicEntries=manifest.datasets.filter(e=>e.corpus==='arxiv').map(e=>
    [e,graphModel(JSON.parse(readFileSync(new URL(e.file,root),'utf8')))]);
  const lookup=new Map(publicEntries.map(([e,m])=>[e.id,m])),reference=memoryStorage(),rows=[];
  for(let i=0;i<180;i++){
    const [entry,m]=publicEntries[i%publicEntries.length],pool=[...m.challenges.values()];
    const ch=pool[Math.floor(i/2)%pool.length],modifier=i%5===0?'no-repeats':'standard';
    let race=newRace(m,ch,300,0,i%3===0,true,null,modifier);
    if(i%4===0)race={...race,costVersion:4};
    while(race.status==='running'){
      const remaining=shortest(m,race.current,ch.target,race.challenge.direction);
      const next=legalRaceLinks(m,race).find(x=>shortest(m,x.paper.id,ch.target,race.challenge.direction)===remaining-1);
      race=move(m,race,next.paper.id,(race.moves.length+1)*(i%7+1)*1000);
    }
    const proof=makeRaceEvidence(entry.id,race,m,new Date(Date.UTC(2026,0,1,0,i)));
    assert.ok(proof);
    const categories=modifier==='standard'?['scores','career','achievements','ghosts']:['scores','ghosts'];
    rows.push({evidence:proof,categories});
    const {race:verified,date}=verifyRaceEvidence(proof,entry.id,m);
    assert.ok(recordScore(reference,entry.id,verified,m,date));
    if(categories.includes('career'))recordProgression(reference,entry.id,verified,m);
    if(categories.includes('achievements'))recordAchievements(reference,entry.id,verified,m,date);
    recordGhost(reference,entry.id,verified,m);
  }
  // An unavailable snapshot and an illegal move contribute no rewards.
  rows.push({...rows[0],evidence:{...rows[0].evidence,version:'arxiv-'+'0'.repeat(24)}});
  rows.push({...rows[0],evidence:{...rows[0].evidence,moves:[['missing',1,false]]}});
  const state={rows,rejected:2,unreadable:false};
  const sync=projectEvidence(state,lookup);
  // Force a slice at every row so a queued timer must run; no speed threshold.
  let yielded=false;setTimeout(()=>{yielded=true;},0);
  const asyncResult=await projectEvidenceAsync(state,lookup,{sliceMs:0});
  assert.equal(yielded,true);
  for(const p of [sync,asyncResult]){
    assert.equal(p.accepted,180);assert.equal(p.rejected,3);assert.equal(p.unavailable,1);
    for(const mode of Object.keys(MODIFIERS))assert.deepEqual(readLeaderboard(p.storage,mode),readLeaderboard(reference,mode));
    for(const key of [PROGRESSION_KEY,ACHIEVEMENTS_KEY,GHOST_KEY])assert.equal(p.storage.getItem(key),reference.getItem(key));
  }
});

import {hubDegrees,rankHubs,hubPage,hubLayout,HUB_PAGE_SIZE,explorationManifest} from '../../../shared/play/explore-core.mjs';
test('exploration counts playable distinct neighbors, including reciprocal links only once',()=>{
  const m=graphModel({schemaVersion:1,corpus:'demo',papers:['a','b','c','d','e'].map(id=>({id,title:id})),
    edges:[['a','b'],['b','a'],['a','c'],['d','a'],['e','a']],
    challenges:[{id:'one',start:'a',target:'b',direction:'both',minHops:1}]});
  const degrees=hubDegrees(m);
  const a=degrees.find(row=>row.id==='a');
  assert.deepEqual([a.references,a.citing,a.both],[2,3,4]);
  assert.deepEqual(rankHubs(degrees,'both',4).map(n=>n.id),['a']);
  assert.deepEqual(rankHubs(degrees,'references',3),[]);
  assert.deepEqual(rankHubs(degrees,'citing',3).map(n=>n.id),['a']);
  assert.deepEqual(new Set(hubPage(m,rankHubs(degrees,'both',1)).edges.map(e=>e.join('|'))),new Set(m.data.edges.map(e=>e.join('|'))));
  for(const bad of [0,1.5,NaN,10000])assert.throws(()=>rankHubs(degrees,'both',bad));
  assert.throws(()=>rankHubs(degrees,'invalid',1));
});
test('exploration agrees with every published snapshot and direction; every hub is reachable in bounded pages',()=>{
  assert.equal(explorationManifest(manifest).length,manifest.datasets.length);
  assert.throws(()=>explorationManifest({...manifest,datasets:[{...manifest.datasets[0],file:'../private.json'}]}));
  for(const entry of manifest.datasets){
    const m=graphModel(JSON.parse(readFileSync(new URL(entry.file,root),'utf8')));
    const degrees=hubDegrees(m);
    for(const direction of ['both','references','citing']){
      for(const row of degrees)assert.equal(row[direction],linked(m,row.id,direction).length);
      for(const minimum of [1,4,9999]){
        const ranked=rankHubs(degrees,direction,minimum);
        const first=hubPage(m,ranked);
        const all=[];
        for(let i=0;i<first.count;i++){
          const page=hubPage(m,ranked,i);assert.ok(page.nodes.length<=HUB_PAGE_SIZE);all.push(...page.nodes);
          const ids=new Set(page.nodes.map(n=>n.id));
          assert.deepEqual(new Set(page.edges.map(e=>e.join('|'))),new Set(m.data.edges.filter(([a,b])=>ids.has(a)&&ids.has(b)).map(e=>e.join('|'))));
          const layout=hubLayout(page.nodes,direction);
          for(const node of layout.nodes)assert.ok(node.x-node.radius>=0&&node.x+node.radius<=layout.width&&node.y-node.radius>=0&&node.y+node.radius<=layout.height);
        }
        assert.deepEqual(all,ranked);assert.equal(ranked.length,degrees.filter(n=>n[direction]>=minimum).length);
      }
    }
  }
});

import {paperSearchIndex,paperSearchPage,paperConnections,paperConnectionPage,paperConnectionLayout,PAPER_SEARCH_PAGE_SIZE,PAPER_CONNECTION_PAGE_SIZE} from '../../../shared/play/explore-core.mjs';
test('individual paper counts reciprocal citations once, preserves arrows and pages every neighbor',()=>{
  const papers=Array.from({length:31},(_,i)=>({id:'p'+i,title:'Paper '+String(i).padStart(2,'0'),authors:'Example Author',year:2020}));
  const edges=papers.slice(1,30).flatMap(({id},i)=>i===0?[['p0',id],[id,'p0']]:i%2?[['p0',id]]:[[id,'p0']]);
  const m=graphModel({schemaVersion:1,corpus:'demo',papers,edges,challenges:[{id:'one',start:'p0',target:'p1',direction:'both',minHops:1}]});
  const result=paperConnections(m,'p0');
  assert.equal(result.outgoing,m.outgoing.get('p0').size);assert.equal(result.incoming,m.incoming.get('p0').size);
  assert.equal(result.neighbors.length,29);assert.equal(result.neighbors.filter(n=>n.incoming&&n.outgoing).length,1);
  const all=[],actual=[];
  for(let i=0;i<paperConnectionPage(result).count;i++){
    const page=paperConnectionPage(result,i);
    assert.ok(page.items.length<=PAPER_CONNECTION_PAGE_SIZE);
    all.push(...page.items);actual.push(...page.edges.map(e=>[e.from,e.to].join('|')));
    const layout=paperConnectionLayout(result.paper,page.items);
    assert.equal(layout.nodes[0].center,true);
    for(const n of layout.nodes)assert.ok(n.x-n.radius>=0&&n.x+n.radius<=layout.width&&n.y-n.radius>=0&&n.y+n.radius<=layout.height);
  }
  assert.deepEqual(all,result.neighbors);assert.deepEqual(new Set(actual),new Set(edges.map(e=>e.join('|'))));
  assert.equal(paperConnections(m,'p30').neighbors.length,0);
  assert.throws(()=>paperConnections(m,'missing'));
  const search=paperSearchIndex(m);
  assert.equal(paperSearchPage(search,'AUTHOR 2020').total,31);
  assert.equal(paperSearchPage(search,'paper 05').items[0].id,'p5');
  assert.equal(paperSearchPage(search,'nonexistent').total,0);
  assert.equal(paperSearchPage(search,'',500).items.length,31%PAPER_SEARCH_PAGE_SIZE);
});
test('individual paper explorer matches all actual edges in every retained public snapshot',()=>{
  for(const entry of manifest.datasets){
    const m=graphModel(JSON.parse(readFileSync(new URL(entry.file,root),'utf8')));
    for(const id of m.papers.keys()){
      const c=paperConnections(m,id);
      const all=[];
      for(let i=0;i<paperConnectionPage(c).count;i++)all.push(...paperConnectionPage(c,i).edges.map(e=>[e.from,e.to].join('|')));
      assert.deepEqual(new Set(all),new Set(m.data.edges.filter(([a,b])=>a===id||b===id).map(e=>e.join('|'))));
      assert.equal(c.neighbors.length,linked(m,id,'both').length);
    }
  }
});

import {shortestCitationPath,citationRouteNeighborhood,citationRouteSegment,citationRoutePage,citationRouteLayout,ROUTE_SEGMENT_HOPS,ROUTE_NEIGHBOR_PAGE_SIZE} from '../../../shared/play/explore-core.mjs';
test('between-paper BFS returns shortest legal path for every published challenge and all directions',()=>{
  for(const entry of manifest.datasets){
    const m=graphModel(JSON.parse(readFileSync(new URL(entry.file,root),'utf8')));
    for(const c of m.challenges.values())for(const direction of ['both','references','citing']){
      const path=shortestCitationPath(m,c.start,c.target,direction);
      const distance=shortest(m,c.start,c.target,direction);
      assert.equal(path?path.length-1:null,distance);
      if(!path)continue;
      assert.equal(path[0],c.start);assert.equal(path.at(-1),c.target);
      assert.equal(new Set(path).size,path.length);
      for(let i=1;i<path.length;i++)assert.ok(linked(m,path[i-1],direction).some(n=>n.paper.id===path[i]));
    }
  }
});
test('route neighborhoods preserve all one-hop links, reciprocal and shared neighbors, paged segments, and no-path states',()=>{
  const ids=[...Array.from({length:11},(_,i)=>'p'+i),...Array.from({length:29},(_,i)=>'n'+i),'isolated'];
  const papers=ids.map(id=>({id,title:id}));
  const route=Array.from({length:10},(_,i)=>['p'+i,'p'+(i+1)]);
  const edges=[...route,['p1','n0'],['n0','p1'],['p2','n0'],...Array.from({length:28},(_,i)=>['p4','n'+(i+1)])];
  const m=graphModel({schemaVersion:1,corpus:'demo',papers,edges,challenges:[{id:'one',start:'p0',target:'p10',direction:'both',minHops:10}]});
  const result=citationRouteNeighborhood(m,'p0','p10','both');
  assert.equal(result.path.length,11);assert.equal(result.neighborCount,29);assert.equal(result.segmentCount,3);
  assert.deepEqual(result.path,ids.slice(0,11));
  const allRoute=[],allLinks=[],allNeighbors=new Set();
  for(let i=0;i<result.segmentCount;i++){
    const segment=citationRouteSegment(m,result,i);assert.ok(segment.path.length<=ROUTE_SEGMENT_HOPS+1);
    allRoute.push(...segment.routeEdges.map(e=>e.from+'|'+e.to));
    for(let n=0;n<citationRoutePage(segment).count;n++){
      const page=citationRoutePage(segment,n);
      assert.ok(page.items.length<=ROUTE_NEIGHBOR_PAGE_SIZE);
      page.items.forEach(n=>allNeighbors.add(n.id));allLinks.push(...page.neighborEdges.map(e=>e.from+'|'+e.to));
      const layout=citationRouteLayout(page);
      assert.equal(new Set(layout.nodes.map(n=>n.id)).size,layout.nodes.length);
      for(const node of layout.nodes)assert.ok(node.x-node.radius>=0&&node.x+node.radius<=layout.width&&node.y-node.radius>=0&&node.y+node.radius<=layout.height);
    }
  }
  assert.deepEqual(allRoute,route.map(e=>e.join('|')));
  assert.deepEqual(new Set(allLinks),new Set(edges.slice(10).map(e=>e.join('|'))));
  assert.equal(allNeighbors.size,29);
  assert.equal(citationRouteSegment(m,result,0).neighbors.find(n=>n.id==='n0').anchors.length,2);
  assert.equal(citationRouteNeighborhood(m,'p10','p0','references'),null);
  assert.equal(citationRouteNeighborhood(m,'p0','isolated','both'),null);
  const same=citationRouteNeighborhood(m,'p0','p0','both');assert.deepEqual(same.path,['p0']);assert.equal(same.segmentCount,1);
  assert.throws(()=>shortestCitationPath(m,'p0','bogus'));assert.throws(()=>shortestCitationPath(m,'p0','p10','invalid'));
  const citing=citationRouteNeighborhood(m,'p10','p0','citing');
  assert.equal(citing.path.length,11);
  for(let i=0;i<citing.segmentCount;i++)for(const n of citationRouteSegment(m,citing,i).neighbors)assert.ok(n.edges.every(e=>e.direction==='incoming'));
});

import {VISUAL_GHOST_KEY,VISUAL_MAX_RECORDS,VISUAL_MAX_CHARS,VISUAL_MAX_SAMPLES,packVisualSamples,unpackVisualSamples,createVisualRecorder,readVisualGhosts,saveVisualGhost,bestVisualGhost,visualPointAt,clearVisualGhosts} from '../../../lite/play/visual-ghost.mjs';
test('visual ghosts pack six bytes per point, bound malformed input and preserve relative coordinates',()=>{
  const points=[{t:0,hop:0,paper:9999,x:31,y:0,kind:0},{t:2,hop:0,paper:9999,x:15,y:16,kind:1},
    {t:9,hop:1,paper:0,x:0,y:0,kind:3},{t:9000,hop:255,paper:1,x:0,y:31,kind:2}];
  const packed=packVisualSamples(points);
  assert.equal(packed.length,points.length*8);assert.deepEqual(unpackVisualSamples(packed),points);
  assert.equal(packVisualSamples([{...points[0],x:32}]),null);
  assert.equal(packVisualSamples([points[1],points[0]]),null);
  assert.equal(packVisualSamples(Array(VISUAL_MAX_SAMPLES+1).fill(points[0])),null);
  assert.equal(unpackVisualSamples('not base64'),null);
  assert.equal(unpackVisualSamples('A'.repeat((VISUAL_MAX_SAMPLES+1)*8)),null);
});
test('visual recordings are opt-in compact practice data, scoped and bounded; visual replay earns no evidence or rewards',()=>{
  const [entry,m]=models.find(([e])=>e.corpus==='arxiv'),ch=[...m.challenges.values()][0];
  const storage=memoryStorage();
  let r=newRace(m,ch,300,0,true),rec=createVisualRecorder(m,300),initial;
  while(r.status==='running'){
    const remaining=shortest(m,r.current,ch.target,ch.direction);
    const target=legalRaceLinks(m,r).find(x=>shortest(m,x.paper.id,ch.target,ch.direction)===remaining-1).paper.id;
    const i=r.moves.length,ms=i*2000;
    rec.add(ms+100,i,target,.2,.4,'move');rec.add(ms+120,i,target,.3,.5,'move');
    rec.add(ms+500,i,target,.3,.5,'click');rec.add(ms+600,i,null,0,0,'hide');
    if(i===0)initial=target;
    r=move(m,r,target,ms+1000);
  }
  const record=rec.finish(entry.id,r);assert.ok(record);
  assert.ok(saveVisualGhost(storage,record));assert.equal(readVisualGhosts(storage).length,1);
  assert.ok(!storage.getItem(VISUAL_GHOST_KEY).includes(initial));assert.ok(record.points.length<1000);
  const trace=bestVisualGhost(storage,entry.id,ch.id,300,true,'standard',m);
  const start=newRace(m,ch,300,0,true);
  assert.equal(visualPointAt(trace,start,0),null);
  const p=visualPointAt(trace,start,150);assert.equal(p.paper,initial);assert.ok(Math.abs(p.x-.3)<.04);
  assert.equal(visualPointAt(trace,start,500).click,true);
  assert.equal(visualPointAt(trace,{...start,current:'other'},500),null);
  assert.equal(visualPointAt(trace,start,1200),null);
  assert.equal(bestVisualGhost(storage,entry.id,ch.id,300,false,'standard',m),null);
  assert.equal(rec.finish(entry.id,{...r,status:'timeout'}),null);
  const assisted={...r,visualGhost:true};
  assert.equal(completedRaceCost(assisted),null);assert.equal(makeRaceEvidence(entry.id,assisted,m,new Date()),null);
  assert.equal(recordScore(storage,entry.id,assisted,m),false);
  assert.equal(recordProgression(storage,entry.id,assisted,m),null);
  assert.equal(recordAchievements(storage,entry.id,assisted,m,new Date()),null);
  assert.equal(recordGhost(storage,entry.id,assisted,m),null);
  assert.equal(rec.finish(entry.id,assisted),null);
  // Same trace, different valid scopes: only eight most recent fit.
  for(let i=0;i<12;i++){
    const replacement={...record,key:record.key.replace(ch.id,'c-'+i.toString(16).padStart(20,'0'))};
    assert.ok(saveVisualGhost(storage,replacement));
  }
  assert.equal(readVisualGhosts(storage).length,VISUAL_MAX_RECORDS);
  assert.ok(storage.getItem(VISUAL_GHOST_KEY).length<=VISUAL_MAX_CHARS);
  assert.ok(exportLocalState(storage).includes(VISUAL_GHOST_KEY));
  const privateRecord={...record,key:record.key.replace(entry.id,'local-'+'b'.repeat(24))};
  assert.ok(saveVisualGhost(storage,privateRecord));purgePrivateResults(storage);
  assert.ok(readVisualGhosts(storage).every(r=>!r.key.startsWith('local-')));
  storage.setItem(VISUAL_GHOST_KEY,JSON.stringify({schemaVersion:1,records:[{...record,points:'bad!'}]}));
  assert.equal(readVisualGhosts(storage).length,0);
  assert.ok(clearVisualGhosts(storage));assert.equal(storage.getItem(VISUAL_GHOST_KEY),null);
});

test('points keep falling beyond the shortest route, including long detours',async()=>{
  const {racePoints}=await import('../../../shared/play/core.mjs');
  const score=(hops,costVersion=6)=>racePoints(raceCost({hops,costVersion,optimalHops:4,elapsedMs:90000,duration:300}));
  assert.equal(score(4),880);
  assert.equal(score(11),148);
  assert.equal(score(11,5),498);
  for(let n=4;n<100;n++)assert.ok(score(n)-score(n+1)>=50);
});

test('auto-resolve after nine unsuccessful moves reveals a separate route without a win',async()=>{
  const {canResolve,resolveRace,resolvePoints}=await import('../../../shared/play/core.mjs');
  let r=newRace(practice,c,300,0);
  for(let i=0;i<9;i++){
    assert.equal(resolveRace(practice,r,i),r);
    r=move(practice,r,i%2?'DEMO_0':'DEMO_2',i+1);
  }
  assert.ok(canResolve(r));
  assert.equal(canResolve({...r,linkHints:false}),false);
  assert.equal(canResolve({...r,visualGhost:true}),false);
  assert.equal(resolveRace(practice,r,r.deadline).status,'timeout');
  const end=resolveRace(practice,r,10);
  assert.equal(end.status,'resolved');
  assert.equal(end.moves.length,9);
  assert.equal(resolvePoints(end),-400);
  assert.equal(completedRaceCost(end),null);
  assert.equal(end.solution.length,c.minHops+1);
  assert.equal(end.solution.at(-1),c.target);
  for(let i=1;i<end.solution.length;i++)assert.ok(linked(practice,end.solution[i-1],c.direction).some(x=>x.paper.id===end.solution[i]));
});

import {CITATION_VIEWS,activeCitationView,citationMemory,citationPage,citationContext} from '../../../shared/play/citation-views.mjs';
test('alternate citation views use legal, bounded pages and preserve route history',()=>{
  let r=newRace(practice,c,300,0);r=move(practice,r,PRACTICE_ROUTE[1],100);
  const items=legalRaceLinks(practice,r);
  const context=citationContext(practice,r,items,'fog',0);
  assert.ok(context.page.visible.every(x=>items.includes(x)));
  assert.equal(context.memory.previous,c.start);assert.ok(context.memory.seen.has(c.start));assert.equal(r.moves.length,1);
  const dense=Array.from({length:10000},(_,i)=>({paper:{id:'P'+i}}));
  const first=citationPage(dense,0,6),last=citationPage(dense,99999,6);
  assert.equal(first.visible.length,6);assert.ok(last.visible.length<=6);assert.equal(last.visible.at(-1).paper.id,'P9999');
  assert.equal(activeCitationView('fog'), 'fog');assert.equal(activeCitationView('fog',{practice:true}),'list');assert.equal(activeCitationView('fog',{visual:true}),'list');
  assert.equal(activeCitationView('unknown'),'list');
  const before=JSON.stringify(r);citationMemory(r);assert.equal(JSON.stringify(r),before);
  assert.equal(CITATION_VIEWS.fog.size,8);
});

test('a subway return names the last departure and closes once, including after reload',()=>{
  const trail=['A','B','C','A','C','D','C','D'];
  const race={challenge:{start:trail[0]},status:'running',moves:[]};
  const expected=[null,null,'C',null,null,'D',null];
  for(let i=1;i<trail.length;i++){
    race.moves.push({from:trail[i-1],to:trail[i]});
    assert.equal(citationMemory(structuredClone(race),2).reverseTo,expected[i-1]);
  }
  race.moves.pop();
  assert.equal(citationMemory({...race,status:'timeout'}).reverseTo,null);
  race.moves.at(-1).backtrack=true;
  assert.equal(citationMemory(race).reverseTo,null);
});

test('viewing a subway loop preserves the scored race, assistance and legal choices',()=>{
  let classic=newRace(practice,c,300,0);
  let metro=structuredClone(classic);
  const trail=[PRACTICE_ROUTE[1],c.start,...PRACTICE_ROUTE.slice(1)];
  for(const [index,to] of trail.entries()){
    const ctx=citationContext(practice,metro,legalRaceLinks(practice,metro),'metro',0);
    if(index===2)assert.equal(ctx.memory.reverseTo,PRACTICE_ROUTE[1]);
    assert.deepEqual(ctx.filtered,legalRaceLinks(practice,classic));
    const at=(index+1)*1000;
    classic=move(practice,classic,to,at);
    metro=move(practice,metro,to,at);
  }
  assert.equal(metro.status,'complete');
  assert.deepEqual(metro,classic);
  assert.deepEqual(completedRaceCost(metro),completedRaceCost(classic));
});

test('Subway Transit exposes bounded legal pages without changing race state',()=>{const r=newRace(practice,c,300,0);const items=legalRaceLinks(practice,r);const before=JSON.stringify(r);const ctx=citationContext(practice,r,items,'metro',0);assert.ok(ctx.page.visible.every(x=>items.includes(x)));assert.ok(ctx.page.visible.length<=6);assert.equal(activeCitationView('metro'),'metro');assert.equal(JSON.stringify(r),before);});

test('Branching Tree exposes bounded legal pages without changing race state',()=>{const r=newRace(practice,c,300,0);const items=legalRaceLinks(practice,r);const before=JSON.stringify(r);const ctx=citationContext(practice,r,items,'tree',0);assert.ok(ctx.page.visible.every(x=>items.includes(x)));assert.ok(ctx.page.visible.length<=6);assert.equal(activeCitationView('tree'),'tree');assert.equal(JSON.stringify(r),before);});

import {branchPreview} from '../../../shared/play/citation-views.mjs';
test('branch inspection is a read-only projection of legal next options and respects assistance',()=>{
  const r=newRace(practice,c,300,0);const choice=legalRaceLinks(practice,r)[0].paper.id;const before=JSON.stringify(r);
  const preview=branchPreview(practice,r,choice);
  const projected=move(practice,r,choice,r.startAt);
  assert.deepEqual(preview,projected.status==='running'?legalRaceLinks(practice,projected):[]);
  assert.equal(JSON.stringify(r),before);assert.equal(r.moves.length,0);
  assert.equal(branchPreview(practice,r,'missing'),null);
  for(const modifier of ['blind','hardcore'])assert.equal(branchPreview(practice,{...r,modifier},choice),null);
  assert.equal(branchPreview(practice,{...r,hiddenLinks:[choice]},choice),null);
});

test('Retro TUI Dungeon exposes bounded legal pages without changing race state',()=>{const r=newRace(practice,c,300,0);const items=legalRaceLinks(practice,r);const before=JSON.stringify(r);const ctx=citationContext(practice,r,items,'dungeon',0);assert.ok(ctx.page.visible.every(x=>items.includes(x)));assert.ok(ctx.page.visible.length<=6);assert.equal(activeCitationView('dungeon'),'dungeon');assert.equal(JSON.stringify(r),before);});

test('dungeon pages pin a legal previous entrance across dense citation neighborhoods',()=>{
  const items=Array.from({length:10000},(_,i)=>({paper:{id:'P'+i}}));
  const race=newRace(practice,c,300,0);
  assert.equal(citationContext(practice,race,items,'dungeon').page.visible.length,6);
  assert.equal(citationContext(practice,race,items,'dungeon',0,{dungeonScaled:true}).page.visible.length,24);
  const previous='P5000',first=citationPage(items,0,4,previous),union=new Set();
  for(let i=0;i<first.pages;i++){const p=citationPage(items,i,4,previous);assert.equal(p.pinned.paper.id,previous);assert.ok(p.visible.length<=4);for(const x of p.visible)union.add(x.paper.id);}
  assert.equal(union.size,items.length);
  assert.equal(citationPage(items.slice(0,5),0,4,previous).pinned,null);
});

test('Knowledge Graph exposes bounded legal pages without changing race state',()=>{const r=newRace(practice,c,300,0);const items=legalRaceLinks(practice,r);const before=JSON.stringify(r);const ctx=citationContext(practice,r,items,'graph',0);assert.ok(ctx.page.visible.every(x=>items.includes(x)));assert.ok(ctx.page.visible.length<=4);assert.equal(activeCitationView('graph'),'graph');assert.equal(JSON.stringify(r),before);});

test('route memory is reused for the same immutable race and updated on a hop',()=>{
  const r=newRace(practice,c,300,0),items=legalRaceLinks(practice,r);
  const a=citationContext(practice,r,items,'fog'),b=citationContext(practice,r,[],'graph');
  assert.equal(a.memory,b.memory);
  assert.equal(b.page.visible.length,0);
  const next=move(practice,r,items[0].paper.id,100);
  const updated=citationContext(practice,next,legalRaceLinks(practice,next),'metro');
  assert.notEqual(updated.memory,a.memory);
  assert.equal(updated.memory.previous,r.current);
  assert.equal(updated.memory.recent.at(-1).id,next.current);
});
test('route memory tracks repeated visits past the recent horizon',()=>{
  const r={challenge:{start:'A'},moves:[{from:'A',to:'B'},{from:'B',to:'C'},{from:'C',to:'A',backtrack:true}]};
  const m=citationMemory(r,2);
  assert.equal(m.omitted,2);assert.equal(m.seen.size,3);
  assert.deepEqual(m.recent,[{id:'C',hop:2,repeat:false,backtrack:false},{id:'A',hop:3,repeat:true,backtrack:true}]);
});
test('pinned pagination preserves order around the pinned index and single-item pages',()=>{
  const items=Array.from({length:11},(_,i)=>({paper:{id:'P'+i}}));
  for(const pin of ['P0','P4','P10','missing']){
    const expected=items.filter(x=>x.paper.id!==pin);
    const first=citationPage(items,0,4,pin),pool=[];
    for(let i=0;i<first.pages;i++){const p=citationPage(items,i,4,pin);pool.push(...p.items);assert.ok(p.visible.length<=4);}
    assert.deepEqual(pool,expected);
  }
  assert.equal(citationPage(items,0,1,'P0').visible.length,1);
});
test('branch inspection refuses projections that would activate automatic rescue',()=>{
  const r=newRace(practice,c,300,0),id=legalRaceLinks(practice,r)[0].paper.id;
  const near={...r,linkHints:true,moves:Array(r.challenge.minHops*3-1).fill({from:r.current,to:r.current,at:0})};
  assert.equal(branchPreview(practice,near,id),null);
  assert.equal(branchPreview(practice,{...r,status:'timeout'},id),null);
});

import {fogDimensions,fogVisited,fogOrder,fogCompass,fogOppositeDirection,canInspectBranches} from '../../../shared/play/citation-views.mjs';
test('fog memory marks only actually travelled papers, independent of target hint',()=>{
  let race=newRace(practice,c,300,0,false);
  const items=legalRaceLinks(practice,race);
  const first=items.find(x=>x.paper.id!==c.target);
  assert.ok(first);assert.equal(fogVisited(race,c.start),true);
  assert.equal(fogVisited(race,first.paper.id),false);
  assert.equal(fogVisited(race,c.target),false);
  assert.equal(fogVisited({...race,targetHint:true},c.target),false);
  assert.equal(fogVisited({...race,targetHint:true},first.paper.id),false);
  race=move(practice,race,first.paper.id,100);
  assert.ok(fogVisited(race,first.paper.id));
  assert.ok(fogVisited(race,c.start));
  for(const item of legalRaceLinks(practice,race))if(item.paper.id!==c.start&&item.paper.id!==first.paper.id)assert.equal(fogVisited(race,item.paper.id),false);
});
test('fog compass fills eight unique legal directions with the paper in the center',()=>{
  const choices=Array.from({length:8},(_,i)=>({paper:{id:'P'+i}}));
  const grid=fogCompass(citationPage(choices,0,8));
  assert.deepEqual(grid.map(x=>x.direction),['northwest','north','northeast','west','center','east','southwest','south','southeast']);
  assert.equal(grid[4].item,null);
  assert.deepEqual(new Set(grid.flatMap(x=>x.item?[x.item]:[])),new Set(choices));
  const sparse=fogCompass(citationPage(choices.slice(0,2),0,8));
  assert.equal(sparse.find(x=>x.direction==='north').item,choices[0]);
  assert.equal(sparse.find(x=>x.direction==='east').item,choices[1]);
  assert.equal(sparse.filter(x=>x.item===null).length,7);
  for(const direction of grid.map(x=>x.direction).filter(x=>x!=='center')){
    const opposite=fogOppositeDirection(direction);
    assert.equal(fogOppositeDirection(opposite),direction);
    const pinned=fogCompass(citationPage(choices,0,8,'P0'),opposite);
    assert.equal(pinned.find(x=>x.direction===opposite).item,choices[0]);
    assert.deepEqual(new Set(pinned.flatMap(x=>x.item?[x.item]:[])),new Set(choices));
  }
  assert.equal(fogOppositeDirection(null),null);
  assert.equal(fogOppositeDirection('center'),null);
});
test('fog compass bounds dense pages and preserves the legal previous paper in its return slot',()=>{
  const choices=Array.from({length:41},(_,i)=>({paper:{id:'P'+i}})),seen=new Set();
  for(let i=0;i<citationPage(choices,0,8,'P4').pages;i++){
    const page=citationPage(choices,i,8,'P4'),grid=fogCompass(page,'south');
    assert.equal(grid.find(x=>x.direction==='south').item.paper.id,'P4');
    const slots=grid.flatMap(x=>x.item?[x.item]:[]);
    assert.ok(slots.length<=8);assert.equal(new Set(slots).size,slots.length);
    assert.deepEqual(new Set(slots),new Set(page.visible));
    for(const item of slots)seen.add(item.paper.id);
  }
  assert.equal(seen.size,choices.length);
  const illegal=fogCompass(citationPage(choices,0,8,'missing'),'south');
  assert.ok(illegal.every(x=>x.item?.paper.id!=='missing'));
});
test('fog ordering is deterministic, independent of title order and lossless across dense pages',()=>{
  const race=newRace(practice,c,300,0,false),items=Array.from({length:10000},(_,i)=>({paper:{id:'P'+i,title:'Title '+i},relation:'Reference'}));
  const order=fogOrder(items,race);
  assert.equal(fogOrder(items,race),order);
  assert.deepEqual(order.map(x=>x.paper.id),fogOrder([...items].reverse(),race).map(x=>x.paper.id));
  assert.notDeepEqual(order.map(x=>x.paper.id),items.map(x=>x.paper.id));
  const seen=new Set(),first=citationContext(practice,race,items,'fog');
  for(let i=0;i<first.page.pages;i++)for(const item of citationContext(practice,race,items,'fog',i).page.visible)seen.add(item.paper.id);
  assert.equal(seen.size,items.length);
  assert.equal(items[0].paper.id,'P0');
});
test('inspection restrictions can render direct choices without a misleading preview step',()=>{
  const race=newRace(practice,c,300,0,false),id=legalRaceLinks(practice,race)[0].paper.id;
  assert.equal(canInspectBranches(race),true);
  assert.equal(canInspectBranches({...race,modifier:'blind'}),false);
  assert.equal(canInspectBranches({...race,hiddenLinks:[id]}),false);
  assert.equal(canInspectBranches({...race,status:'timeout'}),false);
});

test('expanded Atlas dimensions, paging, fog and mock bearings match the centered grid',()=>{
  const requested={rows:7,columns:5};
  assert.equal(fogDimensions(10,requested).capacity,8);
  assert.equal(fogDimensions(11,requested).capacity,30);
  assert.equal(fogDimensions(11,{rows:4,columns:9}).capacity,8);
  const items=Array.from({length:117},(_,i)=>({paper:{id:'P'+i}}));
  for(const rows of [3,5,7])for(const columns of [3,5,7]){
    const shape=fogDimensions(items.length,{rows,columns}),seen=new Set();
    const pages=citationPage(items,0,shape.capacity,'P1').pages;
    for(let i=0;i<pages;i++){
      const page=citationPage(items,i,shape.capacity,'P1');
      const cells=fogCompass(page,'northwest',shape);
      assert.equal(cells.length,rows*columns);
      assert.equal(cells[(cells.length-1)/2].direction,'center');
      assert.equal(cells.filter(c=>c.boundary).length,shape.expanded?4:0);
      assert.deepEqual(new Set(cells.flatMap(c=>c.item?[c.item]:[])),new Set(page.visible));
      assert.equal(cells.find(c=>c.item?.paper.id==='P1').direction,'northwest');
      for(const cell of cells){
        if(cell.boundary)assert.equal(cell.item,null);
        if(cell.direction==='northwest')assert.ok(cell.bearing>270 && cell.bearing<360);
        if(cell.direction==='southeast')assert.ok(cell.bearing>90 && cell.bearing<180);
        if(cell.direction==='east')assert.equal(cell.bearing,90);
        if(cell.item)seen.add(cell.item);
      }
    }
    assert.equal(seen.size,items.length);
  }
});
