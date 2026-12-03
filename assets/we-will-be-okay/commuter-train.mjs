import * as THREE from './vendor/three.module.min.mjs';
import { mergeGeometries } from './vendor/BufferGeometryUtils.mjs';

// Rail height is y=0. The car faces -Z and turns around its centre over the track.
const HALF_LENGTH = 9.78;
const HALF_WIDTH = 1.28;
export const CAR_PITCH = 20;
const PASSENGER_WINDOW_Z = 5.77;
const WINDOW_STATIONS = [-8.64, -5.96, -4.77, -3.65, -1.42, -.17, .97, 3.36, 4.55, PASSENGER_WINDOW_Z, 8.55];
export const TABATA_TRACK_X = -8;
export const TABATA_FRONT_Y = 25;
export const TABATA_PASSENGER_Y = TABATA_FRONT_Y - PASSENGER_WINDOW_Z;
export const TABATA_WINDOW_STATIONS = [TABATA_FRONT_Y, TABATA_FRONT_Y - CAR_PITCH]
  .flatMap(center => WINDOW_STATIONS.map(z => center - z));

function outline(points) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
  shape.closePath();
  return shape;
}

function makePalette() {
  const standard = (color, roughness, metalness = 0, emissive = 0x000000, emissiveIntensity = 1) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
  return {
    steel: standard(0x9aa7aa, .39, .43),
    trim: standard(0x5c6c70, .38, .47),
    roof: standard(0x546568, .65, .23),
    pale: standard(0xbbc5bc, .53, .18),
    green: standard(0x577d59, .48, .19),
    rubber: standard(0x172325, .74),
    glass: standard(0x273e47, .24, .23, 0x122532, .32),
    light: standard(0xf7dab4, .49, 0, 0xf2c88c, 1.05),
    interior: standard(0x9b8172, .63, 0, 0x987b5e, .55),
    seat: standard(0x594e46, .74, 0, 0x6c5243, .32),
    headlight: standard(0xfff0c7, .27, 0, 0xffe7b4, 3),
    tail: standard(0xc74431, .32, 0, 0xff452d, 1.8),
  };
}

function buildCar(palette, end, pantograph) {
  const car = new THREE.Group();
  car.name = 'Tokyo commuter car';
  const surfaces = new Map();
  const add = (material, geometry) => {
    if (!surfaces.has(material)) surfaces.set(material, []);
    if (geometry.index) {
      const indexed = geometry;
      geometry = indexed.toNonIndexed();
      indexed.dispose();
    }
    surfaces.get(material).push(geometry);
  };
  const box = (material, w, h, d, x, y, z) =>
    add(material, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const beam = (material, from, to, radius, sides = 7) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const direction = b.clone().sub(a);
    const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), sides);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
    add(material, geometry.translate(...a.lerp(b, .5).toArray()));
  };
  const panel = (material, w, h, x, y, z, rotation = 0) => {
    const a = w / 2, b = h / 2, r = Math.min(.10, a*.26, b*.26);
    const geometry = new THREE.ShapeGeometry(outline([
      [-a+r,-b], [a-r,-b], [a,-b+r], [a,b-r], [a-r,b], [-a+r,b], [-a,b-r], [-a,-b+r],
    ]));
    add(material, geometry.rotateY(rotation).translate(x, y, z));
  };
  const { steel, trim, roof, pale, green, rubber, glass, light, interior, seat, headlight, tail } = palette;
  const section = outline([
    [-1.08,.96], [1.08,.96], [1.28,1.17], [1.28,3.07], [1.17,3.31],
    [.96,3.43], [-.96,3.43], [-1.17,3.31], [-1.28,3.07], [-1.28,1.17],
  ]);
  add(steel, new THREE.ExtrudeGeometry(section, { depth: 2*HALF_LENGTH, bevelEnabled: false }).translate(0, 0, -HALF_LENGTH));
  box(roof, 2.20, .10, 19.18, 0, 3.431, 0);
  box(trim, 2.08, .25, 18.9, 0, .93, 0);
  for (const z of [-6.7, 3.5]) {
    box(roof, 1.62, .17, 1.58, 0, 3.54, z);
    for (let i = -4; i <= 4; i++) box(rubber, .036, .015, .72, i*.145, 3.63, z);
  }

  // Four double sliding doors, with a low continuous line of coloured enamel.
  const doors = [-7.20, -2.55, 2.12, 6.95];
  for (const side of [-1, 1]) {
    const rotation = side * Math.PI / 2, x = side * HALF_WIDTH;
    const sidePanel = (m, w, h, y, z, depth) => panel(m, w, h, x + side*depth, y, z, rotation);
    sidePanel(green, 19.44, .22, 1.62, 0, .008);
    sidePanel(pale, 19.44, .035, 1.77, 0, .009);
    for (const y of [1.19, 1.28, 2.98, 3.05]) box(trim, .035, .018, 19.30, x, y, 0);
    doors.forEach(z => {
      sidePanel(rubber, 1.40, 2.00, 2.04, z, .014);
      sidePanel(trim, 1.33, 1.94, 2.05, z, .018);
      sidePanel(green, 1.31, .20, 1.62, z, .019);
      for (const offset of [-.29, .29]) {
        sidePanel(rubber, .46, .69, 2.36, z+offset, .020);
        sidePanel(interior, .38, .61, 2.36, z+offset, .023);
        sidePanel(light, .32, .06, 2.60, z+offset, .025);
        sidePanel(pale, .08, .016, 2.02, z+offset*.36, .026);
      }
      sidePanel(rubber, .024, 1.88, 2.05, z, .027);
      box(trim, .14, .065, 1.38, x, 1.06, z);
    });
    for (const [i, z] of WINDOW_STATIONS.entries()) {
      const width = Math.abs(z) > 8 ? .74 : 1.08;
      const cab = end && z * end > 8;
      sidePanel(rubber, width+.07, .87, 2.22, z, .013);
      sidePanel(cab ? glass : interior, width, .79, 2.22, z, .017);
      if (!cab) {
        sidePanel(light, width-.065, .072, 2.54, z, .019);
        sidePanel(i % 4 === 2 ? glass : light, width*.68, .29, 2.30, z, .019);
        sidePanel(seat, width*.62, .20, 1.98, z+(i % 2 ? .045 : -.045), .021);
        sidePanel(trim, .027, .75, 2.22, z + width*.26, .023);
      }
    }
  }

  for (const face of [-1, 1]) {
    const z = face * HALF_LENGTH;
    const nose = face === end;
    const front = (m, w, h, x, y, offset) => panel(m, w, h, x, y, z + face*offset, face < 0 ? Math.PI : 0);
    front(nose ? pale : trim, 2.47, 2.25, 0, 2.21, .008);
    front(green, 2.45, .28, 0, 1.63, .025);
    if (nose) {
      front(rubber, 2.27, 1.04, 0, 2.63, .028);
      for (const x of [-.56,.56]) {
        front(glass, 1.00, .70, x, 2.65, .035);
        front(trim, .84, .033, x, 2.87, .041);
        beam(rubber, [x-.32,2.37,z+face*.04], [x+.30,2.69,z+face*.04], .013);
        front(rubber, .40, .22, x*1.65, 1.43, .043);
        front(face < 0 ? headlight : tail, .28, .11, x*1.65, 1.43, .051);
      }
      front(rubber,.81,.17,0,3.20,.029);
      for (const x of [-.23,-.16,-.09,.04,.11,.18,.25]) front(light,.039,.061,x,3.20,.036);
      box(trim, 2.25, .18, .27, 0, 1.07, z);
    } else {
      front(rubber, .94, 1.76, 0, 2.00, .075);
      front(trim, .70, 1.59, 0, 2.00, .081);
      front(glass, .38, .68, 0, 2.29, .089);
    }
    box(rubber, .34, .20, .38, 0, .75, z);
  }

  for (const z of [-6.55, 6.55]) {
    box(trim, 1.76, .35, 2.46, 0, .62, z);
    for (const dz of [-.82, .82]) {
      beam(trim, [-.74,.64,z+dz], [.74,.64,z+dz], .088);
      for (const side of [-1,1]) {
        beam(rubber, [side*.57,.64,z+dz], [side*.74,.64,z+dz], .39, 16);
        beam(trim, [side*.74,.64,z+dz], [side*.77,.64,z+dz], .22, 12);
        box(steel, .14, .10, .22, side*.71, .82, z+dz);
      }
    }
  }
  for (const z of [-3,-1.4,1.5,3.7]) box(roof, 1.45, .32, .92, 0, .77, z);
  if (pantograph) {
    const z = 6.6;
    box(roof, 1.14, .14, 1.34, 0, 3.56, z);
    for (const x of [-.40,.40]) {
      const base = [x,3.73,z], knee = [x,4.35,z+.65], contact = [x,5.25,z+.10];
      box(trim, .24, .16, .35, x, 3.70, z);
      beam(trim, base, knee, .046);
      beam(trim, knee, contact, .037);
      beam(rubber, [x,3.75,z-.42], [x,4.36,z+.55], .024);
    }
    beam(rubber, [-.68,5.26,z+.10], [.68,5.26,z+.10], .038);
  }

  for (const [material, parts] of surfaces) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = mesh.receiveShadow = true;
    car.add(mesh);
    parts.forEach(part => part.dispose());
  }
  return car;
}

// Unpowered middle cars share geometry within a consist. Both existing shots share this stock design.
export function createCommuterCars(count) {
  const palette = makePalette();
  let middle;
  return Array.from({ length: count }, (_, i) => {
    if (i === 0) return buildCar(palette, -1, true);
    if (i === count-1) return buildCar(palette, 1, false);
    middle ??= buildCar(palette, 0, false);
    return middle.clone();
  });
}
