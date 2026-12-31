import {buildScholar,JOINTS,STRIDE} from './scholars.mjs';

const {sin,cos,min,max,PI}=Math;
// Write a pivoted transform directly into the palette. All translations and
// rotations are relative to the parent in the original, unposed model space.
function joint(p,id,parent,x,y,z,rx=0,ry=0,rz=0,dx=0,dy=0,dz=0,sy=1){
  const i=id*16,j=parent*16,A=cos(rx),B=sin(rx),C=cos(ry),D=sin(ry),E=cos(rz),F=sin(rz);
  for(let k=0;k<3;k++){
    const u=p[j+k],v=p[j+4+k],w=p[j+8+k];
    const a=u*C-w*D,b=u*D+w*C,c=v*A+b*B,d=b*A-v*B;
    p[i+k]=a*E+c*F;p[i+4+k]=(c*E-a*F)*sy;p[i+8+k]=d;
    p[i+12+k]=p[j+12+k]+u*(x+dx)+v*(y+dy)+w*(z+dz)-p[i+k]*x-p[i+4+k]*y-d*z;
  }
  p[i+15]=1;
}
export function poseScholar(p,actor,time,reduced=false){
  const {pos,yaw,role,phase}=actor,root=14*16;
  const stride=min(1,max(0,actor.speed)/1.35),step=sin(phase)*stride;
  const t=time+role*1.73,idle=reduced?0:1-stride;
  const breath=idle*sin(t*2.15),clock=time-(actor.hintAt??-10);
  const nod=reduced||clock<0||clock>.83?0:sin(clock*PI/.83)**2;
  const sway=reduced?0:step*.023;
  const blink=reduced?0:max(0,1-Math.abs((t+1.23)%(4.1+role*.45)-.104)/.104);
  p[root]=cos(yaw);p[root+2]=sin(yaw);p[root+5]=1;
  p[root+8]=sin(yaw);p[root+10]=-cos(yaw);p[root+12]=pos[0];p[root+14]=pos[2];p[root+15]=1;
  joint(p,0,14,0,.91,0,.012*breath,-step*.075,sway,0,.005*breath+(reduced?0:.012*stride*cos(2*phase)),0);
  joint(p,1,0,0,1.411,0,.019*breath+.145*nod,.093*idle*sin(t*1.03)+.046*step,-sway+.024*idle*sin(t*1.67));
  joint(p,2,1,0,1.575,0,0,0,0,0,0,0,1-.966*blink);
  joint(p,3,0,0,.909,0,.018*breath-.047*stride*sin(phase*2-.45),.112*step,-sway*.89);
  for(let i=0;i<2;i++){
    const a=i?1:-1,arm=4+i*2,leg=8+i*2,carry=!i&&role!==0;
    const wave=a*step,lift=max(0,a*cos(phase))*stride;
    joint(p,arm,0,a*.218,1.276,0,carry?.008*breath:.32*wave+.022*breath,0,carry?0:a*.017*breath);
    joint(p,arm+1,arm,a*.269,1.044,.021,carry?0:-.12*max(0,-wave)-.027*breath);
    joint(p,leg,14,a*.1,.762,0,-wave*.341-.135*lift,0,0,0,.052*lift-.036*wave*wave);
    joint(p,leg+1,leg,a*.1,.423,0,.43*lift);
    joint(p,12+i,leg+1,a*.1,.119,0,wave*.33-.225*lift);
  }
  return p;
}

const vertex=`
attribute vec3 a_pos;
attribute vec3 a_color;
attribute vec3 a_normal;
attribute vec4 a_skin;
uniform mat4 u_view;
uniform float u_step;
uniform mat4 u_pose[${JOINTS}];
varying vec3 v_world;
varying vec3 v_normal;
varying vec4 v_paint;
void main(){
  mat4 skin=u_pose[int(a_skin.x)]*(1.0-a_skin.z)+u_pose[int(a_skin.y)]*a_skin.z;
  vec3 local=a_pos;
  // Ease the front fold over the advancing knee. Opposite pleats trail it.
  if(a_skin.y==3.0){
    float support=clamp(.65+sign(u_step)*local.x*2.7,.32,1.0);
    float press=abs(u_step)*a_skin.z*smoothstep(-.03,.115,local.z);
    local.z+=press*(.076+.07*support);
  }
  vec4 point=skin*vec4(local,1.0);
  v_world=point.xyz;
  v_normal=mat3(skin)*a_normal;
  v_paint=vec4(a_color,a_skin.w);
  gl_Position=u_view*point;
}`;

const fragment=`
precision mediump float;
uniform vec3 u_eye;
uniform vec3 u_sky;
uniform float u_lantern;
varying vec3 v_world;
varying vec3 v_normal;
varying vec4 v_paint;
void main(){
  if(v_paint.a<0.0){gl_FragColor=vec4(v_paint.rgb,-1.0-v_paint.a);return;}
  vec3 normal=normalize(v_normal);
  vec3 eye=normalize(u_eye-v_world);
  float distanceToEye=length(u_eye-v_world);
  vec3 key=normalize(eye*.68+vec3(-.57,.82,.16));
  float lit=dot(normal,key);
  float diffuse=.64+.36*smoothstep(-.28,.34,lit)+.23*max(0.0,lit);
  float lamp=u_lantern/(1.0+.15*distanceToEye*distanceToEye);
  float rim=1.0-clamp(dot(eye,normal),0.0,1.0);
  float spec=pow(max(0.0,dot(normal,normalize(eye+key))),18.0);
  vec3 base=v_paint.rgb*vec3(.99,.97,1.01)*diffuse;
  base+=vec3(.18,.128,.071)*lamp*(.25+.75*max(0.0,dot(normal,eye)));
  base+=vec3(.37,.27,.15)*rim*rim*max(.0,normal.y*.7+normal.x*.4+.24);
  base+=vec3(.65,.53,.31)*spec*(.055+v_paint.a);
  gl_FragColor=vec4(mix(base,u_sky,smoothstep(18.0,65.0,distanceToEye)*.46),1.0);
}`;

// Immutable GPU geometry per role/quality. Only a small joint palette changes
// during play. The game has three roles and three quality levels.
export class ScholarRenderer{
  constructor(gl,compile){
    this.gl=gl;this.cache=new Map();this.pose=new Float32Array(JOINTS*16);
    this.program=compile(gl,vertex,fragment);
    this.attributes=['a_pos','a_normal','a_color','a_skin'].map(k=>gl.getAttribLocation(this.program,k));
    this.loc={};
    for(const k of ['u_view','u_eye','u_sky','u_lantern','u_step','u_pose[0]'])this.loc[k]=gl.getUniformLocation(this.program,k);
  }
  mesh(role,detail){
    const key=role+':'+detail;
    if(!this.cache.has(key)){
      const gl=this.gl,{vertices,indices}=buildScholar(role,detail);
      const positions=gl.createBuffer(),elements=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,positions);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
      this.cache.set(key,{positions,elements,count:indices.length});
    }
    return this.cache.get(key);
  }
  begin(mat,eye,sky,lamp){
    const gl=this.gl,l=this.loc;
    gl.useProgram(this.program);gl.uniformMatrix4fv(l.u_view,false,mat);
    gl.uniform3fv(l.u_eye,eye);gl.uniform3fv(l.u_sky,sky.slice(0,3));gl.uniform1f(l.u_lantern,lamp);
    for(const a of this.attributes)gl.enableVertexAttribArray(a);
  }
  draw(actor,detail,time,reduced){
    const gl=this.gl,m=this.mesh(actor.role,detail);
    gl.bindBuffer(gl.ARRAY_BUFFER,m.positions);
    for(let i=0;i<4;i++)gl.vertexAttribPointer(this.attributes[i],i===3?4:3,gl.FLOAT,false,STRIDE*4,i*12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.elements);
    gl.uniform1f(this.loc.u_step,sin(actor.phase)*min(1,max(0,actor.speed)/1.35));
    gl.uniformMatrix4fv(this.loc['u_pose[0]'],false,poseScholar(this.pose,actor,time,reduced));
    gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0);
  }
  end(){
    for(const a of this.attributes)this.gl.disableVertexAttribArray(a);
    this.gl.bindBuffer(this.gl.ELEMENT_ARRAY_BUFFER,null);
  }
  clear(){
    for(const m of this.cache.values()){this.gl.deleteBuffer(m.positions);this.gl.deleteBuffer(m.elements)}
    this.cache.clear();
  }
  destroy(){this.clear();this.gl.deleteProgram(this.program)}
}
