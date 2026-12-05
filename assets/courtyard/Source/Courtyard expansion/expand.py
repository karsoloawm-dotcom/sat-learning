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

span('const COURT=','function annulus(',piece('layout')+piece('shoreline'))
edit('const steps=96, p=[],f=[];', 'const steps=384, p=[],f=[];')
span('function addCourtyardGround(){','function buildRing(){','''function addCourtyardGround(){
  const bank=surface(dryTint),edge=surface(0x898b64);
  for(const m of [bank,edge]){m.side=T.DoubleSide;finish(m,'plaster');}
  const bed=box('Flood bed and outer earth',0,-.90,COURT.cz,357,.46,302,bank);
  bed.castShadow=false;
  buildShoreline();
  annulus('Earth under meadow',COURT.waterX,COURT.waterZ,1.017,2.08,.164,.164,bank);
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
edit('groupFor(m).push(proxy.matrix.clone());','groupFor(m,Math.floor(i/12)).push(proxy.matrix.clone());')
edit('for(const [m,items] of pools){','for(const mats of pools.values())for(const [m,items] of mats){')
edit("    const o=box('Rear connecting wall',m.x,m.y,m.z,length,3.36,.46,stone);","    const o=box('Rear connecting wall',m.x,m.y,m.z,length,3.36,.46,stone);northWing.add(o);")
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
edit("basinRadius(x,z)<1","shoreDistance(x,z)<0")
edit("return T.MathUtils.clamp((basinRadius(x,z)-1)/.073,0,1)*.164;",
     "return Math.max(0, bankHeight(shoreDistance(x,z)));")
span('function growBanks() {','function restoreServiceBay() {',piece('meadow')+piece('collapse'))
edit('growBanks();','buildMeadow();')
edit('r=33+row*10+random()*4;', 'r=1.50+row*.16+random()*.08;')
edit('const x=r*Math.cos(a),z=-9+r*Math.sin(a);','const x=r*COURT.waterX*Math.cos(a),z=COURT.cz+r*COURT.waterZ*Math.sin(a);')
edit('const h=5.9+row*1.7+2.0*Math.sin','const h=8.1+row*2.7+2.0*Math.sin')
edit('i<145;i++','i<265;i++')
edit('(i+random()*.77)/145','(i+random()*.77)/265')
edit('r=52+row*20+3*Math.sin(a*6);','r=1.78+row*.28+.055*Math.sin(a*6);')
edit('const x=Math.cos(a)*r,z=-10+Math.sin(a)*r;','const x=Math.cos(a)*r*COURT.waterX,z=COURT.cz+Math.sin(a)*r*COURT.waterZ;')
edit('new T.SphereGeometry(155,40,24)','new T.SphereGeometry(370,48,32)')
edit('new T.PerspectiveCamera(55,1,.055,230)','new T.PerspectiveCamera(55,1,.075,560)')
edit('scene.fog=new T.FogExp2(0xaed6db,.009);','scene.fog=new T.FogExp2(0xaed6db,.00385);')
edit('sun.position.set(-6.5,14,22);sun.target.position.set(-1,0,-12);','sun.position.set(-25,66,151);sun.target.position.set(1,0,-9);')
edit('left:-37,right:37,top:37,bottom:-35,near:1,far:107','left:-119,right:119,top:110,bottom:-112,near:5,far:340')
edit('sun.shadow.mapSize.set(3072,3072);','sun.shadow.mapSize.set(4096,4096);')
edit('sun.shadow.normalBias=.033','sun.shadow.normalBias=.055')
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
edit("entry.disabled=false;entry.textContent='Enter the courtyard';","$('meadowEntry').disabled=false;entry.disabled=false;entry.textContent='Enter the courtyard';")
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
edit("float depth=mix(.11,.69,1.-smoothstep(.66,1.,shore));",
     "float depth=mix(.11,1.54,1.-smoothstep(.43,1.,shore));")
edit("vec3 bed=texture2D(bedMap,bottom*.215).rgb;", """vec3 bed=texture2D(bedMap,bottom*.215).rgb;
      vec2 sedimentUv=vec2(.037*bottom.x+.019*bottom.y,.017*bottom.x-.028*bottom.y);
      vec3 sediment=texture2D(bedMap,sedimentUv).rgb;
      bed=mix(bed,sediment*.53+vec3(.066,.073,.041),smoothstep(.41,1.25,depth));""")
edit("vec3(2.26,.83,.65)", "vec3(2.26,1.21,1.06)")
if 'function updateMeadow(' in script:
    edit('  camera.updateMatrixWorld();','  camera.updateMatrixWorld();\n  updateMeadow(camera);')
(stage/'walk.mjs').write_text(script,encoding='utf-8')

template=(prior/'template.html').read_text(encoding='utf-8-sig')
import re
template,n=re.subn(r'(<button id="enter"[^>]*>[^<]+</button>)',
    r'\1<button id="meadowEntry" type="button" disabled>Start at the meadow</button>',template)
assert n==1
template=template.replace('</style>', '''#meadowEntry{display:block;margin:.65rem auto 0;background:#e9f2ef;color:#204247;border:1px solid #aec6c1}
</style>''')
template=template.replace('WASD to walk', 'WASD to walk · Shift to move faster')
(stage/'template.html').write_text(template,encoding='utf-8')
subprocess.run([sys.executable,str(stage/'pack.py'),str(stage),sys.argv[1]],check=True)

