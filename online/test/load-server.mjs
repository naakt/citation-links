import {createApp} from '../server.mjs';
const app=createApp({file:process.argv[2],origin:'https://synthetic.example.invalid'});
app.listen(0,'127.0.0.1',()=>process.send({port:app.address().port}));
let previousCPU=process.cpuUsage(), previousTime=performance.now();
const timer=setInterval(()=>{
  const now=performance.now(),cpu=process.cpuUsage(previousCPU);
  previousCPU=process.cpuUsage();
  process.send({rss:process.memoryUsage().rss,cpuPercent:(cpu.user+cpu.system)/(now-previousTime)/10});
  previousTime=now;
},1000);
timer.unref();
process.on('message',message=>{if(message==='stop'){app.close(()=>process.exit(0));}});
