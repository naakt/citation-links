import {CHARACTER_STYLES,BINDINGS,bookArt} from './art-data.mjs';

// Each archetype has a cached, rigid-part mesh at each LOD. Animation transforms
// the cached vertices instead of rebuilding faces, colours or topology per frame.
const cache=new Map(),tomes=new Map();
const color=(hex,k=1)=>[1,3,5].map(i=>Math.min(1,parseInt(hex.slice(i,i+2),16)/255*k));
function face(out,ps,c,k=1){const rgb=color(c,k);for(let i=1;i<ps.length-1;i++)for(const p of [ps[0],ps[i],ps[i+1]])out.push(...p,...rgb,1)}
function block(out,x,y,z,w,h,d,c){let p=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(([a,b,e])=>[x+a*w/2,y+b*h/2,z+e*d/2]);for(const [f,k] of [[[0,1,2,3],.72],[[4,5,6,7],1],[[0,3,7,4],.83],[[1,2,6,5],.94],[[3,2,6,7],1.16],[[0,1,5,4],.66]])face(out,f.map(i=>p[i]),c,k)}
// Horizontal elliptical rings: [height, radiusX, radiusZ, centerZ].
function rings(out,x,rr,c,n=8){const p=(r,j)=>{let a=j/n*Math.PI*2;return [x+Math.cos(a)*r[1],r[0],(r[3]||0)+Math.sin(a)*r[2]]};for(let i=0;i<rr.length-1;i++)for(let j=0;j<n;j++){let k=.80+.30*(.5+.5*Math.sin((j+.5)*Math.PI*2/n))+.05*Math.cos(j*Math.PI*2/n);face(out,[p(rr[i],j),p(rr[i],j+1),p(rr[i+1],j+1),p(rr[i+1],j)],c,k)}for(let i of [0,rr.length-1])face(out,Array.from({length:n},(_,j)=>p(rr[i],j)),c,i?1.12:.72)}
function oval(out,x,y,z,rx,ry,rz,c,n,steps=4){const rr=[];for(let i=0;i<=steps;i++){const a=i/steps*Math.PI;rr.push([y-ry*Math.cos(a),Math.max(.001,rx*Math.sin(a)),Math.max(.001,rz*Math.sin(a)),z])}rings(out,x,rr,c,n)}
function panel(out,ps,c,k=1){face(out,ps,c,k)}
function stripe(out,a,b,width,c){const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;let x=-dy/l*width/2,y=dx/l*width/2;panel(out,[[a[0]+x,a[1]+y,a[2]],[b[0]+x,b[1]+y,b[2]],[b[0]-x,b[1]-y,b[2]],[a[0]-x,a[1]-y,a[2]]],c)}
function makeModel(style,detail){const low=detail==='low',high=detail==='high',n=low?5:high?10:7,torso=[],limbs=[];
 const {coat,shadow,trim,skin,hair,shirt,belt,type}=style,hem=type==='archivist'?.25:type==='curator'?.39:type==='naturalist'?.52:.47;
 // Long tapered coat, split tails and contrasting shoulder mantle. Ground clearance
 // and head height stay compatible with original camera and collision bounds.
 rings(torso,0,[[.68,.22,.15],[.94,.18,.145],[1.20,.225,.14],[1.34,.265,.14],[1.39,.12,.105]],coat,n);
 if(type==='curator'){
  rings(torso,0,[[1.18,.316,.172],[1.29,.31,.16],[1.43,.095,.095]],shadow,n);
  if(!low)rings(torso,0,[[1.18,.320,.183],[1.196,.320,.183]],trim,n)
 }else if(type==='archivist'){
  rings(torso,0,[[1.25,.285,.155],[1.35,.27,.15],[1.43,.095,.095]],shadow,n);
  if(!low)for(const x of [-.21,.21])block(torso,x,1.235,.112,.037,.20,.035,trim)
 }else rings(torso,0,[[1.29,.248,.15],[1.38,.22,.14],[1.43,.095,.095]],shadow,n);
 rings(torso,0,[[.87,.204,.159],[.925,.202,.157]],belt,n);
 block(torso,0,.896,.165,.075,.05,.024,trim);
 rings(torso,0,[[1.38,.085,.078],[1.48,.077,.075]],skin,n);
 if(type!=='curator')panel(torso,[[-.072,1.39,.112],[.072,1.39,.112],[0,1.14,.16]],shirt);else block(torso,0,1.28,.177,.074,.032,.018,trim);
 panel(torso,[[-.18,1.34,.146],[-.065,1.39,.13],[-.014,1.12,.154],[-.12,1.23,.154]],shadow);
 panel(torso,[[.18,1.34,.146],[.065,1.39,.13],[.014,1.12,.154],[.12,1.23,.154]],shadow);
 if(!low){if(type!=='curator'){stripe(torso,[-.16,1.31,.153],[-.033,1.14,.164],.014,trim);stripe(torso,[.16,1.31,.153],[.033,1.14,.164],.014,trim);}for(let y of [1.01,1.10,1.19])block(torso,0,y,.163,.028,.027,.014,trim)}
 // Sculpted head and distinct hairstyle / headwear. Profiles are recognisable
 // from the back and in low quality, not just differentiated by colour.
 oval(torso,0,1.592,.004,.132,.172,.12,skin,n,low?3:high?6:4);
 if(type==='archivist'){
  rings(torso,0,[[1.70,.144,.13],[1.733,.19,.153],[1.759,.185,.148]],shadow,n);
  rings(torso,0,[[1.755,.142,.12],[1.833,.127,.105],[1.855,.09,.077]],coat,n);
  if(!low)rings(torso,0,[[1.755,.146,.124],[1.77,.146,.124]],trim,n);
  panel(torso,[[-.105,1.55,.09],[-.075,1.48,.13],[0,1.41,.153],[.075,1.48,.13],[.105,1.55,.09]],hair,1.08);

 }else if(type==='curator'){
  rings(torso,0,[[1.625,.135,.12,-.025],[1.71,.143,.13,-.018],[1.765,.075,.078,-.01]],hair,n);
  oval(torso,0,1.58,-.122,.086,.14,.065,hair,n,low?2:4);
  if(!low){for(let j=0;j<3;j++)oval(torso,0,1.49-j*.066,-.15,.053-j*.007,.052,.04,hair,6,3)}
 }else if(type==='naturalist'){
  rings(torso,0,[[1.61,.14,.115,-.024],[1.72,.143,.12,-.014],[1.755,.075,.07]],hair,n);
  for(const sign of [-1,1])block(torso,sign*.115,1.55,-.024,.055,.15,.105,hair);
  rings(torso,0,[[1.705,.16,.135],[1.75,.17,.14,-.018],[1.79,.105,.095,-.031]],coat,n);
  if(!low)rings(torso,0,[[1.705,.161,.136],[1.72,.162,.137]],trim,n);
 }else{
  rings(torso,0,[[1.64,.137,.118,-.012],[1.725,.134,.12],[1.755,.078,.073]],hair,n);
  rings(torso,0,[[1.35,.16,.13,-.07],[1.415,.14,.10,-.095],[1.46,.096,.073,-.09]],shadow,n);
 }
 if(!low){
  for(const sign of [-1,1]){block(torso,sign*.049,1.616,.115,.041,.018,.012,'#42302c');block(torso,sign*.048,1.607,.121,.015,.013,.008,'#d7c7ae');stripe(torso,[sign*.027,1.645,.119],[sign*.072,1.645,.105],.014,hair)}
  panel(torso,[[-.021,1.61,.119],[.021,1.61,.119],[.021,1.564,.142],[-.021,1.564,.142]],skin,1.15);
  if(type!=='archivist')stripe(torso,[-.031,1.516,.115],[.031,1.516,.115],.009,'#6d403b');
  if(type==='naturalist')stripe(torso,[-.021,1.609,.143],[.021,1.609,.143],.01,trim);
  if(type==='naturalist')for(const sign of [-1,1]){let x=sign*.05;for(const [a,b] of [[[x-.03,1.63],[x+.03,1.63]],[[x+.03,1.63],[x+.03,1.588]],[[x+.03,1.588],[x-.03,1.588]],[[x-.03,1.588],[x-.03,1.63]]])stripe(torso,[...a,.137],[...b,.137],.011,'#c7a673')}
 }
 // Visible props differentiate archive roles. A bound book is fixed to the
 // torso; keys and satchel remain within the original actor footprint.
 if(type==='player'){block(torso,.11,1.04,-.175,.28,.32,.13,belt);block(torso,.11,1.135,-.25,.285,.10,.045,trim);if(!low)stripe(torso,[-.19,1.34,.145],[.17,.92,.17],.038,belt)}
 else if(type==='curator'){block(torso,.16,.81,.153,.045,.13,.025,trim);if(!low)for(let y of [.76,.80,.85])block(torso,.19,y,.172,.06,.021,.022,trim)}
 else {if(type==='naturalist'&&!low){stripe(torso,[.19,1.34,.153],[-.17,.92,.19],.034,belt)}const b=type==='archivist'?BINDINGS[1]:BINDINGS[4];block(torso,-.16,.94,.18,.21,.27,.065,b.leather);block(torso,-.16,.94,.207,.185,.243,.023,'#d5c19a');block(torso,-.16,.94,.228,.21,.27,.02,b.ink);if(!low){block(torso,-.16,1.015,.241,.15,.012,.008,b.metal);block(torso,-.16,.865,.241,.15,.012,.008,b.metal)}}
 for(const sign of [-1,1]){
  const arm=[],leg=[],sx=sign*.265,lx=sign*.117;
  rings(arm,sx+sign*.007,[[.81,.062,.06],[1.045,.078,.073],[1.30,.09,.08]],coat,n);
  rings(arm,sx+sign*.007,[[.805,.067,.067],[.86,.070,.069]],shadow,n);
  if(!low)rings(arm,sx+sign*.007,[[.85,.072,.07],[.87,.072,.07]],trim,n);
  oval(arm,sx+sign*.007,.77,0,.052,.075,.052,skin,low?5:6,low?2:3);
  rings(leg,lx,[[.15,.066,.071],[.45,.077,.079],[.73,.112,.12]],shadow,n);
  rings(leg,lx,[[hem,.125,.132,-.015],[.69,.13,.145,-.005],[.94,.104,.133]],coat,n);
  if(!low)rings(leg,lx,[[hem+.005,.13,.138,-.015],[hem+.021,.13,.138,-.015]],trim,n);
  if(low)block(leg,lx,.097,.042,.148,.135,.26,'#40352f');
  else {rings(leg,lx,[[.025,.076,.134,.05],[.095,.076,.134,.05],[.155,.072,.077,.004],[.22,.069,.073]],'#40352f',6);block(leg,lx,.058,.035,.145,.031,.24,'#2c2525')}
  limbs.push({vertices:new Float32Array(arm),pivot:1.29,swing:-sign,kind:'arm'},{vertices:new Float32Array(leg),pivot:.73,swing:sign,kind:'leg'});
 }
 return {torso:new Float32Array(torso),limbs};
}
export function characterModel(role,detail){const key=role+':'+detail;if(!cache.has(key))cache.set(key,makeModel(CHARACTER_STYLES[role]||CHARACTER_STYLES[3],detail));return cache.get(key)}
export function characterVertexCount(role,detail){const m=characterModel(role,detail);return (m.torso.length+m.limbs.reduce((n,p)=>n+p.vertices.length,0))/7}
export function characterDetail(profile,distance){if(profile==='low'||distance>14)return 'low';return profile==='high'&&distance<7?'high':'medium'}
function emit(out,vertices,pos,yaw,pivot=0,pitch=0){if(out.pose){out.pose(vertices,pos,yaw,pivot,pitch);return}const C=Math.cos(yaw),S=Math.sin(yaw),R=Math.cos(pitch),T=Math.sin(pitch);for(let i=0;i<vertices.length;i+=7){let x=vertices[i],y=vertices[i+1]-pivot,z=vertices[i+2];const yy=y*R-z*T+pivot,zz=y*T+z*R;out.push(pos[0]+x*C+zz*S,pos[1]+yy,pos[2]+x*S-zz*C,vertices[i+3],vertices[i+4],vertices[i+5],vertices[i+6])}}
export function writeCharacter(out,actor,role,detail,reduced=false){const m=characterModel(role,detail),speed=Math.min(1,Math.max(0,actor.speed)/1.6),phase=actor.phase,swing=Math.sin(phase)*.34*speed,bob=reduced?0:Math.abs(Math.sin(phase))*.027*speed,pos=[actor.pos[0],bob,actor.pos[2]];emit(out,m.torso,pos,actor.yaw);for(const limb of m.limbs)emit(out,limb.vertices,pos,actor.yaw,limb.pivot,swing*limb.swing*(limb.kind==='arm'?.73:1))}
function tomeModel(uid,detail){const {index,binding:b,ornament}=bookArt(uid),key=index+':'+detail;if(!tomes.has(key)){const out=[];block(out,0,0,0,.248,.076,.346,'#ddc9a1');block(out,0,.046,0,.28,.022,.39,b.leather);block(out,0,-.046,0,.28,.022,.39,b.leather);block(out,-.136,0,0,.032,.107,.39,b.ink);if(detail!=='low'){for(let z of [-.13,-.085,.085,.13])block(out,-.139,0,z,.037,.113,.016,b.metal);for(let y of [-.023,0,.023])block(out,.124,y,0,.002,.003,.34,'#a99573');for(let z of [-.15,.15])block(out,.112,.060,z,.019,.008,.045,b.metal);if(ornament===4)block(out,.137,0,0,.015,.115,.031,b.metal)}tomes.set(key,new Float32Array(out))}return tomes.get(key)}
export function writeTome(out,b,detail){const vertices=tomeModel(b.id??0,detail),yaw=b.rot||0;emit(out,vertices,b.pos,yaw,0,yaw*.72)}
