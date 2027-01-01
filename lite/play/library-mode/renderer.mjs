import {scholarLight} from './daylight.mjs';
import {DaylightRenderer} from './shafts.mjs';
import {V,A,M,dot,mag,norm,cross,shade,pendantRows} from './levels.mjs';
import {clamp,angleDelta,stackCode,stackName} from './engine.mjs';
import {PROFILES,renderSize} from './graphics.mjs';
import {bookArt} from './art-data.mjs';
import {drawSpineAtlas,spineUV} from './art-textures.mjs';
import {DustRenderer,lanternGLSL} from './dust.mjs';
import {ScholarRenderer} from './scholar-motion.mjs';
import {writePlayer,writeTome,characterDetail} from './character-art.mjs';

// One interleaved static mesh per room and one small streaming mesh per frame.
// This keeps per-frame CPU costs independent of the number of books.
const rgba=(hex,alpha=1)=>{let v=hex.replace('#','');if(v.length===8){alpha*=parseInt(v.slice(6),16)/255;v=v.slice(0,6)}return [parseInt(v.slice(0,2),16)/255,parseInt(v.slice(2,4),16)/255,parseInt(v.slice(4,6),16)/255,alpha]};
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function poly(out,ps,col){for(let i=1;i<ps.length-1;i++)for(let p of [ps[0],ps[i],ps[i+1]])out.push(...p,...col);}
function quad(out,p,c){poly(out,p,c)}
export function buildStaticMesh(layout,detail='high'){
 const faces=[...layout.floors,...layout.walls,...layout.ceil,...layout.objects],size=faces.reduce((n,f)=>n+Math.max(0,f.vs.length-2)*21,0)+layout.spines.reduce((n,f)=>n+(detail==='low'?6:detail==='medium'?12:f.book.uid%3===0?42:36)*7,0);
 if(size*4>24*1024*1024)throw Error('Level mesh exceeds the static geometry budget');
 const buffer=new Float32Array(size),out={offset:0,push(...values){buffer.set(values,this.offset);this.offset+=values.length}},wallCount=new Map(),colors=new Map();
 const color=hex=>{if(!colors.has(hex))colors.set(hex,rgba(hex));return colors.get(hex)};
 for(let f of faces){let ps=f.vs;if(f.wall){let seq=(wallCount.get(f.wall)||0)+1;wallCount.set(f.wall,seq);const n=f.wall[0]==='x'?0:2,sign=f.wall.includes('-')?-1:1;ps=ps.map(p=>{let q=p.slice();q[n]-=sign*Math.min(.055,seq*.00012);return q})}// Values above one flag a luminous shade without a wider vertex stride.
   poly(out,ps,f.light?[...color(f.color).slice(0,3),2]:color(f.color));}
 
 for(let f of layout.spines){
   const b=f.book,p=f.vs,art=bookArt(b.uid),gold=color(art.binding.metal);poly(out,p,color(b.color));if(detail==='low')continue;
   const uv=(u,v)=>A(lerp(lerp(p[0],p[1],u),lerp(p[3],p[2],u),v),M(b.normal,.0022));
   for(let v of detail==='medium'?[.76]:[.17,.26,.76,.83])quad(out,[uv(.14,1-v),uv(.86,1-v),uv(.86,1-v-.009),uv(.14,1-v-.009)],gold);
   if(detail==='medium')continue;
   quad(out,[uv(.12,.06),uv(.17,.06),uv(.17,.94),uv(.12,.94)],color(shade(b.color,.66)));if(b.uid%3===0)quad(out,[uv(.83,.06),uv(.86,.06),uv(.86,.94),uv(.83,.94)],color(shade(b.color,.72)));
 }
 if(out.offset!==size)throw Error('Static mesh vertex count mismatch');return buffer;
}
// One shared atlas, one immutable UV batch per scene. No per-spine draw calls.
export function buildSpineArtMesh(layout){
 const mesh=new Float32Array(layout.spines.length*30);let offset=0;
 for(const f of layout.spines){const b=f.book,uv=spineUV(b.uid),ps=f.vs.map(p=>A(p,M(b.normal,.0011)));for(const i of [0,1,2,0,2,3]){mesh.set(ps[i],offset);mesh.set(uv[i],offset+3);offset+=5}}
 return mesh;
}
class StreamMesh{
 constructor(){this.buffer=new Float32Array(4096);this.length=0}
 reset(){this.length=0;return this}
 reserve(count){if(count>this.buffer.length){const next=new Float32Array(Math.max(count,this.buffer.length*2));next.set(this.buffer);this.buffer=next}}
 push(...values){const count=this.length+values.length;this.reserve(count);this.buffer.set(values,this.length);this.length=count}
 pose(vertices,pos,yaw,pivot,pitch){this.reserve(this.length+vertices.length);const C=Math.cos(yaw),S=Math.sin(yaw),R=Math.cos(pitch),T=Math.sin(pitch),b=this.buffer;let j=this.length;for(let i=0;i<vertices.length;i+=7){const x=vertices[i],y=vertices[i+1]-pivot,z=vertices[i+2],yy=y*R-z*T+pivot,zz=y*T+z*R;b[j++]=pos[0]+x*C+zz*S;b[j++]=pos[1]+yy;b[j++]=pos[2]+x*S-zz*C;b[j++]=vertices[i+3];b[j++]=vertices[i+4];b[j++]=vertices[i+5];b[j++]=vertices[i+6]}this.length=j}
 view(){return this.buffer.subarray(0,this.length)}
}
function appendRoute(out,path,col,width,y){for(let i=1;i<path.length;i++){let a=[path[i-1][0],y,path[i-1][2]],b=[path[i][0],y,path[i][2]],d=norm(V(b,a));if(mag(d)<.005)continue;let r=[-d[2]*width,0,d[0]*width];quad(out,[A(a,r),A(b,r),V(b,r),V(a,r)],col)}}
function highlight(out,b,col){let f=b.face;const ps=f.vs.map(p=>A(p,M(b.normal,.008)));poly(out,ps,rgba(col,.90));let uv=(u,v)=>A(lerp(lerp(ps[0],ps[1],u),lerp(ps[3],ps[2],u),v),M(b.normal,.0025));for(let y of [.23,.76])quad(out,[uv(.18,y),uv(.82,y),uv(.82,y+.025),uv(.18,y+.025)],rgba('#243939'));}
function perspective(fov,aspect,n,far){const f=1/Math.tan(fov/2);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+n)/(n-far),-1,0,0,2*far*n/(n-far),0])}
function lookAt(eye,forward){let F=norm(forward),R=norm(cross(F,[0,1,0])),U=cross(R,F);return new Float32Array([R[0],U[0],-F[0],0,R[1],U[1],-F[1],0,R[2],U[2],-F[2],0,-dot(R,eye),-dot(U,eye),dot(F,eye),1])}
function multiply(a,b){let o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o;}
export function cameraFrame(game,view,yaw,pitch,aspect){const a=game.player,forward=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)],head=[a.pos[0],1.66+(game.reduceMotion?0:Math.sin(a.phase*2)*.025*Math.min(1,a.speed/3)),a.pos[2]];let eye=head;if(view==='third'){let h=[Math.sin(yaw),0,-Math.cos(yaw)],d=4.4;while(d>.55&&!game.nav.clearSegment(a.pos,[a.pos[0]-h[0]*d,0,a.pos[2]-h[2]*d]))d-=.23;eye=[a.pos[0]-h[0]*d,2.95+(game.reduceMotion?0:Math.sin(a.phase)*.015*Math.min(1,a.speed/3)),a.pos[2]-h[2]*d];let aim=A(head,M(forward,4.2));return {eye,forward:norm(V(aim,eye)),fov:1.04,aspect}}return {eye,forward,fov:1.04,aspect};}
export function cameraRay(cam,x,y){const F=norm(cam.forward),R=norm(cross(F,[0,1,0])),U=cross(R,F),k=Math.tan(cam.fov/2);return norm(A(F,A(M(R,x*k*cam.aspect),M(U,y*k))));}
// Broad-phase rack bounds avoid scanning every spine in large layouts.
function rayRack(origin,dir,b,maxDistance){
 let lo=.04,hi=maxDistance;
 for(const [axis,min,max] of [[0,b[0]-.15,b[1]+.15],[1,-.15,(b[4]??7)+.15],[2,b[2]-.15,b[3]+.15]]){
   const d=dir[axis],p=origin[axis];
   if(Math.abs(d)<1e-8){if(p<min||p>max)return false}
   else{const a=(min-p)/d,c=(max-p)/d;lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));if(lo>hi)return false}
 }
 return true;
}
export function rayBook(layout,origin,dir){
 let nearest=null,dist=Infinity;
 const inspect=b=>{const f=b.face,den=dot(b.normal,dir);if(den>=-.0001)return;const t=dot(b.normal,V(f.vs[0],origin))/den;if(t<.04||t>=dist)return;const p=A(origin,M(dir,t)),a=f.vs[0],c=f.vs[2],axis=Math.abs(b.normal[0])>.5?2:0;if(p[axis]<Math.min(a[axis],c[axis])||p[axis]>Math.max(a[axis],c[axis])||p[1]<a[1]||p[1]>c[1])return;dist=t;nearest=b};
 if(layout.booksByRack){for(let ri=0;ri<layout.booksByRack.length;ri++)if(rayRack(origin,dir,layout.obstacles[ri],dist))for(const b of layout.booksByRack[ri])inspect(b)}
 else for(const f of layout.spines)inspect(f.book);
 if(!nearest)return null;
 // A closer solid rack hides spines behind it. The owning rack may intersect the front plane.
 for(let i=0;i<layout.obstacles.length;i++){if(i===nearest.ri)continue;const b=layout.obstacles[i];let lo=.04,hi=dist-.12;for(let [axis,mn,mx] of [[0,b[0],b[1]],[2,b[2],b[3]]]){if(Math.abs(dir[axis])<1e-6){if(origin[axis]<mn||origin[axis]>mx){hi=-1;break}}else{let a=(mn-origin[axis])/dir[axis],c=(mx-origin[axis])/dir[axis];lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c))}}if(hi>=lo&&lo<dist-.12&&origin[1]+lo*dir[1]<(b[4]??6.3))return null;}return {book:nearest,distance:dist};}
const VS=`attribute vec3 a_pos;attribute vec4 a_color;uniform mat4 u_view;varying vec4 v_color;varying vec3 v_world;void main(){v_world=a_pos;v_color=a_color;gl_Position=u_view*vec4(a_pos,1.0);}`;
const roomLight=`
uniform vec3 u_eye;
uniform vec3 u_sky;
uniform vec3 u_ambient;
uniform vec3 u_rows;
uniform vec3 u_shades;
uniform float u_time;
uniform float u_lantern;
varying vec3 v_world;
${lanternGLSL}
vec3 illuminate(vec3 pigment,float emissive){
  float dist=length(v_world-u_eye);
  float light=lanternLight(dist);
  // Evaluate the nearest hanging lamp, including the twin rows in Paris.
  float i=clamp(floor((v_world.z-u_rows.x)/u_rows.y+.5),0.,u_rows.z);
  vec2 d=vec2(abs(v_world.x)-u_shades.x,v_world.z-u_rows.x-i*u_rows.y);
  float height=abs(u_shades.y-v_world.y);
  float pool=u_shades.z/(1.+.18*dot(d,d)+.019*height*height);
  vec3 dim=mix(vec3(.42,.44,.53),vec3(.59,.59,.65),clamp(v_world.y/7.,0.,1.));
  vec3 c=pigment*(dim*u_ambient+vec3(.99,.88,.71)*light+vec3(1.,.61,.26)*pool);
  c+=vec3(.08,.045,.014)*light;
  c=mix(c,pigment,emissive);
  return mix(c,u_sky,smoothstep(18.,65.,dist)*.46);
}`;
const FS=`precision mediump float;
varying vec4 v_color;
uniform float u_emissive;
${roomLight}
void main(){
  vec3 lit=illuminate(v_color.rgb,u_emissive);
  if(v_color.a>1.5)lit=v_color.rgb*(1.+.6*u_shades.z);
  gl_FragColor=vec4(lit,min(1.,v_color.a));
}`;
const TVS=`attribute vec3 a_pos;attribute vec2 a_uv;uniform mat4 u_view;varying vec2 v_uv;varying vec3 v_world;void main(){v_uv=a_uv;v_world=a_pos;gl_Position=u_view*vec4(a_pos,1.0);}`;
const TFS=`precision mediump float;
uniform sampler2D u_texture;
uniform float u_lit;
varying vec2 v_uv;
${roomLight}
void main(){
  vec4 tex=texture2D(u_texture,v_uv);
  gl_FragColor=vec4(mix(tex.rgb,illuminate(tex.rgb,0.),u_lit),tex.a);
}`;
function compile(gl,vs,fs){const shader=(type,source)=>{let s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error('Shader compilation failed: '+msg)}return s};const v=shader(gl.VERTEX_SHADER,vs),f=shader(gl.FRAGMENT_SHADER,fs),p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.bindAttribLocation(p,0,'a_pos');gl.bindAttribLocation(p,1,vs.includes('a_uv')?'a_uv':'a_color');gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Graphics program failed');return p;}
export class Renderer{
  constructor(canvas,profile=PROFILES.balanced){this.canvas=canvas;this.profile=profile;const gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:false,powerPreference:'default'});if(!gl)throw Error('WebGL is unavailable. Enable hardware acceleration or try a current browser.');this.gl=gl;this.program=compile(gl,VS,FS);this.textProgram=compile(gl,TVS,TFS);this.scholars=new ScholarRenderer(gl,compile);this.dust=new DustRenderer(gl,compile);this.daylight=new DaylightRenderer(gl,compile);this.staticBuffer=gl.createBuffer();this.dynamicBuffer=gl.createBuffer();this.markerBuffer=gl.createBuffer();this.dynamicMesh=new StreamMesh();this.maxDimension=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)||4096,...(gl.getParameter(gl.MAX_VIEWPORT_DIMS)||[4096,4096]));this.routeBuffer=gl.createBuffer();this.signBuffer=gl.createBuffer();this.signTexture=gl.createTexture();this.spineBuffer=gl.createBuffer();this.spineTexture=null;this.spineCount=0;this.quality=profile.initialScale;this.rect=null;this.resizeObserver=typeof ResizeObserver==="function"?new ResizeObserver(entries=>{this.rect=entries[0].contentRect}):null;this.resizeObserver?.observe(canvas);this.cam=null;this.last=null;gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);this.locations={};for(let k of ['a_pos','a_color','u_view','u_eye','u_sky','u_ambient','u_rows','u_shades','u_time','u_lantern','u_emissive'])this.locations[k]=k.startsWith('a_')?gl.getAttribLocation(this.program,k):gl.getUniformLocation(this.program,k);this.texLoc={};for(let k of ['a_pos','a_uv','u_view','u_texture','u_eye','u_sky','u_ambient','u_rows','u_shades','u_time','u_lantern','u_lit'])this.texLoc[k]=k.startsWith('a_')?gl.getAttribLocation(this.textProgram,k):gl.getUniformLocation(this.textProgram,k);}
  resetScene(){this.last=null;this.cam=null;this.mat=null;this.routeKey=null;this.markerKey=null;this.routeCount=0;this.markerCount=0}
  setProfile(profile){if(this.profile.detail!==profile.detail)this.scholars.clear();this.profile=profile;this.quality=profile.initialScale;this.last=null}
  upload(level,layout,mesh=null){let gl=this.gl;mesh??=buildStaticMesh(layout,this.profile.detail);gl.bindBuffer(gl.ARRAY_BUFFER,this.staticBuffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);this.staticCount=mesh.length/7;this.daylight.load(level,layout,this.profile.detail);
    const lamps=pendantRows(level);
    this.rows=[lamps.first,lamps.spacing,lamps.lastIndex];
    this.shades=[lamps.side,lamps.y,0];
    this.signs(level);this.spineArt(layout);this.resetScene();}
  spineArt(layout){const gl=this.gl;this.spineCount=0;
    if(this.profile.detail==='low'){if(this.spineTexture){gl.deleteTexture(this.spineTexture);this.spineTexture=null}gl.bindBuffer(gl.ARRAY_BUFFER,this.spineBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(0),gl.STATIC_DRAW);return}
    if(!this.spineTexture){const atlas=document.createElement('canvas');if(!drawSpineAtlas(atlas))return;this.spineTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.spineTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);for(const [p,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,p,v)}
    const mesh=buildSpineArtMesh(layout);gl.bindBuffer(gl.ARRAY_BUFFER,this.spineBuffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);this.spineCount=mesh.length/5;
  }
  roomUniforms(loc){
    const gl=this.gl,sun=this.daylight.field.sun;
    this.shades[2]=.12+.87*Math.max(0,1-sun.ambient[0]);
    gl.uniform3fv(loc.u_ambient,sun.ambient);
    gl.uniform3fv(loc.u_rows,this.rows);
    gl.uniform3fv(loc.u_shades,this.shades);
  }
  textured(buffer,texture,count,mat,camera,sky,age,lantern,lit){const gl=this.gl,t=this.texLoc;gl.useProgram(this.textProgram);gl.uniformMatrix4fv(t.u_view,false,mat);gl.uniform3fv(t.u_eye,camera.eye);gl.uniform3fv(t.u_sky,sky.slice(0,3));this.roomUniforms(t);gl.uniform1f(t.u_time,age);gl.uniform1f(t.u_lantern,lantern?1:0);gl.uniform1f(t.u_lit,lit?1:0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(t.u_texture,0);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(t.a_pos);gl.enableVertexAttribArray(t.a_uv);gl.vertexAttribPointer(t.a_pos,3,gl.FLOAT,false,20,0);gl.vertexAttribPointer(t.a_uv,2,gl.FLOAT,false,20,12);gl.drawArrays(gl.TRIANGLES,0,count)
  }
  signs(level){const gl=this.gl,atlas=document.createElement('canvas');atlas.width=512;atlas.height=level.racks.length>14?1024:512;const cx=atlas.getContext('2d');const cells=level.racks.length,cellH=Math.floor(atlas.height/cells),verts=[];cx.fillStyle='#192624';cx.fillRect(0,0,512,atlas.height);for(let i=0;i<cells;i++){let y=i*cellH;cx.fillStyle='#e2d2ad';cx.fillRect(4,y+3,504,cellH-6);cx.fillStyle='#263a37';cx.font='bold 23px sans-serif';cx.fillText(stackCode(i),13,y+25);cx.font='bold 14px sans-serif';cx.fillText(stackName(i).toUpperCase(),155,y+24);const r=level.racks[i],axis=r.axis==='x'?0:2,normalAxis=axis===0?2:0;for(let side of [-1,1]){let center=[r.x,2.65,r.z];center[normalAxis]+=side*.76;let ps=[center.slice(),center.slice(),center.slice(),center.slice()];const w=Math.min(r.L-.25,1.56),h=.28,order=side*(axis===0?1:-1);ps[0][axis]-=w/2*order;ps[1][axis]+=w/2*order;ps[2][axis]+=w/2*order;ps[3][axis]-=w/2*order;ps[0][1]-=h/2;ps[1][1]-=h/2;ps[2][1]+=h/2;ps[3][1]+=h/2;let uv=[[0,(y+cellH)/atlas.height],[1,(y+cellH)/atlas.height],[1,y/atlas.height],[0,y/atlas.height]];for(let j of [0,1,2,0,2,3])verts.push(...ps[j],...uv[j]);}}gl.bindTexture(gl.TEXTURE_2D,this.signTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.bindBuffer(gl.ARRAY_BUFFER,this.signBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STATIC_DRAW);this.signCount=verts.length/5;}
  bind(buffer){const gl=this.gl,p=this.locations;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(p.a_pos);gl.enableVertexAttribArray(p.a_color);gl.vertexAttribPointer(p.a_pos,3,gl.FLOAT,false,28,0);gl.vertexAttribPointer(p.a_color,4,gl.FLOAT,false,28,12);}
  batch(buffer,data){const gl=this.gl;this.bind(buffer);gl.bufferData(gl.ARRAY_BUFFER,data instanceof Float32Array?data:new Float32Array(data),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,data.length/7)}
  render(game,view,yaw,pitch,dt,lantern=true,hour=8.5){const gl=this.gl,c=this.canvas,rect=this.rect||c.getBoundingClientRect(),[w,h]=renderSize(rect.width,rect.height,window.devicePixelRatio||1,this.profile,this.quality,this.maxDimension);if(c.width!==w||c.height!==h){c.width=w;c.height=h}gl.viewport(0,0,w,h);let camera=cameraFrame(game,view,yaw,pitch,w/h);if(this.last&&view==='third'){const f=1-Math.exp(-dt*13),eye=lerp(this.last.eye,camera.eye,f);if(game.nav.clearSegment(game.player.pos,[eye[0],0,eye[2]]))camera.eye=eye;camera.forward=norm(lerp(this.last.forward,camera.forward,f));}this.last={eye:camera.eye.slice(),forward:camera.forward.slice()};this.cam=camera;let mat=multiply(perspective(camera.fov,w/h,.085,95),lookAt(camera.eye,camera.forward));this.mat=mat;
    const sun=this.daylight.update(hour);
    const sky=rgba(game.level.sky);
    for(let i=0;i<3;i++)sky[i]*=sun.ambient[i];
    gl.clearColor(...sky);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);let p=this.locations;gl.uniformMatrix4fv(p.u_view,false,mat);gl.uniform3fv(p.u_eye,camera.eye);gl.uniform3fv(p.u_sky,sky.slice(0,3));this.roomUniforms(p);const lightTime=game.reduceMotion?0:game.age;gl.uniform1f(p.u_time,lightTime);gl.uniform1f(p.u_lantern,lantern?1:0);gl.uniform1f(p.u_emissive,0);this.bind(this.staticBuffer);gl.drawArrays(gl.TRIANGLES,0,this.staticCount);
    if(this.spineCount){this.textured(this.spineBuffer,this.spineTexture,this.spineCount,mat,camera,sky,lightTime,lantern,true);gl.useProgram(this.program)}
    this.daylight.panes(mat);
    gl.useProgram(this.program);
    const markerKey=[game.hops,game.selected,game.returning,game.assignments.slots.size].join(':');
    if(markerKey!==this.markerKey){this.markerKey=markerKey;const marker=[];for(const [i,b] of game.markers()){const color=i===game.selected?game.level.accent:game.visitedSet.has(i)?'#ffbb69':'#bfa3f1';highlight(marker,b,color)}this.bind(this.markerBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(marker),gl.DYNAMIC_DRAW);this.markerCount=marker.length/7}
    if(this.markerCount){this.bind(this.markerBuffer);gl.drawArrays(gl.TRIANGLES,0,this.markerCount)}
    const dynamic=this.dynamicMesh.reset(),detail=this.profile.detail,dist=a=>Math.hypot(a.pos[0]-camera.eye[0],a.pos[2]-camera.eye[2]);
    this.scholars.begin(mat,camera.eye,sky,lantern?1+.1*Math.sin(lightTime*1.7):0,sun);
    for(const n of game.npcs){
      const d=dist(n);
      if(d<this.profile.npcDistance){
        const light=scholarLight(n.pos,this.daylight.field);
        this.scholars.draw(n,characterDetail(detail,d),game.age,game.reduceMotion,sun.tint.map(c=>c*light));
      }
    }
    this.scholars.end();gl.useProgram(this.program);
    if(view==='third')writePlayer(dynamic,game.player,detail,game.reduceMotion);
    for(const b of game.looseBooks)if(!b.falling){const pos=[b.x,b.y,b.z],d=dist({pos});if(d<this.profile.npcDistance)writeTome(dynamic,{id:b.id,pos,rot:0},characterDetail(detail,d))}
    for(const b of game.falling)if(dist(b)<this.profile.npcDistance)writeTome(dynamic,b,characterDetail(detail,dist(b)));
    this.batch(this.dynamicBuffer,dynamic.view());
    // Route and history are emissive, thin ground-plane overlays with depth testing.
    gl.depthMask(false);gl.uniform1f(p.u_emissive,1);const key=[game.seed,game.hops,game.history.length,game.traceRevision,game.selected,game.routeOn,game.routeOn?game.nav.nearest(game.player.pos):0].join(':');if(key!==this.routeKey){this.routeKey=key;const route=[];for(let hst of game.history)appendRoute(route,hst,rgba('#ffbc65',.47),.045,.039);appendRoute(route,game.trace,rgba('#ffbc65',.28),.035,.04);if(game.routeOn&&game.selected!==null){let path=game.route();appendRoute(route,path,rgba(game.level.accent,.17),.25,.042);appendRoute(route,path,rgba(game.level.accent,.42),.11,.043);appendRoute(route,path,rgba(game.level.accent,.96),.037,.044);for(let i=1;i<path.length;i++){let a=path[i-1],b=path[i],d=norm(V(b,a)),L=mag(V(b,a));for(let v=.8;v<L-.1;v+=2.2){let o=A(a,M(d,v));o[1]=.046;let side=[-d[2]*.13,0,d[0]*.13];poly(route,[A(o,M(d,.20)),A(V(o,M(d,.10)),side),V(V(o,M(d,.10)),side)],rgba(game.level.accent,.93));}}}this.bind(this.routeBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(route),gl.DYNAMIC_DRAW);this.routeCount=route.length/7;}this.bind(this.routeBuffer);if(this.routeCount)gl.drawArrays(gl.TRIANGLES,0,this.routeCount);gl.depthMask(true);
    this.textured(this.signBuffer,this.signTexture,this.signCount,mat,camera,sky,lightTime,lantern,false);
    this.daylight.draw(mat,camera.eye,game,h);
    if(game.dust!==false)this.dust.draw(game,detail,mat,camera.eye,lantern,h);
  }
  project(p){if(!this.mat)return null;let m=this.mat,v=[...p,1],o=[0,0,0,0];for(let r=0;r<4;r++)for(let c=0;c<4;c++)o[r]+=m[c*4+r]*v[c];if(o[3]<=0)return null;const x=o[0]/o[3],y=o[1]/o[3];return Math.abs(x)>1||Math.abs(y)>1?null:[(x+1)*50,(1-y)*50]}
  pick(game,x,y){if(!this.cam)return null;let dir=cameraRay(this.cam,x,y),origin=this.cam.eye,book=rayBook(game.layout,origin,dir),closest=book?book.distance:Infinity,npc=null;for(let n of game.npcs){let p=V([n.pos[0],.95,n.pos[2]],origin),t=dot(p,dir);if(t>0&&t<closest&&mag(V(p,M(dir,t)))<.7){npc=n;closest=t}}return npc?{npc}:book?{...book,book:game.bookAtUid(book.book.uid)}:null;}
  destroy(){this.daylight.destroy();this.dust.destroy();this.scholars.destroy();this.resizeObserver?.disconnect();let gl=this.gl;for(let b of [this.staticBuffer,this.dynamicBuffer,this.markerBuffer,this.routeBuffer,this.signBuffer,this.spineBuffer])gl.deleteBuffer(b);gl.deleteTexture(this.signTexture);if(this.spineTexture)gl.deleteTexture(this.spineTexture);gl.deleteProgram(this.program);gl.deleteProgram(this.textProgram)}
}
