import {readThemePreference,THEME_KEY} from './core.mjs';
import {fetchExplorationManifest,fetchExplorationGraph,hubDegrees,rankHubs,hubPage,hubLayout,HUB_PAGE_SIZE} from './explore-core.mjs';
const $=id=>document.getElementById(id);
const svgNS='http://www.w3.org/2000/svg';
function svg(tag,attrs={}){
  const n=document.createElementNS(svgNS,tag);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
  return n;
}
function el(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
function theme(){
  let value='system';try{value=readThemePreference(localStorage);}catch{}
  if(value==='system')delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme=value;
}
theme();
window.addEventListener('storage',e=>{if(e.key===null||e.key===THEME_KEY)theme();});
let entries=[],model=null,degrees=[],ranked=[],page=0,controller=null,generation=0;
let pinned=null,current=null,rendered=null,groups=new Map(),listButtons=new Map(),lines=[];
let zoom=0;
const ZOOM_LABELS=['Fit','150%','200%','300%'];
const direction=()=>$('explore-direction').value;
const lock=locked=>{for(const id of ['explore-direction','explore-minimum'])$(id).disabled=locked;};
function status(message,retry=false){$('explore-status').textContent=message;$('explore-retry').hidden=!retry;}
function clearDetails(){
  pinned=null;current=null;$('explore-paper').hidden=true;$('explore-prompt').hidden=false;
}
function showDetails(id){
  const n=rendered?.nodes.find(row=>row.id===id);
  if(!n)return;
  current=id;$('explore-prompt').hidden=true;$('explore-paper').hidden=false;
  $('explore-paper-title').textContent=n.paper.title;
  $('explore-paper-meta').textContent=[n.paper.authors||'Authors unavailable',n.paper.year||'Year unavailable'].join(' · ');
  $('explore-out').textContent=n.references;$('explore-in').textContent=n.citing;$('explore-both').textContent=n.both;
  $('explore-inspect').href='./paper.html?'+new URLSearchParams({dataset:$('explore-dataset').value,paper:id});
  const neighbors=new Set();
  for(const [a,b] of rendered.edges){
    if(a===id&&(direction()==='both'||direction()==='references'))neighbors.add(b);
    if(b===id&&(direction()==='both'||direction()==='citing'))neighbors.add(a);
  }
  $('explore-drawn').textContent=neighbors.size+' of '+n[direction()]+' neighbors in this direction connect to visible hubs.';
  for(const [key,g] of groups){g.classList.toggle('active',key===id);g.setAttribute('aria-pressed',String(key===pinned));}
  for(const [key,button] of listButtons)button.setAttribute('aria-pressed',String(key===pinned));
  for(const {line,from,to} of lines){const related=from===id||to===id;line.classList.toggle('highlight',related);line.classList.toggle('dim',!related);}
}
function restoreDetails(){
  // Retain a selected paper on tap/keyboard; otherwise leave the last inspected
  // paper visible so the user can read it without holding a mouse over a node.
  if(pinned&&pinned!==current)showDetails(pinned);
}
function pick(id){pinned=id;showDetails(id);}
function edgePath(a,b,reciprocal){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),ux=dx/d,uy=dy/d;
  const shift=reciprocal?18:0;
  const mx=(a.x+b.x)/2-uy*shift,my=(a.y+b.y)/2+ux*shift;
  const ad=Math.hypot(mx-a.x,my-a.y),bd=Math.hypot(mx-b.x,my-b.y);
  const start=[a.x+(mx-a.x)/ad*(a.radius+2),a.y+(my-a.y)/ad*(a.radius+2)];
  const end=[b.x+(mx-b.x)/bd*(b.radius+6),b.y+(my-b.y)/bd*(b.radius+6)];
  return 'M '+start.join(' ')+' Q '+mx+' '+my+' '+end.join(' ');
}
function setZoom(next){
  const graph=$('explore-graph'),viewport=graph.parentElement;
  const fractionX=(viewport.scrollLeft+viewport.clientWidth/2)/Math.max(1,viewport.scrollWidth);
  const fractionY=(viewport.scrollTop+viewport.clientHeight/2)/Math.max(1,viewport.scrollHeight);
  zoom=Math.max(0,Math.min(ZOOM_LABELS.length-1,next));
  graph.dataset.zoom=String(zoom);
  $('explore-zoom-level').textContent=ZOOM_LABELS[zoom];
  $('explore-zoom-out').disabled=zoom===0;$('explore-zoom-in').disabled=zoom===ZOOM_LABELS.length-1;
  $('explore-zoom-fit').disabled=zoom===0;
  viewport.scrollLeft=zoom?Math.max(0,fractionX*viewport.scrollWidth-viewport.clientWidth/2):0;
  viewport.scrollTop=zoom?Math.max(0,fractionY*viewport.scrollHeight-viewport.clientHeight/2):0;
}
function drawGraph(result){
  clearDetails();groups=new Map();listButtons=new Map();lines=[];rendered=result;
  const chart=$('explore-graph'),list=$('explore-list');chart.replaceChildren();list.replaceChildren();
  const layout=hubLayout(result.nodes,direction());chart.setAttribute('viewBox','0 0 '+layout.width+' '+layout.height);
  const defs=svg('defs'),marker=svg('marker',{id:'hub-arrow',viewBox:'0 0 10 10',refX:'9',refY:'5',markerWidth:'6',markerHeight:'6',orient:'auto-start-reverse'});
  marker.append(svg('path',{d:'M 0 0 L 10 5 L 0 10 Z',class:'hub-arrow'}));defs.append(marker);chart.append(defs);
  const byId=new Map(layout.nodes.map(n=>[n.id,n]));
  for(const [from,to] of result.edges){
    const line=svg('path',{d:edgePath(byId.get(from),byId.get(to),model.outgoing.get(to).has(from)),class:'hub-edge','marker-end':'url(#hub-arrow)','aria-hidden':'true'});
    chart.append(line);lines.push({line,from,to});
  }
  for(const n of layout.nodes){
    const label=n.paper.title+' · '+n[direction()]+' linked papers';
    const g=svg('g',{class:'hub-node',tabindex:'0',role:'button','aria-label':label,'aria-pressed':'false','data-hub-id':n.id,'data-degree':n[direction()],transform:'translate('+n.x+' '+n.y+')'});
    const t=svg('text',{'text-anchor':'middle','dominant-baseline':'central','aria-hidden':'true'});t.textContent=n[direction()];
    g.append(svg('circle',{r:n.radius}),t);groups.set(n.id,g);chart.append(g);
    g.addEventListener('pointerenter',()=>showDetails(n.id));g.addEventListener('pointerleave',restoreDetails);
    g.addEventListener('focus',()=>showDetails(n.id));g.addEventListener('blur',restoreDetails);
    g.addEventListener('click',event=>{
      pick(n.id);
      if(event.pointerType==='touch'||event.pointerType==='pen'){
        const details=$('explore-paper').getBoundingClientRect();
        if(details.bottom>innerHeight||details.top<0)$('explore-paper').scrollIntoView({block:'nearest'});
      }
    });
    g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(n.id);}});
    const li=el('li',''),button=el('button','');button.type='button';button.className='secondary';
    button.append(el('span',n.paper.title),el('strong',String(n[direction()])));button.setAttribute('aria-label',label);button.setAttribute('aria-pressed','false');listButtons.set(n.id,button);
    button.addEventListener('focus',()=>showDetails(n.id));button.addEventListener('click',()=>pick(n.id));
    li.append(button);list.append(li);
  }
  list.start=result.index*HUB_PAGE_SIZE+1;
  setZoom(0);
}
function renderPage(){
  const result=hubPage(model,ranked,page);page=result.index;
  $('explore-results').hidden=false;$('explore-empty').hidden=!!result.total;
  $('explore-visual').hidden=!result.total;$('explore-list-details').hidden=!result.total;
  $('explore-summary').textContent=result.total+' of '+model.papers.size+' papers qualify · '+result.edges.length+' directed links shown';
  $('explore-page').textContent=(page+1)+' / '+result.count;
  $('explore-prev').disabled=page===0;$('explore-next').disabled=page+1===result.count;
  drawGraph(result);
}
function filter(){
  if(!model)return;
  const min=$('explore-minimum').valueAsNumber;
  if(!Number.isSafeInteger(min)||min<1||min>9999){
    $('explore-minimum').setAttribute('aria-invalid','true');$('explore-results').hidden=true;
    status('Enter a whole number from 1 to 9999.');return;
  }
  $('explore-minimum').removeAttribute('aria-invalid');
  ranked=rankHubs(degrees,direction(),min);page=0;
  const e=entries.find(x=>x.id===$('explore-dataset').value);
  status(e.paperCount+' papers · '+e.edgeCount+' citation links'+(e.corpus==='demo'?' · Fictional practice':e.active?' · Verified snapshot':' · Archived snapshot'));
  renderPage();
}
async function loadGraph(){
  controller?.abort();controller=new AbortController();const gen=++generation;
  const e=entries.find(x=>x.id===$('explore-dataset').value);
  if(!e)return;
  model=null;degrees=[];ranked=[];lock(true);$('explore-results').hidden=true;status('Loading and verifying snapshot…');
  try{
    const next=await fetchExplorationGraph(e,controller.signal);
    if(gen!==generation)return;
    model=next;degrees=hubDegrees(model);lock(false);filter();
  }catch(err){
    if(gen!==generation)return;
    status(err.message||'Snapshot unavailable.',true);
  }
}
async function init(){
  $('explore-dataset').disabled=true;lock(true);status('Loading catalogue…');
  try{
    entries=await fetchExplorationManifest();
    const select=$('explore-dataset');select.replaceChildren();
    for(const entry of entries){
      const o=el('option',entry.title+(entry.active?'':' (archived snapshot)'));o.value=entry.id;select.append(o);
    }
    select.value=(entries.find(e=>e.active&&e.corpus!=='demo')||entries.find(e=>e.active)).id;
    select.disabled=false;await loadGraph();
  }catch(err){status(err.message||'Catalogue unavailable.',true);}
}
$('explore-dataset').addEventListener('change',loadGraph);
$('explore-direction').addEventListener('change',filter);
$('explore-minimum').addEventListener('input',filter);
$('explore-prev').addEventListener('click',()=>{page--;renderPage();});
$('explore-next').addEventListener('click',()=>{page++;renderPage();});
$('explore-zoom-in').addEventListener('click',()=>setZoom(zoom+1));
$('explore-zoom-out').addEventListener('click',()=>setZoom(zoom-1));
$('explore-zoom-fit').addEventListener('click',()=>setZoom(0));
$('explore-retry').addEventListener('click',()=>entries.length?loadGraph():init());
init();
