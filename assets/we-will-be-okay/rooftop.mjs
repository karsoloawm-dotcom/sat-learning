import * as THREE from './vendor/three.module.min.mjs';
import { GLTFLoader } from './vendor/GLTFLoader.mjs';

const ROOT = new URL('./3d/', import.meta.url);
const RAIN_LIGHT = new THREE.Color('#c4d9eb');
const SUN_LIGHT = new THREE.Color('#ffdaa0');
const OVERCAST = new THREE.Color('#929fae');
const CLEAR = new THREE.Color('#ffffff');

function rainCurtain() {
  // Fixed seed and absolute film time keep cuts, seeks and swapped halves identical.
  const count = 850;
  const positions = new Float32Array(count * 6);
  const ends = new Float32Array(count * 2);
  let seed = 4387;
  const next = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    const p = [(next() - .5) * 17, next() * 6, (next() - .5) * 16];
    positions.set(p, i * 6);
    positions.set(p, i * 6 + 3);
    ends[i * 2 + 1] = .06 + next() * .10;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('tip', new THREE.BufferAttribute(ends, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, amount: { value: 0 } },
    vertexShader: `
      uniform float time;
      attribute float tip;
      void main() {
        float h = mod(position.y - time * (3.8 + .22 * position.y), 6.);
        vec3 p = vec3(position.x + (h - 3.) * .19, h, position.z);
        p.xy += vec2(.19, 1.) * tip;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float amount;
      void main() {
        gl_FragColor = vec4(.63, .77, .88, .23 * amount);
        #include <colorspace_fragment>
      }`,
  });
  const rain = new THREE.LineSegments(geometry, material);
  rain.name = 'Rain over the parapet';
  rain.frustumCulled = false;
  return rain;
}

function reflectSky(material, skyMap, clock, weather) {
  // The horizon, cloud opening and glitter in the water follow the actual viewing ray.
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { vault: { value: skyMap }, clock, weather });
    shader.vertexShader = 'varying vec3 rooftopPoint;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nrooftopPoint = (modelMatrix * vec4(transformed, 1.)).xyz;'
    );
    shader.fragmentShader = `
      varying vec3 rooftopPoint;
      uniform sampler2D vault;
      uniform float clock, weather;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec2 p = rooftopPoint.xz;
      vec2 n = vec2(sin(49.*p.y + 2.4*sin(11.*p.x) + clock),
                    sin(38.*p.x - 13.*p.y + clock*1.4));
      vec3 eye = normalize(cameraPosition - rooftopPoint);
      vec3 refl = reflect(-eye, normalize(vec3(n.x*(.003+.025*weather),1.,n.y*(.006+.021*weather))));
      vec2 uv = vec2(.5 + atan(refl.x, -refl.z)/6.2831853, .5 - asin(clamp(refl.y,-1.,1.))/3.14159265);
      vec3 reflected = texture2D(vault, uv).rgb * mix(vec3(.87,.94,.96),vec3(.47,.56,.64),weather);
      outgoingLight = mix(outgoingLight*.35, reflected, .25+.62*pow(1.-max(0.,eye.y),1.6));
      #include <opaque_fragment>`);
  };
}

/**
 * Load one independent location into a film pass. quality uses the player's 'auto'
 * or '4k' value. presets.lowWide, .highWide and .flowers are PerspectiveCameras
 * authored in the .blend at 16:9. update takes seconds and rain from 0 (sun) to 1.
 * The caller owns renderer size, tone mapping, shadow enablement and pass order.
 */
export async function addRooftop(scene, { quality = 'auto', renderer } = {}) {
  const ultra = quality === '4k';
  const file = 'overgrown-rooftop' + (ultra ? '-ultra' : '') + '.glb';
  const { scene: group } = await new GLTFLoader().loadAsync(new URL(file, ROOT).href);
  group.name = 'Overgrown rooftop';
  const presets = Object.fromEntries(['lowWide', 'highWide', 'flowers'].map(name => [name, group.getObjectByName(name)]));
  const geometries = new Set(), materials = new Set(), textures = new Set(), instances = [];
  let sky, water;
  const anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 1);
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    if (mesh.isInstancedMesh) instances.push(mesh);
    const mat = mesh.material;
    materials.add(mat);
    for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value);
    if (mat.map) mat.map.anisotropy = anisotropy;
    if (mat.name === 'Cloud painting') {
      sky = new THREE.MeshBasicMaterial({ map: mat.map ?? mat.emissiveMap, side: THREE.DoubleSide,
        depthWrite: false, fog: false, toneMapped: false });
      mesh.material = sky;
      mesh.renderOrder = -100;
      materials.add(sky);
    } else if (mat.name === 'Distant masonry') {
      const haze = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
      mesh.material = haze;
      materials.add(haze);
    } else {
      mesh.receiveShadow = true;
      mesh.castShadow = !['Puddle', 'Crevice', 'Damp concrete'].includes(mat.name);
      if (mat.name === 'Puddle') water = mat;
      if (mat.name === 'Botanical pigment') {
        // Thin petals and leaf blades transmit some light from the backlit sky.
        mat.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
            'outgoingLight += .38 * diffuseColor.rgb;\n#include <opaque_fragment>');
        };
      }
    }
  });
  const clock = { value: 0 }, weather = { value: 0 };
  if (water && sky?.map) reflectSky(water, sky.map, clock, weather);
  const rain = rainCurtain();
  geometries.add(rain.geometry);
  materials.add(rain.material);
  const fill = new THREE.HemisphereLight('#cde5f2', '#a1aa86', 1.7);
  const sun = new THREE.DirectionalLight(SUN_LIGHT, 3.3);
  sun.position.set(2.2, 8.2, -19);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(ultra ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: .5, far: 42 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00018;
  sun.shadow.normalBias = .009;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  group.add(fill, sun, sun.target, rain);
  scene.add(group);
  if (renderer) renderer.shadowMap.needsUpdate = true;

  function update(t = 0, rainAmount = 0) {
    const amount = THREE.MathUtils.clamp(rainAmount, 0, 1);
    clock.value = rain.material.uniforms.time.value = t;
    weather.value = rain.material.uniforms.amount.value = amount;
    rain.visible = amount > .001;
    sky?.color.copy(CLEAR).lerp(OVERCAST, amount * .79);
    sun.color.copy(SUN_LIGHT).lerp(RAIN_LIGHT, amount);
    sun.intensity = THREE.MathUtils.lerp(3.4, .62, amount);
    fill.intensity = THREE.MathUtils.lerp(1.7, 1.98, amount);
  }
  update();
  return {
    group, presets, update,
    dispose() {
      group.removeFromParent();
      sun.shadow.dispose();
      instances.forEach(mesh => mesh.dispose());
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(mat => mat.dispose());
      textures.forEach(texture => { texture.dispose(); texture.image?.close?.(); });
    },
  };
}
