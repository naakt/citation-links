/** Build a compact traversal network, not an assertion about citation direction. */
const edgeKey=(from,to)=>JSON.stringify([from,to]);
export function routeGraph(model,race,choices=[]){
  const visited=[...new Set([race.challenge.start,...race.moves.map(m=>m.to)])];
  const visitedSet=new Set(visited),available=new Set(choices.map(c=>c.paper.id));
  const ids=[...visited,...[...available].filter(id=>!visitedSet.has(id))];
  const nodes=ids.map(id=>({id,title:model.papers.get(id).title,visited:visitedSet.has(id),available:available.has(id),
    start:id===race.challenge.start,current:id===race.current,target:id===race.challenge.target}));
  const edges=new Map();
  for(const {from,to} of race.moves){
    const key=edgeKey(from,to),old=edges.get(key);
    if(old)old.count++;
    else edges.set(key,{from,to,count:1,available:false});
  }
  for(const to of available){
    const key=edgeKey(race.current,to),old=edges.get(key);
    if(old)old.available=true;
    else edges.set(key,{from:race.current,to,count:0,available:true});
  }
  return {nodes,edges:[...edges.values()].map(e=>({...e,reciprocal:edges.has(edgeKey(e.to,e.from))})),visitedCount:visited.length,choiceCount:available.size};
}

const NODE_W=204,NODE_H=92,GAP_X=100,GAP_Y=110,PAD=58;
export function layoutRouteGraph(graph){
  const columns=Math.max(1,Math.min(graph.nodes.length,4)),rows=Math.ceil(graph.nodes.length/columns);
  const positions=new Map(graph.nodes.map((n,i)=>{
    const row=Math.floor(i/columns),column=row%2?columns-1-i%columns:i%columns;
    return [n.id,{...n,x:PAD+column*(NODE_W+GAP_X),y:PAD+row*(NODE_H+GAP_Y),w:NODE_W,h:NODE_H}];
  }));
  const edges=graph.edges.map(e=>{
    const a=positions.get(e.from),b=positions.get(e.to);
    const ac={x:a.x+a.w/2,y:a.y+a.h/2},bc={x:b.x+b.w/2,y:b.y+b.h/2};
    const dx=bc.x-ac.x,dy=bc.y-ac.y,length=Math.hypot(dx,dy)||1;
    // Opposite directions curve on opposite sides because the normal reverses.
    const bend=e.reciprocal?Math.min(83,Math.max(58,length*.23)):0;
    const c={x:(ac.x+bc.x)/2-dy/length*bend,y:(ac.y+bc.y)/2+dx/length*bend};
    const anchor=(n,center)=>{
      const x=c.x-center.x,y=c.y-center.y;
      const scale=1/Math.max(Math.abs(x)/(n.w/2+3),Math.abs(y)/(n.h/2+3));
      return {x:center.x+x*scale,y:center.y+y*scale};
    };
    const start=anchor(a,ac),end=anchor(b,bc);
    const label={x:(start.x+2*c.x+end.x)/4,y:(start.y+2*c.y+end.y)/4};
    return {...e,d:`M ${start.x} ${start.y} Q ${c.x} ${c.y} ${end.x} ${end.y}`,label};
  });
  return {nodes:[...positions.values()],edges,width:2*PAD+columns*NODE_W+(columns-1)*GAP_X,height:2*PAD+rows*NODE_H+(rows-1)*GAP_Y};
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
    svgElement('desc',{id:prefix+'-desc'},'Unique visited papers, arrows for your travel direction, and dashed arrows for visible untraversed citation options. The text route list or timeline records the full sequence.'));
  const defs=svgElement('defs');
  for(const [kind,color] of [['travel','#81dfc1'],['option','#8da3b8']]){
    const marker=svgElement('marker',{id:prefix+'-'+kind,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:8,markerHeight:8,orient:'auto-start-reverse'});
    marker.append(svgElement('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:color}));defs.append(marker);
  }
  svg.append(defs);
  const papers=new Map(layout.nodes.map(n=>[n.id,n]));
  for(const e of layout.edges){
    const kind=e.count?'travel':'option';
    const group=svgElement('g',{class:'network-edge '+kind,'data-from':e.from,'data-to':e.to,'data-count':e.count});
    group.append(svgElement('title',{},papers.get(e.from).title+' → '+papers.get(e.to).title+(e.count?' · '+e.count+' traversal'+(e.count===1?'':'s'):' · Available next hop')));
    group.append(svgElement('path',{class:'network-arrow',d:e.d,'marker-end':`url(#${prefix}-${kind})`}));
    if(e.count>1){
      group.append(svgElement('text',{class:'network-count',x:e.label.x,y:e.label.y+4,'text-anchor':'middle'},'×'+e.count));
    }
    svg.append(group);
  }
  for(const n of layout.nodes){
    const status=[n.start?'START':'',n.current?'CURRENT':'',n.target?'TARGET':'',!n.visited?'AVAILABLE':''].filter(Boolean).join(' · ')||'VISITED';
    const g=svgElement('g',{class:'network-node'+(n.visited?' visited':' adjacent')+(n.current?' current':'')+(n.target?' target-node':''),'data-graph-paper':n.id,transform:`translate(${n.x} ${n.y})`});
    g.append(svgElement('title',{},n.title+' — '+status.toLowerCase()),svgElement('rect',{class:'network-card',width:n.w,height:n.h,rx:11}),
      svgElement('text',{class:'network-status',x:13,y:20},status));
    const label=svgElement('text',{class:'network-title',x:13,y:40});
    for(const [i,line] of titleLines(n.title).entries())label.append(svgElement('tspan',{x:13,dy:i===0?0:16},line));
    g.append(label);svg.append(g);
  }
  container.replaceChildren(svg);
}
