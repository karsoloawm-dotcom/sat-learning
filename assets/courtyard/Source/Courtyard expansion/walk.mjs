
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
      ` + (kind==='iron' ? `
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

function finishFacade(mat, runoff = 'none') {
  const compile = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey();
  const bay = runoff === 'bay';
  mat.onBeforeCompile = shader => {
    compile(shader);
    shader.uniforms.facadeWear = {value: wearMap};
    shader.vertexShader = `
      varying vec3 facadePoint;
      varying vec3 facadeNormal;
      ${bay ? 'attribute vec4 runoffProfile; varying vec4 facadeRunoff; varying float facadeBayX;' : ''}
    ` + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 facadePosition = vec4(transformed, 1.);
      vec3 facadeN = normal;
      #ifdef USE_INSTANCING
        facadePosition = instanceMatrix * facadePosition;
        // These batches use box faces with axis-aligned local normals.
        facadeN = mat3(instanceMatrix) * facadeN;
        ${bay ? 'facadeRunoff = runoffProfile; facadeBayX = position.x * length(instanceMatrix[0].xyz);' : ''}
      #endif
      facadePoint = (modelMatrix * facadePosition).xyz;
      facadeNormal = normalize(mat3(modelMatrix) * facadeN);
      #include <project_vertex>
    `);
    shader.fragmentShader = `
      uniform sampler2D facadeWear;
      varying vec3 facadePoint;
      varying vec3 facadeNormal;
      ${bay ? 'varying vec4 facadeRunoff; varying float facadeBayX;' : ''}
      float runoffBelow(float drop, float length) {
        return smoothstep(0., .07, drop) * (1. - smoothstep(.10, length, drop));
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 n = normalize(facadeNormal);
      float vertical = 1. - abs(n.y);
      float height = facadePoint.y;
      vec2 acrossWall = vec2(n.z, -n.x);
      float alongWall = dot(facadePoint.xz, acrossWall) + facadePoint.x * (1. - vertical);
      vec3 washes = texture2D(facadeWear, facadePoint.xz * .064 + vec2(height * .047, -height * .092)).rgb;
      vec3 plaster = texture2D(facadeWear, vec2(alongWall, mix(facadePoint.z, height, vertical)) * .72).rgb;
      float dampHeight = .70 + .95 * washes.g + .22 * (plaster.b - .5);
      float damp = (1. - smoothstep(.16, dampHeight, height)) * (.64 + .27 * washes.r);
      diffuseColor.rgb *= .95 + .11 * washes.b + .065 * (plaster.g - .5);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.42, .49, .37), damp);

      ${runoff === 'none' ? '' : `
        // Weather trails broaden and break up as they run away from an edge.
        vec3 trail = texture2D(facadeWear, vec2(alongWall * 1.22 + .036 * plaster.g, height * .13)).rgb;
        float channels = smoothstep(.44, .77, trail.r * .72 + trail.g * .28);
        ${bay ? `
          float cornice = facadeRunoff.x;
          float sill = facadeRunoff.y;
          float sillSpan = facadeRunoff.z;
          float underSill = smoothstep(.0, .13, sillSpan - abs(facadeBayX));
        ` : `
          // Lower edges of the cornice and shaped sills in the baked arcade.
          float cornice = 2.88;
          float sill = .37;
          float underSill = 1.;
        `}
        float corniceDrop = cornice - height;
        float sillDrop = sill - height;
        float corniceRunoff = runoffBelow(corniceDrop, .43 + 1.57 * washes.r);
        float sillRunoff = runoffBelow(sillDrop, .30 + .69 * washes.g) * underSill;
        float deposit = max(corniceRunoff * (.17 + .71 * channels),
                            sillRunoff * (.26 + .74 * channels));
        ${bay ? `
          // Sill ends shed a thin trail onto the jamb. Canopy stays feed longer traces.
          float trailX = abs(facadeBayX + .08 * (trail.g - .5));
          float sillEnd = 1. - smoothstep(.018, .135, abs(trailX - sillSpan));
          float sillTrail = step(.1, sillSpan) * sillEnd * runoffBelow(sillDrop, .55 + .56 * washes.b);
          float bracket = facadeRunoff.w;
          float bracketTrail = (1. - smoothstep(.015, .15, abs(trailX - bracket))) *
                               step(.1, bracket) * runoffBelow(2.395 - height, .94 + .95 * washes.g);
          deposit = max(deposit, max(sillTrail * .66, bracketTrail * .60) * (.43 + .57 * channels));
        ` : ''}
        diffuseColor.rgb *= mix(vec3(1.), vec3(.56, .58, .49), deposit * vertical);
      `}
    `);
  };
  mat.customProgramCacheKey = () => key + '/facade/' + runoff;
  return mat;
}

const windowSky = new T.WebGLCubeRenderTarget(128, {
  depthBuffer: false,
  generateMipmaps: true,
  minFilter: T.LinearMipmapLinearFilter,
});
const windowReflection = {value: .28};

function updateWindowSky({sky: skyMesh, mode}) {
  // Capture only the sky, once at startup and once per lighting change.
  const captureScene = new T.Scene();
  const shell = skyMesh.clone(false);
  shell.position.set(0, 0, 0);
  captureScene.add(shell);
  const capture = new T.CubeCamera(.1, camera.far, windowSky);
  capture.update(renderer, captureScene);
  windowReflection.value = mode === 'midnight' ? .45 : .28;
}

window.addEventListener('courtyard-lighting', event => updateWindowSky(event.detail));

function finishWindow(mat) {
  const compile = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = shader => {
    compile(shader);
    shader.uniforms.windowWear = {value: wearMap};
    shader.uniforms.windowSky = {value: windowSky.texture};
    shader.uniforms.windowReflection = windowReflection;
    shader.vertexShader = 'varying vec3 panePoint, paneNormal, paneFilm;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', `
      vec4 panePosition = vec4(transformed, 1.);
      paneFilm = vec3(0., 0., .74);
      #ifdef USE_INSTANCING
        panePosition = instanceMatrix * panePosition;
        // The pane center keeps film placement stable as the camera moves.
        vec3 center = (modelMatrix * instanceMatrix[3]).xyz;
        vec3 varied = fract(sin(vec3(dot(center, vec3(12.9, 78.2, 41.1)),
                                     dot(center, vec3(39.3, 17.4, 63.5)),
                                     dot(center, vec3(57.7, 93.1, 11.3)))) * 4375.85);
        paneFilm = vec3(varied.xy, mix(.25, .96, varied.z));
      #endif
      panePoint = (modelMatrix * panePosition).xyz;
      paneNormal = transposeMat3(mat3(viewMatrix)) * transformedNormal;
      #include <project_vertex>
    `);
    shader.fragmentShader = `
      varying vec3 panePoint, paneNormal, paneFilm;
      uniform sampler2D windowWear;
      uniform samplerCube windowSky;
      uniform float windowReflection;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 glassNormal = normalize(paneNormal);
      float acrossPane = dot(panePoint.xz, vec2(glassNormal.z, -glassNormal.x));
      vec2 filmUV = vec2(acrossPane, panePoint.y) * vec2(.81, .44) + paneFilm.xy;
      vec3 film = texture2D(windowWear, filmUV).rgb;
      float mineralFilm = smoothstep(.30, .86, .65 * film.r + .35 * film.g);
      float dust = .10 + paneFilm.z * (.68 * mineralFilm + .13 * film.b);
      diffuseColor.rgb *= mix(vec3(.35, .40, .43), vec3(.63, .57, .46), dust);
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec3 viewToPane = normalize(panePoint - cameraPosition);
      vec3 skyRay = reflect(viewToPane, glassNormal);
      float facing = max(0., dot(-viewToPane, glassNormal));
      float fresnel = pow(1. - facing, 3.);
      float aboveHorizon = smoothstep(-.22, .13, skyRay.y);
      vec3 reflectedSky = textureCube(windowSky, skyRay, .8 + 2.2 * dust).rgb;
      // Mineral film softens the reflected shape and obscures its brighter parts.
      totalEmissiveRadiance += reflectedSky * vec3(.76, .90, 1.) *
        mix(.29, 1., aboveHorizon) *
        (windowReflection + .28 * fresnel) * (1. - .62 * dust);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .76, dust * .65);
    `);
  };
  mat.customProgramCacheKey = () => key + '/sky-glazing';
  return mat;
}


const materials=new Map();
function material(meta){
  const wall=meta.name?.startsWith('Continuous backing wall');
  const materialKey=wall?meta.material+'/backing':meta.material;
  if(materials.has(materialKey))return materials.get(materialKey);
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
      diffuseColor.rgb *= ${stone?'1.':(plant||glass)?'1.+.05*mottling':'.94+.085*mottling+.025*sin(localPoint.x*87.+localPoint.y*99.)'};
    `);
    if(wing){
      s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nfloat cover = 1. - .73 * smoothstep(0.2,2.9,localPoint.x);\nreflectedLight.directDiffuse *= cover; reflectedLight.directSpecular *= cover;');
    }
  };
  m.customProgramCacheKey=()=>[plant?'foliage':glass?'glass':'ruin',wing].join('/');
  if(stone)finishFacade(m,wall?'wing':'none');
  else if(meta.material.includes('limestone'))finish(m,'plaster');
  else if(glass)finishWindow(m);
  else if(/^(Steel|Sash)/.test(meta.material))finish(m,'iron');
  materials.set(materialKey,m);
  return m;
}

const COURT={xScale:1.42,zScale:1.37,cx:0,cz:-9,waterX:25.8,waterZ:20.5,ringScale:1.44};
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
const northOpening=0;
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
  const bed=box('Flood bed and outer earth',0,-.68,COURT.cz,104,.22,87,surface(0x38514d));
  bed.castShadow=false;
  annulus('Outer courtyard bank',COURT.waterX,COURT.waterZ,1.44,1.62,-.10,.164,surface(0x617148));
}

for(const m of objects){
  if(m.kind!=="01")continue;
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
  const shore = 1.53, turfOuter = 1.62;
  const tau = Math.PI * 2;
  const saturate = value => Math.max(0, Math.min(1, value));
  const grassAt = (x,z) => Math.atan2(x/COURT.waterX, -(z-COURT.cz)/COURT.waterZ);
  const turfAt = (x,z) => Math.sin(.43*x+.67*z) + .61*Math.sin(1.3*x-.83*z) + .26*Math.cos(3.1*x+1.8*z);
  function pathWidth(x,z,angle) {
    const offset = .36*Math.sin(z*.23+x*.18) + .20*Math.sin(z*.89-x*.63);
    return Math.min(...gateAngles.map(gate => Math.abs(Math.atan2(Math.sin(angle-gate), Math.cos(angle-gate)))*46+offset));
  }
  const turfPositions = [], turfUV = [], turfIndex = [];
  const edges = [shore,1.57,turfOuter], sectors = 224;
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
    const a=random()*tau,r=1.545+.067*random();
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
  plantBelt(1.53,1.62,5.2,.96);
}


// The apron starts under the meadow. Beyond it, sample a single continuous height field.
const sunDirection = new T.Vector3(-.82,.96,.32).normalize();
const moonDirection = new T.Vector3(.43,.37,-.90).normalize();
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
  const east=T.MathUtils.smoothstep(x+.2*z,-44,68);
  return .158 + 4*mesa + (.16+.28*east)*rise*(foothills + T.MathUtils.smoothstep(outer,2.5,5.4)*ridge-saddle+spur);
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
  const derivatives=renderer.capabilities.isWebGL2 || renderer.extensions.has('OES_standard_derivatives');
  const material=new T.ShaderMaterial({
    extensions:{derivatives},
    defines:{SKY_DERIVATIVES:derivatives?1:0},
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
        float width=.09;
        #if SKY_DERIVATIVES
          width=clamp(length(fwidth(cell))*.45,.035,.26);
        #endif
        return (1.-smoothstep(.0,width+.046,r))*step(.925,starHash(id+23.4));
      }
      void main(){
        vec3 d=normalize(ray);
        float height=d.y, towards=max(dot(d,lightDir),0.);
        vec3 horizon=mix(vec3(.53,.65,.73),vec3(.72,.84,.92),pow(towards,5.));
        vec3 clear=mix(horizon,vec3(.047,.37,.79),smoothstep(-.04,.66,height));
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


addCourtyardGround();
function buildArcadedRing() {
  const path = ringPath();
  const gates = new Set(rimAngles.map(angle => nearestBay(path, angle)));
  const count = path.length - 1;
  const corniceTop = 6.9;
  const depth = 3.35;
  const floor = -.38;
  const balcony = 3.55;
  const baysPerBatch = 14;
  const unit = new T.BoxGeometry(1, 1, 1);
  const masonry = finishArcadeWall(surface(0xcec4ad, .87));
  const trim = finishFacade(surface(0xd9cfb5, .80));
  const recess = surface(0x393f3a, .97);
  const metal = finish(surface(0x626154, .77, .18), 'iron');
  const glazing = finishWindow(surface(0x53666c, .37, .08));
  const plinth = finishFacade(surface(0x989680, .92));
  const batches = new Map();
  const group = new T.Group();
  group.name = 'Two-storey flooded arcade';

  // Glass set well back in stone reveals sees less of the sky dome.
  const compileGlazing = glazing.onBeforeCompile.bind(glazing);
  const glazingKey = glazing.customProgramCacheKey();
  glazing.onBeforeCompile = shader => {
    compileGlazing(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',
      'totalEmissiveRadiance *= .60;\n#include <lights_fragment_begin>');
  };
  glazing.customProgramCacheKey = () => glazingKey + '/arcade-reveal';

  function finishArcadeWall(material) {
    finishFacade(material);
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = shader => {
      compile(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', [
        'vec3 rain = texture2D(facadeWear, vec2(alongWall * 1.12, height * .16)).rgb;',
        'float stream = smoothstep(.40, .76, rain.r * .75 + rain.g * .25);',
        'float corniceRain = runoffBelow(6.56 - height, .43 + 1.05 * washes.r);',
        'float sillRain = runoffBelow(4.08 - height, .30 + .68 * washes.g);',
        'float balconyRain = runoffBelow(3.45 - height, .51 + 1.04 * washes.b);',
        'float runoff = vertical * (.17 + .61 * stream) * max(corniceRain, max(sillRain * .54, balconyRain));',
        'diffuseColor.rgb *= mix(vec3(1.), vec3(.58,.58,.51), runoff);',
        '#include <roughnessmap_fragment>',
      ].join('\n'));
      shader.uniforms.arcadeNight=midnight;
      shader.fragmentShader='uniform float arcadeNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', `
        float lowAir=exp(-max(0.,height)*.73)*smoothstep(6.,36.,length(vViewPosition));
        // Broken bands of green reflected light beneath the cornice and balcony.
        float ledgeBounce=exp(-abs(height-6.55)*1.25)+.7*exp(-abs(height-3.30)*1.55);
        outgoingLight+=(1.-arcadeNight)*ledgeBounce*vec3(.025,.13,.048)*(.65+.35*washes.g);
        outgoingLight+=mix(vec3(.032,.105,.082),vec3(.002,.004,.009),arcadeNight)*lowAir;
        #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => key + '/arcade-rain';
    return material;
  }

  const compilePlinth = plinth.onBeforeCompile.bind(plinth);
  const plinthKey = plinth.customProgramCacheKey();
  plinth.onBeforeCompile = shader => {
    compilePlinth(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', [
      'float mossHeight = .16 + .48 * washes.g;',
      'float moss = (1. - smoothstep(-.10, mossHeight, height))',
      '  * smoothstep(.29, .71, .61 * plaster.g + .39 * washes.r);',
      'float wet = 1. - smoothstep(-.04, .22 + .14 * washes.r, height);',
      'diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .29 * wet), vec3(.083,.104,.049), .78 * moss);',
      '#include <roughnessmap_fragment>',
      'roughnessFactor = mix(roughnessFactor, .60, .55 * wet);',
    ].join('\n'));
  };
  plinth.customProgramCacheKey = () => plinthKey + '/plaza-waterline';

  const lower = {radius: .305, rise: .82, spring: 2.47};
  const gate = {radius: .355, rise: 1.03, spring: 2.45};
  const upper = {radius: .242, rise: .68, spring: 1.99};
  const lowerTop = balcony - floor;
  const upperTop = 6.60 - balcony;

  function opening(shape, profile, base) {
    const {radius, rise, spring} = profile;
    shape.moveTo(-radius, base);
    shape.lineTo(-radius, spring);
    shape.absellipse(0, spring, radius, rise, Math.PI, 0, true);
    shape.lineTo(radius, base);
  }

  function panel(profile, height, base, door = false) {
    const shape = new T.Shape();
    if (door) {
      shape.moveTo(-.5, 0);
      shape.lineTo(-profile.radius, 0);
      shape.lineTo(-profile.radius, profile.spring);
      shape.absellipse(0, profile.spring, profile.radius, profile.rise, Math.PI, 0, true);
      shape.lineTo(profile.radius, 0);
      shape.lineTo(.5, 0);
      shape.lineTo(.5, height);
      shape.lineTo(-.5, height);
    } else {
      shape.moveTo(-.5, 0);
      shape.lineTo(.5, 0);
      shape.lineTo(.5, height);
      shape.lineTo(-.5, height);
      const voidShape = new T.Path();
      opening(voidShape, profile, base);
      voidShape.closePath();
      shape.holes.push(voidShape);
    }
    shape.closePath();
    const geometry = new T.ExtrudeGeometry(shape, {depth: .62, curveSegments: 12, bevelEnabled: false});
    const count = geometry.attributes.position.count;
    const normal = geometry.attributes.normal;
    // Keep the pale broad faces and the darker cut faces in one instanced material.
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const light = Math.abs(normal.getZ(i)) > .95 ? 1 : .75;
      colors.set([light, light, light], i * 3);
    }
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    return geometry;
  }

  function archRing({radius, rise, spring}, thickness) {
    const shape = new T.Shape();
    shape.moveTo(-radius - thickness, spring);
    shape.absellipse(0, spring, radius + thickness, rise + .16, Math.PI, 0, true);
    shape.lineTo(radius, spring);
    shape.absellipse(0, spring, radius, rise, 0, Math.PI, false);
    shape.closePath();
    return new T.ExtrudeGeometry(shape, {depth: .17, curveSegments: 12, bevelEnabled: false});
  }

  function archPane(profile, base) {
    const shape = new T.Shape();
    const margin = .012;
    opening(shape, {...profile, radius: profile.radius - margin, rise: profile.rise - .05}, base + .06);
    shape.closePath();
    return new T.ShapeGeometry(shape, 12);
  }

  const profiles = {
    lower: {wall: panel(lower, lowerTop, .67), trim: archRing(lower, .037), glass: archPane(lower, .67)},
    door: {wall: panel(gate, lowerTop, 0, true), trim: archRing(gate, .037)},
    upper: {wall: panel(upper, upperTop, .56), trim: archRing(upper, .031), glass: archPane(upper, .56)},
  };
  const solid = finishArcadeWall(surface(0xcec4ad, .87));
  solid.vertexColors = true;
  glazing.side = T.DoubleSide;
  const baluster = new T.LatheGeometry([
    [.125, 0], [.125, .095], [.076, .13], [.088, .25],
    [.055, .38], [.059, .48], [.10, .51], [.10, .58],
  ].map(([x, y]) => new T.Vector2(x, y)), 6);
  const brokenReturns = [-1, 1].map(side => {
    const outline = new T.Shape();
    const points = [[-.5, 0], [.5, 0], [.38, .18], [.47, .32], [.21, .43],
      [.28, .58], [.08, .66], [.15, .84], [-.17, .79], [-.26, 1], [-.5, .91]];
    outline.setFromPoints(points.map(([x, y]) => new T.Vector2(side * x, y)));
    outline.closePath();
    return new T.ExtrudeGeometry(outline, {depth: .67, steps: 1, bevelEnabled: false});
  });
  const pose = new T.Object3D();
  const tint = new T.Color();
  const random = gardenRandom(36183);
  let section, center, tangent, outward, angle;

  function point(x, z) {
    return center.clone().addScaledVector(tangent, x).addScaledVector(outward, z);
  }

  function place(geometry, material, x, y, z, sx, sy, sz, tone = 1) {
    let byGeometry = section.get(material);
    if (!byGeometry) section.set(material, byGeometry = new Map());
    let items = byGeometry.get(geometry);
    if (!items) byGeometry.set(geometry, items = []);
    const p = point(x, z);
    pose.position.set(p.x, y, p.z);
    pose.rotation.set(0, angle, 0);
    pose.scale.set(sx, sy, sz);
    pose.updateMatrix();
    items.push({matrix: pose.matrix.clone(), tone});
  }

  function bar(material, x, y, z, w, h, d, tone) {
    place(unit, material, x, y, z, w, h, d, tone);
  }

  function storey(specification, profile, bayWidth, y, base, tone, isOpen, hasGlass) {
    place(specification.wall, solid, 0, y, 0, bayWidth + .07, 1, 1, tone);
    place(specification.trim, trim, 0, y, -.14, bayWidth, 1, 1, tone);
    const spring = profile.spring;
    const jambX = (profile.radius + .014) * bayWidth;
    for (const x of [-jambX, jambX]) {
      bar(trim, x, y + (base + spring) * .5, -.075, .17, spring - base, .24, tone);
      bar(trim, x, y + spring, -.12, .22, .105, .26, tone);
    }
    bar(trim, 0, y + spring + profile.rise + .066, -.14, .22, .27, .26, tone);
    if (isOpen) return;
    const width = profile.radius * bayWidth * 2;
    bar(recess, 0, y + (base + spring + profile.rise) * .5, 1.04,
      width + .26, spring + profile.rise - base + .10, .20);
    bar(trim, 0, y + base, -.065, width + .33, .16, .43, tone);
    if (!hasGlass) return;
    place(specification.glass, glazing, 0, y, .25, bayWidth, 1, 1);
    bar(metal, 0, y + (base + spring + profile.rise) * .5, .20,
      .048, spring + profile.rise - base - .10, .08);
    bar(metal, 0, y + spring - .018, .20, width - .05, .058, .084);
  }

  for (let i = 0; i < count; i++) {
    const a = path[i], b = path[i + 1];
    const width = a.distanceTo(b);
    center = a.clone().lerp(b, .5);
    tangent = a.clone().sub(b).normalize();
    outward = v(-tangent.z, 0, tangent.x);
    angle = Math.atan2(-tangent.z, tangent.x);
    const sectionIndex = Math.floor(i / baysPerBatch);
    if (!batches.has(sectionIndex)) batches.set(sectionIndex, new Map());
    section = batches.get(sectionIndex);
    const tone = .91 + .13 * random();
    const passage = gates.has(i);
    const door = passage || i % 7 === 2 || i % 11 === 8;
    const brokenUpper = !passage && (i % 21 === 9 || i % 21 === 10);
    const half = width * .5;
    storey(door ? profiles.door : profiles.lower, door ? gate : lower, width,
      floor, door ? 0 : .67, tone, door, random() > .26);
    if (door && !passage) {
      bar(recess, 0, 1.40, 1.38, width * .79, 3.42, .24);
    }
    if (passage) {
      const inner = point(0, -1.4), outer = point(0, depth + 1.15);
      entryPassages.push({inner: inner.toArray(), outer: outer.toArray()});
    }
    for (const side of passage ? [-1, 1] : [1]) {
      const start = point(passage ? side * gate.radius * width : -half, .36);
      const end = point(side * half, .36);
      extraWalls.push([[start.x, start.z], [end.x, end.z], .26]);
    }

    const plinthWidth = door ? width * (1 - 2 * gate.radius) * .5 : width;
    for (const x of door ? [-half + plinthWidth * .5, half - plinthWidth * .5] : [0]) {
      bar(plinth, x, .055, -.043, plinthWidth + .055, .83, .32, tone);
      bar(trim, x, .465, -.065, plinthWidth + .045, .12, .37, tone);
    }
    bar(masonry, -half, 1.98, -.045, .34, 3.10, .33, tone);
    bar(trim, -half, 3.31, -.10, .50, .21, .45, tone);
    bar(trim, 0, 3.59, .14, width + .10, .20, .86, tone);
    bar(masonry, 0, balcony, depth * .50, width + .09, .21, depth + .44, tone);

    if (brokenUpper) {
      // Two neighboring gaps break the parapet and reduce the storey to torn wall returns.
      const first = i % 21 === 9;
      place(brokenReturns[1], masonry, -half + width * .13, balcony, .04,
        width * .26, first ? 2.21 : .68, 1, tone * .90);
      place(brokenReturns[0], masonry, half - width * .16, balcony, .04,
        width * .32, first ? .76 : 1.84, 1, tone * .86);
      continue;
    }
    storey(profiles.upper, upper, width, balcony, .56, tone, false, random() > .27);
    bar(masonry, -half, 5.16, -.052, .25, 2.94, .33, tone);
    bar(trim, -half, 6.49, -.08, .35, .17, .41, tone);
    bar(masonry, 0, corniceTop - .17, depth * .5, width + .08, .34, depth + .72, tone);
    bar(trim, 0, corniceTop - .055, -.15, width + .11, .14, .66, tone);
    bar(trim, 0, corniceTop + .075, -.13, width + .08, .16, .48, tone);
    bar(trim, -half + .035, corniceTop + .44, -.13, .29, .72, .36, tone);
    const brokenRail = i % 12 === 6;
    for (let spindle = 1; spindle <= 8; spindle++) {
      if (brokenRail && spindle >= 3 && spindle <= 6) continue;
      const x = width * (spindle / 9 - .5);
      place(baluster, trim, x, corniceTop + .135, -.13, 1, 1, 1, tone);
    }
    if (!brokenRail) bar(trim, 0, corniceTop + .74, -.13, width + .08, .135, .45, tone);

    if (i % 11 === 3 || i % 17 === 6) {
      const roofHeight = i % 11 === 3 ? 1.84 : 1.10;
      bar(masonry, .05, corniceTop + roofHeight * .50, 1.85, width * .91, roofHeight, 2.18, tone);
      bar(trim, .05, corniceTop + roofHeight, 1.85, width * .99, .17, 2.36, tone);
      bar(recess, .05, corniceTop + roofHeight * .57, .75, width * .36, roofHeight * .46, .026);
      for (let louver = 0; louver < 3; louver++) {
        bar(metal, .05, corniceTop + roofHeight * (.43 + louver * .12), .726,
          width * .35, .055, .05);
      }
    }
  }

  for (const section of batches.values()) {
    for (const [material, geometries] of section) for (const [geometry, items] of geometries) {
      const mesh = new T.InstancedMesh(geometry, material, items.length);
      mesh.castShadow = material !== glazing && material !== recess;
      mesh.receiveShadow = true;
      items.forEach(({matrix, tone}, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint.setScalar(tone));
      });
      group.add(mesh);
    }
  }
  scene.add(group);
  return group;
}


// Original rolled-steel members. Axes and roof bearings are in courtyard world space.
function buildDomeRibs(){
  const positions=[],colors=[],uvs=[];
  const palette=[0x79503a,0x694538,0x815742,0x644139].map(rgb=>new T.Color(rgb));
  const cutColor=new T.Color(0x995f40);
  const upAxis=v(0,1,0);
  function vertex(point,color,u,w){
    positions.push(point.x,point.y,point.z);
    colors.push(color.r,color.g,color.b);
    uvs.push(u,w);
  }
  function rectangle(width,depth){
    return [[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2]];
  }
  function iSection(width,depth,thickness){
    const w=width/2,h=depth/2,t=thickness;
    return [[-w,-h],[w,-h],[w,-h+t],[t/2,-h+t],[t/2,h-t],[w,h-t],
      [w,h],[-w,h],[-w,h-t],[-t/2,h-t],[-t/2,-h+t],[-w,-h+t]];
  }

  // Sweep a closed steel section along the member. The last flange can extend
  // past the snapped web. Flat normals retain the narrow sunlit arrises.
  function member(path,widthAxis,section,tint,tear=0){
    const n=section.length;
    const width=Math.max(...section.map(([x])=>Math.abs(x)));
    const depth=Math.max(...section.map(([,y])=>Math.abs(y)));
    const perimeter=[0], lengths=[0];
    for(let j=0;j<n;j++){
      const [x,y]=section[j], [nx,ny]=section[(j+1)%n];
      perimeter.push(perimeter[j]+Math.hypot(nx-x,ny-y));
    }
    const rows=path.map((p,i)=>{
      if(i) lengths.push(lengths[i-1]+p.distanceTo(path[i-1]));
      const axis=path[Math.min(path.length-1,i+1)].clone().sub(path[Math.max(0,i-1)]).normalize();
      const across=widthAxis.clone().addScaledVector(axis,-widthAxis.dot(axis)).normalize();
      const deep=axis.clone().cross(across);
      return section.map(([x,y])=>{
        const off=i===path.length-1?tear*(.31*x/width+.48*y/depth+.18*(x*y>0?1:-1)):0;
        return p.clone().addScaledVector(across,x).addScaledVector(deep,y).addScaledVector(axis,off);
      });
    });
    for(let i=1;i<rows.length;i++)for(let j=0;j<n;j++){
      const k=(j+1)%n, a=rows[i-1], b=rows[i];
      const u=lengths[i-1],end=lengths[i],w=perimeter[j],edge=perimeter[j+1];
      vertex(a[j],tint,u,w);vertex(a[k],tint,u,edge);vertex(b[k],tint,end,edge);
      vertex(a[j],tint,u,w);vertex(b[k],tint,end,edge);vertex(b[j],tint,end,w);
    }
    const caps=T.ShapeUtils.triangulateShape(section.map(([x,y])=>new T.Vector2(x,y)),[]);
    for(const [a,b,c] of caps){
      for(const j of [c,b,a])vertex(rows[0][j],tint,...section[j]);
      for(const j of [a,b,c])vertex(rows[rows.length-1][j],tear?cutColor:tint,...section[j]);
    }
  }

  // The dome has lost its crown. The long springers survive in clusters,
  // separated by short broken ones with a small lean at the free end.
  const bearings=[
    [-169,.46],[-148,.72],[-128,.64],[-109,.30],[-89,.14],[-70,.52],
    [-50,.85],[-30,.69],[-11,.25],[10,.36],[30,.74],[50,.89],[70,.62],
    [91,.22],[112,.44],[132,.68],[151,.35],[171,.78]
  ];
  const seatHeight=6.9;
  const center=v(COURT.cx,0,COURT.cz);
  const rise=Math.min(COURT.waterX,COURT.waterZ)*COURT.ringScale*.57;
  const ribs=bearings.map(([degrees,end],index)=>{
    const angle=T.MathUtils.degToRad(degrees);
    const foot=ringPoint(angle);
    const outward=foot.clone().sub(center).setY(0).normalize();
    const across=v(-outward.z,0,outward.x);
    function at(t){
      const phi=t*Math.PI*.5;
      const radial=1-t*(.34+.66*t);
      const curl=Math.pow(T.MathUtils.clamp((t/end-.76)/.24,0,1),2);
      return center.clone().lerp(foot,radial).setY(seatHeight+rise*Math.sin(phi))
        .addScaledVector(across,curl*(index%3-1)*.72);
    }
    const segments=Math.max(3,Math.ceil(end*24));
    const path=Array.from({length:segments+1},(_,i)=>at(end*i/segments));
    const tint=palette[index%palette.length];
    const primary=[6,7,10,11,14,17].includes(index);
    member(path,across,primary?iSection(.43,.69,.053):iSection(.30,.50,.040),
      tint,.35+(index%3)*.13);
    // Short bolted shoes and triangular knee braces seat each springer.
    const root=at(0);
    member([root.clone().addScaledVector(upAxis,-.55),root.clone().addScaledVector(upAxis,.10)],
      across,rectangle(.68,.80),tint);
    const braceRoot=root.clone().addScaledVector(outward,-1.02);
    member([braceRoot,at(.048)],across,iSection(.16,.24,.03),tint);
    return {at,end};
  });

  // Surviving purlins sit at roughly level courses. As the ribs shorten,
  // leave open bays and short torn rails without rebuilding a continuous ring.
  const levels=[.08,.175,.275,.38,.49,.605,.72];
  const purlinSection=iSection(.14,.20,.024);
  const purlinColors=[0x765139,0x855e46,0x634636].map(rgb=>new T.Color(rgb));
  for(let i=0;i<ribs.length;i++){
    const first=ribs[i], next=ribs[(i+1)%ribs.length];
    levels.forEach((level,row)=>{
      const firstAttached=level+.034<first.end;
      const nextAttached=level+.034<next.end;
      if(!firstAttached&&!nextAttached)return;
      const a=first.at(level), b=next.at(level);
      const tint=purlinColors[(i+row*2)%purlinColors.length];
      const missingSpan=i===8||(i+row*3)%8===3;
      const fullSpan=firstAttached&&nextAttached&&!missingSpan;
      if(fullSpan){
        const middle=a.clone().lerp(b,.5);
        middle.y-=.043+(i+row)%3*.026;
        member([a,middle,b],upAxis,purlinSection,tint);
        return;
      }
      if((i*3+row)%4===1)return;
      const fromFirst=firstAttached&&(!nextAttached||(i+row)%2===0);
      const root=fromFirst?a:b;
      const reach=.15+((i+row*2)%5)*.043;
      const tip=root.clone().lerp(fromFirst?b:a,reach);
      tip.y+=(i%3-1)*.16;
      member([root,tip],upAxis,purlinSection,tint,.13+(row%3)*.035);
    });
  }

  // The inner springers stand in the plaza. Their lower sweeps frame the
  // approach, while the perimeter ribs carry the surviving outer roof grid.
  const xRadius=ringPoint(Math.PI/2).x-center.x;
  const zRadius=center.z-ringPoint(0).z;
  const innerProfiles=[
    {side:-1,x:.402,z:.154,height:16.6,reach:.79},
    {side:-1,x:.362,z:.421,height:14.4,reach:.87},
    {side:1,x:.338,z:.196,height:17.7,reach:.86},
    {side:1,x:.395,z:.480,height:14.8,reach:.78}
  ];
  const vines=[];
  const innerRibs=innerProfiles.map(({side,x,z,height,reach},i)=>{
    const foot=center.clone().add(v(side*x*xRadius,-.23,-z*zRadius));
    const tint=palette[(i+1)%palette.length];
    const end=.86+(i%2)*.10;
    function at(t){
      const bend=t*t;
      const twist=Math.pow(T.MathUtils.clamp((t/end-.75)/.25,0,1),2);
      return foot.clone().add(v(-side*(reach*x*xRadius*bend+twist*.32),
        height*t,-(1.6*t+5.4*bend)));
    }
    const path=Array.from({length:25},(_,segment)=>at(end*segment/24));
    member(path,v(0,0,1),iSection(.46,.78,.064),tint,.40+i*.045);
    member([foot,foot.clone().add(v(0,.76,0))],v(0,0,1),rectangle(.72,1.02),tint);
    extraWalls.push([[foot.x,foot.z-.35],[foot.x,foot.z+.35],.38]);
    return {at,height,end,foot};
  });

  function crossbar(a,b,tint,broken=false){
    const knee=a.clone().lerp(b,broken?.56:.50);
    knee.y-=broken?.17:.072;
    if(broken)b.y-=.29;
    member([a,knee,b],upAxis,purlinSection,tint,broken?.22:0);
    return knee;
  }
  for(const side of [0,1]){
    const near=innerRibs[side*2],far=innerRibs[side*2+1];
    const sideRib=ribs[side===0?7:10];
    const highSide=ribs[side===0?6:11];
    for(const [row,y] of [3.4,5.6,7.45,9.34,11.22,13.08].entries()){
      const tint=purlinColors[(row+side)%3];
      const a=near.at((y-near.foot.y)/near.height);
      const b=far.at((y-far.foot.y)/far.height);
      const torn=row===4-side || (y-far.foot.y)/far.height>far.end-.02;
      const tip=torn?a.clone().lerp(b,.47+side*.10):b;
      const middle=crossbar(a,tip,tint,torn);
      if(row===1||row===3||row===5)vines.push({anchor:middle,length:.82+row*.15});
      if(row<2||(y-far.foot.y)/far.height>far.end-.02)continue;
      const roofT=2/Math.PI*Math.asin((y-seatHeight)/rise);
      const support=row%3===0?highSide:sideRib;
      if(roofT>support.end-.03)continue;
      const target=support.at(roofT);
      const endsShort=row===4+side;
      crossbar(b,endsShort?b.clone().lerp(target,.34):target,tint,endsShort);
      if(row===2||row===4)vines.push({anchor:b,length:1.48-side*.22});
    }
  }

  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.76,metalness:.27});
  material.onBeforeCompile=shader=>{
    shader.uniforms.oxideMap={value:wearMap};
    shader.uniforms.steelSun={value:sunDirection};
    shader.uniforms.steelNight=midnight;
    shader.vertexShader='varying vec2 steelUV;\n'+shader.vertexShader.replace(
      '#include <uv_vertex>','#include <uv_vertex>\nsteelUV=uv;');
    shader.fragmentShader='uniform sampler2D oxideMap;varying vec2 steelUV;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      vec3 oxidation=texture2D(oxideMap,steelUV*vec2(.29,.73)).rgb;
      diffuseColor.rgb*=.72+.43*oxidation.g;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.111,.051),
        .42*smoothstep(.48,.76,oxidation.r*.73+oxidation.b*.27));`);
    shader.fragmentShader='uniform vec3 steelSun;uniform float steelNight;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      vec3 steelNormal=inverseTransformDirection(normal,viewMatrix);
      float grazing=pow(1.-abs(dot(normal,normalize(vViewPosition))),1.6);
      float sunFace=smoothstep(-.15,.8,dot(steelNormal,steelSun));
      outgoingLight+=vec3(1.,.79,.49)*(.12+.91*grazing)*sunFace*(1.-steelNight);
      #include <opaque_fragment>`);
  };
  const frame=new T.Mesh(geometry,material);
  frame.name='Broken steel dome ribs and purlins';
  frame.castShadow=true;frame.receiveShadow=true;
  scene.add(frame);

  const vinePoints=[],vineColors=[];
  const growth=[0x4c6338,0x626e39,0x3d512b,0x77804a].map(rgb=>new T.Color(rgb));
  const stalk=new T.Color(0x4f4b2c);
  function leafTriangle(a,b,c,color){
    for(const point of [a,b,c]){
      vinePoints.push(point.x,point.y,point.z);
      vineColors.push(color.r,color.g,color.b);
    }
  }
  vines.forEach(({anchor,length},i)=>{
    for(let strand=0;strand<2;strand++){
      const sign=(i+strand)%2===0?1:-1;
      const drop=length*(1-strand*.29);
      function hanging(t){
        return anchor.clone().add(v(.13*strand+.13*Math.sin(t*6+i)+t*.16*sign,
          -drop*t,.12*t*Math.cos(t*5+strand)));
      }
      for(let j=0;j<9;j++){
        const t=j/9,a=hanging(t),b=hanging(t+1/9);
        const trim=v(.017*(1-t),0,.006);
        leafTriangle(a,b,b.clone().add(trim),stalk);
        leafTriangle(a,b.clone().add(trim),a.clone().add(trim),stalk);
        const side=(j%2===0?sign:-sign);
        const stem=a.clone().add(v(side*.075,-.041,.029));
        const tip=stem.clone().add(v(side*(.14-.047*t),-.15,.07*Math.sin(i+j)));
        const cross=v(.034,-.036,.037*side);
        const color=growth[(i+j+strand)%growth.length];
        leafTriangle(a,stem.clone().add(cross),tip,color);
        leafTriangle(a,tip,stem.clone().sub(cross),color);
      }
    }
  });
  const foliage=new T.BufferGeometry();
  foliage.setAttribute('position',new T.Float32BufferAttribute(vinePoints,3));
  foliage.setAttribute('color',new T.Float32BufferAttribute(vineColors,3));
  foliage.computeVertexNormals();
  const hanging=new T.Mesh(foliage,new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,roughness:.94
  }));
  hanging.name='Hanging vines on the steel dome';
  hanging.castShadow=true;hanging.receiveShadow=true;
  scene.add(hanging);
}


// Root ivy in the cornices and let its runners branch down the arch reveals.
// All leaves, stems and patches of moss share a single static mesh.
function plantArcadeLedges(){
  const path=ringPath(),rand=gardenRandom(6031),positions=[],colors=[];
  const rootGreen=new T.Color(0x365b28),leafGreen=new T.Color(0x70b339);
  const newLeaf=new T.Color(0xc3dc54),stem=new T.Color(0x596d34);
  const color=new T.Color();
  function triangle(a,b,c,tint,shade){
    positions.push(...a,...b,...c);
    for(const k of shade)colors.push(tint.r*k,tint.g*k,tint.b*k);
  }
  for(let bay=0;bay<path.length-1;bay++){
    const a=path[bay],b=path[bay+1],dx=b.x-a.x,dz=b.z-a.z,width=Math.hypot(dx,dz);
    const tx=dx/width,tz=dz/width;
    function point(u,y,inset){return [a.x+tx*u-tz*inset,y,a.z+tz*u+tx*inset];}
    function leaf(u,y,inset,size,lean){
      const spread=(rand()-.5)*size*1.7;
      const root=point(u,y,inset),end=point(u+spread,y+lean*size,inset+size*.68);
      const mid=u+spread*.46,level=y+lean*size*.42;
      const w=size*(.25+.22*rand());
      const left=point(mid-w,level+.08*size,inset+size*.51);
      const right=point(mid+w,level-.08*size,inset+size*.46);
      color.copy(leafGreen).lerp(rand()>.40?newLeaf:rootGreen,rand()*.90);
      triangle(root,left,end,color,[.45,.90,1.12]);triangle(root,end,right,color,[.45,1.12,.78]);
    }
    const cover=.57+.26*Math.sin(bay*.44)+.15*Math.cos(bay*.91);
    const broken=bay%21===9||bay%21===10;
    for(const y of broken?[3.69]:[3.69,7.02]){
      const extent=width*cover*(y>6?1.35:.92);
      const start=(width-extent)*rand();
      // An undulating moss cushion holds the individual leaves together at a distance.
      const segments=Math.ceil(extent/.17);
      let previous;
      for(let i=0;i<=segments;i++){
        const u=start+extent*i/segments;
        const crown=Math.sin(Math.PI*i/segments)*(.34+.18*Math.sin(3*u+bay));
        const row=[point(u,y-.09,.43),point(u,y+.08+crown,.23),point(u,y+.04,-.24)];
        if(previous)for(let k=0;k<2;k++){
          triangle(previous[k],row[k],row[k+1],rootGreen,[.62,.81,1.08]);
          triangle(previous[k],row[k+1],previous[k+1],leafGreen,[.65,1.02,.83]);
        }
        previous=row;
        for(let j=0;j<8;j++)leaf(u+(rand()-.5)*.27,y+crown*rand(),rand()*.49-.09,
          .20+rand()*.42,.10+rand()*1.18);
      }
      const runners=Math.ceil(extent*(y>6?2.15:1.3));
      for(let r=0;r<runners;r++){
        const origin=start+rand()*extent;
        // Some stems follow the nearest arch jamb; shorter ones curl across the lintel.
        const jamb=origin<width*.5?width*.20:width*.80;
        const length=.40+rand()**1.25*(y>6?2.78:1.98),phase=rand()*6.28;
        const steps=Math.ceil(length/.15);
        let last;
        for(let i=0;i<=steps;i++){
          const t=i/steps,u=origin+(jamb-origin)*t*.78+.10*Math.sin(t*7.+phase);
          const h=y-length*t,face=.44+.09*Math.sin(t*4.+phase);
          const left=point(u-.021,h,face),right=point(u+.021,h,face);
          if(last){triangle(last[0],left,right,stem,[.8,.9,1]);triangle(last[0],right,last[1],stem,[.8,1,.8]);}
          last=[left,right];
          for(const side of [-1,1])leaf(u+side*rand()*.12,h,face,.21+rand()*.29,-.38-rand()*.56);
        }
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const foliage=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  foliage.receiveShadow=true;foliage.name='Sunlit ivy, moss and trailing arch vines';scene.add(foliage);
}


buildArcadedRing();
plantArcadeLedges();
buildDomeRibs();
buildMeadow();
plantHorizon();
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
    return .16*(wave(p,vec2(1.29,2.13),1.42,.022)
         + wave(p,vec2(-1.85,3.94),-1.69,.010)
         + wave(p,vec2(3.76,5.28),2.07,.006));
  }
`;
const lakeSunDirection=sun.position.clone().sub(sun.target.position).normalize();
const lakeNight={value:0};
const waterMat=new T.ShaderMaterial({
  uniforms:{night:lakeNight,sunDirection:{value:lakeSunDirection},clock:{value:0},driftTime:time,shadowDepth:{value:null},shadowTransform:{value:sun.shadow.matrix},bedMap:{value:floorMap},reflection:{value:reflectMap.texture},
    reflectionMatrix:{value:reflectMatrix},events:{value:events},basin:{value:new T.Vector3(COURT.waterX,COURT.cz,COURT.waterZ)}},
  vertexShader: waveField+`
    uniform mat4 reflectionMatrix;

    varying float inland,bankMud;
    varying vec3 point; varying vec4 projected;
    void main(){
      vec4 world=modelMatrix*vec4(position,1.);
      inland=-1.;
      bankMud=0.;
      projected=reflectionMatrix*world;
      world.y+=windWaves(world.xz).x;
      point=world.xyz;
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
        vec2 shift=vec2(mod(float(i),2.)-.5,floor(float(i)*.5)-.5)*.00071;
        sum+=step(uv.z-.00041,unpackRGBAToDepth(texture2D(shadowDepth,uv.xy+shift)));
      }
      return sum*.25;
    }
    varying float inland,bankMud; uniform vec3 sunDirection; uniform float night;
    uniform float clock;uniform sampler2D bedMap,reflection;uniform vec3 events[14],basin;
    varying vec3 point;varying vec4 projected;
    vec2 brickWave(vec2 delta,vec2 footprint,float phase){
      vec2 q=delta/footprint;
      float radius=length(q), d=(radius-1.)*min(footprint.x,footprint.y);
      float rim=smoothstep(-.015,.03,d)*(1.-smoothstep(.04,.24,d));
      return q/max(radius,.01)*(.057*rim*cos(d*59.-driftTime*1.9+phase));
    }
    void main(){
      vec2 p=point.xz;

      vec2 slope=windWaves(p).yz;
      float small=1.-smoothstep(11.,43.,distance(cameraPosition,point));
      slope+=.16*small*(wave(p,vec2(3.3,12.1),2.07,.0028).yz+wave(p,vec2(-9.21,5.13),-2.84,.0023).yz);
      vec2 sillXZ=p-vec2(0.,basin.y);
      if(abs(sillXZ.x)<1.6 && abs(sillXZ.y)<1.0){
        // Four exposed brick clusters around the baked plinth.
        slope+=brickWave(sillXZ-vec2(-1.09,.30),vec2(.085,.13),.3)
          +brickWave(sillXZ-vec2(.81,.24),vec2(.16,.11),1.7)
          +brickWave(sillXZ-vec2(-.92,-.52),vec2(.10,.13),2.6)
          +brickWave(sillXZ-vec2(.50,-.52),vec2(.13,.13),4.1);
      }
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
      float shallow=1.;
      float depth=.34+.07*sin(p.x*.19+p.y*.08)+.045*cos(p.y*.31-p.x*.04);
      float path=0.;
      vec3 bent=refract(-view,n,.750);
      float travel=depth/max(.33,-bent.y);
      vec2 bottom=p+bent.xz*travel;
      vec3 bed=texture2D(bedMap,bottom*.215).rgb;
      vec2 sedimentUv=vec2(.037*bottom.x+.019*bottom.y,.017*bottom.x-.028*bottom.y);
      vec3 sediment=texture2D(bedMap,sedimentUv).rgb;
      bed=mix(bed,sediment*.53+vec3(.066,.073,.041),smoothstep(.41,1.25,depth));
      bed=mix(bed,vec3(.34,.29,.21)*(.60+sediment.g),path*.43);
      float weed=texture2D(bedMap,bottom*.069+vec2(.19,.58)).g;
      bed*=mix(vec3(.91,.94,.71),vec3(1.12,1.12,.98),smoothstep(.08,.34,weed));
      float softMud=bankMud*(1.-smoothstep(.4,4.9,-inland));
      bed=mix(bed,vec3(.057,.054,.038)*(.78+.72*weed),softMud*.95);
      float sunlight=sunAt(vec3(bottom.x,.054,bottom.y));
      float t=driftTime*.39;
      vec2 l=bottom*3.;
      float threads=sin(l.x*1.6+sin(l.y+t)+t)+.80*sin(l.y*1.47+sin(l.x*.84-t)-t);
      float light=exp(-7.5*abs(threads))*(.3+.7*small);
      bed=mix(bed,bed*vec3(1.14,1.03,.76),shallow);
      vec3 trans=exp(-travel*vec3(2.26,1.21,1.06));
      vec3 through=bed*(1.07+sunlight*(.61+.61*light))*trans+vec3(.028,.137,.133)*(.84+.16*sunlight)*(1.-trans);
      through*=mix(vec3(1.),vec3(.043,.077,.14),night);
      // Keep distant masonry legible as thin, broken reflections. Dampen high
      // spatial frequencies toward the horizon where many wavelets share a pixel.
      vec2 offset=slope*2.18*mix(vec2(.012,.029),vec2(.026,.060),small);
      vec2 uv=projected.xy/projected.w*.5+.5+offset;
      vec2 blur=vec2(.0015,.00065)*(1.+small);
      vec3 ref=.52*texture2D(reflection,uv).rgb+.24*(texture2D(reflection,uv+blur).rgb+texture2D(reflection,uv-blur).rgb);
      float fresnel=.23+.74*pow(1.-ndv,1.5);
      vec3 halfVec=normalize(view+sunDirection);
      float spec=max(dot(n,halfVec),0.);
      float feather=pow(spec,mix(86.,360.,night));
      float sparks=pow(spec,mix(600.+small*350.,2400.,night));
      vec3 glitter=mix(vec3(1.,.90,.63),vec3(.046,.080,.13),night)*sunlight*(.22*feather+2.6*sparks);
      // Break the moon's broad near-field streak into a slender line of glints.
      // Compress the disc in the reflection only within its angular footprint.
      float bearing=dot(-view.xz,sunDirection.xz)/max(.001,length(view.xz)*length(sunDirection.xz));
      glitter*=mix(1.,smoothstep(.982,.999,bearing)*mix(.90,.40,small),night);
      vec3 mirrorRay=reflect(-view,vec3(0.,1.,0.));
      float disc=night*smoothstep(.987,.998,dot(mirrorRay,sunDirection));
      ref=mix(ref,ref/(1.+2.8*max(ref.r,max(ref.g,ref.b))),disc);
      vec2 sill=p-vec2(-.38,basin.y+.31);
      float spill=exp(-dot(sill*vec2(4.,6.),sill*vec2(4.,6.)));
      // Daylight transmission gives the flooded floor a cool cast under the roof.
      ref*=mix(vec3(.37,.90,1.06),vec3(1.),night);
      ref*=mix(.76,1.,sunAt(point));
      vec3 result=mix(through,ref,fresnel)+glitter+night*spill*vec3(.043,.019,.006)
        +mix(vec3(.39,.56,.55),vec3(.07,.13,.22),night)*foam*.44;
      // The far waterline picks up foliage bounce through the shallow humid layer.
      float mist=exp(-ndv*11.)*smoothstep(8.,36.,length(cameraPosition-point));
      result+=mix(vec3(.022,.117,.104),vec3(.002,.006,.013),night)*mist;
      gl_FragColor=vec4(result,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});

waterMat.userData.handlesCourtyardLighting=true;
function setLakeLighting({mode,direction}){
  lakeNight.value=mode==='midnight'?1:0;
  knobMat.emissive.setHex(lakeNight.value?0x996535:0x000000);
  lakeSunDirection.copy(direction).normalize();
  reflectionTimer=Infinity;
}

// Extend the flood under the wall and into the three gate openings.
const waterGrid=new T.CircleGeometry(1,192);
waterGrid.scale(COURT.waterX*1.49,COURT.waterZ*1.49,1);
const water=new T.Mesh(waterGrid,waterMat);
water.name='Floodwater';water.rotation.x=-Math.PI/2;water.position.set(COURT.cx,0,COURT.cz);
scene.add(water);
// All dimensions are metres relative to the sill. The submerged courses join the
// three surviving groups of threshold brick into one small, eroded footing.
function buildDoorFooting() {
  const random=gardenRandom(717208), vertices=[], colors=[];
  function triangle(a,b,c,color,shade=1){
    vertices.push(...a,...b,...c);
    for(let i=0;i<3;i++)colors.push(color.r*shade,color.g*shade,color.b*shade);
  }
  function fragment(x,z,bottom,top,w,d,yaw,tint){
    const color=new T.Color(tint), cs=Math.cos(yaw), sn=Math.sin(yaw);
    const nick=()=>.08+.28*random();
    const outline=[[-1+nick(),-1],[1-nick(),-1],[1,-1+nick()],
      [1,1-nick()],[1-nick(),1],[-1+nick(),1],[-1,1-nick()],[-1,-1+nick()]];
    const lower=[], shoulders=[], crown=[];
    const tiltX=(random()-.5)*.056, tiltZ=(random()-.5)*.034;
    for(const [u,v] of outline){
      const dx=u*w*.5, dz=v*d*.5, h=top+tiltX*u+tiltZ*v+random()*.012;
      const at=(scale,y)=>[x+scale*(dx*cs+dz*sn),y,z+scale*(dz*cs-dx*sn)];
      lower.push(at(.91+.06*random(),bottom));
      shoulders.push(at(1,h-(top-bottom)*.21));
      crown.push(at(.84+.10*random(),h));
    }
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length, grain=.76+.18*random();
      triangle(lower[i],shoulders[i],shoulders[j],color,grain);
      triangle(lower[i],shoulders[j],lower[j],color,grain);
      triangle(shoulders[i],crown[i],crown[j],color,.94);
      triangle(shoulders[i],crown[j],shoulders[j],color,.94);
      triangle([x,top+.008,z],crown[j],crown[i],color);
    }
  }
  // Broad foundation fragments hold up the sill. Most of the exposed scree
  // sits to its left and behind it, with a low landing in front of the latch.
  fragment(-.30,.03,-.19,.08,1.48,.85,-.05,0x6b6658);
  fragment( .48,-.06,-.18,.075,.98,.80,.11,0x747063);
  fragment(-.91,-.04,-.15,.12,.70,.78,.32,0x676356);
  fragment(-.78,-.18,.05,.25,.56,.43,-.26,0x99927c);
  fragment(-.99,.20,-.08,.14,.48,.38,-.57,0x8c8071);
  fragment(-.59,-.38,.03,.21,.49,.34,.17,0x716757);
  fragment( .63,-.37,-.12,.15,.51,.39,-.37,0x908776);
  fragment( .83,-.22,-.04,.10,.39,.30,.56,0x947760);
  fragment(-.32,.38,-.10,.048,.58,.28,.13,0x888374);
  const stone=[0x77705e,0x9d8d74,0x88725f,0xaa8062,0x756753,0x827f6d];
  for(let i=0;i<37;i++){
    const a=random()*Math.PI*2, r=.73+.27*random(), size=.06+.14*random()**2;
    const x=-.14+Math.cos(a)*r*1.18, z=Math.sin(a)*r*(.54+.13*Math.cos(3*a));
    fragment(x,z,-.07,.015+size*.42,size*1.6,size,random()*Math.PI,
      stone[Math.floor(random()*stone.length)]);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.94});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.masonryGrain={value:wearMap};
    shader.vertexShader='varying vec3 rubblePoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nrubblePoint=position;');
    shader.fragmentShader='varying vec3 rubblePoint; uniform sampler2D masonryGrain;\n'+
      shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec2 grainUv=rubblePoint.xz+vec2(.46,.79)*rubblePoint.y;
        float grit=texture2D(masonryGrain,grainUv*1.8).r;
        float dry=smoothstep(.022,.093,rubblePoint.y+.026*(grit-.5));
        diffuseColor.rgb*=mix(vec3(.35,.42,.42),vec3(.94,.98,.92),dry)*(.81+.32*grit);
        roughnessFactor=mix(.42,.94,dry);
      `);
  };
  const footing=new T.Mesh(g,mat);
  footing.name='Fractured island footing';
  footing.position.z=COURT.cz;
  footing.castShadow=footing.receiveShadow=true;
  scene.add(footing);
  growIslandVines();
}

function growIslandVines(){
  const random=gardenRandom(41973), positions=[], colors=[];
  const bark=new T.Color(0x615641);
  const palette=[0x526242,0x71844b,0x8c935c,0x61794e,0x444e35,0x966d46].map(c=>new T.Color(c));
  function face(a,b,c,tint,shade=1){
    for(const p of [a,b,c]){
      positions.push(p.x,p.y,p.z);
      colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
    }
  }
  function stem(start,end,radius){
    const axis=end.clone().sub(start).normalize();
    const side=v(0,0,1).cross(axis);
    if(side.lengthSq()<.001)side.set(1,0,0);
    side.normalize().multiplyScalar(radius);
    const cross=axis.clone().cross(side), section=[side,cross,side.clone().negate(),cross.clone().negate()];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      const a=start.clone().add(section[i]), b=start.clone().add(section[j]);
      const c=end.clone().add(section[j]), d=end.clone().add(section[i]);
      face(a,b,c,bark);face(a,c,d,bark);
    }
  }
  function leaf(root,side,size){
    const stalk=root.clone().add(v(side*(.026+random()*.034),.018+random()*.021,.012+random()*.019));
    stem(root,stalk,.0025);
    const down=v(side*(.30+random()*.85),-.30-random()*.63,random()*.72).normalize().multiplyScalar(size);
    const width=v(-down.y,down.x,.19*size).normalize().multiplyScalar(size*.55);
    const vein=stalk.clone().addScaledVector(down,.40);vein.z+=size*.095;
    const outline=[[0,0],[-.59,-.07],[-.54,.19],[-1,.24],[-.49,.56],[0,1],
      [.53,.54],[.96,.20],[.52,.18],[.55,-.09]];
    const points=outline.map(([x,y])=>stalk.clone().addScaledVector(width,x).addScaledVector(down,y));
    const tint=palette[Math.floor(random()*palette.length)];
    points.forEach((p,i)=>face(vein,p,points[(i+1)%points.length],tint,i<5?.90:1.08));
  }
  function runner(nodes,radius,spacing){
    const curve=new T.CatmullRomCurve3(nodes.map(([x,y,z])=>v(x,y,z)));
    const steps=Math.ceil(curve.getLength()/spacing);
    const samples=curve.getSpacedPoints(steps);
    for(let i=1;i<=steps;i++){
      stem(samples[i-1],samples[i],radius*(1-.60*i/steps));
      if(random()>.12)leaf(samples[i],i%2?1:-1,(.037+.049*random())*(1-.30*i/steps));
    }
  }
  // Runners follow a mortar joint onto the outer jamb; the knob and keyhole stay clear.
  runner([[-.98,.12,.24],[-.82,.21,.10],[-.61,.22,.17],[-.56,.34,.12],
    [-.52,.52,.11],[-.55,.68,.12],[-.49,.84,.12],[-.53,1.02,.11]],.008,.041);
  runner([[-.54,.55,.115],[-.59,.59,.09],[-.56,.68,.015],[-.56,.77,-.091]],.004,.052);
  runner([[-.81,.20,.11],[-.94,.27,-.13],[-1.09,.17,-.27],[-1.23,.055,-.19]],.006,.048);
  runner([[-.69,.13,.30],[-.56,.15,.34],[-.38,.12,.31],[-.22,.07,.41],[-.10,.049,.44]],.005,.050);
  runner([[.48,.08,-.44],[.59,.16,-.39],[.77,.15,-.33],[.86,.095,-.18],[.99,.025,-.13]],.005,.053);

  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  const ivy=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  ivy.name='Ivy on the door footing and jamb';
  ivy.position.z=COURT.cz;
  ivy.castShadow=ivy.receiveShadow=true;
  scene.add(ivy);
}


function settleThresholdMasonry() {
  const pieces=[
    ['Broken threshold masonry',.078],
    ['Broken threshold masonry.001',.066],
    ['Broken threshold masonry.002',.057]
  ];
  for(const [name,depth] of pieces){
    const brick=scene.getObjectByName(name);
    brick.geometry.translate(0,-depth,0);
    const clay=brick.material;
    const previous=clay.onBeforeCompile.bind(clay), oldKey=clay.customProgramCacheKey();
    clay.customProgramCacheKey=()=>oldKey+'/wet-clay';
    clay.onBeforeCompile=shader=>{
      previous(shader);
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float tide=.025+.008*sin(41.*localPoint.x+25.*localPoint.z);
        float dry=smoothstep(tide-.016,tide+.016,localPoint.y);
        diffuseColor.rgb*=mix(vec3(.28,.34,.38),vec3(.76,.82,.84),dry);
        roughnessFactor=mix(.40,roughnessFactor,dry);
      `);
    };
  }
}

function lightThreshold() {
  scene.userData.hasThresholdSeam=true;
  settleThresholdMasonry();
  // Only the door's original painted timber uses this finish. The beveled
  // panels and the chips in the baked paint keep their relief on both faces.
  // Chalky paint scatters more daylight than the exposed wood and chipped metal.
  const whitePaint=scene.getObjectByName('Door painted field').material;
  whitePaint.color.multiplyScalar(1.28);
  const timber=scene.getObjectByName('Framing jambs').material;
  const previous=timber.onBeforeCompile.bind(timber);
  const oldKey=timber.customProgramCacheKey();
  timber.customProgramCacheKey=()=>oldKey+'/sunlit-jamb';
  timber.onBeforeCompile=shader=>{
    previous(shader);
    shader.uniforms.thresholdSun={value:lakeSunDirection};
    shader.uniforms.thresholdNight=lakeNight;
    shader.fragmentShader='uniform vec3 thresholdSun; uniform float thresholdNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 nWorld=inverseTransformDirection(normal,viewMatrix);
      float side=sign(thresholdSun.x);
      float jamb=smoothstep(.47,.55,side*localPoint.x);
      float lintel=smoothstep(2.212,2.28,localPoint.y);
      float bevel=pow(max(0.,dot(nWorld,thresholdSun)),2.);
      outgoingLight+=vec3(1.,.60,.27)*(.22*bevel+.44*max(jamb,lintel))*mix(1.,.19,thresholdNight);
      float latchEdge=abs(localPoint.x+.432);
      float height=smoothstep(.10,.29,localPoint.y)*(1.-smoothstep(1.55,1.98,localPoint.y));
      float seam=(1.-smoothstep(.010,.028,latchEdge))*height;
      float bounce=exp(-latchEdge*17.)*height;
      float bottom=(1.-smoothstep(.012,.035,abs(localPoint.y-.125)))
        *(1.-smoothstep(.0,.51,abs(localPoint.x+.36)));
      // A sliver of skylight on the far crown and stone-side edge separates the
      // pale frame from the arcade. Warmth stays at the latch and foot.
      float moonRim=max(smoothstep(2.240,2.282,localPoint.y),smoothstep(.522,.553,localPoint.x));
      outgoingLight+=thresholdNight*(vec3(.031,.033,.035)+vec3(.065,.088,.12)*moonRim
        +vec3(1.,.47,.14)*(.17*bounce+2.15*seam+.70*bottom));
      #include <opaque_fragment>
    `);
  };
  const sill=scene.getObjectByName('Threshold slab').material;
  const finishSill=sill.onBeforeCompile.bind(sill), sillKey=sill.customProgramCacheKey();
  sill.customProgramCacheKey=()=>sillKey+'/threshold-spill';
  sill.onBeforeCompile=shader=>{
    finishSill(shader);
    shader.uniforms.thresholdNight=lakeNight;
    shader.fragmentShader='uniform float thresholdNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 delta=(localPoint.xz-vec2(-.39,-8.91))*vec2(4.,5.);
      outgoingLight+=thresholdNight*vec3(.105,.045,.011)*exp(-dot(delta,delta));
      #include <opaque_fragment>
    `);
  };

  // A view-facing slice through a slit of sun, with feathered edges and both
  // ends faded. The reflected camera builds its own projection of this shaft.
  const base=v(.24,.04,COURT.cz+.16);
  const geometry=new T.PlaneGeometry(1,1);
  const material=new T.ShaderMaterial({
    uniforms:{foot:{value:base},toSun:{value:lakeSunDirection},night:lakeNight},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      uniform vec3 foot,toSun;
      varying vec2 beamUv;
      void main(){
        beamUv=uv;
        vec3 center=foot+toSun*(uv.y*12.);
        vec3 across=cross(toSun,cameraPosition-foot);
        across/=max(length(across),.001);
        vec3 world=center+across*(uv.x-.5)*mix(2.8,1.5,uv.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec2 beamUv;
      uniform float night;
      void main(){
        float x=beamUv.x*2.-1.;
        float drift=.09*sin(beamUv.y*4.);
        float mist=exp(-4.*x*x)+.38*exp(-70.*(x+.36-drift)*(x+.36-drift));
        float ends=smoothstep(0.,.10,beamUv.y)*(1.-smoothstep(.42,1.,beamUv.y));
        gl_FragColor=vec4(mix(vec3(1.,.90,.72),vec3(.48,.61,.86),night),
          mist*ends*mix(.095,.054,night));
        #include <colorspace_fragment>
      }`
  });
  const shaft=new T.Mesh(geometry,material);
  shaft.name='Warm air over the threshold';
  shaft.frustumCulled=false;
  scene.add(shaft);
}


buildDoorFooting();
lightThreshold();
const cutAtWater=new T.Plane(v(0,1,0),-.012);
const dir=new T.Vector3(),look=new T.Vector3();
let reflectionTimer=Infinity;
if(window.courtyardLighting)setLakeLighting(window.courtyardLighting);
window.addEventListener('courtyard-lighting',event=>setLakeLighting(event.detail));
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
const musicButton = $('music'), musicTrack = $('musicTrack');
const localMusic = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const sidecarMusic = localMusic ? new URL('song.m4a', location.href).href : null;
let getImportedMusic;
try {
  if (parent !== window) getImportedMusic = parent.getCourtyardMusic;
} catch {
  // A cross-origin parent cannot share this browser's Sounds slot.
}
if (getImportedMusic || sidecarMusic) {
  let importedFile, importedURL;
  const musicText = (key, fallback) => window.CourtyardStrings?.t(key, document.documentElement.lang) ?? fallback;
  musicButton.hidden = false;
  musicButton.setAttribute('aria-label', musicText('musicLabel', 'Music'));
  const updateMusicButton = () => {
    const on = !musicTrack.paused && !musicTrack.error;
    musicButton.textContent = on ? musicText('musicOn', 'Music on') : musicText('musicOff', 'Music off');
    musicButton.setAttribute('aria-pressed', String(on));
  };
  updateMusicButton();
  const playMusic = (url, volume) => {
    musicTrack.volume = volume;
    if (musicTrack.src !== url || musicTrack.error) musicTrack.src = url;
    musicTrack.play().catch(() => {});
  };
  musicTrack.addEventListener('playing', updateMusicButton);
  musicTrack.addEventListener('pause', updateMusicButton);
  musicTrack.addEventListener('error', () => {
    const trySidecar = !musicTrack.paused && sidecarMusic && musicTrack.src === importedURL;
    musicTrack.pause();
    updateMusicButton();
    if (trySidecar) playMusic(sidecarMusic, .15);
  });
  musicButton.addEventListener('click', () => {
    if (!musicTrack.paused) {
      musicTrack.pause();
      return;
    }
    const song = getImportedMusic?.();
    if (song?.file !== importedFile) {
      if (importedURL) URL.revokeObjectURL(importedURL);
      importedFile = song?.file;
      importedURL = importedFile ? URL.createObjectURL(importedFile) : null;
      if (!importedURL) {
        musicTrack.removeAttribute('src');
        musicTrack.load();
      }
    }
    if (importedURL) playMusic(importedURL, song.vol);
    else if (sidecarMusic) playMusic(sidecarMusic, .15);
  });
}
$('sound').addEventListener('click',()=>{
  startAudio();muted=!muted;
  if(bus)bus.gain.setTargetAtTime(muted?0:.64,audio.currentTime,.035);
  $('sound').textContent=muted?labels.soundOff:labels.soundOn;
  $('sound').setAttribute('aria-pressed',String(muted));
  musicTrack.muted=muted;
});

const keys=new Set();
const eye=new T.Vector3(0,.78,-1.15);
const candidate=new T.Vector3(), aim=new T.Vector3();
const pitchMax=Math.PI*.47;
let yaw=0,pitch=Math.atan2(1.24,7.89),playing=false,drag=null,elapsed=0,last=0,step=0,foot=1,lockedAt=-10,lastWind=0;
function basinRadius(x,z){return Math.hypot((x-COURT.cx)/COURT.waterX,(z-COURT.cz)/COURT.waterZ);}
const wetAt=(x,z)=>basinRadius(x,z)<1.46 && floorAt(x,z)<0;
const segments=extraWalls.slice();
const feet=[];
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
  const radius=basinRadius(x,z);
  const floor=-.38+.54*T.MathUtils.smoothstep(radius,1.40,1.52);
  const island=Math.hypot(x/1.25,(z+9.04)/.65);
  return Math.max(floor,.14-.58*T.MathUtils.smoothstep(island,.61,1.15));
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
  if(!captureMode && matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock){
    try{canvas.requestPointerLock()?.catch(()=>{});}catch{}
  }
}
entry.addEventListener('click',enterCourtyard);
$('meadowEntry').addEventListener('click',()=>{
  eye.set(3.5,1.28,COURT.cz+COURT.waterZ*1.32);
  yaw=Math.atan2(eye.x,eye.z-COURT.cz);pitch=-.04;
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
// A linear scene target preserves bright sun and moon samples for the final grade.
// Gather the halo at quarter resolution; only the composite runs at display size.
const litFrame=new T.WebGLRenderTarget(1,1,{
  type:renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float')
    ? T.HalfFloatType : T.UnsignedByteType
});
const hasSceneDepth=renderer.capabilities.isWebGL2 || renderer.extensions.has('WEBGL_depth_texture');
if(hasSceneDepth)litFrame.depthTexture=new T.DepthTexture(1,1,T.UnsignedShortType);
const glowFrame=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
const pixelStep={value:new T.Vector2()};
const postVertex=`varying vec2 screenUV;
void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}`;
function screenMaterial(fragment,uniforms){
  return new T.ShaderMaterial({vertexShader:postVertex,fragmentShader:fragment,
    uniforms,depthTest:false,depthWrite:false,toneMapped:false});
}
const gatherGlow=screenMaterial(`
  varying vec2 screenUV;uniform sampler2D source;uniform vec2 stepUV;uniform float night;
  vec3 bright(vec2 uv){
    vec3 c=texture2D(source,uv).rgb;
    float l=dot(c,vec3(.2126,.7152,.0722));
    return min(c,vec3(4.))*smoothstep(mix(.20,.12,night),mix(.72,.51,night),l);
  }
  void main(){
    vec3 sum=vec3(0.);
    for(int i=0;i<12;i++){
      float fi=float(i)+.5,angle=fi*2.39996;
      vec2 offset=vec2(cos(angle),sin(angle))*sqrt(fi/12.)*stepUV;
      sum+=bright(screenUV+offset);
    }
    gl_FragColor=vec4(sum/12.,1.);
  }`,{source:{value:litFrame.texture},stepUV:pixelStep,night:midnight});
const grade=screenMaterial(`
  #ifdef HEIGHT_MIST
  uniform sampler2D depthMap;uniform mat4 invProjection,cameraWorld;uniform vec3 keyDirection;
  #endif
  varying vec2 screenUV;uniform sampler2D source,glow;uniform vec2 stepUV;uniform float night;
  void main(){
    vec3 c=texture2D(source,screenUV).rgb;
    vec2 d=stepUV*.62;
    vec3 halo=.36*texture2D(glow,screenUV).rgb+.16*(
      texture2D(glow,screenUV+d).rgb+texture2D(glow,screenUV-d).rgb+
      texture2D(glow,screenUV+vec2(d.x,-d.y)).rgb+texture2D(glow,screenUV+vec2(-d.x,d.y)).rgb);
    c*=mix(vec3(1.16,1.32,1.26),vec3(1.01,1.04,1.10),night);
    // Scatter across high-contrast silhouettes, strongest on their shadow side.
    float localLuma=dot(c,vec3(.2126,.7152,.0722));
    float wrap=(1.-smoothstep(.12,.82,localLuma))*(1.-night);
    c+=halo*wrap*vec3(.52,.55,.42);
    c+=halo*mix(vec3(.86,.95,.76),vec3(.22,.29,.40),night);
    #ifdef HEIGHT_MIST
    // Reconstruct the visible ray segment. Integrate a low bank of humid air,
    // so the near door stays legible while the far arcade recedes into light.
    vec4 endpoint=invProjection*vec4(screenUV*2.-1.,texture2D(depthMap,screenUV).r*2.-1.,1.);
    vec3 ray=endpoint.xyz/endpoint.w;
    float reach=min(length(ray),85.);
    vec3 rayDir=mat3(cameraWorld)*normalize(ray);
    float h0=clamp(cameraWorld[3].y,0.,80.);
    float h1=clamp(h0+rayDir.y*reach,0.,80.);
    float delta=(h1-h0)*.65;
    float avg=abs(delta)>.015?(exp(-h0*.65)-exp(-h1*.65))/delta:exp(-h0*.65);
    float veil=1.-exp(-reach*avg*mix(.025,.007,night));
    float sunward=smoothstep(-.5,.76,dot(rayDir,keyDirection));
    vec3 air=mix(vec3(.26,.68,.52),vec3(1.,1.13,.76),sunward);
    vec2 basinXZ=cameraWorld[3].xz+rayDir.xz*reach*.68;
    float banks=.84+.12*sin(basinXZ.x*.14+basinXZ.y*.06)+.07*cos(basinXZ.y*.19);
    c=mix(c,mix(air,vec3(.042,.085,.12),night),veil*banks*(.55+.20*sunward));
    #endif
    // Shoulder keeps detail in sunlit stucco while allowing the brightest cloud rims to clip.
    c=c/(1.+.24*max(c-.58,0.));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`,{source:{value:litFrame.texture},glow:{value:glowFrame.texture},stepUV:pixelStep,night:midnight});
if(hasSceneDepth){
  grade.defines={HEIGHT_MIST:1};
  Object.assign(grade.uniforms,{depthMap:{value:litFrame.depthTexture},
    invProjection:{value:camera.projectionMatrixInverse},cameraWorld:{value:camera.matrixWorld},
    keyDirection:{value:sunDirection}});
}
const screenScene=new T.Scene(),screenCamera=new T.Camera();
const screenQuad=new T.Mesh(new T.PlaneGeometry(2,2),gatherGlow);
screenQuad.frustumCulled=false;screenScene.add(screenQuad);
const frameStats={calls:0,triangles:0};
function resizeGrade(){
  const w=canvas.width,h=canvas.height;
  litFrame.setSize(w,h);glowFrame.setSize(Math.max(1,w>>2),Math.max(1,h>>2));
  pixelStep.value.set(.031*h/w,.031);
}
function renderGraded(){
  renderer.setRenderTarget(litFrame);renderer.render(scene,camera);
  frameStats.calls=renderer.info.render.calls+2;
  frameStats.triangles=renderer.info.render.triangles+4;
  screenQuad.material=gatherGlow;
  renderer.setRenderTarget(glowFrame);renderer.render(screenScene,screenCamera);
  screenQuad.material=grade;
  renderer.setRenderTarget(null);renderer.render(screenScene,screenCamera);
}


function resize(){
  camera.aspect=canvas.clientWidth/canvas.clientHeight;
  camera.updateProjectionMatrix();
  reflected.aspect=camera.aspect;reflected.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.45));
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
  resizeGrade();
  reflectMap.setSize(848,Math.max(230,Math.round(848/camera.aspect)));
  reflectionTimer=Infinity;
}
addEventListener('resize',resize);
resize();
// A stationary player reuses the same depth atlas. Switching the key light invalidates it.
const lightAim=new T.Vector3(), shadowAnchor=new T.Vector2(Infinity,Infinity);
function followLight(x,z,force=false){
  const grid=9;
  const cellX=Math.round(x/grid),cellZ=Math.round(z/grid);
  if(!force && cellX===shadowAnchor.x && cellZ===shadowAnchor.y)return;
  shadowAnchor.set(cellX,cellZ);
  sun.target.position.set(cellX*grid,1,cellZ*grid);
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
  sun.color.setHex(night?0xa3c1ff:0xffedcc);sun.intensity=night?.72:3.35;
  sun.shadow.radius=night?2.5:1;
  fill.color.setHex(night?0x819dcd:0xc5dfff);
  fill.groundColor.setHex(night?0x3d4762:0x6ba594);fill.intensity=night?.39:1.23;
  scene.fog.color.setHex(night?0x34445c:0xb3e2dc);scene.fog.density=night?.0041:.0037;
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
const captureMode=new URLSearchParams(location.search).get('capture')==='1';
let capturePose=null,captureClock=null;
function applyCapturePose(){
  if(!capturePose)return;
  camera.position.copy(capturePose.position);camera.lookAt(capturePose.target);
}
if(captureMode){
  document.documentElement.classList.add('capturing');
  window.courtyardViews={
    entry:{pos:[4,1.52,15],target:[0,2,-9]},
    hero:{pos:[0,.78,-1.15],target:[0,2.02,-9.04]},
    'door-back':{pos:[.9,1.44,-10.95],target:[-1,1.6,12]},
    overview:{pos:[18,9.2,6],target:[-3,3.5,-11]},
    'ring-arcade':{pos:[16,1.46,-27],target:[21,2.8,-32]},
    'wading-ripple':{pos:[0,1.25,-4.4],target:[0,0,-6.2],ripples:[[0,-6.2,.35],[.18,-5.7,.7]]},
  };
  Object.defineProperty(window,'courtyardRenderStats',{get:()=>frameStats});
  window.courtyardReady=true;
  window.setCourtyardView=(position,target,opts={})=>{
    capturePose={position:new T.Vector3(...position),target:new T.Vector3(...target)};
    eye.copy(capturePose.position);
    camera.fov=reflected.fov=opts.fov||55;
    camera.updateProjectionMatrix();reflected.updateProjectionMatrix();
    for(const event of events)event.z=-100;
    reflectionTimer=Infinity;
  };
  window.setCourtyardClock=seconds=>{captureClock=seconds;if(seconds!==null)elapsed=seconds;reflectionTimer=Infinity;};
  window.triggerCourtyardRipple=(x,z,age=.35)=>{events[ringIndex++%SIZE].set(x,z,elapsed-age);};
}


setCourtyardLighting(new URLSearchParams(location.search).get('time')==='midnight'?'midnight':'day');


function frame(ms){
  requestAnimationFrame(frame);
  const dt=Math.min(.05,(ms-last)/1000)||0;last=ms;
  elapsed=captureClock===null?elapsed+dt:captureClock;
  time.value=reduced.matches?0:elapsed;
  waterMat.uniforms.clock.value=elapsed;
  if(playing)movement(dt);
  const target=1.62+floorAt(eye.x,eye.z);
  if(playing)eye.y+=Math.min(dt*9,1)*(target-eye.y);
  camera.position.copy(eye);
  camera.rotation.set(pitch,yaw,0,'YXZ');
  applyCapturePose();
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
  renderGraded();

}

if (!window.courtyardLighting) updateWindowSky({sky, mode: 'day'});
$('meadowEntry').disabled=false;entry.disabled=false;entry.textContent=labels.enter;
requestAnimationFrame(frame);

