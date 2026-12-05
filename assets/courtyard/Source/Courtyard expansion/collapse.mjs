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

