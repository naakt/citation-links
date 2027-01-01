import {rng, distance} from './levels.mjs';

export const CAMERAS = Object.freeze(['first','third']);
export const STACK_CLASSES = Object.freeze([
  ['000','General computing'],['006','Artificial intelligence'],['510','Mathematics'],
  ['570','Life sciences'],['610','Health & neuroscience'],['500','Interdisciplinary science']
]);
export const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const xy=p=>[p[0],p[2]];
export const stackCode=ri=>`${STACK_CLASSES[ri%STACK_CLASSES.length][0]}.${String(Math.floor(ri/STACK_CLASSES.length)+1).padStart(2,'0')}`;
export const stackName=ri=>STACK_CLASSES[ri%STACK_CLASSES.length][1];
export function subject(title){const s=title.toLowerCase();if(/neuro|brain|eeg|cognit|fmri|neuron|cortical/.test(s))return '610';if(/protein|genom|rna|bioinform|biolog|cell |sequence|molecular/.test(s))return '570';if(/graph|spectral|theorem|mathemat|algebra|laplacian/.test(s))return '510';if(/neural|transformer|attention|learning|language model|deep|network/.test(s))return '006';return '500';}
function validIndex(v,n){return Number.isInteger(v)&&v>=0&&v<n;}
export const GRAPH_LIMITS=Object.freeze({papers:10000,edges:100000,challenges:5000,distanceRows:12});
export function buildCatalog(data,{verifyAll=true}={}){
  const max=GRAPH_LIMITS;
  if(data?.schema!==1||!Array.isArray(data.papers)||!Array.isArray(data.edges)||!Array.isArray(data.challenges)||data.papers.length<2||data.papers.length>max.papers||data.edges.length>max.edges||data.challenges.length>max.challenges||typeof data.source!=='string'||data.source.length>120||!data.source)throw Error('Invalid catalogue bounds');
  const papers=data.papers.map((p,i)=>{if(!Array.isArray(p)||p.length!==4||typeof p[0]!=='string'||!p[0]||p[0].length>256||typeof p[1]!=='string'||!p[1]||p[1].length>1000||!Number.isInteger(p[2])||p[2]<0||p[2]>3000||typeof p[3]!=='string'||p[3].length>2000)throw Error('Invalid paper');return {index:i,id:p[0],title:p[1],year:p[2],authors:p[3],subject:subject(p[1]),searchText:`${p[1]} ${p[3]} ${p[2]}`.toLowerCase()}});
  const n=papers.length;if(new Set(papers.map(p=>p.id)).size!==n)throw Error('Duplicate paper');
  const out=Array.from({length:n},()=>new Set()),both=Array.from({length:n},()=>new Set());for(const e of data.edges){if(!Array.isArray(e)||e.length!==2||!validIndex(e[0],n)||!validIndex(e[1],n)||e[0]===e[1]||out[e[0]].has(e[1]))throw Error('Invalid edge');out[e[0]].add(e[1]);both[e[0]].add(e[1]);both[e[1]].add(e[0])}
  const adj={references:out.map(s=>[...s]),both:both.map(s=>[...s])},distCache=new Map();
  function distances(start,direction){
    if(!validIndex(start,n)||!Object.hasOwn(adj,direction))throw Error('Invalid traversal');
    const key=direction+':'+start;
    if(distCache.has(key)){const d=distCache.get(key);distCache.delete(key);distCache.set(key,d);return d}
    const d=new Int16Array(n).fill(-1),q=new Int32Array(n);let end=1;q[0]=start;d[start]=0;
    for(let i=0;i<end;i++)for(let v of adj[direction][q[i]])if(d[v]<0){d[v]=d[q[i]]+1;q[end++]=v}
    if(distCache.size>=max.distanceRows)distCache.delete(distCache.keys().next().value);distCache.set(key,d);return d;
  }
  const challenges=data.challenges.map(c=>{if(!Array.isArray(c)||c.length!==5||typeof c[0]!=='string'||!c[0]||c[0].length>128||!validIndex(c[1],n)||!validIndex(c[2],n)||c[1]===c[2]||!Object.hasOwn(adj,c[3])||!Number.isInteger(c[4])||c[4]<1||c[4]>=n)throw Error('Invalid challenge');return {id:c[0],start:c[1],target:c[2],direction:c[3],minHops:c[4]}});if(!challenges.length||new Set(challenges.map(c=>c.id)).size!==challenges.length)throw Error('Invalid challenge set');
  const checkChallenge=c=>{if(distances(c.start,c.direction)[c.target]!==c.minHops)throw Error('Invalid challenge shortest path');return c};
  // CI verifies every challenge, grouped so a BFS is never repeated for one start/rule.
  // The trusted hash-pinned browser pack verifies its selected challenge before play.
  if(verifyAll){const groups=new Map();for(const c of challenges){const k=c.direction+':'+c.start;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c)}for(const cs of groups.values())for(const c of cs)checkChallenge(c)}
  return {papers,adj,challenges,source:data.source,search:(q,allowed)=>{const needle=q.trim().toLowerCase();return needle?allowed.filter(i=>papers[i].searchText.includes(needle)):allowed},distances,checkChallenge,cacheSize:()=>distCache.size};
}
export class NavGrid{
  constructor(level,obstacles,cell=.5,radius=.29){this.level=level;this.obstacles=obstacles;this.cell=cell;this.radius=radius;this.minX=Math.ceil((-level.size[0]/2+.45)/cell);this.maxX=Math.floor((level.size[0]/2-.45)/cell);this.minZ=Math.ceil((-level.size[1]/2+.45)/cell);this.maxZ=Math.floor((level.size[1]/2-.45)/cell);this.w=this.maxX-this.minX+1;this.h=this.maxZ-this.minZ+1;this.free=new Uint8Array(this.w*this.h);for(let z=this.minZ;z<=this.maxZ;z++)for(let x=this.minX;x<=this.maxX;x++)this.free[this.index(x,z)]=this.clear(x*cell,z*cell)?1:0;this.cells=[];for(let i=0;i<this.free.length;i++)if(this.free[i])this.cells.push(i);this.links=Array.from({length:this.free.length},(_,i)=>{if(!this.free[i])return [];const a=[];if(i%this.w>0)a.push(i-1);if(i%this.w<this.w-1)a.push(i+1);if(i>=this.w)a.push(i-this.w);if(i<this.free.length-this.w)a.push(i+this.w);return a.filter(j=>this.free[j]&&this.clearSegment(this.coord(i),this.coord(j)))});this.parent=new Int32Array(this.free.length);this.queue=new Int32Array(this.free.length);}
  clear(x,z,r=this.radius){return Math.abs(x)<=this.level.size[0]/2-.18-r&&Math.abs(z)<=this.level.size[1]/2-.18-r&&!this.obstacles.some(b=>x>b[0]-r&&x<b[1]+r&&z>b[2]-r&&z<b[3]+r)}
  index(x,z){return (z-this.minZ)*this.w+x-this.minX}
  coord(i){return [(this.minX+i%this.w)*this.cell,0,(this.minZ+Math.floor(i/this.w))*this.cell]}
  nearest(p){let best=-1,score=Infinity,x=Math.round(p[0]/this.cell),z=Math.round(p[2]/this.cell);for(let r=0;r<=5;r++){for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){if(Math.max(Math.abs(a),Math.abs(b))!==r)continue;let X=x+a,Z=z+b;if(X<this.minX||X>this.maxX||Z<this.minZ||Z>this.maxZ)continue;let i=this.index(X,Z);if(!this.free[i])continue;let point=this.coord(i);if(this.clear(p[0],p[2])&&!this.clearSegment(p,point))continue;let d=distance(point,p);if(d<score){score=d;best=i}}if(best>=0)return best}return -1}
  neighbors(i){return this.links[i]||[]}
  flood(start){const s=this.nearest(start);if(s<0)return [];const seen=new Uint8Array(this.free.length),q=[s];seen[s]=1;for(let i=0;i<q.length;i++)for(const j of this.neighbors(q[i]))if(!seen[j]){seen[j]=1;q.push(j)}return q;}
  clearSegment(a,b){
    if(!this.clear(a[0],a[2])||!this.clear(b[0],b[2]))return false;
    const dx=b[0]-a[0],dz=b[2]-a[2],r=this.radius;
    // Slab intersection with the radius-expanded obstacle, with open bounds
    // matching clear(). Avoid sampling hundreds of points on long paths.
    const minX=Math.min(a[0],b[0]),maxX=Math.max(a[0],b[0]),minZ=Math.min(a[2],b[2]),maxZ=Math.max(a[2],b[2]);
    for(const o of this.obstacles){
      const x0=o[0]-r,x1=o[1]+r,z0=o[2]-r,z1=o[3]+r;
      if(maxX<=x0||minX>=x1||maxZ<=z0||minZ>=z1)continue;
      let lo=0,hi=1;
      if(Math.abs(dx)>1e-10){const t1=(x0-a[0])/dx,t2=(x1-a[0])/dx;lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2))}
      if(lo>=hi)continue;
      if(Math.abs(dz)>1e-10){const t1=(z0-a[2])/dz,t2=(z1-a[2])/dz;lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2))}
      if(lo<hi)return false;
    }
    return true;
  }
  path(a,b){if(this.clearSegment(a,b))return [a.slice(),b.slice()];const s=this.nearest(a),t=this.nearest(b);if(s<0||t<0)return [];const parent=this.parent,q=this.queue;parent.fill(-1);let end=1;q[0]=s;parent[s]=s;for(let i=0;i<end&&parent[t]<0;i++)for(const j of this.neighbors(q[i]))if(parent[j]<0){parent[j]=q[i];q[end++]=j}if(parent[t]<0)return [];let result=[b.slice()];for(let i=t;;i=parent[i]){result.push(this.coord(i));if(i===s)break}result.push(a.slice());result.reverse();const smooth=[result[0]];for(let i=0;i<result.length-1;){let j=result.length-1;while(j>i+1&&!this.clearSegment(result[i],result[j]))j--;if(!this.clearSegment(result[i],result[j]))return [];smooth.push(result[j]);i=j;}return smooth.filter((p,i,a)=>i===0||distance(p,a[i-1])>.015)}
  move(p,dx,dz){let x=p[0],z=p[2];if(this.clear(x+dx,z))x+=dx;if(this.clear(x,z+dz))z+=dz;return [x,0,z]}
}
function shuffle(items,random){for(let i=items.length-1;i>0;i--){let j=Math.floor(random()*(i+1));[items[i],items[j]]=[items[j],items[i]]}return items;}
export function prepareLibrary(level,layout){
  const nav=new NavGrid(level,layout.obstacles);let start=[level.start[0],0,level.start[1]];
  if(!nav.clear(start[0],start[2])){const cell=nav.nearest(start);if(cell<0)throw Error('Level has no reachable spawn');start=nav.coord(cell)}
  const reachable=nav.flood(start),seen=new Set(reachable);
  const eligible=layout.spines.map(f=>f.book).filter(b=>b.center[1]>=.68&&b.center[1]<=2.05&&nav.clear(b.approach[0],b.approach[2])&&seen.has(nav.nearest(b.approach)));
  if(eligible.length<8)throw Error('Level needs at least eight reachable shelf positions');
  return {nav,start,reachable,eligible};
}
// Session-local assignments: immutable procedural geometry can be reused between
// catalogues. A large catalogue pages papers onto finite physical shelves lazily.
export class ShelfAssignments{
  constructor(catalog,layout,eligible,seed){
    this.catalog=catalog;this.layout=layout;this.slots=new Map();this.byUid=new Map();this.free=new Set(shuffle(eligible.slice(),rng(seed)));this.byClass=new Map();
    for(const b of this.free){const code=stackCode(b.ri).slice(0,3);if(!this.byClass.has(code))this.byClass.set(code,new Set());this.byClass.get(code).add(b)}
    this.capacity=eligible.length;this.onDemand=catalog.papers.length>this.capacity;
    if(!this.onDemand)for(const p of catalog.papers)this.ensure(p.index);
  }
  release(i){const b=this.slots.get(i);if(!b)return;const original=this.layout.spines[b.uid].book;this.slots.delete(i);this.byUid.delete(b.uid);this.free.add(original);this.byClass.get(stackCode(b.ri).slice(0,3)).add(original)}
  ensure(i,pinned=[]){
    if(!validIndex(i,this.catalog.papers.length))return null;
    const existing=this.slots.get(i);if(existing){this.slots.delete(i);this.slots.set(i,existing);return existing}
    if(!this.free.size){const protectedSet=new Set(pinned);const evict=[...this.slots.keys()].find(k=>!protectedSet.has(k));if(evict===undefined)throw Error('No available book position');this.release(evict)}
    const pool=this.byClass.get(this.catalog.papers[i].subject),b=pool?.values().next().value??this.free.values().next().value;
    this.free.delete(b);this.byClass.get(stackCode(b.ri).slice(0,3)).delete(b);
    const assigned={...b,paperIndex:i};this.slots.set(i,assigned);this.byUid.set(b.uid,assigned);return assigned;
  }
  bookAt(uid){return this.byUid.get(uid)??this.layout.spines[uid]?.book}
}
const NPC_NAMES=['Mira · librarian','Theo · archivist','Sofia · researcher'];
function actor(pos,yaw=0){return {pos:pos.slice(),yaw,phase:0,speed:0,velocity:[0,0],path:[],pause:0};}
export function updateActor(a,nav,dt,command){const max=command.max??3.2,target=[command.x*max,command.z*max],factor=1-Math.exp(-dt*12);a.velocity[0]+=(target[0]-a.velocity[0])*factor;a.velocity[1]+=(target[1]-a.velocity[1])*factor;let old=a.pos;a.pos=nav.move(a.pos,a.velocity[0]*dt,a.velocity[1]*dt);if(Math.abs(a.pos[0]-old[0])<Math.abs(a.velocity[0]*dt)*.3)a.velocity[0]=0;if(Math.abs(a.pos[2]-old[2])<Math.abs(a.velocity[1]*dt)*.3)a.velocity[1]=0;const moved=distance(old,a.pos);a.speed=moved/(dt||1);if(moved>.0001){let heading=Math.atan2(a.pos[0]-old[0],old[2]-a.pos[2]);a.yaw+=angleDelta(a.yaw,heading)*(1-Math.exp(-dt*16));a.phase+=moved*5.7;}return moved;}
export function walkCommand(a,path,max=3.0){while(path.length&&distance(a.pos,path[0])<.17)path.shift();if(!path.length)return{x:0,z:0,max};const p=path[0],d=distance(a.pos,p)||1;return{x:(p[0]-a.pos[0])/d,z:(p[2]-a.pos[2])/d,max:Math.min(max,Math.max(.7,d*5))};}
// Pick open cells in front of the reader. A visible greeter stands within
// talking distance, off the centre of the walking lane. Custom rooms can
// fall back to any reachable cell if their entrance faces a wall.
function welcomeScholars({nav,start,reachable},yaw){
  const sin=Math.sin(yaw),cos=Math.cos(yaw),scholars=[];
  for(const [role,side,forward] of [[0,-.7,1.9],[1,1.05,3.35],[2,-.55,5.25]]){
    const aim=[start[0]+side*cos+forward*sin,0,start[2]+side*sin-forward*cos];
    let best=Infinity,spot=start;
    for(const cell of reachable){
      const p=nav.coord(cell);
      let score=distance(aim,p);
      if(score>=best)continue;
      const d=distance(start,p);
      if(d<1.4||scholars.some(s=>distance(p,s.pos)<1.25))score+=50;
      if(role===0&&d>2.2)score+=20;
      if(score<best&&!nav.clearSegment(start,p))score+=10;
      if(score<best){best=score;spot=p}
    }
    const facing=Math.atan2(start[0]-spot[0],spot[2]-start[2]);
    scholars.push({...actor(spot,facing),role,name:NPC_NAMES[role],
      pause:[9,4,2][role],tint:['#783c43','#424c68','#4e6653'][role]});
  }
  return scholars;
}

export class LibraryGame{
  constructor(level,layout,catalog,challenge,seed=1,prepared=prepareLibrary(level,layout)){this.level=level;this.layout=layout;this.catalog=catalog;this.challenge=catalog.checkChallenge(challenge);this.seed=seed;this.random=rng(seed^0x798bf317);this.nav=prepared.nav;const start=prepared.start;this.player=actor(start,level.yaw);this.assignments=new ShelfAssignments(catalog,layout,prepared.eligible,seed);this.slots=this.assignments.slots;this.assignments.ensure(challenge.target);this.assignments.ensure(challenge.start,[challenge.target]);this.reachable=prepared.reachable;this.current=null;this.selected=challenge.start;this.visited=[];this.visitedSet=new Set();this.routeStack=[];this.returning=false;this.history=[];this.trace=[start.slice()];this.traceRevision=0;this.hops=0;this.done=false;this.routeOn=true;this.hintCount=0;this.auto=[];this.autoStall=0;this.routeCache=null;this.age=0;this.falling=[];this.effects=true;this.nextFall=9+this.random()*8;this.npcs=welcomeScholars(prepared,level.yaw);this.looseBooks=level.racks.filter((_,i)=>i%2===0).map((r,i)=>({x:r.x+(r.axis==='z'?.65:r.L*.23),z:r.z+(r.axis==='x'?.65:r.L*.23),y:level.shelf+.38,color:['#795242','#526b62','#6f7053'][i%3],falling:false,id:i}));}
  legal(){return this.done?[]:this.current===null?[this.challenge.start]:this.catalog.adj[this.challenge.direction][this.current]}
  choose(i){if(!this.legal().includes(i))return false;this.returning=false;this.selected=i;this.assignments.ensure(i,[this.target,this.current]);this.auto=[];this.routeCache=null;return true}
  relation(i){
    if(this.current===null)return 'Start';
    const out=this.catalog.adj.references;
    return out[this.current].includes(i)
      ? out[i].includes(this.current)?'Both directions':'Reference'
      : 'Citing paper';
  }
  canBacktrack(){
    return !this.done&&this.routeStack.length>1&&
      this.catalog.distances(this.current,this.challenge.direction)[this.target]<0;
  }
  backtrack(){if(!this.canBacktrack())return false;this.returning=true;this.selected=this.routeStack.at(-2);this.assignments.ensure(this.selected,[this.target,this.current]);this.auto=[];this.routeCache=null;return true}
  bookAtUid(uid){return this.assignments.bookAt(uid)}
  *markers(){for(const [i,b] of this.slots)if(i===this.selected||i===this.target||this.visitedSet.has(i))yield [i,b]}
  get selectedBook(){return this.slots.get(this.selected)}
  get target(){return this.challenge.target}
  nearBook(b){return b&&distance(this.player.pos,b.approach)<1.02&&distance(this.player.pos,b.center)<2.05&&this.nav.clearSegment(this.player.pos,b.approach)}
  retrieve(b){if(!b||this.slots.get(b.paperIndex)!==b||b.paperIndex!==this.selected||(!this.legal().includes(b.paperIndex)&&!(this.returning&&b.paperIndex===this.routeStack.at(-2)))||!this.nearBook(b))return false;const prev=this.current;this.current=b.paperIndex;if(this.returning)this.routeStack.pop();else{this.routeStack.push(this.current);if(this.routeStack.length>2048)this.routeStack.shift()}this.returning=false;this.visited.push(this.current);this.visitedSet.add(this.current);if(this.visited.length>2048)this.visited.shift();if(prev!==null)this.hops++;this.history.push(this.trace.slice());if(this.history.length>12)this.history.shift();this.trace=[this.player.pos.slice()];this.traceRevision++;this.done=this.current===this.target;this.selected=null;this.auto=[];this.routeCache=null;if(this.assignments.onDemand)for(const i of this.legal().slice(0,24)){if(!this.assignments.free.size)break;this.assignments.ensure(i,[this.current,this.target])}return true}
  route(){let b=this.selectedBook;if(!b)return[];let key=this.nav.nearest(this.player.pos)+':'+this.selected;if(key!==this.routeCache?.key||(this.routeCache?.path.length>1&&!this.nav.clearSegment(this.player.pos,this.routeCache.path[1])))this.routeCache={key,path:this.nav.path(this.player.pos,b.approach)};return this.routeCache.path.length?[this.player.pos.slice(),...this.routeCache.path.slice(1)]:[]}
  walk(){if(!this.selectedBook||this.nearBook(this.selectedBook))return false;this.auto=this.nav.path(this.player.pos,this.selectedBook.approach).slice(1);this.autoStall=0;return this.auto.length>0}
  stopAuto(){this.auto=[]}
  nearestNPC(max=2.2){return this.npcs.filter(n=>distance(n.pos,this.player.pos)<=max&&this.nav.clearSegment(n.pos,this.player.pos)).sort((a,b)=>distance(a.pos,this.player.pos)-distance(b.pos,this.player.pos))[0]||null}
  talk(npc){
    if(!this.npcs.includes(npc)||distance(npc.pos,this.player.pos)>2.5||
       !this.nav.clearSegment(npc.pos,this.player.pos))return null;
    npc.pause=Math.max(npc.pause,5);
    npc.hintAt=this.age;
    npc.faceYaw=Math.atan2(this.player.pos[0]-npc.pos[0],npc.pos[2]-this.player.pos[2]);
    const b=this.selectedBook;
    if(!b)return this.done?'You found the target paper. The chain is complete.':
      this.canBacktrack()?'The trail goes cold here. Retrace your last hop.':
      'Choose a connected paper and I can point you to its shelf.';
    this.hintCount++;
    const r=this.level.racks[b.ri],paper=this.catalog.papers[this.selected];
    const wing=`${r.z< -3?'north':r.z>3?'south':'central'}${r.x< -3?' west':r.x>3?' east':''}`;
    const shelf=`stack ${stackCode(b.ri)} in the ${wing} section`;
    if(npc.role===0)return `Look for ${stackName(b.ri)} on ${shelf}. Count up to row ${b.row+1} from the floor.`;
    if(npc.role===1)return `My ledger puts it on ${shelf}. Check the spine for ${b.call}.`;
    return `I saw it on ${shelf}. ${paper.year?'Look for the year '+paper.year+' when you inspect it.':'Check row '+(b.row+1)+'.'}`;
  }
  update(dt,manual={x:0,z:0}){dt=clamp(dt,0,.05);this.age+=dt;if(Math.hypot(manual.x,manual.z)>.001)this.stopAuto();let cmd=manual;if(this.auto.length){if(this.nearBook(this.selectedBook)){this.auto=[];cmd={x:0,z:0}}else cmd=walkCommand(this.player,this.auto,4.0)}let moved=updateActor(this.player,this.nav,dt,cmd);if(this.auto.length){this.autoStall=moved<.0004?this.autoStall+dt:0;if(this.autoStall>.65){this.auto=this.nav.path(this.player.pos,this.selectedBook.approach).slice(1);this.autoStall=0;}}if(distance(this.player.pos,this.trace.at(-1))>.35){if(this.trace.length>=600)this.trace.shift();this.trace.push(this.player.pos.slice());this.traceRevision++;}
    for(let n of this.npcs){if(n.pause>0){
      n.pause-=dt;updateActor(n,this.nav,dt,{x:0,z:0});
      if(n.faceYaw!==undefined){
        n.yaw+=angleDelta(n.yaw,n.faceYaw)*(this.reduceMotion?1:1-Math.exp(-dt*11));
        if(n.pause<=0)n.faceYaw=undefined;
      }
      continue
    }if(!n.path.length){let target=this.nav.coord(this.reachable[Math.floor(this.random()*this.reachable.length)]);n.path=this.nav.path(n.pos,target).slice(1);n.pause=.3+this.random()*1.0;continue}let cmd=walkCommand(n,n.path,1.35);let moved=updateActor(n,this.nav,dt,cmd);n.stall=moved<.0003?(n.stall||0)+dt:0;if(n.stall>1){n.path=[];n.stall=0;}if(!n.path.length)n.pause=.8+this.random()*1.8;}
    if(this.effects&&this.age>=this.nextFall&&this.falling.length<2){this.nextFall=this.age+11+this.random()*12;let available=this.looseBooks.filter(x=>!x.falling),b=available[Math.floor(this.random()*available.length)];if(b){b.falling=true;this.falling.push({id:b.id,pos:[b.x,b.y,b.z],velocity:[(this.random()-.5)*.8,-.25,(this.random()-.5)*.8],rot:0,age:0,color:b.color})}}
    for(let b of this.falling){b.age+=dt;b.velocity[1]-=9.81*dt;for(let j=0;j<3;j++)b.pos[j]+=b.velocity[j]*dt;b.rot+=dt*3;if(b.pos[1]<.08){b.pos[1]=.08;b.velocity[1]=Math.abs(b.velocity[1])*.27;b.velocity[0]*=.67;b.velocity[2]*=.67;if(b.velocity[1]<.22)b.velocity[1]=0;}}
    this.falling=this.falling.filter(b=>{if(b.age<6.5)return true;this.looseBooks[b.id].falling=false;return false});
  }
}
