// Device hints are local and optional; no fingerprint collection or GPU vendor inspection.
export const PROFILES=Object.freeze({
  low:Object.freeze({detail:'low',fps:30,pixels:450000,maxDpr:1,minScale:.45,initialScale:.8,npcDistance:18}),
  balanced:Object.freeze({detail:'medium',fps:60,pixels:1000000,maxDpr:1.3,minScale:.5,initialScale:1,npcDistance:30}),
  high:Object.freeze({detail:'high',fps:60,pixels:2200000,maxDpr:1.75,minScale:.65,initialScale:1,npcDistance:45})
});
export function resolveProfile(mode,hints={}){
  if(Object.hasOwn(PROFILES,mode))return mode;
  if(hints.coarse||hints.memory>0&&hints.memory<=4||hints.cores>0&&hints.cores<=4)return 'low';
  return 'balanced';
}
export function renderSize(cssWidth,cssHeight,dpr,profile,scale=1,maxDimension=4096){
  const w=Math.max(1,cssWidth||1),h=Math.max(1,cssHeight||1),limit=Math.max(1,maxDimension||4096);
  // Scale the capped result so a busy GPU can recover even on a 4K display.
  const ceiling=Math.min(Math.max(.01,Math.min(dpr||1,profile.maxDpr)),Math.sqrt(profile.pixels/(w*h)),limit/w,limit/h);
  const ratio=ceiling*Math.max(profile.minScale,Math.min(1,scale));
  return [Math.max(1,Math.floor(w*ratio)),Math.max(1,Math.floor(h*ratio))];
}
export class AdaptiveQuality{
  constructor(profile){this.profile=profile;this.scale=profile.initialScale;this.useEdgeFilter=false;this.ema=1000/profile.fps;this.slow=0;this.fast=0}
  observe(frameMs,cpuMs){
    const target=1000/this.profile.fps;this.ema=this.ema*.96+Math.max(frameMs,cpuMs)*.04;
    if(this.ema>target*1.25){this.slow++;this.fast=0}
    else if(this.ema<target*1.04){this.fast++;this.slow=Math.max(0,this.slow-1)}
    else{this.slow=Math.max(0,this.slow-1);this.fast=0}
    if(this.slow>=12)this.useEdgeFilter=true;
    if(this.slow>=25){this.scale=Math.max(this.profile.minScale,this.scale-.12);this.slow=0}
    if(this.fast>=180){this.scale=Math.min(1,this.scale+.06);this.fast=0}
    return this.scale;
  }
}

// WebGL implementations can decline multisampling or refuse the context.
export function gameContext(canvas){
  const options={alpha:false,preserveDrawingBuffer:false,powerPreference:'default'};
  return canvas.getContext('webgl',{...options,antialias:true})||
    canvas.getContext('webgl',{...options,antialias:false});
}

// The three atlases have power-of-two dimensions for WebGL 1. Build these
// levels at upload time, never in the render loop.
export function filterAtlas(gl){
  const target=gl.TEXTURE_2D;
  gl.generateMipmap(target);
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(target,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
}

// Only use the single-sample scene target if native MSAA is unavailable or
// the measured frame time is persistently too long. Stay on that path for
// the session so resolution recovery cannot make the game oscillate.
const edgeVertex=`attribute vec2 a_pos;
void main(){gl_Position=vec4(a_pos,0.,1.);}`;
const edgeFragment=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_texture;
uniform vec3 u_pixel;
float luminance(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
  vec2 p=gl_FragCoord.xy*u_pixel.xy;
  vec2 d=u_pixel.xy*.65;
  vec3 center=texture2D(u_texture,p).rgb;
  float nw=luminance(texture2D(u_texture,p+vec2(-d.x,d.y)).rgb);
  float ne=luminance(texture2D(u_texture,p+d).rgb);
  float sw=luminance(texture2D(u_texture,p-d).rgb);
  float se=luminance(texture2D(u_texture,p+vec2(d.x,-d.y)).rgb);
  float peak=max(max(nw,ne),max(sw,se));
  float contrast=peak-min(min(nw,ne),min(sw,se));
  // Sample along high-contrast contours. Keep flat colour, low-contrast
  // lighting and fine texture untouched, including the HTML above the scene.
  vec2 tangent=vec2(nw+ne-sw-se,nw+sw-ne-se);
  vec2 offset=tangent*u_pixel.xy*(.95/max(.06,max(abs(tangent.x),abs(tangent.y))));
  vec3 pair=(texture2D(u_texture,p+offset).rgb+texture2D(u_texture,p-offset).rgb)*.5;
  float blend=smoothstep(.04,.16,contrast-peak*.06)*.58;
  gl_FragColor=vec4(mix(center,pair,blend),1.);
}`;

export class EdgeFilter{
  constructor(gl,compile){
    this.gl=gl;
    this.compile=compile;
  }
  begin(width,height){
    if(this.failed)return false;
    const gl=this.gl;
    try{
      if(!this.program){
        this.program=this.compile(gl,edgeVertex,edgeFragment);
        this.pixel=gl.getUniformLocation(this.program,'u_pixel');
        this.sampler=gl.getUniformLocation(this.program,'u_texture');
        this.triangle=gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER,this.triangle);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
        this.target=gl.createFramebuffer();
        this.depth=gl.createRenderbuffer();
        this.texture=gl.createTexture();
        if(!this.target||!this.depth||!this.texture||!this.triangle)throw Error('Missing render target');
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.target);
      if(this.width===width&&this.height===height)return true;
      gl.bindTexture(gl.TEXTURE_2D,this.texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.texture,0);
      gl.bindRenderbuffer(gl.RENDERBUFFER,this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_STENCIL,width,height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_STENCIL_ATTACHMENT,gl.RENDERBUFFER,this.depth);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete render target');
      this.width=width;
      this.height=height;
      return true;
    }catch{
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      this.destroy();
      this.failed=true;
      return false;
    }
  }
  present(){
    const gl=this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.uniform1i(this.sampler,0);
    gl.uniform3fv(this.pixel,[1/this.width,1/this.height,0]);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.triangle);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.enable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }
  destroy(){
    const gl=this.gl;
    if(this.target)gl.deleteFramebuffer(this.target);
    if(this.depth)gl.deleteRenderbuffer(this.depth);
    if(this.texture)gl.deleteTexture(this.texture);
    if(this.triangle)gl.deleteBuffer(this.triangle);
    if(this.program)gl.deleteProgram(this.program);
    this.program=this.target=this.depth=this.texture=this.triangle=null;
  }
}
