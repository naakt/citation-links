import {PANE_COLORS,paneColor,panePoint} from './daylight.mjs';

// One original leaded-glass lancet shared by every bay. Coloured quarries,
// a gilt rose and three inset arches remain legible across the hall.
export function paintGlass(canvas){
  const w=canvas.width=256,h=canvas.height=512,c=canvas.getContext('2d');
  const lead='#221d32',brass='#d5a555';
  const fill=(color,stroke=lead,width=3)=>{
    c.fillStyle=color;c.fill();c.strokeStyle=stroke;c.lineWidth=width;c.stroke();
  };
  const circle=(x,y,r,color,stroke,width)=>{
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);fill(color,stroke,width);
  };
  function arch(left,top,width,bottom,rise){
    const cx=left+width/2;
    c.beginPath();c.moveTo(left,bottom);c.lineTo(left,top+rise);
    c.ellipse(cx,top+rise,width/2,rise,0,Math.PI,2*Math.PI);
    c.lineTo(left+width,bottom);c.closePath();
  }
  arch(4,5,248,509,109);fill('#473131',brass,5);
  arch(11,11,234,502,104);fill('#244d85','#211b27',6);
  c.save();c.clip();
  const colors=PANE_COLORS.map(rgb=>'rgb('+rgb.map(x=>Math.round(x*255)).join(',')+')');
  for(let col=0;col<3;col++){
    const x=54+col*74;
    c.save();
    arch(x-35,151,70,494,55);fill('#4a5295',brass,4);c.clip();
    for(let i=0;i<6;i++){
      const y=178+i*61;
      const tint=colors[paneColor(x/w,y/h)];
      c.fillStyle=tint;c.fillRect(x-35,y-30,70,61);
      for(const side of [-1,1]){
        c.beginPath();c.moveTo(x,y-31);c.lineTo(x+side*35,y);c.lineTo(x,y+31);
        c.closePath();fill(side>0?'#fff0bb66':'#ffffff21',lead,3);
      }
      circle(x,y,9,'#ffec9d',lead,3);
    }
    c.restore();
    arch(x-35,151,70,494,55);c.lineWidth=5;c.strokeStyle=lead;c.stroke();
  }
  const x=128,y=93;
  for(const side of [-1,1]){
    circle(x+side*83,y+33,23,'#ae4261',brass,4);
    circle(x+side*83,y+33,11,'#ffdd8f',lead,4);
  }
  circle(x,y,72,'#3b4175',brass,6);
  for(let i=0;i<12;i++){
    c.save();c.translate(x,y);c.rotate(i*Math.PI/6);
    c.beginPath();c.ellipse(0,-42,12,25,0,0,Math.PI*2);
    fill(['#43dcca','#f58153','#99c3ff'][i%3]);c.restore();
  }
  circle(x,y,25,'#e69b35',lead,5);circle(x,y,15,'#fff5b9',brass,2);
  for(let i=0;i<4;i++){c.fillStyle=lead;c.fillRect(10,212+i*78,236,4)}
  c.restore();
}

export function glassMesh(bays){
  const data=[];
  for(const bay of bays){
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
      data.push(...panePoint(bay,u,v),u,v);
    }
  }
  return new Float32Array(data);
}
