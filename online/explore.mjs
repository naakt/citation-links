import {hubDegrees,rankHubs,hubPage,paperSearchIndex,paperSearchPage,paperConnections,paperConnectionPage,
  citationRouteNeighborhood,citationRouteSegment,citationRoutePage,HUB_DIRECTIONS} from '../public-dashboard/play/explore-core.mjs';
import {requireThat} from './identity.mjs';
import {COST_VERSION} from '../public-dashboard/play/core.mjs';

const validPage=n=>Number.isSafeInteger(n)&&n>=0&&n<=5000;
const validDirection=n=>HUB_DIRECTIONS.includes(n);
const publicPaper=({id,title,authors,year})=>({id,title,authors,year});
const keys=(input,...expected)=>requireThat(Object.keys(input).length===expected.length&&expected.every(k=>Object.hasOwn(input,k)));
export function createExplorer(model,version){
  const search=paperSearchIndex(model),degrees=hubDegrees(model);
  const hubs=new Map(HUB_DIRECTIONS.map(direction=>[direction,rankHubs(degrees,direction,1)]));
  const paper=id=>typeof id==='string'&&model.papers.has(id);
  const nodes=items=>items.map(n=>({...n,paper:publicPaper(n.paper)}));
  // No SQLite catalogue queries: only the bounded, already-loaded immutable edition.
  return (input)=>{
    const {action,page}=input;requireThat(validPage(page));
    if(action==='search'){
      keys(input,'action','query','page');
      requireThat(typeof input.query==='string'&&input.query.length<=160);
      const data=paperSearchPage(search,input.query,page);
      return {version,...data,items:data.items.map(publicPaper)};
    }
    if(action==='hubs'){
      keys(input,'action','direction','minimum','page');
      requireThat(validDirection(input.direction)&&Number.isSafeInteger(input.minimum)&&input.minimum>=1&&input.minimum<=128);
      const result=hubPage(model,hubs.get(input.direction).filter(n=>n[input.direction]>=input.minimum),page);
      return {version,...result,nodes:nodes(result.nodes)};
    }
    if(action==='paper'){
      keys(input,'action','id','page');requireThat(paper(input.id));
      const data=paperConnections(model,input.id),result=paperConnectionPage(data,page);
      return {version,paper:publicPaper(data.paper),outgoing:data.outgoing,incoming:data.incoming,...result,items:nodes(result.items)};
    }
    if(action==='path'){
      keys(input,'action','start','end','direction','segment','page');
      requireThat(paper(input.start)&&paper(input.end)&&validDirection(input.direction)&&validPage(input.segment));
      const result=citationRouteNeighborhood(model,input.start,input.end,input.direction);
      if(!result)return {version,reachable:false};
      const segment=citationRouteSegment(model,result,input.segment),data=citationRoutePage(segment,page);
      return {version,reachable:true,hops:result.path.length-1,neighborCount:result.neighborCount,segments:result.segmentCount,
        segment:segment.index,...data,path:nodes(data.path),items:nodes(data.items)};
    }
    requireThat(false);
  };
}
export function canExplore(db,player,now,version){
  // This is a convenience guard, not anti-cheat: another browser can browse
  // public bibliography. Do not claim that public citation data are secret.
  return !db.prepare(`SELECT 1 FROM races WHERE player=? AND version=? AND json_extract(state,'$.status')='running'
    AND json_extract(state,'$.costVersion')=? AND json_extract(state,'$.deadline')>?`).get(player,version,COST_VERSION,now)&&
    !db.prepare('SELECT 1 FROM waiting WHERE player=? AND expires>?').get(player,now)&&
    !db.prepare(`SELECT 1 FROM members JOIN rooms USING(code) WHERE player=? AND rules=? AND phase IN ('waiting','racing') AND expires>?`).get(player,version+'-'+COST_VERSION,now);
}
