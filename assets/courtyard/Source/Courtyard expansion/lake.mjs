const waveField = `
  uniform float driftTime;
  vec3 wave(vec2 p,vec2 k,float omega,float amplitude) {
    float phase=dot(k,p)+omega*driftTime;
    return amplitude*vec3(sin(phase),k*cos(phase));
  }
  vec3 windWaves(vec2 p) {
    return wave(p,vec2(1.29,2.13),1.42,.022)
         + wave(p,vec2(-1.85,3.94),-1.69,.010)
         + wave(p,vec2(3.76,5.28),2.07,.006);
  }
`;
const lakeSunDirection=sun.position.clone().sub(sun.target.position).normalize();
const lakeNight={value:0};
const waterMat=new T.ShaderMaterial({
  uniforms:{night:lakeNight,sunDirection:{value:lakeSunDirection},clock:{value:0},driftTime:time,shadowDepth:{value:null},shadowTransform:{value:sun.shadow.matrix},bedMap:{value:floorMap},reflection:{value:reflectMap.texture},
    reflectionMatrix:{value:reflectMatrix},events:{value:events},basin:{value:new T.Vector3(COURT.waterX,COURT.cz,COURT.waterZ)}},
  vertexShader: waveField+`
    uniform mat4 reflectionMatrix;
    attribute vec2 bankProfile;
    varying float inland,bankMud;
    varying vec3 point; varying vec4 projected;
    void main(){
      vec4 world=modelMatrix*vec4(position,1.);
      inland=bankProfile.x;
      bankMud=bankProfile.y;
      projected=reflectionMatrix*world;
      world.y+=windWaves(world.xz).x;
      point=world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,
  fragmentShader:waveField+`
    #include <packing>
    uniform mat4 shadowTransform;uniform sampler2D shadowDepth;
    float sunAt(vec3 pos){
      vec4 q=shadowTransform*vec4(pos,1.0);
      vec3 uv=q.xyz/q.w;
      if(any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))return 1.;
      float sum=0.;
      for(int i=0;i<4;i++){
        vec2 shift=vec2(mod(float(i),2.)-.5,floor(float(i)*.5)-.5)*.00071;
        sum+=step(uv.z-.00041,unpackRGBAToDepth(texture2D(shadowDepth,uv.xy+shift)));
      }
      return sum*.25;
    }
    varying float inland,bankMud; uniform vec3 sunDirection; uniform float night;
    uniform float clock;uniform sampler2D bedMap,reflection;uniform vec3 events[14],basin;
    varying vec3 point;varying vec4 projected;
    vec2 brickWave(vec2 delta,vec2 footprint,float phase){
      vec2 q=delta/footprint;
      float radius=length(q), d=(radius-1.)*min(footprint.x,footprint.y);
      float rim=smoothstep(-.015,.03,d)*(1.-smoothstep(.04,.24,d));
      return q/max(radius,.01)*(.057*rim*cos(d*59.-driftTime*1.9+phase));
    }
    void main(){
      vec2 p=point.xz;
      if(inland>.34) discard;
      vec2 slope=windWaves(p).yz;
      float small=1.-smoothstep(11.,43.,distance(cameraPosition,point));
      slope+=small*(wave(p,vec2(3.3,12.1),2.07,.0028).yz+wave(p,vec2(-9.21,5.13),-2.84,.0023).yz);
      vec2 sillXZ=p-vec2(0.,basin.y);
      if(abs(sillXZ.x)<1.6 && abs(sillXZ.y)<1.0){
        // Four exposed brick clusters around the baked plinth.
        slope+=brickWave(sillXZ-vec2(-1.09,.30),vec2(.085,.13),.3)
          +brickWave(sillXZ-vec2(.81,.24),vec2(.16,.11),1.7)
          +brickWave(sillXZ-vec2(-.92,-.52),vec2(.10,.13),2.6)
          +brickWave(sillXZ-vec2(.50,-.52),vec2(.13,.13),4.1);
      }
      float foam=0.;
      for(int i=0;i<14;i++) {
        float t=clock-events[i].z;
        if(t<=0. || t>=2.05)continue;
        vec2 offset=p-events[i].xy;
        float d=length(offset), q=d-t*1.16;
        float packet=exp(-abs(q)*8.)*pow(max(0.,1.-t/2.05),1.5);
        slope+=offset/max(.035,d)*cos(q*38.)*.24*packet;
        foam+=packet*(.5+.5*cos(q*36.));
      }
      vec3 n=normalize(vec3(-slope.x,1.,-slope.y)),view=normalize(cameraPosition-point);
      float ndv=clamp(dot(n,view),0.,1.);
      float shelf=3.7+1.6*sin(p.x*.19+p.y*.08)+1.2*cos(p.y*.31-p.x*.04);
      float shallow=1.-smoothstep(.03,shelf,-inland);
      float depth=mix(1.38,.075,shallow);
      // The old south gate footway continues under the silt to the threshold.
      float along=p.y-basin.y;
      float trackX=.082*along+.46*sin(along*.32)+.25*sin(along*.61);
      float erosion=.12*sin(p.y*3.2+p.x)+.14*sin(p.x*4.1-p.y*.83);
      float path=(1.-smoothstep(.54,1.30,abs(p.x-trackX)+erosion))
        *smoothstep(-1.,.6,along);
      float deposit=texture2D(bedMap,p*.092+vec2(.12,.71)).g;
      path*=.25+.66*smoothstep(.06,.34,deposit);
      depth=mix(depth,min(depth,.52),path*.80);
      depth+=.045*sin(p.x*.51+p.y*.23)*sin(p.y*.36);
      vec3 bent=refract(-view,n,.750);
      float travel=depth/max(.33,-bent.y);
      vec2 bottom=p+bent.xz*travel;
      vec3 bed=texture2D(bedMap,bottom*.215).rgb;
      vec2 sedimentUv=vec2(.037*bottom.x+.019*bottom.y,.017*bottom.x-.028*bottom.y);
      vec3 sediment=texture2D(bedMap,sedimentUv).rgb;
      bed=mix(bed,sediment*.53+vec3(.066,.073,.041),smoothstep(.41,1.25,depth));
      bed=mix(bed,vec3(.34,.29,.21)*(.60+sediment.g),path*.43);
      float weed=texture2D(bedMap,bottom*.069+vec2(.19,.58)).g;
      bed*=mix(vec3(.91,.94,.71),vec3(1.12,1.12,.98),smoothstep(.08,.34,weed));
      float softMud=bankMud*(1.-smoothstep(.4,4.9,-inland));
      bed=mix(bed,vec3(.057,.054,.038)*(.78+.72*weed),softMud*.95);
      float sunlight=sunAt(vec3(bottom.x,.054,bottom.y));
      float t=driftTime*.39;
      vec2 l=bottom*3.;
      float threads=sin(l.x*1.6+sin(l.y+t)+t)+.80*sin(l.y*1.47+sin(l.x*.84-t)-t);
      float light=exp(-7.5*abs(threads))*(.3+.7*small);
      bed=mix(bed,bed*vec3(1.14,1.03,.76),shallow);
      vec3 trans=exp(-travel*vec3(2.26,1.21,1.06));
      vec3 through=bed*(1.07+sunlight*(.61+.61*light))*trans+vec3(.028,.137,.133)*(.84+.16*sunlight)*(1.-trans);
      through*=mix(vec3(1.),vec3(.043,.077,.14),night);
      // Keep distant masonry legible as thin, broken reflections. Dampen high
      // spatial frequencies toward the horizon where many wavelets share a pixel.
      vec2 offset=slope*mix(vec2(.012,.029),vec2(.026,.060),small);
      vec2 uv=projected.xy/projected.w*.5+.5+offset;
      vec3 ref=texture2D(reflection,clamp(uv,vec2(.001),vec2(.999))).rgb;
      float fresnel=.13+.83*pow(1.-ndv,2.7);
      vec3 halfVec=normalize(view+sunDirection);
      float spec=max(dot(n,halfVec),0.);
      float feather=pow(spec,mix(86.,360.,night));
      float sparks=pow(spec,mix(600.+small*350.,2400.,night));
      vec3 glitter=mix(vec3(1.,.90,.63),vec3(.046,.080,.13),night)*sunlight*(.22*feather+2.6*sparks);
      // Break the moon's broad near-field streak into a slender line of glints.
      // Compress the disc in the reflection only within its angular footprint.
      float bearing=dot(-view.xz,sunDirection.xz)/max(.001,length(view.xz)*length(sunDirection.xz));
      glitter*=mix(1.,smoothstep(.982,.999,bearing)*mix(.90,.40,small),night);
      vec3 mirrorRay=reflect(-view,vec3(0.,1.,0.));
      float disc=night*smoothstep(.987,.998,dot(mirrorRay,sunDirection));
      ref=mix(ref,ref/(1.+2.8*max(ref.r,max(ref.g,ref.b))),disc);
      vec2 sill=p-vec2(-.38,basin.y+.31);
      float spill=exp(-dot(sill*vec2(4.,6.),sill*vec2(4.,6.)));
      vec3 result=mix(through,ref,fresnel)+glitter+night*spill*vec3(.043,.019,.006)
        +mix(vec3(.39,.56,.55),vec3(.07,.13,.22),night)*foam*.44;
      gl_FragColor=vec4(result,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});

waterMat.userData.handlesCourtyardLighting=true;
function setLakeLighting({mode,direction}){
  lakeNight.value=mode==='midnight'?1:0;
  knobMat.emissive.setHex(lakeNight.value?0x996535:0x000000);
  lakeSunDirection.copy(direction).normalize();
  reflectionTimer=Infinity;
}

// Interpolate the same sampled shoreline distance used by the walker and reeds.
const waterGrid=new T.PlaneGeometry(COURT.waterX*2,COURT.waterZ*2,176,136);
const points=waterGrid.getAttribute('position'), profiles=new Float32Array(points.count*2);
for(let i=0;i<points.count;i++){
  const dx=points.getX(i), dz=-points.getY(i);
  profiles[2*i]=shoreDistance(COURT.cx+dx,COURT.cz+dz);
  profiles[2*i+1]=mudShelf(Math.atan2(dx/COURT.waterX,-dz/COURT.waterZ));
}
waterGrid.setAttribute('bankProfile',new T.BufferAttribute(profiles,2));
const water=new T.Mesh(waterGrid,waterMat);
water.name='Floodwater';water.rotation.x=-Math.PI/2;water.position.set(COURT.cx,0,COURT.cz);
scene.add(water);
const cutAtWater=new T.Plane(v(0,1,0),-.012);
const dir=new T.Vector3(),look=new T.Vector3();
let reflectionTimer=Infinity;
if(window.courtyardLighting)setLakeLighting(window.courtyardLighting);
window.addEventListener('courtyard-lighting',event=>setLakeLighting(event.detail));
function drawReflection(){
  camera.getWorldDirection(dir);
  reflected.position.copy(camera.position);reflected.position.y*=-1;
  look.copy(dir);look.y*=-1;look.add(reflected.position);
  reflected.lookAt(look);reflected.updateMatrixWorld();
  reflectMatrix.multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse);
  water.visible=false;splashes.visible=false;
  renderer.clippingPlanes=[cutAtWater];
  renderer.setRenderTarget(reflectMap);renderer.clear();renderer.render(scene,reflected);
  renderer.setRenderTarget(null);renderer.clippingPlanes=[];
  water.visible=true;splashes.visible=true;
  if(sun.shadow.map)waterMat.uniforms.shadowDepth.value=sun.shadow.map.texture;
}
