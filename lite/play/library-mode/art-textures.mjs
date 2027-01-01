import {BINDINGS,bookArt,artHash} from './art-data.mjs';
export const ATLAS_COLS=8,ATLAS_ROWS=6,CELL_W=64,CELL_H=128;
function random(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296}}
function line(c,x,y,x2,y2,color,width=1){c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke()}
function box(c,x,y,w,h,color,width=1){c.strokeStyle=color;c.lineWidth=width;c.strokeRect(x,y,w,h)}
function rosette(c,x,y,r,color,points=8){c.strokeStyle=color;c.lineWidth=1;c.beginPath();for(let i=0;i<points*2;i++){let a=i*Math.PI/points-Math.PI/2,d=i%2?r*.42:r,px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;i?c.lineTo(px,py):c.moveTo(px,py)}c.closePath();c.stroke();c.beginPath();c.arc(x,y,r*.72,0,Math.PI*2);c.stroke()}
function leather(c,w,h,b,seed,grain=700){const r=random(seed),g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,b.ink);g.addColorStop(.24,b.leather);g.addColorStop(.73,b.leather);g.addColorStop(1,b.ink);c.fillStyle=g;c.fillRect(0,0,w,h);for(let i=0;i<grain;i++){c.fillStyle=i%2?'rgba(246,219,171,.11)':'rgba(13,9,13,.18)';const x=r()*w,y=r()*h;c.fillRect(x,y,.4+r()*2,.45+r()*1.35)}}
function spine(c,w,h,b,orn,seed){leather(c,w,h,b,seed,480);box(c,3,3,w-6,h-6,b.ink,2);box(c,6,5,w-12,h-10,b.metal,.7);for(let y of [.17,.26,.76,.83]){c.fillStyle=b.ink;c.fillRect(6,y*h,w-12,4);line(c,7,y*h+.9,w-7,y*h+.9,b.metal,1.3);line(c,7,y*h+4,w-7,y*h+4,'#211b23',1)}const y=h*.51;box(c,10,y-17,w-20,34,b.metal,1);box(c,12,y-15,w-24,30,b.ink,1);if(orn===1){box(c,15,y-11,w-30,22,b.metal);box(c,18,y-8,w-36,16,b.metal)}else if(orn===3){for(let i=-1;i<=1;i++){line(c,w/2,y-13,w/2,y+13,b.metal);line(c,w/2,y+i*7,w*.69,y+i*7-4,b.metal);line(c,w/2,y+i*7,w*.31,y+i*7-4,b.metal)}}else if(orn===4){c.fillStyle=b.metal;c.fillRect(w*.35,y-8,w*.3,16);box(c,w*.39,y-4,w*.22,8,b.ink,2)}else rosette(c,w/2,y,orn===0?8:12,b.metal,orn===2?4:8);for(let i=0;i<3;i++){line(c,19,h*.34+i*3,w-19,h*.34+i*3,b.metal,.6);line(c,19,h*.65+i*3,w-19,h*.65+i*3,b.metal,.6)}}
// Keep UVs in design coordinates. A square 512px atlas including its mip
// chain uses less GPU memory than the former 512 × 768 single level.
export const SPINE_SIZE=512;
export function drawSpineAtlas(canvas){
  canvas.width=canvas.height=SPINE_SIZE;
  const c=canvas.getContext('2d');
  if(!c)return false;
  c.scale(SPINE_SIZE/(ATLAS_COLS*CELL_W),SPINE_SIZE/(ATLAS_ROWS*CELL_H));
  for(let row=0;row<ATLAS_ROWS;row++)for(let col=0;col<ATLAS_COLS;col++){
    c.save();
    c.translate(col*CELL_W,row*CELL_H);
    spine(c,CELL_W,CELL_H,BINDINGS[col],row,artHash(row*8+col));
    c.restore();
  }
  return true;
}
export function spineUV(uid){const {material,ornament}=bookArt(uid),w=ATLAS_COLS*CELL_W,h=ATLAS_ROWS*CELL_H,x=material*CELL_W,y=ornament*CELL_H;return [[(x+1)/w,(y+CELL_H-1)/h],[(x+CELL_W-1)/w,(y+CELL_H-1)/h],[(x+CELL_W-1)/w,(y+1)/h],[(x+1)/w,(y+1)/h]]}
function titleLines(c,s,maxWidth,maxLines){let lines=[],line='';for(const word of s.split(/\s+/)){const next=line?line+' '+word:word;if(c.measureText(next).width>maxWidth&&line){lines.push(line);line=word}else line=next}if(line)lines.push(line);if(lines.length>maxLines){lines=lines.slice(0,maxLines);let last=lines.at(-1);while(last.length>2&&c.measureText(last+'…').width>maxWidth)last=last.slice(0,-1);lines[maxLines-1]=last+'…'}return lines}
export function drawBookCover(canvas,uid,title,category='ARCHIVE'){const w=208,h=288;canvas.width=w;canvas.height=h;const c=canvas.getContext('2d');if(!c)return false;const {binding:b,ornament}=bookArt(uid);c.clearRect(0,0,w,h);c.fillStyle='#b8a382';c.fillRect(19,13,w-22,h-15);c.fillStyle='#e2d5b5';c.fillRect(25,16,w-28,h-20);for(let x=28;x<w-3;x+=5)line(c,x,17,x,h-5,'#b6a384',.55);c.save();c.translate(2,2);leather(c,w-15,h-12,b,artHash(uid+1),3600);const W=w-15,H=h-12;box(c,5,4,W-10,H-8,b.ink,2);box(c,14,12,W-26,H-24,b.metal,1.5);box(c,19,17,W-36,H-34,b.metal,.65);c.fillStyle=b.ink;c.fillRect(0,0,14,H);for(let y of [.12,.26,.74,.88]){c.fillStyle=b.leather;c.fillRect(0,y*H,15,7);line(c,0,y*H+2,15,y*H+2,b.metal,1.2)}
 for(const x of [24,W-23])for(const y of [23,H-23]){rosette(c,x,y,8,b.metal,4);if(ornament===4){c.fillStyle=b.metal;c.fillRect(x-4,y-4,8,8)}}
 const cx=W/2+4;
 if(ornament===1){for(let i=0;i<3;i++){box(c,25+i*5,25+i*5,W-48-i*10,H-50-i*10,i===1?b.ink:b.metal,.8)}rosette(c,cx,63,16,b.metal,4);rosette(c,cx,H-39,10,b.metal,4)}
 else if(ornament===3){for(let i=-1;i<=1;i++){line(c,cx+i*16,85,cx+i*16,40,b.metal,1.6);for(let y of [48,61,73]){c.beginPath();c.strokeStyle=b.metal;c.ellipse(cx+i*16-4,y,6,2,-.55,0,Math.PI*2);c.stroke();c.beginPath();c.ellipse(cx+i*16+4,y-4,6,2,.55,0,Math.PI*2);c.stroke()}}rosette(c,cx,H-39,13,b.metal,6)}
 else if(ornament===2){rosette(c,cx,63,30,b.metal,4);for(let r of [22,30]){c.beginPath();c.strokeStyle=b.metal;c.arc(cx,63,r,0,Math.PI*2);c.stroke()}for(let j=0;j<12;j++){let a=j*Math.PI/6;line(c,cx+Math.cos(a)*25,63+Math.sin(a)*25,cx+Math.cos(a)*29,63+Math.sin(a)*29,b.metal)}rosette(c,cx,H-39,13,b.metal,4)}
 else if(ornament===4){box(c,41,38,W-78,48,b.metal,2);rosette(c,cx,62,16,b.metal,6);for(let x of [31,W-31])for(let y of [34,H-34]){c.fillStyle=b.metal;c.fillRect(x-3,y-3,6,6)}rosette(c,cx,H-39,11,b.metal,4)}
 else if(ornament===0){for(let y of [39,86,H-25,H-58]){line(c,30,y,W-25,y,b.metal,1.5);line(c,32,y+4,W-27,y+4,b.metal,.65)}rosette(c,cx,63,17,b.metal,6);rosette(c,cx,H-41,9,b.metal,6)}
 else{rosette(c,cx,62,28,b.metal,8);rosette(c,cx,H-39,15,b.metal,8);for(let side of [-1,1]){rosette(c,cx+side*51,62,6,b.metal,4);rosette(c,cx+side*51,H-39,6,b.metal,4)}}
 c.fillStyle=b.ink;c.fillRect(29,101,W-54,100);box(c,29,101,W-54,100,b.metal,1);box(c,32,104,W-60,94,b.metal,.6);c.fillStyle=b.metal;c.textAlign='center';c.font='bold 9px Georgia, serif';c.fillText(category,W/2+2,118,W-66);c.font='bold 15px Georgia, serif';let lines=titleLines(c,title,W-66,4);let y=151-(lines.length-1)*8;for(let l of lines){c.fillText(l,W/2+2,y,W-66);y+=17}
 if(ornament===4){for(let y of [83,203]){c.fillStyle=b.ink;c.fillRect(W-22,y,23,10);c.fillStyle=b.metal;c.fillRect(W-8,y-2,10,14);box(c,W-7,y+1,7,8,b.ink)}}c.restore();return true}
