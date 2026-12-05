function buildCollapse({center, tangent, out, width, hall, depth}) {
  const random = gardenRandom(126973);
  const stone = finish(surface(0xb7bb9e, .88), 'plaster');
  const fracture = finish(surface(0xa29c82, .94), 'plaster');
  const footing = finish(surface(0x8d8e75, .92), 'plaster');
  const iron = finish(surface(0x81694b, .83, .23), 'iron');
  const sash = finish(surface(0x575f50, .71, .21), 'iron');
  const glassMat=new T.MeshPhongMaterial({
    color:0x425451, specular:0xf7e4c3, shininess:95, side:T.DoubleSide,
    combine:T.MixOperation, reflectivity:.52, transparent:true, depthWrite:false, forceSinglePass:true
  });

  // Thin glazing shows the grass below it face-on and catches more of the sky
  // at grazing angles. Keep a little body color for dirt on the cut surfaces.
  glassMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_fragment>', `
      float grazing=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      specularStrength*=mix(.38,1.,grazing*grazing);
      diffuseColor.a=mix(.38,.93,grazing);
      #include <envmap_fragment>`);
  };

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
  // A continuous plaster skin splits around a recessed, faceted aggregate core.
  // Each course has a different break at the front, middle and back of the wall.
  const masonryPositions=[], masonryColors=[];
  const plasterTint=new T.Color(0xbcb8a4), coreTint=new T.Color(0x887a65);
  const chippedTint=new T.Color(0xa5987c);
  function masonryFace(a,b,c,tint,outward,shade=random) {
    const ab=v(...b).sub(v(...a)), ac=v(...c).sub(v(...a));
    if(ab.cross(ac).dot(outward)<0) [b,c]=[c,b];
    masonryPositions.push(...a,...b,...c);
    const tone=tint.clone().multiplyScalar(.94+.09*shade());
    for(let j=0;j<3;j++) masonryColors.push(tone.r,tone.g,tone.b);
  }
  function quad(a,b,c,d,tint,outward,shade=random){
    masonryFace(a,b,c,tint,outward,shade);
    masonryFace(a,c,d,tint,outward,shade);
  }
  const front=v(0,0,-1), back=v(0,0,1), up=v(0,1,0);
  const ledges=[];
  function tornPier(origin,sign,z,profile) {
    const inward=v(sign,0,0);
    const rows=profile.map(([y,reach])=>{
      const lip=origin+sign*reach;
      return [[origin,y,z],[lip,y,z-.035*random()],
        [lip+sign*(random()*.38-.15),y+.07*random(),z+.14+random()*.20],
        [lip+sign*(random()*.53-.23),y,z+.48],[origin,y,z+.48]];
    });
    for(let j=0;j<rows.length-1;j++) {
      const a=rows[j], b=rows[j+1];
      quad(a[0],a[1],b[1],b[0],plasterTint,front);
      quad(a[1],a[2],b[2],b[1],chippedTint,inward);
      quad(a[2],a[3],b[3],b[2],coreTint,inward);
      quad(a[3],a[4],b[4],b[3],plasterTint,back);
      quad(a[4],a[0],b[0],b[4],plasterTint,inward.clone().negate());
      if(sign*(a[1][0]-b[1][0])>.2){
        const seat=v(...a[2]).lerp(v(...b[2]),.32);
        seat.x-=sign*.024;
        ledges.push(seat.toArray());
      }
    }
    const cap=rows[rows.length-1];
    masonryFace(cap[0],cap[1],cap[2],chippedTint,up);
    quad(cap[0],cap[2],cap[3],cap[4],coreTint,up);
  }
  tornPier(left,1,-.16,[[0,1.72],[.46,1.48],[.71,1.52],[.87,1.14],
    [1.42,.95],[1.64,1.12],[1.83,.57],[2.26,.49],[2.39,.71],[2.56,.59],
    [2.69,1.09],[2.94,1.21],[3.08,1.64],[3.33,1.48],[hall-.23,1.91],[hall,2.08]]);
  tornPier(right,-1,-.16,[[0,1.08],[.59,.96],[.74,.72],[1.1,.78],[1.5,.37],
    [1.63,.56],[1.98,.5],[2.17,.93],[2.53,.85],[2.72,1.14],[3.09,1.26],
    [3.21,1.7],[hall-.29,1.64],[hall,1.42]]);
  tornPier(left,1,depth-.36,[[0,1.81],[.71,1.62],[1.17,1.25],[1.32,1.41],
    [2.03,.71],[2.25,.86],[2.57,.41],[3.04,.48],[hall,.29]]);
  tornPier(right,-1,depth-.36,[[0,1.72],[.49,1.41],[.94,1.34],[1.11,1.51],
    [1.58,1.18],[2.21,.88],[2.34,1.06],[3.07,.84],[hall-.38,.95],[hall,.51]]);

  // All slab vertices are in the bay's local frame. A chamfer of changing width
  // interrupts the pale top skin and reveals the darker, thicker fracture below.
  function fragment(x,z,base,height,outline,slopeX,slopeZ,chipIndex=-1) {
    const crown=[x,base+height,z];
    const rings=outline.map(([dx,dz])=>{
      const y=crown[1]+slopeX*dx+slopeZ*dz;
      const bevel=.78+random()*.16;
      return [[x+dx*bevel,y+.022*random(),z+dz*bevel],
        [x+dx,y-.035-random()*.051,z+dz],
        [x+dx*(.78+random()*.19),Math.max(-.04,y-height),z+dz*(.78+random()*.19)]];
    });
    // Cut back the outer skin on either side of a chipped corner. The extra
    // facets have their own seed so a local edit keeps the debris field intact.
    const chipNoise=gardenRandom(6543);
    const cutFaces=new Set();
    if(chipIndex>=0){
      const corner=rings[chipIndex];
      const split=(neighbor,t)=>corner.map((p,i)=>v(...p).lerp(v(...neighbor[i]),t).toArray());
      const before=split(rings[(chipIndex+rings.length-1)%rings.length],.39);
      const after=split(rings[(chipIndex+1)%rings.length],.40);
      for(const [i,inset] of [.67,.81,.97].entries()){
        const p=corner[i];
        p[0]=x+(p[0]-x)*inset;p[2]=z+(p[2]-z)*inset;
      }
      corner[0][1]-=.115;corner[1][1]-=.09;
      rings.splice(chipIndex,1,before,corner,after);
      cutFaces.add(before);cutFaces.add(corner);
    }
    rings.forEach((row,i)=>{
      const [top,edge,foot]=row;
      const [nextTop,nextEdge,nextFoot]=rings[(i+1)%rings.length];
      const normal=v(edge[0]+nextEdge[0]-2*x,0,edge[2]+nextEdge[2]-2*z);
      const chipped=cutFaces.has(row);
      const shade=chipped?chipNoise:random;
      masonryFace(crown,top,nextTop,plasterTint,up,shade);
      quad(top,edge,nextEdge,nextTop,chipped?coreTint:chippedTint,normal,shade);
      quad(edge,foot,nextFoot,nextEdge,coreTint,normal,shade);
      masonryFace([x,base,z],foot,nextFoot,coreTint,v(0,-1,0),shade);
      if(chipped){
        // Small stones protrude from the actual cut face, following its tilt.
        const side=v(...nextEdge).sub(v(...edge)).normalize();
        const rise=v(...edge).sub(v(...foot)).normalize();
        const outward=side.clone().cross(rise).normalize();
        if(outward.dot(normal)<0) outward.negate();
        for(let j=0;j<14;j++){
          const t=.10+chipNoise()*.8;
          const basePoint=v(...foot).lerp(v(...nextFoot),t);
          const c=basePoint.lerp(v(...edge).lerp(v(...nextEdge),t),.15+.64*chipNoise());
          const r=.009+.012*chipNoise();
          const tip=c.clone().addScaledVector(outward,r*.64).toArray();
          const l=c.clone().addScaledVector(side,-r).toArray();
          const h=c.clone().addScaledVector(rise,r*.86).toArray();
          const rightPoint=c.clone().addScaledVector(side,r*1.35).toArray();
          const low=c.clone().addScaledVector(rise,-r*.82).toArray();
          const grain=j%3===0?plasterTint:chippedTint;
          for(const [a,b] of [[l,h],[h,rightPoint],[rightPoint,low],[low,l]])
            masonryFace(a,b,tip,grain,outward,chipNoise);
        }
      }
    });
  }
  const concrete=finish(new T.MeshStandardMaterial({vertexColors:true,roughness:.94}),'plaster');
  function finishMasonry(name){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(masonryPositions,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(masonryColors,3));
    geometry.computeVertexNormals();
    rigid(geometry,concrete,name,0,0,0);
    masonryPositions.length=0;masonryColors.length=0;
  }
  fragment(left+1.22,-.02,.01,.43,[[-1.1,-.17],[.69,-.24],[1.18,.00],[.86,.28],[-1,.29]],-.11,0);
  fragment(right-1.03,.08,0,.34,[[-.93,-.23],[.96,-.22],[.96,.21],[-.65,.24]],.16,0);
  bound(left+.18,.08,left+1.24,.10,.45);
  bound(right-.18,.08,right-.79,.10,.42);
  bound(left+.22,depth-.10,left+1.34,depth-.10,.46);
  bound(right-.22,depth-.10,right-1.24,depth-.10,.46);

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

  const glassP=[];
  function pane(points){
    // Even concave fragments of the hanging window must retain their cut edges.
    const flat=points.map(([x,y])=>new T.Vector2(x,y));
    for(const face of T.ShapeUtils.triangulateShape(flat,[]))
      for(const index of face) glassP.push(...points[index]);
  }
  pane([[left+.64,.61,-.294],[left+1.51,.61,-.31],[left+1.29,.80,-.31],
    [left+1.14,.75,-.30],[left+1.01,1.17,-.30],[left+.68,1.45,-.294]]);
  pane([[left+.72,1.62,-.26],[left+.62,2.51,-.28],[left+1.24,2.32,-.42],
    [left+1.01,2.09,-.34],[left+1.11,1.91,-.33]]);
  pane([[right-.76,.61,-.30],[right-1.49,.61,-.34],[right-1.31,.92,-.33],
    [right-1.15,.82,-.32],[right-.98,1.26,-.31],[right-.68,1.18,-.30]]);
  pane([[right-.65,2.54,-.29],[right-1.33,2.49,-.38],[right-1.49,2.28,-.42],
    [right-1.15,2.32,-.34],[right-1.12,2.02,-.32],[right-.69,1.82,-.28]]);

  // Bent steel follows a few shared reinforcement courses. Each run has its
  // own tear length and deflects in depth as well as under gravity.
  const barVertices=[], barNormals=[];
  function rebar(points,radius) {
    const path=new T.CatmullRomCurve3(points.map(p=>v(...p)));
    const tube=new T.TubeGeometry(path,(points.length-1)*4,radius,6,false).toNonIndexed();
    barVertices.push(...tube.attributes.position.array);
    barNormals.push(...tube.attributes.normal.array);
    tube.dispose();
  }
  rebar([[left+1.1,3.11,.02],[left+1.9,3.08,.02],[left+2.27,2.93,-.04],[left+2.46,2.61,-.22],[left+2.52,2.48,-.40]],.020);
  rebar([[left+.61,2.65,.16],[left+1.24,2.68,.17],[left+1.58,2.73,.25]],.017);
  rebar([[left+.75,.91,.02],[left+1.69,.89,.01],[left+2.03,.74,-.19],[left+2.13,.43,-.35]],.018);
  rebar([[right-.91,2.58,.22],[right-1.51,2.53,.21],[right-1.86,2.31,.43]],.020);
  rebar([[right-1.43,3.28,.02],[right-2.09,3.26,.00],[right-2.35,3.1,-.17],[right-2.63,3.09,-.33]],.023);
  rebar([[right-1.18,3.47,.22],[right-1.81,3.5,.24],[right-1.97,3.49,.36]],.018);
  rebar([[-.75,.21,-1.28],[-1.07,.24,-1.44],[-1.25,.14,-1.68],[-1.46,.05,-1.78]],.019);

  // Keep individual bounds for the fallen pieces so the shared lighting
  // system can place contact shadows beneath each slab.
  finishMasonry('Torn bearing walls and window sills');
  fragment(-.31,-1.32,.06,.28,[[-.96,-.10],[-.55,-.49],[.19,-.41],[.83,.01],[.48,.37],[-.47,.36]],.12,-.32,2);
  // A single wedge bears the high edge; its wider foot is embedded in the turf.
  piece(angularStone,fracture,.17,.096,-1.55,.53,.22,.40,.12,-.34,.15);
  finishMasonry('Fallen slab');
  fragment(.65,-.94,0,.38,[[-.56,-.24],[.12,-.39],[.83,-.12],[.63,.33],[-.27,.39]],-.21,.12);
  finishMasonry('Fallen slab');
  fragment(.74,-1.90,0,.20,[[-.37,-.28],[.28,-.17],[.71,.12],[.14,.28],[-.53,.11]],-.09,.23);
  finishMasonry('Fallen slab');
  fragment(-1.26,-2.24,0,.15,[[-.39,-.18],[.34,-.11],[.48,.09],[-.02,.27],[-.43,.08]],.14,-.09);
  finishMasonry('Fallen slab');
  const steel=new T.BufferGeometry();
  steel.setAttribute('position',new T.Float32BufferAttribute(barVertices,3));
  steel.setAttribute('normal',new T.Float32BufferAttribute(barNormals,3));
  rigid(steel,iron,'Bent reinforcing steel',0,0,0);
  const round=new T.CylinderGeometry(1,1,1,8);

  // Rolled steel is thin at the opening. Dent both skins together and tear
  // the lip back along part of its circumference, leaving a dark hollow bore.
  const tubeProfile=[[.85,-.50],[1.03,-.50],[1.04,-.477],[.96,-.465],
    [.96,.47],[1.025,.479],[1.02,.50],[.85,.50],[.85,-.50]];
  const tube=new T.LatheGeometry(tubeProfile.map(([r,y])=>new T.Vector2(r,y)),32);
  const tubePos=tube.attributes.position;
  for(let i=0;i<tubePos.count;i++){
    const x=tubePos.getX(i), y=tubePos.getY(i), z=tubePos.getZ(i);
    const a=Math.atan2(z,x);
    const dent=1-.11*Math.pow(Math.max(0,Math.cos(a-.7)),8)+.021*Math.sin(5*a+.3);
    const notch=Math.pow(Math.max(0,Math.cos(a+1.42)),17);
    tubePos.setXYZ(i,x*dent,y*(1-.10*notch)+.008*Math.sin(3*a+.7),z*dent);
  }
  tube.computeVertexNormals();
  // Oxide covers the barrel, but a thin strip of exposed metal can still
  // reflect the sky along the battered lip and intermittent scratches.
  const drainMaterial=new T.MeshPhongMaterial({color:0x8e573d,specular:0xb5a391,
    shininess:48,combine:T.MixOperation,reflectivity:.48});
  drainMaterial.onBeforeCompile=shader=>{
    shader.uniforms.rustNoise={value:wearMap};
    shader.vertexShader='varying vec3 pipeP;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\npipeP=position;');
    shader.fragmentShader='uniform sampler2D rustNoise;varying vec3 pipeP;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 cylindrical=vec2(atan(pipeP.z,pipeP.x)/6.2831853+.5,pipeP.y);
        vec3 pit=texture2D(rustNoise,cylindrical*vec2(2.,1.7)).rgb;
        float rim=smoothstep(.469,.496,abs(pipeP.y));
        float metal=clamp(rim*(.36+.64*pit.g)+.36*smoothstep(.80,.94,pit.g),0.,1.);
        diffuseColor.rgb=mix(diffuseColor.rgb*(.49+.89*pit.r),vec3(.25,.24,.20),metal);`)
      .replace('#include <specularmap_fragment>',`#include <specularmap_fragment>
        specularStrength*=.05+.95*metal;`);
  };
  const pipeA=[-.79,.059,-4.96], pipeB=[.60,.002,-3.86];
  rod(pipeA,pipeB,.127,tube,drainMaterial,'Half-buried hollow storm drain');
  const clampA=v(...pipeA).lerp(v(...pipeB),.22);
  const clampB=clampA.clone().lerp(v(...pipeB),.052);
  rod(clampA.toArray(),clampB.toArray(),.132,tube,sash,'Oxidized drain clamp');
  rod([1.55,.048,-4.54],[1.82,.018,-5.21],.042,tube,iron,'Broken service pipe');
  rod([1.55,.048,-4.54],[1.84,.028,-4.35],.039,tube,iron,'Bent service elbow');
  rod([-.98,.052,-3.51],[-1.91,.066,-2.61],.023,round,sash,'Fallen glazing bar');

  // Settled mortar fades into the turf at the outer edge of each deposit.
  const dustCanvas=document.createElement('canvas');
  dustCanvas.width=dustCanvas.height=64;
  const ctx=dustCanvas.getContext('2d');
  const dust=ctx.createRadialGradient(32,32,2,32,32,31);
  dust.addColorStop(0,'rgba(255,255,255,.79)');
  dust.addColorStop(.52,'rgba(255,255,255,.46)');
  dust.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=dust;ctx.fillRect(0,0,64,64);
  const powder=new T.MeshLambertMaterial({color:0xb7a68b,map:new T.CanvasTexture(dustCanvas),
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const deposit=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  for(const [x,z,sx,sz] of [[left+.72,-.34,2.6,1.1],[right-.8,-.39,2,1.3],
    [-.32,-1.58,2.1,1.6],[-1.23,-2.25,1.2,.76],[.66,-1.95,1.23,.81]]){
    piece(deposit,powder,x,.016,z,sx,1,sz,0,random()*.75,0);
  }

  const moss=surface(0x56643c,.99);
  const mossStone=new T.IcosahedronGeometry(1,0);
  for(const [x,y,z] of [...ledges,[left+.63,.13,-.12],[right-.44,.12,-.12],
    [-1.25,.08,-2.31],[.67,.12,-1.90],[.54,.042,-3.93]]){
    for(let i=0;i<8;i++){
      const w=.036+.058*random();
      piece(mossStone,moss,x+(random()-.5)*.075,y-.012+random()*.012,z+(random()-.5)*.055,
        w*(1+random()),w*.47,w,random()*.4,random()*6,random()*.4);
    }
  }

  const plantP=[], plantC=[];
  function foliageTriangle(a,b,c,root,tip) {
    plantP.push(...a,...b,...c);
    for(const color of [root,root,tip]) plantC.push(color.r,color.g,color.b);
  }
  const dryColors=[0x825933,0xa47440,0x9a803f,0x6d6240,0xa08b5e].map(c=>new T.Color(c));
  // Fold the leaf at the midrib so directional light picks out one side.
  for(const [cx,cz,r,n] of [[left+1,-.52,.66,24],[right-.79,-.54,.69,29],
    [-.74,-1.65,.80,24],[-1.29,-2.24,.63,16],[.13,-4.32,.65,17]]){
    for(let i=0;i<n;i++){
      const a=random()*Math.PI*2,dist=Math.sqrt(random())*r;
      const x=cx+Math.sin(a)*dist,z=cz+Math.cos(a)*dist*.67;
      const turn=random()*Math.PI*2, dx=Math.cos(turn),dz=Math.sin(turn);
      const len=.046+.064*random(), w=len*(.21+.18*random()), y=.018;
      const root=[x-dx*len*.5,y,z-dz*len*.5], tip=[x+dx*len*.58,y+.009,z+dz*len*.58];
      const l=[x-dz*w,y+.009,z+dx*w],rr=[x+dz*w,y+.006,z-dx*w],mid=[x,y+.014,z];
      const hue=dryColors[i%dryColors.length],light=hue.clone().multiplyScalar(1.18);
      foliageTriangle(root,l,mid,hue,light);foliageTriangle(l,tip,mid,hue,light);
      foliageTriangle(root,mid,rr,hue,hue);foliageTriangle(mid,tip,rr,hue,hue);
    }
  }

  const rootGreen=new T.Color(0x526039), tips=[0x98a15a,0xb4b26b,0x83954f].map(c=>new T.Color(c));
  const axis=v(...pipeB).sub(v(...pipeA)).setY(0).normalize(), side=v(-axis.z,0,axis.x);
  for(let i=0;i<23;i++){
    const t=.16+.82*random(), flank=random()<.5?-1:1;
    const foot=v(...pipeA).lerp(v(...pipeB),t).addScaledVector(side,flank*(.11+.05*random()));
    for(let j=0;j<5;j++){
      const x=foot.x+(random()-.5)*.09, z=foot.z+(random()-.5)*.09;
      const w=.004+.008*random(),h=.09+.12*random(),arch=.06+.10*random();
      const rootL=[x-axis.x*w,.014,z-axis.z*w],rootR=[x+axis.x*w,.014,z+axis.z*w];
      const midX=x-side.x*flank*arch*.35,midZ=z-side.z*flank*arch*.35;
      const midL=[midX-axis.x*w*.56,h*.80,midZ-axis.z*w*.56];
      const midR=[midX+axis.x*w*.56,h*.80,midZ+axis.z*w*.56];
      const tip=[x-side.x*flank*arch,h,z-side.z*flank*arch];
      const col=tips[j%tips.length];
      foliageTriangle(rootL,rootR,midR,rootGreen,col);
      foliageTriangle(rootL,midR,midL,rootGreen,col);
      foliageTriangle(midL,midR,tip,col,col);
    }
  }
  const vegetation=new T.BufferGeometry();
  vegetation.setAttribute('position',new T.Float32BufferAttribute(plantP,3));
  vegetation.setAttribute('color',new T.Float32BufferAttribute(plantC,3));
  vegetation.computeVertexNormals();
  const plantMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  rigid(vegetation,plantMat,'Leaves caught in the rubble and grass over the pipe',0,0,0).castShadow=false;

  // The biggest masonry remains beneath the opening. Pebbles and glass taper toward the path.
  for(let i=0;i<91;i++) {
    const a=(random()-.5)*Math.PI*.92;
    const run=Math.pow(random(),1.72)*6.8;
    const x=(random()-.5)*2.25 + Math.sin(a)*run*.72;
    const z=.18-Math.cos(a)*run;
    const size=.105+(1-run/8)*Math.pow(random(),2.1)*.56;
    const y=.012+size*.115;
    const mat=i%7===0?footing:(i%3===0?stone:fracture);
    piece(i%11===0?cube:angularStone,mat,x,y,z,size,size*(.44+random()*.33),size*(.63+random()*.6),
      random()*.73,random()*Math.PI*2,random()*.73);
  }
  const clusters=[
    [-.71,-1.04,.76,28],[.8,-1.31,.52,19],[-1.44,-2.63,.58,24],
    [.47,-3.80,.64,31],[1.44,-5.08,.32,16]
  ];
  const glintP=[],glintN=[];
  for(const [cx,cz,r,count] of clusters)for(let i=0;i<count;i++){
    const a=random()*Math.PI*2, b=random()*Math.PI*2, dist=Math.sqrt(random())*r;
    const x=cx+Math.cos(a)*dist,z=cz+Math.sin(a)*dist*.82;
    const length=i<4?.12+random()*.12:.037+random()*.082;
    const wide=length*(.22+random()*.4);
    const dx=Math.cos(b)*length,dz=Math.sin(b)*length;
    const sx=-Math.sin(b)*wide,sz=Math.cos(b)*wide;
    // One edge touches the dirt. Most pieces lie flat, a few are wedged on end.
    const lift=wide*(.2+random()*(i%4===0?2.4:.8));
    const heel=[x-dx*.60,.019,z-dz*.60],cut=[x+sx*.81,.019+lift,z+sz*.81];
    const tip=[x+dx,.022+lift*.52,z+dz],corner=[x-sx*.49,.020,z-sz*.49];
    glassP.push(...heel,...cut,...tip,...heel,...tip,...corner);
    if(i<15){
      const normal=v(...cut).sub(v(...heel)).cross(v(...tip).sub(v(...heel))).normalize();
      if(normal.y<0) normal.negate();
      glintP.push(...cut);glintN.push(...normal.toArray());
    }
  }
  const glassGeo=new T.BufferGeometry();
  glassGeo.setAttribute('position',new T.Float32BufferAttribute(glassP,3));
  glassGeo.computeVertexNormals();
  const shards=rigid(glassGeo,glassMat,'Shattered glazing and scattered glass',0,0,0);
  shards.castShadow=false;

  const glints=new T.BufferGeometry();
  glints.setAttribute('position',new T.Float32BufferAttribute(glintP,3));
  glints.setAttribute('facetNormal',new T.Float32BufferAttribute(glintN,3));
  const sparkle=new T.ShaderMaterial({
    uniforms:{
      keyDirection:{value:sun.position.clone().sub(sun.target.position).normalize()},
      glintColor:{value:new T.Color(0xffe8c6)}
    },
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec3 facetNormal;uniform vec3 keyDirection;varying float strength;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vec3 n=normalize(mat3(modelMatrix)*facetNormal);
        vec3 halfVec=normalize(keyDirection+normalize(cameraPosition-world.xyz));
        strength=smoothstep(.944,.978,dot(n,halfVec))*smoothstep(.02,.26,dot(n,keyDirection));
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gl_PointSize=clamp(23./max(1.,-eye.z),1.,7.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`varying float strength;uniform vec3 glintColor;
      void main(){
        vec2 p=abs(gl_PointCoord*2.-1.);
        float star=pow(max(0.,1.-min(p.x*5.+p.y,p.y*5.+p.x)),1.6);
        gl_FragColor=vec4(glintColor,star*strength*.9);
        #include <colorspace_fragment>
      }`
  });
  const glintPoints=new T.Points(glints,sparkle);
  glintPoints.renderOrder=2;group.add(glintPoints);

  // A sky-only cubemap is six dome draws per lighting change. Reuse the target
  // and defer capture until the current render pass has finished.
  const probeScene=new T.Scene();
  const earthMaterial=new T.MeshBasicMaterial({color:0x424c37,fog:false});
  const earth=new T.Mesh(new T.PlaneGeometry(990,990),earthMaterial);
  earth.rotation.x=-Math.PI/2;earth.position.y=-1;probeScene.add(earth);
  const cubeTarget=new T.WebGLCubeRenderTarget(128,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const probe=new T.CubeCamera(.1,1000,cubeTarget);
  let reflectionPending=true;
  function applyLighting({mode,direction}){
    const midnight=mode==='midnight';
    sparkle.uniforms.keyDirection.value.copy(direction);
    sparkle.uniforms.glintColor.value.set(midnight?0x829fc0:0xffe8c6);
    glassMat.specular.set(midnight?0xaec9f2:0xf7e4c3);
    earthMaterial.color.set(midnight?0x0d1921:0x424c37);
    reflectionPending=true;
  }
  window.addEventListener('courtyard-lighting',event=>applyLighting(event.detail));
  if(window.courtyardLighting) applyLighting(window.courtyardLighting);
  shards.onBeforeRender=()=>{
    if(!reflectionPending) return;
    reflectionPending=false;
    queueMicrotask(()=>{
      const dome=(window.courtyardLighting?.sky ?? sky).clone();
      dome.position.set(0,0,0);probeScene.add(dome);
      probe.update(renderer,probeScene);
      probeScene.remove(dome);
      for(const material of [glassMat,drainMaterial]){
        if(!material.envMap){material.envMap=cubeTarget.texture;material.needsUpdate=true;}
      }
    });
  };
  for(const [geometry,byMat] of pools)for(const [material,matrices] of byMat){
    const mesh=new T.InstancedMesh(geometry,material,matrices.length);
    matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
    mesh.name='Collapsed arcade masonry and fittings';
    mesh.castShadow=material!==powder;mesh.receiveShadow=true;
    group.add(mesh);
  }
}

