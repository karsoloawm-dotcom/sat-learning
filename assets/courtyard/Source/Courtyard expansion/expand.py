"""Compose the enlarged courtyard from the last playable source and the new scene modules."""
import os, sys, subprocess, math
from pathlib import Path

stage=Path(__file__).resolve().parent
prior=stage.parent/'Courtyard polish'
script=(prior/'walk.mjs').read_text(encoding='utf-8-sig')
def edit(old,new):
    global script
    matches=script.count(old)
    assert matches==1,(matches,old)
    script=script.replace(old,new)
def span(start,stop,new):
    a=script.index(start)
    b=script.index(stop,a+len(start))
    edit(script[a:b],new)
def piece(name):
    path=stage/(name+'.mjs')
    if path.exists():return path.read_text(encoding='utf-8-sig')+'\n\n'
    if os.environ.get('COURTYARD_LAYOUT_PREVIEW')!='1':raise FileNotFoundError(path)
    return {'meadow':'function buildMeadow(){}\n','collapse':'function buildCollapse(){}\n'}[name]

span('const COURT=','function annulus(',piece('layout'))
edit('const steps=96, p=[],f=[];', 'const steps=384, p=[],f=[];')
span('function addCourtyardGround(){','function buildRing(){','''function addCourtyardGround(){
  const bed=box('Flood bed and outer earth',0,-.68,COURT.cz,104,.22,87,surface(0x38514d));
  bed.castShadow=false;
  annulus('Outer courtyard bank',COURT.waterX,COURT.waterZ,1.44,1.62,-.10,.164,surface(0x617148));
}

''')
span('  // The arc ties','  const stone=','''  const path=ringPath(),count=path.length-1;
  const gateBays=new Set(rimAngles.map(angle=>nearestBay(path,angle)));
  const breakBay=nearestBay(path,breachAngle);
''')
span('  const pools=new Map();','  const sprigs=','''  const pools=new Map(),proxy=new T.Object3D(),rng=gardenRandom(72611);
  function groupFor(m,section){
    if(!pools.has(section))pools.set(section,new Map());
    const mats=pools.get(section);
    if(!mats.has(m))mats.set(m,[]);
    return mats.get(m);
  }
''')
edit('''    const tangent=line.normalize(),out=v(-tangent.z,0,tangent.x);
    const passage=i===7||i===18;
    const hall=i<7?3.98:i<21?4.77:4.17;''','''    const tangent=line.normalize(),out=v(tangent.z,0,-tangent.x);
    const passage=gateBays.has(i);
    const hall=[3.98,4.38,4.77,4.17,4.63][Math.floor(i/12)%5];
    if(i===breakBay){
      const edge=path[i+2],middle=a.clone().lerp(edge,.5);
      const across=a.clone().sub(edge).normalize(),outside=v(-across.z,0,across.x);
      buildCollapse({center:middle,tangent:across,out:outside,width:a.distanceTo(edge),hall,depth:3.1});
      collapseView={center:middle,out:outside,tangent:across};
      i++;
      continue;
    }''')
edit('groupFor(m).push(matrix);','groupFor(m,Math.floor(i/12)).push(matrix);')
edit('for(const [m,items] of pools){','for(const mats of pools.values())for(const [m,items] of mats){')
edit("    const o=box('Rear connecting wall',m.x,m.y,m.z,length,3.36,.46,linkingStone);","    const o=box('Rear connecting wall',m.x,m.y,m.z,length,3.36,.46,linkingStone);northWing.add(o);")
edit('o.rotation.y=Math.atan2(a[1]-b[1],b[0]-a[0]);extraWalls.push([a,b,.49]);','o.rotation.y=Math.atan2(a[1]-b[1],b[0]-a[0]);extraWalls.push([onNorthWing(...a),onNorthWing(...b),.49]);')
edit("mesh.name=m.name;mesh.castShadow=m.kind!=='06';mesh.receiveShadow=true;scene.add(mesh);","mesh.name=m.name;mesh.castShadow=m.kind!=='06';mesh.receiveShadow=true;(m.kind==='01'?scene:northWing).add(mesh);")
edit("mesh.name='Service annex, drainpipes and shoreline masonry';mesh.receiveShadow=mesh.castShadow=true;scene.add(mesh);","mesh.name='Service annex, drainpipes and shoreline masonry';mesh.receiveShadow=mesh.castShadow=true;northWing.add(mesh);")
edit("const walls=scene.children.filter(m=>m.name.startsWith('Continuous backing wall'));","const walls=northWing.children.filter(m=>m.name.startsWith('Continuous backing wall'));")
edit("ray.set(v(0,2.3,-9),outward);","ray.set(v(0,2.3,northAnchor.z+14),outward);")
# Add different roof silhouettes in several stretches of the ring. Bay size stays fixed.
edit("    if(!passage && (i===9 || i===10 || i===13 || i===14 || i===22)){","    if(!passage && (i%21===9 || i%21===10 || i%27===22)){")
edit("const r=15.8;","const r=15.8;")
edit("return [expandX(x+k*(r*Math.sin(x/r)-x)),expandZ(-y+k*r*(1-Math.cos(x/r)))];","return onNorthWing(expandX(x+k*(r*Math.sin(x/r)-x)),expandZ(-y+k*r*(1-Math.cos(x/r))));")
edit("if(Math.hypot(x/31.8,(z+7)/32.8)>1)return true;","if(basinRadius(x,z)>1.72)return true;")
edit("(basinRadius(x,z)-1)/.073","(basinRadius(x,z)-1)/.017")
span('function growBanks() {','function restoreServiceBay() {',piece('meadow')+piece('collapse'))
edit('growBanks();','buildMeadow();')
span('function plantHorizon(){','function drapeVines(){',piece('landscape'))
span('drapeVines();', 'const knobMat=', '''drapeVines();
const atlas=await new T.TextureLoader().loadAsync('data:image/png;base64,'+$('atlas').textContent.trim());
atlas.colorSpace=T.SRGBColorSpace;
const sky=buildSummerSky(atlas);
''')
edit('new T.PerspectiveCamera(55,1,.055,230)','new T.PerspectiveCamera(55,1,.075,1100)')
edit('scene.fog=new T.FogExp2(0xaed6db,.009);','scene.fog=new T.FogExp2(0xaed6db,.00385);')
span('sun.position.set','scene.add(fill,sun,sun.target);','''sun.castShadow=true;
renderer.shadowMap.autoUpdate=false;
Object.assign(sun.shadow.camera,{left:-36,right:36,top:36,bottom:-36,near:1,far:184});
sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00019;sun.shadow.normalBias=.026;
''')
edit('  camera.updateMatrixWorld();','  camera.updateMatrixWorld();\n  followLight(eye.x,eye.z);')
edit('  renderer.shadowMap.autoUpdate=false;','')
edit('resize();\nfunction frame', 'resize();\n'+piece('lighting')+'function frame')
span('      float shoal=','      depth+=','''      float shallow=smoothstep(.91,1.,shore);
''')
edit('new T.PlaneGeometry(COURT.waterX*2,COURT.waterZ*2,164,126)','new T.PlaneGeometry(COURT.waterX*2,COURT.waterZ*2,288,224)')
edit("'ArrowLeft','ArrowRight']);","'ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);")
edit('const speed=wet?1.92:2.55,scale=dt*speed/Math.hypot(f,r);','''const brisk=keys.has('ShiftLeft')||keys.has('ShiftRight');
  const speed=wet?(brisk?4.1:1.92):(brisk?5.8:2.55),scale=dt*speed/Math.hypot(f,r);''')
edit("entry.addEventListener('click',()=>{","function enterCourtyard(){")
edit("});\nlet hadLock=false;","""}
entry.addEventListener('click',enterCourtyard);
$('meadowEntry').addEventListener('click',()=>{
  const {center,out,tangent}=collapseView;
  const start=center.clone().addScaledVector(out,-12).addScaledVector(tangent,2.7);
  eye.set(start.x,1.62+floorAt(start.x,start.z),start.z);
  const toward=center.clone().sub(start);
  yaw=Math.atan2(-toward.x,-toward.z);pitch=-.105;
  enterCourtyard();
});
let hadLock=false;""")
edit("entry.disabled=false;entry.textContent='Enter the courtyard';","$('meadowEntry').disabled=false;entry.disabled=false;entry.textContent=labels.enter;")
# Keep the glazing subdued and let the shapes of each stretch break up the long arcade.
edit('const m=glass[(k+pane+i)%glass.length];','const m=glass[rng()<.69 ? 0 : rng()<.55 ? 2 : 1];')
edit('if(i%3!==2)arch(ww*.5,2.81,-.16,trim);',"""if(i%3!==2)arch(ww*.5,2.81,-.16,trim);
      for(const h of [y-.31,y+.31])bar(frame,0,h,-.172,ww+.025,.031,.047);
      if(i%23===12 || i%23===13){
        bar(frame,0,y-.08,-.218,ww*.69,1.73,.087);
        for(let j=0;j<11;j++)bar(sill,0,y-.84+j*.144,-.271,ww*.68,.032,.03);
      }""")
edit('    if(i%6===2){',"""    if(!passage && (i%33===12 || i%33===13 || i%33===21)){
      const crown=i%33===21?2.22:3.45;
      bar(rust,-half+.18,hall+crown*.5,-.21,.185,crown,.21,-.14);
      bar(frame,-half+.21,hall+crown*.5,-.34,.218,crown,.046,-.14);
      bar(rust,-half+.47,hall+crown-.13,-.24,w*.57,.122,.156,-.18);
      bar(rust,-half+.55,hall+crown*.64,-.26,w*.48,.074,.115,.66);
    }
    if(i%6===2){""")
# Replace the polish lake as a unit, after the ring and turf have been composed.
edit("const wetAt=(x,z)=>basinRadius(x,z)<1;","const wetAt=(x,z)=>basinRadius(x,z)<1.46 && floorAt(x,z)<0;")
span('function floorAt(x,z){','function canTurn(){','''function floorAt(x,z){
  const radius=basinRadius(x,z);
  const floor=-.38+.54*T.MathUtils.smoothstep(radius,1.40,1.52);
  const island=Math.hypot(x/1.25,(z+9.04)/.65);
  return Math.max(floor,.14-.58*T.MathUtils.smoothstep(island,.61,1.15));
}
''')
span('const waveField =','const MAX_DROPS=',piece('lake'))
edit('const cutAtWater=',piece('door-island')+piece('door-light')+'buildDoorFooting();\nlightThreshold();\nconst cutAtWater=')
edit('const eye=new T.Vector3(0,1.62,.77);','const eye=new T.Vector3(0,.78,-1.15);')
edit('let yaw=0,pitch=-.054','let yaw=0,pitch=Math.atan2(1.24,7.89)')
span('  const {center,out,tangent}=collapseView;', '  enterCourtyard();', '''  eye.set(3.5,1.28,COURT.cz+COURT.waterZ*1.32);
  yaw=Math.atan2(eye.x,eye.z-COURT.cz);pitch=-.04;
''')
edit('  eye.y+=Math.min(dt*9,1)*(target-eye.y);','  if(playing)eye.y+=Math.min(dt*9,1)*(target-eye.y);')
if 'function updateMeadow(' in script:
    edit('  camera.updateMatrixWorld();','  camera.updateMatrixWorld();\n  updateMeadow(camera);')
# The remake retains the baked door only; the new arcade supplies the entire enclosing wall.
edit('for(const m of objects){','for(const m of objects){\n  if(m.kind!=="01")continue;')
span('function boundary(x0,x1,y,w){','function closeToSegment(', 'const feet=[];\n')
span('buildRing();\nbuildMeadow();','plantHorizon();',piece('arcade')+piece('dome-ribs')+'buildArcadedRing();\nbuildDomeRibs();\nbuildMeadow();\n')
edit('plantHorizon();\ndrapeVines();','plantHorizon();')
edit('  camera.updateMatrixWorld();','  applyCapturePose();\n  camera.updateMatrixWorld();')
edit('  elapsed+=dt;','  elapsed=captureClock===null?elapsed+dt:captureClock;')
edit("setCourtyardLighting(new URLSearchParams",piece('capture-controls')+"setCourtyardLighting(new URLSearchParams")
edit("if(matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock)", "if(!captureMode && matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock)")
# The procedural ring supersedes the old wing, service bay and collapse.
span('function buildRing(){','for(const m of objects){','')
span('function buildCollapse(', '// The apron starts under the meadow.', '')
span('function drapeVines(){', 'addCourtyardGround();', '')
span('// Use the same arc as the Blender export', 'const segments=', '')
edit('function resize(){',piece('grade')+'function resize(){')
edit('  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);','  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);\n  resizeGrade();')
edit('  renderer.render(scene,camera);','  renderGraded();')
edit('buildArcadedRing();',piece('roof-growth')+'buildArcadedRing();\nplantArcadeLedges();')
(stage/'walk.mjs').write_text(script,encoding='utf-8')

template=(prior/'template.html').read_text(encoding='utf-8-sig')
import re
template,n=re.subn(r'(<button id="enter"[^>]*>[^<]+</button>)',
    r'\1<button id="meadowEntry" type="button" disabled>Start at the arcade</button>',template)
assert n==1
template=template.replace('<button id="sound"', '<button id="timeMode" type="button" aria-label="Midnight lighting" aria-pressed="false">Daytime</button>\n<button id="sound"')
template=template.replace('E to turn knob', 'T to change light \u00b7 E to turn knob')
template=template.replace('</style>', '''#timeMode{position:fixed;left:max(14px,env(safe-area-inset-left));top:max(14px,env(safe-area-inset-top));z-index:2}
#meadowEntry{display:block;margin:.65rem auto 0;background:#e9f2ef;color:#204247;border:1px solid #aec6c1}
</style>''')
template=template.replace('WASD to walk', 'WASD to walk 路 Shift to move faster')
(stage/'template.html').write_text(template,encoding='utf-8')
subprocess.run([sys.executable,str(stage/'pack.py'),str(stage),sys.argv[1]],check=True)

