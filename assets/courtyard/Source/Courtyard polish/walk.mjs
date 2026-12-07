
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
scene.fog=new T.FogExp2(0xaed6db,.009);
const camera=new T.PerspectiveCamera(55,1,.055,230), reflected=camera.clone();
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.outputColorSpace=T.SRGBColorSpace;
renderer.toneMapping=T.NeutralToneMapping;
renderer.toneMappingExposure=1.13;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const fill=new T.HemisphereLight(0xd4edff,0x6d8f82,1.65);
const sun=new T.DirectionalLight(0xffe8bf,2.88);
sun.position.set(-6.5,14,22);sun.target.position.set(-1,0,-12);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-37,right:37,top:37,bottom:-35,near:1,far:107});
sun.shadow.mapSize.set(3072,3072);sun.shadow.bias=-.00022;sun.shadow.normalBias=.033;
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

const COURT={xScale:1.42,zScale:1.37,cx:0,cz:-9,waterX:18.2,waterZ:13.5};
const expandX=x=>COURT.cx+(x-COURT.cx)*COURT.xScale;
const expandZ=z=>COURT.cz+(z-COURT.cz)*COURT.zScale;
const extraWalls=[];
const entryPassages=[];
const stoneColor=0xb7bb9e;
const dryTint=0x8e9e70;

function annulus(name, rx, rz, from, to, innerY, outerY, mat) {
  const steps=96, p=[],f=[];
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
  const bank=surface(dryTint), flagstone=surface(0xa5ad93), edge=surface(0x8a967e);
  for(const m of [bank,flagstone,edge]){m.side=T.DoubleSide;finish(m,'plaster');}
  box('Flood bed and outer ground',0,-.56,-9,119,.48,110,bank);
  annulus('Sloping stone water edge',18.2,13.5,1,1.073,-.007,.164,edge);
  annulus('Stone promenade',18.2,13.5,1.073,1.239,.164,.164,flagstone);
  annulus('Outer bank',18.2,13.5,1.239,2.8,.165,.165,bank);
}

function buildRing(){
  // The arc ties into both wings of the source scene, with permanent pedestrian gaps.
  const spine=new T.CatmullRomCurve3([
    v(-21.22,0,-8.27),v(-23.25,0,-2.5),v(-23.28,0,4.2),v(-20.4,0,10.05),
    v(-14.45,0,14.51),v(-7.2,0,17.27),v(.2,0,18.22),v(8.32,0,17.26),
    v(15.5,0,14.59),v(21.15,0,9.75),v(23.65,0,3.65),v(23.33,0,-3.65),
    v(20.85,0,-10.55),v(17.93,0,-15.25),v(14.91,0,-18.04)
  ]);
  const stone=finishFacade(surface(stoneColor,.78),'bay'), wallRunoff=new WeakMap();
  const trim=finishFacade(surface(0xbfc3a8,.78)),sill=finishFacade(surface(0x949a7e));
  const dark=surface(0x263d3e,.89), frame=surface(0x535b4f,.64,.16);
  const glass=[surface(0x43616b,.27,.12),surface(0x546d75,.32,.12),surface(0x344e53,.38,.10)];
  const rust=surface(0x98724d,.66,.17);
  for(const m of glass)finishWindow(m);
  for(const m of [frame,rust])finish(m,'iron');
  const pools=new Map();
  const proxy=new T.Object3D();
  const scale=new T.Vector3(), matrices=[];
  const rng=(()=>{
    let x=72611;
    return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
  })();
  const count=28;
  function groupFor(m){
    if(!pools.has(m))pools.set(m,[]);
    return pools.get(m);
  }
  const path=Array.from({length:count+1},(_,i)=>spine.getPointAt(i/count));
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
    const tangent=line.normalize(),out=v(-tangent.z,0,tangent.x);
    const passage=i===7||i===18;
    const hall=i<7?3.98:i<21?4.77:4.17;
    const d=2.95+(i%3)*.35;
    const windowY=i%5===3?1.69:1.86, windowWidth=w*.93*.76;
    const sillSpan=passage?0:(windowWidth+.24)*.5;
    const hasCanopy=!passage && (i%7===3 || i%7===4 || i%9===6);
    const bracketOffset=hasCanopy?w*.36:0;
    const frontRunoff=[3.28,windowY-1.05,sillSpan,bracketOffset];
    const rearRunoff=[hall-.16,windowY-.945,sillSpan,0];
    function point(l,depth){return center.clone().addScaledVector(tangent,l).addScaledVector(out,depth);}
    function bar(m,x,y,z,sx,sy,sz,tilt=0,runoff){
      const p=point(x,z);
      proxy.position.set(p.x,y,p.z);
      proxy.rotation.set(0,angle,0);
      if(tilt)proxy.rotateZ(tilt);
      proxy.scale.set(sx,sy,sz);
      proxy.updateMatrix();
      const matrix=proxy.matrix.clone();
      groupFor(m).push(matrix);
      if(runoff)wallRunoff.set(matrix,runoff);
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
    const half=w*.5;
    if(passage){
      entryPassages.push({inner:point(0,-1.40).toArray(),outer:point(0,d+1.15).toArray()});
      bar(stone,0,(hall+2.52)/2,.18,w+.1,hall-2.52,.52,0,frontRunoff);
      bar(stone,0,(hall+2.52)/2,d,w+.1,hall-2.52,.49,0,rearRunoff);
      arch(w*.37,2.30,-.09,trim);arch(w*.37,2.30,d+.17,trim);
      for(const sign of [-1,1]){
        const x=sign*w*.446;
        bar(stone,x,1.28,.12,w*.17,2.56,.72);
        bar(stone,x,1.28,d,w*.17,2.56,.60);
        block(sign*w*.36,sign*half,.12,.40);block(sign*w*.36,sign*half,d,.36);
      }
    }else{
      bar(stone,0,hall*.5-.03,.2,w+.045,hall+.06,.54,0,frontRunoff);
      bar(stone,0,hall*.47,d,w+.08,hall*.94,.45,0,rearRunoff);
      block(-half,half,.2,.52);block(-half,half,d,.47);
      const y=windowY, ww=windowWidth;
      bar(dark,0,y,-.092,ww,1.95,.052);
      bar(dark,0,y,d+.237,ww,1.89,.042);
      for(let k=0;k<5;k++)for(let pane=0;pane<3;pane++){
        const x=ww*((k+.5)/5-.5),h=y+(.62*(pane-1));
        if(rng()>.16){
          const m=glass[(k+pane+i)%glass.length];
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
    if(hasCanopy){
      // A few arcade canopies still have their sheet-metal covering and cantilever stays.
      const length=w*.94;
      for(let sheet=0;sheet<6;sheet++){
        if(sheet===3 && i%2===0)continue;
        const along=length*((sheet+.5)/6-.5);
        bar(rust,along,2.99,-.70,length/6-.023,.056,1.14);
        bar(frame,along-.05,3.026,-.70,.021,.024,1.14);
      }
      for(const side of [-1,1]){
        bar(frame,side*bracketOffset,2.86,-.62,.044,.05,1.12);
        bar(frame,side*bracketOffset,2.63,-.47,.053,.47,.055);
      }
    }
    if(!passage && (i===9 || i===10 || i===13 || i===14 || i===22)){
      const y=hall+.25;
      bar(sill,0,y+.38,d*.50,w*.85,.76,1.46);
      bar(dark,0,y+.43,d*.50-.75,w*.78,.42,.042);
      for(let l=0;l<8;l++)bar(frame,w*.76*(l/7-.5),y+.44,d*.50-.79,.04,.46,.055);
      bar(rust,0,y+.83,d*.50,w*.92,.11,1.83);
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
  const linkingStone=finishFacade(surface(stoneColor,.78));
  for(const [a,b] of links){
    const m=v((a[0]+b[0])/2,1.61,(a[1]+b[1])/2);
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const o=box('Rear connecting wall',m.x,m.y,m.z,length,3.36,.46,linkingStone);
    o.rotation.y=Math.atan2(a[1]-b[1],b[0]-a[0]);extraWalls.push([a,b,.49]);
  }
  const unit=new T.BoxGeometry(1,1,1);
  for(const [m,items] of pools){
    const geometry=m===stone?unit.clone():unit;
    if(m===stone){
      const profile=new Float32Array(items.length*4);
      items.forEach((matrix,i)=>{
        const runoff=wallRunoff.get(matrix);
        if(runoff)profile.set(runoff,i*4);
      });
      geometry.setAttribute('runoffProfile',new T.InstancedBufferAttribute(profile,4));
    }
    const mesh=new T.InstancedMesh(geometry,m,items.length);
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
  mesh.name=m.name;mesh.castShadow=m.kind!=='06';mesh.receiveShadow=true;scene.add(mesh);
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
function growBanks() {
  const random=gardenRandom(91827);
  const verts=[],cols=[],flex=[],idx=[];
  const rootTone=new T.Color(0x465637), tipTone=new T.Color(), midTone=new T.Color();
  const greens=[0x94a652,0xb6bc68,0x708c44,0x829744,0xb3a467,0x8ca763];
  function knot(x,y,z,c,bend,shade=1) {
    verts.push(x,y,z);cols.push(c.r*shade,c.g*shade,c.b*shade);flex.push(bend);
  }
  function tuft(x,y,z,h,n,spread) {
    for(let j=0;j<n;j++) {
      const theta=random()*Math.PI*2, r=spread*Math.sqrt(random());
      const bx=x+Math.cos(theta)*r, bz=z+Math.sin(theta)*r;
      const ay=theta+(random()-.5)*1.55,dx=Math.cos(ay),dz=Math.sin(ay);
      const H=h*(.46+.67*random()), lean=H*(.22+random()*.71);
      const b=.008+H*(.017+random()*.035);
      tipTone.setHex(greens[Math.floor(random()*greens.length)]);
      midTone.copy(rootTone).lerp(tipTone,.54);
      const k=flex.length;
      // A folded leaf tapers and leans from a fixed root. Both faces catch the sun differently.
      knot(bx-dz*b,y,bz+dx*b,rootTone,0);
      knot(bx+dz*b,y,bz-dx*b,rootTone,0);
      const mx=bx+dx*lean*.36,mz=bz+dz*lean*.36;
      knot(mx-dz*b*.72,y+H*.62,mz+dx*b*.72,midTone,H*.42);
      knot(mx+dx*b*.55,y+H*.66,mz+dz*b*.55,midTone,H*.42,1.12);
      knot(mx+dz*b*.72,y+H*.62,mz-dx*b*.72,midTone,H*.42,.84);
      knot(bx+dx*lean,y+H,bz+dz*lean,tipTone,H);
      idx.push(k,k+1,k+3,k,k+3,k+2,k+1,k+4,k+3,k+2,k+3,k+5,k+3,k+4,k+5);
    }
  }
  for(let i=0;i<640;i++) {
    const a=random()*Math.PI*2, scale=1.015+random()*.46;
    const x=COURT.waterX*scale*Math.sin(a),z=COURT.cz+COURT.waterZ*scale*Math.cos(a);
    const base=.164*Math.min(1,(scale-1)/.073);
    // Leave worn paths open. Tall grasses follow sheltered reaches of the bank.
    const patch=Math.sin(a*7+.5)+.58*Math.sin(a*13-.3)+.52*Math.cos(a*29+scale*6);
    if(scale<1.25&&patch<.26)continue;
    for(let j=0;j<2+Math.floor(random()*4);j++) {
      const px=x+(random()-.5)*.46,pz=z+(random()-.5)*.46;
      tuft(px,base-.025,pz,.17+random()*.38,11+Math.floor(random()*13),.12+random()*.17);
    }
  }
  // Reed beds mark rubble rising just above the flood behind and to either side of the door.
  const islets=[[-6.6,-19.4,1.8,.71],[5.6,-20.1,1.55,.61],
    [-9.5,-18.75,1.33,.68],[9.4,-17.9,1.31,.48],[-.75,-9.2,.34,.29]];
  for(const [x,z,r,h] of islets)for(let i=0;i<48*r;i++){
    const a=random()*Math.PI*2,rr=r*Math.sqrt(random());
    tuft(x+rr*Math.cos(a),-.023,z+.45*rr*Math.sin(a),h*(1-.36*rr/r),13,.085);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(cols,3));
  geo.setAttribute('bend',new T.Float32BufferAttribute(flex,1));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  mat.onBeforeCompile=s=>{
    s.uniforms.grassTime=time;
    s.vertexShader='uniform float grassTime;attribute float bend;\n'+s.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      float gust=sin(dot(position.xz,vec2(.47,.33))+grassTime*1.4)
          +.37*sin(dot(position.xz,vec2(1.19,-.7))+grassTime*2.3);
      transformed.xz+=vec2(.16,.07)*bend*bend*gust;`);
  };
  const grass=new T.Mesh(geo,mat);grass.name='Folded grasses and shoreline reeds';
  grass.receiveShadow=true;scene.add(grass);
}
function restoreServiceBay() {
  const random=gardenRandom(78940);
  const plaster=finishFacade(surface(0xb7bb9e)),iron=finish(surface(0x746951,.79,.14),'iron');
  const zinc=finish(surface(0x89968b,.68,.21),'iron'), glass=finishWindow(surface(0x688684,.4,.08));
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
    mesh.name='Service annex, drainpipes and shoreline masonry';mesh.receiveShadow=mesh.castShadow=true;scene.add(mesh);
  }
}
function plantHorizon(){
  const random=gardenRandom(28051),positions=[],uv=[],indices=[],colors=[];
  const tint=new T.Color();
  for(let row=0;row<2;row++)for(let i=0;i<145;i++){
    const a=2*Math.PI*(i+random()*.77)/145, r=33+row*10+random()*4;
    const x=r*Math.cos(a),z=-9+r*Math.sin(a);
    const h=5.9+row*1.7+2.0*Math.sin(a*4.0+.6)+1.23*Math.sin(a*8.0)+random()*2.4;
    const w=h*(.72+.49*random()),dx=-Math.sin(a)*w*.5,dz=Math.cos(a)*w*.5;
    const k=positions.length/3;
    positions.push(x-dx,-.15,z-dz,x+dx,-.15,z+dz,x+dx,h,z+dz,x-dx,h,z-dz);
    let col=Math.floor(random()*2)*.5, line=Math.floor(random()*2)*.5;
    uv.push(col,line,col+.5,line,col+.5,line+.5,col,line+.5);
    indices.push(k,k+1,k+2,k,k+2,k+3);
    tint.setRGB(.93+.19*random(),.95+.18*random(),.85+.21*random());
    for(let j=0;j<4;j++)colors.push(tint.r,tint.g,tint.b);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);
  const mat=new T.MeshBasicMaterial({map:canopyMap,vertexColors:true,alphaTest:.45,side:T.DoubleSide,fog:true});
  const mesh=new T.Mesh(g,mat);mesh.name='Sunlit trees beyond the roundhouse';scene.add(mesh);
}

function drapeVines(){
  const random=gardenRandom(61192);
  const walls=scene.children.filter(m=>m.name.startsWith('Continuous backing wall'));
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
    ray.set(v(0,2.3,-9),outward);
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
growBanks();
restoreServiceBay();
plantHorizon();
drapeVines();
for(let row=0;row<2;row++){
  const p=[],faces=[];
  for(let i=0;i<=96;i++){
    const a=i*Math.PI*2/96,r=52+row*20+3*Math.sin(a*6);
    const x=Math.cos(a)*r,z=-10+Math.sin(a)*r;
    const h=4+row*3+2*Math.sin(a*3+row)+1.65*Math.cos(a*7+row);
    p.push(x,-3,z,x,h,z);
    if(i<96)faces.push(i*2,i*2+1,i*2+3,i*2,i*2+3,i*2+2);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(faces);g.computeVertexNormals();
  const m=surface(row===0?0x779681:0x85a5a1);m.side=T.DoubleSide;
  scene.add(new T.Mesh(g,m));
}
const atlas=await new T.TextureLoader().loadAsync('data:image/png;base64,'+$('atlas').textContent.trim());
atlas.colorSpace=T.SRGBColorSpace;
const sky=new T.Mesh(new T.SphereGeometry(155,40,24),new T.ShaderMaterial({
  uniforms:{atlas:{value:atlas},breezeClock:time},side:T.BackSide,depthWrite:false,toneMapped:false,
  vertexShader:`varying vec3 direction;
    void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`varying vec3 direction;uniform sampler2D atlas;uniform float breezeClock;
    float hash(vec2 p){return fract(sin(dot(p,vec2(123.4,536.2)))*13518.5);}
    float noise(vec2 p){
      vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    void main(){
      vec3 d=normalize(direction);
      float h=max(.045,d.y);
      vec3 incident=mix(vec3(.34,.67,.77),vec3(.025,.34,.64),smoothstep(0.,.78,h));
      // Rotate the cloud field at a steady angular rate so the panorama and its reflection agree.
      float turn=breezeClock*.0016;
      float cs=cos(turn),sn=sin(turn);
      vec2 drift=mat2(cs,-sn,sn,cs)*d.xz;
      vec2 p=drift/(h+.18)*2.15;
      float c=noise(p)*.61+noise(p*2.11)*.26+noise(p*5.57)*.13;
      incident=mix(incident,mix(vec3(.42,.58,.66),vec3(.95,.96,.94),smoothstep(.53,.79,c)),smoothstep(.55,.68,c)*smoothstep(.018,.16,h));
      vec2 uv=vec2(.5+d.x*119./max(.01,-d.z)/210.,(35.+d.y*119./max(.01,-d.z))/140.);
      vec2 edge=min(uv,1.-uv);
      float front=smoothstep(.015,.17,min(edge.x,edge.y))*smoothstep(.21,.52,-d.z);
      vec2 cloudUV=vec2(.5+drift.x*119./max(.01,-drift.y)/210.,(35.+d.y*119./max(.01,-drift.y))/140.);
      vec2 cloudEdge=min(cloudUV,1.-cloudUV);
      front*=smoothstep(.012,.09,min(cloudEdge.x,cloudEdge.y));
      vec3 blue=mix(incident,texture2D(atlas,clamp(cloudUV,0.,1.)).rgb,front);
      blue=mix(vec3(.54,.74,.78),blue,smoothstep(-.055,.195,d.y));
      gl_FragColor=vec4(blue,1.);
      #include <colorspace_fragment>
    }
  `
}));
sky.position.z=-10;sky.renderOrder=-10;scene.add(sky);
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
      float depth=mix(.11,.69,1.-smoothstep(.66,1.,shore));
      float shoal=min(length((p-vec2(-6.6,-19.4))*vec2(.54,1.07)),
                      length((p-vec2(5.6,-20.1))*vec2(.63,1.42)));
      shoal=min(shoal,length((p-vec2(-9.5,-18.75))*vec2(.70,1.48)));
      shoal=min(shoal,length((p-vec2(9.4,-17.9))*vec2(.76,1.67)));
      float shallow=1.-smoothstep(.42,1.48,shoal);
      depth=mix(depth,.095,shallow);
      depth+=.045*sin(p.x*.51+p.y*.23)*sin(p.y*.36);
      vec3 bent=refract(-view,n,.750);
      float travel=depth/max(.33,-bent.y);
      vec2 bottom=p+bent.xz*travel;
      vec3 bed=texture2D(bedMap,bottom*.215).rgb;
      float weed=texture2D(bedMap,bottom*.069+vec2(.19,.58)).g;
      bed*=mix(vec3(.91,.94,.71),vec3(1.12,1.12,.98),smoothstep(.08,.34,weed));
      float sunlight=sunAt(vec3(bottom.x,.054,bottom.y));
      float t=driftTime*.39;
      vec2 l=bottom*3.;
      float threads=sin(l.x*1.6+sin(l.y+t)+t)+.80*sin(l.y*1.47+sin(l.x*.84-t)-t);
      float light=exp(-7.5*abs(threads))*(.3+.7*small);
      bed=mix(bed,bed*vec3(1.14,1.03,.76),shallow);
      vec3 trans=exp(-travel*vec3(2.26,.83,.65));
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


const water=new T.Mesh(new T.PlaneGeometry(COURT.waterX*2,COURT.waterZ*2,164,126),waterMat);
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
  return [expandX(x+k*(r*Math.sin(x/r)-x)),expandZ(-y+k*r*(1-Math.cos(x/r)))];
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
  if(Math.hypot(x/31.8,(z+7)/32.8)>1)return true;
  if(Math.abs(x)<.84&&Math.abs(z+9.04)<.55)return true;
  if(segments.some(([a,b,r])=>closeToSegment(x,z,a,b,r)))return true;
  return feet.some(([a,b])=>(x-a)**2+(z-b)**2<.37**2);
}
function floorAt(x,z){
  return T.MathUtils.clamp((basinRadius(x,z)-1)/.073,0,1)*.164;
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
entry.addEventListener('click',()=>{
  startAudio();showPlay(true);canvas.focus({preventScroll:true});
  if(matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock){
    try{canvas.requestPointerLock()?.catch(()=>{});}catch{}
  }
});
let hadLock=false;
document.addEventListener('pointerlockchange',()=>{
  if(!document.pointerLockElement&&hadLock)showPlay(false);
  hadLock=document.pointerLockElement===canvas;
});
const controls=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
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
  const speed=wet?1.92:2.55,scale=dt*speed/Math.hypot(f,r);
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
  renderer.shadowMap.autoUpdate=false;
}

if (!window.courtyardLighting) updateWindowSky({sky, mode: 'day'});
entry.disabled=false;entry.textContent='Enter the courtyard';
requestAnimationFrame(frame);

