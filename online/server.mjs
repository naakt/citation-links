import {personalRecords,personalPace,raceRequest,initRaces,leaderboard,maintain,catalog,version,model,forgetPlayer} from './races.mjs';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {identities, requireThat, clearGuestCookie} from './identity.mjs';

import {limiter} from './limits.mjs';
import {currentActivity,latestDossier,recentScores} from './races.mjs';
import {progressView} from './progress.mjs';
import {createExplorer,blockingActivity} from './explore.mjs';

const explore=createExplorer(model,version);
const assets = new Map([
  ['/api.mjs',['api.mjs','text/javascript']], ['/lobby.mjs',['lobby.mjs','text/javascript']],
  ['/page.mjs',['page.mjs','text/javascript']], ['/account.mjs',['account.mjs','text/javascript']], ['/app.mjs',['app.mjs','text/javascript']], ['/guide.mjs',['guide.mjs','text/javascript']],
  ['/style.css',['style.css','text/css']], ['/preferences.mjs',['preferences.mjs','text/javascript']], ['/dossier.mjs',['dossier.mjs','text/javascript']], ['/projection.mjs',['projection.mjs','text/javascript']], ['/explore.html',['explore.html','text/html']], ['/explore.mjs',['explore.mjs','text/javascript']], ['/privacy.html',['privacy.html','text/html']], ['/privacy.mjs',['privacy.mjs','text/javascript']]
].map(([path,[name,type]])=>[path,[readFileSync(new URL('./ui/'+name,import.meta.url)),type]]));
// Assemble fixed HTML pages once at startup. No templates or database reads per visit.
const readPage=name=>readFileSync(new URL('./ui/'+name+'.html',import.meta.url),'utf8');
const layout=readPage('page'),racePage=readPage('race');
for(const [name,title,script] of [
  ['index','Online Play','lobby'],
  ['solo','Solo Race','app'],
  ['multiplayer','Multiplayer Room','app'],
  ['custom','Custom Races','app'],
  ['dossier','Research dossier','dossier'],
  ['account','Player settings and scores','account'],
  ['how-to-play','How to Play Online','guide'],
]){
  const body=readPage(name);
  const content=script==='app'?racePage.replace('{{setup}}',()=>body):body;
  const back=name==='index'?'':'<a class="online-back" href="./">← Online Play</a>';
  const html=layout.replaceAll('{{title}}',title).replace('{{script}}',script)
    .replace('{{back}}',back).replace('{{content}}',()=>content);
  assets.set(name==='index'?'/':'/'+name+'.html',[html,'text/html']);
}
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

export function createApp({file,origin,privacyContact=process.env.PUBLIC_PRIVACY_CONTACT_URL||''}) {
  if(privacyContact){
    const u=new URL(privacyContact);
    requireThat(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&privacyContact.length<=300);
    privacyContact=u.href;
  }
  requireThat(new URL(origin).origin===origin);
  const {db,identify,authenticate}=identities(file);
  initRaces(db);
  maintain(db);
  const perIP=limiter(), perPlayer=limiter({maxKeys:6000}), creations=limiter();
  const globalCreations=limiter({maxKeys:1});
  let boardCache={until:0,data:[]};
  const global=limiter({maxKeys:4,windowMs:1000});
  const exploreGlobal=limiter({maxKeys:1,windowMs:1000}),explorePlayer=limiter({maxKeys:6000});
  const maintenance=setInterval(()=>{
    try{maintain(db);}catch(error){console.error('Maintenance failed',error.code??'internal');}
  },60000);
  maintenance.unref();
  const server=createServer({requestTimeout:15000,headersTimeout:10000,keepAliveTimeout:5000,maxHeaderSize:8192},async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Type','application/json');
    const send = result => res.end(JSON.stringify(result));
    try {
      requireThat(req.url.startsWith('/online/'),404);
      const path=req.url.slice(7);
      if(req.method==='GET' && assets.has(path)) {
        const [data,type]=assets.get(path);
        res.setHeader('Content-Type',type+'; charset=utf-8');
        return res.end(data);
      }
      if(req.method==='GET' && path==='/health')return send({ok:true,catalogVersion:version});
      const ip=req.headers['x-race-client']||req.socket.remoteAddress;
      requireThat(global('all',120)&&perIP(ip,2400),429);
      const {player}=authenticate(req);
      if(player)requireThat(perPlayer(player,180),429);
      if(req.method==='GET' && path==='/me')return send({player:player??null});
      if(req.method==='GET' && path==='/privacy-info')return send({contact:privacyContact||null});
      if(req.method==='GET' && path.startsWith('/options?modifier=')){
        requireThat(player,401);
        return send({...catalog.options(path.slice('/options?modifier='.length)),version});
      }
      if(req.method==='GET' && path==='/activity'){
        requireThat(player,401);return send(currentActivity(db,player));
      }
      if(req.method==='GET' && path==='/dossier'){
        requireThat(player,401);return send({dossier:latestDossier(db,player)});
      }
      if(req.method==='GET' && path==='/recent-scores'){
        requireThat(player,401);return send(recentScores(db,player));
      }
      if(req.method==='GET' && path==='/personal-records'){
        requireThat(player,401);return send(personalRecords(db,player));
      }
      if(req.method==='GET' && path==='/pace'){
        requireThat(player,401);return send({pace:personalPace(db,player)});
      }
      if(req.method==='GET' && path==='/progress'){
        requireThat(player,401);return send(progressView(db,player,version));
      }
      if(req.method==='GET' && path==='/leaderboard'){
        requireThat(player,401);
        const now=Date.now();
        if(now>=boardCache.until)boardCache={until:now+5000,data:leaderboard(db)};
        return send(boardCache.data);
      }
      requireThat(req.method==='POST',405);
      const input=await readInput(req,origin);
      if(path==='/identity'){
        requireThat(Object.keys(input).length===0);
        if(!player)requireThat(creations(ip,30)&&globalCreations('all',60),429);
        return send(identify(req,res));
      }
      requireThat(player,401);
      if(path==='/forget'){
        requireThat(Object.keys(input).length===0);
        forgetPlayer(db,player);boardCache={until:0,data:[]};clearGuestCookie(res);
        return send({deleted:true});
      }
      if(path==='/race'){
        const state=raceRequest(db,player,input);
        if(input.action==='state')state.player=player;
        return send(state);
      }
      if(path==='/explore'){
        requireThat(exploreGlobal('all',12)&&explorePlayer(player,30),429);
        const mode=blockingActivity(db,player,Date.now(),version);
        if(mode){
          res.statusCode=409;
          return send({error:409,mode});
        }
        return send(explore(input));
      }
      requireThat(false,404);
    } catch (error) {
      res.statusCode=error.status||500;
      if(!error.status)console.error('Online request failed',error.code??'internal');
      const body={error:res.statusCode};
      if(error.status===429&&error.code==='room_full'){
        body.code=error.code;
        body.message=error.message;
      }
      send(body);
    }
  });
  server.maxConnections=96;
  server.maxRequestsPerSocket=300;
  server.on('close',()=>{clearInterval(maintenance);db.close();});
  return server;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077);
  const app=createApp({file:'/state/online.sqlite',origin:process.env.ORIGIN});
  app.listen(3000,'0.0.0.0');
  process.on('SIGTERM',()=>app.close());
}
