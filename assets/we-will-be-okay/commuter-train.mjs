import * as THREE from './vendor/three.module.min.mjs';

const MODEL = new URL('./3d/commuter-train.glb', import.meta.url);
const STOCK = ['Lead_cab', 'Intermediate_coach', 'Tail_cab'];

// Blender's +Y becomes Three's -Z. The original Tabata track and shot timing
// stay in station metres, including the seat used by the passenger overlay.
export const CAR_PITCH = 20;
export const TABATA_TRACK_X = -8;
export const TABATA_FRONT_Y = 25;
const PASSENGER_WINDOW_Z = 5.77;
const WINDOW_STATIONS = [-8.64, -5.96, -4.77, -3.65, -1.42, -.17, .97, 3.36, 4.55, PASSENGER_WINDOW_Z, 8.55];
export const TABATA_PASSENGER_Y = TABATA_FRONT_Y - PASSENGER_WINDOW_Z;
export const TABATA_WINDOW_STATIONS = [TABATA_FRONT_Y, TABATA_FRONT_Y - CAR_PITCH]
  .flatMap(center => WINDOW_STATIONS.map(z => center - z));

// One export serves both tiers and locations. The film renderer owns the
// template's geometry and materials, which are shared by all car clones.
function commuterEnvironment(clouds) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const pen = canvas.getContext('2d');
  const sky = pen.createLinearGradient(0,0,0,512);
  for (const [at,color] of [[0,'#73879a'],[.32,'#c1cbd4'],[.46,'#d5dee3'],
    [.55,'#74868f'],[.71,'#26353e'],[1,'#151f27']]) sky.addColorStop(at,color);
  pen.fillStyle = sky;
  pen.fillRect(0,0,1024,512);
  if (clouds) {
    pen.globalAlpha = .48;
    pen.drawImage(clouds,0,0,1024,278);
    pen.globalAlpha = 1;
  }
  // Broad skyline reflections catch across several doors at grazing angles.
  // The shapes are deliberately soft because the brushed sheet blurs the reflection.
  let seed = 2147;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296);
  for (let x=-32;x<1024;) {
    const width = 16+random()*43;
    const height = 25+random()*72;
    const y = 271-height;
    pen.fillStyle = ['#3b4853','#535f67','#637682','#34424d'][Math.floor(random()*4)];
    pen.fillRect(x,y,width,height);
    pen.fillStyle = '#92a3ad';
    for (let floor=y+7;floor<266;floor+=7) {
      for (let bay=x+5;bay<x+width-4;bay+=6) {
        if (random()<.24) pen.fillRect(bay,floor,2,2);
      }
    }
    x += width + 2 + random()*9;
  }
  const environment = new THREE.CanvasTexture(canvas);
  environment.colorSpace = THREE.SRGBColorSpace;
  environment.mapping = THREE.EquirectangularReflectionMapping;
  return environment;
}

export async function loadCommuterStock(loader, anisotropy, clouds) {
  const { scene } = await loader.loadAsync(MODEL.href);
  const environment = commuterEnvironment(clouds);
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const material = mesh.material;
    const translucent = material.transparent;
    mesh.castShadow = mesh.receiveShadow = !translucent;
    if (translucent) material.depthWrite = false;
    if (material.map) material.map.anisotropy = anisotropy;
    if (material.normalMap) material.normalMap.anisotropy = anisotropy;
    if (/stainless|roof and equipment|windscreen|carriage glass/.test(material.name)) {
      material.envMap = environment;
      material.envMapIntensity = material.name.includes('stainless') ? 1.34 : .92;
    }
    // At 0:46.5 the lit windows and the umbrella lead: the sheet sits a little under full value
    // (a soft sky band on its upper curve keeps it reading as stainless), and the pale end fascia
    // in the gangway doesn't pop.
    if (material.name.startsWith('Painted driver cab fascia')) material.color.multiplyScalar(.42);
    if (material.name.startsWith('Brushed stainless')) {
      material.color.multiplyScalar(.8);
      // The key's highlight along the curved upper skin clipped to a flat white band
      // at 0:36. Roll off only the peak; the brushed reflections stay as they are.
      material.customProgramCacheKey = () => 'commuter-stainless';
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          float upness = dot(normal, normalize(mat3(viewMatrix) * vec3(0., 1., 0.)));
          outgoingLight += vec3(.5,.58,.68) * .4 * smoothstep(.2, .5, upness) * (1. - smoothstep(.75, .95, upness));
          float hot = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
          if (hot > .55) outgoingLight *= (.55 + (hot - .55) / (1. + (hot - .55) * 3.)) / hot;
          #include <opaque_fragment>`);
      };
    }
  });
  return scene;
}

export function createCommuterCars(count, stock) {
  const [lead, coach, tail] = STOCK.map(name => {
    const template = stock.getObjectByName(name);
    if (!template) throw new Error('Missing commuter stock: ' + name);
    return template;
  });
  return Array.from({ length: count }, (_, i) => (i === 0 ? lead : i === count - 1 ? tail : coach).clone(true));
}
