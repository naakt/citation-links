import {hubLayout,paperConnectionLayout,citationRouteLayout} from '/play/explore-core.mjs';
import {THEME_KEY,normalizeTheme,readPreference} from './preferences.mjs';
const $=id=>document.getElementById(id);
let storage;try{storage=localStorage;}catch{}
const theme=readPreference(storage,THEME_KEY,normalizeTheme);
if(theme!=='system')document.documentElement.dataset.theme=theme;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
const status=text=>$('explore-status').textContent=text;
let busy=false,searchPage=0,resultPage=0,segment=0,startPaper=null,endPaper=null,selected=null,lastQuery='',resultAction=null,revision=0;
function invalidateResult(){revision++;resultAction=null;resultPage=segment=0;$('explore-result').hidden=true;}
async function request(input){
  if(busy)return null;busy=true;status('Loading…');
  try{
    const response=await fetch('./explore',{method:'POST',credentials:'same-origin',mode:'same-origin',referrerPolicy:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    if(!response.ok)throw Error(({401:'Refresh the page to renew your anonymous session.',409:'Finish or leave your active race or waiting room before exploring.',429:'Explorer is busy. Wait before requesting another page.'})[response.status]??'Could not explore this selection.');
    status('');return await response.json();
  }catch(error){status(error.message);return null;}finally{busy=false;}
}
const metadata=p=>[p.authors,p.year].filter(Boolean).join(' · ');
function paperLine(p){const line=el('li');line.append(el('strong',p.title),el('p',metadata(p)));return line;}
function updateSelection(){
  $('start-paper').textContent='Start: '+(startPaper?.title??'not selected');
  $('end-paper').textContent='Destination: '+(endPaper?.title??'not selected');
  $('path-go').disabled=!startPaper||!endPaper;
}
async function search(){
  const mode=$('explore-mode').value,revisionAtStart=revision;
  const data=await request({action:'search',query:lastQuery,page:searchPage});if(!data||revisionAtStart!==revision||mode!==$('explore-mode').value)return;
  searchPage=data.index;
  $('search-results').replaceChildren(...data.items.map(p=>{
    const row=el('div');row.className='explore-paper';row.append(el('strong',p.title),el('p',metadata(p)));
    if(mode==='paper')row.append(button('Inspect paper',()=>{if(busy)return;selected=p;invalidateResult();show('paper');}));
    else row.append(button('Use as start',()=>{if(busy)return;startPaper=p;invalidateResult();updateSelection();}),button('Use as destination',()=>{if(busy)return;endPaper=p;invalidateResult();updateSelection();}));
    return row;
  }));
  if(!data.total)$('search-results').append(el('p','No matching papers.'));
  $('search-page').textContent=(searchPage+1)+' / '+data.count+' · '+data.total+' papers';
  $('search-prev').disabled=searchPage===0;$('search-next').disabled=searchPage===data.count-1;
}
const ns='http://www.w3.org/2000/svg';
function svg(tag,attrs={},text){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;}
function diagram(layout,edges,numberFor){
  const byId=new Map(layout.nodes.map(n=>[n.id,n]));
  const graph=svg('svg',{viewBox:'0 0 '+layout.width+' '+layout.height,role:'img','aria-label':'Directed citation links; see numbered paper list below'});
  const defs=svg('defs');for(const kind of ['route','citation']){const marker=svg('marker',{id:'explore-'+kind,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto'});marker.append(svg('path',{d:'M0 0 L10 5 L0 10Z',class:'explore-arrow '+kind}));defs.append(marker);}graph.append(defs);
  const keys=new Set(edges.map(e=>e.from+'|'+e.to));
  for(const e of edges){const a=byId.get(e.from),b=byId.get(e.to);if(!a||!b||a===b)continue;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
    const sx=a.x+dx/len*a.radius,sy=a.y+dy/len*a.radius,ex=b.x-dx/len*(b.radius+3),ey=b.y-dy/len*(b.radius+3);
    const bend=keys.has(e.to+'|'+e.from)?24:0,cx=(sx+ex)/2-dy/len*bend,cy=(sy+ey)/2+dx/len*bend;
    const kind=e.route?'route':'citation';graph.append(svg('path',{d:'M '+sx+' '+sy+' Q '+cx+' '+cy+' '+ex+' '+ey,class:'explore-edge '+kind,'marker-end':'url(#explore-'+kind+')'}));
  }
  for(const n of layout.nodes){const g=svg('g');g.append(svg('title',{},n.paper.title),svg('circle',{cx:n.x,cy:n.y,r:n.radius,class:n.center||n.route?'explore-node focus':'explore-node'}),svg('text',{x:n.x,y:n.y+4,'text-anchor':'middle',class:'explore-number'},numberFor(n)));graph.append(g);}
  $('explore-graph').replaceChildren(graph);$('explore-graph').classList.remove('zoomed');$('explore-zoom').textContent='Zoom in';
}
async function show(action){
  const mode=$('explore-mode').value,direction=$('direction').value,revisionAtStart=revision;
  let input;
  if(action==='hubs')input={action,page:resultPage,direction,minimum:Number($('minimum').value)};
  if(action==='paper'&&selected)input={action,page:resultPage,id:selected.id};
  if(action==='path'&&startPaper&&endPaper)input={action,page:resultPage,segment,start:startPaper.id,end:endPaper.id,direction};
  if(!input)return;
  const data=await request(input);if(!data||revisionAtStart!==revision||mode!==$('explore-mode').value)return;
  resultAction=action;$('explore-result').hidden=false;$('explore-zoom').hidden=false;
  $('segment-controls').hidden=action!=='path'||!data.reachable;
  const list=$('explore-list');list.replaceChildren();list.start=1;
  if(action==='path'&&!data.reachable){$('result-title').textContent='No valid path';$('result-detail').textContent='No route exists in this citation direction.';$('explore-graph').replaceChildren();$('explore-zoom').hidden=true;$('result-prev').disabled=$('result-next').disabled=true;$('result-page').textContent='';return;}
  resultPage=data.index;const pages=data.count;
  $('result-page').textContent=(resultPage+1)+' / '+pages;
  $('result-prev').disabled=resultPage===0;$('result-next').disabled=resultPage===pages-1;
  if(action==='hubs'){
    $('result-title').textContent='Citation hubs';$('result-detail').textContent=data.total+' matching papers. Arrows are actual citation direction.';
    list.start=data.index*24+1;
    const layout=hubLayout(data.nodes,direction);diagram(layout,data.edges.map(([from,to])=>({from,to})),n=>String(data.index*24+data.nodes.findIndex(x=>x.id===n.id)+1));
    for(const n of data.nodes){const line=paperLine(n.paper);line.append(el('p',n.references+' references · '+n.citing+' citing papers'));list.append(line);}
  }else if(action==='paper'){
    $('result-title').textContent=data.paper.title;$('result-detail').textContent=data.outgoing+' outgoing · '+data.incoming+' incoming. Arrows point from citing to cited paper.';
    const layout=paperConnectionLayout(data.paper,data.items);diagram(layout,data.edges,n=>n.center?'●':String(n.number));
    list.start=data.offset+1;
    for(const n of data.items){const line=paperLine(n.paper);line.append(el('p',n.outgoing&&n.incoming?'Mutual citation':n.outgoing?'Outgoing reference':'Incoming citing paper'));list.append(line);}
  }else{
    segment=data.segment;$('segment-page').textContent=(segment+1)+' / '+data.segments;
    $('segment-prev').disabled=segment===0;$('segment-next').disabled=segment===data.segments-1;
    $('result-title').textContent=data.hops+' hops · shortest path';$('result-detail').textContent=data.neighborCount+' distinct one-hop neighbors across the route. Thicker arrows show route traversal; thinner arrows show actual citation direction.';
    diagram(citationRouteLayout(data),[...data.routeEdges.map(e=>({...e,route:true})),...data.neighborEdges],n=>n.route?'#'+n.step:String(n.number));
    for(const n of data.path){const line=paperLine(n.paper);line.prepend(el('span','Path step #'+n.step+' · '));list.append(line);}
    for(const n of data.items){const line=paperLine(n.paper);line.prepend(el('span','Neighbor '+n.number+' · '));list.append(line);}
  }
}
function mode(){
  invalidateResult();const m=$('explore-mode').value;$('hubs-form').hidden=m!=='hubs';$('search-box').hidden=m==='hubs';$('path-box').hidden=m!=='path';
  $('direction-box').hidden=m==='paper';$('explore-result').hidden=true;$('search-results').replaceChildren();$('search-page').textContent='';$('search-prev').disabled=$('search-next').disabled=true;
  searchPage=resultPage=segment=0;lastQuery='';$('query').value='';resultAction=null;
}
$('explore-mode').onchange=mode;
$('direction').onchange=invalidateResult;$('minimum').onchange=invalidateResult;
$('search-form').onsubmit=e=>{e.preventDefault();if(busy)return;lastQuery=$('query').value;searchPage=0;search();};
$('search-prev').onclick=()=>{if(busy)return;searchPage=Math.max(0,searchPage-1);search();};$('search-next').onclick=()=>{if(busy)return;searchPage++;search();};
$('hubs-go').onclick=()=>{if(busy)return;resultPage=0;show('hubs');};$('path-go').onclick=()=>{if(busy)return;resultPage=segment=0;show('path');};
$('result-prev').onclick=()=>{if(busy)return;resultPage=Math.max(0,resultPage-1);show(resultAction);};$('result-next').onclick=()=>{if(busy)return;resultPage++;show(resultAction);};
$('segment-prev').onclick=()=>{if(busy)return;segment=Math.max(0,segment-1);resultPage=0;show('path');};$('segment-next').onclick=()=>{if(busy)return;segment++;resultPage=0;show('path');};
$('explore-zoom').onclick=()=>{$('explore-zoom').textContent=$('explore-graph').classList.toggle('zoomed')?'Fit graph':'Zoom in';};
async function openExplorer(){
  try{
    const session=await fetch('./identity',{
      method:'POST',credentials:'same-origin',mode:'same-origin',referrerPolicy:'same-origin',
      headers:{'Content-Type':'application/json'},body:'{}'
    });
    if(!session.ok)throw Error('Could not open an anonymous session. Try again shortly.');
    const me=await fetch('./me',{credentials:'same-origin',mode:'same-origin'}).then(r=>r.json());
    if(!me.player)throw Error('Enable first-party cookies to explore the online dataset.');
    $('explorer').hidden=false;
    const view=location.hash.slice(1);
    if(['hubs','paper','path'].includes(view))$('explore-mode').value=view;
    mode();
  }catch(error){status(error.message);}
}
openExplorer();
