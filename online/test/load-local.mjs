import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {runLoad,loadStages} from './load-client.mjs';
const dir=mkdtempSync(join(tmpdir(),'citation-load-'));
const child=fork(new URL('./load-server.mjs',import.meta.url),[join(dir,'fixture.sqlite')],{
  execArgv:['--max-old-space-size=128'],stdio:['ignore','inherit','inherit','ipc']
});
let peak=0,cpuSum=0,cpuPeak=0,samples=0;
child.on('message',msg=>{
  if(msg.rss){peak=Math.max(peak,msg.rss);cpuSum+=msg.cpuPercent;cpuPeak=Math.max(cpuPeak,msg.cpuPercent);samples++;}
});
try{
  const [msg]=await once(child,'message');
  assert.ok(msg.port);
  await runLoad({base:'http://127.0.0.1:'+msg.port+'/online/',origin:'https://synthetic.example.invalid',seconds:Number(process.env.LOAD_SECONDS||45),stages:loadStages(process.env.LOAD_STAGES)});
  assert.ok(samples>0&&peak<448*1024*1024,'Node RSS exceeded proposed container limit');
  console.log(JSON.stringify({peakNodeRssMiB:+(peak/1024/1024).toFixed(2),meanSampleCpuPercent:+(cpuSum/samples).toFixed(2),peakSampleCpuPercent:+cpuPeak.toFixed(2),samples,scope:'API process only, not host or Caddy'}));
}finally{
  const done=once(child,'exit');
  child.send('stop');
  await done;
  rmSync(dir,{recursive:true,force:true});
}
