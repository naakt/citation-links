/** Alternative, browser-local presentation of the existing legal citation choices.
 * This module never commits a move, changes a timer, writes storage or requests data. */
import {pageSlice,legalRaceLinks,move,rescueActive,rescueThreshold} from './core.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action,disabled=false)=>{const n=el('button',text,'secondary');n.type='button';n.disabled=disabled;n.addEventListener('click',action);return n;};
export function citationDirection(relation){
  if(relation==='Reference')return 'Cited by your current paper';
  if(relation==='Citing paper')return 'Cites your current paper';
  return 'Mutual citation';
}
export function citationMetadata(paper){
  return [paper.year,paper.authors].filter(Boolean).join(' · ');
}
export function citationCard(paper, metadata, relation, target) {
  const button = el('button', undefined, 'link-button' + (target ? ' is-target' : ''));
  button.type = 'button';
  button.dataset.paperId = paper.id;
  button.append(el('strong', paper.title), el('small', relation + (target ? ' · TARGET' : ''), 'relation'));
  if(metadata)button.append(el('small', metadata, 'citation-metadata'));
  return button;
}
export function citationMemory(race,limit=12){
  const length=race.moves.length+1,omitted=Math.max(0,length-limit),seen=new Set(),recent=[];
  let reverseTo=null;
  for(let i=0;i<length;i++){
    const move=race.moves[i-1];
    const id=move?.to??race.challenge.start;
    const repeat=seen.has(id);
    // Taking the offered return resolves that visit. A dead-end backtrack
    // also continues the existing return rather than offering a ride back in.
    const boarded=reverseTo===id;
    reverseTo=repeat&&!boarded&&!move.backtrack?move.from:null;
    if(i>=omitted)recent.push({id,hop:i,repeat,backtrack:!!move?.backtrack});
    seen.add(id);
  }
  return {seen,recent,previous:race.moves.at(-1)?.from??null,omitted,
    reverseTo:race.status==='running'?reverseTo:null};
}
const memoryByRace=new WeakMap();
function raceMemory(race){
  let memory=memoryByRace.get(race);
  if(!memory){memory=citationMemory(race);memoryByRace.set(race,memory);}
  return memory;
}
/** A discovered paper has actually been visited, even if a target was hinted. */
export function fogVisited(race,id){return raceMemory(race).seen.has(id);}
const FOG_DIRECTIONS=Object.freeze({
  northwest:['NW','Northwest','↖','southeast'],north:['N','North','↑','south'],northeast:['NE','Northeast','↗','southwest'],
  west:['W','West','←','east'],east:['E','East','→','west'],
  southwest:['SW','Southwest','↙','northeast'],south:['S','South','↓','north'],southeast:['SE','Southeast','↘','northwest'],
});
const FOG_PRIORITY=['north','east','south','west','northeast','southeast','southwest','northwest'];
const FOG_SIZES=[3,5,7];
export function fogOppositeDirection(direction){return Object.hasOwn(FOG_DIRECTIONS,direction)?FOG_DIRECTIONS[direction][3]:null;}
export function fogDimensions(count,requested={}){
  const valid=value=>count>10 && FOG_SIZES.includes(value)?value:3;
  const rows=valid(requested.rows),columns=valid(requested.columns);
  const expanded=rows>3 || columns>3;
  // The outer corners of an expanded chart mark its fog boundary.
  return {rows,columns,expanded,capacity:rows*columns-1-(expanded?4:0)};
}
export function fogCompass(page,returnDirection=null,dimensions=fogDimensions(0)){
  const {rows,columns,expanded}=dimensions;
  const cells=[];
  for(let row=0;row<rows;row++){
    for(let column=0;column<columns;column++){
      const x=column-(columns-1)/2,y=(rows-1)/2-row;
      const vertical=y>0?'north':y<0?'south':'';
      const horizontal=x>0?'east':x<0?'west':'';
      const direction=vertical+horizontal || 'center';
      const bearing=direction==='center'?null:(Math.round(Math.atan2(x,y)*180/Math.PI)+360)%360;
      const boundary=expanded && Math.abs(x)===(columns-1)/2 && Math.abs(y)===(rows-1)/2;
      cells.push({row,column,direction,bearing,boundary,distance:x*x+y*y,item:null});
    }
  }
  const slots=cells.filter(c=>c.direction!=='center' && !c.boundary)
    .sort((a,b)=>a.distance-b.distance || FOG_PRIORITY.indexOf(a.direction)-FOG_PRIORITY.indexOf(b.direction));
  if(page.pinned){
    const pinned=slots.find(c=>c.direction===(fogOppositeDirection(returnDirection)?returnDirection:'west'));
    pinned.item=page.pinned;
  }
  const free=slots.filter(c=>!c.item);
  page.items.forEach((item,i)=>{if(free[i])free[i].item=item;});
  return cells;
}
function fogHash(from,id){
  let hash=2166136261;
  for(const c of from+'|'+id)hash=Math.imul(hash^c.charCodeAt(0),16777619);
  return hash>>>0;
}
const fogOrderByRace=new WeakMap();
export function fogOrder(items,race){
  const cached=fogOrderByRace.get(race);if(cached?.items===items)return cached.ordered;
  // Stable by current paper and opaque paper ID, not alphabetical title.
  const key=item=>({item,rank:race.targetHint&&item.paper.id===race.challenge.target?0:fogVisited(race,item.paper.id)?1:2,hash:fogHash(race.current,item.paper.id)});
  const ordered=items.map(key).sort((a,b)=>a.rank-b.rank||a.hash-b.hash||(a.item.paper.id>b.item.paper.id?1:a.item.paper.id<b.item.paper.id?-1:0)).map(x=>x.item);
  fogOrderByRace.set(race,{items,ordered});return ordered;
}
export function citationPage(filtered,index,size,pin=null){
  if(!Array.isArray(filtered)||!Number.isSafeInteger(size)||size<1)throw Error('Invalid result page');
  const pinIndex=pin===null||size===1?-1:filtered.findIndex(x=>x.paper.id===pin);
  if(pinIndex<0){const page=pageSlice(filtered,index,size);return {...page,pinned:null,visible:page.items};}
  const pinned=filtered[pinIndex],total=filtered.length-1,capacity=size-1;
  const pages=Math.max(1,Math.ceil(total/capacity)),pageIndex=Math.max(0,Math.min(pages-1,Number.isSafeInteger(index)?index:0));
  const start=pageIndex*capacity,end=Math.min(total,start+capacity);
  const items=[];
  for(let i=start;i<end;i++)items.push(filtered[i+(i>=pinIndex?1:0)]);
  return {items,start,end,index:pageIndex,pages,total,pinned,visible:[...items,pinned]};
}
export function activeCitationView(requested,{practice=false,visual=false}={}){
  return !practice&&!visual&&Object.hasOwn(CITATION_VIEWS,requested)?requested:'list';
}
export function citationContext(model,race,filtered,mode,index=0,viewSettings={}){
  const memory=raceMemory(race),config=CITATION_VIEWS[mode];
  const ordered=mode==='fog'?fogOrder(filtered,race):filtered;
  const grid=mode==='fog'?fogDimensions(filtered.length,viewSettings):null;
  const dungeonScaled=mode==='dungeon' && viewSettings.dungeonScaled===true;
  const capacity=dungeonScaled?24:grid?.capacity??config?.size??60;
  const page=citationPage(ordered,index,capacity,config?.pinPrevious?memory.previous:null);
  return {model,race,filtered,memory,page,grid,dungeonScaled,current:model.papers.get(race.current)};
}
function marker(ctx,id){return id===ctx.memory.previous?'↶ Previous paper':ctx.memory.seen.has(id)?'✓ Visited':'Unvisited';}
function card(ctx,ui,item){const b=ui.card(item),seen=ctx.memory.seen.has(item.paper.id);b.append(el('small',marker(ctx,item.paper.id),'citation-visit'+(seen?'':' citation-unvisited')));if(seen)b.classList.add('citation-visited');return b;}
function paging(ctx,ui){
  const p=ctx.page,bar=el('div',undefined,'citation-pages');
  if(p.pages>1){
    const previous=button('← Previous',()=>ui.page(p.index-1,'previous'),p.index===0),next=button('Next →',()=>ui.page(p.index+1,'next'),p.index===p.pages-1);
    previous.dataset.citationPage='previous';next.dataset.citationPage='next';
    const status=el('span','Page '+(p.index+1)+' of '+p.pages,'muted small');status.setAttribute('aria-live','polite');
    bar.append(previous,status,next);
    if(p.pages>5){
      const form=el('form',undefined,'citation-page-jump'),input=el('input'),go=el('button','Go','secondary');
      input.type='number';input.min='1';input.max=String(p.pages);input.step='1';input.required=true;
      input.value=String(p.index+1);input.inputMode='numeric';input.dataset.citationPage='jump';
      input.setAttribute('aria-label','Go to page (1–'+p.pages+')');go.type='submit';
      form.append(input,go);form.addEventListener('submit',event=>{
        event.preventDefault();const page=Number(input.value);
        if(Number.isSafeInteger(page)&&page>=1&&page<=p.pages)ui.page(page-1,'jump');
      });bar.append(form);
    }
  }
  return bar;
}
function routeMemory(ctx,cls='citation-route'){
  const wrap=el('div',undefined,cls),header=el('p',ctx.memory.seen.size+' discovered · '+ctx.race.moves.length+' hops'+(ctx.memory.omitted?' · Recent route':''),'muted small');
  const stops=items=>{
    const route=el('ol',undefined,'citation-stops');route.start=items[0]?.hop??0;
    for(const stop of items){const li=el('li','#'+stop.hop+' '+ctx.model.papers.get(stop.id).title+(stop.repeat?' · Repeat':'')+(stop.backtrack?' · Return':''));if(stop.hop===ctx.race.moves.length)li.classList.add('citation-current-stop');route.append(li);}
    return route;
  };
  const earlier=ctx.memory.recent.slice(0,-3);
  wrap.append(header);
  if(earlier.length){const history=el('details',undefined,'citation-earlier');history.append(el('summary','Earlier stops ('+earlier.length+')'),stops(earlier));wrap.append(history);}
  wrap.append(stops(ctx.memory.recent.slice(-3)));return wrap;
}
function fogAtlas(root,ctx,ui){
  const grid=el('div',undefined,'citation-atlas');
  grid.setAttribute('role','group');grid.setAttribute('aria-label','Fog Atlas citation compass');
  const {rows,columns,expanded}=ctx.grid;
  grid.style.setProperty('--atlas-columns',columns);
  grid.dataset.expanded=String(expanded);
  if(ctx.filtered.length>10){
    const settings=el('div',undefined,'atlas-settings');
    for(const [key,label] of [['rows','Rows'],['columns','Columns']]){
      const wrapper=el('label',label),select=el('select');
      select.dataset.atlasSize=key;select.setAttribute('aria-label',label);
      for(const size of FOG_SIZES){
        const option=el('option',String(size));option.value=String(size);select.append(option);
      }
      select.value=String(ctx.grid[key]);
      select.onchange=()=>ui.changeLayout({[key]:Number(select.value)},'[data-atlas-size="'+key+'"]');
      wrapper.append(select);settings.append(wrapper);
    }
    root.append(settings);
  }
  for(const {row,column,direction,bearing,item} of fogCompass(ctx.page,ui.returnDirection,ctx.grid)){
    if(direction==='center'){
      const current=el('div',undefined,'citation-atlas-tile citation-atlas-current');
      current.dataset.atlasCenter='true';
      current.append(el('small','◎ Current'),el('strong',String(ctx.filtered.length),'citation-atlas-count'),el('small',ctx.filtered.length===1?'legal link':'legal links'),el('strong',ctx.current.title,'citation-atlas-paper'));
      grid.append(current);continue;
    }
    const [short,label,arrow]=FOG_DIRECTIONS[direction];
    if(!item){
      const fog=el('div',undefined,'citation-atlas-tile citation-atlas-fog');
      fog.dataset.atlasEmpty='true';fog.setAttribute('aria-hidden','true');
      fog.append(el('span',arrow+' '+short,'citation-compass'),el('span','?','citation-fog-symbol'));grid.append(fog);continue;
    }
    const visited=fogVisited(ctx.race,item.paper.id),target=ctx.race.targetHint&&item.paper.id===ctx.race.challenge.target;
    const previous=item.paper.id===ctx.memory.previous,relation=citationDirection(item.relation);
    const tile=el('button',undefined,'link-button citation-atlas-link'+(visited?' citation-atlas-known citation-visited':'')+(previous?' citation-atlas-return':'')+(target?' is-target':''));
    tile.type='button';tile.dataset.row=row;tile.dataset.column=column;tile.dataset.paperId=item.paper.id;tile.dataset.atlasDirection=direction;
    if(!visited)tile.dataset.atlasFrontier='true';
    tile.setAttribute('aria-label',label+' '+bearing+' degrees (mock bearing): '+item.paper.title+' · '+relation+' · '+marker(ctx,item.paper.id)+(target?' · Target':''));
    tile.append(el('span',arrow+' '+short+' · '+bearing+'°','citation-compass'),el('strong',item.paper.title,'citation-atlas-paper'),el('small',relation,'relation'),el('small',marker(ctx,item.paper.id)+(target?' · TARGET':''),'citation-visit'+(visited?'':' citation-unvisited')));
    grid.append(tile);
  }
  grid.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const direction={ArrowUp:'north',ArrowRight:'east',ArrowDown:'south',ArrowLeft:'west',Numpad7:'northwest',Numpad8:'north',Numpad9:'northeast',Numpad4:'west',Numpad6:'east',Numpad1:'southwest',Numpad2:'south',Numpad3:'southeast'}[event.code]||
      {ArrowUp:'north',ArrowRight:'east',ArrowDown:'south',ArrowLeft:'west'}[event.key];
    if(!direction)return;
    event.preventDefault();
    if(expanded){
      const current=event.target.closest('button[data-row]');
      if(!current)return;
      const dx=Number(direction.includes('east'))-Number(direction.includes('west'));
      const dy=Number(direction.includes('south'))-Number(direction.includes('north'));
      let row=Number(current.dataset.row)+dy,column=Number(current.dataset.column)+dx;
      while(row>=0 && row<rows && column>=0 && column<columns){
        const next=grid.querySelector('button[data-row="'+row+'"][data-column="'+column+'"]');
        if(next){next.focus();break;}
        row+=dy;column+=dx;
      }
      return;
    }
    const tile=grid.querySelector('button[data-atlas-direction="'+direction+'"]');if(tile&&!event.repeat)tile.click();
  });
  const frame=el('div',undefined,'atlas-frame');frame.append(grid);
  const instruction=expanded?'Scroll to explore the chart. Arrows focus a tile. Enter follows it.':'Tap a tile or use arrow keys to travel. Use the number pad for diagonals.';
  root.append(el('p',instruction+' Mock bearings show tile positions. Shaded cells are fog.','muted small'),paging(ctx,ui),frame,routeMemory(ctx));
}
const subwayFrames=new WeakMap();
function subway(root,ctx,ui){
  let frame=subwayFrames.get(root);
  if(frame?.race!==ctx.race||frame.hub.parentNode!==root){
    const journey=routeMemory(ctx,'citation-subway-history');
    journey.prepend(el('h3','Your journey','citation-subway-label'));
    const hub=el('div',ctx.current.title,'citation-subway-hub');
    root.replaceChildren(journey,hub);
    frame={race:ctx.race,hub};
    subwayFrames.set(root,frame);
  }
  // Paging, search and clearing a filter affect departures only. Preserve
  // the actual history nodes so an expanded earlier-stops list stays open.
  while(root.lastChild!==frame.hub)root.lastChild.remove();
  const routes=el('div',undefined,'citation-subway');
  const groups=[['References','Papers cited by this article','reference'],['Citing paper','Papers that cite this article','citing'],['Both directions','Mutual citations','mutual']];
  // Keep the highlighted matching target's group first, without exposing it when the hint is off.
  if(ctx.race.targetHint){const target=ctx.page.visible.find(x=>x.paper.id===ctx.race.challenge.target);if(target){const i=groups.findIndex(g=>g[0]===(target.relation==='Reference'?'References':target.relation));if(i>0)groups.unshift(...groups.splice(i,1));}}
  for(const [rel,label,cls] of groups){
    const choices=ctx.page.visible.filter(x=>x.relation===(rel==='References'?'Reference':rel));
    if(!choices.length)continue;
    const line=el('div',undefined,'citation-subway-line '+cls),head=el('h3',label,'citation-line-name');
    line.append(head);
    for(const item of choices){
      const choice=card(ctx,ui,item);
      if(item.paper.id===ctx.memory.reverseTo){
        choice.querySelector('.citation-visit').textContent='Return to the paper you just left · 1 hop';
      }
      line.append(choice);
    }
    routes.append(line);
  }
  root.append(paging(ctx,ui),routes);
}

/** A speculative next-hop snapshot. Never mutates the running race or uses real time.
 * Do not disclose hint/rescue-filtered alternatives or weaken Blind/Hardcore rules. */
export function canInspectBranches(race){
  return race.status==='running'&&!['blind','hardcore'].includes(race.modifier)&&!race.hiddenLinks.length&&!rescueActive(race)&&!(race.linkHints&&race.moves.length+1>=rescueThreshold(race));
}
export function branchPreview(model,race,id){
  if(!canInspectBranches(race))return null;
  if(!legalRaceLinks(model,race).some(x=>x.paper.id===id))return null;
  const projected=move(model,race,id,race.moves.at(-1)?.at??race.startAt);
  if(projected.status!=='running')return [];
  if(rescueActive(projected))return null;
  return legalRaceLinks(model,projected);
}
function branchingTree(root,ctx,ui){
  const current=el('div',ctx.current.title,'citation-tree-current');root.append(current,paging(ctx,ui));
  if(!(ui.canInspect??canInspectBranches(ctx.race))){
    root.append(el('p','Branch inspection unavailable under these rules or assistance. Choose a paper to travel directly.','muted small'));
    for(const entry of ctx.page.visible)root.append(card(ctx,ui,entry));
    return;
  }
  const picked=ctx.page.visible.find(x=>x.paper.id===ui.inspect);
  const inspect=(item,dim=false)=>{
    const target=ctx.race.targetHint&&item.paper.id===ctx.race.challenge.target;
    const b=button('',()=>ui.select(item.paper.id));
    b.className='citation-inspect link-button'+(dim?' citation-inspect-muted':'')+(target?' is-target':'');
    b.dataset.inspectId=item.paper.id;b.setAttribute('aria-pressed',String(item===picked));
    b.append(el('strong',item.paper.title),el('small',citationDirection(item.relation),'relation'),el('small',marker(ctx,item.paper.id)+(target?' · TARGET':'')+' · Inspect branches'));
    return b;
  };
  if(!ctx.page.visible.length)return;
  if(!picked){
    const choices=el('div',undefined,'citation-tree-options');
    for(const item of ctx.page.visible)choices.append(inspect(item));
    root.append(el('p','Select a citation to inspect its onward links, then confirm to take one hop.','muted small'),choices);return;
  }
  const other=ctx.page.visible.filter(x=>x!==picked),split=Math.ceil(other.length/2),focus=el('div',undefined,'citation-tree-focus');
  const siblings=(items,side)=>{const col=el('div',undefined,'citation-tree-siblings '+side);for(const item of items)col.append(inspect(item,true));return col;};
  const middle=el('div',undefined,'citation-tree-middle');
  const selected=el('strong',picked.paper.title);selected.id='tree-selected-paper';
  middle.append(el('span','Selected citation','muted small'),selected);
  focus.append(middle);
  root.append(focus);
  // The online edition supplies a server-authorized preview instead of a client graph.
  const external=typeof ui.preview==='function';
  const supplied=external?ui.preview(picked.paper.id):null;
  const branches=external?(supplied?.items??null):branchPreview(ctx.model,ctx.race,picked.paper.id);
  if(supplied?.pending)focus.append(el('p','Loading legal branches…','muted small citation-tree-next'));
  else if(branches===null)focus.append(el('p','Further preview unavailable under current assistance.','muted small citation-tree-next'));
  else{
    const preview=el('div',undefined,'citation-tree-next');
    const total=external?supplied.total:branches.length;
    preview.append(el('h3','Potential next choices · '+total,'small'));
    for(const item of branches.slice(0,6)){const tile=el('div',undefined,'citation-tree-preview');tile.append(el('strong',item.paper.title),el('small',marker(ctx,item.paper.id)));preview.append(tile);}
    if(total>6)preview.append(el('p','Showing six of '+total+' potential choices.','muted small'));
    if(!branches.length)preview.append(el('p','No onward choice in this preview.','muted small'));
    focus.append(preview);
  }
  const actions=el('div',undefined,'citation-tree-actions');
  const confirm=ui.card(picked);
  confirm.dataset.previewCommit='true';confirm.className='primary';
  confirm.replaceChildren(document.createTextNode('Confirm selection and follow citation →'));
  confirm.setAttribute('aria-describedby',selected.id);
  const cancel=button('Choose a different citation',ui.clear);cancel.dataset.previewCancel='true';
  actions.append(confirm,cancel);focus.append(actions);
  focus.append(siblings(other.slice(0,split),'left'),siblings(other.slice(split),'right'));
}

function retroDungeon(root,ctx,ui){
  const room=el('section',undefined,'dungeon-room');
  room.tabIndex=0;room.dataset.dungeonPages='true';room.setAttribute('aria-label','Citation dungeon pages');
  const label=el('label',undefined,'dungeon-scale'),toggle=el('input');
  toggle.type='checkbox';toggle.checked=ctx.dungeonScaled;toggle.dataset.dungeonScale='true';
  toggle.onchange=()=>ui.changeLayout({dungeonScaled:toggle.checked},'[data-dungeon-scale]');
  label.append(toggle,document.createTextNode('Scale to more doors'));
  const help=el('p',(ctx.dungeonScaled?'Up to 24 doors':'Up to 6 doors')+' per page. Use ← and → to change pages. Click a door or press Enter to follow it.','muted small');
  const grid=el('div',undefined,'citation-dungeon');grid.dataset.scaled=String(ctx.dungeonScaled);
  const center=el('div',undefined,'citation-dungeon-center');
  center.append(el('strong','@ YOU ARE HERE'),el('span',ctx.current.title));grid.append(center);
  for(const [i,item] of ctx.page.visible.entries()){
    const door=card(ctx,ui,item);door.classList.add('citation-door');door.dataset.door=String(i+1);
    const entry=item.paper.id===ctx.memory.previous;
    if(entry)door.classList.add('citation-entry-door');
    const glyph=entry?'↶ ENTRY DOOR':(item.relation==='Reference'?'[R]':item.relation==='Citing paper'?'[C]':'[B]')+' DOOR '+(i+1);
    door.prepend(el('span',glyph,'citation-door-glyph'));grid.append(door);
  }
  room.addEventListener('keydown',event=>{
    if(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target.matches('input:not([type="checkbox"])'))return;
    if(event.key!=='ArrowLeft' && event.key!=='ArrowRight')return;
    event.preventDefault();
    const next=ctx.page.index+(event.key==='ArrowRight'?1:-1);
    if(!event.repeat && next>=0 && next<ctx.page.pages)ui.page(next,'dungeon');
  });
  const previous=ctx.memory.previous;
  if(previous&&!ctx.page.pinned)room.append(el('p','↶ Arrived from '+ctx.model.papers.get(previous).title+' · not a displayed legal exit','muted small'));
  room.append(label,help,paging(ctx,ui),grid);root.append(room);
}

function knowledgeGraph(root,ctx,ui){
  const history=routeMemory(ctx,'citation-graph-history');
  history.prepend(el('h3','Your travelled path','small'));
  const field=el('div',undefined,'citation-knowledge-graph');
  const top=el('div',undefined,'citation-node-row above'),bottom=el('div',undefined,'citation-node-row below');
  for(const [i,item] of ctx.page.visible.entries())(i<2?top:bottom).append(card(ctx,ui,item));
  const center=el('div',undefined,'citation-graph-center');center.append(el('small','CURRENT PAPER'),el('strong',ctx.current.title));
  if(top.childElementCount)field.append(top);
  field.append(center);if(bottom.childElementCount)field.append(bottom);
  root.append(history,paging(ctx,ui),field,el('p','Dashed nodes are visited; ↶ marks the previous paper. Full history is in Hop history and results.','muted small'));
}

export const CITATION_VIEWS=Object.freeze({
  fog:Object.freeze({label:'Fog Atlas',description:'Travel through a compass grid of citation tiles; reveal each new neighborhood as you explore.',size:8,pinPrevious:true,render:fogAtlas}),
  metro:Object.freeze({label:'Subway Transit',description:'Ride citation lines and trace your journey through past stations.',size:6,render:subway}),
  tree:Object.freeze({label:'Branching Tree',description:'Inspect possible onward links before committing your next hop.',size:6,render:branchingTree}),
  dungeon:Object.freeze({label:'Retro TUI Dungeon',description:'Navigate terminal-style rooms and marked return doors.',size:6,pinPrevious:true,render:retroDungeon}),
  graph:Object.freeze({label:'Knowledge Graph',description:'Explore linked paper nodes and spot previously visited connections.',size:4,render:knowledgeGraph}),
});
