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
  function masonryFace(a,b,c,tint,outward) {
    const ab=v(...b).sub(v(...a)), ac=v(...c).sub(v(...a));
    if(ab.cross(ac).dot(outward)<0) [b,c]=[c,b];
    masonryPositions.push(...a,...b,...c);
    const tone=tint.clone().multiplyScalar(.94+.09*random());
    for(let j=0;j<3;j++) masonryColors.push(tone.r,tone.g,tone.b);
  }
  function quad(a,b,c,d,tint,outward){
    masonryFace(a,b,c,tint,outward);
    masonryFace(a,c,d,tint,outward);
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
      if(a[1][1]<b[1][1] && sign*(a[1][0]-b[1][0])>.2) ledges.push(a[2]);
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
  function fragment(x,z,base,height,outline,slopeX,slopeZ) {
    const crown=[x,base+height,z];
    const rings=outline.map(([dx,dz])=>{
      const y=crown[1]+slopeX*dx+slopeZ*dz;
      const bevel=.78+random()*.16;
      return [[x+dx*bevel,y+.022*random(),z+dz*bevel],
        [x+dx,y-.035-random()*.051,z+dz],
        [x+dx*(.78+random()*.19),Math.max(-.04,y-height),z+dz*(.78+random()*.19)]];
    });
    rings.forEach(([top,edge,foot],i)=>{
      const [nextTop,nextEdge,nextFoot]=rings[(i+1)%rings.length];
      const normal=v(edge[0]+nextEdge[0]-2*x,0,edge[2]+nextEdge[2]-2*z);
      masonryFace(crown,top,nextTop,plasterTint,up);
      quad(top,edge,nextEdge,nextTop,chippedTint,normal);
      quad(edge,foot,nextFoot,nextEdge,coreTint,normal);
    });
  }
  fragment(left+1.22,-.02,.01,.43,[[-1.1,-.17],[.69,-.24],[1.18,.00],[.86,.28],[-1,.29]],-.11,0);
  fragment(right-1.03,.08,0,.34,[[-.93,-.23],[.96,-.22],[.96,.21],[-.65,.24]],.16,0);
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

  fragment(-.31,-1.32,.06,.28,[[-.96,-.10],[-.55,-.49],[.19,-.41],[.83,.01],[.48,.37],[-.47,.36]],.12,-.32);
  fragment(.65,-.94,0,.38,[[-.56,-.24],[.12,-.39],[.83,-.12],[.63,.33],[-.27,.39]],-.21,.12);
  fragment(.74,-1.90,0,.20,[[-.37,-.28],[.28,-.17],[.71,.12],[.14,.28],[-.53,.11]],-.09,.23);
  fragment(-1.26,-2.24,0,.15,[[-.39,-.18],[.34,-.11],[.48,.09],[-.02,.27],[-.43,.08]],.14,-.09);
  const masonry=new T.BufferGeometry();
  masonry.setAttribute('position',new T.Float32BufferAttribute(masonryPositions,3));
  masonry.setAttribute('color',new T.Float32BufferAttribute(masonryColors,3));
  masonry.computeVertexNormals();
  const concrete=finish(new T.MeshStandardMaterial({vertexColors:true,roughness:.94}),'plaster');
  rigid(masonry,concrete,'Broken bearing walls and fallen slabs',0,0,0);
  const steel=new T.BufferGeometry();
  steel.setAttribute('position',new T.Float32BufferAttribute(barVertices,3));
  steel.setAttribute('normal',new T.Float32BufferAttribute(barNormals,3));
  rigid(steel,iron,'Bent reinforcing steel',0,0,0);
  const round=new T.CylinderGeometry(1,1,1,8);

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

