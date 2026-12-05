function lightThreshold() {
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
      outgoingLight+=vec3(1.,.60,.27)*(.12*bevel+.28*max(jamb,lintel));
      float seam=(1.-smoothstep(.004,.024,abs(abs(localPoint.x)-.435)))
        *smoothstep(.12,.43,localPoint.y)*(1.-smoothstep(2.06,2.12,localPoint.y));
      outgoingLight+=thresholdNight*vec3(1.,.48,.16)*(.043+.29*seam);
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
