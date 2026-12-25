/** Read-only snapshot exploration. No race state or browser writes. */
import {VERSION_RE,graphModel,readBounded} from './core.mjs';

export const HUB_PAGE_SIZE=24;
export const HUB_DIRECTIONS=Object.freeze(['both','references','citing']);

// Count distinct playable neighbors, exactly as Standard/directional race traversal does.
// In both mode a reciprocal citation is one possible next paper, not two.
export function hubDegrees(model){
  return [...model.papers].map(([id,paper])=>{
    const out=model.outgoing.get(id),inc=model.incoming.get(id);
    return {id,paper,references:out.size,citing:inc.size,both:new Set([...out,...inc]).size};
  });
}
export function rankHubs(degrees,direction,minimum){
  if(!HUB_DIRECTIONS.includes(direction)||!Number.isSafeInteger(minimum)||minimum<1||minimum>9999)
    throw Error('Choose a whole number from 1 to 9999.');
  return degrees.filter(row=>row[direction]>=minimum)
    .sort((a,b)=>b[direction]-a[direction]||a.paper.title.localeCompare(b.paper.title)||a.id.localeCompare(b.id));
}
export function hubPage(model,ranked,page=0){
  const count=Math.max(1,Math.ceil(ranked.length/HUB_PAGE_SIZE));
  const index=Math.max(0,Math.min(Number.isSafeInteger(page)?page:0,count-1));
  const nodes=ranked.slice(index*HUB_PAGE_SIZE,(index+1)*HUB_PAGE_SIZE);
  const ids=new Set(nodes.map(n=>n.id)),edges=[];
  for(const {id} of nodes) for(const to of model.outgoing.get(id)) if(ids.has(to)) edges.push([id,to]);
  return {nodes,edges,index,count,total:ranked.length};
}
// Place the largest hub centrally and use two deterministic, well-spaced elliptical rings.
// The layout is a visual overview, not a geographical or distance/centrality calculation.
export function hubLayout(nodes,direction){
  const width=760,height=540,cx=width/2,cy=height/2;
  const max=nodes[0]?.[direction]||1;
  return {width,height,nodes:nodes.map((n,i)=>{
    const radius=22+8*Math.sqrt(n[direction]/max);
    if(i===0)return {...n,x:cx,y:cy,radius};
    const inner=i<=8,offset=inner?1:9,slots=Math.min(inner?8:15,nodes.length-offset);
    const angle=-Math.PI/2+2*Math.PI*(i-offset)/slots+(inner?0:Math.PI/15);
    return {...n,x:cx+Math.cos(angle)*(inner?155:315),y:cy+Math.sin(angle)*(inner?105:210),radius};
  })};
}

// Validate the same manifest constraints and immutable bytes as the race loader.
export function explorationManifest(m){
  if(m?.schemaVersion!==1||!Array.isArray(m.datasets)||!m.datasets.length||m.datasets.length>60)
    throw Error('Catalogue manifest is unavailable or invalid.');
  const ids=new Set();let total=0;
  for(const e of m.datasets){
    if(!e||!VERSION_RE.test(e.id)||ids.has(e.id)||e.file!=='datasets/'+e.id+'.json'||!e.id.startsWith(e.corpus+'-')||
      !/^[a-f0-9]{64}$/.test(e.sha256)||!e.id.endsWith(e.sha256.slice(0,24))||
      !Number.isInteger(e.bytes)||e.bytes<=0||e.bytes>10*1024*1024||
      typeof e.active!=='boolean'||typeof e.title!=='string'||e.title.length>100||
      !Number.isInteger(e.paperCount)||e.paperCount<3||e.paperCount>10000||
      !Number.isInteger(e.edgeCount)||e.edgeCount<2||e.edgeCount>100000||
      !Number.isInteger(e.challengeCount)||e.challengeCount<1||e.challengeCount>500)
      throw Error('Invalid public dataset entry.');
    total+=e.bytes;ids.add(e.id);
    if(total>50*1024*1024)throw Error('Catalogue exceeds the retained dataset budget.');
  }
  if(!m.datasets.some(e=>e.active))throw Error('No active public collection.');
  return m.datasets;
}
export async function fetchExplorationManifest(signal){
  const r=await fetch('./manifest.json',{cache:'no-cache',signal});
  if(!r.ok)throw Error('Catalogue could not be downloaded.');
  return explorationManifest(JSON.parse(new TextDecoder().decode(await readBounded(r,65536))));
}
export async function fetchExplorationGraph(entry,signal){
  const r=await fetch('./'+entry.file,{cache:'force-cache',signal});
  if(!r.ok)throw Error('Dataset could not be downloaded.');
  const bytes=await readBounded(r,entry.bytes);
  if(bytes.byteLength!==entry.bytes)throw Error('Dataset size differs from manifest.');
  if(!globalThis.crypto?.subtle)throw Error('Use HTTPS or localhost to verify the dataset.');
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==entry.sha256)throw Error('Dataset checksum did not match; retry after publication finishes.');
  const model=graphModel(JSON.parse(new TextDecoder().decode(bytes)));
  if(model.data.corpus!==entry.corpus||model.papers.size!==entry.paperCount||model.data.edges.length!==entry.edgeCount||
    model.challenges.size!==entry.challengeCount)throw Error('Dataset contents do not match manifest.');
  return model;
}

// Separate bounded views for an individual paper. Indexing and links stay local
// to the same verified snapshot; no search or citation requests leave the site.
export const PAPER_SEARCH_PAGE_SIZE=12;
export const PAPER_CONNECTION_PAGE_SIZE=12;
const paperOrder=(a,b)=>a.title.localeCompare(b.title)||a.id.localeCompare(b.id);
export function paperSearchIndex(model){
  return [...model.papers.values()].sort(paperOrder).map(paper=>({
    paper,text:[paper.title,paper.authors,paper.year,paper.id].filter(v=>v!=null).join(' ').toLowerCase()
  }));
}
function boundedPage(items,page,size){
  const count=Math.max(1,Math.ceil(items.length/size));
  const index=Math.max(0,Math.min(Number.isSafeInteger(page)?page:0,count-1));
  return {index,count,total:items.length,offset:index*size,items:items.slice(index*size,(index+1)*size)};
}
export function paperSearchPage(index,query='',page=0){
  const tokens=String(query).trim().toLowerCase().slice(0,400).split(/\s+/).filter(Boolean);
  return boundedPage(index.filter(row=>tokens.every(token=>row.text.includes(token))).map(row=>row.paper),page,PAPER_SEARCH_PAGE_SIZE);
}
export function paperConnections(model,id){
  const paper=model.papers.get(id);
  if(!paper)throw Error('Paper was not found in this collection.');
  const out=model.outgoing.get(id),inc=model.incoming.get(id);
  const papers=[...new Set([...out,...inc])].map(key=>model.papers.get(key)).sort(paperOrder);
  return {paper,outgoing:out.size,incoming:inc.size,neighbors:papers.map((neighbor,i)=>({
    paper:neighbor,id:neighbor.id,number:i+1,outgoing:out.has(neighbor.id),incoming:inc.has(neighbor.id)
  }))};
}
export function paperConnectionPage(connections,page=0){
  const result=boundedPage(connections.neighbors,page,PAPER_CONNECTION_PAGE_SIZE);
  const edges=[];
  for(const node of result.items){
    if(node.outgoing)edges.push({from:connections.paper.id,to:node.id,direction:'outgoing'});
    if(node.incoming)edges.push({from:node.id,to:connections.paper.id,direction:'incoming'});
  }
  return {...result,edges};
}
export function paperConnectionLayout(center,neighbors){
  const width=700,height=470,cx=width/2,cy=height/2;
  const nodes=[{id:center.id,paper:center,x:cx,y:cy,radius:47,center:true}];
  for(const [i,node] of neighbors.entries()){
    const angle=-Math.PI/2+2*Math.PI*i/neighbors.length;
    nodes.push({...node,x:cx+270*Math.cos(angle),y:cy+174*Math.sin(angle),radius:25});
  }
  return {width,height,nodes};
}

// Breadth-first search on the existing adjacency indexes (unit-cost citations).
// A head index, rather than Array.shift(), keeps the queue linear in vertices.
function visitConnections(model,id,direction,visit){
  if(direction!=='citing')for(const next of model.outgoing.get(id))visit(next,'outgoing');
  if(direction!=='references')for(const next of model.incoming.get(id))visit(next,'incoming');
}
export function shortestCitationPath(model,start,end,direction='both'){
  if(!HUB_DIRECTIONS.includes(direction)||!model.papers.has(start)||!model.papers.has(end))
    throw Error('Choose two papers and a valid citation direction.');
  const predecessor=new Map([[start,null]]),queue=[start];
  for(let head=0;head<queue.length&&!predecessor.has(end);head++){
    const current=queue[head];
    visitConnections(model,current,direction,next=>{
      if(!predecessor.has(next)){predecessor.set(next,current);queue.push(next);}
    });
  }
  if(!predecessor.has(end))return null;
  const path=[];
  for(let id=end;id!==null;id=predecessor.get(id))path.push(id);
  return path.reverse();
}
export const ROUTE_SEGMENT_HOPS=4;
export const ROUTE_NEIGHBOR_PAGE_SIZE=12;
export function citationRouteNeighborhood(model,start,end,direction='both'){
  const path=shortestCitationPath(model,start,end,direction);
  if(!path)return null;
  const pathIds=new Set(path),neighbors=new Set();
  for(const id of path)visitConnections(model,id,direction,next=>{if(!pathIds.has(next))neighbors.add(next);});
  return {path,pathIds,direction,neighborCount:neighbors.size,segmentCount:Math.max(1,Math.ceil((path.length-1)/ROUTE_SEGMENT_HOPS))};
}
// Segment routes overlap by one path node, preserving every hop. Neighbor
// memberships/edges are deduplicated within the segment, not across pages.
export function citationRouteSegment(model,result,segment=0){
  const index=Math.max(0,Math.min(Number.isSafeInteger(segment)?segment:0,result.segmentCount-1));
  const offset=index*ROUTE_SEGMENT_HOPS;
  const path=result.path.slice(offset,offset+ROUTE_SEGMENT_HOPS+1).map((id,i)=>({
    id,paper:model.papers.get(id),step:offset+i,start:offset+i===0,end:offset+i===result.path.length-1
  }));
  const byId=new Map(),routeEdges=[];
  for(let i=0;i<path.length;i++){
    const anchor=path[i];
    if(i>0){
      const previous=path[i-1].id;
      routeEdges.push({from:previous,to:anchor.id,relation:model.outgoing.get(previous).has(anchor.id)&&model.incoming.get(previous).has(anchor.id)?'Both directions':model.outgoing.get(previous).has(anchor.id)?'Reference':'Citing paper'});
    }
    visitConnections(model,anchor.id,result.direction,(next,direction)=>{
      if(result.pathIds.has(next))return;
      if(!byId.has(next))byId.set(next,{id:next,paper:model.papers.get(next),anchors:new Set(),edges:[]});
      const n=byId.get(next);n.anchors.add(anchor.id);
      n.edges.push(direction==='outgoing'?{from:anchor.id,to:next,direction}:{from:next,to:anchor.id,direction});
    });
  }
  const neighbors=[...byId.values()].sort((a,b)=>paperOrder(a.paper,b.paper)).map((n,i)=>({...n,number:i+1,anchors:[...n.anchors]}));
  return {index,offset,path,routeEdges,neighbors};
}
export function citationRoutePage(segment,page=0){
  const p=boundedPage(segment.neighbors,page,ROUTE_NEIGHBOR_PAGE_SIZE);
  return {...p,path:segment.path,routeEdges:segment.routeEdges,neighborEdges:p.items.flatMap(n=>n.edges)};
}
export function citationRouteLayout(page){
  const width=880,height=500,cy=height/2;
  const nodes=page.path.map((n,i)=>({...n,x:page.path.length===1?width/2:75+i*(width-150)/(page.path.length-1),y:cy,radius:36,route:true}));
  // Alternate top/bottom so small pages are balanced; distribute each row evenly.
  const groups=[page.items.filter((_,i)=>i%2===0),page.items.filter((_,i)=>i%2===1)];
  for(const [row,items] of groups.entries())for(const [i,n] of items.entries()){
    nodes.push({...n,x:items.length===1?width/2:72+i*(width-144)/(items.length-1),y:row===0?75:height-75,radius:25,route:false});
  }
  return {width,height,nodes};
}
