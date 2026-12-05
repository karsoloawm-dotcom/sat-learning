// Angles run clockwise from the north wing. Distances are metres along a basin radius.
function mudShelf(a) {
  const east=Math.cos(a-.95), southEast=Math.cos(a-2.17);
  const west=Math.cos(a-4.42), northWest=Math.cos(a-5.64);
  return Math.max(T.MathUtils.smoothstep(east,.88,.986),
    T.MathUtils.smoothstep(southEast,.95,.992),T.MathUtils.smoothstep(west,.90,.981),
    T.MathUtils.smoothstep(northWest,.94,.995));
}
function shoreScale(a) {
  return .906 + .042*Math.sin(3*a+.9) + .025*Math.cos(5*a+1.8)
    + .017*Math.sin(9*a-.8) + .009*Math.sin(16*a+.5) + .005*Math.cos(31*a)
    - .058*mudShelf(a);
}
function shoreDistance(x,z) {
  const dx=x-COURT.cx, dz=z-COURT.cz;
  const angle=Math.atan2(dx/COURT.waterX,-dz/COURT.waterZ);
  const scale=shoreScale(angle);
  return Math.hypot(dx,dz)-scale*Math.hypot(COURT.waterX*Math.sin(angle),COURT.waterZ*Math.cos(angle));
}
function bankHeight(d) {
  if(d<0) return Math.max(-.40,d*.15);
  return .164*Math.min(1,d/.95);
}

function buildShoreline() {
  const positions=[], colors=[], uvs=[], indices=[];
  const random=gardenRandom(84863), segments=512, color=new T.Color();
  const silt=new T.Color(0x403e32), wet=new T.Color(0x50493a);
  const moss=new T.Color(0x738047), turf=new T.Color(0x798647);
  const patches=[];
  for(let i=0;i<=segments;i++){
    const a=(i%segments)*Math.PI*2/segments;
    const dx=Math.sin(a)*COURT.waterX, dz=-Math.cos(a)*COURT.waterZ;
    const metres=Math.hypot(dx,dz), scale=shoreScale(a);
    const apron=(1.017-scale)*metres;
    const mud=mudShelf(a);
    const margin=.30+.18*(1+Math.sin(8*a+Math.sin(3*a)));
    const mudEdge=1.00+mud*Math.min(apron-1.2,2.9+.54*Math.sin(13*a));
    const rows=[-2.75,-.35,0,margin,.95,mudEdge,(mudEdge+apron)*.5,apron];
    for(let j=0;j<rows.length;j++){
      const d=rows[j], r=scale+d/metres;
      const x=COURT.cx+dx*r, z=COURT.cz+dz*r;
      const fleck=.5+.25*Math.sin(1.6*x+.79*z)+.25*Math.cos(.4*x-.62*z);
      color.copy(j<2?silt:j<4?wet:j<=5?moss:turf).multiplyScalar(.78+.30*fleck);
      if(j===4 || j===5)color.lerp(wet,mud*(.67+.17*fleck));
      if(j===6)color.lerp(moss,mud*.52);
      positions.push(x,bankHeight(d),z);
      colors.push(color.r,color.g,color.b);
      uvs.push(x,z);
      const k=i*rows.length+j;
      if(i<segments && j<rows.length-1) indices.push(k,k+rows.length,k+1,k+1,k+rows.length,k+rows.length+1);
    }
    // Reed colonies favor sheltered hollows and leave the south approach open.
    const shelter=Math.sin(5*a+.4)+.62*Math.cos(9*a-1)+.34*Math.sin(19*a);
    if(i<segments && shelter+mud*.44>.32 && Math.abs(a-3.05)>.19){
      const count=1+Math.floor(random()*(2+mud*4));
      for(let n=0;n<count;n++){
        const b=a+(random()-.5)*.034, d=-.68-mud*.82+random()*(1.22+mud*4.0);
        const sx=Math.sin(b)*COURT.waterX, sz=-Math.cos(b)*COURT.waterZ;
        const r=shoreScale(b)+d/Math.hypot(sx,sz);
        patches.push([COURT.cx+sx*r,bankHeight(d)-.015,COURT.cz+sz*r]);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const soil=new T.MeshLambertMaterial({vertexColors:true});
  soil.onBeforeCompile=shader=>{
    shader.uniforms.shoreGrain={value:wearMap};
    shader.vertexShader='varying vec2 bankUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbankUV=position.xz;');
    shader.fragmentShader='varying vec2 bankUV; uniform sampler2D shoreGrain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float grit=texture2D(shoreGrain,bankUV*.49).r;
      float moss=texture2D(shoreGrain,bankUV*.113+vec2(.38,.91)).g;
      diffuseColor.rgb*=.70+.47*grit+.25*moss;
    `);
  };
  const bank=new T.Mesh(geometry,soil);
  bank.name='Silt shelves and wet mud';
  bank.receiveShadow=true;
  scene.add(bank);
  plantReedBeds(patches,random);
}

function plantReedBeds(patches,random) {
  const p=[],c=[],ix=[];
  const root=new T.Color(0x464e2e), leaf=new T.Color(0x929853);
  const tip=new T.Color(0xc9b56d), seed=new T.Color(0x896d48);
  function strip(rows,shades,dx,dz){
    const start=p.length/3;
    rows.forEach(([x,y,z,width],i)=>{
      p.push(x-dz*width,y,z+dx*width,x+dz*width,y,z-dx*width);
      const shade=shades[i];
      c.push(shade.r,shade.g,shade.b,shade.r,shade.g,shade.b);
      const k=start+i*2;
      if(i)ix.push(k-2,k-1,k,k,k-1,k+1);
    });
  }
  for(let i=0;i<16;i++){
    const a=random()*Math.PI*2, dx=Math.cos(a), dz=Math.sin(a);
    const x=dx*random()*.25, z=dz*random()*.25;
    const height=.41+random()*.76, bend=.14+random()*.40;
    strip([[x,0,z,.009],[x+dx*.05,height*.4,z+dz*.05,.026],
      [x+dx*bend*.5,height*.8,z+dz*bend*.5,.016],[x+dx*bend,height,z+dz*bend,.001]],
      [root,leaf,leaf,tip],dx,dz);
    if(i%4===0){
      const h=height*1.35;
      strip([[x,0,z,.009],[x+.07,h-.19,z,.009],[x+.08,h-.16,z,.023],
        [x+.10,h-.02,z,.020],[x+.11,h,z,.002]],[root,leaf,seed,seed,tip],dx,dz);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(c,3));
  g.setIndex(ix);
  g.computeVertexNormals();
  const reeds=new T.InstancedMesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),patches.length);
  const plant=new T.Object3D();
  patches.forEach(([x,y,z],i)=>{
    plant.position.set(x,y,z);
    plant.rotation.y=random()*Math.PI*2;
    const size=.62+random()*.64;
    plant.scale.set(size,size*(.75+random()*.44),size);
    plant.updateMatrix();
    reeds.setMatrixAt(i,plant.matrix);
  });
  reeds.name='Shore reeds and seed heads';
  reeds.receiveShadow=true;
  scene.add(reeds);
}
