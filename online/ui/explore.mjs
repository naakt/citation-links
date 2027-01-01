import {hubLayout,paperConnectionLayout,citationRouteLayout} from '/play/explore-core.mjs';
import {bindExplorerZoom} from '/play/explore-zoom.mjs';
import {$} from './api.mjs';
import {activityLink,startPage} from './page.mjs';

const session=startPage();
const graph=$('explore-graph'), graphViewport=graph.parentElement;
const setGraphZoom=bindExplorerZoom(graph,'explore');
const headings={hubs:'Research catalogue',paper:'Find a paper',path:'Choose start and destination'};
const liteExplorers={hubs:'/play/explore.html',paper:'/play/paper.html',path:'/play/between.html'};
function currentMode(){
  const view=location.hash.slice(1).split('?')[0];
  return Object.hasOwn(headings,view)?view:'hubs';
}
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.className='secondary';b.onclick=fn;return b;};
function status(text,loading=false){
  const line=$('explore-status');
  line.classList.toggle('book-loading',loading);
  line.textContent=text;
}
let controller,busy=false,searchPage=0,resultPage=0,segment=0,startPaper=null,endPaper=null,selected=null,lastQuery='',resultAction=null,revision=0;
function invalidateResult(){revision++;resultAction=null;resultPage=segment=0;$('explore-result').hidden=true;}
async function request(input, missingPaperMessage){
  if(busy)return null;
  const task=new AbortController();controller=task;busy=true;status('Loading…',true);
  try{
    const response=await fetch('./explore',{signal:task.signal,method:'POST',credentials:'same-origin',mode:'same-origin',referrerPolicy:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    if(response.status===409){
      const conflict=await response.json().catch(()=>null);
      if(controller!==task)return null;
      status('Finish or leave your current game before exploring.');
      const href=activityLink(conflict?.mode);
      if(href){
        const link=el('a',conflict.mode==='multiplayer'?'Return to multiplayer':'Resume your race');
        link.href=href;
        $('explore-status').append(' ',link);
      }
      return null;
    }
    if(!response.ok)throw Error(({400:missingPaperMessage,401:'Refresh the page to renew your anonymous session.',429:'Explorer is busy. Wait before requesting another page.'})[response.status]??'Could not explore this selection.');
    const data=await response.json();
    if(controller===task)status('');
    return data;
  }catch(error){if(!task.signal.aborted)status(error.message);return null;}
  finally{if(controller===task){busy=false;controller=null;}}
}
const metadata=p=>[p.authors,p.year].filter(Boolean).join(' · ');
const paperRelation=n=>n.outgoing&&n.incoming?'These papers cite each other':n.outgoing?'The selected paper cites this paper':'This paper cites the selected paper';
function paperLine(p){
  const line=el('li');
  const inspect=button(p.title,()=>openPaper(p,'explore-list'));
  inspect.dataset.paperId=p.id;
  inspect.className='secondary paper-inspect-link';
  line.append(inspect,el('p',metadata(p)));
  return line;
}
function explorationState(){
  return {edition:activeVersion,hasSearchResults:searchPageCount>0,lastQuery,draft:$('query').value,searchPage,resultPage,segment,
    action:resultAction,startPaper,endPaper,minimum:$('minimum').value,direction:$('direction').value,
    y:window.scrollY,graphX:0};
}
async function openPaper(paper,origin='explore-graph'){
  if(busy)return;
  const fragment='#paper?'+new URLSearchParams({edition:activeVersion,id:paper.id});
  const switching=currentMode()!=='paper';
  if(location.hash!==fragment){
    history.replaceState({exploration:{...explorationState(),origin,paperId:paper.id,
      viewportWidth:window.innerWidth,viewportHeight:window.innerHeight,
      graphZoom:Number(graph.dataset.zoom||0),graphX:graphViewport.scrollLeft,graphY:graphViewport.scrollTop}},'');
    history.pushState(null,'',fragment);
  }
  if(switching)mode(false);
  selected=paper;
  invalidateResult();
  await show('paper');
  if(!$('explore-result').hidden)$('result-title').focus();
}
function updateSelection(){
  $('start-paper').textContent='Start: '+(startPaper?.title??'not selected');
  $('end-paper').textContent='Destination: '+(endPaper?.title??'not selected');
  $('path-go').disabled=!startPaper||!endPaper;
}
// Save into the current entry even before the player inspects their first paper.
function updatePathHistory(changes){
  const saved=history.state?.exploration;
  if(currentMode()!=='path'||(!saved&&!activeVersion))return;
  if(saved&&Object.keys(changes).every(key=>saved[key]===changes[key]))return;
  history.replaceState({exploration:{...(saved??explorationState()),...changes,origin:null,paperId:null,y:window.scrollY,graphX:0}},'');
}
function changePath(){
  invalidateResult();
  updateSelection();
  updatePathHistory({startPaper,endPaper,direction:$('direction').value,action:null,resultPage,segment});
}
let searchPageCount=0;
function updateSearchPaging(loading=false){
  $('search-prev').disabled=loading||searchPageCount===0||searchPage===0;
  $('search-next').disabled=loading||searchPage+1>=searchPageCount;
}
async function search(query=lastQuery,page=searchPage){
  const mode=currentMode(),revisionAtStart=revision;
  updateSearchPaging(true);
  const data=await request({action:'search',query,page});
  if(!data||revisionAtStart!==revision||mode!==currentMode()){
    if(!busy)updateSearchPaging();
    return;
  }
  activeVersion=data.version;
  lastQuery=query;
  searchPage=data.index;
  searchPageCount=data.count;
  if(mode==='paper'&&!paperPin()){
    history.replaceState({paperSearch:{query:lastQuery,page:searchPage}},'');
  }else if(mode==='path'){
    updatePathHistory({lastQuery,draft:$('query').value,searchPage});
  }
  $('search-results').replaceChildren(...data.items.map(p=>{
    const row=el('div');row.className='explore-paper';row.append(el('strong',p.title),el('p',metadata(p)));
    if(mode==='paper'){
      const inspect=button('Inspect paper',()=>openPaper(p,'search-results'));
      inspect.dataset.paperId=p.id;
      row.append(inspect);
    }
    else row.append(button('Use as start',()=>{if(busy)return;startPaper=p;changePath();}),button('Use as destination',()=>{if(busy)return;endPaper=p;changePath();}));
    return row;
  }));
  if(!data.total)$('search-results').append(el('p','No matching papers.'));
  $('search-page').textContent=(searchPage+1)+' / '+data.count+' · '+data.total+' papers';
  updateSearchPaging();
  return true;
}
const ns='http://www.w3.org/2000/svg';
function svg(tag,attrs={},text){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;}
function diagram(layout,edges,numberFor,nodeDescription){
  const byId=new Map(layout.nodes.map(n=>[n.id,n]));
  graph.replaceChildren();
  graph.setAttribute('viewBox','0 0 '+layout.width+' '+layout.height);
  $('network-view').hidden=!layout.nodes.length;
  $('node-prompt').hidden=false;
  $('node-details').hidden=true;
  const defs=svg('defs');for(const kind of ['route','citation']){const marker=svg('marker',{id:'explore-'+kind,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto'});marker.append(svg('path',{d:'M0 0 L10 5 L0 10Z',class:'explore-arrow '+kind}));defs.append(marker);}graph.append(defs);
  const keys=new Set(edges.map(e=>e.from+'|'+e.to));
  for(const e of edges){const a=byId.get(e.from),b=byId.get(e.to);if(!a||!b||a===b)continue;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
    const sx=a.x+dx/len*a.radius,sy=a.y+dy/len*a.radius,ex=b.x-dx/len*(b.radius+3),ey=b.y-dy/len*(b.radius+3);
    const bend=keys.has(e.to+'|'+e.from)?24:0,cx=(sx+ex)/2-dy/len*bend,cy=(sy+ey)/2+dx/len*bend;
    const kind=e.route?'route':'citation';graph.append(svg('path',{d:'M '+sx+' '+sy+' Q '+cx+' '+cy+' '+ex+' '+ey,class:'explore-edge '+kind,'marker-end':'url(#explore-'+kind+')'}));
  }
  let active;
  const controls=[];
  for(const node of layout.nodes){
    const number=numberFor(node);
    const group=svg('g',{class:'hub-node',role:'button',tabindex:controls.length?'-1':'0','data-paper-id':node.paper.id,'aria-label':number+' · '+node.paper.title});
    group.append(svg('title',{},node.paper.title),
      svg('circle',{cx:node.x,cy:node.y,r:node.radius,class:node.center||node.route?'focus':''}),
      svg('text',{x:node.x,y:node.y+4,'text-anchor':'middle'},number));
    function inspect(){
      active?.classList.remove('active');
      group.classList.add('active');
      active=group;
      $('node-prompt').hidden=true;
      $('node-details').hidden=false;
      $('node-title').textContent=node.paper.title;
      $('node-meta').textContent=metadata(node.paper);
      $('node-relation').textContent=nodeDescription(node);
      $('node-open').hidden=Boolean(node.center);
      $('node-open').onclick=()=>openPaper(node.paper);
    }
    group.addEventListener('mouseenter',inspect);
    group.addEventListener('focus',()=>{
      for(const control of controls)control.setAttribute('tabindex',control===group?'0':'-1');
      inspect();
    });
    group.addEventListener('click',inspect);
    group.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){
        event.preventDefault();
        if(node.center)inspect();
        else openPaper(node.paper);
        return;
      }
      const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[event.key];
      if(step){
        event.preventDefault();
        controls[(controls.indexOf(group)+step+controls.length)%controls.length].focus();
      }
    });
    controls.push(group);
    graph.append(group);
  }
  setGraphZoom();
}
async function show(action,page=resultPage,requestedSegment=segment){
  const mode=currentMode(),direction=$('direction').value,revisionAtStart=revision;
  let input;
  if(action==='hubs')input={action,page,direction,minimum:Number($('minimum').value)};
  if(action==='paper'&&selected)input={action,page,id:selected.id};
  if(action==='path'&&startPaper&&endPaper)input={action,page,segment:requestedSegment,start:startPaper.id,end:endPaper.id,direction};
  if(!input)return;
  const pin=paperPin();
  const missingPaper=action==='paper'&&pin?'This bookmarked paper is unavailable. Search the current edition for a paper.':undefined;
  const data=await request(input,missingPaper);if(!data||revisionAtStart!==revision||mode!==currentMode())return;
  if(action==='paper' && pin && data.version!==pin.get('edition')){
    status('The bookmarked edition has changed. Search the current edition for this paper.');
    return;
  }
  activeVersion=data.version;
  resultAction=action;$('explore-result').hidden=false;
  $('segment-controls').hidden=action!=='path'||!data.reachable;
  const list=$('explore-list');list.replaceChildren();list.start=1;
  if(action==='path')updatePathHistory({action,resultPage:data.index??0,segment:data.segment??0});
  if(action==='path'&&!data.reachable){$('result-title').textContent='No valid path';$('result-detail').textContent='No route exists in this citation direction.';$('explore-graph').replaceChildren();$('network-view').hidden=true;$('result-prev').disabled=$('result-next').disabled=true;$('result-page').textContent='';return;}
  resultPage=data.index;const pages=data.count;
  $('result-page').textContent=(resultPage+1)+' / '+pages;
  $('result-prev').disabled=resultPage===0;$('result-next').disabled=resultPage===pages-1;
  if(action==='hubs'){
    $('result-title').textContent='Citation hubs';$('result-detail').textContent=data.total+' matching papers. Arrows are actual citation direction.';
    list.start=data.index*24+1;
    const layout=hubLayout(data.nodes,direction);diagram(layout,data.edges.map(([from,to])=>({from,to})),n=>String(data.index*24+data.nodes.findIndex(x=>x.id===n.id)+1),n=>n.references+' references · '+n.citing+' citing papers');
    for(const n of data.nodes){const line=paperLine(n.paper);line.append(el('p',n.references+' references · '+n.citing+' citing papers'));list.append(line);}
  }else if(action==='paper'){
    $('result-title').textContent=data.paper.title;$('result-detail').textContent=data.outgoing+' outgoing · '+data.incoming+' incoming. Arrows point from citing to cited paper.';
    const layout=paperConnectionLayout(data.paper,data.items);diagram(layout,data.edges,n=>n.center?'●':String(n.number),n=>n.center?'Selected paper':paperRelation(n));
    list.start=data.offset+1;
    for(const n of data.items){const line=paperLine(n.paper);line.append(el('p',paperRelation(n)));list.append(line);}
  }else{
    segment=data.segment;$('segment-page').textContent=(segment+1)+' / '+data.segments;
    $('segment-prev').disabled=segment===0;$('segment-next').disabled=segment===data.segments-1;
    $('result-title').textContent=data.hops+' hops · shortest path';$('result-detail').textContent=data.neighborCount+' distinct one-hop neighbors across the route. Thicker arrows show route traversal; thinner arrows show actual citation direction.';
    diagram(citationRouteLayout(data),[...data.routeEdges.map(e=>({...e,route:true})),...data.neighborEdges],n=>n.route?'#'+n.step:'A'+n.number,n=>n.route?'Path step '+n.step:'One-hop neighbor '+n.number);
    for(const n of data.path){const line=paperLine(n.paper);line.prepend(el('span','Path step #'+n.step+' · '));list.append(line);}
    for(const n of data.items){const line=paperLine(n.paper);line.prepend(el('span','Neighbor '+n.number+' · '));list.append(line);}
  }
}
let activeVersion;
function paperPin(){
  return location.hash.startsWith('#paper?')?new URLSearchParams(location.hash.slice(7)):null;
}
async function mode(load=true){
  const m=currentMode();
  $('lite-explorer').href=liteExplorers[m];
  if($('explorer').hidden)return;
  controller?.abort();controller=null;busy=false;
  status('');
  invalidateResult();
  $('filter-title').textContent=headings[m];
  for(const link of document.querySelectorAll('.explore-switch a')){
    const active=link.hash==='#'+m;
    link.className=active?'primary':'secondary';
    if(active)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  $('hubs-form').hidden=m!=='hubs';$('search-box').hidden=m==='hubs';$('path-box').hidden=m!=='path';
  $('direction-box').hidden=m==='paper';$('explore-result').hidden=true;$('search-results').replaceChildren();$('search-page').textContent='';$('search-prev').disabled=$('search-next').disabled=true;
  searchPageCount=searchPage=resultPage=segment=0;lastQuery='';$('query').value='';resultAction=null;
  if(!load)return;
  const pin=paperPin();
  const saved=history.state?.exploration;
  if(saved){
    const generation=revision;
    lastQuery=saved.lastQuery;$('query').value=saved.draft;searchPage=saved.searchPage;
    resultPage=saved.resultPage;segment=saved.segment;
    $('minimum').value=saved.minimum;$('direction').value=saved.direction;
    startPaper=saved.startPaper;endPaper=saved.endPaper;updateSelection();
    // Older entries always restored their search. A bookmarked paper can have none.
    if(m==='path'||(m==='paper'&&saved.hasSearchResults!==false)){
      const loaded=await search();
      if(m==='path'&&!loaded)return;
    }
    if(generation!==revision)return;
    if(m==='path'&&activeVersion!==saved.edition){
      startPaper=endPaper=null;
      changePath();
      updatePathHistory({edition:activeVersion});
      status('The catalogue edition has changed. Choose a paper from the new results.');
      return;
    }
    if(saved.action==='paper'&&pin)selected={id:pin.get('id')};
    if(saved.action)await show(saved.action);
    if(generation!==revision)return;
    if(activeVersion!==saved.edition){status('The catalogue edition has changed. Choose a paper from the new results.');return;}
    const source=$(saved.origin)?.querySelector('[data-paper-id="'+CSS.escape(saved.paperId)+'"]');
    history.replaceState({...history.state,exploration:saved},'');
    if(saved.origin && !$('explore-result').hidden){
      if(saved.graphZoom)setGraphZoom(saved.graphZoom);
      graphViewport.scrollTo(saved.graphX??0,saved.graphY??0);
    }
    source?.focus({preventScroll:true});
    window.scrollTo(0,saved.y);
    if(source && saved.viewportWidth && (saved.viewportWidth!==window.innerWidth || saved.viewportHeight!==window.innerHeight)){
      source.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    }
  }else if(m==='hubs')show('hubs');
  else if(pin){
    const id=pin.get('id');
    if(!id||id.length>128||!pin.get('edition')){status('Incomplete paper bookmark. Search for a paper.');return;}
    selected={id};
    show('paper');
  }else{
    const saved=m==='paper'?history.state?.paperSearch:null;
    if(saved && typeof saved.query==='string' && saved.query.length<=160 &&
       Number.isSafeInteger(saved.page) && saved.page>=0){
      lastQuery=saved.query;searchPage=saved.page;$('query').value=lastQuery;
    }
    search();
  }
}
window.addEventListener('hashchange',()=>mode());
$('direction').onchange=()=>{if(currentMode()==='path')changePath();else invalidateResult();};
$('minimum').onchange=invalidateResult;
$('search-form').onsubmit=e=>{
  e.preventDefault();
  controller?.abort();controller=null;busy=false;
  if(paperPin()){
    history.pushState(null,'','#paper');
    invalidateResult();
  }else revision++;
  search($('query').value,0);
};
$('search-prev').onclick=()=>{if(!busy)search(lastQuery,searchPage-1);};
$('search-next').onclick=()=>{if(!busy)search(lastQuery,searchPage+1);};
$('hubs-go').onclick=()=>show('hubs',0);
$('path-go').onclick=()=>show('path',0,0);
$('result-prev').onclick=()=>show(resultAction,Math.max(0,resultPage-1));
$('result-next').onclick=()=>show(resultAction,resultPage+1);
$('segment-prev').onclick=()=>show('path',0,Math.max(0,segment-1));
$('segment-next').onclick=()=>show('path',0,segment+1);
async function openExplorer(){
  $('lite-explorer').href=liteExplorers[currentMode()];
  try{
    await session;
    $('explorer').hidden=false;
    mode();
  }catch(error){status(error.message);}
}
openExplorer();
