import {readThemePreference,THEME_KEY} from './core.mjs';
import {fetchExplorationManifest,fetchExplorationGraph,paperSearchIndex,paperSearchPage,paperConnections,paperConnectionPage,paperConnectionLayout} from './explore-core.mjs';
const $=id=>document.getElementById(id);
const NS='http://www.w3.org/2000/svg';
function svg(tag,attrs={}){
  const n=document.createElementNS(NS,tag);
  for(const [key,value] of Object.entries(attrs))n.setAttribute(key,String(value));
  return n;
}
function el(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;}
function theme(){
  let value='system';try{value=readThemePreference(localStorage);}catch{}
  if(value==='system')delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme=value;
}
theme();
window.addEventListener('storage',e=>{if(e.key===null||e.key===THEME_KEY)theme();});

let entries=[],model=null,index=[],searchPage=0,connections=null,graphPage=0,zoom=0;
let controller=null,generation=0,requestedPaper=null,currentNeighbor=null,pinnedNeighbor=null;
let nodeElements=new Map(),edgeElements=[];
const labels=['Fit','150%','200%','300%'];
const meta=p=>[p.authors||'Authors unavailable',p.year||'Year unavailable'].join(' · ');
const relation=n=>n.outgoing&&n.incoming?'Reciprocal: each paper cites the other.':n.outgoing?'Outgoing reference: the selected paper cites this paper.':'Incoming citation: this paper cites the selected paper.';
function status(message,retry=false){$('paper-status').textContent=message;$('paper-retry').hidden=!retry;}
function writeLocation(id=null){
  const url=new URL(location.href);
  url.search='';
  const dataset=$('paper-dataset').value;
  if(entries.some(entry=>entry.id===dataset))url.searchParams.set('dataset',dataset);
  if(id&&model?.papers.has(id))url.searchParams.set('paper',id);
  history.replaceState(null,'',url);
}
function clearSelection(){
  connections=null;currentNeighbor=null;pinnedNeighbor=null;
  $('paper-results').hidden=true;$('paper-network').replaceChildren();$('paper-out-list').replaceChildren();$('paper-in-list').replaceChildren();
}
function renderSearch(){
  if(!model)return;
  const result=paperSearchPage(index,$('paper-search').value,searchPage);searchPage=result.index;
  $('paper-search-results').hidden=false;
  $('paper-search-count').textContent='('+result.total+')';
  $('paper-search-page').textContent=(result.index+1)+' / '+result.count;
  $('paper-search-prev').disabled=result.index===0;$('paper-search-next').disabled=result.index+1===result.count;
  $('paper-no-matches').hidden=!!result.total;
  const list=$('paper-matches');list.replaceChildren();
  for(const paper of result.items){
    const li=el('li'),button=el('button');button.type='button';button.className='secondary';button.dataset.paperId=paper.id;
    button.append(el('strong',paper.title),el('small',meta(paper)));
    button.addEventListener('click',()=>selectPaper(paper.id,true));li.append(button);list.append(li);
  }
}
function selectPaper(id,focus=false){
  if(!model?.papers.has(id)){$('paper-selection-message').textContent='Paper not found in this collection. Choose a paper below.';return;}
  requestedPaper=id;connections=paperConnections(model,id);graphPage=0;
  $('paper-selection-message').textContent='';
  $('paper-center-title').textContent=connections.paper.title;$('paper-center-meta').textContent=meta(connections.paper);
  $('paper-out-count').textContent=connections.outgoing;$('paper-in-count').textContent=connections.incoming;
  $('paper-distinct-count').textContent=connections.neighbors.length;
  $('paper-list-out-count').textContent='('+connections.outgoing+')';$('paper-list-in-count').textContent='('+connections.incoming+')';
  $('paper-results').hidden=false;$('paper-search-results').open=false;
  writeLocation(id);renderConnections();
  if(focus){$('paper-center-title').focus({preventScroll:true});$('paper-center-title').scrollIntoView({block:'start'});}
}
function setZoom(next){
  const graph=$('paper-network'),viewport=graph.parentElement;
  const x=(viewport.scrollLeft+viewport.clientWidth/2)/Math.max(1,viewport.scrollWidth),y=(viewport.scrollTop+viewport.clientHeight/2)/Math.max(1,viewport.scrollHeight);
  zoom=Math.max(0,Math.min(labels.length-1,next));graph.dataset.zoom=String(zoom);
  $('paper-zoom-level').textContent=labels[zoom];$('paper-zoom-out').disabled=zoom===0;
  $('paper-zoom-in').disabled=zoom===labels.length-1;$('paper-zoom-fit').disabled=zoom===0;
  viewport.scrollLeft=zoom?Math.max(0,x*viewport.scrollWidth-viewport.clientWidth/2):0;
  viewport.scrollTop=zoom?Math.max(0,y*viewport.scrollHeight-viewport.clientHeight/2):0;
}
function curve(a,b,reciprocal){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),shift=reciprocal?33:0;
  const mx=(a.x+b.x)/2-dy/d*shift,my=(a.y+b.y)/2+dx/d*shift;
  const ad=Math.hypot(mx-a.x,my-a.y),bd=Math.hypot(mx-b.x,my-b.y);
  const sx=a.x+(mx-a.x)/ad*(a.radius+2),sy=a.y+(my-a.y)/ad*(a.radius+2);
  const ex=b.x+(mx-b.x)/bd*(b.radius+7),ey=b.y+(my-b.y)/bd*(b.radius+7);
  return 'M '+sx+' '+sy+' Q '+mx+' '+my+' '+ex+' '+ey;
}
function showNeighbor(node,pin=false){
  if(!node||node.center)return;
  currentNeighbor=node;if(pin)pinnedNeighbor=node;
  $('paper-neighbor-prompt').hidden=true;$('paper-neighbor').hidden=false;
  $('paper-neighbor-title').textContent=node.paper.title;$('paper-neighbor-meta').textContent=meta(node.paper);
  $('paper-neighbor-relation').textContent=relation(node);
  for(const [id,g] of nodeElements){g.classList.toggle('active',id===node.id);g.setAttribute('aria-pressed',String(id===pinnedNeighbor?.id));}
  for(const {path,id} of edgeElements){path.classList.toggle('highlight',id===node.id);path.classList.toggle('dim',id!==node.id);}
}
function restoreNeighbor(){if(pinnedNeighbor&&pinnedNeighbor!==currentNeighbor)showNeighbor(pinnedNeighbor);}
function drawNetwork(result){
  const chart=$('paper-network');chart.replaceChildren();nodeElements=new Map();edgeElements=[];currentNeighbor=null;pinnedNeighbor=null;
  $('paper-neighbor-prompt').hidden=false;$('paper-neighbor').hidden=true;
  const layout=paperConnectionLayout(connections.paper,result.items);
  chart.setAttribute('viewBox','0 0 '+layout.width+' '+layout.height);
  const defs=svg('defs');
  for(const dir of ['outgoing','incoming']){
    const marker=svg('marker',{id:'paper-arrow-'+dir,viewBox:'0 0 10 10',refX:'9',refY:'5',markerWidth:'6',markerHeight:'6',orient:'auto'});
    marker.append(svg('path',{d:'M 0 0 L 10 5 L 0 10 Z',class:'paper-arrow-'+dir}));defs.append(marker);
  }
  chart.append(defs);
  const nodes=new Map(layout.nodes.map(n=>[n.id,n]));
  for(const edge of result.edges){
    const id=edge.direction==='outgoing'?edge.to:edge.from,neighbor=nodes.get(id);
    const path=svg('path',{d:curve(nodes.get(edge.from),nodes.get(edge.to),neighbor.incoming&&neighbor.outgoing),class:'paper-network-edge '+edge.direction,'marker-end':'url(#paper-arrow-'+edge.direction+')','data-from':edge.from,'data-to':edge.to,'data-direction':edge.direction,'aria-hidden':'true'});
    chart.append(path);edgeElements.push({path,id});
  }
  for(const node of layout.nodes){
    const cls=node.center?'paper-center-node':'paper-connection-node '+(node.outgoing&&node.incoming?'reciprocal':node.outgoing?'outgoing':'incoming');
    const g=svg('g',{class:cls,transform:'translate('+node.x+' '+node.y+')','data-paper-id':node.id});
    const label=node.center?'Selected: '+node.paper.title:node.number+'. '+node.paper.title+' · '+relation(node);
    const t=svg('text',{'text-anchor':'middle','dominant-baseline':'central','aria-hidden':'true'});t.textContent=node.center?'Selected':node.number;
    const title=svg('title');title.textContent=label;
    g.append(title,svg('circle',{r:node.radius}),t);chart.append(g);
    if(node.center){g.setAttribute('role','img');g.setAttribute('aria-label',label);continue;}
    g.setAttribute('role','button');g.setAttribute('tabindex','0');g.setAttribute('aria-label',label);g.setAttribute('aria-pressed','false');
    nodeElements.set(node.id,g);
    g.addEventListener('pointerenter',()=>showNeighbor(node));g.addEventListener('pointerleave',restoreNeighbor);
    g.addEventListener('focus',()=>showNeighbor(node));g.addEventListener('blur',restoreNeighbor);
    g.addEventListener('click',e=>{showNeighbor(node,true);if(e.pointerType==='touch'||e.pointerType==='pen')$('paper-neighbor').scrollIntoView({block:'nearest'});});
    g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showNeighbor(node,true);}});
  }
  setZoom(0);
}
function drawList(result,direction){
  const list=$('paper-'+direction+'-list'),empty=$('paper-'+direction+'-empty');
  const flag=direction==='out'?'outgoing':'incoming',visible=result.items.filter(n=>n[flag]);
  list.replaceChildren();empty.hidden=!!visible.length;
  empty.textContent=connections[flag]?'No papers in this direction on this graph page.':'No papers in this direction are recorded in the snapshot.';
  for(const node of visible){
    const li=el('li'),button=el('button');button.type='button';button.className='secondary';button.dataset.paperId=node.id;
    const number=el('span',String(node.number));number.className='paper-number';number.setAttribute('aria-hidden','true');
    const name=el('span');name.className='paper-name';name.append(el('strong',node.paper.title),el('small',meta(node.paper)));
    button.setAttribute('aria-label','Explore '+node.paper.title);button.append(number,name);
    button.addEventListener('click',()=>selectPaper(node.id,true));li.append(button);list.append(li);
  }
}
function renderConnections(){
  const result=paperConnectionPage(connections,graphPage);graphPage=result.index;
  $('paper-graph-summary').textContent=result.total?('Showing '+(result.offset+1)+'–'+(result.offset+result.items.length)+' of '+result.total+' linked papers · '+result.edges.length+' directed citations shown'):'No direct connections in this snapshot';
  $('paper-graph-page').textContent=(result.index+1)+' / '+result.count;
  $('paper-graph-prev').disabled=result.index===0;$('paper-graph-next').disabled=result.index+1===result.count;
  $('paper-isolated').hidden=!!result.total;$('paper-visual').hidden=!result.total;
  drawNetwork(result);drawList(result,'out');drawList(result,'in');
}
async function loadGraph(){
  controller?.abort();controller=new AbortController();const gen=++generation;
  const entry=entries.find(x=>x.id===$('paper-dataset').value);if(!entry)return;
  model=null;index=[];searchPage=0;clearSelection();$('paper-search').disabled=true;$('paper-search-results').hidden=true;
  status('Loading and verifying snapshot…');
  try{
    const next=await fetchExplorationGraph(entry,controller.signal);if(gen!==generation)return;
    model=next;index=paperSearchIndex(model);$('paper-search').disabled=false;
    status(entry.paperCount+' papers · '+entry.edgeCount+' citation links'+(entry.corpus==='demo'?' · Fictional practice':entry.active?' · Verified snapshot':' · Archived snapshot'));
    renderSearch();$('paper-search-results').open=true;
    if(requestedPaper){if(model.papers.has(requestedPaper))selectPaper(requestedPaper);else{$('paper-selection-message').textContent='The requested paper is not in this collection. Choose another paper.';requestedPaper=null;writeLocation();}}
  }catch(err){if(gen!==generation)return;model=null;clearSelection();$('paper-search').disabled=true;$('paper-search-results').hidden=true;status(err.message||'Snapshot unavailable.',true);}
}
async function init(){
  $('paper-dataset').disabled=true;$('paper-search').disabled=true;status('Loading catalogue…');
  try{
    entries=await fetchExplorationManifest();
    const select=$('paper-dataset');select.replaceChildren();
    for(const entry of entries){const option=el('option',entry.title+(entry.active?'':' (archived snapshot)'));option.value=entry.id;select.append(option);}
    const params=new URLSearchParams(location.search),requested=params.get('dataset');
    const selected=entries.find(e=>e.id===requested)||entries.find(e=>e.active&&e.corpus!=='demo')||entries.find(e=>e.active);
    select.value=selected.id;requestedPaper=!requested||requested===selected.id?params.get('paper'):null;
    if(requested&&requested!==selected.id)$('paper-selection-message').textContent='The requested collection is unavailable. Showing the active collection.';
    select.disabled=false;await loadGraph();
  }catch(err){status(err.message||'Catalogue unavailable.',true);}
}
$('paper-dataset').addEventListener('change',()=>{requestedPaper=null;$('paper-search').value='';$('paper-selection-message').textContent='';writeLocation();loadGraph();});
$('paper-search').addEventListener('input',()=>{searchPage=0;$('paper-search-results').open=true;renderSearch();});
$('paper-search').addEventListener('focus',()=>{if(model)$('paper-search-results').open=true;});
$('paper-search-prev').addEventListener('click',()=>{searchPage--;renderSearch();});
$('paper-search-next').addEventListener('click',()=>{searchPage++;renderSearch();});
$('paper-graph-prev').addEventListener('click',()=>{graphPage--;renderConnections();});
$('paper-graph-next').addEventListener('click',()=>{graphPage++;renderConnections();});
$('paper-neighbor-open').addEventListener('click',()=>{if(currentNeighbor)selectPaper(currentNeighbor.id,true);});
$('paper-zoom-in').addEventListener('click',()=>setZoom(zoom+1));
$('paper-zoom-out').addEventListener('click',()=>setZoom(zoom-1));
$('paper-zoom-fit').addEventListener('click',()=>setZoom(0));
$('paper-retry').addEventListener('click',()=>entries.length?loadGraph():init());
init();
