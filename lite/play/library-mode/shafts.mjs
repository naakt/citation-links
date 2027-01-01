import {daylight,windowBays,throughArch,paneColor,panePoint,PANE_COLORS,traceLight,GLASS_WIDTH} from './daylight.mjs';
import {glassMesh,paintGlass} from './glass.mjs';
import {rng} from './levels.mjs';

// Each sample of a window emits a narrow shaft. Integrate the scattered
// light across its projected width with a soft kernel. The samples share
// one additive draw. Depth testing hides the portions behind geometry.
const beamVertex=`
attribute vec3 a_pos;
attribute vec4 a_color;
uniform mat4 u_view;
uniform vec3 u_eye;
uniform vec3 u_direction;
varying vec3 v_color;
varying float v_side;
void main(){
  vec3 axis=cross(u_direction,u_eye-a_pos);
  vec3 offset=axis/max(length(axis),.0001);
  gl_Position=u_view*vec4(a_pos+offset*a_color.w,1.);
  v_color=a_color.rgb;
  v_side=sign(a_color.w);
}`;
const beamFragment=`
precision mediump float;
varying vec3 v_color;
varying float v_side;
void main(){
  float kernel=max(0.,1.-v_side*v_side);
  gl_FragColor=vec4(v_color*kernel*kernel*kernel,1.);
}`;

// Illuminate a sparse second set of grains high in the room. Sample the
// unobstructed part of each beam so sunlight cannot light a shaded aisle.
const moteVertex=`
attribute vec3 a_pos;
attribute vec4 a_color;
uniform mat4 u_view;
uniform vec3 u_eye;
uniform vec3 u_direction;
uniform float u_age;
uniform float u_scale;
varying vec4 v_light;
void main(){
  float phase=fract(dot(a_pos,vec3(3.21,17.42,8.68)));
  float t=fract(phase+u_age*(.003+.004*phase));
  vec3 p=a_pos+u_direction*a_color.a*t;
  float cycle=phase*31.4+u_age*(.46+.2*phase);
  p+=vec3(.16*cos(cycle),.18*sin(.77*cycle),.14*cos(.7*cycle));
  float d=distance(p,u_eye);
  float fade=smoothstep(0.,.09,min(t,1.-t))*smoothstep(.42,1.3,d)*(1.-smoothstep(10.,23.,d));
  gl_Position=u_view*vec4(p,1.);
  gl_PointSize=clamp(u_scale*(2.5+2.35*phase)*sqrt(6./max(d,.4)),1.2,5.5);
  v_light=vec4(a_color.rgb,fade*(.63+.36*sin(cycle)));
}`;
const moteFragment=`
precision mediump float;
varying vec4 v_light;
void main(){
  vec2 q=gl_PointCoord*2.-1.;
  float soft=max(0.,1.-dot(q,q));
  gl_FragColor=vec4(v_light.rgb*v_light.a*soft*soft,1.);
}`;

const glassVertex=`
attribute vec3 a_pos;
attribute vec2 a_uv;
uniform mat4 u_view;
varying vec2 v_uv;
void main(){v_uv=a_uv;gl_Position=u_view*vec4(a_pos,1.);}`;
const glassFragment=`
precision mediump float;
uniform sampler2D u_texture;
uniform vec3 u_tint;
varying vec2 v_uv;
void main(){
  vec4 art=texture2D(u_texture,v_uv);
  if(art.a<.45)discard;
  gl_FragColor=vec4(art.rgb*u_tint,1.);
}`;

const budgets={low:5,medium:8,high:11};
const corners=[0,1,2,0,2,3];
const ends=[0,0,1,0,1,1],sides=[-1,1,1,-1,1,-1];

// Reuse the storage across clock updates. A room has at most two sun-facing
// walls. The widest supported floor plan has ten bays on either wall.
export class LightField{
  constructor(level,obstacles,detail){
    this.level=level;
    this.bays=windowBays(level);
    this.boxes=obstacles.map((b,i)=>{
      const [x0,x1,z0,z1,h]=b;
      // Use the physical table surface instead of the walking clearances.
      return [x0,x1,z0,z1,i>=level.racks.length&&i<level.racks.length+level.tables.length?1.02:h];
    });
    this.cols=budgets[detail];
    this.rows=this.cols*2;
    const capacity=this.bays.length/2*this.cols*this.rows;
    this.beams=new Float32Array(capacity*6*7);
    this.motes=new Float32Array(capacity*14);
    this.patches=new Float32Array(capacity*6*5);
    this.step=null;
  }

  update(hour){
    // Rebuild only as the sun moves, never on a camera turn.
    const step=Math.round(hour*180);
    if(this.step===step)return false;
    this.step=step;
    const sun=this.sun=daylight(step/180);
    const dir=sun.direction,random=rng(4043);
    const {cols,rows,beams,motes,patches,level,boxes}=this;
    let b=0,m=0,p=0;
    for(const bay of this.bays){
      const incidence=-dir[bay.axis]*bay.side;
      if(incidence<.045||sun.power===0)continue;
      const weight=sun.power*Math.pow(incidence,.84);
      const width=GLASS_WIDTH/cols;
      for(let j=0;j<rows;j++){
        for(let i=0;i<cols;i++){
          const u=(i+.5)/cols,v=(j+.5)/rows;
          if(!throughArch(u,v))continue;
          const source=panePoint(bay,u,v);
          const gain=weight*(.47+.93*random())*width;
          const radius=width*(.87+.42*random());
          const {end,plane}=traceLight(source,dir,level.size,boxes);
          if(end<.04)continue;
          const color=PANE_COLORS[paneColor(u,v)];
          const tint=color.map((c,k)=>(.38+.62*c)*sun.tint[k]);
          // The clear centre of the rose admits a brighter pencil of light.
          const rose=Math.hypot(u-.5,(v-.18)*2)<.15;
          const stripe=rose?2.45:Math.abs(u-.5)<.2?1.18:.82;
          const intensity=.226*gain*(1.29-.89*v)*stripe;
          for(let a=0;a<6;a++){
            const t=ends[a]*end,fade=intensity/(1+.125*t);
            beams[b++]=source[0]+t*dir[0];
            beams[b++]=source[1]+t*dir[1];
            beams[b++]=source[2]+t*dir[2];
            beams[b++]=tint[0]*fade;
            beams[b++]=tint[1]*fade;
            beams[b++]=tint[2]*fade;
            beams[b++]=sides[a]*(radius+t*.009);
          }
          for(const offset of [0,.068]){
            motes[m++]=source[0];
            motes[m++]=source[1]+offset;
            motes[m++]=source[2];
            for(let k=0;k<3;k++)motes[m++]=(.28+.72*tint[k])*weight*1.65;
            motes[m++]=end;
          }
          // Project the same leaded glass onto the floor wherever the ray
          // reaches it. The carpet and its inlays top out at 0.014 metres.
          if(plane===1&&source[1]+dir[1]*end<.01&&end>1){
            for(const a of corners){
              const s=(i+Number(a===1||a===2))/cols,t=(j+Number(a>=2))/rows;
              const [x,y,z]=panePoint(bay,s,t);
              const walk=(.018-y)/dir[1];
              patches[p++]=x+dir[0]*walk;
              patches[p++]=.018;
              patches[p++]=z+dir[2]*walk;
              patches[p++]=s;patches[p++]=t;
            }
          }
        }
      }
    }
    this.beamCount=b/7;this.moteCount=m/7;this.patchCount=p/5;
    return true;
  }
}

function batch(gl,program,keys){
  const loc={};
  for(const key of keys)loc[key]=gl.getUniformLocation(program,'u_'+key);
  return {program,loc,buffer:gl.createBuffer()};
}
function upload(gl,b,data){
  gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
}
function bind(gl,b,mat,textured=false){
  gl.useProgram(b.program);
  gl.uniformMatrix4fv(b.loc.view,false,mat);
  gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);
  const stride=textured?20:28;
  gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride,0);
  gl.vertexAttribPointer(1,textured?2:4,gl.FLOAT,false,stride,12);
}

export class DaylightRenderer{
  constructor(gl,compile){
    this.gl=gl;
    this.glass=batch(gl,compile(gl,glassVertex,glassFragment),['view','texture','tint']);
    this.patch={...this.glass,buffer:gl.createBuffer()};
    this.beam=batch(gl,compile(gl,beamVertex,beamFragment),['view','eye','direction']);
    this.mote=batch(gl,compile(gl,moteVertex,moteFragment),['view','eye','direction','age','scale']);
    const canvas=document.createElement('canvas');
    paintGlass(canvas);
    this.texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  }
  load(level,layout,detail){
    this.field=new LightField(level,layout.obstacles,detail);
    const data=glassMesh(this.field.bays);
    this.count=data.length/5;
    upload(this.gl,this.glass,data);
  }
  update(hour){
    const {gl,field}=this;
    if(field.update(hour)){
      upload(gl,this.beam,field.beams.subarray(0,field.beamCount*7));
      upload(gl,this.mote,field.motes.subarray(0,field.moteCount*7));
      upload(gl,this.patch,field.patches.subarray(0,field.patchCount*5));
      this.projection=field.sun.tint.map(c=>c*field.sun.power*.43);
    }
    return field.sun;
  }
  panes(mat){
    const {gl,glass,texture,field}=this;
    bind(gl,glass,mat,true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.uniform1i(glass.loc.texture,0);
    gl.uniform3fv(glass.loc.tint,field.sun.glass);
    gl.drawArrays(gl.TRIANGLES,0,this.count);
  }
  draw(mat,eye,game,height){
    const {gl,field,beam,mote,patch}=this;
    if(!field.beamCount)return;
    gl.depthMask(false);
    // Screen blending bounds overlapping rays and preserves glass detail.
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_COLOR);
    if(field.patchCount){
      bind(gl,patch,mat,true);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);
      gl.uniform1i(patch.loc.texture,0);gl.uniform3fv(patch.loc.tint,this.projection);
      gl.drawArrays(gl.TRIANGLES,0,field.patchCount);
    }
    bind(gl,beam,mat);
    gl.uniform3fv(beam.loc.eye,eye);
    gl.uniform3fv(beam.loc.direction,field.sun.direction);
    gl.drawArrays(gl.TRIANGLES,0,field.beamCount);
    if(game.dust!==false){
      bind(gl,mote,mat);
      gl.uniform3fv(mote.loc.eye,eye);
      gl.uniform3fv(mote.loc.direction,field.sun.direction);
      gl.uniform1f(mote.loc.age,game.reduceMotion?0:game.age);
      gl.uniform1f(mote.loc.scale,Math.max(.82,height/870));
      gl.drawArrays(gl.POINTS,0,field.moteCount);
    }
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
  }
  destroy(){
    const gl=this.gl;
    for(const b of [this.glass,this.beam,this.mote]){gl.deleteBuffer(b.buffer);gl.deleteProgram(b.program)}
    gl.deleteBuffer(this.patch.buffer);
    gl.deleteTexture(this.texture);
  }
}
