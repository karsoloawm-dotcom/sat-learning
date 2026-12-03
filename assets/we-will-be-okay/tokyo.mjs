import * as THREE from './vendor/three.module.min.mjs';
import { GLTFLoader } from './vendor/GLTFLoader.mjs';
import { addRooftop, shaft } from './rooftop.mjs';
import { finishDistrict } from './district-grade.mjs';
import { createStorm } from './storm.mjs';
import { createScenes } from './scenes.mjs';
import { CAR_PITCH, TABATA_FRONT_Y, TABATA_TRACK_X, createCommuterCars, loadCommuterStock } from './commuter-train.mjs';

const FOV = 43;
const W = 1280;
const H = 720;
const ROOT = new URL('./3d/', import.meta.url);
// The hosted build splits GLBs above Netlify's 10 MB per-file guidance into numbered parts listed in parts.json
// (tools/build-site.mjs). Without that file (a local checkout) the whole GLB loads as usual.
let partList;
async function splitModel(file) {
  partList ??= fetch(new URL('parts.json', ROOT)).then(response => response.ok ? response.json() : {}).catch(() => ({}));
  const count = (await partList)[file];
  if (!count) return null;
  const parts = await Promise.all(Array.from({ length: count }, async (_, i) => {
    const response = await fetch(new URL(file + '.' + i, ROOT));
    if (!response.ok) throw new Error('Missing part ' + i + ' of ' + file);
    return response.arrayBuffer();
  }));
  return new Blob(parts).arrayBuffer();
}
const LIGHT = new THREE.Color('#ffdab1');
const AERIAL_HAZE = new THREE.Color('#a8bdcc');
const V = (x, y, height) => new THREE.Vector3(x, height, -y);
const mix = (a, b, p) => a + (b - a) * p;
const easing = p => p * p * (3 - 2 * p);

const SHOTS = {
  roofRain: {
    set: 'rooftop', start: [.1, -11.4, 25.65], end: [-.65, 2.9, 25.9],
    from: [.45, 10, 25.55], to: [.12, 11.7, 25.7], fov: 49, mist: .0105, light: .1,
    shadow: [0, 2, 24, 24], direction: [-26, -9, 33],
  },
  roofLight: {
    set: 'rooftop', start: [-1.26, 4.1, 24.62], end: [.95, 12.1, 27.1],
    from: [.15, 10.35, 25.84], to: [.04, 16, 25.73], fov: 52, mist: .0065, light: .87,
    shadow: [0, 8, 24, 23], direction: [13, 20, 9],
  },
  tokyoHigh: {
    set: 'tokyo', start: [107, -89, 920], end: [-99, -279, 676],
    from: [-67, 49, 2], to: [-126, 39, 28], fov: 47, mist: .00038, light: .32,
    shadow: [-120, 10, 20, 476], direction: [60, 80, 59],
  },
  tokyoLow: {
    set: 'tokyo', start: [53, -345, 286], end: [68, -134, 124],
    from: [-141, 43, 77], to: [-148, 31, 58], fov: 44, mist: .0013, light: .88,
    shadow: [-130, 36, 40, 362], direction: [85, 68, 35], sunBlock: [-155,-32],
  },
  tabataRain: {
    set: 'tabata', start: [1.66, -9.1, 2.39], end: [-1.1, 6.8, 4.14],
    from: [-.6, 23, 4.4], to: [-4, 23, 4.0], fov: 52, mist: .014, light: .19,
  },
  // The re-edit's shots; scenes.mjs adds their pieces (train timing, fence, vending machine and flood).
  carriage: {
    set: 'tabata', start: [-14.5, -6.5, 1.75], end: [-14.5, -6.5, 1.75],
    from: [0, -4.5, 1.55], to: [0, -4.5, 1.55], fov: 50, mist: .014, light: .19,
  },
  vending: {
    set: 'tabata', start: [4.3, -16.9, 1.0], end: [4.25, -16.8, 1.0],
    from: [3.2, -14.2, .7], to: [3.2, -14.2, .7], fov: 40, mist: .012, light: .32,
  },
  roofWide: {
    set: 'rooftop', start: [4.6, -6.2, 27.9], end: [4.15, -4.6, 27.55],
    from: [-.5, 7, 24.5], to: [-.3, 8.6, 24.5], fov: 52, mist: .0105, light: .1,
    shadow: [0, 2, 24, 24], direction: [-26, -9, 33],
  },
  // The sunrise over the river and bridge, with Tokyo Tower out of frame.
  riverSun: {
    set: 'tokyo', start: [200, 150, 45], end: [188, 128, 43],
    from: [270, -300, 6], to: [262, -300, 6], fov: 50, mist: .0012, light: .9,
    shadow: [120, -60, 10, 300], direction: [85, 68, 35], sunBlock: [237,24],
  },
  roofsSun: {
    set: 'tokyo', start: [120, 320, 30], end: [132, 300, 31],
    from: [180, -200, 8], to: [170, -200, 8], fov: 50, mist: .0012, light: .9,
    shadow: [150, 80, 10, 300], direction: [85, 68, 35], sunBlock: [149,-94],
  },
  // Tracks along the rail toward the gate and stops where the storm's bead shot picks up.
  fencePush: {
    set: 'rooftop', start: [-1.95, -4.6, 25.25], end: [-1.2, .6, 25.1], noActor: true,
    from: [-.7, 9.76, 25.45], to: [.25, 9.76, 25.55], fov: 42, mist: .0105, light: .1,
    shadow: [0, 2, 24, 24], direction: [-26, -9, 33],
  },
  // Locked: the dawn train shows only as light travelling over the wet paving (scenes.mjs).
  tabataMorning: {
    set: 'tabata', start: [-2.3, 15.3, 6.23], end: [-2.3, 15.3, 6.23],
    from: [-16, 43.2, 2.7], to: [-16, 43.2, 2.7], fov: 48, mist: .011, light: .96,
    shadow: [-10, 26, 4, 38], direction: [-49, 65, 17],
  },
};

function cloudTexture(sun) {
  const sky = document.createElement('canvas');
  sky.width = 512;
  sky.height = 256;
  const pen = sky.getContext('2d');
  const image = pen.createImageData(sky.width, sky.height);
  // Deterministic cloud banks. Sampling the same density field for both skies
  // keeps their edges in register through the storm's change of light.
  const noise = new Float32Array(4096);
  let seed = 1129;
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noise[i] = seed / 4294967296;
  }
  function layer(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    const a = easing(x-i), b = easing(y-j);
    const row = ((j & 63) << 6), next = (((j+1) & 63) << 6);
    return mix(mix(noise[row+(i&63)],noise[row+((i+1)&63)],a),
               mix(noise[next+(i&63)],noise[next+((i+1)&63)],a),b);
  }
  const top = sun ? [65,115,150] : [38,67,96];
  const horizon = sun ? [245,205,158] : [141,169,186];
  const shadow = sun ? [95,113,136] : [48,70,94];
  const lip = sun ? [255,224,183] : [171,195,209];
  for (let y = 0; y < sky.height; y++) {
    const t = y / (sky.height - 1);
    for (let x = 0; x < sky.width; x++) {
      const u = x / sky.width;
      const v = t + .09 * layer(5*u,3*t);
      const broad = layer(4*u+3,8*v+1);
      const density = .53*broad + .27*layer(9*u,18*v) + .14*layer(22*u,46*v) + .06*layer(56*u,106*v);
      const aperture = Math.exp(-((u-.74)**2*16+(t-.40)**2*35));
      const body = THREE.MathUtils.smoothstep(density - .19*aperture, .35, .57);
      const rim = Math.exp(-((density-.44-.16*aperture)**2)*160) * (.47+.53*aperture);
      const haze = THREE.MathUtils.smoothstep(t,.20,.83);
      const i = (y*sky.width+x)*4;
      for (let c=0; c<3; c++) {
        const air = mix(top[c], horizon[c], haze);
        const cloud = mix(shadow[c], lip[c], rim);
        image.data[i+c] = mix(air, cloud, body*(1-.82*haze)) + aperture*(sun ? 17 : 7);
      }
      image.data[i+3] = 255;
    }
  }
  pen.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(sky);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function umbrella() {
  const group = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: '#252e43', roughness: .83 });
  const fabric = new THREE.MeshStandardMaterial({ color: '#d56c55', roughness: .54, side: THREE.DoubleSide });
  const add = (geometry, material, y) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  };
  add(new THREE.CylinderGeometry(.235, .3, .79, 9), coat, .86);
  add(new THREE.SphereGeometry(.126, 10, 8), coat, 1.39);
  add(new THREE.ConeGeometry(.7, .35, 9, 2, true), fabric, 1.67);
  add(new THREE.CylinderGeometry(.013, .013, .62, 6), coat, 1.36);
  for (const side of [-1, 1]) {
    const boot = add(new THREE.CylinderGeometry(.081, .067, .56, 7), coat, .26);
    boot.position.x = side*.115;
    boot.rotation.z = side*.095;
  }
  return group;
}

function releaseScene(scene) {
  const materials = new Set();
  const textures = new Set();
  scene.traverse(obj => {
    if (!obj.isMesh) return;
    obj.geometry.dispose();
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      materials.add(mat);
      for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value);
    }
  });
  materials.forEach(mat => mat.dispose());
  textures.forEach(texture => {
    texture.dispose();
    texture.image?.close?.();
  });
}

function reflectWater(root) {
  const time = {value: 0};
  const sun = {value: 0};
  // Planar reflection and ripples, used only by the storm shot (storm.mjs); mirrorMix 0 leaves the puddles as before.
  const mirror = {value: null};
  const mirrorMatrix = {value: new THREE.Matrix4()};
  const mirrorMix = {value: 0};
  const ripples = {value: [new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0)]};
  const split = {value: new THREE.Vector3(0, 0, 0)};
  const water = new Set();
  root.traverse(obj => {
    if (obj.isMesh && obj.material.name.startsWith('water')) water.add(obj.material); // Blender exports 'water.001'
  });
  for (const mat of water) {
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { wwboTime: time, wwboSun: sun, wwboMirror: mirror, wwboMirrorMatrix: mirrorMatrix, wwboMirrorMix: mirrorMix, wwboRipples: ripples, wwboSplit: split });
      shader.vertexShader = 'varying vec3 surfacePoint;\n' + shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nsurfacePoint = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
      shader.fragmentShader = 'varying vec3 surfacePoint; uniform float wwboTime; uniform float wwboSun; uniform sampler2D wwboMirror;'
        + ' uniform mat4 wwboMirrorMatrix; uniform float wwboMirrorMix; uniform vec4 wwboRipples[3]; uniform vec3 wwboSplit;\n'
        + shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 eye = normalize(cameraPosition - surfacePoint);
          float grazing = pow(1.0 - max(0., eye.y), 1.9);
          float wrinkle = sin(surfacePoint.x*52.+sin(surfacePoint.z*79.)*1.8)*.035;
          float fleck = pow(.5+.5*sin(surfacePoint.z*84.+wwboTime*1.8+surfacePoint.x*21.), 21.);
          vec3 sky = mix(vec3(.09,.15,.22), vec3(.23,.35,.41), wwboSun);
          vec3 reflected = reflect(-eye, normalize(vec3(wrinkle, 1., wrinkle*.5)));
          float flare = pow(max(0., dot(reflected, normalize(vec3(.54,.38,-.65)))), 16.);
          outgoingLight = mix(outgoingLight, sky, .23+.48*grazing)
            + vec3(.7,.45,.24)*wwboSun*flare*.48 + fleck*grazing*.015;
          if (wwboMirrorMix > 0.) {
            // Expanding ring packets (x, z, start time, strength) bend the mirrored image and catch the light.
            vec2 bend = vec2(0.); float crest = 0.;
            for (int i = 0; i < 3; i++) {
              vec4 drop = wwboRipples[i];
              float age = wwboTime - drop.z;
              if (age <= 0. || drop.w <= 0.) continue;
              vec2 away = surfacePoint.xz - drop.xy;
              float d = length(away), front = .05 + age*.34, behind = front - d;
              float packet = smoothstep(-.025, .0, behind) * exp(-max(behind, 0.)*7.) * exp(-age*1.05) / (1. + d*3.);
              float slope = cos(behind*118.) * packet * drop.w;
              bend += normalize(away + 1e-5) * slope; crest += max(slope, 0.);
            }
            vec4 projected = wwboMirrorMatrix * vec4(surfacePoint, 1.);
            vec3 mirrored = texture2D(wwboMirror, projected.xy / projected.w + bend*.035).rgb;
            // The paver seam splits the reflection for a moment: grey storm on the near side, gold on the far side.
            float far = smoothstep(-.012, .012, wwboSplit.x - surfacePoint.z);
            vec3 tint = mix(vec3(.78,.84,.92), mix(vec3(.72,.8,.9), vec3(1.32,1.02,.62), far), wwboSplit.y);
            tint = mix(tint, vec3(1.12,1.,.84), wwboSplit.z);
            outgoingLight = mix(outgoingLight, mirrored*tint*.56, wwboMirrorMix*(.52 + .3*grazing)) + crest*vec3(.55,.6,.62)*.45;
          }
          #include <opaque_fragment>`);
    };
  }
  return { time, sun, mirror, mirrorMatrix, mirrorMix, ripples, split };
}

function weather(pen, frame, mode) {
  const {time, reduced} = frame;
  const daylight = mode.light > .7;
  const aerial = mode.set === 'tokyo';
  const frameTime = reduced ? 0 : time;
  if (daylight || aerial) {
    const x = mode === SHOTS.roofLight ? 772 : 1038;
    const y = aerial ? 116 : 225;
    const size = aerial ? 750 : 600;
    const wash = pen.createRadialGradient(x, y, 0, x, y, size);
    wash.addColorStop(0, daylight ? '#ffe7b92b' : '#afcee21c');
    wash.addColorStop(.42, daylight ? '#ffddaa0c' : '#bed4df0a');
    wash.addColorStop(1, '#c5d5e500');
    pen.fillStyle = wash;
    pen.fillRect(0, 0, W, H);
  }
  if (aerial) {
    // Atmospheric depth: the near blocks sit under cloud shade, the haze glows behind them.
    const near = pen.createLinearGradient(0, 330, 0, H);
    near.addColorStop(0, '#08101e00');
    near.addColorStop(1, '#08101e5c');
    pen.fillStyle = near;
    pen.fillRect(0, 0, W, H);
  }
  if (!aerial && !daylight) {
    pen.beginPath();
    for (let i=0; i<(reduced ? 36 : 130); i++) {
      const d = (i*29%103)/103;
      const x = ((i*197.221-frameTime*(21+d*47))%W+W)%W;
      const y = (i*117.027+frameTime*(125+157*d))%H;
      pen.moveTo(x, y);
      pen.lineTo(x-2-5*d, y+6+16*d);
    }
    pen.strokeStyle = '#c6e5ff46';
    pen.lineWidth = .78;
    pen.stroke();
  }
  const edge = pen.createRadialGradient(653, 327, 279, 640, 360, 761);
  edge.addColorStop(0, '#0b1d3100');
  edge.addColorStop(1, daylight ? '#25364a38' : '#0e1c365d');
  pen.fillStyle = edge;
  pen.fillRect(0, 0, W, H);
}

export function createTokyoRenderer(redraw) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, .06, 5400);
  const scene = new THREE.Scene();
  const sky = [cloudTexture(false), cloudTexture(true)];
  const overcast = new THREE.HemisphereLight('#9bcaf6', '#304d64', 1.65);
  const sun = new THREE.DirectionalLight(LIGHT, 2.8);
  sun.shadow.bias = -.00013;
  sun.shadow.radius = 2;
  const lanterns = [-2.57, 2.87].map(x => {
    const light = new THREE.PointLight('#ffc478', 12.2, 7.7, 2);
    light.position.copy(V(x, 11.45, 25.02));
    scene.add(light);
    return light;
  });
  const actor = umbrella();
  scene.add(overcast, sun, sun.target, actor);
  const storm = createStorm({ renderer, scene, camera, sun, overcast, lanterns, sky, actor, attach: set => attach(set) });
  const scenes = createScenes({ renderer, scene, camera });
  // A gap in the cloud deck lights one block. Its footprint is evaluated in the
  // district materials, and its visible air volume uses the rooftop shaft model.
  const beamFoot = { value: new THREE.Vector2() };
  const sunbreak = shaft([0,0,0], [170,70,-136], 35, .0035, { value: 0 });
  const beamGroup = new THREE.Group();
  beamGroup.add(sunbreak.mesh);
  scene.add(beamGroup);
  beamGroup.visible = false;
  scene.fog = new THREE.FogExp2('#afc4cd');
  const loader = new GLTFLoader();
  const models = new Map();
  const rooftopModels = new Map();
  let current, previousShot, commuterStock, disposed = false, failed = false, ultra = false;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const trainReady = loadCommuterStock(loader, anisotropy, sky[0].image).then(stock => {
    if (disposed) {
      releaseScene(stock);
      return null;
    }
    commuterStock = stock;
    scenes.setTrainCars(createCommuterCars(5, stock));
    redraw();
    return stock;
  }).catch(error => {
    if (!disposed) console.warn('Could not load commuter stock', error);
    return null;
  });
  renderer.domElement.addEventListener('webglcontextlost', () => { failed = true; redraw(); });
  renderer.domElement.addEventListener('webglcontextrestored', () => { failed = false; redraw(); });

  function load(set, high = false) {
    const key = set + (high ? '-ultra' : '');
    if (!models.has(key)) {
      const model = {};
      models.set(key, model);
      model.ready = splitModel(key + '.glb').then(data => data
        ? loader.parseAsync(data, ROOT.href)
        : loader.loadAsync(new URL(key + '.glb', ROOT).href)).then(async ({ scene: root }) => {
        const train = root.getObjectByName('Train');
        const stock = train ? await trainReady : null;
        if (disposed) {
          releaseScene(root);
          return;
        }
        model.root = root;
        root.traverse(obj => {
          if (!obj.isMesh) return;
          obj.castShadow = !obj.name.startsWith('Floor') && !obj.material.name.startsWith('water');
          obj.receiveShadow = true;
          if (obj.material.map) obj.material.map.anisotropy = anisotropy;
        });
        if (set !== 'rooftop') model.district = finishDistrict(root, set, beamFoot, scenes.pavingUniforms);
        model.train = train;
        if (train && stock) {
          // Keep the motion pivot from either GLB. The original meshes share the location atlas.
          for (const child of train.children) child.visible = false;
          model.commuterCars = createCommuterCars(2, stock);
          model.commuterCars.forEach((car, i) => {
            car.position.copy(V(TABATA_TRACK_X, TABATA_FRONT_Y - i*CAR_PITCH, 0));
            train.add(car);
          });
        }
        model.water = reflectWater(root);
        redraw();
      }).catch(error => {
        if (!disposed) console.warn('Could not load Tokyo scene ' + key, error);
      });
    }
    return models.get(key);
  }

  function attach(set) {
    const best = load(set, ultra);
    const model = best.root || !ultra ? best : load(set);
    if (!model.root) return null;
    if (current !== model.root) {
      current?.removeFromParent();
      current = model.root;
      scene.add(current);
      previousShot = undefined;
    }
    return model;
  }

  function loadOvergrownRooftop(high) {
    const quality = high ? '4k' : 'auto';
    if (!rooftopModels.has(quality)) {
      const model = { scene: new THREE.Scene() };
      rooftopModels.set(quality, model);
      model.ready = addRooftop(model.scene, { renderer, quality }).then(roof => {
        if (disposed) {
          roof.dispose();
          return;
        }
        const preset = roof.presets.lowWide;
        model.camera = preset.clone();
        model.start = preset.getWorldPosition(new THREE.Vector3());
        model.forward = preset.getWorldDirection(new THREE.Vector3());
        preset.getWorldQuaternion(model.camera.quaternion);
        model.roof = roof;
        redraw();
      }).catch(error => {
        if (!disposed) console.warn('Could not load overgrown rooftop', quality, error);
      });
    }
    return rooftopModels.get(quality);
  }

  function drawOvergrownRooftop(pen, frame) {
    const best = loadOvergrownRooftop(ultra);
    const { scene: rooftopScene, roof, camera: openingCamera, start, forward } = best.roof || !ultra ? best : loadOvergrownRooftop(false);
    if (!roof) return false;

    const travel = frame.reduced ? 0 : .72 * easing(frame.progress);
    openingCamera.position.copy(start).addScaledVector(forward, travel);
    // Preserve the shared renderer's shadow settings for the other locations.
    const shadows = renderer.shadowMap;
    const { enabled, needsUpdate } = shadows;
    try {
      shadows.enabled = true;
      roof.update(frame.reduced ? 0 : frame.local, 0);
      renderer.render(rooftopScene, openingCamera);
      pen.drawImage(renderer.domElement, 0, 0, W, H);
      return true;
    } finally {
      shadows.enabled = enabled;
      shadows.needsUpdate = needsUpdate;
    }
  }

  return {
    prepare() {
      return Promise.all([
        trainReady,
        loadOvergrownRooftop(ultra).ready,
        ...['rooftop', 'tabata', 'tokyo'].map(set => load(set, ultra).ready),
      ]);
    },
    setQuality(value) {
      ultra = value;
      renderer.setPixelRatio(1);
      previousShot = undefined;
    },
    draw(pen, frame, width, height) {
      if (failed || disposed) return false;
      if (renderer.domElement.width !== width || renderer.domElement.height !== height) {
        renderer.setSize(width, height, false);
      }
      if (frame.mode === 'overgrownRooftopSun') return drawOvergrownRooftop(pen, frame);
      if (frame.mode === 'storm') {
        previousShot = undefined;
        beamGroup.visible = false;
        scenes.hide();
        return storm.draw(pen, frame, ultra);
      }
      storm.hide();
      const extra = scenes.use(frame.mode);
      const shot = SHOTS[frame.mode];
      const model = attach(shot.set);
      if (!model) return false;
      const p = easing(frame.progress) * (frame.reduced ? .26 : 1);
      camera.position.copy(V(...shot.start)).lerp(V(...shot.end), p);
      const focus = V(...shot.from).lerp(V(...shot.to), p);
      camera.up.set(0, 1, 0);
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(focus);
      scene.fog.density = shot.mist;
      scene.fog.color.set(shot === SHOTS.tabataMorning ? '#cfb19d' : shot.light > .7 ? '#b8bbc5' : '#6889a2');
      scene.background = shot === SHOTS.tokyoLow ? AERIAL_HAZE : sky[shot.light > .7 ? 1 : 0];
      if (previousShot !== shot) {
        previousShot = shot;
        const warm = shot.light > .7;
        const shadows = !!shot.shadow;
        const resolution = ultra ? 4096 : 2048;
        renderer.shadowMap.enabled = shadows;
        sun.castShadow = shadows;
        overcast.intensity = warm ? 1.00 : 1.42;
        sun.color.set(warm ? '#ffcb92' : '#b2d6f5');
        beamGroup.visible = !!shot.sunBlock;
        if (shot.sunBlock) {
          beamFoot.value.fromArray(shot.sunBlock);
          beamGroup.position.set(beamFoot.value.x, 0, beamFoot.value.y);
        }
        lanterns.forEach(light => { light.visible = shot.set === 'rooftop'; light.intensity = warm ? 5 : 12.2; });
        if (shadows) {
          const [x,y,z,span] = shot.shadow;
          const center = V(x,y,z);
          const direction = V(...shot.direction).normalize();
          sun.position.copy(center).addScaledVector(direction, span*1.9);
          sun.target.position.copy(center);
          if (sun.shadow.mapSize.x !== resolution) {
            sun.shadow.map?.dispose();
            sun.shadow.map = null;
            sun.shadow.mapSize.set(resolution,resolution);
          }
          const shadowCamera = sun.shadow.camera;
          Object.assign(shadowCamera,{left:-span,right:span,top:span,bottom:-span,near:.1,far:span*4.5});
          shadowCamera.updateProjectionMatrix();
          sun.shadow.normalBias = shot.set === 'tokyo' ? .34 : .07;
          renderer.shadowMap.needsUpdate=true;
        } else {
          sun.position.copy(focus).add(V(55, 95, 47));
          sun.target.position.copy(focus);
        }
      }
      sun.intensity = mix(.66, 3.65, shot.light) * (1 + frame.pulse*.06);
      if (beamGroup.visible) sunbreak.update(frame.reduced ? 0 : frame.time, 0);
      if (model.district) model.district.breakLight.value = Number(beamGroup.visible);
      model.water.time.value = frame.reduced ? 0 : frame.time;
      model.water.sun.value = shot.light;
      if (model.train) {
        model.train.position.z = extra?.train ? -extra.train(frame.local) : 38 - 81*p;
        model.train.visible = !extra?.hideTrain;
      }
      actor.visible = shot.set === 'rooftop' && shot.light < .5 && !shot.noActor;
      if (actor.visible) actor.position.copy(V(.78 + .25*p, 8.6 + 2.5*p, 24.03));
      extra?.before(frame, model);
      scenes.reflectPaving(frame.mode, ultra);
      renderer.render(scene, camera);
      pen.drawImage(renderer.domElement, 0, 0, W, H);
      weather(pen, frame, shot);
      extra?.after(pen, frame, model);
      return true;
    },
    dispose() {
      disposed = true;
      for (const { root, commuterCars } of models.values()) {
        commuterCars?.forEach(car => car.removeFromParent());
        if (root) releaseScene(root);
      }
      for (const { roof } of rooftopModels.values()) roof?.dispose();
      releaseScene(actor);
      storm.dispose();
      scenes.dispose();
      if (commuterStock) releaseScene(commuterStock);
      sunbreak.mesh.geometry.dispose();
      sunbreak.mesh.material.dispose();
      sky.forEach(texture => texture.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
