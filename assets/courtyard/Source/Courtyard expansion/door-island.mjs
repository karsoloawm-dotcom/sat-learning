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
