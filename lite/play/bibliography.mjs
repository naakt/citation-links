/** Browser-local paper collection. No network requests or inferred citations. */
import {graphModel} from '../../shared/play/core.mjs';
export const BIB_KEY='research-race-lite-bibliography-v1';
export const MAX_LOCAL_PAPERS=100, MAX_LOCAL_EDGES=500;
const MAX_CHARS=250000;
const LOCAL_ID=/^LOCAL:[0-9a-f]{24}$/;
const ARXIV=/^(?:[0-9]{4}\.[0-9]{4,5}|[a-z-]+(?:\.[a-z-]+)?\/[0-9]{7})(?:v[0-9]+)?$/i;
const DOI=/^10\.[0-9]{4,9}\/[A-Za-z0-9._;()/:+\-]+$/i;
const CONTROL=/[\x00-\x1f\x7f]/;
const fail=message=>{throw Error(message);};
const empty=()=>({schemaVersion:1,papers:[],edges:[]});
function text(value,limit,required=false){
  if(typeof value!=='string'||value.length>limit||CONTROL.test(value))fail('Invalid or overlong paper metadata.');
  const result=value.trim();
  if(required&&!result)fail('Enter the paper title.');
  return result;
}
export function canonicalPaperURL(input){
  if(typeof input!=='string'||input.length>300||CONTROL.test(input))return null;
  let value=input.trim();
  // URL parsing normalizes dot segments and backslashes. Reject these before
  // parsing so a paper identifier cannot silently become a different path.
  if(/[%\\]/.test(value)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(value))return null;
  // Only bibliographic identifiers, never arbitrary URLs, query strings or credentials.
  if(/^https:\/\//i.test(value)){
    let u;try{u=new URL(value);}catch{return null;}
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash)return null;
    if(u.hostname==='arxiv.org'&&/^\/(abs|pdf)\//.test(u.pathname))value=u.pathname.replace(/^\/(abs|pdf)\//,'').replace(/\.pdf$/i,'');
    else if(u.hostname==='doi.org'||u.hostname==='dx.doi.org')value=u.pathname.slice(1);
    else return null;
  }
  value=value.replace(/^arxiv:\s*/i,'').replace(/^doi:\s*/i,'');
  if(ARXIV.test(value))return 'https://arxiv.org/abs/'+value.replace(/v[0-9]+$/i,'').toLowerCase();
  if(DOI.test(value)&&value.length<=240)return 'https://doi.org/'+value.toLowerCase();
  return null;
}
async function digest(value){
  if(!globalThis.crypto?.subtle)fail('Use the HTTPS site or localhost to manage your collection.');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function cleanPaper(value){
  if(!value||!LOCAL_ID.test(value.id))fail('Invalid local paper identifier.');
  const url=canonicalPaperURL(value.url);
  if(!url)fail('Enter a valid DOI or arXiv identifier or HTTPS link.');
  const year=value.year===null||value.year===undefined||value.year===''?null:Number(value.year);
  if(year!==null&&(!Number.isInteger(year)||year<1000||year>2100))fail('Enter a year between 1000 and 2100.');
  return {id:value.id,title:text(value.title,400,true),authors:text(value.authors??'',300),year,url};
}
function cleanBibliography(value){
  if(value?.schemaVersion!==1||!Array.isArray(value.papers)||!Array.isArray(value.edges)||value.papers.length>MAX_LOCAL_PAPERS||value.edges.length>MAX_LOCAL_EDGES)fail('Local bibliography is invalid or exceeds its limits.');
  const ids=new Set(),urls=new Set(),papers=[];
  for(const raw of value.papers){
    const p=cleanPaper(raw);
    if(ids.has(p.id)||urls.has(p.url))fail('Duplicate local paper.');
    ids.add(p.id);urls.add(p.url);papers.push(p);
  }
  const edges=[],seen=new Set();
  for(const e of value.edges){
    if(!Array.isArray(e)||e.length!==2||e.some(id=>typeof id!=='string'||!id||id.length>128||CONTROL.test(id))||e[0]===e[1]||!e.some(id=>ids.has(id)))fail('Invalid local citation.');
    const key=JSON.stringify(e);if(seen.has(key))fail('Duplicate citation.');
    seen.add(key);edges.push([...e]);
  }
  return {schemaVersion:1,papers:papers.sort((a,b)=>a.id.localeCompare(b.id)),edges:edges.sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1]))};
}
export function readBibliography(storage){
  const raw=storage.getItem(BIB_KEY);
  if(raw===null||raw===undefined)return empty();
  if(typeof raw!=='string'||raw.length>MAX_CHARS)fail('Local bibliography exceeds its storage limit.');
  let parsed;try{parsed=JSON.parse(raw);}catch{fail('Saved bibliography is not valid JSON.');}
  return cleanBibliography(parsed);
}
export function saveBibliography(storage,value){
  const clean=cleanBibliography(value),raw=JSON.stringify(clean);
  if(raw.length>MAX_CHARS)fail('Local bibliography exceeds its storage limit.');
  storage.setItem(BIB_KEY,raw);return clean;
}
export function clearBibliography(storage){storage.removeItem(BIB_KEY);return empty();}
export async function addLocalPaper(bib,base,input){
  const url=canonicalPaperURL(input.url);
  if(!url)fail('Enter a valid DOI or arXiv identifier or HTTPS link.');
  if([...base.papers,...bib.papers].some(p=>canonicalPaperURL(p.url)===url))fail('This paper is already in your collection.');
  if(bib.papers.length>=MAX_LOCAL_PAPERS)fail('The local bibliography is full (100 papers).');
  const p=cleanPaper({...input,url,id:'LOCAL:'+(await digest(url)).slice(0,24)});
  return cleanBibliography({...bib,papers:[...bib.papers,p]});
}
export function removeLocalPaper(bib,id){
  return cleanBibliography({...bib,papers:bib.papers.filter(p=>p.id!==id),edges:bib.edges.filter(e=>!e.includes(id))});
}
export function addLocalCitation(bib,base,from,to){
  const ids=new Set([...base.papers,...bib.papers].map(p=>p.id));
  if(!ids.has(from)||!ids.has(to)||from===to||!bib.papers.some(p=>p.id===from||p.id===to))fail('Choose two different papers, at least one from your local bibliography.');
  if(bib.edges.some(e=>e[0]===from&&e[1]===to))fail('This citation is already saved.');
  if(bib.edges.length>=MAX_LOCAL_EDGES)fail('The local bibliography is full (500 citations).');
  return cleanBibliography({...bib,edges:[...bib.edges,[from,to]]});
}
export function removeLocalCitation(bib,from,to){
  return cleanBibliography({...bib,edges:bib.edges.filter(e=>e[0]!==from||e[1]!==to)});
}
function distances(adj,start){
  const d=new Map([[start,0]]),q=[start];
  for(let i=0;i<q.length;i++){
    const u=q[i],n=d.get(u)+1;if(n>6)continue;
    for(const v of adj.get(u))if(!d.has(v)){d.set(v,n);q.push(v);}
  }
  return [...d].filter(([,n])=>n>=2).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0]));
}
/** Extends only a verified academic base; never changes it or publishes local data. */
export async function buildLocalCollection(baseEntry,base,bib){
  const clean=cleanBibliography(bib);
  if(!base||!['arxiv','computer'].includes(base.corpus))return null;
  const baseURLs=new Set(base.papers.map(p=>canonicalPaperURL(p.url)).filter(Boolean));
  const local=clean.papers.filter(p=>!baseURLs.has(p.url));
  const papers=[...base.papers,...local.map(p=>({...p,excerpt:null,excerptKind:null,excerptSource:null}))];
  const ids=new Set(papers.map(p=>p.id)),localIds=new Set(local.map(p=>p.id));
  if(papers.length>10000||!localIds.size)return null;
  const added=clean.edges.filter(([a,b])=>ids.has(a)&&ids.has(b)&&(localIds.has(a)||localIds.has(b)));
  if(!added.length)return null;
  const edges=[...base.edges,...added];
  if(edges.length>100000)return null;
  const out=new Map(papers.map(p=>[p.id,new Set()])),inc=new Map(papers.map(p=>[p.id,new Set()])),both=new Map(papers.map(p=>[p.id,new Set()]));
  for(const [a,b] of edges){out.get(a).add(b);inc.get(b).add(a);both.get(a).add(b);both.get(b).add(a);}
  // Round-robin across added papers, retaining different lengths and directions.
  // Every challenge involves an added paper as a start or destination.
  const pools=local.map(p=>{
    const groups=[],twoWay=distances(both,p.id);
    for(const [adj,direction,reverse] of [[both,'both',false],[inc,'references',true],[both,'both',true],[out,'references',false]]){
      const buckets=new Map();
      for(const [other,minHops] of (adj===both?twoWay:distances(adj,p.id))){
        if(!buckets.has(minHops))buckets.set(minHops,[]);
        const list=buckets.get(minHops);
        if(list.length<12)list.push({start:reverse?other:p.id,target:reverse?p.id:other,direction,minHops});
      }
      groups.push([...buckets.values()].flat());
    }
    const pool=[];
    while(groups.some(g=>g.length))for(const g of groups)if(g.length)pool.push(g.shift());
    return pool;
  });
  const challenges=[],seen=new Set();
  while(challenges.length<500&&pools.some(p=>p.length)){
    for(const pool of pools){
      while(pool.length){
        const c=pool.shift(),key=JSON.stringify([c.start,c.target,c.direction]);
        if(seen.has(key))continue;
        seen.add(key);challenges.push({...c,id:'c-'+challenges.length.toString(16).padStart(20,'0')});break;
      }
      if(challenges.length===500)break;
    }
  }
  if(!challenges.length)return null;
  const data={schemaVersion:1,corpus:'local',title:'My bibliography (local only)',sourceNote:'Public base plus your manually entered papers and citations; not independently verified. Not shareable.',papers,edges,challenges};
  // Hash all actual graph contents plus base version to isolate local scores.
  const id='local-'+(await digest(JSON.stringify([baseEntry.id,data]))).slice(0,24);
  const model=graphModel(data);
  return {entry:{id,corpus:'local',title:data.title,active:true,paperCount:papers.length,edgeCount:edges.length,challengeCount:challenges.length},data,model,
    playableIds:new Set(challenges.flatMap(c=>[c.start,c.target]).filter(id=>localIds.has(id)))};
}
