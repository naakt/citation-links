// A simulated day lasts twelve minutes of active play. Device time is opt-in.
// The clock belongs to the tab, so changing rooms never resets the light.
export class LibraryClock{
  constructor(reduced=false){
    this.mode=reduced?'fixed':'cycle';
    this.hour=8.5;
  }
  advance(seconds,date){
    if(this.mode==='local'){
      const now=date??new Date();
      this.hour=now.getHours()+now.getMinutes()/60+now.getSeconds()/3600;
    }else if(this.mode==='cycle'){
      this.hour=(this.hour+seconds/30)%24;
    }
    return this.hour;
  }
  setMinutes(minutes){
    this.mode='fixed';
    this.hour=Math.min(1439,Math.max(0,minutes))/60;
  }
  get minutes(){return Math.floor(this.hour*60+1e-7)%1440}
  get label(){
    const m=this.minutes;
    return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  }
}

const {sin,cos,PI,max,min,abs,hypot}=Math;
const clamp=x=>max(0,min(1,x));
function smooth(x){x=clamp(x);return x*x*(3-2*x)}
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);

// A fixed east-to-west arc for all rooms. Directions point from the opening
// into the stacks. At twilight the beam goes dark before the moon takes over.
export function daylight(hour){
  const angle=(hour-6)*PI/12,elevation=sin(angle);
  const day=elevation>=0,altitude=abs(elevation);
  const slope=.145+altitude*altitude*(day?.74:.53);
  const x=-cos(angle)*(day?1:-1),z=altitude*.68;
  const length=hypot(x,slope,z);
  const warm=1-smooth((altitude-.43)/.54);
  const noon=smooth((elevation+.23)/1.07);
  const dusk=1-smooth(abs(elevation-.08)/.34);
  const ambient=mix(mix([.32,.42,.67],[.9,.94,.99],noon),[.86,.55,.57],dusk*.68);
  const tint=day?mix([1,.96,.89],[1,.6,.23],warm):[.38,.58,1];
  const power=smooth((altitude-.01)/.27)*(day?1:.33);
  return {direction:[x/length,-slope/length,z/length],tint,ambient,power,
    glass:mix([.29,.43,.77],[1.06,1.02,1.04],smooth((elevation+.28)/.85))};
}

export const GLASS_WIDTH=2.65;
export const SILL=2.04;
// Keep the existing columns and their collision bounds in place. The
// window centre on each long wall sits halfway between two columns.
export const PIER_START=2,PIER_STEP=5.2;
export function windowBays(level){
  const windows=[];
  const height=level.height-1.42-SILL;
  for(const axis of [0,2]){
    const span=level.size[1-axis/2],count=Math.floor(span/4.7);
    const step=axis===0?PIER_STEP:span/count;
    const first=-span/2+step/2+(axis===0?PIER_START:0);
    for(const side of [-1,1]){
      const wall=(level.size[axis/2]/2-.094)*side;
      for(let center=first;center<span/2-GLASS_WIDTH/2;center+=step){
        windows.push({axis,side,wall,center,height});
      }
    }
  }
  return windows;
}

// Coordinates run left-to-right and down from the crown of the window.
export function panePoint(bay,u,v){
  const a=bay.center+(u-.5)*GLASS_WIDTH,y=SILL+bay.height*(1-v);
  return bay.axis===0?[bay.wall,y,a]:[a,y,bay.wall];
}

export function throughArch(u,v){
  const x=abs(2*u-1);
  return x<.93&&v<.976&&v>.019+.207*(1-Math.sqrt(max(0,1-(x/.93)**2)));
}

export const PANE_COLORS=[[.16,.60,.92],[1,.44,.28],[1,.79,.32],[.21,.84,.71],[.73,.41,.92]];
const LANCETS=[[0,3,2,0],[2,1,2,4],[4,2,3,0]];
export function paneColor(u,v){
  const col=Math.floor(u*3),row=Math.floor(v*7);
  if(v<.31)return hypot(u-.5,(v-.18)*2)<.133?2:0;
  return LANCETS[col][row%4];
}

// Slab intersections stop the transmitted light at the first shelf, table,
// column, floor or opposite wall. Distances are measured along a unit ray.
export function traceLight(origin,dir,size,boxes){
  const [x,y,z]=origin,[dx,dy,dz]=dir;
  // Parallel rays inside a slab have no finite entrance or exit.
  const parallelX=abs(dx)<1e-6,parallelZ=abs(dz)<1e-6;
  let end=-y/dy;
  let plane=1;
  if(abs(dx)>1e-6){
    const t=(Math.sign(dx)*(size[0]/2-.08)-x)/dx;
    if(t<end){end=t;plane=0}
  }
  if(abs(dz)>1e-6){
    const t=(Math.sign(dz)*(size[1]/2-.08)-z)/dz;
    if(t<end){end=t;plane=2}
  }
  for(const b of boxes){
    if(parallelX&&(x<b[0]||x>b[1]))continue;
    if(parallelZ&&(z<b[2]||z>b[3]))continue;
    const tx0=parallelX?-Infinity:(b[0]-x)/dx,tx1=parallelX?Infinity:(b[1]-x)/dx;
    const tz0=parallelZ?-Infinity:(b[2]-z)/dz,tz1=parallelZ?Infinity:(b[3]-z)/dz;
    const top=(b[4]-y)/dy;
    const enter=max(0,min(tx0,tx1),min(tz0,tz1),top);
    if(enter<end&&enter<=min(max(tx0,tx1),max(tz0,tz1))){
      end=enter;
      plane=top===enter?1:min(tx0,tx1)===enter?0:2;
    }
  }
  return {end,plane};
}

// Back-project a sample on a walking scholar to the sun-facing wall.
// Use a soft edge at window boundaries so their clothes pick up the colour.
export function scholarLight(pos,field){
  const {sun,bays,level,boxes}=field;
  const dir=sun.direction;
  for(const bay of bays){
    const k=bay.axis;
    if(-dir[k]*bay.side<.045)continue;
    const distance=(pos[k]-bay.wall)/dir[k];
    if(distance<=0)continue;
    const u=.5+(pos[2-k]-distance*dir[2-k]-bay.center)/GLASS_WIDTH;
    const v=1-(1.26-distance*dir[1]-SILL)/bay.height;
    if(!throughArch(u,v))continue;
    const point=panePoint(bay,u,v);
    if(traceLight(point,dir,level.size,boxes).end<distance)return 0;
    return sun.power*smooth(min(u,1-u,v,1-v)*6);
  }
  return 0;
}
