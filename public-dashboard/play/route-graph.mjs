/** Build a compact traversal network, not an assertion about citation direction. */
const edgeKey=(from,to)=>JSON.stringify([from,to]);
export function routeGraph(model,race,choices=[]){
  const route=[race.challenge.start,...race.moves.map(m=>m.to)];
  const visits=new Map();
  route.forEach((id,step)=>{
    if(!visits.has(id))visits.set(id,[]);
    visits.get(id).push(step);
  });
  const visited=[...visits.keys()];
  const available=new Set(choices.map(c=>c.paper.id));
  const ids=[...visited,...[...available].filter(id=>!visits.has(id))];
  const nodes=ids.map(id=>({id,title:model.papers.get(id).title,visited:visits.has(id),visits:visits.get(id)||[],available:available.has(id),
    start:id===race.challenge.start,current:id===race.current,target:id===race.challenge.target&&(race.status!=='running'||race.targetHint!==false)}));
  const edges=new Map();
  race.moves.forEach(({from,to,backtrack},i)=>{
    const step=i+1,key=edgeKey(from,to),old=edges.get(key);
    if(old){old.count++;old.steps.push(step);if(backtrack)old.backtrackSteps.push(step);}
    else edges.set(key,{from,to,count:1,steps:[step],backtrackSteps:backtrack?[step]:[],available:false});
  });
  for(const to of available){
    const key=edgeKey(race.current,to),old=edges.get(key);
    if(old)old.available=true;
    else edges.set(key,{from:race.current,to,count:0,steps:[],backtrackSteps:[],available:true});
  }
  return {nodes,edges:[...edges.values()].map(e=>({...e,reciprocal:edges.has(edgeKey(e.to,e.from))})),visitedCount:visited.length,choiceCount:available.size};
}

const NODE_W=204,NODE_H=108,GAP_X=132,GAP_Y=128,PAD=90;
function straightOrCurvedAdjacent(a,b,e){
  const ac={x:a.x+a.w/2,y:a.y+a.h/2},bc={x:b.x+b.w/2,y:b.y+b.h/2};
  const dx=bc.x-ac.x,dy=bc.y-ac.y,length=Math.hypot(dx,dy)||1;
  // A directly neighboring pair has an unobstructed gap. Reciprocal travel bows in opposite directions.
  const bend=e.reciprocal?Math.min(83,Math.max(58,length*.23)):0;
  const c={x:(ac.x+bc.x)/2-dy/length*bend,y:(ac.y+bc.y)/2+dx/length*bend};
  const anchor=(n,center)=>{
    const x=c.x-center.x,y=c.y-center.y;
    const scale=1/Math.max(Math.abs(x)/(n.w/2+3),Math.abs(y)/(n.h/2+3));
    return {x:center.x+x*scale,y:center.y+y*scale};
  };
  const start=anchor(a,ac),end=anchor(b,bc);
  const mid={x:(start.x+2*c.x+end.x)/4,y:(start.y+2*c.y+end.y)/4};
  const points=Array.from({length:33},(_,i)=>{
    const t=i/32,u=1-t;
    return {x:u*u*start.x+2*u*t*c.x+t*t*end.x,y:u*u*start.y+2*u*t*c.y+t*t*end.y};
  });
  const label=e.reciprocal?{x:mid.x-dy/length*12,y:mid.y+dx/length*12+4}:{x:mid.x,y:mid.y-8};
  return {kind:'adjacent',d:`M ${start.x} ${start.y} Q ${c.x} ${c.y} ${end.x} ${end.y}`,label,points};
}
function routedThroughGutters(a,b,index){
  // Non-neighbor edges must never cross an unrelated card. Exit through a top/bottom
  // port into the horizontal row gap, then (if needed) turn through a column gutter.
  const sameRow=a.row===b.row;
  const sideA=sameRow?(a.column<b.column?-1:1):(a.row<b.row?1:-1);
  const sideB=sameRow?sideA:-sideA;
  const offset=30+(index%4)*9;
  const edgeY=(n,side)=>side<0?n.y-3:n.y+n.h+3;
  const laneY=(n,side)=>side<0?n.y-offset:n.y+n.h+offset;
  const ax=a.x+a.w/2+((index%5)-2)*8,bx=b.x+b.w/2+(((index+2)%5)-2)*8;
  const sy=laneY(a,sideA),ty=laneY(b,sideB);
  const start={x:ax,y:edgeY(a,sideA)},end={x:bx,y:edgeY(b,sideB)};
  const points=[start,{x:ax,y:sy}];
  let label;
  if(sameRow){
    points.push({x:bx,y:sy});
    label={x:(ax+bx)/2,y:sy-8};
  }else{
    // One vertical track in a gap between fixed-width columns (or the outside margin).
    // Reverse directions favor the opposite side and use distinct lanes.
    const gx=sideA>0?a.x+a.w+GAP_X/2+(index%3)*8:a.x-GAP_X/2-(index%3)*8;
    points.push({x:gx,y:sy},{x:gx,y:ty},{x:bx,y:ty});
    const useSource=Math.abs(gx-ax)>=Math.abs(bx-gx);
    label=useSource?{x:(ax+gx)/2,y:sy-8}:{x:(bx+gx)/2,y:ty-8};
  }
  points.push(end);
  return {kind:'gutter',d:points.map((p,i)=>(i?'L ':'M ')+p.x+' '+p.y).join(' '),label,points};
}
export function layoutRouteGraph(graph){
  const columns=Math.max(1,Math.min(graph.nodes.length,4)),rows=Math.ceil(graph.nodes.length/columns);
  const positions=new Map(graph.nodes.map((n,i)=>{
    const row=Math.floor(i/columns),column=row%2?columns-1-i%columns:i%columns;
    return [n.id,{...n,row,column,x:PAD+column*(NODE_W+GAP_X),y:PAD+row*(NODE_H+GAP_Y),w:NODE_W,h:NODE_H}];
  }));
  const edges=graph.edges.map((e,i)=>{
    const a=positions.get(e.from),b=positions.get(e.to);
    const adjacent=Math.abs(a.row-b.row)+Math.abs(a.column-b.column)===1;
    return {...e,...(adjacent?straightOrCurvedAdjacent(a,b,e):routedThroughGutters(a,b,i))};
  });
  return {nodes:[...positions.values()],edges,width:2*PAD+columns*NODE_W+(columns-1)*GAP_X,height:2*PAD+rows*NODE_H+(rows-1)*GAP_Y};
}
function stepList(steps,limit=3,backtracks=[]){
  return steps.slice(0,limit).map(n=>'#'+n+(backtracks.includes(n)?'↩':'')).join(', ')+(steps.length>limit?' +'+(steps.length-limit):'');
}

const NS='http://www.w3.org/2000/svg';
function svgElement(tag,attrs={},text){
  const el=document.createElementNS(NS,tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
  if(text!==undefined)el.textContent=text;
  return el;
}
function titleLines(title,max=25,maxLines=3){
  const words=title.split(/\s+/).flatMap(word=>word.length<=max?[word]:word.match(new RegExp('.{1,'+max+'}','gu')));
  const lines=[];let line='';
  for(const word of words){
    if(line&&(line+' '+word).length>max){lines.push(line);line='';}
    line+=(line?' ':'')+word;
  }
  if(line)lines.push(line);
  if(lines.length>maxLines){lines.length=maxLines;lines[maxLines-1]=lines[maxLines-1].slice(0,max-1)+'…';}
  return lines;
}
export function renderRouteGraph(container,graph,prefix){
  const layout=layoutRouteGraph(graph);
  const svg=svgElement('svg',{class:'route-network',viewBox:`0 0 ${layout.width} ${layout.height}`,width:layout.width,height:layout.height,role:'img','aria-labelledby':prefix+'-title '+prefix+'-desc'});
  svg.append(svgElement('title',{id:prefix+'-title'},'Citation race route graph'),
    svgElement('desc',{id:prefix+'-desc'},'Unique visited papers with visit numbers (start #0), numbered arrows for chronological travel hops, and dashed unnumbered options. Return hops are marked with a return arrow, and are not claims of citation links. Graph labels summarize long histories. All hop numbers are available in the paginated transition timeline and complete dossier download.'));
  const defs=svgElement('defs');
  for(const kind of ['travel','option']){
    const marker=svgElement('marker',{id:prefix+'-'+kind,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:8,markerHeight:8,orient:'auto-start-reverse'});
    marker.append(svgElement('path',{d:'M 0 0 L 10 5 L 0 10 z',class:'network-marker '+kind}));defs.append(marker);
  }
  svg.append(defs);
  const papers=new Map(layout.nodes.map(n=>[n.id,n]));
  for(const e of layout.edges){
    const kind=e.count?'travel':'option';
    const group=svgElement('g',{class:'network-edge '+kind,'data-from':e.from,'data-to':e.to,'data-count':e.count,'data-steps':e.steps.slice(0,100).join(','),'data-backtrack-steps':e.backtrackSteps.slice(0,100).join(','),'data-route':e.kind});
    const full=stepList(e.steps,100);
    group.append(svgElement('title',{},papers.get(e.from).title+' → '+papers.get(e.to).title+(e.count?' · Hop'+(e.count===1?' ':'s ')+full+' · '+e.count+' traversal'+(e.count===1?'':'s')+(e.backtrackSteps.length?' · Dead-end return '+stepList(e.backtrackSteps,100)+' (not a citation)':''):' · Available next hop (not yet travelled)')));
    group.append(svgElement('path',{class:'network-arrow',d:e.d,'marker-end':`url(#${prefix}-${kind})`}));
    if(e.count){
      const label=stepList(e.steps,3,e.backtrackSteps)+(e.count>1?' · ×'+e.count:'');
      group.append(svgElement('text',{class:'network-count',x:e.label.x,y:e.label.y,'text-anchor':'middle'},label));
    }
    svg.append(group);
  }
  for(const n of layout.nodes){
    const status=[n.start?'START':'',n.current?'CURRENT':'',n.target?'TARGET':'',!n.visited?'AVAILABLE':''].filter(Boolean).join(' · ')||'VISITED';
    const g=svgElement('g',{class:'network-node'+(n.visited?' visited':' adjacent')+(n.current?' current':'')+(n.target?' target-node':''),'data-graph-paper':n.id,'data-visits':n.visits.slice(0,100).join(','),transform:`translate(${n.x} ${n.y})`});
    const visitText=n.visited?'Visit'+(n.visits.length===1?' ':'s ')+stepList(n.visits):'Not visited';
    const fullVisit=n.visited?' — Visit'+(n.visits.length===1?' ':'s ')+stepList(n.visits,100):' — Not visited';
    g.append(svgElement('title',{},n.title+' — '+status.toLowerCase()+fullVisit),svgElement('rect',{class:'network-card',width:n.w,height:n.h,rx:11}),
      svgElement('text',{class:'network-status',x:13,y:20},status),
      svgElement('text',{class:'network-visits',x:13,y:96},visitText));
    const label=svgElement('text',{class:'network-title',x:13,y:40});
    for(const [i,line] of titleLines(n.title).entries())label.append(svgElement('tspan',{x:13,dy:i===0?0:16},line));
    g.append(label);svg.append(g);
  }
  container.replaceChildren(svg);
}

/** Fit both axes without enlarging a graph beyond its native dimensions. */
export function graphFitScale(width,height,viewportWidth,viewportHeight){
  if([width,height,viewportWidth,viewportHeight].some(n=>!Number.isFinite(n)||n<=0))return 1;
  return Math.min(1,viewportWidth/width,viewportHeight/height);
}

/** Keep zoom presentation separate from route geometry and game state. */
export function createGraphViewport(container,{toolbar,zoomIn,zoomOut,fitButton,readout}){
  const narrow=window.matchMedia('(max-width: 900px)');
  let mode='auto',scale=1,fit=1,maximum=1.5;
  const getSvg=()=>container.querySelector('svg.route-network');
  function refresh(){
    const svg=getSvg();
    toolbar.hidden=!svg;
    if(!svg||!container.getBoundingClientRect().width)return;
    const width=Number(svg.getAttribute('width')),height=Number(svg.getAttribute('height'));
    const css=getComputedStyle(container);
    // Use the border box rather than clientWidth: a previous zoom may have added scrollbars.
    const viewportWidth=container.getBoundingClientRect().width-parseFloat(css.borderLeftWidth)-parseFloat(css.borderRightWidth);
    const viewportHeight=parseFloat(css.maxHeight)-parseFloat(css.borderTopWidth)-parseFloat(css.borderBottomWidth);
    fit=graphFitScale(width,height,viewportWidth,viewportHeight);
    maximum=Math.max(1.5,fit*2);
    const fitOnOpen=narrow.matches||document.documentElement.dataset.layout==='mobile';
    scale=mode==='auto'?(fitOnOpen?fit:1):mode==='fit'?fit:Math.max(fit,Math.min(maximum,scale));
    const fitted=scale<=fit+1e-6;
    svg.style.width=Math.max(1,Math.floor(width*scale))+'px';
    svg.style.height=Math.max(1,Math.floor(height*scale))+'px';
    container.dataset.fitted=String(fitted);
    zoomOut.disabled=fitted;
    zoomIn.disabled=scale>=maximum-1e-6;
    readout.textContent=fitted?'Fit':Math.round(scale*100)+'%';
    if(fitted){container.scrollLeft=0;container.scrollTop=0;}
  }
  function changeZoom(direction,event=null){
    const svg=getSvg();
    if(!svg||!container.getBoundingClientRect().width)return;
    const old=svg.getBoundingClientRect(),box=container.getBoundingClientRect();
    const x=event?.clientX??box.left+container.clientWidth/2;
    const y=event?.clientY??box.top+container.clientHeight/2;
    const clamp=n=>Math.max(0,Math.min(1,n));
    const fx=clamp((x-old.left)/old.width),fy=clamp((y-old.top)/old.height);
    mode='manual';
    scale=Math.max(fit,Math.min(maximum,scale*Math.pow(1.6,direction)));
    if(scale<=fit+1e-6)mode='fit';
    refresh();
    // Keep the selected point (or the viewport center for buttons) in view.
    if(mode!=='fit'){
      const next=svg.getBoundingClientRect();
      container.scrollLeft+=next.left+fx*next.width-x;
      container.scrollTop+=next.top+fy*next.height-y;
    }
  }
  zoomIn.addEventListener('click',()=>changeZoom(1));
  zoomOut.addEventListener('click',()=>changeZoom(-1));
  fitButton.addEventListener('click',()=>{mode='fit';refresh();});
  container.addEventListener('click',event=>{
    if(event.target.closest('svg.route-network')&&!zoomIn.disabled)changeZoom(1,event);
  });
  // Refit on rotation/resizing, without rebuilding the SVG or changing the race timer.
  window.addEventListener('resize',()=>{if(container.getBoundingClientRect().width)refresh();});
  return {refresh,reset(){mode='auto';scale=1;container.scrollLeft=0;container.scrollTop=0;refresh();}};
}
