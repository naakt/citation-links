// Synthetic clients only; run against a disposable loopback test deployment.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import {model} from '../races.mjs';
import {shortest} from '../../public-dashboard/play/core.mjs';

export function loadStages(value='5,10,20'){
  assert.match(value,/^(?:[2-9]|1[0-9]|20)(?:,(?:[2-9]|1[0-9]|20)){0,2}$/,'Use one to three stages, 2–20 clients each');
  const stages=value.split(',').map(Number);
  assert.ok(stages.every((n,i)=>i===0||n>stages[i-1]),'Stages must be strictly increasing');
  return stages;
}
const quantile=(values,q)=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*q)-1]??0;
export async function runLoad({base,origin,seconds=45,stages=[5,10,20]}){
  assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+\/online\/$/,'disposable loopback only');
  assert.ok(Number.isInteger(seconds)&&seconds>=20&&seconds<=1800);
  assert.ok(stages.every(n=>Number.isInteger(n)&&n>=2&&n<=20));
  const n=Math.max(...stages);
  let samples=[],requests=0,completions=0,moves=0,matches=new Set();
  async function request(client,path,input){
    const t=performance.now();
    const res=await fetch(base+path,{
      method:input?'POST':'GET',
      headers:{...(input?{'content-type':'application/json',origin}:{}),...(client.cookie?{cookie:client.cookie}:{})},
      ...(input?{body:JSON.stringify(input)}:{}),signal:AbortSignal.timeout(10000)
    });
    requests++;
    assert.equal(res.status,200,path+' '+JSON.stringify(input)+' HTTP '+res.status);
    const cookie=res.headers.get('set-cookie');
    if(cookie)client.cookie=cookie.split(';')[0];
    const result=await res.json();
    samples.push(performance.now()-t);
    return result;
  }
  async function send(client,action,fields={}){
    const result=await request(client,'race',{action,...fields});
    client.state=result;
    if(result.room?.kind==='queue')matches.add(result.room.code);
    if(action==='move'){
      moves++;
      if(result.race.status==='complete')completions++;
    }
    return result;
  }
  const clients=Array.from({length:n},()=>({cookie:null,state:null}));
  // Create at most 20 identities from a shared IP, below the production cap.
  for(const client of clients){
    const response=await request(client,'identity',{});
    assert.ok(response.player&&client.cookie);
    client.name=response.player;
  }
  assert.equal(new Set(clients.map(c=>c.name)).size,n);
  async function tick(client,duel){
    const {race,room,waiting}=client.state??{};
    if(waiting)return send(client,'queue-pulse');
    if(race?.status==='starting'||(room && room.phase!=='finished'&&race?.status!=='running'))
      return send(client,'state');
    if(room?.phase==='finished')return send(client,'leave',{code:room.code});
    if(race?.status==='running'){
      const target=race.targetId;
      assert.ok(model.papers.has(target),'Server and load driver catalogue must match');
      const choices=race.choices.slice().sort((a,b)=>shortest(model,a.id,target,'both')-shortest(model,b.id,target,'both'));
      assert.ok(choices.length,'running race has reachable choice');
      return send(client,'move',{id:race.id,sequence:race.sequence,destination:choices[0].id});
    }
    return send(client,duel?'enqueue':'start');
  }
  async function cleanup(active){
    // Leave only after both sides have finished or quit. A pending queue
    // pairing may be in its concealed start window when the stage ends.
    await Promise.all(active.map(c=>send(c,'state')));
    if(active.some(c=>c.state.race?.status==='starting')){
      await sleep(5200);
      await Promise.all(active.map(c=>send(c,'state')));
    }
    await Promise.all(active.map(async c=>{
      if(c.state.waiting)await send(c,'dequeue');
      if(c.state.race?.status==='running'){
        const {id,sequence}=c.state.race;
        await send(c,'quit',{id,sequence});
      }
    }));
    await Promise.all(active.map(c=>send(c,'state')));
    await Promise.all(active.map(c=>c.state.room?.phase==='finished'?send(c,'leave',{code:c.state.room.code}):null));
    assert.ok(active.every(c=>!c.state.room&&!c.state.waiting&&c.state.race?.status!=='running'));
  }
  const report=[];
  for(const count of stages){
    const active=clients.slice(0,count);
    samples=[];requests=0;completions=0;moves=0;matches=new Set();
    const start=performance.now(), until=start+seconds*1000;
    const duelCount=Math.floor(count/4)*2; // about half queued, the rest solo
    let rounds=0;
    while(performance.now()<until){
      await Promise.all(active.map((c,i)=>tick(c,i<duelCount)));
      if(++rounds%5===0){
        const board=await request(active[0],'leaderboard');
        assert.ok(board.length<=20&&new Set(board.map(r=>r.name)).size===board.length);
        for(let i=1;i<board.length;i++)assert.ok(board[i-1].points>=board[i].points);
      }
      await sleep(Math.max(0,Math.min(2500,until-performance.now())));
    }
    const p95=quantile(samples,.95);
    const result={players:count,durationSeconds:+((performance.now()-start)/1000).toFixed(2),requests,moves,completed:completions,duels:matches.size,p95Ms:+p95.toFixed(2),maxMs:+Math.max(...samples).toFixed(2)};
    console.log(JSON.stringify(result));
    assert.ok(p95<=500,'p95 exceeds proposed 500 ms server acceptance threshold');
    assert.ok(moves>0&&completions>0,'must exercise completed races');
    if(duelCount>=2)assert.ok(matches.size>0,'must exercise anonymous paired races');
    report.push(result);
    await cleanup(active);
  }
  return report;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await runLoad({
  base:process.argv[2],origin:process.argv[3]||new URL(process.argv[2]).origin,
  seconds:Number(process.env.LOAD_SECONDS||45),stages:loadStages(process.env.LOAD_STAGES)
});
