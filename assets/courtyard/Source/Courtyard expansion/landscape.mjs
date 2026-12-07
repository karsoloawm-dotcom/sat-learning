// The apron starts under the meadow. Beyond it, sample a single continuous height field.
const sunDirection = new T.Vector3(-.48,.94,.53).normalize();
const moonDirection = new T.Vector3(.58,.31,-.75).normalize();
const midnight = {value:0};
// Parallel wooded folds leave connected ribbons of open hillside between tree stands.
function forestCover(x,z){
  return .50+.26*Math.sin(.047*x+.026*z+1.9*Math.sin(z*.03))+.24*Math.cos(.018*x-.052*z);
}
function landHeight(x,z){
  const outer = Math.hypot(x/COURT.waterX,(z-COURT.cz)/COURT.waterZ);
  const rise = T.MathUtils.smoothstep(outer,1.73,3.1);
  const foothills = 12 + 8*Math.sin(x*.039+z*.019) + 5*Math.cos(z*.049-x*.014);
  const ridge = 36 + 20*Math.sin(x*.017-z*.010) + 15*Math.cos(z*.023+x*.007);
  // A table-topped distant summit gives the broad skyline a recognizable break.
  const mesa=1-T.MathUtils.smoothstep(Math.hypot((x+92)/80,(z+222)/52),.42,1.);
  const saddle=18*Math.exp(-((x-4+.16*(z+175))**2/670+(z+175)**2/3200));
  const spur=13*Math.exp(-((x-43)**2/890+(z+160)**2/1350));
  const east=T.MathUtils.smoothstep(x+.2*z,-44,68);
  return .158 + 12*mesa + (.26+.74*east)*rise*(foothills + T.MathUtils.smoothstep(outer,2.5,5.4)*ridge-saddle+spur);
}
function plantHorizon(){
  const positions=[], colors=[], indices=[];
  const soil=new T.Color(0x425b37),sunGrass=new T.Color(0x828a54),pine=new T.Color(0x304c40);
  const tint=new T.Color();
  const segments=256, rows=76;
  for(let j=0;j<=rows;j++)for(let i=0;i<=segments;i++){
    const a=i*2*Math.PI/segments;
    const distance=2.6*j+.088*j*j;
    const x=(COURT.waterX*1.57+distance)*Math.cos(a);
    const z=COURT.cz+(COURT.waterZ*1.57+distance)*Math.sin(a);
    const h=landHeight(x,z);
    const brush=.48+.24*Math.sin(.088*x+.043*z+2*Math.cos(x*.051))
                    +.18*Math.sin(.134*z-.035*x)+.10*Math.cos(.039*x-.064*z);
    tint.copy(soil).lerp(sunGrass,brush).lerp(pine,forestCover(x,z)*.77*T.MathUtils.smoothstep(h,3,16));
    positions.push(x,h,z);colors.push(tint.r,tint.g,tint.b);
    const k=j*(segments+1)+i;
    if(j<rows && i<segments) indices.push(k,k+1,k+segments+1,k+1,k+segments+2,k+segments+1);
  }
  const terrain=new T.BufferGeometry();
  terrain.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  terrain.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  terrain.setIndex(indices);terrain.computeVertexNormals();
  const hills=new T.Mesh(terrain,new T.MeshLambertMaterial({vertexColors:true}));
  hills.name='Wooded foothills and distant ridges';hills.receiveShadow=true;scene.add(hills);

  // Crossed painted crowns keep their volume when seen from the gate or from above.
  const random=gardenRandom(28051), points=[], uv=[], faces=[], foliage=[];
  function crown(x,z,y,h,w,angle,lean,swatch,color){
    const start=points.length/3,dx=Math.cos(angle)*w*.5,dz=Math.sin(angle)*w*.5;
    points.push(x-dx,y,z-dz,x+dx,y,z+dz,x+dx+lean,y+h,z+dz,x-dx+lean,y+h,z-dz);
    const s=(swatch%2)*.5+.002,t=Math.floor(swatch/2)*.5+.002;
    uv.push(s,t,s+.496,t,s+.496,t+.496,s,t+.496);
    faces.push(start,start+1,start+2,start,start+2,start+3);
    for(const shade of [.61,.66,1,1]) foliage.push(color.r*shade,color.g*shade,color.b*shade);
  }
  for(let stand=0; stand<730;stand++){
    const a=random()*2*Math.PI, outer=stand<150?1.64+random()*.67:2.05+random()**1.3*4.3;
    const cx=COURT.waterX*outer*Math.cos(a),cz=COURT.cz+COURT.waterZ*outer*Math.sin(a);
    const cover=forestCover(cx,cz);
    if(outer>2.1 && cover<.49)continue;
    const mature=5+random()*7, density=4+Math.floor(cover*12);
    for(let j=0;j<density;j++){
      const x=cx+(random()-.5)*17,z=cz+(random()-.5)*16;
      if(basinRadius(x,z)<1.56)continue;
      const shrub=j%3===0, h=shrub?1.7+random()*3.3:mature*(.63+random()*.68);
      const w=h*(shrub?1.38:.74+random()*.41), lean=(random()-.5)*h*.38;
      const y=landHeight(x,z)-(shrub?h*.24:.35), angle=a+1.57+(random()-.5)*1.1;
      const swatch=Math.floor(random()*4);
      tint.setRGB(.82+random()*.43,.83+random()*.26,.80+random()*.25);
      crown(x,z,y,h,w,angle,lean,swatch,tint);
      crown(x,z,y,h,w*.88,angle+1.57,lean,swatch,tint);
    }
  }
  const trees=new T.BufferGeometry();
  trees.setAttribute('position',new T.Float32BufferAttribute(points,3));
  trees.setAttribute('color',new T.Float32BufferAttribute(foliage,3));
  trees.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  trees.setIndex(faces);
  const leaves=new T.MeshBasicMaterial({map:canopyMap,vertexColors:true,alphaTest:.47,side:T.DoubleSide});
  leaves.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #include <fog_fragment>
      #ifdef USE_FOG
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,.27*smoothstep(80.,252.,vFogDepth));
      #endif`);
  };
  const forest=new T.Mesh(trees,leaves);
  forest.name='Mixed woodland and undergrowth';forest.castShadow=true;scene.add(forest);
}

function buildSummerSky(atlas){
  const derivatives=renderer.capabilities.isWebGL2 || renderer.extensions.has('OES_standard_derivatives');
  const material=new T.ShaderMaterial({
    extensions:{derivatives},
    defines:{SKY_DERIVATIVES:derivatives?1:0},
    uniforms:{clouds:{value:atlas},lightDir:{value:sunDirection},skyTime:time,night:midnight,moonDir:{value:moonDirection}},
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`varying vec3 ray;
      uniform sampler2D clouds;
      uniform vec3 lightDir;
      uniform float skyTime,night;
      uniform vec3 moonDir;
      float starHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.55);}
      float stars(vec2 uv,float frequency){
        vec2 cell=uv*frequency, id=floor(cell);
        vec2 center=.19+.62*vec2(starHash(id),starHash(id+13.7));
        float r=length(fract(cell)-center);
        float width=.09;
        #if SKY_DERIVATIVES
          width=clamp(length(fwidth(cell))*.45,.035,.26);
        #endif
        return (1.-smoothstep(.0,width+.046,r))*step(.925,starHash(id+23.4));
      }
      void main(){
        vec3 d=normalize(ray);
        float height=d.y, towards=max(dot(d,lightDir),0.);
        vec3 horizon=mix(vec3(.53,.65,.73),vec3(.72,.84,.92),pow(towards,5.));
        vec3 clear=mix(horizon,vec3(.024,.295,.68),smoothstep(-.04,.66,height));
        clear=mix(clear,vec3(.025,.14,.36),smoothstep(.60,1.,height));
        float angle=atan(d.z,d.x)+skyTime*.00055;
        float panel=angle*3./6.2831853+.30;
        float crest=.92+.20*sin(angle*2.-.64)+.10*cos(angle*3.);
        vec2 uv=vec2(fract(panel),(height+.065+.056*sin(angle*3.))/crest);
        vec3 paint=texture2D(clouds,clamp(uv,.001,.999)).rgb;
        // The red channel isolates the original white pigment from its cyan ground.
        float pigment=smoothstep(.095,.68,paint.r)*smoothstep(.0,.075,min(uv.x,1.-uv.x))
             *smoothstep(.02,.16,uv.y)*(1.-smoothstep(.83,.98,uv.y));
        float sunward=dot(d.xz,lightDir.xz)*.5+.5;
        vec3 shade=mix(vec3(.39,.49,.65),vec3(.58,.67,.76),sunward);
        vec3 cloud=mix(shade,vec3(1.,.985,.91),smoothstep(.42,.96,paint.r));
        vec3 sky=mix(clear,cloud,pigment);
        sky+=vec3(.53,.32,.13)*pow(towards,150.)*(1.-.7*pigment);
        sky=mix(sky,vec3(1.,.94,.76),smoothstep(.99987,.99997,towards)*(1.-pigment));
        if(night>.5){
          vec2 starUV=vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(height,-1.,1.))/6.2831853);
          float field=stars(starUV,540.)+.64*stars(starUV+.179,320.);
          float sep=length(d-moonDir);
          float disk=1.-smoothstep(.012,.014,sep);
          float glow=exp(-sep*22.);
          vec3 dark=mix(vec3(.033,.052,.091),vec3(.004,.009,.031),smoothstep(-.04,.52,height));
          dark+=vec3(.68,.80,1.)*field*smoothstep(.015,.21,height);
          dark=mix(dark,vec3(.052,.075,.117)+.06*glow,pigment*.71);
          sky=dark+vec3(.19,.27,.47)*glow+vec3(.74,.83,1.)*disk*(1.-.55*pigment);
        }
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`
  });
  const dome=new T.Mesh(new T.SphereGeometry(1,64,40),material);
  dome.name='Painted summer sky';dome.frustumCulled=false;dome.renderOrder=100;scene.add(dome);return dome;
}
