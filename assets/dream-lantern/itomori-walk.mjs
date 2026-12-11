import { AERIAL, BRIDGE, buildTown, LANDMARKS, START } from './itomori-town.mjs';
import { addPowerZones, districtPower } from './itomori-power.mjs';
import { tintTopography } from './scenes/lake.mjs';

const BASE=new URL('./',import.meta.url);
const LOADER='https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';
// One authored shoreline unit now spans four times the uploaded map's 3.25 metres.
const WORLD_SCALE=13;
const SUN_DIRECTION=[-.23,.39,-1];
const HEIGHT_SCALE=5.5; // Keep doorways and street furniture at pedestrian height.
// Navigation and the minimap use the town's original coordinates.
const EYE_HEIGHT=1.65/HEIGHT_SCALE;
const WALK_SPEED=1.65/WORLD_SCALE;
const RUN_SPEED=4.2/WORLD_SCALE;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const MOVEMENT=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyQ','KeyE','ShiftLeft','ShiftRight'];
let active=null;

export function open({onClose,closeLabel="Close"}={}) {
  if(active) return;
  const source=document.activeElement, ac=new AbortController();
  const el=document.createElement('div');
  el.className='itomori-walk';
  el.setAttribute('role','dialog');
  el.setAttribute('aria-modal','true');
  el.setAttribute('aria-label','Explore Itomori');
  el.innerHTML=`
    <link rel="stylesheet" href="${new URL('itomori-walk.css',BASE)}">
    <canvas class="itomori-view" tabindex="0" aria-label="Walk through Itomori"></canvas>
    <div class="itomori-hud">
      <header class="itomori-heading"><h2>Itomori</h2><p class="itomori-place">Lakeside Road</p></header>
      <div class="itomori-toolbar"><button class="itomori-aerial" type="button" aria-pressed="false">Aerial</button><button class="itomori-cycle" type="button" title="Change time of day">Auto</button><button class="itomori-close" type="button">Close</button></div>
      <button class="itomori-blackout" type="button" aria-pressed="false" hidden>Lights out</button>
      <aside class="itomori-map-box">
        <canvas class="itomori-map" width="400" height="360" aria-label="Town map showing the road network, landmarks and your position"></canvas>
        <div class="itomori-destinations"><select aria-label="Destination"><option value="">Choose a place</option></select><button type="button" class="itomori-travel" disabled>Go there</button></div>
        <p class="itomori-guide" aria-live="polite">Choose a landmark to highlight it on the map.</p>
      </aside>
      <p class="itomori-help">WASD to walk · Drag or use ← → to look · Esc to close</p>
      <div class="itomori-pad" aria-label="Touch movement">
        <button type="button" data-move="KeyW" aria-label="Walk forward">↑</button>
        <button type="button" data-move="KeyA" aria-label="Step left">←</button>
        <button type="button" data-move="KeyS" aria-label="Walk backward">↓</button>
        <button type="button" data-move="KeyD" aria-label="Step right">→</button>
      </div>
      <p class="itomori-loading" role="status">Loading Itomori…</p>
    </div>`;
  const $=q=>el.querySelector(q);
  $('.itomori-close').textContent=closeLabel;
  const keySet=new Set();
  const cleanup=[];
  const close=()=>{
    ac.abort();
    for(const release of cleanup.reverse()) release();
    el.remove();
    active=null;
    if(onClose) { onClose(); return }
    const focus=source?.isConnected&&source.closest&&!source.closest('.dl-film')?source:document.getElementById('gsearch');
    focus?.focus({preventScroll:true});
  };
  const abort=ac.signal;
  const listen=(target,type,fn,options={})=>target.addEventListener(type,fn,{...options,signal:abort});
  active={close};
  document.body.append(el);
  $('.itomori-close').focus();
  listen($('.itomori-close'),'click',close);
  listen(window,'keydown',event=>{
    if(event.key==='Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
      return;
    }
    if(event.key==='Tab') {
      const all=[...el.querySelectorAll('button:not(:disabled), select, canvas[tabindex]')].filter(e=>e.getClientRects().length);
      const at=all.indexOf(document.activeElement), next=at+(event.shiftKey?-1:1);
      if(next<0||next>=all.length) { event.preventDefault(); all[event.shiftKey?all.length-1:0]?.focus() }
      return;
    }
    if(event.target.tagName!=='SELECT'&&MOVEMENT.includes(event.code)&&!event.altKey&&!event.ctrlKey&&!event.metaKey) {
      event.preventDefault(); event.stopImmediatePropagation(); keySet.add(event.code);
    }
  },{capture:true});
  listen(window,'keyup',event=>keySet.delete(event.code));
  listen(window,'blur',()=>keySet.clear());
  setup({$,el,abort,listen,cleanup,keySet}).catch(error=>{
    if(abort.aborted) return;
    console.warn('Itomori walk could not start',error);
    $('.itomori-loading').textContent='Could not load the 3D town. Close and reopen to try again.';
  });
}

async function setup({$,el,abort,listen,cleanup,keySet}) {
  const [THREE,{GLTFLoader},{Reflector},{MeshoptDecoder}]=await Promise.all([import('three'),import(LOADER),
    import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/objects/Reflector.js'),
    import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/meshopt_decoder.module.js')]);
  if(abort.aborted) return;
  const {scene:asset}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('lake.glb',BASE).href);
  const disposables=new Set();
  const own=item=>(disposables.add(item),item);
  asset.traverse(o=>{
    if(o.geometry) own(o.geometry);
    if(o.material) {
      own(o.material);
      for(const value of Object.values(o.material)) if(value?.isTexture) own(value);
    }
    if(o.isInstancedMesh) own(o);
  });
  const dispose=()=>{for(const item of disposables) item.dispose()};
  if(abort.aborted) { dispose(); return }
  cleanup.push(dispose);
  const canvas=$('.itomori-view'), map=$('.itomori-map');
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  cleanup.push(()=>renderer.dispose());
  const saver=matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('quality')==='saver';
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,saver?1:1.4));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(62,1,.06,205*WORLD_SCALE);
  const world=new THREE.Group();
  world.scale.set(WORLD_SCALE,HEIGHT_SCALE,WORLD_SCALE);
  scene.add(world);
  camera.rotation.order='YXZ';
  const fog=new THREE.FogExp2('#b8d1d1',.0105/WORLD_SCALE);
  scene.fog=fog;
  const terrain=asset.getObjectByName('terrain'), village=asset.getObjectByName('lakeside');
  const groves=asset.getObjectByName('groves'), floor=asset.getObjectByName('woodland_floor');
  tintTopography(THREE,terrain.geometry);
  const paint=own(new THREE.MeshLambertMaterial({vertexColors:true}));
  const props=own(new THREE.MeshLambertMaterial());
  // Keep vertex colors for the road surfaces and instance colors for the houses and roadside details.
  const lightMesh=own(new THREE.MeshBasicMaterial({color:'#fff6e6'}));
  paint.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 brushPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      brushPoint=position.xz;
    `);
    shader.fragmentShader=`varying vec2 brushPoint;
      float brushHash(vec2 p){return fract(sin(dot(p,vec2(131.7,91.1)))*43758.5453);}
      float brushNoise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(brushHash(i),brushHash(i+vec2(1,0)),f.x),mix(brushHash(i+vec2(0,1)),brushHash(i+vec2(1,1)),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 brushUV=brushPoint*vec2(13.,22.);
      float grain=(brushNoise(brushUV)-.5)*(1.-smoothstep(.45,1.8,length(fwidth(brushUV))));
      float cloud=brushNoise(brushPoint*.24)-.5;
      diffuseColor.rgb*=1.+.12*grain+.17*cloud;
    `);
  };
  for(const item of [terrain,village,floor]) item.material=paint;
  groves.traverse(o=>{if(o.isMesh) o.material=paint});
  const town=buildTown(THREE,{terrain,village,groves,material:paint,glow:lightMesh,gate:asset.getObjectByName("torii"),treeHeightScale:WORLD_SCALE/HEIGHT_SCALE,streetProportions:true});
  town.root.traverse(o=>{if(o.isInstancedMesh&&o.material===paint) o.material=props});
  town.resizeBakedBuildings(village);
  cleanup.push(()=>town.dispose());
  world.add(terrain,village,groves,floor,town.root);

  const hemi=new THREE.HemisphereLight('#c9e3ff','#a2ad88',1.40);
  const sun=new THREE.DirectionalLight('#fff1ce',2.12);
  const sunDirection=new THREE.Vector3(...SUN_DIRECTION).normalize();
  const reflectedLight=new THREE.DirectionalLight('#cae7ff',.56);
  reflectedLight.position.set(.72,.62,1);
  sun.position.copy(sunDirection);
  scene.add(hemi,sun,sun.target,reflectedLight);
  // Concentrate shadow resolution on the streets nearest the viewer.
  const shadowRadius=saver?42:68;
  Object.assign(sun.shadow.camera,{left:-shadowRadius,right:shadowRadius,top:shadowRadius,bottom:-shadowRadius,near:3,far:310});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(saver?512:1024,saver?512:1024);
  sun.shadow.normalBias=.14;
  sun.shadow.bias=-.00026;
  cleanup.push(()=>sun.shadow.dispose());
  for(const item of [terrain,village,floor,groves,town.root]) {
    item.traverse(mesh=>{
      if(!mesh.isMesh) return;
      mesh.receiveShadow=true;
      mesh.castShadow=mesh!==floor&&mesh!==terrain&&mesh.material!==lightMesh&&!(mesh.material.isMeshBasicMaterial);
    });
  }
  const sky=skyDome(THREE,own);
  const water=waterSurface(THREE,Reflector,own,fog);
  sky.scale.setScalar(WORLD_SCALE);
  scene.add(sky);
  world.add(water);
  const lightPositions=(flat,stride=3)=>{
    const points=[];
    for(let i=0;i<flat.length;i+=stride) points.push(flat.slice(i,i+3));
    return points;
  };
  const windows=town.bakedWindows.filter((p,i)=>i%7<4);
  const streetlights=lightPositions(village.userData.lamps).filter((p,i)=>i%4===0);
  const lights=nightLights(THREE,own,[...windows,...town.windows],[...streetlights,...town.lamps],town.aerialLights);
  const pools=streetPools(THREE,own,town,[...streetlights,...town.lamps]);
  const bakedEmitters=asset.getObjectByName('town_emitters');
  town.resizeBakedBuildings(bakedEmitters);
  bakedEmitters.material=own(new THREE.MeshBasicMaterial({vertexColors:true,color:'#ffe0ad',side:THREE.DoubleSide}));
  world.add(lights,pools,bakedEmitters);
  paintSigns(THREE,world,own,town.signs);

  const position=new THREE.Vector3(START[0],town.height(...START)+EYE_HEIGHT,START[1]);
  let yaw=.31,pitch=-.04,drag=null,frameId=0,mode=0,selected='',aerial=false;
  let aerialZoom=1;
  let blackoutStart=null;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const {arrival,alongLane,forest,forestAhead,hamlet,hamletAhead}=village.userData;
  const heading=(a,b)=>Math.atan2(a[0]-b[0],a[1]-b[1]);
  const destinations=[...LANDMARKS,
    {id:'market',label:'Market',point:arrival,yaw:heading(arrival,alongLane)},
    {id:'inlet',label:'North inlet',point:hamlet,yaw:heading(hamlet,hamletAhead)},
    {id:'overlook',label:'Lake overlook',point:[-27.8,51.38],yaw:-.45},
    {id:'forest',label:'Forest trail',point:forest,yaw:heading(forest,forestAhead)}
  ];
  const select=$('.itomori-destinations select'), travel=$('.itomori-travel');
  for(const item of destinations) select.add(new Option(item.label,item.id));
  const plan=drawMap(town,map,destinations);
  const clockButton=$('.itomori-cycle'), aerialButton=$('.itomori-aerial'), guide=$('.itomori-guide'), place=$('.itomori-place');
  const help=$('.itomori-help'), pad=$('.itomori-pad'), blackoutButton=$('.itomori-blackout');
  function resetLights() {
    blackoutStart=null;
    blackoutButton.textContent='Lights out';
    blackoutButton.setAttribute('aria-pressed','false');
  }
  listen(aerialButton,'click',()=>{
    aerial=!aerial;
    aerialButton.setAttribute('aria-pressed',String(aerial));
    aerialButton.textContent=aerial?'Street':'Aerial';
    el.classList.toggle('is-aerial',aerial);
    help.textContent=aerial?'Aerial view · Select Street to resume walking':'WASD to walk · Drag or use ← → to look · Esc to close';
    pad.hidden=aerial;
    blackoutButton.hidden=!aerial;
    if(!aerial) resetLights();
    drag=null;
    keySet.clear();
    resize();
  });
  const modes=['Auto','Day','Night'];
  listen(clockButton,'click',()=>{
    mode=(mode+1)%modes.length;
    clockButton.textContent=modes[mode];
    if(mode===1) resetLights();
    if(reduce&&mode===0) night=0;
  });
  listen(blackoutButton,'click',()=>{
    if(blackoutStart!==null) { resetLights(); return }
    if(mode===1) { mode=2; clockButton.textContent=modes[mode] }
    blackoutStart=elapsed;
    blackoutButton.textContent='Restore lights';
    blackoutButton.setAttribute('aria-pressed','true');
  });
  listen(select,'change',()=>{
    selected=select.value;
    travel.disabled=!selected;
    guide.textContent=destinations.find(item=>item.id===selected)?.detail||'Choose a place to visit.';
  });
  listen(travel,'click',()=>{
    const item=destinations.find(item=>item.id===selected);
    if(!item) return;
    const [cx,cz]=item.point;
    // Some pins identify a building. Land on the nearest clear approach.
    for(let ring=0;ring<=24;ring++) {
      const samples=Math.max(1,ring*6);
      for(let j=0;j<samples;j++) {
        const angle=j*2*Math.PI/samples;
        const x=cx+.18*ring*Math.cos(angle),z=cz+.18*ring*Math.sin(angle);
        if(!town.walkable(x,z)) continue;
        position.set(x,town.height(x,z)+EYE_HEIGHT,z);
        yaw=item.yaw??(ring?heading([x,z],item.point):yaw);
        pitch=0;
        keySet.clear();
        canvas.focus();
        return;
      }
    }
    guide.textContent='Could not find clear ground near this landmark.';
  });
  listen(canvas,'pointerdown',e=>{
    if(aerial||e.button!==0) return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  listen(canvas,'pointermove',e=>{
    if(drag?.id!==e.pointerId) return;
    yaw-=(e.clientX-drag.x)*.0047;
    pitch=clamp(pitch-(e.clientY-drag.y)*.0047,-.92,1.13);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  listen(canvas,'lostpointercapture',()=>drag=null);
  for(const button of el.querySelectorAll('[data-move]')) {
    const key=button.dataset.move;
    listen(button,'pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);keySet.add(key)});
    listen(button,'lostpointercapture',()=>keySet.delete(key));
  }
  function resize() {
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
    camera.aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
    camera.fov=aerial?AERIAL.fov:62;
    aerialZoom=Math.max(1,1.05/camera.aspect);
    camera.far=(aerial?Math.max(205,190*aerialZoom):205)*WORLD_SCALE;
    camera.updateProjectionMatrix();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  cleanup.push(()=>observer.disconnect());
  resize();
  let night=0,last=performance.now(),elapsed=0,lastMap=-Infinity;
  const dayColors=['#cee7ff','#fff2d4','#bed8e8'].map(c=>new THREE.Color(c));
  const nightColors=['#94abe1','#aabded','#263755'].map(c=>new THREE.Color(c));
  const meshDay=new THREE.Color('#ffffff'), meshNight=new THREE.Color('#52668b');
  const lastShadow=new THREE.Vector3(Infinity,Infinity,Infinity);
  const litFixtures=new THREE.Color('#fff6e6'), litEmitters=new THREE.Color('#ffe0ad');
  function frame(now) {
    frameId=requestAnimationFrame(frame);
    const visualDelta=clamp((now-last)/1000,0,.25);
    const dt=Math.min(visualDelta,.055);
    last=now;
    elapsed+=visualDelta;
    const pressed=(...keys)=>Number(keys.some(key=>keySet.has(key)));
    if(!aerial) yaw+=(pressed('ArrowLeft','KeyQ')-pressed('ArrowRight','KeyE'))*1.8*dt;
    const fore=pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown'), side=pressed('KeyD')-pressed('KeyA');
    if(!aerial&&(fore||side)) {
      const running=keySet.has('ShiftLeft')||keySet.has('ShiftRight');
      const speed=dt*(running?RUN_SPEED:WALK_SPEED)/Math.hypot(fore,side);
      const substeps=Math.max(1,Math.ceil(speed*Math.hypot(fore,side)/.075));
      const dx=(side*Math.cos(yaw)-fore*Math.sin(yaw))*speed/substeps;
      const dz=(-fore*Math.cos(yaw)-side*Math.sin(yaw))*speed/substeps;
      for(let step=0;step<substeps;step++) {
        const floor=town.height(position.x,position.z);
        const canStep=(x,z)=>town.walkable(x,z)&&Math.abs(town.height(x,z)-floor)<.48;
        if(canStep(position.x+dx,position.z+dz)) { position.x+=dx;position.z+=dz }
        else if(dx&&canStep(position.x+dx,position.z)) position.x+=dx;
        else if(dz&&canStep(position.x,position.z+dz)) position.z+=dz;
        else break;
      }
    }
    const eye=town.height(position.x,position.z)+EYE_HEIGHT;
    position.y+= (eye-position.y)*Math.min(1,dt*18);
    if(aerial) {
      const [ax,ay,az]=AERIAL.aim, [x,y,z]=AERIAL.from;
      camera.position.set(ax+(x-ax)*aerialZoom,ay+(y-ay)*aerialZoom,az+(z-az)*aerialZoom).multiplyScalar(WORLD_SCALE);
      camera.lookAt(ax*WORLD_SCALE,ay*HEIGHT_SCALE,az*WORLD_SCALE);
    } else {
      camera.position.copy(position).multiply(world.scale);
      camera.rotation.set(pitch,yaw,0,'YXZ');
    }
    sky.position.copy(camera.position);
    const cycle=elapsed%150;
    const automatic=reduce?0:clamp(Math.min((cycle-40)/15,(135-cycle)/15),0,1);
    const goal=mode===0?(aerial?1:automatic):Number(mode===2);
    night+=(goal-night)*(reduce?1:1-Math.exp(-2.45*visualDelta));
    fog.color.copy(dayColors[2]).lerp(nightColors[2],night);
    fog.density=(aerial?.004:.0115)/WORLD_SCALE;
    hemi.color.copy(dayColors[0]).lerp(nightColors[0],night);
    hemi.intensity=1.54-.74*night;
    reflectedLight.intensity=.59-.48*night;
    sun.color.copy(dayColors[1]).lerp(nightColors[1],night);
    sun.intensity=2.28-1.83*night;
    sun.castShadow=!aerial&&night<.72;
    if(sun.castShadow&&lastShadow.distanceToSquared(camera.position)>9) {
      lastShadow.copy(camera.position);
      sun.target.position.copy(camera.position);
      sun.position.copy(sunDirection).multiplyScalar(165).add(lastShadow);
      renderer.shadowMap.needsUpdate=true;
    }
    paint.color.copy(meshDay).lerp(meshNight,night*.57);
    props.color.copy(paint.color);
    for(const effect of [sky,water]) {
      effect.material.uniforms.night.value=night;
      effect.material.uniforms.time.value=reduce?0:elapsed;
    }
    const power=districtPower(blackoutStart===null?0:reduce?1:(elapsed-blackoutStart)/1.32);
    const fixtures=power.reduce((sum,level)=>sum+level,0)/power.length;
    town.lights.visible=bakedEmitters.visible=night>.38&&fixtures>.08;
    lightMesh.color.copy(litFixtures).multiplyScalar(fixtures);
    bakedEmitters.material.color.copy(litEmitters).multiplyScalar(fixtures);
    lights.material.uniforms.night.value=night;
    lights.material.uniforms.power.value.set(...power);
    lights.material.uniforms.aerial.value=Number(aerial);
    lights.material.uniforms.viewport.value=canvas.height;
    water.material.uniforms.aerial.value=Number(aerial);
    pools.visible=night*fixtures>.13;
    pools.material.uniforms.night.value=night*fixtures;
    renderer.render(scene,camera);
    if(elapsed-lastMap>.09) {
      if(!aerial) plan(position.x,position.z,yaw,selected);
      let nearby=null, closest=4;
      for(const item of destinations) {
        const distance=Math.hypot(position.x-item.point[0],position.z-item.point[1]);
        if(distance<closest) { nearby=item; closest=distance }
      }
      const bridge=Math.hypot(position.x-BRIDGE[0],position.z-BRIDGE[1])<3;
      const location=aerial?'Lake Itomori from above':nearby?.label||
        (bridge?'Stream Bridge':position.x<-37&&position.z>23?'Town terraces':'Lakeside Road');
      if(place.textContent!==location) place.textContent=location;
      clockButton.title=mode===0?(night>.5?'Auto · night':'Auto · day'):'Change time of day';
      lastMap=elapsed;
    }
  }
  listen(canvas,'webglcontextlost',e=>{
    e.preventDefault();cancelAnimationFrame(frameId);
    const status=$('.itomori-loading');
    status.hidden=false;status.textContent='The 3D view lost its graphics context. Close and reopen to try again.';
  });
  cleanup.push(()=>cancelAnimationFrame(frameId));
  $('.itomori-loading').hidden=true;
  canvas.focus({preventScroll:true});
  frameId=requestAnimationFrame(frame);
}

function skyDome(THREE,own) {
  const material=own(new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{night:{value:0},time:{value:0}},
    vertexShader:`varying vec3 ray;
      void main(){ray=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
    fragmentShader:`varying vec3 ray;uniform float night,time;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        vec3 d=normalize(ray);float h=max(d.y,0.);
        vec3 day=mix(vec3(.78,.88,.96),vec3(.21,.53,.80),pow(h,.63));
        vec3 dark=mix(vec3(.139,.205,.362),vec3(.025,.049,.138),pow(h,.53));
        vec2 uv=d.xz*(4.5/(.65+h))+vec2(0.,h*6.);
        vec2 cloud=uv+vec2(time*.011,0.);
        float haze=smoothstep(.53,.90,noise(cloud)+.23*noise(cloud*2.7)+.09*noise(cloud*7.4))*smoothstep(.045,.2,h);
        day=mix(day,vec3(.94,.93,.845),haze*.70);
        dark+=vec3(.08,.065,.11)*haze;
        float spark=hash(floor(uv*94.));
        dark+=smoothstep(.997,1.,spark)*max(0.,1.-length(fract(uv*94.)-.5)*4.)*smoothstep(.06,.4,h)*.68;
        float glow=pow(max(dot(d,normalize(vec3(${SUN_DIRECTION.map(v=>v.toFixed(2)).join(",")}))),0.),15.);
        day+=vec3(.24,.16,.065)*glow;
        float moon=dot(d,normalize(vec3(.53,.33,-1.)));
        dark+=vec3(.48,.55,.68)*smoothstep(.9981,.9985,moon)+vec3(.09,.12,.17)*pow(max(moon,0.),38.);
        gl_FragColor=vec4(mix(day,dark,night),1.);
      }`,
  }));
  const dome=new THREE.Mesh(own(new THREE.SphereGeometry(145,30,16)),material);
  dome.frustumCulled=false;dome.renderOrder=-2;
  return dome;
}

function waterSurface(THREE,Reflector,own,fog) {
  const shader={
    name:'Itomori lake',
    uniforms:{tDiffuse:{value:null},textureMatrix:{value:null},color:{value:null},
      night:{value:0},time:{value:0},aerial:{value:0},haze:{value:fog.color}},
    vertexShader:`uniform mat4 textureMatrix; varying vec3 p; varying vec4 mirror;
      void main(){
        mirror=textureMatrix*vec4(position,1.);
        vec4 worldPoint=modelMatrix*vec4(position,1.);
        p=worldPoint.xyz/${WORLD_SCALE.toFixed(2)};
        gl_Position=projectionMatrix*viewMatrix*worldPoint;
      }`,
    fragmentShader:`varying vec3 p; varying vec4 mirror;
      uniform sampler2D tDiffuse; uniform float night,time,aerial; uniform vec3 haze;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 toEye=cameraPosition/${WORLD_SCALE.toFixed(2)}-p;
        vec3 v=normalize(toEye);
        float swell=sin(dot(p.xz,vec2(.84,1.72))+time*.91+sin(p.x*.53-p.z*.29));
        float chop=sin(dot(p.xz,vec2(1.33,-3.6))-time*1.24+.82*swell);
        float fine=sin(p.z*8.1+p.x*2.2+time*1.7+1.8*chop);
        float aa=1.-smoothstep(.17,1.2,fwidth(p.z)*8.+fwidth(p.x)*2.);
        vec2 slope=vec2(.05*swell+.036*chop,.069*chop+.036*fine*aa);
        float grazing=pow(1.-clamp(v.y,0.,1.),2.);
        vec2 uv=mirror.xy/mirror.w+slope*.053;
        vec3 shore=texture2D(tDiffuse,clamp(uv,.002,.998)).rgb;
        vec3 day=mix(vec3(.18,.43,.61),shore,.28+.45*grazing);
        vec3 halfVec=normalize(v+normalize(vec3(${SUN_DIRECTION.map(v=>v.toFixed(2)).join(",")})));
        float shine=max(dot(normalize(vec3(slope.x,1.,slope.y)),halfVec),0.);
        vec3 sunDir=normalize(vec3(${SUN_DIRECTION.map(v=>v.toFixed(2)).join(",")}));
        float sunPath=smoothstep(.65,.97,dot(normalize(-v.xz),normalize(sunDir.xz)))*smoothstep(.027,.29,v.y);
        vec2 rippleUV=vec2(p.x*5.-p.z*.7,p.z*16.)+vec2(.14,-.48)*time;
        float ripples=noise(rippleUV), grain=1.-smoothstep(.5,1.7,max(fwidth(rippleUV.x),fwidth(rippleUV.y)));
        float flecks=smoothstep(.74,.96,ripples)*grain;
        day+=vec3(1.,.91,.76)*(.26*pow(shine,28.)+.63*pow(shine,360.)+sunPath*(.37+1.65*flecks));
        float cloud=.5+.5*sin(p.x*.096+.72*sin(p.z*.17))*cos(p.z*.092-.83*sin(p.x*.19));
        vec3 dark=mix(vec3(.10,.19,.34),vec3(.24,.39,.59),max(grazing,cloud*aerial*.72));
        float dist=length(toEye);
        vec3 c=mix(day,dark,night);
        gl_FragColor=vec4(mix(c,haze,1.-exp(-mix(.000075,.000012,aerial)*dist*dist)),1.);
      }`,
  };
  const mesh=own(new Reflector(own(new THREE.CircleGeometry(44,96)),
    {shader,textureWidth:512,textureHeight:384,multisample:0,clipBias:.001}));
  mesh.rotation.x=-Math.PI/2;
  mesh.position.y=.012;
  mesh.material.uniforms.haze.value=fog.color;
  const reflect=mesh.onBeforeRender;
  mesh.onBeforeRender=function(...args){
    if(this.material.uniforms.night.value<.995) reflect.apply(this,args);
  };
  return mesh;
}

function nightLights(THREE,own,windows,streetlights,bands) {
  const geo=own(new THREE.BufferGeometry());
  const positions=[...windows,...streetlights,...bands];
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions.flat(),3));
  addPowerZones(THREE,geo,positions);
  geo.setAttribute('aSize',new THREE.Float32BufferAttribute([
    ...windows.map((_,i)=>.12+i%4*.014),...streetlights.map(()=>.35),...bands.map((_,i)=>.25+(i%5)*.028),
  ],1));
  geo.setAttribute('aBand',new THREE.Float32BufferAttribute([...windows,...streetlights].map(()=>0).concat(bands.map(()=>1)),1));
  const mat=own(new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{night:{value:0},aerial:{value:0},viewport:{value:450},power:{value:new THREE.Vector4(1,1,1,1)}},
    vertexShader:`attribute float aSize,aBand;attribute vec4 aPowerZone;uniform float aerial,viewport;
      uniform vec4 power;varying float band,powered;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;band=aBand;powered=dot(power,aPowerZone);
        float mapDepth=-p.z/${WORLD_SCALE.toFixed(2)};
        gl_PointSize=clamp(aSize*viewport/max(mapDepth,1.),1.,48.)+aerial*(1.8+aSize*4.9)*max(1.,viewport/680.);}`,
    fragmentShader:`uniform float night,aerial;varying float band,powered;
      void main(){float r=length(gl_PointCoord-.5)*2.;float f=max(0.,1.-r);
        float glow=f*f+aerial*exp(-r*r*10.)*.30;
        float visible=mix(1.,aerial,band);
        gl_FragColor=vec4(mix(vec3(1.,.65,.38),vec3(1.,.85,.63),aerial),
          glow*smoothstep(.24,.8,night)*visible*(.65+aerial*.40)*powered);}`,
  }));
  return new THREE.Points(geo,mat);
}

function streetPools(THREE,own,town,lamps) {
  const geometry=own(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2));
  const mat=own(new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{night:{value:0}},
    vertexShader:`varying vec2 spot;
      void main(){spot=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 spot;uniform float night;
      void main(){float glow=max(0.,1.-length(spot-.5)*2.);
        gl_FragColor=vec4(.95,.52,.23,glow*glow*night*.25);}`,
  }));
  const pools=own(new THREE.InstancedMesh(geometry,mat,lamps.length));
  const dummy=new THREE.Object3D(), up=new THREE.Vector3(0,1,0), normal=new THREE.Vector3();
  const samples=town.roads.flatMap(road=>road.samples);
  for(let i=0;i<lamps.length;i++) {
    const [lx,,lz]=lamps[i];
    let closest=[lx,lz],distance=2.3**2;
    for(const [x,z] of samples) {
      const d=(x-lx)**2+(z-lz)**2;
      if(d<distance) {closest=[x,z];distance=d}
    }
    const x=(lx+closest[0])*.5,z=(lz+closest[1])*.5;
    const height=town.height(x,z);
    const slopeX=town.height(x+.2,z)-town.height(x-.2,z);
    const slopeZ=town.height(x,z+.2)-town.height(x,z-.2);
    dummy.position.set(x,height+.025,z);
    dummy.quaternion.setFromUnitVectors(up,normal.set(-slopeX,.4,-slopeZ).normalize());
    dummy.scale.set(1.85,1,1.85);
    dummy.updateMatrix();
    pools.setMatrixAt(i,dummy.matrix);
  }
  return pools;
}

function paintSigns(THREE,scene,own,signs) {
  const circle=own(new THREE.CircleGeometry(.117,24));
  for(const {x,y,z,angle,limit} of signs) {
    const image=document.createElement('canvas');
    image.width=image.height=164;
    const ctx=image.getContext('2d');
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#eee7d4';ctx.fillRect(0,0,164,164);
    ctx.font='700 86px system-ui';ctx.fillStyle='#2a4469';ctx.fillText(String(limit),82,84);
    const tex=own(new THREE.CanvasTexture(image));tex.colorSpace=THREE.SRGBColorSpace;
    const sign=new THREE.Mesh(circle,own(new THREE.MeshBasicMaterial({map:tex})));
    sign.rotation.y=angle;
    const faceOffset=.023;
    sign.position.set(x+Math.sin(angle)*faceOffset,y,z+Math.cos(angle)*faceOffset);
    scene.add(sign);
  }
}

function drawMap(town,map,destinations) {
  const ctx=map.getContext('2d'), w=map.width,h=map.height;
  const base=document.createElement('canvas');base.width=w;base.height=h;
  const bg=base.getContext('2d'), scale=Math.min(w/132,h/126), point=(x,z)=>[w*.49+x*scale,h*.48+z*scale];
  bg.fillStyle='#dedcbd';bg.fillRect(0,0,w,h);
  for(let sx=0;sx<w;sx+=2) for(let sy=0;sy<h;sy+=2) {
    const x=(sx-w*.49)/scale,z=(sy-h*.48)/scale,y=town.ground(x,z);
    bg.fillStyle=y<.05&&x*x+z*z<44**2?'#7da9b4':y<3?'#d9d4af':y<8?'#c4c5a0':y<16?'#a9b28b':y<24?'#8f9e7a':'#788a6c';
    bg.fillRect(sx,sy,2,2);
  }
  bg.beginPath();
  town.stream.samples.forEach((p,i)=>i?bg.lineTo(...point(...p)):bg.moveTo(...point(...p)));
  bg.strokeStyle='#6a9faa';bg.lineWidth=5;bg.stroke();
  for(const {samples,kind} of town.roads) {
    bg.beginPath();
    samples.forEach((p,i)=>i?bg.lineTo(...point(...p)):bg.moveTo(...point(...p)));
    const footpath=kind==='path'||kind==='foot';
    bg.strokeStyle=footpath?'#f8e9bb':'#817a66';bg.lineWidth=footpath?4:7;bg.lineCap='round';bg.stroke();
    if(!footpath) {bg.strokeStyle='#f4e4bb';bg.lineWidth=4;bg.stroke()}
  }
  bg.fillStyle='#e1edec';bg.font='italic 19px Georgia';bg.fillText('Itomori Lake',...point(-17,-3));
  const [bx,by]=point(...BRIDGE);
  bg.fillStyle='#594f47';bg.fillRect(bx-3,by-3,6,6);
  return (x,z,yaw,selected)=>{
    ctx.drawImage(base,0,0);
    for(const {id,point:pos} of destinations) {
      const [sx,sy]=point(...pos), hot=id===selected;
      ctx.beginPath();ctx.arc(sx,sy,hot?11:6,0,Math.PI*2);
      ctx.fillStyle=hot?'#ffe19b':'#a14f3c';ctx.fill();
      ctx.strokeStyle='#4a3f38';ctx.lineWidth=2;ctx.stroke();
    }
    ctx.save();ctx.translate(...point(x,z));ctx.rotate(-yaw);
    ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(7,7);ctx.lineTo(0,4);ctx.lineTo(-7,7);ctx.closePath();
    ctx.fillStyle='#223a59';ctx.strokeStyle='#f5f0d8';ctx.lineWidth=2.8;ctx.stroke();ctx.fill();
    ctx.restore();
  };
}
