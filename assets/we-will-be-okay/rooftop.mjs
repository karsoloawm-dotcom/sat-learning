import * as THREE from './vendor/three.module.min.mjs';
import { GLTFLoader } from './vendor/GLTFLoader.mjs';

const ROOT = new URL('./3d/', import.meta.url);
const RAIN_LIGHT = new THREE.Color('#c4d9eb');
const OVERCAST = new THREE.Color('#929fae');
const CLEAR = new THREE.Color('#ffffff');

const CLOUD_DRIFT = `
  vec2 driftingCloudUV(vec2 uv, float seconds) {
    // Hold the opening and bright rim in place so the shaft stays aligned.
    float distanceToOpening = length((uv - vec2(.50625,.6145)) / vec2(.107,.092));
    float bank = smoothstep(.86,1.68,distanceToOpening);
    vec2 edge = smoothstep(vec2(0.),vec2(.07),min(uv,1.-uv));
    vec2 drift = vec2(-.029*sin(seconds*.17), .009*sin(seconds*.21));
    return uv + drift*bank*edge;
  }
`;

function animateSky(material, clock) {
  material.onBeforeCompile = shader => {
    shader.uniforms.clock = clock;
    shader.fragmentShader = 'uniform float clock;\n' + CLOUD_DRIFT
      + shader.fragmentShader.replace('#include <map_fragment>',
        'diffuseColor *= texture2D(map, driftingCloudUV(vMapUv, clock));');
  };
}

async function loadModel(file) {
  const loader = new GLTFLoader();
  const response = await fetch(new URL(file, ROOT));
  if (response.ok) return loader.parseAsync(await response.arrayBuffer(), ROOT.href);
  if (response.status !== 404) throw new Error(`Could not fetch ${file}: ${response.status}`);
  const manifest = await fetch(new URL('parts.json', ROOT));
  const count = manifest.ok && (await manifest.json())[file];
  if (!Number.isInteger(count) || count < 1) throw new Error('Missing rooftop model ' + file);
  const parts = await Promise.all(Array.from({length: count}, async (_, i) => {
    const part = await fetch(new URL(file + '.' + i, ROOT));
    if (!part.ok) throw new Error('Missing part ' + i + ' of ' + file);
    return part.arrayBuffer();
  }));
  return loader.parseAsync(await new Blob(parts).arrayBuffer(), ROOT.href);
}

// Integrate the same feathered, bounded column used by the native Cycles volume.
// The entry/exit distances are clipped to both ends of the cylinder.
function shaft(foot, top, radius, gain, weather) {
  const a = new THREE.Vector3(...foot), b = new THREE.Vector3(...top);
  const axis = b.clone().sub(a), length = axis.length();
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { radius: {value: radius}, lengthM: {value: length}, gain: {value: gain}, weather },
    vertexShader: `
      varying vec3 surface, eye;
      void main() {
        surface = position;
        eye = (inverse(modelViewMatrix) * vec4(0.,0.,0.,1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 surface, eye;
      uniform float radius, lengthM, gain, weather;
      void main() {
        vec3 d = normalize(surface-eye);
        float A = max(dot(d.xz,d.xz),1.e-6), B = dot(eye.xz,d.xz);
        float root = sqrt(max(0.,B*B-A*(dot(eye.xz,eye.xz)-radius*radius)));
        float lo = max(0.,(-B-root)/A), hi = (-B+root)/A;
        if(abs(d.y)>.0001) {
          vec2 cap = (vec2(-.5,.5)*lengthM-eye.y)/d.y;
          lo=max(lo,min(cap.x,cap.y)); hi=min(hi,max(cap.x,cap.y));
        }
        float stepM=max(0.,hi-lo)/12., sum=0.;
        for(int i=0;i<12;i++){
          vec3 p=eye+d*(lo+(float(i)+.5)*stepM);
          sum += (1.-smoothstep(0.,radius,length(p.xz))) *
                 (1.-smoothstep(.19,1.,p.y/lengthM+.5));
        }
        gl_FragColor=vec4(1.,.84,.56,(1.-exp(-gain*sum*stepM))*(1.-weather));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 24), material);
  mesh.position.copy(a).lerp(b,.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
  mesh.renderOrder = 2;
  return mesh;
}

function projectMeadow(shader, clock, weather, { bend, sampleCanopy }) {
  if (bend) Object.assign(shader.uniforms, { clock, weather });
  shader.vertexShader = (bend ? 'uniform float clock,weather;\n' : '')
    + (sampleCanopy ? 'varying vec3 meadow;\n' : '')
    + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 roofPoint = vec4(transformed,1.);
      #ifdef USE_BATCHING
        roofPoint = batchingMatrix*roofPoint;
      #endif
      #ifdef USE_INSTANCING
        roofPoint = instanceMatrix*roofPoint;
      #endif
      roofPoint = modelMatrix*roofPoint;
      ${sampleCanopy ? 'meadow = roofPoint.xyz;' : ''}
      ${bend ? `
        // Evaluate wind at each shoot's origin and anchor its roots.
        vec4 origin = vec4(0.,0.,0.,1.);
        #ifdef USE_BATCHING
          origin = batchingMatrix*origin;
        #endif
        #ifdef USE_INSTANCING
          origin = instanceMatrix*origin;
        #endif
        origin = modelMatrix*origin;
        float height = clamp(roofPoint.y - max(0.,origin.y), 0., 1.5);
        float phase = origin.x*1.55 + origin.z*.82;
        float gust = .44*sin(phase-clock*2.) + .23*sin(.63*phase-clock*3.67);
        float sway = .25*height*height*gust*(1.+weather*.48);
        roofPoint.xyz += vec3(sway, -.20*abs(sway), .44*sway);
      ` : ''}
      vec4 mvPosition = viewMatrix*roofPoint;
      gl_Position = projectionMatrix*mvPosition;`)
      // The lighting and distance shaders need the same bent position as projection.
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = roofPoint;');
}

function canopyLighting(mat, atlas, clock, weather, isGround) {
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { roofAtlas: {value: atlas}, clock, weather });
    projectMeadow(shader, clock, weather, { bend: !isGround, sampleCanopy: true });
    shader.fragmentShader = 'uniform sampler2D roofAtlas; uniform float clock,weather; varying vec3 meadow;\n'
      + shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec2 p=vec2(meadow.x,-meadow.z);
        vec2 st=clamp((p+vec2(5.,3.))/13.,.001,.999);
        vec2 uv=vec2(.5*st.x,1.-.5*st.y);
        vec3 dry=texture2D(roofAtlas,uv,1.).rgb, wet=texture2D(roofAtlas,uv+vec2(.5,-.5),1.).rgb;
        float cloud=.91+.09*sin(p.x*1.8+p.y*.72-clock*.32+sin(p.y*.97+clock*.13));
        vec3 baked=mix(dry*cloud,wet,weather);
        ${isGround ? 'outgoingLight=baked*.84;' : `
          float source=max(.04,dot(diffuseColor.rgb,vec3(.22,.66,.12)));
          float lightLevel=dot(baked,vec3(.22,.66,.12));
          vec3 transmitted=diffuseColor.rgb*(.08+1.8*lightLevel)+baked*.20;
          outgoingLight=outgoingLight*cloud*.56+transmitted*min(1.,source*8.);
          float air=1.-exp(-.0016*length(cameraPosition-meadow));
          outgoingLight=mix(outgoingLight,vec3(.18,.26,.34),air);
        `}
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => isGround ? 'roof-ground' : 'roof-foliage';
}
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
    ` + CLOUD_DRIFT + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec2 p = rooftopPoint.xz;
      vec2 n = vec2(sin(49.*p.y + 2.4*sin(11.*p.x) + clock),
                    sin(38.*p.x - 13.*p.y + clock*1.4));
      vec3 eye = normalize(cameraPosition - rooftopPoint);
      vec3 refl = reflect(-eye, normalize(vec3(n.x*(.003+.025*weather),1.,n.y*(.006+.021*weather))));
      vec2 uv = vec2(.5 + atan(refl.x, -refl.z)/2.7925268,
                     (540.-300.*refl.y/max(.025,length(refl.xz)))/630.);
      uv = clamp(uv,.001,.999);
      vec3 reflected = texture2D(vault, driftingCloudUV(uv, clock)).rgb * mix(vec3(.87,.94,.96),vec3(.47,.56,.64),weather);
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
  const { scene: group } = await loadModel(file);
  group.name = 'Overgrown rooftop';
  const presets = Object.fromEntries(['lowWide', 'highWide', 'flowers'].map(name => [name, group.getObjectByName('preset_' + name)]));
  const geometries = new Set(), materials = new Set(), textures = new Set(), instances = [];
  const foliage = [];
  let sky, water, ground;
  const anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 1);
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    if (mesh.isInstancedMesh) instances.push(mesh);
    const mat = mesh.material;
    materials.add(mat);
    for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value);
    if (mat.map) mat.map.anisotropy = anisotropy;
    if (mat.name === 'Painted sky' || mat.name === 'Painted sky still') {
      sky ??= new THREE.MeshBasicMaterial({ map: mat.map ?? mat.emissiveMap, side: THREE.DoubleSide,
        depthWrite: false, fog: false, toneMapped: false });
      mesh.material = sky;
      mesh.renderOrder = -100;
      materials.add(sky);
    } else {
      mesh.receiveShadow = true;
      mesh.castShadow = !['Puddle', 'Crevice', 'Canopy lightmap'].includes(mat.name);
      if (mat.name === 'Puddle') water = mat;
      if (mat.name === 'Canopy lightmap') ground = mat;
      if (mat.name === 'Botanical pigment' || mat.name === 'Flower bank') foliage.push(mesh);
    }
  });
  const clock = { value: 0 }, weather = { value: 0 };
  if (sky) animateSky(sky, clock);
  if (ground?.map) {
    canopyLighting(ground, ground.map, clock, weather, true);
    for (const mat of new Set(foliage.map(mesh => mesh.material))) {
      canopyLighting(mat, ground.map, clock, weather, false);
    }
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    const distance = new THREE.MeshDistanceMaterial();
    for (const mat of [depth, distance]) {
      mat.onBeforeCompile = shader => projectMeadow(shader, clock, weather, { bend: true });
      materials.add(mat);
    }
    for (const mesh of foliage) {
      mesh.customDepthMaterial = depth;
      mesh.customDistanceMaterial = distance;
    }
  }
  if (water && sky?.map) reflectSky(water, sky.map, clock, weather);
  const rain = rainCurtain();
  geometries.add(rain.geometry);
  materials.add(rain.material);
  const fill = new THREE.HemisphereLight('#a9c8ee', '#445651', .48);
  const sun = new THREE.DirectionalLight(RAIN_LIGHT, .45);
  sun.position.set(2.2, 8.2, -19);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(ultra ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: .5, far: 42 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00018;
  sun.shadow.normalBias = .009;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  const beams = [
    shaft([1.56,-.30,-3.9],[6.34,24.8,-53],.78,.108,weather),
    shaft([2.48,-.26,-4.8],[5.71,24.1,-51],.32,.105,weather),
    shaft([.62,-.20,-5.0],[5.35,24.6,-52],.28,.071,weather),
  ];
  for (const beam of beams) {
    group.add(beam);
    geometries.add(beam.geometry);
    materials.add(beam.material);
  }
  const patches = [
    [[1.9,7,-16.7],[1.72,.18,-4.16],2700,14],
    [[.2,7.1,-16],[.52,.25,-5.05],390,7],
    [[3.05,4.85,-14.3],[3.63,1.10,-7.26],440,11],
  ].map(([pos, aim, power, angle]) => {
    const lamp = new THREE.SpotLight('#ffdcaa',power,0,THREE.MathUtils.degToRad(angle)/2,.7);
    lamp.position.fromArray(pos);
    lamp.target.position.fromArray(aim);
    group.add(lamp,lamp.target);
    return { lamp, power };
  });
  group.add(fill, sun, sun.target, rain);
  scene.add(group);
  if (renderer) renderer.shadowMap.needsUpdate = true;

  function update(t = 0, rainAmount = 0) {
    const amount = THREE.MathUtils.clamp(rainAmount, 0, 1);
    if (foliage.length && ground?.map && (clock.value !== t || weather.value !== amount)) {
      sun.shadow.needsUpdate = true;
    }
    // A preceding split pass may have consumed the renderer-wide shadow request.
    if (renderer && sun.shadow.needsUpdate) renderer.shadowMap.needsUpdate = true;
    clock.value = rain.material.uniforms.time.value = t;
    weather.value = rain.material.uniforms.amount.value = amount;
    rain.visible = amount > .001;
    sky?.color.copy(CLEAR).lerp(OVERCAST, amount * .79).multiplyScalar(.79);
    beams.forEach(beam => { beam.visible = amount < .999; });
    for (const {lamp,power} of patches) lamp.intensity = power*(1-amount);
    sun.intensity = THREE.MathUtils.lerp(.48, .24, amount);
    fill.intensity = THREE.MathUtils.lerp(.49, .62, amount);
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
