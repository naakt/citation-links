// Indexed, smoothly shaded character meshes. Local +Z faces the reader.
// Profiles are authored in metres [y, half-width, depth, z, x, shade].
import {CHARACTER_STYLES} from './art-data.mjs';
const {sin,cos,PI,hypot}=Math, TAU=2*PI;
const unit=([x,y,z])=>{const d=hypot(x,y,z)||1;return [x/d,y/d,z/d]};
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const clamp=x=>Math.min(1,Math.max(0,x));
const ink='#281921',ivory='#fff1d2',bronze='#835431';
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
const BODY=0,HEAD=1,EYES=2,HEM=3,ARM=4,LEG=8,FOOT=12,GROUND=14;
// Material values above one select a treatment in the scholar shader.
// Ordinary highlights and the translucent floor shadow keep their own ranges.
export const JEWEL=2, VESTMENT=3, MANTLE=4, BINDING=5, PORTRAIT=6;
export const JOINTS=15, STRIDE=13;

class Tailor {
  constructor(detail){
    this.low=detail==='low';this.high=detail==='high';
    this.n=this.low?7:this.high?20:14;
    this.small=this.low?5:this.high?10:7;
    this.vertices=[];this.indices=[];this.joint=BODY;
  }
  vertex(p,n,c,k=1,shine=0,blend=null){
    const j=this.joint;
    // Keep wear off hands, hair and portrait details.
    if((this.hand||j===HEAD)&&shine<=.1)shine=PORTRAIT;
    this.vertices.push(...p,...n,c[0]*k,c[1]*k,c[2]*k,j,blend?.[0]??j,blend?.[1]??0,shine);
  }
  // Seam vertices are shared. Tangents from neighbouring rings give folds and
  // fabric edges a continuous light response around the whole silhouette.
  stitch(n,rows,point,paint,shine,blend){
    const start=this.vertices.length/STRIDE;
    const grid=Array.from({length:rows},(_,i)=>Array.from({length:n},(_,j)=>point(i,TAU*j/n)));
    for(let i=0;i<rows;i++)for(let j=0;j<n;j++){
      const row=grid[i],p=row[j],a=TAU*j/n;
      const tangent=sub(row[(j+1)%n],row[(j+n-1)%n]);
      const along=sub(grid[Math.min(rows-1,i+1)][j],grid[Math.max(0,i-1)][j]);
      const normal=unit(cross(tangent,along));
      const [c,k]=paint(i,a,p);
      this.vertex(p,normal,c,k,shine,blend?.(p,i,a));
      if(i){const v=start+i*n+j,w=start+i*n+(j+1)%n;this.indices.push(v-n,w-n,w,v-n,w,v)}
    }
  }
  loft(rows,hex,{n=this.n,shine=0,fold=0,warp,blend,tint}={}){
    const c=rgb(hex);
    this.stitch(n,rows.length,(i,a)=>{
      const [y,rx,rz,z=0,x=0]=rows[i],wave=1+fold*(.75*cos(7*a+.4*y)+.35*cos(4*a-.2));
      const p=[x+rx*sin(a)*wave,y,z+rz*cos(a)*wave];
      return warp?warp(p,a,i):p;
    },(i,a,p)=>[tint?tint(c,p,a):c,(rows[i][5]??1)*(1+fold*1.35*cos(a*7+.4*p[1]))],shine,blend);
  }
  egg(x,y,z,w,h,d,c,shine=0,n=this.small,steps=this.low?3:this.high?6:4,tilt=0){
    const color=rgb(c);
    // Exact ellipsoid normals even on the smallest profile.
    const start=this.vertices.length/STRIDE,C=cos(tilt),S=sin(tilt);
    // All longitudes meet at one vertex at each pole.
    if(this.low){n=Math.min(n,5);steps=Math.min(steps,3)}
    for(let i=0;i<=steps;i++){
      const b=PI*i/steps,s=sin(b),t=-cos(b),pole=i===0||i===steps;
      for(let j=0;j<(pole?1:n);j++){
        const a=TAU*j/n,u=sin(a)*s,v=cos(a)*s;
        const p=[x+w*u*C-h*t*S,y+w*u*S+h*t*C,z+d*v];
        const normal=unit([u/w*C-t/h*S,u/w*S+t/h*C,v/d]);
        this.vertex(p,normal,color,1,shine);
      }
    }
    const last=start+1+n*(steps-1);
    for(let j=0;j<n;j++){
      const a=start+1+j,b=start+1+(j+1)%n;
      this.indices.push(start,b,a);
      for(let i=1;i<steps-1;i++){
        const l=a+i*n,r=b+i*n;
        this.indices.push(l-n,r-n,r,l-n,r,l);
      }
      this.indices.push(a+(steps-2)*n,b+(steps-2)*n,last);
    }
  }
  // Tapered strokes in 3D for curls, piping, frames, jewellery and fingers.
  stroke(path,c,r,shine=0,n=this.high?6:4){
    if(this.low)n=r<.025?3:4;
    const start=this.vertices.length/STRIDE,color=rgb(c);
    if(!this.low&&path.length>=3&&path.some(p=>p[3]>.021)){
      const keys=path.map(p=>[p[0],p[1],p[2],p[3]??r]),smooth=[];
      for(let i=0;i<keys.length-1;i++){
        const p=keys[Math.max(0,i-1)],a=keys[i],b=keys[i+1],q=keys[Math.min(i+2,keys.length-1)];
        smooth.push(a,a.map((v,k)=>(9*(v+b[k])-p[k]-q[k])/16));
      }
      path=[...smooth,keys.at(-1)];
    }
    let ref=[0,0,1];
    for(let i=0;i<path.length;i++){
      const p=path[i],t=unit(sub(path[Math.min(path.length-1,i+1)].slice(0,3),path[Math.max(0,i-1)]));
      if(Math.abs(ref[0]*t[0]+ref[1]*t[1]+ref[2]*t[2])>.98)ref=Math.abs(t[0])<.9?[1,0,0]:[0,1,0];
      const u=unit(cross(ref,t));ref=cross(t,u);
      for(let j=0;j<n;j++){
        const a=TAU*j/n,k=p[3]??r;
        const normal=u.map((v,l)=>v*cos(a)+ref[l]*sin(a));
        this.vertex(normal.map((v,l)=>p[l]+k*v),normal,color,1,shine);
        if(i){const l=start+i*n+j,b=start+i*n+(j+1)%n;this.indices.push(l-n,b-n,b,l-n,b,l)}
      }
    }
  }
  loop(x,y,z,w,h,c,r){
    const n=this.low?7:this.high?18:12;
    this.stroke(Array.from({length:n+1},(_,i)=>[x+w*cos(i*TAU/n),y+h*sin(i*TAU/n),z]),c,r,.74,4);
  }
  finish(){
    if(this.vertices.length/STRIDE>65535)throw Error('Scholar mesh exceeds 16-bit indices');
    return {vertices:new Float32Array(this.vertices),indices:new Uint16Array(this.indices)};
  }
}

function portrait(m,s,role){
  const {hair,skin,trim}=s,elder=role===1;
  const xScale=elder?1.035:role===2?.98:1;
  m.joint=HEAD;
  // Tapered jaw, rounded cheeks and a recessed temple under the hairline.
  m.loft([[1.41,.016,.017,.065,0,.7],[1.427,.059,.069,.056,0,.88],
    [1.459,.094,.102,.037],[1.50,.126,.124,.026],[1.542,.146,.14,.012],
    [1.59,.149,.143,.005],[1.64,.148,.146,0,0,.97],[1.702,.133,.132,0,0,.84],
    [1.748,.093,.092],[1.773,.003,.003]],skin,{
    n:m.low?10:m.high?28:20,warp:([x,y,z])=>[x*xScale,y,z],
    tint:(c,[x,y,z])=>{const blush=Math.exp(-((y-1.534)**2*1400+(Math.abs(x)-.087)**2*430))*clamp(z*10);
      return [c[0]+blush*.062,c[1]-blush*.052,c[2]-blush*.038]}
  });
  const eyeY=1.575,iris=['#513026','#466273','#3d6251'][role];
  for(const a of [-1,1]){
    m.joint=HEAD;
    if(!m.low)m.egg(a*.144,1.548,-.005,.027,.043,.023,skin);
    if(!elder&&!m.low)m.egg(a*.151,1.502,.006,.012,.02,.012,trim,.85,6,4);
    // Arched brows and almond-shaped eyes. Eyelids, irises and glints share a
    // separate, vertically compressible bone so a blink never moves the glasses.
    const brow=elder?hair:s.hair;
    m.stroke([[a*.021,1.624,.149,.004],[a*.044,1.631,.144,elder?.013:.008],
      [a*.068,1.635,.135,elder?.012:.007],[a*.085,1.631,.124,.006],[a*.102,1.622,.108,.001]],brow,.007);
    m.joint=EYES;
    const x=a*.059,z=.138;
    m.egg(x,eyeY,z,.034,.021,.015,ivory,0,m.small+2,6,a*.09);
    m.egg(a*.056,eyeY,.151,.016,.019,.006,m.low?ink:iris,.18,m.small,6);
    if(!m.low)m.egg(a*.056,eyeY+.001,.156,.009,.014,.003,ink,0,8,6);
    if(!m.low)m.egg(a*.056+.004,eyeY+.008,.16,.0046,.005,.002,'#fffae7',0,5,3);
    m.stroke([[a*.026,1.575,.15,.002],[a*.043,1.593,.151,.0045],[a*.063,1.597,.146,.005],
      [a*.082,1.591,.139,.005],[a*.099,1.581,.128,.001]],ink,.004,0,4);
  }
  m.joint=HEAD;
  m.loft([[1.515,.008,.009,.154,0,.76],[1.526,.024,.021,.158,0,.95],
    [1.539,.019,.023,elder?.17:.16],[1.57,.012,.014,.146],[1.603,.006,.006,.137]],skin,{n:m.small});
  if(!elder){
    m.stroke([[-.041,1.49,.14,.001],[-.026,1.481,.149,.0045],[0,1.478,.153,.006],
      [.025,1.483,.149,.004],[.041,1.49,.14,.001]],role===0?'#572832':'#884337',.004);
    if(!m.low)m.egg(0,1.47,.15,.021,.006,.004,role===0?'#af6555':'#cf7966');
  }
  // Hair mass wraps the skull with a higher forehead and lower nape.
  m.loft([[1.545,.16,.155,-.013],[1.665,.168,.17,-.013],
    [1.73,.137,.148,-.01],[1.776,.077,.082,-.022],[1.789,.003,.003,-.02]],hair,{
    n:m.n+4,fold:.024,warp:([x,y,z],a,i)=>[x,y+(i===0?.146:i===1?.053:0)*cos(a),z]
  });
}

function hairAndHats(m,s,role){
  const {hair,coat,shadow,trim}=s;
  m.joint=HEAD;
  if(role===0){
    m.egg(0,1.718,.096,.102,.056,.055,hair,.05,m.small+2,5);
    // A deep hood curves around the temples and drops behind the braid.
    // Its front edge opens around the face. Both rings use the head joint.
    const hood=([x,y,z],a,i)=>{
      const front=cos(a);
      if(i<4)z-=Math.max(0,front)**2*(i===3?.18:.34);
      return [x,y+.016*cos(3*a+.7),z];
    };
    m.loft([[1.348,.207,.158,-.012],[1.41,.229,.196,-.019],[1.596,.216,.2,-.028],
      [1.731,.204,.214,-.017],[1.777,.171,.224,-.025],[1.867,.098,.121,-.089],[1.90,.002,.003,-.129]],
      '#502231',{n:m.low?10:18,warp:hood,fold:.055,shine:MANTLE});
    for(const a of [-1,1]){
      const hem=[[a*.211,1.391,.058],[a*.198,1.592,.08],[a*.163,1.724,.112],
        [a*.095,1.763,.165],[0,1.793,.204]];
      m.stroke(hem,'#351924',.027,.08,5);
      if(!m.low)m.stroke(hem.map(([x,y,z])=>[x,y-.008,z+.024]),trim,.005,.48,4);
    }
    // Twisted crown, high braided bun and a cascade over one shoulder.
    m.egg(-.014,1.76,-.105,.122,.113,.113,hair,.08,m.n);
    for(const a of [-1,1]){
      m.stroke([[a*.012,1.753,.059,.009],[a*.068,1.738,.08,.048],[a*.109,1.711,.087,.047],
        [a*.15,1.649,.05,.031],[a*.144,1.55,.059,.014],[a*.151,1.497,.073,.001]],hair,.032,.08,m.small);
      m.stroke([[0,1.68,.144,.009],[a*.068,1.698,.124,.009],[a*.122,1.699,.075,.008],
        [a*.156,1.66,.018,.006]],trim,.009,.66);
    }
    m.egg(0,1.679,.151,.018,.026,.008,trim,.65);
    m.egg(0,1.678,.158,.011,.016,.009,coat,JEWEL);
    const braid=[[.12,1.595,-.089],[.15,1.502,-.067],[.16,1.443,-.016],[.16,1.398,.062],
      [.171,1.35,.142],[.184,1.296,.182],[.181,1.239,.185],[.191,1.19,.17]];
    for(let i=0;i<braid.length;i++){
      const [x,y,z]=braid[i],r=.049-i*.002;
      m.egg(x+(i%2?.008:-.008),y,z,r,.059,r,hair,.1,m.small,4,i%2?.61:-.61);
    }
    m.egg(.19,1.151,.168,.026,.015,.029,trim,.65);
    m.stroke([[.19,1.145,.168,.025],[.196,1.102,.164,.019],[.219,1.071,.149,.002]],hair,.023);
  }else if(role===1){
    for(const a of [-1,1]){
      m.stroke([[a*.122,1.7,.04,.055],[a*.154,1.614,.02,.038],[a*.14,1.496,.062,.032],
        [a*.111,1.43,.092,.008]],hair,.04,.05,m.small);
      m.stroke([[a*.131,1.653,-.059,.05],[a*.151,1.546,-.081,.061],
        [a*.137,1.437,-.097,.05],[a*.195,1.388,-.059,.003]],hair,.052,.04,m.small);
    }
    // A soft bent crown, rolled brim and a small brass star pin.
    m.loft([[1.673,.168,.162,-.008],[1.685,.325,.272,-.021],[1.703,.321,.272,-.022],
      [1.73,.161,.152,-.012]],'#222034',{fold:.025,
      warp:([x,y,z],a)=>[x,y+x*.12+z*.04+.021*cos(a*3),z]});
    m.loft([[1.689,.328,.275,-.022],[1.695,.328,.275,-.022]],trim,{shine:.46,fold:.025,
      warp:([x,y,z],a)=>[x,y+x*.12+z*.04+.021*cos(a*3),z]});
    m.loft([[1.707,.173,.154,-.01],[1.758,.167,.147,-.01,-.018],[1.85,.14,.122,-.03,-.034],
      [1.91,.094,.087,-.044,-.11],[1.917,.043,.051,-.047,-.186],[1.846,.004,.006,-.049,-.271]],coat,
      {fold:.039,warp:([x,y,z],a,i)=>[x,y+x*(i<2?.085:.03),z]});
    m.loft([[1.721,.178,.161,-.01,-.006],[1.738,.177,.16,-.01,-.013]],trim,{shine:.62,warp:([x,y,z])=>[x,y+x*.095,z]});
    m.egg(.057,1.766,.142,.027,.031,.013,trim,.78);
    m.egg(.057,1.766,.157,.016,.019,.01,shadow,JEWEL);
    // A tapered beard and curved, separately modelled moustache.
    m.loft([[1.245,.004,.006,.215,-.04,1.08],[1.292,.055,.047,.182,-.018],
      [1.366,.102,.066,.133],[1.445,.121,.075,.098],[1.501,.126,.065,.072,0,.79]],hair,{fold:.075,n:m.n+3});
    for(const a of [-1,1]){
      m.stroke([[a*.123,1.534,.076,.023],[a*.117,1.466,.101,.038],
        [a*.089,1.391,.141,.041],[a*.098,1.338,.18,.002]],hair,.03,0,m.small);
      m.stroke([[a*.004,1.503,.17,.018],[a*.039,1.497,.169,.026],
        [a*.073,1.479,.163,.019],[a*.107,1.473,.151,.012],[a*.126,1.495,.139,.001]],'#d5cbb7',.023,.05,m.small);
    }
    m.stroke([[-.028,1.465,.176],[0,1.459,.18],[.028,1.465,.176]],'#674b3e',.004);
  }else{
    for(const a of [-1,1]){
      m.stroke([[a*.11,1.722,.06,.013],[a*.13,1.674,.048,.045],[a*.153,1.603,.018,.036],[a*.155,1.555,.012,.034],
        [a*.137,1.477,.051,.041],[a*.146,1.425,.085,.032],[a*.174,1.401,.092,.019],[a*.197,1.415,.082,.001]],hair,.037,.08,m.small);
      m.stroke([[a*.118,1.69,-.061,.019],[a*.139,1.56,-.071,.06],[a*.134,1.452,-.068,.048],
        [a*.176,1.398,-.039,.006]],hair,.047,.09,m.small);
      m.loop(a*.062,1.571,.166,.046,.041,bronze,.0055);
      if(!m.low)m.stroke([[a*.106,1.582,.163],[a*.138,1.592,.09],[a*.158,1.577,.002]],trim,.004,.6);
    }
    m.stroke([[-.018,1.571,.166],[0,1.582,.176],[.018,1.571,.166]],bronze,.005,.52);
    m.stroke([[-.111,1.717,.075,.01],[-.054,1.696,.119,.042],[.037,1.679,.135,.024],
      [.094,1.65,.112,.006]],hair,.032,.09,m.small);
    // Asymmetric moss beret and a curved quill.
    m.loft([[1.684,.158,.151,-.014],[1.728,.18,.17,-.014,.012],[1.764,.199,.17,-.03,.026],
      [1.807,.147,.117,-.038,.052],[1.82,.05,.052,-.05,.057],[1.821,.002,.003,-.05,.057]],coat,
      {fold:.035,warp:([x,y,z])=>[x,y-x*.15,z]});
    m.loft([[1.687,.165,.154,-.014],[1.703,.175,.162,-.014,.003]],trim,
      {shine:.55,warp:([x,y,z])=>[x,y-x*.15,z]});
    m.stroke([[.143,1.668,.117,.012],[.165,1.712,.121,.011],[.184,1.769,.106,.021],[.205,1.829,.075,.035],
      [.241,1.887,.014,.027],[.282,1.926,-.005,.001]],'#1c373b',.018,.12,m.small);
    m.stroke([[.15,1.677,.125,.006],[.215,1.749,.092,.019],
      [.271,1.812,.058,.018],[.327,1.83,.009,.001]],'#293849',.017,.09,6);
    m.egg(.149,1.683,.124,.019,.021,.013,trim,JEWEL);
    if(!m.low)m.stroke([[.149,1.683,.134],[.183,1.771,.126],[.208,1.823,.102],[.24,1.888,.04]],trim,.003,.48);
  }
}

function costume(m,s,role){
  const {coat,shadow,skin,shirt,belt,trim}=s,elder=role===1;
  const waist=elder?.182:.146,hem=[.295,.222,.478][role];
  m.joint=BODY;
  m.loft([[1.302,.083,.086],[1.39,.064,.067],[1.49,.07,.07,.01]],skin);
  m.loft([[.83,.183,.127],[.939,waist,.116],[1.021,waist-.006,.109],
    [1.12,waist+.017,.13,.01],[1.206,.197,.144,.012],[1.27,.211,.125],
    [1.308,.213,.102],[1.35,.124,.091],[1.36,.083,.082]],coat,{fold:.021});
  // A single pleated volume with an uneven hem and one weighted cloth bone.
  const blend=p=>[HEM,clamp((.9-p[1])/.56)**1.2];
  const drape=([x,y,z],a)=>[x,y+clamp((.86-y)*3)*
    (.043*cos(a)+.018*cos(5*a)-.025*sin(2*a)+.026*sin(13*a+role)),z];
  const skirt={shine:VESTMENT,tint:(c,p,a)=>{
    const panel=Math.abs(sin(a*.5))<.228;
    const gain=(panel?.52:1)*(.9+.12*cos(3*a+.26));
    return c.map(v=>v*gain);
  },n:m.low?12:m.high?32:22,fold:elder?.063:.082,blend,warp:drape};
  const width=role===2?.241:elder?.277:.296,depth=role===2?.196:.273;
  m.loft([[hem,.96*width,.96*depth,-.04,0,.68],[hem+.005,width,depth,-.04],
    [hem+.063,width*.989,depth*.989,-.039],[hem+.134,width*.96,depth*.944,-.035],
    [.7,.215,.169,-.013],[.835,.191,.144],[.937,waist+.003,.122]],coat,skirt);
  for(const [dy,h] of m.low?[[.023,.024]]:[[.02,.017],[.053,.006]]){
    m.loft([[hem+dy,width+.002,depth+.003,-.04],[hem+dy+h,width+.002,depth+.003,-.04]],trim,{...skirt,shine:.51});
  }
  m.loft([[.907,waist+.021,.135],[.923,waist+.022,.136],[.978,waist+.012,.125],[.985,waist+.008,.12]],belt);
  m.egg(0,.944,.14,.044,.035,.014,trim,.81);
  m.egg(0,.944,.152,.025,.02,.008,shadow,JEWEL);
  if(!m.low)m.egg(0,.944,.16,.012,.014,.006,trim,.65,6,4);
  // Raised collar, capelet, piping and jewel. The different cuts leave the
  // forearms free to carry a book or swing from the shoulder.
  const ash=['#311927','#171b31','#182c27'][role];
  const drop=[1.063,1.112,1.137][role];
  const cape={n:m.low?10:m.n+4,fold:.052,shine:MANTLE,
    warp:([x,y,z],a,i)=>[x,y+(i<2?.069*cos(a)-.028*sin(2*a)+.019*cos(7*a+.5):0),z]};
  m.loft([[drop,.351,.198,-.011],[drop+.043,.35,.192,-.009],
    [1.275,.321,.156,-.01],[1.329,.229,.106,-.02],[1.371,.13,.087,-.02],[1.388,.108,.081,-.02]],ash,cape);
  // Overlapping storm collar, with a second scalloped edge and raised nape.
  const collar={n:m.low?9:m.high?18:13,fold:.043,shine:MANTLE,
    warp:([x,y,z],a,i)=>[x,y+.018*sin(3*a-.7)-.032*cos(a)-.046*(i===0?Math.abs(sin(4*a)):0),z]};
  m.loft([[1.255,.366,.223,-.014],[1.314,.338,.215,-.013],
    [1.383,.229,.162,-.03],[1.449,.179,.146,-.053],[1.452,.148,.135,-.058]],coat,collar);
  if(!m.low)m.loft([[1.256,.369,.227,-.014],[1.264,.367,.226,-.014]],trim,
    {...collar,shine:.45,warp:(p,a)=>collar.warp(p,a,0)});
  m.loft([[drop+.001,.355,.202,-.011],[drop+.017,.354,.2,-.01]],trim,{...cape,shine:.43});
  m.loft([[1.33,.142,.131],[1.381,.12,.113],[1.421,.11,.092],
    [1.425,.085,.081]],role===0?coat:shirt,{fold:.045});
  m.egg(0,1.293,.212,.039,.052,.016,trim,.72);
  m.egg(0,1.293,.227,.025,.036,.014,role===0?'#ab3544':role===1?'#557d99':'#528879',JEWEL);
  for(const a of [-1,1]){
    if(!m.low)m.stroke([[a*.021,1.288,.224],[a*.082,1.267,.221],[a*.122,1.26,.211],[a*.179,1.261,.189],
      [a*.212,1.277,.143],[a*.234,1.308,.094]],trim,.005,.6);
    if(!m.low)m.stroke([[a*.066,1.216,.143],[a*.04,1.08,.14],[a*.026,.984,.124]],trim,.004,.52);
  }
  for(const y of m.low?[1.065]:[1.018,1.079,1.136])m.egg(0,y,.147+(y-1.10)*.19,.011,.011,.008,trim,.62,5,3);
  if(role===0){
    m.loop(-.129,.884,.135,.039,.043,trim,.009);
    for(const a of [-1,1]){
      const x=-.13+a*.022,h=.726+a*.026;
      m.stroke([[x,.856,.151],[x+a*.013,h,.19],[x+a*.045,h,.19]],trim,.008,.74);
      m.egg(x+a*.013,h,.19,.012,.014,.012,coat,JEWEL,5,3);
      if(!m.low)m.stroke([[x+a*.01,h+.023,.187],[x+a*.042,h+.023,.187]],trim,.007,.6);
    }
  }else if(role===2){
    m.stroke([[.186,1.322,.081],[.158,1.279,.158],[.102,1.23,.188],[.036,1.183,.187],
      [-.071,1.076,.164],[-.166,.93,.079]],belt,.019,.08,m.small);
  }
}
function limbs(m,s,role){
  const {shadow,coat,skin,trim}=s;
  for(let side=0;side<2;side++){
    const a=side?1:-1,x=a*.099,arm=ARM+side*2,leg=LEG+side*2;
    const holding=side===0&&role!==0;
    m.joint=leg;
    m.loft([[.128,.054,.057,0,x],[.347,.063,.064,-.01,x],[.438,.063,.064,0,x],
      [.54,.08,.08,0,x],[.761,.085,.097,0,x]],shadow,
      {n:m.small,blend:p=>[leg+1,clamp((.51-p[1])/.17)]});
    m.joint=leg+1;
    const leather='#38262a';
    m.loft([[.094,.06,.062,0,x],[.175,.063,.071,-.012,x],[.282,.076,.079,-.009,x],[.337,.073,.075,-.005,x]],leather,{n:m.small,shine:.1});
    m.loft([[.296,.08,.083,-.006,x],[.335,.082,.086,-.005,x]],s.belt,{n:m.small});
    m.joint=FOOT+side;
    m.loft([[.012,.063,.118,.043,x],[.037,.071,.137,.047,x],[.067,.073,.135,.047,x],
      [.102,.064,.103,.024,x],[.148,.058,.069,-.005,x],[.169,.049,.048,-.008,x]],leather,{shine:.12,n:m.small+2});
    if(!m.low)m.loft([[.006,.064,.126,.044,x],[.015,.071,.139,.047,x],[.034,.073,.139,.047,x]],'#2f2325',{n:m.small+2});
    m.joint=arm;
    const elbowX=a*(holding?.284:.267);
    m.loft([[1.028,.055,.057,.024,elbowX],[1.093,.067,.067,.009,a*.26],
      [1.178,.078,.079,0,a*.243],[1.228,.069,.074,0,a*.224],[1.294,.066,.072,0,a*.207]],
      coat,{n:m.small+1,fold:.042,blend:p=>[arm+1,clamp((1.115-p[1])/.108)]});
    m.joint=arm+1;
    if(holding){
      // Cradled folio and cuff move with the supporting arm.
      m.stroke([[-.274,1.055,.019,.064],[-.282,1.008,.109,.067],[-.24,.987,.199,.064],
        [-.184,1.002,.256,.052]],coat,.061,0,m.small);
      m.stroke([[-.226,.995,.217,.064],[-.188,1.001,.25,.059]],shadow,.06,0,m.small);
      m.stroke([[-.2,1.001,.246],[-.186,1.003,.257]],trim,.061,.46,m.small);
      folio(m,s,role);
      m.hand=true;
      m.egg(-.15,1.016,.26,.061,.039,.034,skin,0,m.small,4,.28);
      m.egg(-.158,1.048,.252,.023,.034,.021,skin,0,6,4,-.54);
      if(!m.low)for(let k=0;k<3;k++)m.egg(-.117-k*.006,1.035-.014*k,.279,.033,.009,.012,skin,0,6,4,.3);
    }else{
      const sx=a*.274;
      m.loft([[.835,.059,.059,.086,sx],[.92,.064,.068,.061,a*.276],[1.01,.066,.065,.028,elbowX],[1.102,.058,.054,.012,a*.26]],coat,{n:m.small,fold:.047});
      m.loft([[.82,.076,.073,.092,sx],[.845,.077,.077,.085,sx],[.919,.069,.069,.062,sx]],s.belt,{n:m.small+1});
      m.loft([[.838,.079,.079,.088,sx],[.854,.077,.078,.084,sx]],trim,{n:m.small+1,shine:.46});
      m.hand=true;
      m.egg(sx,.774,.102,.044,.079,.046,skin,0,m.small,5,a*-.14);
      m.egg(a*.248,.785,.139,.021,.044,.02,skin,0,6,4,-a*.29);
      if(!m.low)for(let k=-1;k<=1;k++)m.egg(sx,.733,.1+k*.018,.031,.039,.014,skin,0,5,4,a*.23);
    }
    m.hand=false;
  }
}

function folio(m,s,role){
  // Slightly tilted, rounded half-leather boards, paper block and gold tooling.
  const cover=role===1?'#412337':'#274238',x=role===1?-.118:-.128,w=role===1?.108:.087;
  const warp=([u,y,z])=>[u+.164*(y-1.105),y-.164*(u-x),z];
  for(const [z,d,c] of [[.191,.038,'#e1cba1'],[.154,.013,cover],[.229,.013,cover]]){
    const t=c===cover?1.236:1.229;
    m.loft([[.977,.0001,.0001,z,x],[.978,w*.94,d*.92,z,x],[t-.006,w,d,z,x],[t,w*.95,d*.97,z,x],[t+.001,.0001,.0001,z,x]],c,
      {n:8,shine:c===cover?BINDING:0,warp:([u,y,v])=>warp([x+Math.sign(u-x)*Math.sqrt(Math.abs((u-x)/w))*w,y,z+Math.sign(v-z)*Math.sqrt(Math.abs((v-z)/d))*d])});
  }
  m.stroke([[...warp([x-w,.976,.193]),.002],warp([x-w,.985,.193]),warp([x-w,1.228,.193]),[...warp([x-w,1.234,.193]),.002]],cover,.044,.09,m.small);
  for(const y of [1.063,1.204])m.stroke([warp([x-w+.01,y,.242]),warp([x+w-.015,y,.242])],s.trim,.004,.64);
  m.egg(x+.003,1.131,.244,.026,.034,.006,s.trim,.68,8,4);
  if(!m.low)m.egg(x+.003,1.131,.25,.015,.021,.004,s.shadow,JEWEL,6,4);
}

export function buildScholar(role,detail){
  const m=new Tailor(detail),s=CHARACTER_STYLES[role];
  if(!s||role===3)throw Error('Unknown scholar');
  // A radial contact shadow is part of the same indexed batch. Its sentinel
  // material uses alpha falloff and a stationary bone at floor height.
  m.joint=GROUND;
  for(let i=0;i<3;i++)for(let j=0;j<16;j++){
    const r=[0,.55,1][i],a=TAU*j/16;
    m.vertex([.4*sin(a)*r,.023,.315*cos(a)*r],[0,1,0],[.105,.06,.055],1,-1-[.51,.3,0][i]);
    if(i){const v=i*16+j,b=i*16+(j+1)%16;m.indices.push(v-16,b-16,b,v-16,b,v)}
  }
  costume(m,s,role);limbs(m,s,role);portrait(m,s,role);hairAndHats(m,s,role);
  return m.finish();
}
