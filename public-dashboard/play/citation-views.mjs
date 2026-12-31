/** Alternative, browser-local presentation of the existing legal citation choices.
 * This module never commits a move, changes a timer, writes storage or requests data. */
import {pageSlice,legalRaceLinks,move,rescueActive,rescueThreshold} from './core.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action,disabled=false)=>{const n=el('button',text,'secondary');n.type='button';n.disabled=disabled;n.addEventListener('click',action);return n;};
export function citationMemory(race,limit=12){
  const length=race.moves.length+1,omitted=Math.max(0,length-limit),seen=new Set(),recent=[];
  for(let i=0;i<length;i++){const id=i===0?race.challenge.start:race.moves[i-1].to;if(i>=omitted)recent.push({id,hop:i,repeat:seen.has(id),backtrack:!!race.moves[i-1]?.backtrack});seen.add(id);}
  return {seen,recent,previous:race.moves.at(-1)?.from??null,omitted};
}
const memoryByRace=new WeakMap();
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
export function citationContext(model,race,filtered,mode,index=0){
  let memory=memoryByRace.get(race);
  if(!memory){memory=citationMemory(race);memoryByRace.set(race,memory);}
  const config=CITATION_VIEWS[mode];
  const page=citationPage(filtered,index,config?.size??60,config?.pinPrevious?memory.previous:null);
  return {model,race,filtered,memory,page,current:model.papers.get(race.current)};
}
function marker(ctx,id){return id===ctx.memory.previous?'↶ Previous paper':ctx.memory.seen.has(id)?'✓ Visited':'Unvisited';}
function card(ctx,ui,item){const b=ui.card(item);b.append(el('small',marker(ctx,item.paper.id),'citation-visit'));if(ctx.memory.seen.has(item.paper.id))b.classList.add('citation-visited');return b;}
function paging(ctx,ui){
  const p=ctx.page,bar=el('div',undefined,'citation-pages');
  if(p.pages>1){bar.append(button('← Previous',()=>ui.page(p.index-1),p.index===0),el('span','Page '+(p.index+1)+' of '+p.pages,'muted small'),button('Next →',()=>ui.page(p.index+1),p.index===p.pages-1));}
  return bar;
}
function routeMemory(ctx,cls='citation-route'){
  const wrap=el('div',undefined,cls),header=el('p',ctx.memory.seen.size+' discovered · '+ctx.race.moves.length+' hops'+(ctx.memory.omitted?' · Showing recent stops':''),'muted small'),route=el('ol',undefined,'citation-stops');
  route.start=ctx.memory.omitted;
  for(const stop of ctx.memory.recent){const li=el('li','#'+stop.hop+' '+ctx.model.papers.get(stop.id).title+(stop.repeat?' · Repeat':'')+(stop.backtrack?' · Return':''));if(stop.hop===ctx.race.moves.length)li.classList.add('citation-current-stop');route.append(li);}
  wrap.append(header,route);return wrap;
}
function fogAtlas(root,ctx,ui){
  const top=el('p','Discovered '+ctx.memory.seen.size+' · Only connected tiles are playable.','muted small');
  const grid=el('div',undefined,'citation-atlas');
  const active=new Set(ctx.page.visible.map(x=>x.paper.id));
  const mapTile=(title,label,cls)=>{const tile=el('div',undefined,'citation-atlas-tile '+cls);tile.append(el('strong',title),el('small',label));return tile;};
  grid.append(mapTile(ctx.current.title,'◎ You are here','citation-atlas-current'));
  for(const entry of ctx.page.visible)grid.append(card(ctx,ui,entry));
  const prior=[...new Set(ctx.memory.recent.map(x=>x.id))].reverse().filter(id=>id!==ctx.race.current&&!active.has(id)).slice(0,4);
  for(const id of prior)grid.append(mapTile(ctx.model.papers.get(id).title,'✓ Discovered · not a displayed choice','citation-atlas-memory'));
  // Unknown tiles convey unexplored territory, not hidden paper identities or adjacency.
  if(prior.length+ctx.page.visible.length<8)grid.append(mapTile('?', 'Unexplored','citation-atlas-fog'));
  root.append(top,grid,paging(ctx,ui),routeMemory(ctx));
}
function subway(root,ctx,ui){
  const journey=routeMemory(ctx,'citation-subway-history');
  const label=el('h3','Your journey','citation-subway-label');journey.prepend(label);
  const routes=el('div',undefined,'citation-subway');
  const groups=[['References','Papers cited by this article','reference'],['Citing paper','Papers that cite this article','citing'],['Both directions','Mutual citations','mutual']];
  // Keep the highlighted matching target's group first, without exposing it when the hint is off.
  if(ctx.race.targetHint){const target=ctx.page.visible.find(x=>x.paper.id===ctx.race.challenge.target);if(target){const i=groups.findIndex(g=>g[0]===(target.relation==='Reference'?'References':target.relation));if(i>0)groups.unshift(...groups.splice(i,1));}}
  for(const [rel,label,cls] of groups){
    const choices=ctx.page.visible.filter(x=>x.relation===(rel==='References'?'Reference':rel));
    if(!choices.length)continue;
    const line=el('div',undefined,'citation-subway-line '+cls),head=el('h3',label,'citation-line-name');
    line.append(head);for(const item of choices)line.append(card(ctx,ui,item));routes.append(line);
  }
  root.append(journey,el('div',ctx.current.title,'citation-subway-hub'),routes,paging(ctx,ui));
}

/** A speculative next-hop snapshot. Never mutates the running race or uses real time.
 * Do not disclose hint/rescue-filtered alternatives or weaken Blind/Hardcore rules. */
export function branchPreview(model,race,id){
  if(race.status!=='running'||['blind','hardcore'].includes(race.modifier)||race.hiddenLinks.length||rescueActive(race)||(race.linkHints&&race.moves.length+1>=rescueThreshold(race)))return null;
  if(!legalRaceLinks(model,race).some(x=>x.paper.id===id))return null;
  const projected=move(model,race,id,race.moves.at(-1)?.at??race.startAt);
  if(projected.status!=='running')return [];
  if(rescueActive(projected))return null;
  return legalRaceLinks(model,projected);
}
function branchingTree(root,ctx,ui){
  if(['blind','hardcore'].includes(ctx.race.modifier)||ctx.race.hiddenLinks.length||rescueActive(ctx.race)){
    root.append(el('p','Branch inspection is unavailable under the current race rules or assistance.','muted small'));
    for(const entry of ctx.page.visible)root.append(card(ctx,ui,entry));
    root.append(paging(ctx,ui));return;
  }
  const picked=ctx.page.visible.find(x=>x.paper.id===ui.inspect);
  const current=el('div',ctx.current.title,'citation-tree-current');
  const inspect=(item,dim=false)=>{
    const target=ctx.race.targetHint&&item.paper.id===ctx.race.challenge.target;
    const b=button('',()=>ui.select(item.paper.id));
    b.className='citation-inspect link-button'+(dim?' citation-inspect-muted':'')+(target?' is-target':'');
    b.dataset.inspectId=item.paper.id;b.setAttribute('aria-pressed',String(item===picked));
    b.append(el('strong',item.paper.title),el('small',marker(ctx,item.paper.id)+(target?' · TARGET':'')+' · Inspect branches'));
    return b;
  };
  root.append(current);
  if(!ctx.page.visible.length)return;
  if(!picked){
    const choices=el('div',undefined,'citation-tree-options');
    for(const item of ctx.page.visible)choices.append(inspect(item));
    root.append(el('p','Inspect a choice before committing a hop.','muted small'),choices,paging(ctx,ui));return;
  }
  const other=ctx.page.visible.filter(x=>x!==picked),split=Math.ceil(other.length/2),focus=el('div',undefined,'citation-tree-focus');
  const siblings=items=>{const col=el('div',undefined,'citation-tree-siblings');for(const item of items)col.append(inspect(item,true));return col;};
  const middle=el('div',undefined,'citation-tree-middle');
  const commit=card(ctx,ui,picked);commit.dataset.previewCommit='true';commit.append(el('small','Travel to this paper →','relation'));
  middle.append(el('span','↓ Inspecting · no hop yet','muted small'),commit,button('Close preview',ui.clear));
  focus.append(siblings(other.slice(0,split)),middle,siblings(other.slice(split)));
  root.append(focus);
  const branches=branchPreview(ctx.model,ctx.race,picked.paper.id);
  if(branches===null)root.append(el('p','Further preview unavailable under current assistance.','muted small'));
  else{
    const preview=el('div',undefined,'citation-tree-next');
    preview.append(el('h3','Potential next choices · '+branches.length,'small'));
    for(const item of branches.slice(0,6)){const tile=el('div',undefined,'citation-tree-preview');tile.append(el('strong',item.paper.title),el('small',marker(ctx,item.paper.id)));preview.append(tile);}
    if(branches.length>6)preview.append(el('p','Showing six of '+branches.length+' potential choices.','muted small'));
    if(!branches.length)preview.append(el('p','No onward choice in this preview.','muted small'));
    root.append(preview);
  }
  root.append(paging(ctx,ui));
}

function retroDungeon(root,ctx,ui){
  const grid=el('div',undefined,'citation-dungeon');
  grid.setAttribute('role','group');grid.setAttribute('aria-label','Citation dungeon exits');
  const directions=['north','east','south','west'],glyphs=['↑','→','↓','←'];
  const slots=ctx.page.items.map((item,i)=>({item,direction:directions[i]}));
  if(ctx.page.pinned)slots.push({item:ctx.page.pinned,direction:'west'});
  const center=el('div',undefined,'citation-dungeon-center');
  center.append(el('strong','@ YOU ARE HERE'),el('span',ctx.current.title));grid.append(center);
  for(const {item,direction} of slots){
    const door=card(ctx,ui,item);door.classList.add('citation-door',direction);door.dataset.door=direction;
    const entry=item.paper.id===ctx.memory.previous;
    if(entry)door.classList.add('citation-entry-door');
    door.prepend(el('span',entry?'↶ ENTRY DOOR':glyphs[directions.indexOf(direction)]+' '+(item.relation==='Reference'?'[R]':item.relation==='Citing paper'?'[C]':'[B]'),'citation-door-glyph'));
    grid.append(door);
  }
  grid.addEventListener('keydown',event=>{
    const dir={ArrowUp:'north',ArrowRight:'east',ArrowDown:'south',ArrowLeft:'west'}[event.key];
    if(!dir||event.altKey||event.ctrlKey||event.metaKey)return;
    const door=grid.querySelector('[data-door="'+dir+'"]');if(door){event.preventDefault();if(!event.repeat)door.click();}
  });
  const previous=ctx.memory.previous;
  if(previous&&!ctx.page.pinned)root.append(el('p','↶ Arrived from '+ctx.model.papers.get(previous).title+' · not a displayed legal exit','muted small'));
  root.append(grid,el('p','Focus a door and use arrow keys to travel. Filter or page the exit bank; ↶ marks the entrance when it is a legal, matching citation.','muted small'),paging(ctx,ui));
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
  root.append(history,field,el('p','Branches lead to legal citation choices. Dashed cards and the return marker identify visited papers. The complete chronology remains in Hop history and results.','muted small'),paging(ctx,ui));
}

export const CITATION_VIEWS=Object.freeze({
  fog:Object.freeze({label:'Fog Atlas',description:'Reveal connected tiles and keep a map of discovered papers.',size:6,render:fogAtlas}),
  metro:Object.freeze({label:'Subway Transit',description:'Ride citation lines and trace your journey through past stations.',size:6,render:subway}),
  tree:Object.freeze({label:'Branching Tree',description:'Inspect possible onward links before committing your next hop.',size:6,render:branchingTree}),
  dungeon:Object.freeze({label:'Retro TUI Dungeon',description:'Navigate terminal-style rooms and marked return doors.',size:4,pinPrevious:true,render:retroDungeon}),
  graph:Object.freeze({label:'Knowledge Graph',description:'Explore linked paper nodes and spot previously visited connections.',size:4,render:knowledgeGraph}),
});
