
const $=id=>document.getElementById(id), canvas=$('view'), entry=$('enter'), hint=$('hint');
const language=CourtyardStrings.resolveLang(new URLSearchParams(location.search).get('lang'));
const labels=CourtyardStrings.getCourtyardStrings(language);
document.documentElement.lang=language;
document.title=labels.title;
document.querySelector('#veil h1').textContent=labels.title;
canvas.setAttribute('aria-label',labels.canvasAria);
entry.textContent=labels.loading;
$('help').textContent=labels.helpDesktop;
$('intro').textContent=labels.intro;
$('meadowEntry').textContent=labels.startMeadow;
$('sound').textContent=labels.soundOn;
$('turn').textContent=labels.tryLatch;
for(const [key,label] of Object.entries({KeyW:labels.moveForward,KeyA:labels.moveLeft,KeyS:labels.moveBack,KeyD:labels.moveRight})){
  document.querySelector('[data-dir="'+key+'"]').setAttribute('aria-label',label);
}
const library=$('three');
async function loadThree(){
  if(library.dataset.module)return import(new URL(library.dataset.module,document.baseURI).href);
  const url=URL.createObjectURL(new Blob([library.textContent],{type:'text/javascript'}));
  try{return await import(url);}finally{URL.revokeObjectURL(url);}
}
const T=await loadThree();
const scene=new T.Scene();
scene.background=new T.Color(0x7bbfdf);
scene.fog=new T.FogExp2(0xaed6db,.00385);
const camera=new T.PerspectiveCamera(55,1,.075,1100), reflected=camera.clone();
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.outputColorSpace=T.SRGBColorSpace;
renderer.toneMapping=T.NeutralToneMapping;
renderer.toneMappingExposure=1.13;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const fill=new T.HemisphereLight(0xd4edff,0x6d8f82,1.65);
const sun=new T.DirectionalLight(0xffe8bf,2.88);
sun.castShadow=true;
renderer.shadowMap.autoUpdate=false;
Object.assign(sun.shadow.camera,{left:-36,right:36,top:36,bottom:-36,near:1,far:184});
sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00019;sun.shadow.normalBias=.026;
scene.add(fill,sun,sun.target);
const time={value:0}, reduced=matchMedia('(prefers-reduced-motion: reduce)');
const v=(x,y,z)=>new T.Vector3(x,y,z);
const compressed=Uint8Array.from(atob($('mesh').textContent.trim()),c=>c.charCodeAt(0));
const bytes=await new Response(new Blob([compressed]).stream()
  .pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
const header=new DataView(bytes).getUint32(0,true), start=4+Math.ceil(header/4)*4;
const objects=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,4,header)));
async function packedTexture(id, repeat, srgb) {
  const texture = await new T.TextureLoader().loadAsync(document.getElementById(id).textContent.trim());
  if (srgb) texture.colorSpace = T.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}
const [wearMap, floorMap, canopyMap] = await Promise.all([
  packedTexture('wear', true, false), packedTexture('poolBed', true, true),
  packedTexture('canopy', false, true)
]);
// World-space masks keep the chipped finish the same physical size on slabs, beams and instanced bays.
function finish(mat, kind) {
  const compile = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = shader => {
    compile(shader);
    shader.uniforms.wearMap = {value: wearMap};
    shader.vertexShader = 'varying vec3 finishP, finishN;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', `
      vec4 finishPos = vec4(transformed,1.0);
      vec3 finishNormal = normal;
      #ifdef USE_INSTANCING
        finishPos = instanceMatrix * finishPos;
        finishNormal = normalize(mat3(instanceMatrix)*finishNormal);
      #endif
      finishP = (modelMatrix*finishPos).xyz;
      finishN = normalize(mat3(modelMatrix)*finishNormal);
      #include <project_vertex>`);
    shader.fragmentShader = 'uniform sampler2D wearMap; varying vec3 finishP,finishN;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
      vec3 w = pow(abs(normalize(finishN)),vec3(5.0));
      w /= max(.001,w.x+w.y+w.z);
      vec3 h = texture2D(wearMap, finishP.zy*.24+vec2(.13,.38)).rgb*w.x
             + texture2D(wearMap, finishP.xz*.24+vec2(.54,.23)).rgb*w.y
             + texture2D(wearMap, finishP.xy*vec2(.24,-.24)).rgb*w.z;
      float chips = smoothstep(.35,.71,h.r + .16*(h.b-.5));
      float damp = (1.-smoothstep(.16,1.04,finishP.y+.26*h.r)) * (.55+.45*h.b);
      ` + (kind==='glass' ? `
        vec3 viewDir=normalize(cameraPosition-finishP);
        vec3 reflectedRay=reflect(-viewDir,normalize(finishN));
        float skyLight=smoothstep(-.08,.41,reflectedRay.y+.035*(h.b-.5));
        float dirt=smoothstep(.68,.96,h.r)*.42+.17*smoothstep(.65,.94,h.b);
        diffuseColor.rgb=mix(diffuseColor.rgb*.64,diffuseColor.rgb*1.24+vec3(.035,.061,.072),skyLight);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.28,.20),dirt);
      ` : kind==='iron' ? `
        float oxide=smoothstep(.12,.68,h.r*.84+.53*h.b);
        vec3 paint=diffuseColor.rgb*vec3(.67,.74,.74);
        vec3 rust=mix(vec3(.083,.032,.014),vec3(.36,.122,.031),h.g*.78+h.r*.22);
        diffuseColor.rgb=mix(paint,rust,oxide)*(.79+.38*h.g);
        diffuseColor.rgb+=vec3(.17,.099,.051)*smoothstep(.77,.90,h.g)*oxide;
      ` : `
        vec3 chalk = diffuseColor.rgb*(1.04-.24*smoothstep(.44,.82,h.b));
        vec3 aggregate=mix(vec3(.19,.185,.146),vec3(.39,.36,.263),h.g);
        diffuseColor.rgb=mix(chalk,aggregate,chips*(.65+.29*h.r))*(.925+.15*h.g);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.106,.143,.082),damp*.49);
      `) ).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+.14*(h.g-.4)+.12*chips,.18,1.);`);
  };
  mat.customProgramCacheKey = () => key + '/finish/' + kind;
  return mat;
}


const materials=new Map();
function material(meta){
  if(materials.has(meta.material))return materials.get(meta.material);
  const plant=meta.kind==='06', glass=meta.material.startsWith('Old glass');
  const stone=/^(West|East) ·/.test(meta.material);
  const pigment=stone?new T.Color(meta.material.includes('trim')?0xbfc3a8:0xb7bb9e):new T.Color().setRGB(...meta.color);
  const m=new T.MeshStandardMaterial({
    color:pigment,roughness:stone?.78:meta.rough,metalness:glass?.13:meta.metal,
    side:plant?T.DoubleSide:T.FrontSide,
  });
  const wing=['02','03'].includes(meta.kind);
  m.onBeforeCompile=s=>{
    s.uniforms.clock=time;
    const sway=plant?'float breeze=sin(clock*1.68+position.x*.4+position.z*.43)+.42*sin(clock*3.1+position.z*.93); transformed.x+=breeze*.043; transformed.z+=breeze*.022; transformed.y+=breeze*.013;':'';
    s.vertexShader='uniform float clock; varying vec3 localPoint;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nlocalPoint=position;\n'+sway);
    s.fragmentShader='varying vec3 localPoint;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float mottling=sin(localPoint.x*9.1+sin(localPoint.z*4.3+localPoint.y*5.3)*1.7)*sin(localPoint.y*8.4+localPoint.z*6.1);
      diffuseColor.rgb *= ${(plant||glass)?'1.+.05*mottling':'.94+.085*mottling+.025*sin(localPoint.x*87.+localPoint.y*99.)'};
    `);
    if(wing){
      s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nfloat cover = 1. - .73 * smoothstep(0.2,2.9,localPoint.x);\nreflectedLight.directDiffuse *= cover; reflectedLight.directSpecular *= cover;');
    }
  };
  m.customProgramCacheKey=()=>[plant?'foliage':glass?'glass':'ruin',wing].join('/');
  if(stone || meta.material.includes('limestone'))finish(m,'plaster');
  else if(glass)finish(m,'glass');
  else if(/^(Steel|Sash)/.test(meta.material))finish(m,'iron');
  materials.set(meta.material,m);
  return m;
}

const COURT={xScale:1.42,zScale:1.37,cx:0,cz:-9,waterX:54.6,waterZ:40.5,ringScale:1.44};
const expandX=x=>COURT.cx+(x-COURT.cx)*COURT.xScale;
const expandZ=z=>COURT.cz+(z-COURT.cz)*COURT.zScale;
const extraWalls=[];
const entryPassages=[];
const stoneColor=0xb7bb9e;
const dryTint=0x847c57;
const northWing=new T.Group();
northWing.name='Original north wing and canopy ruins';
const oldJoints=[[-21.22,-8.27],[14.91,-18.04]];
const oldChord=v(oldJoints[1][0]-oldJoints[0][0],0,oldJoints[1][1]-oldJoints[0][1]);
const northOpening=Math.asin(oldChord.length()/(2*COURT.waterX*COURT.ringScale));
northWing.rotation.y=Math.atan2(oldChord.z,oldChord.x);
const northAnchor=v(0,0,COURT.cz-COURT.waterZ*COURT.ringScale*Math.cos(northOpening));
const oldMidpoint=v((oldJoints[0][0]+oldJoints[1][0])/2,0,(oldJoints[0][1]+oldJoints[1][1])/2);
northWing.position.copy(northAnchor).sub(oldMidpoint.applyAxisAngle(v(0,1,0),northWing.rotation.y));
scene.add(northWing);
northWing.updateMatrix();
function onNorthWing(x,z){
  const point=v(x,0,z).applyMatrix4(northWing.matrix);
  return [point.x,point.z];
}
function ringPoint(angle){
  return v(Math.sin(angle)*COURT.waterX*COURT.ringScale,0,
    COURT.cz-Math.cos(angle)*COURT.waterZ*COURT.ringScale);
}
const rimAngles=[97,175,260].map(angle=>T.MathUtils.degToRad(angle));
const breachAngle=T.MathUtils.degToRad(62);
// Resample the perimeter by arc length. The rise, window spacing and depth of a bay use their original dimensions.
function ringPath(){
  const dense=[{distance:0,angle:northOpening}];
  let previous=ringPoint(northOpening),distance=0;
  for(let i=1;i<=1500;i++){
    const angle=T.MathUtils.lerp(northOpening,Math.PI*2-northOpening,i/1500);
    const p=ringPoint(angle);distance+=p.distanceTo(previous);previous=p;
    dense.push({distance,angle});
  }
  const count=Math.round(distance/3.73),points=[];
  let j=1;
  for(let i=0;i<=count;i++){
    const target=distance*i/count;
    while(dense[j].distance<target)j++;
    const a=dense[j-1],b=dense[j];
    points.push(ringPoint(T.MathUtils.lerp(a.angle,b.angle,(target-a.distance)/(b.distance-a.distance))));
  }
  return points;
}
function nearestBay(path,angle){
  const target=ringPoint(angle);
  let nearest=0,best=Infinity;
  for(let i=0;i+1<path.length;i++){
    const d=path[i].clone().lerp(path[i+1],.5).distanceToSquared(target);
    if(d<best){nearest=i;best=d;}
  }
  return nearest;
}
let collapseView;



function annulus(name, rx, rz, from, to, innerY, outerY, mat) {
  const steps=384, p=[],f=[];
  for(let i=0;i<=steps;i++){
    const a=2*Math.PI*i/steps;
    const x=Math.sin(a)*rx,z=Math.cos(a)*rz;
    p.push(x*from,innerY,COURT.cz+z*from,x*to,outerY,COURT.cz+z*to);
    if(i<steps){const j=i*2;f.push(j,j+2,j+3,j,j+3,j+1);}
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setIndex(f);geo.computeVertexNormals();
  const obj=new T.Mesh(geo,mat);
  obj.name=name;obj.receiveShadow=true;scene.add(obj);
}
function addCourtyardGround(){
  const bank=surface(dryTint),edge=surface(0x898b64);
  for(const m of [bank,edge]){m.side=T.DoubleSide;finish(m,'plaster');}
  const bed=box('Flood bed and outer earth',0,-.90,COURT.cz,357,.46,302,bank);
  bed.castShadow=false;
  annulus('Soft waterline',COURT.waterX,COURT.waterZ,1,1.017,-.013,.164,edge);
  annulus('Earth under meadow',COURT.waterX,COURT.waterZ,1.017,1.60,.164,.164,bank);
}

function buildRing(){
  const path=ringPath(),count=path.length-1;
  const gateBays=new Set(rimAngles.map(angle=>nearestBay(path,angle)));
  const breakBay=nearestBay(path,breachAngle);
  const stone=surface(stoneColor,.78),trim=surface(0xbfc3a8,.78),sill=surface(0x949a7e);
  const dark=surface(0x263d3e,.89), frame=surface(0x535b4f,.64,.16);
  const glass=[surface(0x43616b,.27,.12),surface(0x546d75,.32,.12),surface(0x344e53,.38,.10)];
  const rust=surface(0x98724d,.66,.17);
  for(const m of [stone,trim,sill])finish(m,'plaster');
  for(const m of glass)finish(m,'glass');
  for(const m of [frame,rust])finish(m,'iron');
  const pools=new Map(),proxy=new T.Object3D(),rng=gardenRandom(72611);
  function groupFor(m,section){
    if(!pools.has(section))pools.set(section,new Map());
    const mats=pools.get(section);
    if(!mats.has(m))mats.set(m,[]);
    return mats.get(m);
  }
  const sprigs=[],stemFaces=[];
  function clump(x,z,y){
    for(let i=0;i<10;i++){
      const a=rng()*6.283,r=rng()*.46,h=.12+rng()*.58;
      const qx=x+r*Math.sin(a),qz=z+r*Math.cos(a);
      const lean=(rng()-.5)*h*.85,w=.022+rng()*.058, j=sprigs.length/3;
      sprigs.push(qx-w,y,qz,qx+w,y,qz,qx+lean+w*.38,y+h*.65,qz+.06,qx+lean-w*.38,y+h*.65,qz+.06,qx+lean*1.28,y+h,qz+.14);
      stemFaces.push(j,j+1,j+2,j,j+2,j+3,j+3,j+2,j+4);
    }
  }
  for(let i=0;i<count;i++){
    const a=path[i],b=path[i+1],center=a.clone().lerp(b,.5);
    const line=b.clone().sub(a),w=line.length(),angle=Math.atan2(-line.z,line.x);
    const tangent=line.normalize(),out=v(tangent.z,0,-tangent.x);
    const passage=gateBays.has(i);
    const hall=[3.98,4.38,4.77,4.17,4.63][Math.floor(i/12)%5];
    if(i===breakBay){
      const edge=path[i+2],middle=a.clone().lerp(edge,.5);
      const across=a.clone().sub(edge).normalize(),outside=v(-across.z,0,across.x);
      buildCollapse({center:middle,tangent:across,out:outside,width:a.distanceTo(edge),hall,depth:3.1});
      collapseView={center:middle,out:outside,tangent:across};
      i++;
      continue;
    }
    const d=2.95+(i%3)*.35;
    function point(l,depth){return center.clone().addScaledVector(tangent,l).addScaledVector(out,depth);}
    function bar(m,x,y,z,sx,sy,sz,tilt=0){
      const p=point(x,z);
      proxy.position.set(p.x,y,p.z);
      proxy.rotation.set(0,angle,0);
      if(tilt)proxy.rotateZ(tilt);
      proxy.scale.set(sx,sy,sz);
      proxy.updateMatrix();
      groupFor(m,Math.floor(i/12)).push(proxy.matrix.clone());
    }
    function block(x0,x1,depth,r){
      const q=point(x0,depth),p=point(x1,depth);
      extraWalls.push([[q.x,q.z],[p.x,p.z],r]);
    }
    function arch(rad,y,z,m){
      const steps=15;
      for(let f=0;f<steps;f++){
        const u=f*Math.PI/steps,g=(f+1)*Math.PI/steps,c=(u+g)/2;
        bar(m,Math.cos(c)*rad,y+Math.sin(c)*rad,z,2*rad*Math.sin((g-u)/2)+.04,.152,.25,c+Math.PI/2);
      }
    }
    // Each segment is a radial bay. Walls and thresholds share the same collision line.
    const span=w*.93,half=w*.5;
    if(passage){
      entryPassages.push({inner:point(0,-1.40).toArray(),outer:point(0,d+1.15).toArray()});
      bar(stone,0,(hall+2.52)/2,.18,w+.1,hall-2.52,.52);
      bar(stone,0,(hall+2.52)/2,d,w+.1,hall-2.52,.49);
      arch(w*.37,2.30,-.09,trim);arch(w*.37,2.30,d+.17,trim);
      for(const sign of [-1,1]){
        const x=sign*w*.446;
        bar(stone,x,1.28,.12,w*.17,2.56,.72);
        bar(stone,x,1.28,d,w*.17,2.56,.60);
        block(sign*w*.36,sign*half,.12,.40);block(sign*w*.36,sign*half,d,.36);
      }
    }else{
      bar(stone,0,hall*.5-.03,.2,w+.045,hall+.06,.54);
      bar(stone,0,hall*.47,d,w+.08,hall*.94,.45);
      block(-half,half,.2,.52);block(-half,half,d,.47);
      const y=i%5===3?1.69:1.86, ww=span*.76;
      bar(dark,0,y,-.092,ww,1.95,.052);
      bar(dark,0,y,d+.237,ww,1.89,.042);
      for(let k=0;k<5;k++)for(let pane=0;pane<3;pane++){
        const x=ww*((k+.5)/5-.5),h=y+(.62*(pane-1));
        if(rng()>.16){
          const m=glass[rng()<.69 ? 0 : rng()<.55 ? 2 : 1];
          bar(m,x,h,-.133,ww/5-.038,.595,.026);
          bar(m,x,h,d+.256,ww/5-.038,.575,.023);
        }
      }
      for(let k=0;k<=5;k++){
        const x=ww*(k/5-.5);
        bar(frame,x,y,-.171,.025,1.96,.053);bar(frame,x,y,d+.28,.026,1.89,.055);
      }
      bar(trim,0,y-.99,-.16,ww+.24,.12,.26);
      if(i%3!==2)arch(ww*.5,2.81,-.16,trim);
      for(const h of [y-.31,y+.31])bar(frame,0,h,-.172,ww+.025,.031,.047);
      if(i%23===12 || i%23===13){
        bar(frame,0,y-.08,-.218,ww*.69,1.73,.087);
        for(let j=0;j<11;j++)bar(sill,0,y-.84+j*.144,-.271,ww*.68,.032,.03);
      }
      const root=point((rng()-.5)*w*.65,-.78);
      if(i%5!==4)clump(root.x,root.z,.165);
    }
    bar(trim,-half,1.81,-.06,.28,3.53,.47);
    bar(sill,-half,.28,-.16,.43,.32,.55);
    bar(stone,0,hall-.06,d*.53,w+.08,.20,d+.72);
    bar(trim,0,3.36,-.112,w+.1,.16,.56);
    bar(trim,0,hall+.10,-.09,w+.09,.12,.56);
    bar(stone,0,hall+.26,.03,w+.08,.22,.35);
    if(i%4===1||i%7===0){
      bar(sill,0,hall+.47,d*.68,w*.48,.74,.86);
      for(let j=0;j<4;j++)bar(frame,0,hall+.2+j*.11,d*.68-.46,w*.34,.035,.04);
    }
    if(!passage && (i%7===3 || i%7===4 || i%9===6)){
      // A few arcade canopies still have their sheet-metal covering and cantilever stays.
      const length=w*.94;
      for(let sheet=0;sheet<6;sheet++){
        if(sheet===3 && i%2===0)continue;
        const along=length*((sheet+.5)/6-.5);
        bar(rust,along,2.99,-.70,length/6-.023,.056,1.14);
        bar(frame,along-.05,3.026,-.70,.021,.024,1.14);
      }
      for(const side of [-1,1]){
        bar(frame,side*w*.36,2.86,-.62,.044,.05,1.12);
        bar(frame,side*w*.36,2.63,-.47,.053,.47,.055);
      }
    }
    if(!passage && (i%21===9 || i%21===10 || i%27===22)){
      const y=hall+.25;
      bar(sill,0,y+.38,d*.50,w*.85,.76,1.46);
      bar(dark,0,y+.43,d*.50-.75,w*.78,.42,.042);
      for(let l=0;l<8;l++)bar(frame,w*.76*(l/7-.5),y+.44,d*.50-.79,.04,.46,.055);
      bar(rust,0,y+.83,d*.50,w*.92,.11,1.83);
    }
    if(!passage && (i%33===12 || i%33===13 || i%33===21)){
      const crown=i%33===21?2.22:3.45;
      bar(rust,-half+.18,hall+crown*.5,-.21,.185,crown,.21,-.14);
      bar(frame,-half+.21,hall+crown*.5,-.34,.218,crown,.046,-.14);
      bar(rust,-half+.47,hall+crown-.13,-.24,w*.57,.122,.156,-.18);
      bar(rust,-half+.55,hall+crown*.64,-.26,w*.48,.074,.115,.66);
    }
    if(i%6===2){
      const q=point(-half+.20,-.32);
      clump(q.x,q.z,3.35);
      bar(rust,-half+.14,4.22,-.19,.061,1.72,.11,.08);
    }
  }
  // Stone jambs complete the joins to the curved wings and the deeper rear wing.
  const links=[
    [[-2.54,-23.32],[-2.69,-27.73]],
    [[2.69,-27.73],[2.30,-23.75]]
  ];
  for(const [a,b] of links){
    const m=v((a[0]+b[0])/2,1.61,(a[1]+b[1])/2);
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const o=box('Rear connecting wall',m.x,m.y,m.z,length,3.36,.46,stone);northWing.add(o);
    o.rotation.y=Math.atan2(a[1]-b[1],b[0]-a[0]);extraWalls.push([onNorthWing(...a),onNorthWing(...b),.49]);
  }
  const unit=new T.BoxGeometry(1,1,1);
  for(const mats of pools.values())for(const [m,items] of mats){
    const mesh=new T.InstancedMesh(unit,m,items.length);
    mesh.name='Roundhouse bays';mesh.castShadow=true;mesh.receiveShadow=true;
    items.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
    scene.add(mesh);
  }
  if(sprigs.length){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(sprigs,3));geo.setIndex(stemFaces);geo.computeVertexNormals();
    const m=material({kind:'06',material:'Grass at stair edges',color:[.20,.34,.055],rough:.78,metal:0});
    const grass=new T.Mesh(geo,m);grass.receiveShadow=true;grass.name='Grass beside the roundhouse';scene.add(grass);
  }
}


for(const m of objects){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(bytes,start+m.p,m.count),3));
  g.setAttribute('normal',new T.BufferAttribute(new Float32Array(bytes,start+m.n,m.count),3));
  g.setIndex(new T.BufferAttribute(new Uint32Array(bytes,start+m.i,m.ic),1));
  const mesh=new T.Mesh(g,material(m));
  if(m.kind!=='01'){
    mesh.scale.set(COURT.xScale,1,COURT.zScale);
    mesh.position.z=expandZ(0);
  }
  mesh.name=m.name;mesh.castShadow=m.kind!=='06';mesh.receiveShadow=true;(m.kind==='01'?scene:northWing).add(mesh);
  if(m.kind==='01' && /^(Door painted field|Panel shadow|Recessed white panel|Panel molding|Peeling paint)/.test(m.name)){
    const back=mesh.clone();
    back.name='Reverse face - '+m.name;
    back.scale.z=-1;
    back.position.z=-18.096;
    if(m.name.startsWith('Peeling paint'))back.scale.x=-1;
    scene.add(back);
  }
}
function surface(color,roughness=.8,metalness=0){return new T.MeshStandardMaterial({color,roughness,metalness});}
function box(name,x,y,z,w,h,d,mat){
  const o=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
  o.name=name;o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;scene.add(o);return o;
}
function gardenRandom(seed) {
  return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296);
}
function buildMeadow() {
  const random = gardenRandom(27431);
  const gateAngles = [-100, 97, 175].map(degrees => degrees*Math.PI/180);
  const shore = 1.017, turfOuter = 1.60;
  const tau = Math.PI * 2;
  const saturate = value => Math.max(0, Math.min(1, value));
  const grassAt = (x,z) => Math.atan2(x/COURT.waterX, -(z-COURT.cz)/COURT.waterZ);
  const turfAt = (x,z) => Math.sin(.43*x+.67*z) + .61*Math.sin(1.3*x-.83*z) + .26*Math.cos(3.1*x+1.8*z);
  function pathWidth(x,z,angle) {
    const offset = .36*Math.sin(z*.23+x*.18) + .20*Math.sin(z*.89-x*.63);
    return Math.min(...gateAngles.map(gate => Math.abs(Math.atan2(Math.sin(angle-gate), Math.cos(angle-gate)))*46+offset));
  }
  const turfPositions = [], turfUV = [], turfIndex = [];
  const edges = [shore,1.055,1.105,1.18,1.27,1.35,1.42,1.50,turfOuter], sectors = 224;
  for (let j=0; j<edges.length; j++) {
    for (let i=0;i<=sectors;i++) {
      const a=i*tau/sectors, scale=edges[j];
      const x=COURT.waterX*scale*Math.sin(a), z=COURT.cz-COURT.waterZ*scale*Math.cos(a);
      turfPositions.push(x,.176,z);turfUV.push(x*.29,z*.29);
      const k=j*(sectors+1)+i;
      if(j<edges.length-1 && i<sectors) turfIndex.push(k,k+1,k+sectors+1,k+1,k+sectors+2,k+sectors+1);
    }
  }
  const substrate = new T.BufferGeometry();
  substrate.setAttribute('position',new T.Float32BufferAttribute(turfPositions,3));
  substrate.setAttribute('uv',new T.Float32BufferAttribute(turfUV,2));
  substrate.setIndex(turfIndex);
  substrate.computeVertexNormals();
  const earth = new T.MeshLambertMaterial();
  earth.onBeforeCompile = shader => {
    shader.uniforms.grainMap = {value:wearMap};
    shader.uniforms.turfBasin = {value:new T.Vector3(COURT.waterX,COURT.cz,COURT.waterZ)};
    shader.vertexShader = 'varying vec2 turfXZ;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nturfXZ=position.xz;');
    shader.fragmentShader = `varying vec2 turfXZ;uniform vec3 turfBasin; uniform sampler2D grainMap;
      float terrainHash(vec2 a){return fract(sin(dot(a,vec2(114.7,217.9)))*46218.33);}
      float terrainNoise(vec2 a){
        vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);
        return mix(mix(terrainHash(i),terrainHash(i+vec2(1.,0.)),f.x),
           mix(terrainHash(i+vec2(0.,1.)),terrainHash(i+1.),f.x),f.y);
      }
`+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      vec2 q = turfXZ-vec2(0.,turfBasin.y);
      vec2 u = q/turfBasin.xz;
      float angle = atan(u.x,-u.y);
      float path = abs(atan(sin(angle+1.74533),cos(angle+1.74533)));
      path = min(path,abs(atan(sin(angle-1.69297),cos(angle-1.69297))));
      path = min(path,abs(atan(sin(angle-3.05433),cos(angle-3.05433))));
      path = path*46.+.36*sin(turfXZ.y*.23+turfXZ.x*.18)+.20*sin(turfXZ.y*.89-turfXZ.x*.63);
      float fleck = sin(.43*q.x+.67*turfXZ.y)+.61*sin(1.3*q.x-.83*turfXZ.y)+.26*cos(3.1*q.x+1.8*turfXZ.y);
      float fieldTone=terrainNoise(q*.105+terrainNoise(q*.21)*1.4);
      float small=terrainNoise(q*.81);
      vec2 warped=q+vec2(fieldTone,small)*.43;
      float grain=texture2D(grainMap,warped*.67).g;
      float speck=texture2D(grainMap,mat2(.79,.61,-.61,.79)*warped*2.41).b;
      vec3 grass=mix(vec3(.065,.115,.034),vec3(.22,.26,.071),fieldTone);
      vec3 moss=mix(vec3(.069,.111,.046),vec3(.161,.205,.079),small);
      vec3 soil=mix(vec3(.103,.077,.049),vec3(.23,.183,.105),grain);
      float track=1.-smoothstep(.47,1.36,path+.48*(small-.5));
      float breach=(1.-smoothstep(.03,.12,abs(angle-1.0821)))*smoothstep(1.33,1.41,length(u));
      vec3 turf=mix(grass,moss,smoothstep(.23,.69,fieldTone+.22*fleck));
      diffuseColor.rgb=mix(turf,soil,max(track*.94,breach*.69))*(.76+.24*grain+.28*speck);
      `);
  };
  const ground = new T.Mesh(substrate,earth);
  ground.name = 'Meadow turf and worn paths';
  ground.receiveShadow = true;
  scene.add(ground);

  function clumpGeometry(stems) {
    const points=[], colors=[], faces=[];
    const root = new T.Color(0x536a31), middle = new T.Color(0x90a64b);
    const tips = [0xc4cd62,0x9eb159,0xbeb66e,0xadbc56,0xc0c975].map(color => new T.Color(color));
    for (let j=0;j<stems;j++) {
      const a = (j+random()*.86)*tau/stems, dx=Math.cos(a), dz=Math.sin(a);
      const reach = Math.sqrt(random())*.25;
      const x=reach*dx, z=reach*dz;
      const h=.12+random()*.21, bend=.04+random()*.18, w=.009+random()*.013;
      const k=points.length/3;
      points.push(x-dz*w,0,z+dx*w, x+dz*w,0,z-dx*w,
        x+dx*bend*.36-dz*w*.7,h*.61,z+dz*bend*.36+dx*w*.7,
        x+dx*bend*.48,h*.66,z+dz*bend*.48,
        x+dx*bend*.36+dz*w*.7,h*.61,z+dz*bend*.36-dx*w*.7,
        x+dx*bend,h,z+dz*bend);
      for (const c of [root,root,middle,middle,middle,tips[j%tips.length]]) colors.push(c.r,c.g,c.b);
      faces.push(k,k+1,k+3, k,k+3,k+2, k+1,k+4,k+3, k+2,k+3,k+5, k+3,k+4,k+5);
    }
    // Short leaf tips emerge between the larger blades, covering the close foreground evenly.
    for(let j=0;j<(stems===9?9:3);j++) {
      const a=random()*tau, r=.07+random()*.21, dx=Math.cos(a),dz=Math.sin(a);
      const x=dx*r,z=dz*r,w=.007+random()*.013,h=.034+random()*.082;
      const k=points.length/3;
      points.push(x-dz*w,0,z+dx*w, x+dz*w,0,z-dx*w, x+.042*dx,h,z+.042*dz);
      colors.push(middle.r,middle.g,middle.b, middle.r,middle.g,middle.b, tips[1].r,tips[1].g,tips[1].b);
      faces.push(k,k+1,k+2);
    }
    const geom = new T.BufferGeometry();
    geom.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geom.setIndex(faces);
    geom.computeVertexNormals();
    return geom;
  }
  const lush = clumpGeometry(9), sparse = clumpGeometry(4);
  const straw = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  straw.onBeforeCompile = shader => {
    shader.uniforms.grassTime = time;
    shader.vertexShader = 'uniform float grassTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 root = (modelMatrix*instanceMatrix[3]).xz;
      float bend = pow(clamp(position.y*3.8,0.,1.),1.7);
      float breeze = sin(.42*root.x+.30*root.y-grassTime*2.28)
                   + .39*sin(1.3*root.x-1.12*root.y+grassTime*2.72);
      transformed.xz += vec2(.073,.028)*bend*breeze;
    `);
  };
  const sectionCount = 44, temp = new T.Object3D(), color = new T.Color();
  function plantBelt(inner,outer,density,shade) {
    for(let sector=0;sector<sectionCount;sector++) {
      const angle = (sector+.5)*tau/sectionCount;
      const mid = (inner+outer)*.5;
      const originX=COURT.waterX*mid*Math.sin(angle),originZ=COURT.cz-COURT.waterZ*mid*Math.cos(angle);
      const places = [];
      const count = Math.ceil(Math.PI*COURT.waterX*COURT.waterZ*(outer*outer-inner*inner)*density/sectionCount);
      for (let i=0;i<count;i++) {
        const a=(sector+random())*tau/sectionCount;
        const radius=Math.sqrt(inner*inner+random()*(outer*outer-inner*inner));
        const x=COURT.waterX*radius*Math.sin(a), z=COURT.cz-COURT.waterZ*radius*Math.cos(a);
        const distance=pathWidth(x,z,grassAt(x,z));
        const variation=turfAt(x,z);
        if (distance<.62 && random()>.025) continue;
        if (distance<1.18 && random()<(1.18-distance)) continue;
        if (random()<.055+.14*saturate(-variation)) continue;
        const scale=.7+random()*.48;
        const disturbed = radius>1.355 && Math.abs(a-1.0821)<.087;
        if(disturbed && random()<.46)continue;
        const height=(disturbed?.54:1)*(.63+random()*.54)*(.89+.38*saturate(variation))*(distance>1.18 ? 1 : .51);
        places.push({x:x-originX,z:z-originZ,scale,height,turn:random()*tau,variant:random()});
      }
      if(!places.length)continue;
      const lod = new T.LOD();
      lod.name='Wind-bent meadow blades';
      lod.position.set(originX,.174,originZ);
      function patch(geometry) {
        const mesh=new T.InstancedMesh(geometry,straw,places.length);
        for (let i=0;i<places.length;i++) {
          const p=places[i];
          temp.position.set(p.x,0,p.z);
          temp.rotation.set(0,p.turn,0);
          temp.scale.set(p.scale,p.height,p.scale);
          temp.updateMatrix();
          mesh.setMatrixAt(i,temp.matrix);
          color.setRGB(shade*(.79+.29*p.variant),shade*(.89+.19*p.variant),shade*(.72+.34*p.variant));
          mesh.setColorAt(i,color);
        }
        mesh.receiveShadow=true;
        mesh.computeBoundingSphere();
        return mesh;
      }
      lod.addLevel(patch(lush),0);
      lod.addLevel(patch(sparse),19,.12);
      lod.addLevel(new T.Object3D(),41,.12);
      scene.add(lod);
    }
  }
  // One instanced spray, with a slender stem and four irregular five-petal florets.
  const bloomPoints=[],bloomColors=[];
  function triangle(a,b,c,tint){
    bloomPoints.push(...a,...b,...c);
    const tone=new T.Color(tint);
    for(let i=0;i<3;i++)bloomColors.push(tone.r,tone.g,tone.b);
  }
  triangle([-.008,0,0],[.008,0,0],[.025,.31,.016],0x64752c);
  triangle([.013,.17,.007],[.087,.247,.026],[.021,.185,.018],0x759641);
  for(let f=0;f<4;f++){
    const a=f*2.4,x=.023+.023*Math.cos(a),z=.017+.023*Math.sin(a),y=.31-.009*f;
    for(let i=0;i<5;i++){
      const phi=i*tau/5,dx=Math.cos(phi),dz=Math.sin(phi);
      triangle([x,y-.007,z],[x+.023*dx-.011*dz,y+.004,z+.023*dz+.011*dx],
        [x+.023*dx+.011*dz,y+.007,z+.023*dz-.011*dx],0xfff4c6);
    }
  }
  const spray=new T.BufferGeometry();
  spray.setAttribute('position',new T.Float32BufferAttribute(bloomPoints,3));
  spray.setAttribute('color',new T.Float32BufferAttribute(bloomColors,3));spray.computeVertexNormals();
  const patches=[];
  for(let patch=0;patch<390;patch++){
    const a=random()*tau,r=1.06+.36*random();
    const x=COURT.waterX*r*Math.sin(a),z=COURT.cz-COURT.waterZ*r*Math.cos(a);
    for(let j=0;j<8+patch%13;j++){
      const px=x+(random()-.5)*3.4,pz=z+(random()-.5)*2.3;
      if(pathWidth(px,pz,grassAt(px,pz))<1.15)continue;
      temp.position.set(px,.176,pz);temp.rotation.set(0,random()*tau,0);
      temp.scale.setScalar(.72+random()*.72);temp.updateMatrix();patches.push(temp.matrix.clone());
    }
  }
  const flowers=new T.InstancedMesh(spray,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),patches.length);
  patches.forEach((matrix,i)=>flowers.setMatrixAt(i,matrix));
  flowers.name='Wildflower patches';flowers.receiveShadow=true;scene.add(flowers);
  plantBelt(1.021,1.155,8.9,1);
  plantBelt(1.155,1.28,8.1,1);
  plantBelt(1.28,1.445,7.4,.98);
  plantBelt(1.49,1.58,4.0,.94);
}




function buildCollapse({center, tangent, out, width, hall, depth}) {
  const random = gardenRandom(126973);
  const stone = finish(surface(0xb7bb9e, .88), 'plaster');
  const fracture = finish(surface(0xa29c82, .94), 'plaster');
  const footing = finish(surface(0x8d8e75, .92), 'plaster');
  const iron = finish(surface(0x81694b, .83, .23), 'iron');
  const sash = finish(surface(0x575f50, .71, .21), 'iron');
  const brightGlass = new T.MeshStandardMaterial({
    color:0xa3d4cd, roughness:.18, metalness:.29, side:T.DoubleSide,
    emissive:0x334f50, emissiveIntensity:.31
  });
  const deepGlass = new T.MeshStandardMaterial({
    color:0x739f9e, roughness:.27, metalness:.17, side:T.DoubleSide
  });

  // Local X follows the bay, and positive Z points toward the outer side of the building.
  const fore = .164;
  function point(x, y, z) {
    return new T.Vector3(center.x + tangent.x*x + out.x*z, fore+y, center.z + tangent.z*x + out.z*z);
  }
  const group = new T.Group();
  group.name = 'Collapsed glazed bay';
  group.position.copy(point(0, 0, 0));
  group.rotation.y = Math.atan2(-tangent.z, tangent.x);
  scene.add(group);

  function rigid(geo, mat, name, x, y, z) {
    const mesh = new T.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(x,y,z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  function slab(profile, z, thickness, mats, name) {
    const shape = new T.Shape();
    profile.forEach(([x,y],i)=>i===0?shape.moveTo(x,y):shape.lineTo(x,y));
    shape.closePath();
    return rigid(new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,curveSegments:1}),mats,name,0,0,z);
  }

  function bound(x1,z1,x2,z2,radius) {
    const a=point(x1,0,z1), b=point(x2,0,z2);
    extraWalls.push([[a.x,a.z],[b.x,b.z],radius]);
  }

  const cube = new T.BoxGeometry(1,1,1);
  const angularStone = new T.DodecahedronGeometry(.63,0);
  const pools = new Map();
  const pose = new T.Object3D();

  function piece(geo, mat, x, y, z, sx, sy, sz, rx=0, ry=0, rz=0) {
    let byMat=pools.get(geo);
    if(!byMat) pools.set(geo,byMat=new Map());
    let matrices=byMat.get(mat);
    if(!matrices) byMat.set(mat,matrices=[]);
    pose.position.set(x,y,z);
    pose.rotation.set(rx,ry,rz);
    pose.scale.set(sx,sy,sz);
    pose.updateMatrix();
    matrices.push(pose.matrix.clone());
  }

  function rod(localA, localB, radius, geo, mat, name) {
    const a=v(...localA), b=v(...localB), direction=b.clone().sub(a);
    const mesh=rigid(geo,mat,name,0,0,0);
    mesh.position.copy(a).lerp(b,.5);
    mesh.quaternion.setFromUnitVectors(v(0,1,0),direction.clone().normalize());
    mesh.scale.set(radius,direction.length(),radius);
    return mesh;
  }

  const left=-width*.5, right=width*.5;
  const glassOffset=(width-3.7)*.5;
  slab([
    [left,0],[left+.75,0],[left+.78,1.10],[left+.55,1.31],[left+.72,1.72],[left+.42,1.8],
    [left+.89,2.11],[left+1.18,2.22],[left+.79,2.36],[left+1.12,2.66],
    [left+.83,2.77],[left+1.08,3.24],[left+.68,3.32],[left+.55,hall],[left,hall]
  ],-.10,.50,[stone,fracture],'Fractured left jamb');
  slab([
    [right-1.09,0],[right,0],[right,hall],[right-.61,hall],[right-.67,hall-.60],
    [right-.94,hall-.83],[right-.61,hall-1.11],[right-.96,hall-1.45],
    [right-.73,hall-1.79],[right-1.1,hall-2.08],[right-.97,1.43],[right-.68,1.18],
    [right-.89,.95],[right-1.06,.69]
  ],-.11,.49,[stone,fracture],'Fractured right jamb');
  slab([
    [left,0],[right,0],[right,.63],[right-1.03,.52],[right-1.36,.27],
    [left+.92,.32],[left+.63,.52],[left,.79]
  ],-.19,.46,[footing,fracture],'Split window sill');
  slab([
    [left,0],[left+1.23,0],[left+1.11,1.44],[left+1.28,2.94],[left+1.02,3.45],[left+.67,hall],[left,hall]
  ],depth-.30,.41,[stone,fracture],'Rear bearing wall, broken at the opening');
  slab([
    [right-1.26,0],[right,0],[right,hall],[right-.54,hall],
    [right-.91,hall-.58],[right-1.04,2.10],[right-.83,1.22]
  ],depth-.30,.41,[stone,fracture],'Rear retaining pier');
  bound(left+.18,.15,left+.43,.19,.46);
  bound(right-.24,.15,right-.46,.19,.46);
  bound(left+.22,depth-.08,left+.78,depth-.08,.51);
  bound(right-.25,depth-.08,right-.79,depth-.08,.51);

  // What is left of the window is a real opening. Jagged pieces remain in the bent steel sash.
  piece(cube,sash,left+.94,.55,-.27,1.02,.086,.10);
  piece(cube,sash,right-.94,.55,-.27,1.02,.086,.10);
  piece(cube,sash,left+.75,1.72,-.24,.055,2.28,.08,0,0,.09);
  piece(cube,sash,right-.76,1.49,-.26,.066,1.78,.08,0,0,-.10);
  piece(cube,sash,-.53-glassOffset,1.32,-.29,1.24,.041,.065,-.04,0,-.16);
  piece(cube,sash,.67+glassOffset,.97,-.30,.038,.99,.065,.13,0,.24);
  piece(cube,sash,.82+glassOffset,2.40,-.26,1.19,.049,.069,.04,0,.14);
  piece(cube,sash,left+.22,hall-.26,-.28,.84,.12,.25,0,0,-.19);
  piece(cube,sash,right-.24,hall-.26,-.28,.93,.12,.25,0,0,.12);

  const glassP=[[],[]];
  function pane(ids, points) {
    const n = points.length;
    for(let i=1;i<n-1;i++) glassP[ids].push(...points[0],...points[i],...points[i+1]);
  }
  pane(0,[[left+.73,.61,-.294],[-.46-glassOffset,.61,-.30],[-.74-glassOffset,.87,-.29],[-.91-glassOffset,.79,-.295],[-1.03-glassOffset,1.26,-.30],[left+.67,1.5,-.294]]);
  pane(1,[[left+.67,1.51,-.28],[left+.76,2.52,-.28],[-.86-glassOffset,2.30,-.29],[-1.11-glassOffset,2.06,-.298],[-.91-glassOffset,1.94,-.28],[-1.13-glassOffset,1.59,-.28]]);
  pane(0,[[right-.76,.61,-.30],[.50+glassOffset,.61,-.32],[.67+glassOffset,.94,-.31],[.77+glassOffset,.84,-.30],[1.03+glassOffset,1.33,-.31],[right-.67,1.24,-.30]]);
  pane(1,[[right-.65,2.54,-.29],[.95+glassOffset,2.49,-.28],[.83+glassOffset,2.24,-.29],[1.10+glassOffset,2.30,-.29],[1.09+glassOffset,2.06,-.30],[right-.69,1.82,-.28]]);

  // Several long lengths of rebar stick out of the torn concrete or lie in the rubble.
  const round = new T.CylinderGeometry(1,1,1,9);
  for(const [a,b,r] of [
    [[left+.68,3.07,.16],[-.07,2.62,-.06],.022],
    [[left+.64,2.73,.14],[-.35,2.35,.16],.020],
    [[right-.70,2.53,.18],[.42,2.27,-.23],.021],
    [[right-.66,3.18,.26],[.22,2.89,.39],.020],
    [[right-.75,3.51,.22],[.36,3.29,.17],.018],
    [[left+.72,.90,.14],[-.54,.50,-.65],.024]
  ]) rod(a,b,r,round,iron,'Exposed reinforcing rod');
  const fallen = slab([
    [-.92,-.04],[.97,-.04],[.89,.19],[.63,.35],[.47,.18],[.21,.42],
    [-.01,.27],[-.26,.38],[-.43,.27],[-.82,.29]
  ],0,.31,[stone,fracture],'Fallen fractured concrete lintel');
  fallen.position.set(.14,.47,-1.56);
  fallen.rotation.set(-.31,-.36,-.17);
  piece(cube,sash,-.68,.38,-1.51,1.55,.082,.095,-.11,-.3,.23);
  piece(cube,iron,.88,.27,-1.73,.54,.064,.631,.72,0,-.19);
  piece(cube,footing,.73,.23,-.74,.94,.54,.64,.27,.4,.32);

  // The lip, open inner wall and end flanges are modeled. The tube is visibly hollow from either end.
  const tubeProfile=[
    [.72,-.50],[1.06,-.50],[1.06,-.45],[.9,-.45],[.9,.44],
    [1.06,.44],[1.06,.50],[.72,.50],[.72,-.50]
  ].map(([r,y])=>new T.Vector2(r,y));
  const tube = new T.LatheGeometry(tubeProfile,24);
  const pipeA=[-.99,.24,-5.10], pipeB=[.76,.28,-3.72];
  rod(pipeA,pipeB,.183,tube,iron,'Hollow fallen storm drain');
  const flange=new T.CylinderGeometry(1,1,1,18,1,true);
  rod([-.80,.245,-4.94],[-.66,.247,-4.83],.189,flange,sash,'Storm drain clamp');
  rod([.61,.281,-3.87],[.73,.276,-3.75],.184,flange,sash,'Storm drain coupling');
  rod([1.59,.128,-4.50],[1.97,.195,-5.37],.057,tube,iron,'Broken service pipe');
  rod([1.62,.152,-4.50],[2.03,.165,-4.21],.051,tube,iron,'Separated pipe elbow leg');
  rod([-.98,.1,-3.51],[-1.91,.27,-2.61],.028,round,sash,'Bent glazing bar on the grass');

  // The biggest masonry remains beneath the opening. Pebbles and glass taper toward the path.
  for(let i=0;i<91;i++) {
    const a=(random()-.5)*Math.PI*.92;
    const run=Math.pow(random(),1.72)*6.8;
    const x=(random()-.5)*2.25 + Math.sin(a)*run*.72;
    const z=.18-Math.cos(a)*run;
    const size=.105+(1-run/8)*Math.pow(random(),2.1)*.56;
    const y=Math.max(.035,size*.28);
    const mat=i%7===0?footing:(i%3===0?stone:fracture);
    piece(i%11===0?cube:angularStone,mat,x,y,z,size,size*(.44+random()*.33),size*(.63+random()*.6),
      random()*.73,random()*Math.PI*2,random()*.73);
  }
  const clusters=[
    [-.71,-1.04,.76,28],[.8,-1.31,.52,19],[-1.44,-2.63,.58,24],
    [.47,-3.80,.64,31],[1.44,-5.08,.32,16]
  ];
  for(const [cx,cz,r,count] of clusters)for(let i=0;i<count;i++){
    const a=random()*Math.PI*2,b=random()*Math.PI*2;
    const dist=Math.sqrt(random())*r;
    const x=cx+Math.cos(a)*dist,z=cz+Math.sin(a)*dist*.82;
    const big=i<4, length=big?.118+random()*.11:.033+random()*.087;
    const wide=length*(.29+random()*.48);
    const dx=Math.cos(b)*length,dz=Math.sin(b)*length;
    const sx=-Math.sin(b)*wide,sz=Math.cos(b)*wide;
    const y=big?.073+random()*.043:.027+random()*.057;
    pane((i+count)%2,[
      [x-dx*.56,y*.85,z-dz*.56],
      [x+sx*.77,y*.67,z+sz*.77],
      [x+dx,y+wide*.18,z+dz],
      [x-sx*.42+dx*.17,y*1.22,z-sz*.42+dz*.17]
    ]);
  }
  for(let i=0;i<glassP.length;i++){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(glassP[i],3));
    geometry.computeVertexNormals();
    const shards=rigid(geometry,i===0?brightGlass:deepGlass,'Shattered glazing and scattered glass',0,0,0);
    shards.castShadow=false;
  }
  for(const [geometry,byMat] of pools)for(const [material,matrices] of byMat){
    const mesh=new T.InstancedMesh(geometry,material,matrices.length);
    matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
    mesh.name='Collapsed arcade masonry and fittings';
    mesh.castShadow=true;mesh.receiveShadow=true;
    group.add(mesh);
  }
}



function restoreServiceBay() {
  const random=gardenRandom(78940);
  const plaster=finish(surface(0xb7bb9e),'plaster'),iron=finish(surface(0x746951,.79,.14),'iron');
  const zinc=finish(surface(0x89968b,.68,.21),'iron'), glass=surface(0x688684,.4,.08);
  const dark=surface(0x344441), stone=finish(surface(0x959886),'plaster');
  const groups=new Map(), tracer=new T.Object3D(), up=v(0,1,0);
  const fragment=new T.DodecahedronGeometry(.62,0);
  const cube=new T.BoxGeometry(1,1,1),pipe=new T.CylinderGeometry(1,1,1,10);
  function part(g,m,x,y,z,w,h,d,q=null) {
    let byMat=groups.get(g);if(!byMat)groups.set(g,byMat=new Map());
    let batch=byMat.get(m);if(!batch)byMat.set(m,batch=[]);
    tracer.position.set(x,y,z);tracer.scale.set(w,h,d);tracer.quaternion.identity();
    if(q)tracer.quaternion.copy(q);
    tracer.updateMatrix();batch.push(tracer.matrix.clone());
  }
  function beam(a,b,r,m=iron) {
    const start=v(...a),end=v(...b),delta=end.clone().sub(start);
    const len=delta.length(),mid=start.lerp(end,.5),q=new T.Quaternion().setFromUnitVectors(up,delta.normalize());
    part(pipe,m,mid.x,mid.y,mid.z,r,len,r,q);
  }
  // A former boiler annex peeks out behind the original roof. The ridge has a short missing section.
  const cx=-5.95,cz=-32.9;
  part(cube,plaster,cx,2.58,cz,8.35,5.16,3.58);
  part(cube,dark,cx,5.53,cz+.48,7.65,.95,2.1);
  for(let i=0;i<14;i++){
    const x=cx-3.55+i*.55;
    if(i!==4&&i!==5&&i!==10)part(cube,glass,x,5.48,cz+1.56,.48,.69,.037);
    part(cube,iron,x-.26,5.51,cz+1.59,.043,.92,.06);
    if(i===4||i===10)beam([x-.2,5.17,cz+1.57],[x+.21,5.85,cz+1.57],.023);
    if(i!==4&&i!==5) {
      const roofQ=new T.Quaternion().setFromAxisAngle(v(1,0,0),.16);
      part(cube,zinc,x,6.02,cz+.43,.55,.07,2.73,roofQ);
    }
  }
  for(let i=0;i<2;i++){
    const x=cx-3.12+i*.67, height=6.8+i*.48;
    beam([x,4.36,cz-.37],[x,height,cz-.37],.12+i*.02,zinc);
    beam([x,height-.17,cz-.37],[x,height-.12,cz-.37],.18+i*.02);
  }
  for(const [x,z,top] of [[-2.03,-27.42,4.04],[2.85,-24.05,3.6],[-11.54,-20.95,3.96]]) {
    beam([x-.39,top,z],[x,top-.19,z+.12],.058);
    beam([x,top-.19,z+.12],[x,.51,z+.12],.064);
    beam([x,.51,z+.12],[x+.16,.32,z+.34],.069);
    for(let i=0;i<3;i++)part(cube,zinc,x,1.1+i*.96,z+.12,.18,.051,.16);
  }
  for(const [x,z,rad] of [[-6.6,-19.4,1.8],[5.6,-20.1,1.55],[-9.5,-18.75,1.33],[9.4,-17.9,1.31]]) {
    for(let j=0;j<18;j++) {
      const a=random()*Math.PI*2,r=rad*Math.sqrt(random());
      const q=new T.Quaternion().setFromEuler(new T.Euler((random()-.5)*.5,random()*3,(random()-.5)*.35));
      part(j%4===0?cube:fragment,stone,x+r*Math.cos(a),.013+random()*.046,z+.45*r*Math.sin(a),.14+random()*.56,.1+random()*.14,.12+random()*.26,q);
    }
  }
  for(const [geom,byMat] of groups)for(const [mat,matrices] of byMat){
    const mesh=new T.InstancedMesh(geom,mat,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.name='Service annex, drainpipes and shoreline masonry';mesh.receiveShadow=mesh.castShadow=true;northWing.add(mesh);
  }
}
// The apron starts under the meadow. Beyond it, sample a single continuous height field.
const sunDirection = new T.Vector3(-.48,.94,.53).normalize();
const moonDirection = new T.Vector3(.58,.31,-.75).normalize();
const midnight = {value:0};
// Parallel wooded folds leave connected ribbons of open hillside between tree stands.
function forestCover(x,z){
  return .50+.26*Math.sin(.047*x+.026*z+1.9*Math.sin(z*.03))+.24*Math.cos(.018*x-.052*z);
}
function landHeight(x,z){
  const outer = Math.hypot(x/COURT.waterX,(z-COURT.cz)/COURT.waterZ);
  const rise = T.MathUtils.smoothstep(outer,1.73,3.1);
  const foothills = 12 + 8*Math.sin(x*.039+z*.019) + 5*Math.cos(z*.049-x*.014);
  const ridge = 36 + 20*Math.sin(x*.017-z*.010) + 15*Math.cos(z*.023+x*.007);
  // A table-topped distant summit gives the broad skyline a recognizable break.
  const mesa=1-T.MathUtils.smoothstep(Math.hypot((x+92)/80,(z+222)/52),.42,1.);
  const saddle=18*Math.exp(-((x-4+.16*(z+175))**2/670+(z+175)**2/3200));
  const spur=13*Math.exp(-((x-43)**2/890+(z+160)**2/1350));
  return .158 + 23*mesa + rise*(foothills + T.MathUtils.smoothstep(outer,2.5,5.4)*ridge-saddle+spur);
}
function plantHorizon(){
  const positions=[], colors=[], indices=[];
  const soil=new T.Color(0x425b37),sunGrass=new T.Color(0x828a54),pine=new T.Color(0x304c40);
  const tint=new T.Color();
  const segments=256, rows=76;
  for(let j=0;j<=rows;j++)for(let i=0;i<=segments;i++){
    const a=i*2*Math.PI/segments;
    const distance=2.6*j+.088*j*j;
    const x=(COURT.waterX*1.57+distance)*Math.cos(a);
    const z=COURT.cz+(COURT.waterZ*1.57+distance)*Math.sin(a);
    const h=landHeight(x,z);
    const brush=.48+.24*Math.sin(.088*x+.043*z+2*Math.cos(x*.051))
                    +.18*Math.sin(.134*z-.035*x)+.10*Math.cos(.039*x-.064*z);
    tint.copy(soil).lerp(sunGrass,brush).lerp(pine,forestCover(x,z)*.77*T.MathUtils.smoothstep(h,3,16));
    positions.push(x,h,z);colors.push(tint.r,tint.g,tint.b);
    const k=j*(segments+1)+i;
    if(j<rows && i<segments) indices.push(k,k+1,k+segments+1,k+1,k+segments+2,k+segments+1);
  }
  const terrain=new T.BufferGeometry();
  terrain.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  terrain.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  terrain.setIndex(indices);terrain.computeVertexNormals();
  const hills=new T.Mesh(terrain,new T.MeshLambertMaterial({vertexColors:true}));
  hills.name='Wooded foothills and distant ridges';hills.receiveShadow=true;scene.add(hills);

  // Crossed painted crowns keep their volume when seen from the gate or from above.
  const random=gardenRandom(28051), points=[], uv=[], faces=[], foliage=[];
  function crown(x,z,y,h,w,angle,lean,swatch,color){
    const start=points.length/3,dx=Math.cos(angle)*w*.5,dz=Math.sin(angle)*w*.5;
    points.push(x-dx,y,z-dz,x+dx,y,z+dz,x+dx+lean,y+h,z+dz,x-dx+lean,y+h,z-dz);
    const s=(swatch%2)*.5+.002,t=Math.floor(swatch/2)*.5+.002;
    uv.push(s,t,s+.496,t,s+.496,t+.496,s,t+.496);
    faces.push(start,start+1,start+2,start,start+2,start+3);
    for(const shade of [.61,.66,1,1]) foliage.push(color.r*shade,color.g*shade,color.b*shade);
  }
  for(let stand=0; stand<730;stand++){
    const a=random()*2*Math.PI, outer=stand<150?1.64+random()*.67:2.05+random()**1.3*4.3;
    const cx=COURT.waterX*outer*Math.cos(a),cz=COURT.cz+COURT.waterZ*outer*Math.sin(a);
    const cover=forestCover(cx,cz);
    if(outer>2.1 && cover<.49)continue;
    const mature=5+random()*7, density=4+Math.floor(cover*12);
    for(let j=0;j<density;j++){
      const x=cx+(random()-.5)*17,z=cz+(random()-.5)*16;
      if(basinRadius(x,z)<1.56)continue;
      const shrub=j%3===0, h=shrub?1.7+random()*3.3:mature*(.63+random()*.68);
      const w=h*(shrub?1.38:.74+random()*.41), lean=(random()-.5)*h*.38;
      const y=landHeight(x,z)-(shrub?h*.24:.35), angle=a+1.57+(random()-.5)*1.1;
      const swatch=Math.floor(random()*4);
      tint.setRGB(.82+random()*.43,.83+random()*.26,.80+random()*.25);
      crown(x,z,y,h,w,angle,lean,swatch,tint);
      crown(x,z,y,h,w*.88,angle+1.57,lean,swatch,tint);
    }
  }
  const trees=new T.BufferGeometry();
  trees.setAttribute('position',new T.Float32BufferAttribute(points,3));
  trees.setAttribute('color',new T.Float32BufferAttribute(foliage,3));
  trees.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  trees.setIndex(faces);
  const leaves=new T.MeshBasicMaterial({map:canopyMap,vertexColors:true,alphaTest:.47,side:T.DoubleSide});
  leaves.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #include <fog_fragment>
      #ifdef USE_FOG
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,.27*smoothstep(80.,252.,vFogDepth));
      #endif`);
  };
  const forest=new T.Mesh(trees,leaves);
  forest.name='Mixed woodland and undergrowth';forest.castShadow=true;scene.add(forest);
}

function buildSummerSky(atlas){
  const material=new T.ShaderMaterial({
    uniforms:{clouds:{value:atlas},lightDir:{value:sunDirection},skyTime:time,night:midnight,moonDir:{value:moonDirection}},
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`varying vec3 ray;
      uniform sampler2D clouds;
      uniform vec3 lightDir;
      uniform float skyTime,night;
      uniform vec3 moonDir;
      float starHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.55);}
      float stars(vec2 uv,float frequency){
        vec2 cell=uv*frequency, id=floor(cell);
        vec2 center=.19+.62*vec2(starHash(id),starHash(id+13.7));
        float r=length(fract(cell)-center);
        float width=clamp(length(fwidth(cell))*.45,.035,.26);
        return (1.-smoothstep(.0,width+.046,r))*step(.925,starHash(id+23.4));
      }
      void main(){
        vec3 d=normalize(ray);
        float height=d.y, towards=max(dot(d,lightDir),0.);
        vec3 horizon=mix(vec3(.53,.65,.73),vec3(.72,.84,.92),pow(towards,5.));
        vec3 clear=mix(horizon,vec3(.024,.295,.68),smoothstep(-.04,.66,height));
        clear=mix(clear,vec3(.025,.14,.36),smoothstep(.60,1.,height));
        float angle=atan(d.z,d.x)+skyTime*.00055;
        float panel=angle*3./6.2831853+.30;
        float crest=.92+.20*sin(angle*2.-.64)+.10*cos(angle*3.);
        vec2 uv=vec2(fract(panel),(height+.065+.056*sin(angle*3.))/crest);
        vec3 paint=texture2D(clouds,clamp(uv,.001,.999)).rgb;
        // The red channel isolates the original white pigment from its cyan ground.
        float pigment=smoothstep(.095,.68,paint.r)*smoothstep(.0,.075,min(uv.x,1.-uv.x))
             *smoothstep(.02,.16,uv.y)*(1.-smoothstep(.83,.98,uv.y));
        float sunward=dot(d.xz,lightDir.xz)*.5+.5;
        vec3 shade=mix(vec3(.39,.49,.65),vec3(.58,.67,.76),sunward);
        vec3 cloud=mix(shade,vec3(1.,.985,.91),smoothstep(.42,.96,paint.r));
        vec3 sky=mix(clear,cloud,pigment);
        sky+=vec3(.53,.32,.13)*pow(towards,150.)*(1.-.7*pigment);
        sky=mix(sky,vec3(1.,.94,.76),smoothstep(.99987,.99997,towards)*(1.-pigment));
        if(night>.5){
          vec2 starUV=vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(height,-1.,1.))/6.2831853);
          float field=stars(starUV,540.)+.64*stars(starUV+.179,320.);
          float sep=length(d-moonDir);
          float disk=1.-smoothstep(.012,.014,sep);
          float glow=exp(-sep*22.);
          vec3 dark=mix(vec3(.033,.052,.091),vec3(.004,.009,.031),smoothstep(-.04,.52,height));
          dark+=vec3(.68,.80,1.)*field*smoothstep(.015,.21,height);
          dark=mix(dark,vec3(.052,.075,.117)+.06*glow,pigment*.71);
          sky=dark+vec3(.19,.27,.47)*glow+vec3(.74,.83,1.)*disk*(1.-.55*pigment);
        }
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`
  });
  const dome=new T.Mesh(new T.SphereGeometry(1,64,40),material);
  dome.name='Painted summer sky';dome.frustumCulled=false;dome.renderOrder=100;scene.add(dome);return dome;
}


function drapeVines(){
  const random=gardenRandom(61192);
  const walls=northWing.children.filter(m=>m.name.startsWith('Continuous backing wall'));
  const ray=new T.Raycaster(), pts=[],colors=[],indices=[],bends=[];
  const shades=[0x536638,0x768440,0x8c9a45,0xa2a54a,0x667e42,0x7d913b];
  const color=new T.Color();
  scene.updateMatrixWorld(true);
  function vertex(p,c,shade,bend) {
    pts.push(...p);colors.push(color.r*shade,color.g*shade,color.b*shade);bends.push(bend);
  }
  // Locate the battered parapets on the baked curve so the vines cling to the actual masonry.
  for(let site=0;site<46;site++) {
    const angle=-1.40+site*2.54/45;
    if(Math.sin(site*2.29)<-.38)continue;
    const outward=v(Math.sin(angle),0,-Math.cos(angle));
    ray.set(v(0,2.3,northAnchor.z+14),outward);
    const hit=ray.intersectObjects(walls,false)[0];if(!hit)continue;
    const tangent=v(-outward.z,0,outward.x);
    const topRay=new T.Raycaster(hit.point.clone().addScaledVector(outward,.28).setY(9),v(0,-1,0));
    const top=topRay.intersectObjects(walls,false)[0];if(!top)continue;
    const anchor=hit.point.clone().addScaledVector(outward,-.48);
    anchor.y=top.point.y+.17;
    for(let spray=0;spray<7;spray++){
      const root=(random()-.5)*1.5;
      const fall=.22+random()**1.5*1.55, drift=(random()-.5)*fall*.74;
      const count=6+Math.ceil(fall*11);
      for(let i=0;i<count;i++){
        const t=i/(count-1);
        const mid=anchor.clone().addScaledVector(tangent,root+drift*t+Math.sin(t*7+spray)*.10);
        mid.y-=fall*t;
        const side=i%2===0?1:-1,len=.060+random()*.085;
        const a=mid.clone(),b=mid.clone().addScaledVector(tangent,len*side);
        b.addScaledVector(outward,-len*.35);b.y-=len*.83;
        const c=a.clone().lerp(b,.48),e=c.clone();c.y+=len*.36;e.y-=len*.35;
        e.addScaledVector(outward,-.023);
        const k=bends.length;color.setHex(shades[Math.floor(random()*shades.length)]);
        vertex(a.toArray(),color,.78,t);vertex(c.toArray(),color,1.1,t);
        vertex(b.toArray(),color,.97,t);vertex(e.toArray(),color,.86,t);
        indices.push(k,k+1,k+2,k,k+2,k+3);
      }
    }
  }
  if(!indices.length)return;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('bend',new T.Float32BufferAttribute(bends,1));
  geo.setIndex(indices);geo.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  mat.onBeforeCompile=s=>{
    s.uniforms.breeze=time;
    s.vertexShader='uniform float breeze;attribute float bend;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=.034*bend*sin(breeze*1.65+position.z*.83);');
  };
  const mesh=new T.Mesh(geo,mat);mesh.name='Ivy hanging over the rear cornices';mesh.receiveShadow=true;scene.add(mesh);
}


addCourtyardGround();
buildRing();
buildMeadow();
restoreServiceBay();
plantHorizon();
drapeVines();
const atlas=await new T.TextureLoader().loadAsync('data:image/png;base64,'+$('atlas').textContent.trim());
atlas.colorSpace=T.SRGBColorSpace;
const sky=buildSummerSky(atlas);
const knobMat=surface(0xba8c46,.39,.6),knobBase=surface(0x916d39,.53,.39),knobs=[];
for(const z of [-8.884,-9.137]){
  const pivot=new T.Group();pivot.position.set(-.39,1.073,z);scene.add(pivot);
  const outward=z>-9?1:-1;
  const trim=new T.Mesh(new T.CylinderGeometry(.043,.048,.018,20),knobBase);
  trim.rotation.x=Math.PI/2;
  const shaft=new T.Mesh(new T.CylinderGeometry(.019,.023,.05,16),knobMat);
  shaft.rotation.x=Math.PI/2;shaft.position.z=.023*outward;
  const handle=new T.Mesh(new T.SphereGeometry(.036,20,12),knobMat);
  handle.scale.set(.98,1.15,.8);handle.position.z=.053*outward;
  const keyhole=new T.Mesh(new T.BoxGeometry(.005,.015,.004),knobBase);
  keyhole.position.set(0,0,.08*outward);
  pivot.add(trim,shaft,handle,keyhole);knobs.push(pivot);
}

const SIZE=14;
const events=Array.from({length:SIZE},()=>new T.Vector3(0,0,-100));
let ringIndex=0;
const reflectMap=new T.WebGLRenderTarget(768,432,{type:T.HalfFloatType});
const reflectMatrix=new T.Matrix4();
const waveField = `
  uniform float driftTime;
  vec3 wave(vec2 p,vec2 k,float omega,float amplitude) {
    float phase=dot(k,p)+omega*driftTime;
    return amplitude*vec3(sin(phase),k*cos(phase));
  }
  vec3 windWaves(vec2 p) {
    return wave(p,vec2(1.29,2.13),1.42,.022)
         + wave(p,vec2(-1.85,3.94),-1.69,.010)
         + wave(p,vec2(3.76,5.28),2.07,.006);
  }
`;
const waterMat=new T.ShaderMaterial({
  uniforms:{clock:{value:0},driftTime:time,shadowDepth:{value:null},shadowTransform:{value:sun.shadow.matrix},bedMap:{value:floorMap},reflection:{value:reflectMap.texture},
    reflectionMatrix:{value:reflectMatrix},events:{value:events},basin:{value:new T.Vector3(COURT.waterX,COURT.cz,COURT.waterZ)}},
  vertexShader: waveField+`
    uniform mat4 reflectionMatrix;
    varying vec3 point; varying vec4 projected;
    void main(){
      vec4 world=modelMatrix*vec4(position,1.);
      world.y+=windWaves(world.xz).x;
      point=world.xyz;projected=reflectionMatrix*world;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,
  fragmentShader:waveField+`
    #include <packing>
    uniform mat4 shadowTransform;uniform sampler2D shadowDepth;
    float sunAt(vec3 pos){
      vec4 q=shadowTransform*vec4(pos,1.0);
      vec3 uv=q.xyz/q.w;
      if(any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))return 1.;
      float sum=0.;
      for(int i=0;i<4;i++){
        vec2 shift=vec2(float(i%2)-.5,float(i/2)-.5)*.00071;
        sum+=step(uv.z-.00041,unpackRGBAToDepth(texture2D(shadowDepth,uv.xy+shift)));
      }
      return sum*.25;
    }
    uniform float clock;uniform sampler2D bedMap,reflection;uniform vec3 events[14],basin;
    varying vec3 point;varying vec4 projected;
    void main(){
      vec2 p=point.xz;
      float shore=length((p-vec2(0.,basin.y))/basin.xz);
      if(shore>1.) discard;
      vec2 slope=windWaves(p).yz;
      float small=1.-smoothstep(11.,43.,distance(cameraPosition,point));
      slope+=small*(wave(p,vec2(3.3,12.1),2.07,.0028).yz+wave(p,vec2(-9.21,5.13),-2.84,.0023).yz);
      float foam=0.;
      for(int i=0;i<14;i++) {
        float t=clock-events[i].z;
        if(t<=0. || t>=2.05)continue;
        vec2 offset=p-events[i].xy;
        float d=length(offset), q=d-t*1.16;
        float packet=exp(-abs(q)*8.)*pow(max(0.,1.-t/2.05),1.5);
        slope+=offset/max(.035,d)*cos(q*38.)*.24*packet;
        foam+=packet*(.5+.5*cos(q*36.));
      }
      vec3 n=normalize(vec3(-slope.x,1.,-slope.y)),view=normalize(cameraPosition-point);
      float ndv=clamp(dot(n,view),0.,1.);
      float depth=mix(.11,1.54,1.-smoothstep(.43,1.,shore));
      float shallow=smoothstep(.91,1.,shore);
      depth+=.045*sin(p.x*.51+p.y*.23)*sin(p.y*.36);
      vec3 bent=refract(-view,n,.750);
      float travel=depth/max(.33,-bent.y);
      vec2 bottom=p+bent.xz*travel;
      vec3 bed=texture2D(bedMap,bottom*.215).rgb;
      vec2 sedimentUv=vec2(.037*bottom.x+.019*bottom.y,.017*bottom.x-.028*bottom.y);
      vec3 sediment=texture2D(bedMap,sedimentUv).rgb;
      bed=mix(bed,sediment*.53+vec3(.066,.073,.041),smoothstep(.41,1.25,depth));
      float weed=texture2D(bedMap,bottom*.069+vec2(.19,.58)).g;
      bed*=mix(vec3(.91,.94,.71),vec3(1.12,1.12,.98),smoothstep(.08,.34,weed));
      float sunlight=sunAt(vec3(bottom.x,.054,bottom.y));
      float t=driftTime*.39;
      vec2 l=bottom*3.;
      float threads=sin(l.x*1.6+sin(l.y+t)+t)+.80*sin(l.y*1.47+sin(l.x*.84-t)-t);
      float light=exp(-7.5*abs(threads))*(.3+.7*small);
      bed=mix(bed,bed*vec3(1.14,1.03,.76),shallow);
      vec3 trans=exp(-travel*vec3(2.26,1.21,1.06));
      vec3 through=bed*(1.07+sunlight*(.61+.61*light))*trans+vec3(.045,.38,.36)*(.84+.16*sunlight)*(1.-trans);
      vec2 uv=projected.xy/projected.w*.5+.5+slope*vec2(.048,.102);
      vec3 ref=texture2D(reflection,clamp(uv,vec2(.001),vec2(.999))).rgb;
      float fresnel=.035+.77*pow(1.-ndv,4.1);
      vec3 halfVec=normalize(view+normalize(vec3(-.18,.38,.91)));
      float glint=pow(max(dot(n,halfVec),0.),210.);
      vec3 result=mix(through,ref,fresnel)+vec3(1.,.89,.65)*glint*.73+vec3(.39,.56,.55)*foam*.44;
      gl_FragColor=vec4(result,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});


const water=new T.Mesh(new T.PlaneGeometry(COURT.waterX*2,COURT.waterZ*2,288,224),waterMat);
water.name='Floodwater';water.rotation.x=-Math.PI/2;water.position.set(COURT.cx,0,COURT.cz);
scene.add(water);
const cutAtWater=new T.Plane(v(0,1,0),-.012);
const dir=new T.Vector3(),look=new T.Vector3();
let reflectionTimer=Infinity;
function drawReflection(){
  camera.getWorldDirection(dir);
  reflected.position.copy(camera.position);reflected.position.y*=-1;
  look.copy(dir);look.y*=-1;look.add(reflected.position);
  reflected.lookAt(look);reflected.updateMatrixWorld();
  reflectMatrix.multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse);
  water.visible=false;splashes.visible=false;
  renderer.clippingPlanes=[cutAtWater];
  renderer.setRenderTarget(reflectMap);renderer.clear();renderer.render(scene,reflected);
  renderer.setRenderTarget(null);renderer.clippingPlanes=[];
  water.visible=true;splashes.visible=true;
  if(sun.shadow.map)waterMat.uniforms.shadowDepth.value=sun.shadow.map.texture;
}
const MAX_DROPS=224;
const drops=Array.from({length:MAX_DROPS},()=>({t:Infinity}));
const positions=new Float32Array(MAX_DROPS*3);
const strengths=new Float32Array(MAX_DROPS);
const sprayGeometry=new T.BufferGeometry();
const positionAttr=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
const strengthAttr=new T.BufferAttribute(strengths,1).setUsage(T.DynamicDrawUsage);
sprayGeometry.setAttribute('position',positionAttr);
sprayGeometry.setAttribute('opacity',strengthAttr);
const splashes=new T.Points(sprayGeometry,new T.ShaderMaterial({
  transparent:true,depthWrite:false,vertexShader:`
    attribute float opacity; varying float alpha;
    void main(){
      alpha=opacity;vec4 view=modelViewMatrix*vec4(position,1.);
      gl_PointSize=clamp(20./-view.z,1.2,5.2);
      gl_Position=projectionMatrix*view;
    }
  `,fragmentShader:`
    varying float alpha;
    void main(){
      float a=alpha*(1.-smoothstep(.23,.5,length(gl_PointCoord-.5)));
      if(a<.003)discard;
      gl_FragColor=vec4(.73,.94,.98,a);
    }
  `
}));
splashes.frustumCulled=false;scene.add(splashes);
let dropIndex=0;
function splash(x,z,t){
  events[ringIndex++%SIZE].set(x,z,t);
  const count=reduced.matches?5:18;
  for(let k=0;k<count;k++){
    const a=k*2.399963+Math.random()*.24, speed=.3+Math.random()*.86;
    Object.assign(drops[dropIndex++%MAX_DROPS],{x,z,t,dx:speed*Math.cos(a),dz:speed*Math.sin(a),dy:1.+Math.random()*1.17});
  }
}
function moveDrops(t){
  drops.forEach((d,i)=>{
    const age=t-d.t,y=.019+d.dy*age-4.9*age*age;
    if(age>=0 && age<.5 && y>0){
      positions.set([d.x+d.dx*age,y,d.z+d.dz*age],i*3);
      strengths[i]=Math.max(0,1-age*2.23)*.9;
    }else strengths[i]=0;
  });
  positionAttr.needsUpdate=true;strengthAttr.needsUpdate=true;
}

let audio,bus,wind,windTone,noise,muted=false;
function startAudio(){
  if(!audio){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    audio=new Audio();bus=audio.createGain();bus.gain.value=muted?0:.64;bus.connect(audio.destination);
    noise=audio.createBuffer(1,audio.sampleRate*5,audio.sampleRate);
    const buffer=noise.getChannelData(0);
    for(let i=0;i<buffer.length;i++)buffer[i]=Math.random()*2-1;
    const air=audio.createBufferSource();air.buffer=noise;air.loop=true;
    const low=audio.createBiquadFilter();low.type='highpass';low.frequency.value=78;
    windTone=audio.createBiquadFilter();windTone.type='lowpass';windTone.frequency.value=390;windTone.Q.value=.45;
    wind=audio.createGain();wind.gain.value=.19;
    air.connect(low).connect(windTone).connect(wind).connect(bus);air.start();
  }
  if(audio.state!=='running')audio.resume().catch(()=>{});
}
function burst(t,duration,frequency,volume,quality=1){
  const src=audio.createBufferSource();src.buffer=noise;
  const filter=audio.createBiquadFilter();filter.type='bandpass';filter.frequency.value=frequency;filter.Q.value=quality;
  const gain=audio.createGain();
  gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(volume,t+.01);
  gain.gain.exponentialRampToValueAtTime(.001,t+duration);
  src.connect(filter).connect(gain).connect(bus);
  src.start(t,Math.random()*2);src.stop(t+duration+.014);
}
function stepSound(wet){
  if(!audio||muted)return;
  const t=audio.currentTime;
  if(wet){
    burst(t,.22,620,.34,.6);
    burst(t+.027,.18,2440,.16,.9);
    burst(t+.09,.18,920,.096,1.2);
  }else burst(t,.15,215,.16,.65);
}
function lockSound(){
  if(!audio||muted)return;
  const now=audio.currentTime;
  for(const [delay,freq,g] of [[0,970,.22],[.092,1780,.29],[.175,1240,.19],[.32,780,.16]]){
    const t=now+delay;
    burst(t,.075,freq,g,2.8);
    const tone=audio.createOscillator(),amp=audio.createGain();
    tone.type='triangle';tone.frequency.setValueAtTime(freq,t);tone.frequency.exponentialRampToValueAtTime(freq*.69,t+.060);
    amp.gain.setValueAtTime(g*.24,t);amp.gain.exponentialRampToValueAtTime(.001,t+.070);
    tone.connect(amp).connect(bus);tone.start(t);tone.stop(t+.074);
  }
}
$('sound').addEventListener('click',()=>{
  startAudio();muted=!muted;
  if(bus)bus.gain.setTargetAtTime(muted?0:.64,audio.currentTime,.035);
  $('sound').textContent=muted?labels.soundOff:labels.soundOn;
  $('sound').setAttribute('aria-pressed',String(muted));
});

const keys=new Set();
const eye=new T.Vector3(0,1.62,.77);
const candidate=new T.Vector3(), aim=new T.Vector3();
const pitchMax=Math.PI*.47;
let yaw=0,pitch=-.054,playing=false,drag=null,elapsed=0,last=0,step=0,foot=1,lockedAt=-10,lastWind=0;
function basinRadius(x,z){return Math.hypot((x-COURT.cx)/COURT.waterX,(z-COURT.cz)/COURT.waterZ);}
const wetAt=(x,z)=>basinRadius(x,z)<1;
// Use the same arc as the Blender export to trace the solid walls.
function mapPoint(x,y){
  const r=15.8;
  let k=T.MathUtils.clamp((y-13)/4,0,1);
  if(y>22)k*=Math.max(.35,1-(y-22)*.09);
  return onNorthWing(expandX(x+k*(r*Math.sin(x/r)-x)),expandZ(-y+k*r*(1-Math.cos(x/r))));
}
const segments=extraWalls.slice();
function boundary(x0,x1,y,w){
  for(let x=x0;x<x1;x+=.5){
    segments.push([mapPoint(x,y),mapPoint(Math.min(x+.5,x1),y),w]);
  }
}
boundary(-19.8,-1.68,19.72,.72);
boundary(1.50,11.69,19.93,.73);
boundary(-2.33,2.21,23.26,.74);
boundary(11.57,18.20,21.4,.90);
const feet=[[-8.6,9.9],[-6.95,14.4],[-4.46,17.4],[-2.17,18.5],
  [3.57,14.66],[6.75,15.76],[9.37,10.9]].map(p=>mapPoint(...p));
function closeToSegment(x,z,a,b,r){
  const dx=b[0]-a[0],dz=b[1]-a[1];
  const t=T.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1);
  return (x-a[0]-t*dx)**2+(z-a[1]-t*dz)**2<r*r;
}
function blocked(x,z){
  if(basinRadius(x,z)>1.72)return true;
  if(Math.abs(x)<.84&&Math.abs(z+9.04)<.55)return true;
  if(segments.some(([a,b,r])=>closeToSegment(x,z,a,b,r)))return true;
  return feet.some(([a,b])=>(x-a)**2+(z-b)**2<.37**2);
}
function floorAt(x,z){
  return T.MathUtils.clamp((basinRadius(x,z)-1)/.017,0,1)*.164;
}
function canTurn(){
  camera.getWorldDirection(aim);
  return knobs.some(k=>{
    candidate.copy(k.position).sub(eye);
    const length=candidate.length();
    return length<1.78&&candidate.dot(aim)>length*.84&&
      (k.position.z>-9 ? eye.z>-8.89 : eye.z<-9.14);
  });
}
function turn(){
  if(!playing||!canTurn()||elapsed-lockedAt<.44)return;
  startAudio();lockSound();lockedAt=elapsed;
}
function showPlay(on){
  playing=on;
  document.body.classList.toggle('playing',on);
  $('veil').hidden=on;
  $('help').hidden=!on;
  $('reticle').hidden=!on;
  hint.hidden=true;
  if(!on){entry.textContent=labels.continueExploring;keys.clear();drag=null;}
}
function enterCourtyard(){
  startAudio();showPlay(true);canvas.focus({preventScroll:true});
  if(matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock){
    try{canvas.requestPointerLock()?.catch(()=>{});}catch{}
  }
}
entry.addEventListener('click',enterCourtyard);
$('meadowEntry').addEventListener('click',()=>{
  const {center,out,tangent}=collapseView;
  const start=center.clone().addScaledVector(out,-12).addScaledVector(tangent,2.7);
  eye.set(start.x,1.62+floorAt(start.x,start.z),start.z);
  const toward=center.clone().sub(start);
  yaw=Math.atan2(-toward.x,-toward.z);pitch=-.105;
  enterCourtyard();
});
let hadLock=false;
document.addEventListener('pointerlockchange',()=>{
  if(!document.pointerLockElement&&hadLock)showPlay(false);
  hadLock=document.pointerLockElement===canvas;
});
const controls=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);
window.addEventListener('keydown',e=>{
  if(!playing)return;
  if(controls.has(e.code)){e.preventDefault();keys.add(e.code);}
  if(e.code==='KeyE'&&!e.repeat)turn();
  if(e.code==='Escape'){showPlay(false);if(document.pointerLockElement===canvas)document.exitPointerLock();}
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>keys.clear());
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)keys.clear();
});
function rotate(dx,dy){
  yaw-=dx*.00275;pitch=T.MathUtils.clamp(pitch-dy*.00275,-pitchMax,pitchMax);
}
document.addEventListener('mousemove',e=>{
  if(playing&&document.pointerLockElement===canvas)rotate(e.movementX,e.movementY);
});
canvas.addEventListener('pointerdown',e=>{
  if(!playing)return;
  if(document.pointerLockElement===canvas){turn();return;}
  canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,d:0};
});
canvas.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  drag.d+=Math.hypot(dx,dy);drag.x=e.clientX;drag.y=e.clientY;
  rotate(dx,dy);
});
canvas.addEventListener('pointerup',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(drag.d<5)turn();
  drag=null;
});
canvas.addEventListener('pointercancel',()=>{drag=null;});
$('turn').addEventListener('click',turn);
for(const button of document.querySelectorAll('[data-dir]')){
  const key=button.dataset.dir;
  button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);keys.add(key);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(name,()=>keys.delete(key));
}
function movement(dt){
  const f=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
  const r=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
  if(!f&&!r)return;
  const wet=wetAt(eye.x,eye.z);
  const brisk=keys.has('ShiftLeft')||keys.has('ShiftRight');
  const speed=wet?(brisk?4.1:1.92):(brisk?5.8:2.55),scale=dt*speed/Math.hypot(f,r);
  const dx=(r*Math.cos(yaw)-f*Math.sin(yaw))*scale;
  const dz=(-r*Math.sin(yaw)-f*Math.cos(yaw))*scale;
  const x=eye.x,z=eye.z;
  if(!blocked(x+dx,z))eye.x+=dx;
  if(!blocked(eye.x,z+dz))eye.z+=dz;
  step+=Math.hypot(eye.x-x,eye.z-z);
  if(step>=.63){
    step-=.63;foot=-foot;
    const fx=eye.x+foot*.15*Math.cos(yaw),fz=eye.z-foot*.15*Math.sin(yaw);
    const inWater=wetAt(fx,fz);
    if(inWater)splash(fx,fz,elapsed);
    stepSound(inWater);
  }
}
function resize(){
  camera.aspect=canvas.clientWidth/canvas.clientHeight;
  camera.updateProjectionMatrix();
  reflected.aspect=camera.aspect;reflected.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.45));
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
  reflectMap.setSize(848,Math.max(230,Math.round(848/camera.aspect)));
  reflectionTimer=Infinity;
}
addEventListener('resize',resize);
resize();
// A stationary player reuses the same depth atlas. Switching the key light invalidates it.
const lightAim=new T.Vector3(), shadowAnchor=new T.Vector2(Infinity,Infinity);
function followLight(x,z,force=false){
  if(!force && Math.hypot(x-shadowAnchor.x,z-shadowAnchor.y)<9)return;
  shadowAnchor.set(x,z);
  sun.target.position.set(Math.round(x*2)/2,1,Math.round(z*2)/2);
  sun.position.copy(sun.target.position).addScaledVector(lightAim,96);
  sun.updateMatrixWorld();sun.target.updateMatrixWorld();
  renderer.shadowMap.needsUpdate=true;
}
function groundContacts(){
  const footprints=[],matrix=new T.Matrix4();
  const group=scene.getObjectByName('Collapsed glazed bay');
  // Project each oriented rubble bounding box onto the turf, including instanced stones.
  function project(mesh,world){
    const geometry=mesh.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const bounds=geometry.boundingBox,center=bounds.getCenter(new T.Vector3()).applyMatrix4(world);
    const size=bounds.getSize(new T.Vector3());
    if(center.y>1.12 || size.lengthSq()===0)return;
    const e=world.elements;
    let xx=0,xz=0,zz=0;
    for(const [i,length] of [[0,size.x],[4,size.y],[8,size.z]]){
      const dx=e[i]*length,dz=e[i+2]*length;
      xx+=dx*dx;xz+=dx*dz;zz+=dz*dz;
    }
    const spread=Math.hypot(xx-zz,2*xz);
    const major=Math.sqrt(Math.max(0,(xx+zz+spread)*.5));
    const minor=Math.sqrt(Math.max(0,(xx+zz-spread)*.5));
    if(major>4.2 || minor<.028)return;
    footprints.push([center.x,.183,center.z,major*1.27+.09,minor*1.36+.09,.5*Math.atan2(2*xz,xx-zz)]);
  }
  if(group){
    group.updateWorldMatrix(true,true);
    group.traverse(mesh=>{
      if(!mesh.isMesh || !mesh.castShadow)return;
      if(!mesh.isInstancedMesh){project(mesh,mesh.matrixWorld);return;}
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        matrix.premultiply(mesh.matrixWorld);project(mesh,matrix);
      }
    });
  }
  footprints.push([0,.043,-9.05,2.35,.86,0]);
  const geo=new T.PlaneGeometry(1,1);geo.rotateX(-Math.PI/2);
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      void main(){float a=1.-smoothstep(.06,1.,dot(p,p));gl_FragColor=vec4(0.,0.,0.,a*.41);
        #include <colorspace_fragment>
      }`
  });
  const contacts=new T.InstancedMesh(geo,mat,footprints.length),pose=new T.Object3D();
  footprints.forEach(([x,y,z,w,d,angle],i)=>{
    pose.position.set(x,y,z);pose.scale.set(w,1,d);pose.rotation.y=-angle;
    pose.updateMatrix();contacts.setMatrixAt(i,pose.matrix);
  });
  contacts.name='Contact shade beneath masonry, pipes and threshold';scene.add(contacts);
}
groundContacts();
const woodland=scene.getObjectByName('Mixed woodland and undergrowth');
const thresholdLight=new T.PointLight(0xffbb72,0,3.1,2);
thresholdLight.position.set(-.27,.8,-8.46);scene.add(thresholdLight);
// The detailed lake module supplies its own uniforms when present.
if(!waterMat.userData.handlesCourtyardLighting){
  waterMat.uniforms.lightAim={value:lightAim};
  waterMat.uniforms.night=midnight;
  waterMat.fragmentShader='uniform vec3 lightAim;uniform float night;\n'+waterMat.fragmentShader
    .replace('normalize(vec3(-.18,.38,.91))','lightAim')
    .replace('gl_FragColor=vec4(result,1.);',`
      vec3 moonWater=mix(through*vec3(.029,.046,.083),ref,.23+.72*pow(1.-ndv,3.))
        +vec3(.45,.62,.83)*glint+.064*foam;
      gl_FragColor=vec4(mix(result,moonWater,night),1.);`);
}
function setCourtyardLighting(mode){
  if(mode!=='day' && mode!=='midnight')return;
  const night=mode==='midnight';
  midnight.value=night?1:0;
  lightAim.copy(night?moonDirection:sunDirection);
  sun.color.setHex(night?0xa3c1ff:0xffedcc);sun.intensity=night?.72:2.75;
  sun.shadow.radius=night?2.5:1;
  fill.color.setHex(night?0x819dcd:0xc5dfff);
  fill.groundColor.setHex(night?0x3d4762:0x758568);fill.intensity=night?.39:1.23;
  scene.fog.color.setHex(night?0x34445c:0xbad3df);scene.fog.density=night?.0041:.0037;
  woodland.material.color.setHex(night?0x586e92:0xffffff);
  thresholdLight.intensity=night && !scene.userData.hasThresholdSeam ? 1.15 : 0;
  followLight(eye.x,eye.z,true);
  reflectionTimer=Infinity;
  $('timeMode').textContent=night?labels.midnight:labels.daytime;
  $('timeMode').setAttribute('aria-label',labels.midnight);
  $('timeMode').title=night?labels.switchToDaytime:labels.switchToMidnight;
  $('intro').textContent=night?labels.introMidnight:labels.intro;
  $('timeMode').setAttribute('aria-pressed',String(night));
  document.body.dataset.time=mode;
  const detail={mode,sky,direction:lightAim.clone()};
  window.courtyardLighting=detail;
  window.dispatchEvent(new CustomEvent('courtyard-lighting',{detail}));
}
window.setCourtyardLighting=setCourtyardLighting;
function toggleTime(){setCourtyardLighting(midnight.value?'day':'midnight');}
$('timeMode').addEventListener('click',toggleTime);
window.addEventListener('keydown',e=>{if(playing && !e.repeat && e.code==='KeyT')toggleTime();});
setCourtyardLighting(new URLSearchParams(location.search).get('time')==='midnight'?'midnight':'day');


function frame(ms){
  requestAnimationFrame(frame);
  const dt=Math.min(.05,(ms-last)/1000)||0;last=ms;
  elapsed+=dt;
  time.value=reduced.matches?0:elapsed;
  waterMat.uniforms.clock.value=elapsed;
  if(playing)movement(dt);
  const target=1.62+floorAt(eye.x,eye.z);
  eye.y+=Math.min(dt*9,1)*(target-eye.y);
  camera.position.copy(eye);
  camera.rotation.set(pitch,yaw,0,'YXZ');
  camera.updateMatrixWorld();
  followLight(eye.x,eye.z);
  const lockAge=elapsed-lockedAt;
  const twist=lockAge>=0&&lockAge<.49?Math.sin(lockAge*27)*Math.pow(1-lockAge/.49,1.5)*.60:0;
  for(const knob of knobs)knob.rotation.z=twist;
  if(playing){
    const near=canTurn();
    hint.hidden=!(near||lockAge<1.75);
    hint.textContent=lockAge<1.75?labels.doorLocked:matchMedia('(pointer:coarse)').matches?labels.tryLatch:labels.tryLatchKey;
  }
  if(wind&&elapsed-lastWind>.12){
    lastWind=elapsed;
    const gust=.5+.31*Math.sin(elapsed*.73)+.19*Math.sin(elapsed*.286+.4);
    wind.gain.setTargetAtTime((playing?.18:.08)+gust*.095,audio.currentTime,.14);
    windTone.frequency.setTargetAtTime(310+gust*290,audio.currentTime,.14);
  }
  moveDrops(elapsed);
  reflectionTimer+=dt;
  if(reflectionTimer>=.033){drawReflection();reflectionTimer=0;}
  renderer.render(scene,camera);

}

$('meadowEntry').disabled=false;entry.disabled=false;entry.textContent=labels.enter;
requestAnimationFrame(frame);

