// Geometry is batched by set. Only the Tokyo corridor carries trains.
import * as T from '../we-will-be-okay/vendor/three.module.min.mjs';
import {loadTown,townCamera} from './town.mjs';

const TAU=Math.PI*2;
const {sin,cos}=Math;
const point=(x,y,z)=>new T.Vector3(x,y,z);
const palette=new Map();
function rgb(n){
  if(!palette.has(n)) palette.set(n,[(n>>16)/255,((n>>8)&255)/255,(n&255)/255]);
  return palette.get(n);
}

// One batch per set, with directional cel shading and a separate light
// channel for shop windows, train headlights and the tower at dusk.
function batch(material,seed){
  const pts=[], colors=[], lights=[], ix=[];
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const pick=arr=>arr[Math.floor(rand()*arr.length)];
  function face(a,b,c,d,color,shade=1,light=0){
    const j=lights.length, [r,g,bv]=rgb(color);
    for(const p of d?[a,b,c,d]:[a,b,c]){
      pts.push(...p); colors.push(r*shade,g*shade,bv*shade); lights.push(light);
    }
    ix.push(j,j+1,j+2);
    if(d)ix.push(j,j+2,j+3);
  }
  // Centre in plan, elevation at the foot.
  function box(x,y,z,w,h,d,color,light=0){
    const l=x-w/2,r=x+w/2,b=z-d/2,f=z+d/2,t=y+h;
    const A=[l,y,b],B=[r,y,b],C=[r,y,f],D=[l,y,f];
    const E=[l,t,b],F=[r,t,b],G=[r,t,f],H=[l,t,f];
    face(A,B,F,E,color,.62,light);
    face(B,C,G,F,color,1,light);
    face(C,D,H,G,color,.83,light);
    face(D,A,E,H,color,.53,light);
    face(E,F,G,H,color,1.08,light);
  }
  function beam(a,b,w,color,light=0){
    const A=point(...a),B=point(...b),v=B.clone().sub(A).normalize();
    const u=point(0,1,0);
    if(Math.abs(v.y)>.95)u.set(1,0,0);
    u.cross(v).normalize().multiplyScalar(w/2);
    const k=u.clone().cross(v);
    function rim(p){return [[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j])=>p.clone().addScaledVector(u,i).addScaledVector(k,j).toArray())}
    const near=rim(A),far=rim(B);
    for(let i=0;i<4;i++)face(near[i],near[(i+1)%4],far[(i+1)%4],far[i],color,i===1?.55:.95,light);
  }
  function mesh(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('lit',new T.Float32BufferAttribute(lights,1));
    g.setIndex(ix);
    return new T.Mesh(g,material);
  }
  return {box,beam,face,rand,pick,mesh};
}

function railway(b){
  const {box,beam}=b,steel=0x435372;
  box(0,4,-10,9,1.25,510,0x888994);
  for(let z=-260;z<245;z+=16){
    box(0,0,z,3,4.1,1.7,0x999899);
    box(0,3,z,7,1,2,0xa2a2a8);
    for(const s of [-1,1]){
      box(4.15*s,5,z,.18,6.8,.18,steel);
      beam([4.15*s,10,z],[s*2.8,11.56,z],.13,steel);
      box(4.3*s,5,z,.18,1.15,16,0xb4bfca);
      box(4.39*s,4.25,z,.26,.2,16,0x647188);
      box(4.43*s,4.52,z,.19,.08,16,0xffd999,.72);
      box(1.92*s,10.66,z,.045,.055,16,steel);
      beam([1.92*s,10.7,z-8],[1.92*s,11.53,z],.04,steel);
      beam([1.92*s,10.7,z+8],[1.92*s,11.53,z],.04,steel);
    }
    box(0,11.5,z,8.5,.22,.23,steel);
  }
  for(let z=-260;z<245;z+=.85)box(0,5.25,z,6.45,.09,.25,0x5a4f57);
  for(const x of [-2.55,-1.31,1.31,2.55])box(x,5.34,-10,.12,.13,508,0xc9c8d1);
}

function train(mat){
  const b=batch(mat,91),{box}=b;
  const ink=0x212840,band=0x249d98;
  for(let i=0;i<6;i++){
    const z=i*16;
    box(0,0,z,2.86,3.22,15.73,0xd1dbea);
    box(0,3.22,z,2.74,.14,15.7,0x9eafbc);
    box(0,3.36,z,1.65,.34,6,0x80929f);
    box(0,.55,z,2.92,.38,15.77,band,.24);
    box(0,2.68,z,2.91,.13,15.76,band);
    for(const s of [-1,1]){
      box(0,-.36,z+s*5.2,2.55,.52,2.3,ink);
      for(let j=-5;j<=5;j++){
        const Z=z+j*1.33,door=j%4===0;
        if(door)box(s*1.44,.04,Z,.06,2.55,1.28,0x8e9aaa);
        box(s*1.47,1.12,Z,.065,1.39,1.19,ink);
        box(s*1.51,1.23,Z,.04,1.15,1.02,0x406987,.8);
        box(s*1.54,2.21,Z,.02,.09,.98,0xfff6ce,1.2);
        if(door)box(s*1.56,.04,Z,.05,2.57,.055,ink);
        else if(b.rand()>.43){
          box(s*1.54,1.23,Z,.045,.39,.48,ink);
          box(s*1.54,1.62,Z,.045,.22,.23,ink);
        }
      }
    }
    for(let j=-2;j<=2;j++)box(0,3.7,z+j*.82,1.35,.06,.48,0x5d6681);
  }
  box(0,1,-7.91,2.8,2.16,.14,ink);
  box(0,1.28,-8,2.59,1.23,.09,0x487094,.35);
  box(0,1.25,-8.06,.12,1.4,.1,ink);
  box(0,2.76,-8.04,.96,.2,.08,0xffad41,1.2);
  for(const x of [-1,1])box(x,.6,-7.98,.46,.21,.13,0xfffceb,1.5);
  return b.mesh();
}

function house(b,x,y,z,w,h,d){
  const {face,box,pick,rand}=b;
  const roof=pick([0x355174,0x536078,0x39768a,0x777885,0xa75548,0x454e69]);
  box(x,y,z,w,h,d,pick([0xe9d8b1,0xb9ceca,0xd7d2c6,0xd2b195]));
  const e=y+h, l=x-w*.57,r=x+w*.57;
  for(const s of [-1,1]){
    const f=z+s*d*.56;
    face([l,e,f],[r,e,f],[r,e+1.6,z],[l,e+1.6,z],roof,s>0?.91:.6);
    face([x+s*w/2,e,z-d/2],[x+s*w/2,e,z+d/2],[x+s*w/2,e+1.55,z],null,0xd8cfbf);
    for(let j=1;j<h-1;j+=2.9){
      box(x,y+j,z+s*d*.5,w*.74,1.22,.09,0x4a6170,rand()>.26?.98:0);
      box(x+s*w*.5,y+j,z,.09,1.22,d*.62,0x35485c,rand()>.45?.95:0);
      box(x,y+j,z+s*d*.51,.15,1.22,.14,0x474058);
    }
  }
}

// Four painted tree crowns share a single texture. Set their roots in world
// space so the foliage has parallax in the tracking shots and aerial views.
function foliageAtlas(){
  const c=document.createElement('canvas');
  c.width=1536;c.height=512;
  const g=c.getContext('2d',{willReadFrequently:true});
  let seed=123;
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const palettes=[
    ['#102d37','#1d4442','#2e6050','#467451','#87a65d'],
    ['#1f4145','#36644a','#478041','#76a739','#b3ce5e'],
    ['#103338','#21594c','#30765c','#61945a','#aac858'],
    ['#753654','#ba607e','#df8faa','#ffc9ce','#fff1e8']
  ];
  for(let i=0;i<4;i++){
    const cedar=i===0;
    g.save();g.translate(384*i+192,510);
    g.fillStyle='#352833';g.fillRect(-6,-347,12,347);
    for(let j=0;j<115;j++){
      const u=j/115,a=TAU*rand(),p=(1-u)**.79;
      const x=cedar?(j%2?1:-1)*p*(54+rand()*87):cos(a)*Math.sqrt(rand())*132*Math.sin(Math.PI*(.15+u*.73));
      const y=cedar?-90-u*395:-112-u*320;
      const r=cedar?9+36*p:40+rand()*19;
      g.strokeStyle='#3d3431';g.lineWidth=2+4*p;g.beginPath();g.moveTo(0,y+39);g.lineTo(x,y);g.stroke();
      for(let k=0;k<160;k++){
        const ang=rand()*TAU,d=Math.sqrt(rand()),dx=d*cos(ang),dy=d*sin(ang);
        const tone=Math.max(0,Math.min(4,Math.floor(1.42+u*1.24+rand()*.92-1.7*dy)));
        g.fillStyle=palettes[i][tone];
        const size=(.033+rand()*.163)*r;
        g.beginPath();g.ellipse(x+r*dx,y+r*dy*(cedar?.58:1),size,size*.73,ang,0,TAU);g.fill();
      }
    }
    g.restore();
  }
  const map=new T.CanvasTexture(c);
  map.minFilter=T.LinearMipmapLinearFilter;
  return map;
}

function grove(trees,material){
  const positions=[],atlas=[],corners=[],indices=[];
  for(const [x,y,z,h,type,shade] of trees){
    const j=atlas.length/2;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      positions.push(x,y,z);
      corners.push((u-.5)*h*(type===0?.56:.86),v*h,shade);
      atlas.push((type+u*.99+.005)/4,v);
    }
    indices.push(j,j+1,j+2,j,j+2,j+3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(atlas,2));
  geo.setAttribute('corner',new T.Float32BufferAttribute(corners,3));
  geo.setIndex(indices);
  return new T.Mesh(geo,material);
}

function city(b){
  const {box,beam,rand,pick,face}=b;
  box(0,-.6,0,590,.6,590,0x4d5570);
  for(let i=-11;i<=11;i++)for(let j=-12;j<=12;j++){
    if(!i||i===2&&j===-4)continue;
    const x=i*21,z=j*21,w=10+rand()*7,d=12+rand()*6;
    const h=Math.floor((rand()**2*(Math.abs(i)>3?88:23)+10)/3)*3;
    const wall=pick([0xabbcd2,0xe6d9d1,0x8894b2,0xc3cddd,0xb19fa4,0x6693ad]);
    box(x,0,z,w,h,d,wall);
    box(x+1,h,z,4,2.3,5,0x8691ae);
    if(rand()>.67)box(x+1,h+2.3,z,.3,4,.3,0x434c67);
    const hi=Math.abs(i)<5&&Math.abs(j)<9;
    for(let k=2;k<h-2;k+=hi?3:6){
      for(const s of [-1,1]){
        const y=k+(hi?1.8:3.7),c=pick([0x486681,0x6986a2,0x5b7998]),lit=rand()<.32?.89:0;
        const a=x+s*w*.506,f=z+s*d*.506;
        face([a,k,z-d*.44],[a,y,z-d*.44],[a,y,z+d*.44],[a,k,z+d*.44],c,s<0?.66:1,lit);
        face([x-w*.44,k,f],[x+w*.44,k,f],[x+w*.44,y,f],[x-w*.44,y,f],c,.86,rand()<.31?.87:0);
      }
    }
    if(hi){
      for(let a=-2;a<=2;a++){
        box(x+a*w*.16,1,z,.23,h-1,d*1.02,wall);
        box(x,1,z+a*d*.16,w*1.02,h-1,.23,wall);
      }
      const sign=pick([0xf2445a,0x05a6df,0xfda72e,0x4263eb]);
      box(x,h*.46,z+d*.5,1.46,h*.44,.58,sign,.59);
      for(let k=h*.5;k<h*.86;k+=1.54)box(x,k,z+d*.53,.74,.68,.18,0xffeee0,1);
      box(x,3.3,z,w+.5,.68,d+.6,sign,.73);
    }
  }
  // Open lattice observation tower seen through the train windows.
  const tx=42,tz=-84;
  const corner=(i,y)=>{
    const span=1.2+10*(1-y/91)**3;
    return [tx+span*(i%4<2?1:-1),y,tz+span*(i%4===0||i%4===3?1:-1)];
  };
  for(let y=0;y<90;y+=4.5){
    const c=y>=54&&Math.floor(y/9)%2?0xfff4df:0xff401e;
    for(let i=0;i<4;i++){
      const a=corner(i,y),d=corner(i+1,y);
      beam(a,corner(i,y+4.5),.77,c,.69);
      beam(a,d,.39,c,.62);
      beam(a,corner(i+1,y+4.5),.32,c,.68);
      beam(d,corner(i,y+4.5),.29,c,.68);
    }
  }
  for(const y of [47,73]){
    const w=y===47?13:7;
    box(tx,y,tz,w,4,w,0xe94824,.72);
    box(tx,y+1,tz,w+.3,1.9,w+.3,0xffd996,1.15);
  }
  for(let i=0;i<6;i++)box(tx,90+3*i,tz,.93,3,.93,i%2?0xff5530:0xffffff,.83);
  railway(b);
}

// The foreground stairway is a separate set so the sight line stays open.
function steps(b,tree){
  const {box,beam,rand}=b;
  for(let j=0;j<38;j++){
    box(0,-1,-j*.5,5,1+j*.2,.51,0x9096a6);
    box(0,j*.2,-j*.5+.21,5,.024,.08,0xe8dbbe);
  }
  for(const s of [-1,1]){
    for(const h of [.44,.96])beam([2.28*s,h,0],[2.28*s,h+7.4,-18.5],.075,0xe03028,.29);
    for(let i=0;i<38;i+=4)box(2.28*s,i*.2,-i*.5,.085,1,.085,0xf13723,.28);
    for(let j=0;j<5;j++){
      const z=-j*5;
      box(4*s,-2,z,3,2.7+2*j,5,0x626579);
      house(b,s*8,j*2,z,7,6,5);
      box(3*s,j*2,z,.21,8,.21,0x3d4152);
      for(let k=0;k<4;k++)beam([s*3,j*2+7-k*.27,z],[s*3,j*2+9-k*.27,z-5],.023,0x262944);
      tree(s*(4.3+rand()),j*2,z,5.8+rand()*3,3,1);
      tree(s*4.4,j*2,z-1.4,3.6,2,.85);
    }
  }
  box(0,6.9,-28,25,.52,19,0x9598ac);
}

// The film uses display-referred colours to match the hand-drawn sky.
// Haze is evaluated at each vertex, with windows coming on at twilight.
const vertexShader=`
  attribute vec3 color;
  attribute float lit;
  uniform vec3 tint, fog;
  uniform float dusk, haze;
  varying vec3 ink;
  void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    vec3 c=color*tint;
    c+=vec3(.043,.075,.145)*(1.-color)*dusk;
    c=mix(c, color*vec3(1.18,.91,.83)+vec3(.05,.015,.03),min(lit*1.3,1.)*dusk);
    if(lit>.75)c=mix(c,vec3(1.,.80,.51)*lit,dusk);
    if(lit>.75)c+=vec3(.54,.26,.08)*dusk;
    ink=mix(c,fog,1.-exp(-haze*max(-p.z-7.,0.)));
    gl_Position=projectionMatrix*p;
  }`;
export function createPlaces(){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
  const camera=new T.PerspectiveCamera(55,1,.09,4200), sets=new Map();
  const uniforms={};
  for(const k of ['tint','fog']) uniforms[k]={value:new T.Vector3()};
  for(const k of ['dusk','haze']) uniforms[k]={value:0};
  const mat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader,
    fragmentShader:'varying vec3 ink; void main(){gl_FragColor=vec4(ink,1.);}'});
  const atlas=foliageAtlas();
  const foliage=new T.ShaderMaterial({
    uniforms:{...uniforms,atlas:{value:atlas}},
    vertexShader:`
    uniform float haze;
    attribute vec3 corner;
    varying vec2 st;
    varying float mist,shade;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      // Root the sprite in the hillside, including on steep flyovers.
      p.xy+=corner.xy;
      st=uv;shade=corner.z;
      mist=1.-exp(-haze*max(-p.z-6.,0.));
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader:`
    uniform sampler2D atlas;
    uniform vec3 tint,fog;
    uniform float dusk;
    varying vec2 st;
    varying float mist,shade;
    void main(){
      vec4 c=texture2D(atlas,st);
      if(c.a<.42)discard;
      vec3 leaf=c.rgb*tint*shade+vec3(.025,.059,.11)*dusk;
      gl_FragColor=vec4(mix(leaf,fog,mist),1.);
    }`
  });
  function build(name){
    if(sets.has(name))return sets.get(name);
    const scene=new T.Scene(),b=batch(mat,333);
    const trees=[];
    ({metro:city,steps})[name](b,(...point)=>trees.push(point));
    scene.add(b.mesh());
    if(trees.length)scene.add(grove(trees,foliage));
    const cars=[];
    if(name==='metro'){
      for(const side of [-1,1]){
        const m=train(mat);
        if(side===1)m.rotation.y=Math.PI;
        m.position.set(side*1.94,5.86,0);
        scene.add(m);cars.push(m);
      }
    }
    const set={scene,cars};sets.set(name,set);return set;
  }
  let town, disposed=false;
  const ready=loadTown().then(place=>{
    if(disposed)place.dispose();
    else town=place;
  }).catch(error=>console.warn('Itomori could not load. Using illustrated scenery.',error));
  return {
    ready,
    resize(w,h){
      renderer.setSize(w,h,false);
      camera.aspect=w/h;
    },
    paint(g,w,h,frame,sky){
      const {name,fov,trainZ,otherZ,light}=frame;
      let {eye,target}=frame;
      if(name==='town'&&!town)return false;
      const {scene,cars=[]}=name==='town'?town:build(name);
      if(name==='town')({eye,target}=townCamera(frame,town.ground));
      camera.far=name==='town'?4200:980;
      camera.near=name==='town'?.5:.09;
      if(cars.length){
        cars[0].position.z=trainZ;
        cars[1].position.z=otherZ;
      }
      camera.position.fromArray(eye);
      camera.fov=Math.min(86,fov+Math.max(0,1-camera.aspect)*32);
      camera.lookAt(...target);
      camera.updateProjectionMatrix();
      const slope=(target[1]-eye[1])/Math.hypot(eye[0]-target[0],eye[2]-target[2]);
      const horizon=.5+slope*.5/Math.tan(camera.fov*Math.PI/360);
      sky(horizon);
      if(name==='town'){
        town.update(frame,renderer.domElement.height);
        if(frame.reflect)town.reflect(renderer,camera);
      }
      else{
        for(const k of ['tint','fog'])uniforms[k].value.fromArray(light[k]);
        uniforms.dusk.value=light.dusk;
        uniforms.haze.value=.0056;
      }
      renderer.render(scene,camera);
      g.drawImage(renderer.domElement,0,0,w,h);
      return true;
    },
    dispose(){
      disposed=true;
      town?.dispose();
      for(const {scene} of sets.values())scene.traverse(m=>m.geometry?.dispose());
      sets.clear();atlas.dispose();foliage.dispose();mat.dispose();renderer.dispose();renderer.forceContextLoss();
    }
  };
}
