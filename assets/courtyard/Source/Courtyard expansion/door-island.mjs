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
}
