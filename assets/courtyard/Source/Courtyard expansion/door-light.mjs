function settleThresholdMasonry() {
  const pieces=[
    ['Broken threshold masonry',.078],
    ['Broken threshold masonry.001',.066],
    ['Broken threshold masonry.002',.057]
  ];
  for(const [name,depth] of pieces){
    const brick=scene.getObjectByName(name);
    brick.geometry.translate(0,-depth,0);
    const clay=brick.material;
    const previous=clay.onBeforeCompile.bind(clay), oldKey=clay.customProgramCacheKey();
    clay.customProgramCacheKey=()=>oldKey+'/wet-clay';
    clay.onBeforeCompile=shader=>{
      previous(shader);
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float tide=.025+.008*sin(41.*localPoint.x+25.*localPoint.z);
        float dry=smoothstep(tide-.016,tide+.016,localPoint.y);
        diffuseColor.rgb*=mix(vec3(.28,.34,.38),vec3(.76,.82,.84),dry);
        roughnessFactor=mix(.40,roughnessFactor,dry);
      `);
    };
  }
}

function lightThreshold() {
  scene.userData.hasThresholdSeam=true;
  settleThresholdMasonry();
  // Only the door's original painted timber uses this finish. The beveled
  // panels and the chips in the baked paint keep their relief on both faces.
  const timber=scene.getObjectByName('Framing jambs').material;
  const previous=timber.onBeforeCompile.bind(timber);
  const oldKey=timber.customProgramCacheKey();
  timber.customProgramCacheKey=()=>oldKey+'/sunlit-jamb';
  timber.onBeforeCompile=shader=>{
    previous(shader);
    shader.uniforms.thresholdSun={value:lakeSunDirection};
    shader.uniforms.thresholdNight=lakeNight;
    shader.fragmentShader='uniform vec3 thresholdSun; uniform float thresholdNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 nWorld=inverseTransformDirection(normal,viewMatrix);
      float side=sign(thresholdSun.x);
      float jamb=smoothstep(.47,.55,side*localPoint.x);
      float lintel=smoothstep(2.212,2.28,localPoint.y);
      float bevel=pow(max(0.,dot(nWorld,thresholdSun)),2.);
      outgoingLight+=vec3(1.,.60,.27)*(.12*bevel+.28*max(jamb,lintel))*mix(1.,.19,thresholdNight);
      float seam=(1.-smoothstep(.007,.021,abs(localPoint.x+.437)))
        *smoothstep(.10,.32,localPoint.y)*(1.-smoothstep(1.25,1.88,localPoint.y));
      float bottom=(1.-smoothstep(.008,.025,abs(localPoint.y-.112)))
        *(1.-smoothstep(.0,.51,abs(localPoint.x+.36)));
      outgoingLight+=thresholdNight*vec3(1.,.47,.14)*(.008+1.25*seam+.49*bottom);
      #include <opaque_fragment>
    `);
  };

  // A view-facing slice through a slit of sun, with feathered edges and both
  // ends faded. The reflected camera builds its own projection of this shaft.
  const base=v(.24,.04,COURT.cz+.16);
  const geometry=new T.PlaneGeometry(1,1);
  const material=new T.ShaderMaterial({
    uniforms:{foot:{value:base},toSun:{value:lakeSunDirection},night:lakeNight},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      uniform vec3 foot,toSun;
      varying vec2 beamUv;
      void main(){
        beamUv=uv;
        vec3 center=foot+toSun*(uv.y*12.);
        vec3 across=cross(toSun,cameraPosition-foot);
        across/=max(length(across),.001);
        vec3 world=center+across*(uv.x-.5)*mix(2.8,1.5,uv.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec2 beamUv;
      uniform float night;
      void main(){
        float x=beamUv.x*2.-1.;
        float drift=.09*sin(beamUv.y*4.);
        float mist=exp(-4.*x*x)+.38*exp(-70.*(x+.36-drift)*(x+.36-drift));
        float ends=smoothstep(0.,.10,beamUv.y)*(1.-smoothstep(.42,1.,beamUv.y));
        gl_FragColor=vec4(mix(vec3(1.,.90,.72),vec3(.48,.61,.86),night),
          mist*ends*mix(.095,.054,night));
        #include <colorspace_fragment>
      }`
  });
  const shaft=new T.Mesh(geometry,material);
  shaft.name='Warm air over the threshold';
  shaft.frustumCulled=false;
  scene.add(shaft);
}
