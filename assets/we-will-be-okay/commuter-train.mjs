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
export async function loadCommuterStock(loader, anisotropy) {
  const { scene } = await loader.loadAsync(MODEL.href);
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const translucent = mesh.material.transparent;
    mesh.castShadow = mesh.receiveShadow = !translucent;
    if (translucent) mesh.material.depthWrite = false;
    if (mesh.material.map) mesh.material.map.anisotropy = anisotropy;
    // The clearcoat's glint along the curved upper skin clipped to a flat white band
    // under the overcast key (0:36). Spread it so the stainless keeps its shading.
    if (mesh.material.name.startsWith('Brushed stainless')) {
      mesh.material.roughness = Math.max(mesh.material.roughness, .5);
      mesh.material.clearcoat = Math.min(mesh.material.clearcoat ?? 0, .1);
      mesh.material.clearcoatRoughness = .5;
    }
    if (mesh.material.normalMap) mesh.material.normalMap.anisotropy = anisotropy;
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
