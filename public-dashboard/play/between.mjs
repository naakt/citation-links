import {readThemePreference,THEME_KEY} from './core.mjs';
import {fetchExplorationManifest,fetchExplorationGraph,paperSearchIndex,paperSearchPage,citationRouteNeighborhood,citationRouteSegment,citationRoutePage,citationRouteLayout} from './explore-core.mjs';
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

const endpoints={start:{id:null,page:0},end:{id:null,page:0}};
let entries=[],model=null,index=[],controller=null,generation=0,result=null,segment=null,segmentIndex=0,neighborPage=0,zoom=0;
let nodeElements=new Map(),listElements=new Map(),edges=[],inspected=null,pinned=null;
const zoomLabels=['Fit','150%','200%','300%'];
const meta=p=>[p.authors||'Authors unavailable',p.year||'Year unavailable'].join(' · ');
const control=(key,part)=>$('between-'+key+'-'+part);
function status(message,retry=false){$('between-status').textContent=message;$('between-retry').hidden=!retry;}
function clearResult(){
  result=null;segment=null;$('between-result').hidden=true;$('between-content').hidden=true;
  $('between-network').replaceChildren();$('between-route-list').replaceChildren();$('between-adjacent-list').replaceChildren();
}
function updateAction(){$('between-find').disabled=!(model&&endpoints.start.id&&endpoints.end.id);}
function renderSearch(key){
  if(!model)return;
  const state=endpoints[key],page=paperSearchPage(index,control(key,'search').value,state.page);state.page=page.index;
  const select=control(key,'select');select.replaceChildren();
  const placeholder=el('option',page.total?'Select a matching paper…':'No matching papers');placeholder.value='';select.append(placeholder);
  for(const paper of page.items){const o=el('option',paper.title);o.value=paper.id;select.append(o);}
  select.value=page.items.some(p=>p.id===state.id)?state.id:'';
  select.disabled=!page.total;control(key,'prev').disabled=page.index===0;control(key,'next').disabled=page.index+1===page.count;
  control(key,'page').textContent=page.total?(page.offset+1)+'–'+(page.offset+page.items.length)+' of '+page.total:'0 matches';
}
function choose(key,id){
  endpoints[key].id=model?.papers.has(id)?id:null;
  control(key,'chosen').textContent=endpoints[key].id?model.papers.get(id).title:key==='start'?'No starting paper selected.':'No destination paper selected.';
  clearResult();updateAction();
}
function resetEndpoints(){
  for(const key of ['start','end']){
    endpoints[key]={id:null,page:0};control(key,'search').value='';control(key,'chosen').textContent=key==='start'?'No starting paper selected.':'No destination paper selected.';
    control(key,'select').replaceChildren(el('option','Select a paper…'));control(key,'page').textContent='';
    for(const part of ['search','select','prev','next'])control(key,part).disabled=true;
  }
  $('between-direction').disabled=true;updateAction();
}
async function loadGraph(){
  controller?.abort();controller=new AbortController();const gen=++generation;
  const entry=entries.find(x=>x.id===$('between-dataset').value);if(!entry)return;
  model=null;index=[];clearResult();resetEndpoints();status('Loading and verifying snapshot…');
  try{
    const next=await fetchExplorationGraph(entry,controller.signal);if(gen!==generation)return;
    model=next;index=paperSearchIndex(model);$('between-direction').disabled=false;
    for(const key of ['start','end']){control(key,'search').disabled=false;renderSearch(key);}
    status(entry.paperCount+' papers · '+entry.edgeCount+' citation links'+(entry.corpus==='demo'?' · Fictional practice':entry.active?' · Verified snapshot':' · Archived snapshot'));
  }catch(err){if(gen!==generation)return;model=null;clearResult();resetEndpoints();status(err.message||'Snapshot unavailable.',true);}
}
async function init(){
  $('between-dataset').disabled=true;status('Loading catalogue…');
  try{
    entries=await fetchExplorationManifest();const select=$('between-dataset');select.replaceChildren();
    for(const entry of entries){const option=el('option',entry.title+(entry.active?'':' (archived snapshot)'));option.value=entry.id;select.append(option);}
    select.value=(entries.find(e=>e.active&&e.corpus!=='demo')||entries.find(e=>e.active)).id;select.disabled=false;await loadGraph();
  }catch(err){status(err.message||'Catalogue unavailable.',true);}
}
function setZoom(next){
  const graph=$('between-network'),viewport=graph.parentElement;
  const x=(viewport.scrollLeft+viewport.clientWidth/2)/Math.max(1,viewport.scrollWidth),y=(viewport.scrollTop+viewport.clientHeight/2)/Math.max(1,viewport.scrollHeight);
  zoom=Math.max(0,Math.min(zoomLabels.length-1,next));graph.dataset.zoom=String(zoom);
  $('between-zoom-level').textContent=zoomLabels[zoom];$('between-zoom-out').disabled=zoom===0;
  $('between-zoom-in').disabled=zoom===zoomLabels.length-1;$('between-zoom-fit').disabled=zoom===0;
  viewport.scrollLeft=zoom?Math.max(0,x*viewport.scrollWidth-viewport.clientWidth/2):0;
  viewport.scrollTop=zoom?Math.max(0,y*viewport.scrollHeight-viewport.clientHeight/2):0;
}
function nodeLabel(node){return node.route?'Step '+node.step+(node.start?' · Start':'')+(node.end?' · Destination':''):'A'+node.number+' · One-hop alternative';}
function nodeRelationship(node){
  if(node.route)return nodeLabel(node)+' on the selected shortest route.';
  return 'One hop from '+node.anchors.map(id=>model.papers.get(id).title).join(' · ')+'.';
}
function inspect(node,pin=false){
  inspected=node;if(pin)pinned=node;
  $('between-detail-prompt').hidden=true;$('between-detail').hidden=false;
  $('between-detail-title').textContent=node.paper.title;$('between-detail-meta').textContent=meta(node.paper);
  $('between-detail-relation').textContent=nodeRelationship(node);
  $('between-inspect').href='./paper.html?'+new URLSearchParams({dataset:$('between-dataset').value,paper:node.id});
  for(const [id,g] of nodeElements){g.classList.toggle('active',id===node.id);g.setAttribute('aria-pressed',String(id===pinned?.id));}
  for(const [id,button] of listElements){button.classList.toggle('between-list-selected',id===node.id);button.setAttribute('aria-pressed',String(id===pinned?.id));}
  for(const {path,from,to} of edges){const related=from===node.id||to===node.id;path.classList.toggle('highlight',related);path.classList.toggle('dim',!related);}
}
function restore(){if(pinned&&pinned!==inspected)inspect(pinned);}
function curve(a,b,reciprocal){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),shift=reciprocal?24:0;
  const mx=(a.x+b.x)/2-dy/d*shift,my=(a.y+b.y)/2+dx/d*shift;
  const ad=Math.hypot(mx-a.x,my-a.y),bd=Math.hypot(mx-b.x,my-b.y);
  return 'M '+(a.x+(mx-a.x)/ad*(a.radius+2))+' '+(a.y+(my-a.y)/ad*(a.radius+2))+' Q '+mx+' '+my+' '+(b.x+(mx-b.x)/bd*(b.radius+7))+' '+(b.y+(my-b.y)/bd*(b.radius+7));
}
function drawGraph(page){
  const chart=$('between-network');chart.replaceChildren();edges=[];nodeElements=new Map();listElements=new Map();inspected=null;pinned=null;
  $('between-detail-prompt').hidden=false;$('between-detail').hidden=true;
  const layout=citationRouteLayout(page);chart.setAttribute('viewBox','0 0 '+layout.width+' '+layout.height);
  const defs=svg('defs');
  for(const type of ['route','neighbor']){
    const marker=svg('marker',{id:'between-arrow-'+type,viewBox:'0 0 10 10',refX:'9',refY:'5',markerWidth:'6',markerHeight:'6',orient:'auto'});
    marker.append(svg('path',{d:'M 0 0 L 10 5 L 0 10 Z',class:'between-arrow-'+type}));defs.append(marker);
  }
  chart.append(defs);
  const byId=new Map(layout.nodes.map(n=>[n.id,n]));
  const neighborPairs=new Map();
  for(const e of page.neighborEdges){if(!neighborPairs.has(e.from))neighborPairs.set(e.from,new Set());neighborPairs.get(e.from).add(e.to);}
  function line(e,type){
    const path=svg('path',{d:curve(byId.get(e.from),byId.get(e.to),type==='neighbor'&&neighborPairs.get(e.to)?.has(e.from)),class:'between-'+type+'-edge','marker-end':'url(#between-arrow-'+type+')','data-from':e.from,'data-to':e.to,'aria-hidden':'true'});
    chart.append(path);edges.push({path,from:e.from,to:e.to});
  }
  for(const e of page.neighborEdges)line(e,'neighbor');
  for(const e of page.routeEdges)line(e,'route');
  for(const n of layout.nodes){
    const g=svg('g',{class:'between-node'+(n.route?' route':'')+(n.route&&(n.start||n.end)?' endpoint':''),role:'button',tabindex:'0','aria-label':nodeLabel(n)+': '+n.paper.title,'aria-pressed':'false','data-paper-id':n.id,transform:'translate('+n.x+' '+n.y+')'});
    const title=svg('title');title.textContent=nodeLabel(n)+': '+n.paper.title;
    const text=svg('text',{'text-anchor':'middle','dominant-baseline':'central','aria-hidden':'true'});text.textContent=n.route?String(n.step):'A'+n.number;
    g.append(title,svg('circle',{r:n.radius}),text);chart.append(g);nodeElements.set(n.id,g);
    g.addEventListener('pointerenter',()=>inspect(n));g.addEventListener('pointerleave',restore);
    g.addEventListener('focus',()=>inspect(n));g.addEventListener('blur',restore);
    g.addEventListener('click',e=>{inspect(n,true);if(e.pointerType==='touch'||e.pointerType==='pen')$('between-detail').scrollIntoView({block:'nearest'});});
    g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inspect(n,true);}});
  }
  const routeList=$('between-route-list'),adjacentList=$('between-adjacent-list');routeList.replaceChildren();adjacentList.replaceChildren();
  for(const n of layout.nodes){
    const li=el('li'),button=el('button');button.type='button';button.className='secondary';button.dataset.paperId=n.id;
    const number=el('span',n.route?String(n.step):'A'+n.number);number.className='paper-number';number.setAttribute('aria-hidden','true');
    const name=el('span');name.className='paper-name';
    const routeEdge=n.route?page.routeEdges.find(e=>e.to===n.id):null;
    const annotation=n.route?nodeLabel(n)+(routeEdge?' · '+routeEdge.relation:''):nodeRelationship(n);
    name.append(el('strong',n.paper.title),el('small',annotation));button.append(number,name);
    button.setAttribute('aria-label',nodeLabel(n)+': '+n.paper.title);button.setAttribute('aria-pressed','false');
    button.addEventListener('focus',()=>inspect(n));button.addEventListener('click',()=>inspect(n,true));
    listElements.set(n.id,button);li.append(button);(n.route?routeList:adjacentList).append(li);
  }
  $('between-adjacent-empty').hidden=!!page.total;setZoom(0);
}
function renderPage(){
  const p=citationRoutePage(segment,neighborPage);neighborPage=p.index;
  $('between-neighbor-summary').textContent=p.total?'One-hop papers '+(p.offset+1)+'–'+(p.offset+p.items.length)+' of '+p.total+' in this segment':'No additional one-hop papers in this segment';
  $('between-neighbor-page').textContent=(p.index+1)+' / '+p.count;$('between-neighbor-prev').disabled=p.index===0;$('between-neighbor-next').disabled=p.index+1===p.count;
  drawGraph(p);
}
function renderSegment(){
  segment=citationRouteSegment(model,result,segmentIndex);segmentIndex=segment.index;neighborPage=0;
  $('between-segment-summary').textContent='Path steps '+segment.path[0].step+'–'+segment.path.at(-1).step+' of '+(result.path.length-1);
  $('between-segment-page').textContent=(segmentIndex+1)+' / '+result.segmentCount;
  $('between-segment-prev').disabled=segmentIndex===0;$('between-segment-next').disabled=segmentIndex+1===result.segmentCount;
  renderPage();
}
function calculate(){
  if(!model||!endpoints.start.id||!endpoints.end.id)return;
  clearResult();result=citationRouteNeighborhood(model,endpoints.start.id,endpoints.end.id,$('between-direction').value);
  $('between-result').hidden=false;
  if(!result){$('between-result-status').textContent='No citation path connects these papers in the selected direction and snapshot. Try both directions or choose another paper.';}
  else{
    $('between-content').hidden=false;$('between-result-status').textContent='One shortest path found. Other equally short routes may exist.';
    $('between-hops').textContent=result.path.length-1;$('between-path-size').textContent=result.path.length;
    $('between-neighbor-count').textContent=result.neighborCount;segmentIndex=0;renderSegment();
  }
  $('between-result-heading').focus({preventScroll:true});$('between-result-heading').scrollIntoView({block:'start'});
}
for(const key of ['start','end']){
  control(key,'search').addEventListener('input',()=>{endpoints[key].page=0;renderSearch(key);});
  control(key,'select').addEventListener('change',()=>choose(key,control(key,'select').value));
  control(key,'prev').addEventListener('click',()=>{endpoints[key].page--;renderSearch(key);});
  control(key,'next').addEventListener('click',()=>{endpoints[key].page++;renderSearch(key);});
}
$('between-dataset').addEventListener('change',loadGraph);
$('between-direction').addEventListener('change',clearResult);
$('between-find').addEventListener('click',calculate);
$('between-segment-prev').addEventListener('click',()=>{segmentIndex--;renderSegment();});
$('between-segment-next').addEventListener('click',()=>{segmentIndex++;renderSegment();});
$('between-neighbor-prev').addEventListener('click',()=>{neighborPage--;renderPage();});
$('between-neighbor-next').addEventListener('click',()=>{neighborPage++;renderPage();});
$('between-zoom-in').addEventListener('click',()=>setZoom(zoom+1));
$('between-zoom-out').addEventListener('click',()=>setZoom(zoom-1));
$('between-zoom-fit').addEventListener('click',()=>setZoom(0));
$('between-retry').addEventListener('click',()=>entries.length?loadGraph():init());
init();
