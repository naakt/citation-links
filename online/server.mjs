import {raceRequest,initRaces,leaderboard} from './races.mjs';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {identities, requireThat} from './identity.mjs';

const assets = new Map([
  ['/', ['index.html','text/html']], ['/app.mjs',['app.mjs','text/javascript']],
  ['/style.css',['style.css','text/css']]
]);
async function readInput(req,origin) {
  requireThat(req.headers.origin===origin,403);
  requireThat(req.headers['content-type']==='application/json',415);
  const chunks=[];
  let bytes=0;
  for await (const chunk of req) {
    bytes+=chunk.length;
    requireThat(bytes<=4096,413);
    chunks.push(chunk);
  }
  let value;
  try { value=JSON.parse(Buffer.concat(chunks).toString()); }
  catch { requireThat(false); }
  requireThat(value && typeof value==='object' && !Array.isArray(value));
  return value;
}

export function createApp({file,origin}) {
  requireThat(new URL(origin).origin===origin);
  const {db,identify,authenticate}=identities(file);
  initRaces(db);
  const server=createServer({requestTimeout:15000},async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Type','application/json');
    const send = result => res.end(JSON.stringify(result));
    try {
      requireThat(req.url.startsWith('/online/'),404);
      const path=req.url.slice(7);
      if(req.method==='GET' && assets.has(path)) {
        const [name,type]=assets.get(path);
        const data=readFileSync(new URL('./ui/'+name,import.meta.url));
        res.setHeader('Content-Type',type+'; charset=utf-8');
        return res.end(data);
      }
      const {player}=authenticate(req);
      if(req.method==='GET' && path==='/health')return send({ok:true});
      if(req.method==='GET' && path==='/me')return send({player:player??null});
      if(req.method==='GET' && path==='/leaderboard')return send(leaderboard(db));
      requireThat(req.method==='POST',405);
      const input=await readInput(req,origin);
      if(path==='/identity'){
        requireThat(Object.keys(input).length===0);
        return send(identify(req,res));
      }
      requireThat(player,401);
      if(path==='/race')return send(raceRequest(db,player,input));
      requireThat(false,404);
    } catch (error) {
      res.statusCode=error.status||500;
      if(!error.status)console.error('Online request failed',error.code??'internal');
      send({error:res.statusCode});
    }
  });
  server.on('close',()=>db.close());
  return server;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077);
  const app=createApp({file:'/state/online.sqlite',origin:process.env.ORIGIN});
  app.listen(3000,'0.0.0.0');
  process.on('SIGTERM',()=>app.close());
}
