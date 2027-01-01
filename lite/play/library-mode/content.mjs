// All content is locally hosted, reviewed, bounded, and versioned. No remote URL input.
export const CONTENT_LIMITS=Object.freeze({manifest:48*1024,levels:256*1024,catalogue:8*1024*1024,levelCount:32,packs:16});
const KEY=/^[a-z0-9][a-z0-9-]{0,63}$/;
const HEX=/^#[0-9a-f]{6}$/i;
const SHA=/^[0-9a-f]{64}$/;
const PATH=/^(?:content\/)?[a-z0-9][a-z0-9-]{0,80}\.json$/;
const within=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const label=(s,n=120)=>typeof s==='string'&&s.trim().length>0&&s.length<=n;
function requireValue(ok,why){if(!ok)throw Error(why);}
function entry(e,limit){
  requireValue(e&&typeof e.id==='string'&&KEY.test(e.id)&&label(e.name)&&typeof e.file==='string'&&PATH.test(e.file)&&typeof e.sha256==='string'&&SHA.test(e.sha256)&&Number.isInteger(e.bytes)&&e.bytes>0&&e.bytes<=limit,'Invalid content manifest entry');
  return {id:e.id,name:e.name,file:e.file,bytes:e.bytes,sha256:e.sha256};
}
export function validateManifest(m){
  requireValue(m?.schema===1&&Array.isArray(m.catalogues)&&m.catalogues.length>0&&m.catalogues.length<=CONTENT_LIMITS.packs,'Invalid content manifest');
  const levels=entry(m.levels,CONTENT_LIMITS.levels),catalogues=m.catalogues.map(e=>entry(e,CONTENT_LIMITS.catalogue));
  requireValue(new Set(catalogues.map(e=>e.id)).size===catalogues.length&&new Set([levels.file,...catalogues.map(e=>e.file)]).size===catalogues.length+1&&catalogues.some(e=>e.id===m.defaultCatalogue),'Invalid default or duplicate catalogue');
  return {levels,catalogues,defaultCatalogue:m.defaultCatalogue};
}
export function validateLevels(data){
  requireValue(data?.schema===1&&Array.isArray(data.levels)&&data.levels.length>0&&data.levels.length<=CONTENT_LIMITS.levelCount,'Invalid level pack');
  const keys=new Set(),styles=['iron','vault','gothic','classical','brick','double','baroque'];
  return data.levels.map(l=>{
    requireValue(l&&typeof l.key==='string'&&KEY.test(l.key)&&!keys.has(l.key)&&label(l.name)&&label(l.ref,180),'Invalid level identity');keys.add(l.key);
    requireValue(Array.isArray(l.size)&&l.size.length===2&&l.size.every(n=>within(n,12,48))&&within(l.height,6,16)&&within(l.shelf,3,7)&&l.height>l.shelf+1.5&&styles.includes(l.style)&&['first','third'].includes(l.defaultView)&&within(l.yaw,-Math.PI,Math.PI),'Invalid level dimensions or style');
    requireValue(Array.isArray(l.start)&&l.start.length===2&&l.start.every((n,i)=>within(n,-l.size[i]/2+.6,l.size[i]/2-.6)),'Invalid spawn');
    for(const k of ['floor','wood','edge','walls','stone','trim','ceiling','rug','accent','sky'])requireValue(typeof l[k]==='string'&&HEX.test(l[k]),'Invalid level colour');
    requireValue(Array.isArray(l.palette)&&l.palette.length===8&&l.palette.every(s=>typeof s==='string'&&HEX.test(s)),'Invalid book palette');
    requireValue(Array.isArray(l.racks)&&l.racks.length>=2&&l.racks.length<=24&&Array.isArray(l.tables)&&l.tables.length<=12,'Invalid furniture count');
    for(const f of [...l.racks,...l.tables]){
      requireValue(f&&['x','z'].includes(f.axis)&&within(f.L,1.5,10)&&within(f.x,-l.size[0]/2,l.size[0]/2)&&within(f.z,-l.size[1]/2,l.size[1]/2),'Invalid furniture');
      const hx=f.axis==='x'?f.L/2:.68,hz=f.axis==='z'?f.L/2:.68;
      requireValue(Math.abs(f.x)+hx<=l.size[0]/2+.01&&Math.abs(f.z)+hz<=l.size[1]/2+.01,'Furniture outside level');
    }
    // Limit procedural expansion on future descriptors.
    requireValue(l.racks.reduce((n,r)=>n+r.L*(r.single?1:2),0)<=220,'Level shelf budget exceeded');
    return l;
  });
}
async function readJson(file,limit,expected,signal){
  const res=await fetch('./'+file,{signal,credentials:'same-origin',cache:'default',redirect:'error'});
  if(!res.ok||!res.body)throw Error('Content request failed');
  const declared=Number(res.headers.get('content-length'));if(declared>limit)throw Error('Content exceeds size limit');
  const reader=res.body.getReader(),chunks=[];let count=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>limit){await reader.cancel();throw Error('Content exceeds size limit')}chunks.push(value)}}
  finally{reader.releaseLock()}
  if(expected&&count!==expected.bytes)throw Error('Content length mismatch');
  const bytes=new Uint8Array(count);let p=0;for(const c of chunks){bytes.set(c,p);p+=c.length}
  if(expected){if(!globalThis.crypto?.subtle)throw Error('Serve through HTTPS or localhost');const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(h!==expected.sha256)throw Error('Content integrity check failed')}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
async function bounded(task,outer){
  const ctrl=new AbortController(),abort=()=>ctrl.abort();outer?.addEventListener('abort',abort,{once:true});if(outer?.aborted)abort();
  const timer=setTimeout(abort,20000);try{return await task(ctrl.signal)}finally{clearTimeout(timer);outer?.removeEventListener('abort',abort)}
}
export const loadManifest=()=>bounded(async signal=>validateManifest(await readJson('content-manifest.json',CONTENT_LIMITS.manifest,null,signal)));
export const loadLevels=entry=>bounded(async signal=>validateLevels(await readJson(entry.file,entry.bytes,entry,signal)));
export const loadCatalogue=(entry,signal)=>bounded(s=>readJson(entry.file,entry.bytes,entry,s),signal);
