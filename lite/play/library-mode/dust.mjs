import {rng,pendantRows} from './levels.mjs';
import {spellLight} from './scholar-motion.mjs';

// The same warm light, distance falloff and flicker are used by solid
// geometry, leather spines and individual particles in the air.
export const lanternGLSL=`
float lanternLight(float dist){
  return u_lantern*(.6+.07*sin(u_time*1.7))/(1.+.15*dist*dist);
}
`;

export const DUST_COUNTS=Object.freeze({low:480,medium:1280,high:2304});

// One immutable buffer per WebGL context. A smaller profile uses a prefix
// of the same scattered points. Keep this RNG independent of paper placement.
export function dustSeeds(){
  const random=rng(0xd057),data=new Float32Array(DUST_COUNTS.high*7);
  for(let i=0;i<data.length;i++)data[i]=random();
  return data;
}

const vertex=`
attribute vec3 a_pos;
attribute vec4 a_color;
uniform mat4 u_view;
uniform vec3 u_eye;
uniform vec3 u_lamps;
uniform vec3 u_room;
uniform vec3 u_mira;
uniform vec3 u_theo;
uniform vec3 u_sofia;
uniform vec3 u_spell;
uniform float u_time;
uniform float u_lantern;
uniform float u_scale;
varying lowp vec4 v_light;
${lanternGLSL}
float charm(vec3 p,vec3 actor){
  vec3 d=p-actor-vec3(0.,1.26,0.);
  return 1.-smoothstep(.035,.78,dot(d,d));
}
void main(){
  float phase=a_color.x*6.283185;
  float drift=u_time*(.24+.23*a_color.y)+phase;
  // Wrap a world-aligned volume only beyond the visible radius. Walking
  // through a cloud leaves it behind. Turning the camera never moves it.
  vec3 p=a_pos*vec3(14.,6.,14.);
  p.xz+=vec2(.12*sin(drift),.16*cos(.61*drift+phase));
  p.xz=u_eye.xz+mod(p.xz-u_eye.xz+7.,14.)-7.;
  p.y=.12+mod(p.y-u_time*(.018+.032*a_color.z)+.058*sin(drift),6.);
  float dist=length(p-u_eye);
  float fade=smoothstep(.35,1.18,dist)*(1.-smoothstep(4.,6.95,dist));
  fade*=smoothstep(.12,.46,p.y)*(1.-smoothstep(5.5,6.12,p.y));
  // Match the exact single or double rows of pendant shades in the room.
  float z=u_lamps.x+u_lamps.y*clamp(floor((p.z-u_lamps.x)/u_lamps.y+.5),0.,u_lamps.z);
  vec2 offset=vec2(abs(p.x)-u_room.x,p.z-z);
  float pool=(1.-smoothstep(.2,2.4,length(offset)))*smoothstep(.0,u_room.y,p.y);
  float lamp=lanternLight(dist);
  vec3 spark=u_spell*vec3(charm(p,u_mira),charm(p,u_theo),charm(p,u_sofia));
  vec3 tint=vec3(.69,.78,.94)+vec3(1.,.32,-.54)*(lamp+pool)
    +vec3(1.,.08,.02)*spark.x+vec3(.07,.6,1.)*spark.y+vec3(.04,1.,.43)*spark.z;
  float energy=.14+1.62*lamp+.68*pool+.63*dot(spark,vec3(1.));
  float glint=.85+.15*sin(drift*2.35+phase);
  float alpha=fade*min(.86,energy)*glint*(.56+.44*a_color.w);
  v_light=vec4(clamp(tint,0.,1.),alpha);
  gl_PointSize=clamp(u_scale*(1.55+2.55*a_color.w)*sqrt(3./max(1.,dist)),1.2,5.);
  gl_Position=u_view*vec4(p,1.);
}`;

const fragment=`
precision mediump float;
varying lowp vec4 v_light;
void main(){
  vec2 q=gl_PointCoord*2.-1.;
  float soft=max(0.,1.-dot(q,q));
  gl_FragColor=vec4(v_light.rgb,v_light.a*soft*(.42+.58*soft));
}`;

export class DustRenderer{
  constructor(gl,compile){
    this.gl=gl;
    this.program=compile(gl,vertex,fragment);
    this.buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,dustSeeds(),gl.STATIC_DRAW);
    this.loc={};
    for(const key of ['view','eye','lamps','room','mira','theo','sofia','spell','time','lantern','scale']){
      this.loc[key]=gl.getUniformLocation(this.program,'u_'+key);
    }
    this.flash=new Float32Array(3);
  }
  draw(game,detail,mat,eye,lantern,height){
    const {gl,loc,flash}=this,{npcs,level,reduceMotion}=game;
    if(level!==this.level){
      this.level=level;
      const {first,spacing,lastIndex,side,y}=pendantRows(level);
      this.lamps=[first,spacing,lastIndex];
      this.room=[side,y,0];
    }
    const age=reduceMotion?0:game.age;
    for(let i=0;i<3;i++)flash[i]=spellLight(npcs[i],age,reduceMotion);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(loc.view,false,mat);
    gl.uniform3fv(loc.eye,eye);
    gl.uniform3fv(loc.lamps,this.lamps);
    gl.uniform3fv(loc.room,this.room);
    gl.uniform3fv(loc.mira,npcs[0].pos);
    gl.uniform3fv(loc.theo,npcs[1].pos);
    gl.uniform3fv(loc.sofia,npcs[2].pos);
    gl.uniform3fv(loc.spell,flash);
    gl.uniform1f(loc.time,age);
    gl.uniform1f(loc.lantern,lantern?1:0);
    gl.uniform1f(loc.scale,Math.max(.82,height/870));
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    // compile() binds position and per-point variation at locations 0 and 1.
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);
    gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);
    // Test against all opaque objects and signs without updating depth.
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS,0,DUST_COUNTS[detail]);
    gl.depthMask(true);
  }
  destroy(){
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteProgram(this.program);
  }
}
