/** Alternative, browser-local presentation of the existing legal citation choices.
 * This module never commits a move, changes a timer, writes storage or requests data. */
import {pageSlice} from './core.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action,disabled=false)=>{const n=el('button',text,'secondary');n.type='button';n.disabled=disabled;n.addEventListener('click',action);return n;};
export function citationMemory(race,limit=12){
  const route=[race.challenge.start,...race.moves.map(m=>m.to)],seen=new Set(),recent=[];
  for(let i=0;i<route.length;i++){const id=route[i];if(i>=Math.max(0,route.length-limit))recent.push({id,hop:i,repeat:seen.has(id),backtrack:!!race.moves[i-1]?.backtrack});seen.add(id);}
  return {seen,recent,previous:race.moves.at(-1)?.from??null,omitted:Math.max(0,route.length-limit)};
}
export function citationPage(filtered,index,size,pin=null){
  const pinned=pin===null?null:filtered.find(x=>x.paper.id===pin)??null;
  const pool=pinned?filtered.filter(x=>x.paper.id!==pin):filtered;
  const page=pageSlice(pool,index,Math.max(1,size-(pinned?1:0)));
  return {...page,pinned,visible:[...page.items,...(pinned?[pinned]:[])]};
}
export function activeCitationView(requested,{practice=false,visual=false}={}){
  return !practice&&!visual&&Object.hasOwn(CITATION_VIEWS,requested)?requested:'list';
}
export function citationContext(model,race,filtered,mode,index=0){
  const memory=citationMemory(race),config=CITATION_VIEWS[mode];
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

export const CITATION_VIEWS=Object.freeze({
  metro:Object.freeze({label:'Subway Transit',size:6,render:subway}),
  fog:Object.freeze({label:'Fog Atlas',size:6,render:fogAtlas}),
});
