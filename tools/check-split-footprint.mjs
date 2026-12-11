import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Exercise populate without WebGL or CDN downloads.
let failedFile;
const disposed = [];
class Loader {
  setMeshoptDecoder() { return this; }
  async loadAsync(url) {
    const file = new URL(url).pathname.split('/').pop();
    if (file === failedFile) throw new Error('simulated missing lot');
    const mesh = { isMesh: true, geometry: { dispose() { disposed.push(file); } },
      material: { dispose() {} } };
    return { scene: { updateMatrixWorld() {}, traverse(visit) { visit(mesh); } } };
  }
}
globalThis.mockBuildingLoader = Loader;
registerHooks({ resolve(specifier, context, next) {
  if (specifier.endsWith('/GLTFLoader.js'))
    return { url: 'data:text/javascript,export const GLTFLoader=globalThis.mockBuildingLoader', shortCircuit: true };
  if (specifier.endsWith('/meshopt_decoder.module.js'))
    return { url: 'data:text/javascript,export const MeshoptDecoder={}', shortCircuit: true };
  return next(specifier, context);
} });
const { populate } = await import('../assets/unmei-buildings/detail.mjs');
const T = {
  Box3: class { setFromObject() { return this; } getSize() { return {x:1,y:1,z:1}; } },
  Vector3: class {}, Color: class {},
  Object3D: class { position={set(){}}; scale={set(){}}; rotation={};
    matrix={clone(){return this;},multiply(){return this;}}; updateMatrix(){} },
  InstancedMesh: class { constructor(geometry){this.geometry=geometry;}
    setMatrixAt(){} setColorAt(){} computeBoundingSphere(){} }
};
// The 18 m frontage splits into a shop and a townhouse, both unmirrored.
const row = { p:[[-9,-3.5],[9,-3.5],[9,3.5],[-9,3.5]], center:[0,0],
  area:126, h:9, seed:.13, start:3, end:9 };
for (failedFile of ['2-koenji-shop.glb', undefined]) {
  const batches = [];
  const geometry = {index:{array:Uint16Array.from({length:12},(_,i)=>i)},
    setDrawRange(start,count){this.count=count;}};
  await populate(T, {name:'xing',gp:{add(batch){batches.push(batch.name);}},
    detailRows:[row],buildingGeometry:geometry,ROADS:[],detailCleanup:[]},
    [[-30,-10],[30,-10]], (x,y)=>Math.abs(x)<=9 && Math.abs(y)<=3.5);
  const visible = [...geometry.index.array.slice(0,geometry.count)];
  if (failedFile) {
    assert.deepEqual(batches, []);
    assert.deepEqual(visible,[0,1,2,3,4,5,6,7,8,9,10,11]);
    assert.deepEqual(disposed,['7-modern-townhouse.glb']);
  } else {
    assert.deepEqual(batches.sort(),['OSM 2-koenji-shop','OSM 7-modern-townhouse']);
    assert.deepEqual(visible,[0,1,2,9,10,11]);
  }
}
console.log('Split-footprint fallback and complete replacement passed.');

// Leave room for just the first sibling at the Crossing selection limit.
// All rows use the same test polygon so distance ties preserve input order.
const singles = Array.from({length:55}, (_,i)=>({...row,
  p:[[-3,-3],[3,-3],[3,3],[-3,3]], area:36, seed:i%2 ? .51 : .13,
  start:i*3, end:i*3+3}));
const last = {...row,start:165,end:171};
const geometry = {index:{array:Uint16Array.from({length:171},(_,i)=>i)},
  setDrawRange(start,count){this.count=count;}};
let instances = 0;
class CountedBatch extends T.InstancedMesh {
  constructor(geometry, material, count){super(geometry,material,count);this.count=count;}
}
await populate({...T,InstancedMesh:CountedBatch}, {name:'xing',
  gp:{add(batch){instances+=batch.count;}}, detailRows:[...singles,last],
  buildingGeometry:geometry,ROADS:[],detailCleanup:[]},
  [[-30,-10],[30,-10]], (x,y)=>Math.abs(x)<=9 && Math.abs(y)<=3.5);
assert.equal(instances,55);
assert.deepEqual([...geometry.index.array.slice(0,geometry.count)],[165,166,167,168,169,170]);
console.log('Partial budget selection kept its shell.');

// A landmark's own screens, signs and street glow may only swap when its model commits:
// a failed download keeps the shell and reports nothing, a load hides it and reports the row.
for (failedFile of ['15-station-front-screens.glb', undefined]) {
  const committed = [];
  const landmark = { p:[[-9,-9],[9,-9],[9,9],[-9,9]], center:[0,0], area:324, h:35,
    seed:.7, start:0, end:6, lm:15 };
  const geometry = {index:{array:Uint16Array.from({length:6},(_,i)=>i)},
    setDrawRange(start,count){this.count=count;}};
  await populate(T, {name:'shib', C:{c:[40,0]}, gp:{add(){}}, detailRows:[landmark],
    buildingGeometry:geometry, ROADS:[], detailCleanup:[], onCommit(rows){committed.push(...rows);}},
    [[40,0],[41,0]], ()=>true);
  assert.deepEqual(committed, failedFile ? [] : [landmark]);
  assert.equal(geometry.count, failedFile ? 6 : 0);
}
console.log('Landmark extras swap only with their model.');
