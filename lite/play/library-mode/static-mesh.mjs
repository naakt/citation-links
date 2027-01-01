import {A,M,shade} from './levels.mjs';
import {bookArt} from './art-data.mjs';

// CPU-side geometry shared by the scene worker and the synchronous fallback.
export function rgba(hex,alpha=1){
  let value=hex.replace('#','');
  if(value.length===8){
    alpha*=parseInt(value.slice(6),16)/255;
    value=value.slice(0,6);
  }
  return [parseInt(value.slice(0,2),16)/255,parseInt(value.slice(2,4),16)/255,parseInt(value.slice(4,6),16)/255,alpha];
}
export const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export function poly(out,points,color){
  for(let i=1;i<points.length-1;i++){
    for(const point of [points[0],points[i],points[i+1]])out.push(...point,...color);
  }
}
export const quad=poly;

export function buildStaticMesh(layout,detail='high'){
 const faces=[...layout.floors,...layout.walls,...layout.ceil,...layout.objects];
 const faceSize=faces.reduce((n,f)=>n+Math.max(0,f.vs.length-2)*21,0);
 const size=faceSize+layout.spines.reduce((n,f)=>n+(detail==='low'?6:detail==='medium'?12:f.book.uid%3===0?42:36)*7,0);
 if(size*4>24*1024*1024)throw Error('Level mesh exceeds the static geometry budget');
 const buffer=new Float32Array(size);
 const out={offset:0,push(...values){buffer.set(values,this.offset);this.offset+=values.length}};
 const wallCount=new Map(),colors=new Map();
 const color=hex=>{
   if(!colors.has(hex))colors.set(hex,rgba(hex));
   return colors.get(hex);
 };
 for(const face of faces){
   let points=face.vs;
   if(face.wall){
     const layer=(wallCount.get(face.wall)||0)+1;
     wallCount.set(face.wall,layer);
     const axis=face.wall[0]==='x'?0:2,sign=face.wall.includes('-')?-1:1;
     points=points.map(point=>{
       const shifted=point.slice();
       shifted[axis]-=sign*Math.min(.055,layer*.00012);
       return shifted;
     });
   }
   // Values above one flag a luminous shade without a wider vertex stride.
   poly(out,points,face.light?[...color(face.color).slice(0,3),2]:color(face.color));
 }

 for(let f of layout.spines){
   const b=f.book,p=f.vs,art=bookArt(b.uid),gold=color(art.binding.metal);poly(out,p,color(b.color));if(detail==='low')continue;
   const uv=(u,v)=>A(lerp(lerp(p[0],p[1],u),lerp(p[3],p[2],u),v),M(b.normal,.0022));
   for(let v of detail==='medium'?[.76]:[.17,.26,.76,.83])quad(out,[uv(.14,1-v),uv(.86,1-v),uv(.86,1-v-.009),uv(.14,1-v-.009)],gold);
   if(detail==='medium')continue;
   quad(out,[uv(.12,.06),uv(.17,.06),uv(.17,.94),uv(.12,.94)],color(shade(b.color,.66)));if(b.uid%3===0)quad(out,[uv(.83,.06),uv(.86,.06),uv(.86,.94),uv(.83,.94)],color(shade(b.color,.72)));
 }
 if(out.offset!==size)throw Error('Static mesh vertex count mismatch');return buffer;
}
