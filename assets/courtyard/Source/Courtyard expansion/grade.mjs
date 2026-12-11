// A linear scene target preserves bright sun and moon samples for the final grade.
// Gather the halo at quarter resolution; only the composite runs at display size.
const litFrame=new T.WebGLRenderTarget(1,1,{
  type:renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float')
    ? T.HalfFloatType : T.UnsignedByteType
});
const hasSceneDepth=renderer.capabilities.isWebGL2 || renderer.extensions.has('WEBGL_depth_texture');
if(hasSceneDepth)litFrame.depthTexture=new T.DepthTexture(1,1,T.UnsignedShortType);
const glowFrame=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
const pixelStep={value:new T.Vector2()};
const postVertex=`varying vec2 screenUV;
void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}`;
function screenMaterial(fragment,uniforms){
  return new T.ShaderMaterial({vertexShader:postVertex,fragmentShader:fragment,
    uniforms,depthTest:false,depthWrite:false,toneMapped:false});
}
const gatherGlow=screenMaterial(`
  varying vec2 screenUV;uniform sampler2D source;uniform vec2 stepUV;uniform float night;
  vec3 bright(vec2 uv){
    vec3 c=texture2D(source,uv).rgb;
    float l=dot(c,vec3(.2126,.7152,.0722));
    return min(c,vec3(4.))*smoothstep(mix(.20,.12,night),mix(.72,.51,night),l);
  }
  void main(){
    vec3 sum=vec3(0.);
    for(int i=0;i<12;i++){
      float fi=float(i)+.5,angle=fi*2.39996;
      vec2 offset=vec2(cos(angle),sin(angle))*sqrt(fi/12.)*stepUV;
      sum+=bright(screenUV+offset);
    }
    gl_FragColor=vec4(sum/12.,1.);
  }`,{source:{value:litFrame.texture},stepUV:pixelStep,night:midnight});
const grade=screenMaterial(`
  #ifdef HEIGHT_MIST
  uniform sampler2D depthMap;uniform mat4 invProjection,cameraWorld;uniform vec3 keyDirection;
  #endif
  varying vec2 screenUV;uniform sampler2D source,glow;uniform vec2 stepUV;uniform float night;
  void main(){
    vec3 c=texture2D(source,screenUV).rgb;
    vec2 d=stepUV*.62;
    vec3 halo=.36*texture2D(glow,screenUV).rgb+.16*(
      texture2D(glow,screenUV+d).rgb+texture2D(glow,screenUV-d).rgb+
      texture2D(glow,screenUV+vec2(d.x,-d.y)).rgb+texture2D(glow,screenUV+vec2(-d.x,d.y)).rgb);
    c*=mix(vec3(1.16,1.32,1.26),vec3(1.01,1.04,1.10),night);
    // Scatter across high-contrast silhouettes, strongest on their shadow side.
    float localLuma=dot(c,vec3(.2126,.7152,.0722));
    float wrap=(1.-smoothstep(.12,.82,localLuma))*(1.-night);
    c+=halo*wrap*vec3(.52,.55,.42);
    c+=halo*mix(vec3(.86,.95,.76),vec3(.22,.29,.40),night);
    #ifdef HEIGHT_MIST
    // Reconstruct the visible ray segment. Integrate a low bank of humid air,
    // so the near door stays legible while the far arcade recedes into light.
    vec4 endpoint=invProjection*vec4(screenUV*2.-1.,texture2D(depthMap,screenUV).r*2.-1.,1.);
    vec3 ray=endpoint.xyz/endpoint.w;
    float reach=min(length(ray),85.);
    vec3 rayDir=mat3(cameraWorld)*normalize(ray);
    float h0=clamp(cameraWorld[3].y,0.,80.);
    float h1=clamp(h0+rayDir.y*reach,0.,80.);
    float delta=(h1-h0)*.65;
    float avg=abs(delta)>.015?(exp(-h0*.65)-exp(-h1*.65))/delta:exp(-h0*.65);
    float veil=1.-exp(-reach*avg*mix(.025,.007,night));
    float sunward=smoothstep(-.5,.76,dot(rayDir,keyDirection));
    vec3 air=mix(vec3(.26,.68,.52),vec3(1.,1.13,.76),sunward);
    vec2 basinXZ=cameraWorld[3].xz+rayDir.xz*reach*.68;
    float banks=.84+.12*sin(basinXZ.x*.14+basinXZ.y*.06)+.07*cos(basinXZ.y*.19);
    c=mix(c,mix(air,vec3(.042,.085,.12),night),veil*banks*(.55+.20*sunward));
    #endif
    // Shoulder keeps detail in sunlit stucco while allowing the brightest cloud rims to clip.
    c=c/(1.+.24*max(c-.58,0.));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`,{source:{value:litFrame.texture},glow:{value:glowFrame.texture},stepUV:pixelStep,night:midnight});
if(hasSceneDepth){
  grade.defines={HEIGHT_MIST:1};
  Object.assign(grade.uniforms,{depthMap:{value:litFrame.depthTexture},
    invProjection:{value:camera.projectionMatrixInverse},cameraWorld:{value:camera.matrixWorld},
    keyDirection:{value:sunDirection}});
}
const screenScene=new T.Scene(),screenCamera=new T.Camera();
const screenQuad=new T.Mesh(new T.PlaneGeometry(2,2),gatherGlow);
screenQuad.frustumCulled=false;screenScene.add(screenQuad);
const frameStats={calls:0,triangles:0};
function resizeGrade(){
  const w=canvas.width,h=canvas.height;
  litFrame.setSize(w,h);glowFrame.setSize(Math.max(1,w>>2),Math.max(1,h>>2));
  pixelStep.value.set(.031*h/w,.031);
}
function renderGraded(){
  renderer.setRenderTarget(litFrame);renderer.render(scene,camera);
  frameStats.calls=renderer.info.render.calls+2;
  frameStats.triangles=renderer.info.render.triangles+4;
  screenQuad.material=gatherGlow;
  renderer.setRenderTarget(glowFrame);renderer.render(screenScene,screenCamera);
  screenQuad.material=grade;
  renderer.setRenderTarget(null);renderer.render(screenScene,screenCamera);
}
