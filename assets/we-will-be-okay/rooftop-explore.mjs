import * as THREE from './vendor/three.module.min.mjs';
import { createRainRooftop } from './rooftop-rain.mjs';
import { DENSITY } from './rooftop-drops.mjs';
import { createRainAudio } from './rooftop-audio.mjs';

let active;
const motionKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
export function openRooftop({onClose, quality = 'auto'} = {}) {
  if (active) return;
  if (!document.querySelector('link[data-rooftop]')) {
    const style = document.createElement('link');
    style.rel='stylesheet'; style.href=new URL('./rooftop-explore.css',import.meta.url);
    style.dataset.rooftop=''; document.head.append(style);
  }
  const previous = document.activeElement, dialog = document.createElement('dialog');
  dialog.className='roof-explore'; dialog.setAttribute('aria-label','Explore the rooftop');
  dialog.innerHTML=`
    <canvas tabindex="0" aria-label="Rooftop walk, click to look around"></canvas>
    <header><h2>Explore the rooftop</h2><button type="button" data-exit>Exit <kbd>Esc</kbd></button></header>
    <p class="roof-status" role="status">Loading the rooftop…</p>
    <div class="roof-joystick" aria-label="Movement joystick"><i></i></div>
    <footer><p class="roof-help"></p><div class="roof-settings">
      <label>Sky<select data-sky><option value="rain">Rainy</option><option value="sun">Sunny</option></select></label>
      <label>Rain<select data-density><option value="drizzle">Drizzle</option><option value="rain">Rain</option><option selected value="downpour">Downpour</option></select></label>
      <label>Quality<select data-quality><option value="auto">Auto</option><option value="4k">4K Ultra</option></select></label>
      <button type="button" data-sound aria-pressed="true">Sound on</button>
    </div></footer>`;
  const get = s => dialog.querySelector(s);
  const canvas=get('canvas'), sky=get('[data-sky]'), density=get('[data-density]'), tier=get('[data-quality]');
  const soundButton=get('[data-sound]'), status=get('.roof-status'), help=get('.roof-help'), stick=get('.roof-joystick');
  const coarse=matchMedia('(pointer: coarse)'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController(), keys = new Set();
  const listen=(node,event,callback)=>node.addEventListener(event,callback,{signal:events.signal});
  const day = typeof EggSound==='undefined' ? null : EggSound.dayAudio();
  const restoreDay=day && !day.paused;
  const camera = new THREE.PerspectiveCamera(61,1,.045,4200);
  camera.rotation.order='YXZ'; camera.position.set(.14,1.48,-.55); camera.rotation.set(-.10,-.14,0,'YXZ');
  const dir=new THREE.Vector3(), input=new THREE.Vector2(), joystick=new THREE.Vector2();
  let renderer, model, audio, resize, frame=0, version=0, closed=false, muted=false;
  let walking=0, stride=0, stickId, lookId, lastX=0,lastY=0, locked=false, releaseForSettings=false;
  let prev=0, budget=0, samples=0, autoScale=1;
  function hint() {
    help.textContent=coarse.matches ? 'Joystick to walk · Drag to look' :
      (locked ? 'WASD / arrows to walk · Tab for settings' : 'Click to look · WASD / arrows to walk');
  }
  function close() {
    if (closed) return;
    closed=true; active=null; ++version; cancelAnimationFrame(frame); events.abort(); resize?.disconnect();
    if (document.pointerLockElement===canvas) document.exitPointerLock();
    audio?.dispose(); model?.dispose(); renderer?.dispose(); renderer?.forceContextLoss();
    if (dialog.open) dialog.close(); dialog.remove();
    if (restoreDay && day===EggSound.dayAudio()) day.play().catch(()=>{});
    if (previous?.isConnected) previous.focus({preventScroll:true});
    onClose?.();
  }
  active=dialog; tier.value=quality;
  document.body.append(dialog); dialog.showModal(); day?.pause(); canvas.focus(); hint();
  function mix() { audio?.weather(sky.value==='rain',DENSITY[density.value],muted); }
  function size() {
    if (!renderer) return;
    const w=canvas.clientWidth || innerWidth, h=canvas.clientHeight || innerHeight;
    const scale=tier.value==='4k' ? Math.min(3840/Math.max(w,h),2160/Math.min(w,h)) :
      Math.min(devicePixelRatio,1.35,1440/Math.max(w,h))*autoScale;
    renderer.setSize(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)),false);
    camera.aspect=w/h; camera.updateProjectionMatrix();
  }
  async function load() {
    const id=++version, requested=tier.value;
    status.hidden=false; status.textContent='Loading the rooftop…';
    try {
      const next=await createRainRooftop(renderer,requested);
      if (closed || id!==version) { next.dispose(); return; }
      model?.dispose(); model=next; weather(); audio?.place(model.surface);
      status.hidden=true; autoScale=1; samples=budget=0; size(); prev=0;
    } catch (error) {
      if (closed || id!==version) return;
      status.hidden=false; status.textContent='The rooftop could not load. Choose a quality to retry.';
      console.error('Rooftop loading failed',error);
    }
  }
  function weather() {
    const rain=sky.value==='rain';
    model?.setRain(rain); model?.setDensity(density.value);
    density.disabled=!rain; mix();
  }
  function look(dx,dy) {
    camera.rotation.y-=dx*.0025;
    camera.rotation.x=THREE.MathUtils.clamp(camera.rotation.x-dy*.0025,-1.30,1.34);
  }
  function clearInput() {
    keys.clear(); joystick.set(0,0); lookId=stickId=undefined;
    stick.firstElementChild.style.transform='';
  }
  function tick(now) {
    frame=requestAnimationFrame(tick);
    const elapsed=prev ? (now-prev)/1000 : 0; prev=now;
    if (!model || document.hidden) return;
    const dt=Math.min(.08,elapsed), held=(a,b)=>Number(keys.has(a)||keys.has(b));
    input.set(held('KeyD','ArrowRight')-held('KeyA','ArrowLeft')+joystick.x,
      held('KeyW','ArrowUp')-held('KeyS','ArrowDown')-joystick.y).clampLength(0,1);
    const yaw=camera.rotation.y, p=camera.position, x=p.x, z=p.z, speed=1.55*dt;
    const dx=(Math.cos(yaw)*input.x-Math.sin(yaw)*input.y)*speed;
    const dz=(-Math.sin(yaw)*input.x-Math.cos(yaw)*input.y)*speed;
    if (dx && model.surface.canWalk(x+dx,z)) p.x+=dx;
    if (dz && model.surface.canWalk(p.x,z+dz)) p.z+=dz;
    const moved=Math.hypot(p.x-x,p.z-z);
    walking+=moved; stride+=moved;
    p.y=1.48+(reduced.matches || !moved ? 0 : .018*Math.sin(walking*10));
    if (stride>.62) {
      stride-=.62;
      if (model.inPuddle(p.x,p.z)) { model.footstep(p.x,p.z); audio?.step(); }
    }
    audio?.listener(p,camera.getWorldDirection(dir));
    model.render(camera,dt,reduced.matches);
    if (tier.value==='auto' && elapsed>0) {
      budget+=elapsed; samples++;
      if (samples>=48) {
        if (budget/samples>.027 && autoScale>.56) {autoScale=Math.max(.56,autoScale*.88); size();}
        samples=budget=0;
      }
    }
  }
  listen(get('[data-exit]'),'click',close);
  listen(dialog,'cancel',e=>{e.preventDefault();close();}); listen(dialog,'close',close);
  listen(dialog,'keydown',e=>{
    e.stopPropagation();
    if (e.key==='Escape') {e.preventDefault();close();return;}
    if (locked && e.key==='Tab') {
      e.preventDefault(); releaseForSettings=true; document.exitPointerLock(); sky.focus(); return;
    }
    if (e.target.tagName==='SELECT') return;
    if (motionKeys.has(e.code)) {e.preventDefault();keys.add(e.code);}
  });
  listen(window,'keyup',e=>keys.delete(e.code)); listen(window,'blur',clearInput);
  listen(document,'visibilitychange',()=>{clearInput();prev=0;});
  listen(coarse,'change',hint);
  listen(dialog,'pointerdown',()=>audio?.resume());
  listen(dialog,'keydown',()=>audio?.resume());
  listen(tier,'change',load); listen(sky,'change',weather); listen(density,'change',weather);
  listen(soundButton,'click',()=>{
    muted=!muted; mix(); soundButton.textContent=muted?'Sound off':'Sound on';
    soundButton.setAttribute('aria-pressed',String(!muted));
  });
  listen(canvas,'pointerdown',e=>{
    canvas.focus();
    if (e.pointerType==='mouse' && canvas.requestPointerLock && !locked) {
      try { canvas.requestPointerLock()?.catch(()=>{}); } catch {}
    }
    if (lookId===undefined) {
      lookId=e.pointerId; lastX=e.clientX; lastY=e.clientY;
      if (e.pointerType!=='mouse') canvas.setPointerCapture(e.pointerId);
    }
  });
  listen(document,'pointerlockchange',()=>{
    const was=locked; locked=document.pointerLockElement===canvas; hint();
    if (was && !locked && !releaseForSettings) close();
    releaseForSettings=false;
  });
  listen(document,'mousemove',e=>{if(locked)look(e.movementX,e.movementY);});
  listen(canvas,'pointermove',e=>{
    if (!locked && e.pointerId===lookId) {look(e.clientX-lastX,e.clientY-lastY);lastX=e.clientX;lastY=e.clientY;}
  });
  listen(canvas,'lostpointercapture',()=>{lookId=undefined;});
  listen(document,'pointerup',e=>{if (e.pointerId===lookId) lookId=undefined;});
  const steer=e=>{
    const b=stick.getBoundingClientRect(), r=b.width*.33;
    joystick.set((e.clientX-b.left-b.width/2)/r,(e.clientY-b.top-b.height/2)/r).clampLength(0,1);
    stick.firstElementChild.style.transform=`translate(${joystick.x*r}px,${joystick.y*r}px)`;
  };
  listen(stick,'pointerdown',e=>{
    if(stickId!==undefined)return;stickId=e.pointerId;stick.setPointerCapture(e.pointerId);steer(e);
  });
  listen(stick,'pointermove',e=>{if(e.pointerId===stickId)steer(e);});
  listen(stick,'lostpointercapture',()=>{stickId=undefined;joystick.set(0,0);stick.firstElementChild.style.transform='';});
  try {
    renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate=false;
    audio=createRainAudio(()=>{soundButton.disabled=true;soundButton.textContent='Sound unavailable';});
    audio?.resume(); mix();
    resize=new ResizeObserver(size); resize.observe(canvas); size(); load();
    frame=requestAnimationFrame(tick);
  } catch {
    status.textContent='This rooftop needs WebGL 2. Try a browser with hardware acceleration.';
  }
}
