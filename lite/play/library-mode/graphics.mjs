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
  constructor(profile){this.profile=profile;this.scale=profile.initialScale;this.ema=1000/profile.fps;this.slow=0;this.fast=0}
  observe(frameMs,cpuMs){
    const target=1000/this.profile.fps;this.ema=this.ema*.96+Math.max(frameMs,cpuMs)*.04;
    if(this.ema>target*1.25){this.slow++;this.fast=0}
    else if(this.ema<target*1.04){this.fast++;this.slow=Math.max(0,this.slow-1)}
    else{this.slow=Math.max(0,this.slow-1);this.fast=0}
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
