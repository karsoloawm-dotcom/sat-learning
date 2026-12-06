// A stationary player reuses the same depth atlas. Switching the key light invalidates it.
const lightAim=new T.Vector3(), shadowAnchor=new T.Vector2(Infinity,Infinity);
function followLight(x,z,force=false){
  const grid=9;
  const cellX=Math.round(x/grid),cellZ=Math.round(z/grid);
  if(!force && cellX===shadowAnchor.x && cellZ===shadowAnchor.y)return;
  shadowAnchor.set(cellX,cellZ);
  sun.target.position.set(cellX*grid,1,cellZ*grid);
  sun.position.copy(sun.target.position).addScaledVector(lightAim,96);
  sun.updateMatrixWorld();sun.target.updateMatrixWorld();
  renderer.shadowMap.needsUpdate=true;
}
function groundContacts(){
  const footprints=[],matrix=new T.Matrix4();
  const group=scene.getObjectByName('Collapsed glazed bay');
  // Project each oriented rubble bounding box onto the turf, including instanced stones.
  function project(mesh,world){
    const geometry=mesh.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const bounds=geometry.boundingBox,center=bounds.getCenter(new T.Vector3()).applyMatrix4(world);
    const size=bounds.getSize(new T.Vector3());
    if(center.y>1.12 || size.lengthSq()===0)return;
    const e=world.elements;
    let xx=0,xz=0,zz=0;
    for(const [i,length] of [[0,size.x],[4,size.y],[8,size.z]]){
      const dx=e[i]*length,dz=e[i+2]*length;
      xx+=dx*dx;xz+=dx*dz;zz+=dz*dz;
    }
    const spread=Math.hypot(xx-zz,2*xz);
    const major=Math.sqrt(Math.max(0,(xx+zz+spread)*.5));
    const minor=Math.sqrt(Math.max(0,(xx+zz-spread)*.5));
    if(major>4.2 || minor<.028)return;
    footprints.push([center.x,.183,center.z,major*1.27+.09,minor*1.36+.09,.5*Math.atan2(2*xz,xx-zz)]);
  }
  if(group){
    group.updateWorldMatrix(true,true);
    group.traverse(mesh=>{
      if(!mesh.isMesh || !mesh.castShadow)return;
      if(!mesh.isInstancedMesh){project(mesh,mesh.matrixWorld);return;}
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        matrix.premultiply(mesh.matrixWorld);project(mesh,matrix);
      }
    });
  }
  footprints.push([0,.043,-9.05,2.35,.86,0]);
  const geo=new T.PlaneGeometry(1,1);geo.rotateX(-Math.PI/2);
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      void main(){float a=1.-smoothstep(.06,1.,dot(p,p));gl_FragColor=vec4(0.,0.,0.,a*.41);
        #include <colorspace_fragment>
      }`
  });
  const contacts=new T.InstancedMesh(geo,mat,footprints.length),pose=new T.Object3D();
  footprints.forEach(([x,y,z,w,d,angle],i)=>{
    pose.position.set(x,y,z);pose.scale.set(w,1,d);pose.rotation.y=-angle;
    pose.updateMatrix();contacts.setMatrixAt(i,pose.matrix);
  });
  contacts.name='Contact shade beneath masonry, pipes and threshold';scene.add(contacts);
}
groundContacts();
const woodland=scene.getObjectByName('Mixed woodland and undergrowth');
const thresholdLight=new T.PointLight(0xffbb72,0,3.1,2);
thresholdLight.position.set(-.27,.8,-8.46);scene.add(thresholdLight);
// The detailed lake module supplies its own uniforms when present.
if(!waterMat.userData.handlesCourtyardLighting){
  waterMat.uniforms.lightAim={value:lightAim};
  waterMat.uniforms.night=midnight;
  waterMat.fragmentShader='uniform vec3 lightAim;uniform float night;\n'+waterMat.fragmentShader
    .replace('normalize(vec3(-.18,.38,.91))','lightAim')
    .replace('gl_FragColor=vec4(result,1.);',`
      vec3 moonWater=mix(through*vec3(.029,.046,.083),ref,.23+.72*pow(1.-ndv,3.))
        +vec3(.45,.62,.83)*glint+.064*foam;
      gl_FragColor=vec4(mix(result,moonWater,night),1.);`);
}
function setCourtyardLighting(mode){
  if(mode!=='day' && mode!=='midnight')return;
  const night=mode==='midnight';
  midnight.value=night?1:0;
  lightAim.copy(night?moonDirection:sunDirection);
  sun.color.setHex(night?0xa3c1ff:0xffedcc);sun.intensity=night?.72:2.75;
  sun.shadow.radius=night?2.5:1;
  fill.color.setHex(night?0x819dcd:0xc5dfff);
  fill.groundColor.setHex(night?0x3d4762:0x758568);fill.intensity=night?.39:1.23;
  scene.fog.color.setHex(night?0x34445c:0xbad3df);scene.fog.density=night?.0041:.0037;
  woodland.material.color.setHex(night?0x586e92:0xffffff);
  thresholdLight.intensity=night && !scene.userData.hasThresholdSeam ? 1.15 : 0;
  followLight(eye.x,eye.z,true);
  reflectionTimer=Infinity;
  $('timeMode').textContent=night?labels.midnight:labels.daytime;
  $('timeMode').setAttribute('aria-label',labels.midnight);
  $('timeMode').title=night?labels.switchToDaytime:labels.switchToMidnight;
  $('intro').textContent=night?labels.introMidnight:labels.intro;
  $('timeMode').setAttribute('aria-pressed',String(night));
  document.body.dataset.time=mode;
  const detail={mode,sky,direction:lightAim.clone()};
  window.courtyardLighting=detail;
  window.dispatchEvent(new CustomEvent('courtyard-lighting',{detail}));
}
window.setCourtyardLighting=setCourtyardLighting;
function toggleTime(){setCourtyardLighting(midnight.value?'day':'midnight');}
$('timeMode').addEventListener('click',toggleTime);
window.addEventListener('keydown',e=>{if(playing && !e.repeat && e.code==='KeyT')toggleTime();});
setCourtyardLighting(new URLSearchParams(location.search).get('time')==='midnight'?'midnight':'day');
