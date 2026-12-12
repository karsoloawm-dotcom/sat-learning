import * as THREE from '../we-will-be-okay/vendor/three.module.min.mjs';
import {GLTFLoader} from '../we-will-be-okay/vendor/GLTFLoader.mjs';
import {MeshoptDecoder} from '../we-will-be-okay/vendor/meshopt_decoder.mjs';
import {buildTown, WORLD_SCALE, HEIGHT_SCALE} from '../dream-lantern/itomori-town.mjs';
import {createKit} from '../dream-lantern/kit.mjs';
import {lakeSurface, tintTopography} from '../dream-lantern/scenes/lake.mjs';
import {colors, smooth} from './sky.mjs';

// The walk's map coordinates remain useful for placing a camera. Render them
// at the same horizontal and vertical scales as the walk itself.
export function townCamera(pose, ground) {
  const inMetres = ([x,y,z]) => [x*WORLD_SCALE,y*HEIGHT_SCALE,z*WORLD_SCALE];
  const [x,y,z] = pose.eye;
  const floor = pose.followGround ? ground(x,z) : 0;
  return {eye:inMetres([x,y+(Number.isFinite(floor)?floor:0),z]),target:inMetres(pose.target)};
}

const grades = new Map([
  [colors.noon, {sky:'#d2e7ff', soil:'#bdd3a3', sun:'#fff0cf', fog:'#99b3c5', fill:1.65, key:2.3, water:'#347f99'}],
  [colors.gold, {sky:'#c9accb', soil:'#a98460', sun:'#ffb972', fog:'#b18e9c', fill:1.0, key:1.85, water:'#545c91'}],
  [colors.blue, {sky:'#849ed4', soil:'#483d69', sun:'#f29acf', fog:'#6c739a', fill:.83, key:.64, water:'#455686'}],
  [colors.night, {sky:'#597ca3', soil:'#333e58', sun:'#a8c2ff', fog:'#27374f', fill:.72, key:.39, water:'#385a81'}]
]);

function lightPoints(positions) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions.flat(),3));
  const material=new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{height:{value:1}, power:{value:0}},
    vertexShader:`
      uniform float height;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(height*13.*projectionMatrix[1][1]/max(8.,-p.z),6.,43.);
      }`,
    fragmentShader:`
      uniform float power;
      void main() {
        vec2 delta=gl_PointCoord*2.-1.;
        float r=dot(delta,delta);
        float alpha=.21*exp(-7.*r)+1.12*exp(-43.*r);
        gl_FragColor=vec4(1.,.71,.39,alpha*power);
      }`
  });
  return new THREE.Points(geometry,material);
}

export async function loadTown() {
  const url=new URL('../dream-lantern/lake.glb',import.meta.url);
  const {scene:asset}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url.href);
  const scene=new THREE.Scene(), world=new THREE.Group();
  world.scale.set(WORLD_SCALE,HEIGHT_SCALE,WORLD_SCALE);
  scene.add(world);
  const owned=new Set();
  const own=item=>(owned.add(item),item);
  asset.traverse(o=>{
    if(!o.isMesh)return;
    own(o.geometry);
    for(const material of [].concat(o.material)) {
      own(material);
      for(const value of Object.values(material))if(value?.isTexture)own(value);
    }
    if(o.isInstancedMesh)own(o);
  });

  const terrain=asset.getObjectByName('terrain'), village=asset.getObjectByName('lakeside');
  const groves=asset.getObjectByName('groves'), floor=asset.getObjectByName('woodland_floor');
  tintTopography(THREE,terrain.geometry);
  const paint=own(new THREE.MeshLambertMaterial({vertexColors:true}));
  const props=own(new THREE.MeshLambertMaterial());
  const glow=own(new THREE.MeshBasicMaterial({color:'#ffc477'}));
  for(const mesh of [terrain,village,floor])mesh.material=paint;
  groves.traverse(mesh=>{if(mesh.isMesh)mesh.material=paint});
  const town=buildTown(THREE,{
    terrain,village,groves,material:paint,glow,gate:asset.getObjectByName('torii'),
    treeHeightScale:WORLD_SCALE/HEIGHT_SCALE,streetProportions:true
  });
  town.root.traverse(mesh=>{if(mesh.isInstancedMesh&&mesh.material===paint)mesh.material=props});
  town.resizeBakedBuildings(village);
  world.add(terrain,village,groves,floor,town.root);

  // Use the same lake shader as Dream Lantern, with its ripples expressed
  // in the original map units despite the wider walkable terrain.
  const kit=createKit(THREE,'saver');
  const {mesh:water,uniforms,target}=lakeSurface(THREE,WORLD_SCALE);
  own(water.geometry);own(water.material);own(target);
  water.material.fragmentShader=water.material.fragmentShader
    .replace('refl=texture2D(uReflection,clamp(uv+off,.001,.999)).rgb;', `
      vec4 reflectedTown=texture2D(uReflection,clamp(uv+off,.001,.999));
      vec3 reflectedRay=reflect(ray,vec3(0.,1.,0.));
      vec3 reflectedSky=texture2D(uSky,vec2(.5,1.-pow(max(reflectedRay.y,0.),.6))).rgb;
      refl=mix(reflectedSky,reflectedTown.rgb,reflectedTown.a*.84);`)
    .replace('gl_FragColor=vec4(color,1.);','gl_FragColor=vec4(color,1.);\n#include <colorspace_fragment>');
  world.add(water);
  const ramps=new Map([...grades.keys()].map(light=>[light,kit.ramp(light.sky)]));
  const fixtures=lightPoints([...town.aerialLights,...town.lamps,...town.windows]);
  own(fixtures.geometry);own(fixtures.material);
  world.add(fixtures);

  const atmosphere=new THREE.FogExp2('#a5b9cb',.009/WORLD_SCALE);
  const ambient=new THREE.HemisphereLight();
  const sun=new THREE.DirectionalLight();
  const sunPosition=new THREE.Vector3();
  const reflectionClip=[new THREE.Plane(new THREE.Vector3(0,-1,0),.02)];
  scene.fog=atmosphere;
  scene.add(ambient,sun);
  return {
    scene, ground:town.ground,
    update(frame,height) {
      const {light,time,beat,aerial}=frame;
      const grade=grades.get(light);
      ambient.color.set(grade.sky);ambient.groundColor.set(grade.soil);ambient.intensity=grade.fill;
      sun.color.set(grade.sun);sun.intensity=grade.key;
      sunPosition.set(light===colors.noon?.62:.28,light===colors.noon?.50:.19,-1).normalize();
      sun.position.copy(sunPosition);
      atmosphere.color.set(grade.fog);
      atmosphere.density=(aerial?.0023:.0085)/WORLD_SCALE;
      const power=smooth((light.dusk-.22)/.62);
      town.lights.visible=fixtures.visible=power>.015;
      fixtures.material.uniforms.power.value=power;
      fixtures.material.uniforms.height.value=height;
      uniforms.uLive.value=0;
      uniforms.uTime.value=time;
      uniforms.uWater.value.set(grade.water);
      uniforms.uSky.value=ramps.get(light);
      uniforms.uNight.value=Number(light===colors.night);
      uniforms.uDay.value=Number(light===colors.noon&&!aerial);
      uniforms.uMotion.value=aerial?.25:.77;
      uniforms.uPulse.value=beat;
      uniforms.uLight.value.copy(sunPosition);
      uniforms.uSun.value.set(grade.sun);
      uniforms.uSunPower.value=aerial?.12:.41;
    },
    reflect(renderer,camera) {
      target.setSize(Math.max(1,Math.round(renderer.domElement.width*.32)),Math.max(1,Math.round(renderer.domElement.height*.32)));
      const previous=renderer.getRenderTarget(), planes=renderer.clippingPlanes;
      const visible=fixtures.visible;
      water.visible=fixtures.visible=false;
      world.scale.y=-HEIGHT_SCALE;
      try {
        renderer.clippingPlanes=reflectionClip;
        renderer.setRenderTarget(target);
        renderer.render(scene,camera);
        uniforms.uLive.value=1;
      } finally {
        renderer.setRenderTarget(previous);
        renderer.clippingPlanes=planes;
        world.scale.y=HEIGHT_SCALE;
        water.visible=true;
        fixtures.visible=visible;
      }
    },
    dispose() {
      town.dispose();
      kit.dispose();
      for(const resource of owned)resource.dispose();
    }
  };
}
