// A linear scene target preserves bright sun and moon samples for the final grade.
// Gather the halo at quarter resolution; only the composite runs at display size.
const litFrame=new T.WebGLRenderTarget(1,1,{
  type:renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float')
    ? T.HalfFloatType : T.UnsignedByteType
});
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
    return min(c,vec3(4.))*smoothstep(mix(.44,.14,night),mix(.96,.52,night),l);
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
  varying vec2 screenUV;uniform sampler2D source,glow;uniform vec2 stepUV;uniform float night;
  void main(){
    vec3 c=texture2D(source,screenUV).rgb;
    vec2 d=stepUV*.47;
    vec3 halo=.36*texture2D(glow,screenUV).rgb+.16*(
      texture2D(glow,screenUV+d).rgb+texture2D(glow,screenUV-d).rgb+
      texture2D(glow,screenUV+vec2(d.x,-d.y)).rgb+texture2D(glow,screenUV+vec2(-d.x,d.y)).rgb);
    c*=mix(vec3(1.28,1.32,1.29),vec3(1.01,1.04,1.10),night);
    c+=halo*mix(vec3(.44,.43,.32),vec3(.18,.24,.36),night);
    // Shoulder keeps detail in sunlit stucco while allowing the brightest cloud rims to clip.
    c=c/(1.+.24*max(c-.58,0.));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`,{source:{value:litFrame.texture},glow:{value:glowFrame.texture},stepUV:pixelStep,night:midnight});
const screenScene=new T.Scene(),screenCamera=new T.Camera();
const screenQuad=new T.Mesh(new T.PlaneGeometry(2,2),gatherGlow);
screenQuad.frustumCulled=false;screenScene.add(screenQuad);
const frameStats={calls:0,triangles:0};
function resizeGrade(){
  const w=canvas.width,h=canvas.height;
  litFrame.setSize(w,h);glowFrame.setSize(Math.max(1,w>>2),Math.max(1,h>>2));
  pixelStep.value.set(.011*h/w,.011);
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
