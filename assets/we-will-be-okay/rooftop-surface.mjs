import * as THREE from './vendor/three.module.min.mjs';

// In wind coordinates an entire falling trajectory maps to one heightfield cell.
export const WIND = [.13, .046];
const X0 = -5, Z0 = -12, SIZE = 16, CELLS = 512, SCALE = CELLS / SIZE;
const index = (x, z) => {
  const i = Math.floor((x - X0) * SCALE), j = Math.floor((z - Z0) * SCALE);
  return i >= 0 && j >= 0 && i < CELLS && j < CELLS ? j * CELLS + i : -1;
};

function raster(a, b, c, wind, visit) {
  const ax = (a.x + wind * WIND[0] * a.y - X0) * SCALE;
  const az = (a.z + wind * WIND[1] * a.y - Z0) * SCALE;
  const bx = (b.x + wind * WIND[0] * b.y - X0) * SCALE;
  const bz = (b.z + wind * WIND[1] * b.y - Z0) * SCALE;
  const cx = (c.x + wind * WIND[0] * c.y - X0) * SCALE;
  const cz = (c.z + wind * WIND[1] * c.y - Z0) * SCALE;
  const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (Math.abs(area) < .00001) return;
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const maxX = Math.min(CELLS - 1, Math.floor(Math.max(ax, bx, cx)));
  const minZ = Math.max(0, Math.floor(Math.min(az, bz, cz)));
  const maxZ = Math.min(CELLS - 1, Math.floor(Math.max(az, bz, cz)));
  for (let j = minZ; j <= maxZ; j++) {
    for (let i = minX; i <= maxX; i++) {
      const dx = i + .5 - ax, dz = j + .5 - az;
      const u = (dx * (cz - az) - dz * (cx - ax)) / area;
      const v = ((bx - ax) * dz - (bz - az) * dx) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) visit(j * CELLS + i, a.y + u * (b.y - a.y) + v * (c.y - a.y));
    }
  }
}

export const isPlant = mesh => /Botanical pigment|Flower bank/.test(mesh.material?.name);
export const isGround = mesh => /Roof.?slab/i.test(mesh.name);
export function readSurface(group) {
  const top = new Float32Array(CELLS ** 2).fill(-4);
  const support = new Uint8Array(top.length), blocked = new Uint8Array(top.length);
  const lower = new Float32Array(top.length).fill(-4);
  const water = new Uint8Array(top.length);
  const plant = new Uint8Array(top.length), drips = [];
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), center = a.clone();
  const matrix = new THREE.Matrix4(), box = new THREE.Box3();
  let tank, rail;
  group.updateMatrixWorld(true);
  group.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.isShaderMaterial) return;
    const name = mesh.name.replaceAll('_', ' ');
    const geo = mesh.geometry;
    if (mesh.isInstancedMesh && isPlant(mesh)) {
      geo.computeBoundingBox();
      // A porous canopy catches a fraction of trajectories near each shoot tip.
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        matrix.premultiply(mesh.matrixWorld);
        geo.boundingBox.getCenter(center);
        center.y = geo.boundingBox.max.y;
        center.applyMatrix4(matrix);
        const cell = index(center.x + WIND[0] * center.y, center.z + WIND[1] * center.y);
        if (cell >= 0 && center.y > top[cell]) { top[cell] = center.y; plant[cell] = 1; }
      }
      return;
    }
    if (mesh.isInstancedMesh || isPlant(mesh)) return;
    box.setFromObject(mesh);
    if (box.max.y < -.1 || box.min.y > 4 || box.max.x < X0 || box.min.x > X0 + SIZE ||
        box.max.z < Z0 || box.min.z > Z0 + SIZE || box.max.y > 9) return;
    const floor = isGround(mesh);
    const gate = mesh.material.name === 'Torii vermilion';
    const blocker = gate || /rail|curb|fence|shrine|tank|intake|chair|sign panel/i.test(name);
    const lip = gate || /top rail|copper rain cap|tiled canopy/i.test(name);
    if (/rooftop water tank/i.test(name)) tank = box.getCenter(new THREE.Vector3());
    if (/right top rail/i.test(name)) rail = box.getCenter(new THREE.Vector3());
    const attr = geo.attributes.position, indices = geo.index;
    const read = (v, i) => v.fromBufferAttribute(attr, indices ? indices.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    const writeTop = (cell, y) => { if (y >= top[cell]) { top[cell] = y; plant[cell] = 0; } };
    const postRows = new Map();
    for (let i = 0, n = indices?.count ?? attr.count; i < n; i += 3) {
      read(a, i); read(b, i + 1); read(c, i + 2);
      raster(a, b, c, 1, writeTop);
      if (floor) raster(a, b, c, 0, cell => { support[cell] = 1; });
      if (mesh.material.name === 'Puddle') raster(a, b, c, 0, cell => { water[cell] = 1; });
      if (Math.min(a.y, b.y, c.y) < .45) raster(a, b, c, 0, (cell, y) => {
        if (y < .45 && y > lower[cell]) lower[cell] = y;
      });
      if (blocker) raster(a, b, c, 0, (cell, y) => {
        const clearance = gate ? 1.60 : 1.30;
        if (y > .14 && (y < clearance || /tank|top rail/i.test(name))) blocked[cell] = 1;
      });
      // A vertical post's side faces have zero area in a top-down projection.
      // Fill a horizontal cross section so the gate opening stays walkable.
      if (gate) {
        const cuts = [];
        for (const [v,w] of [[a,b],[b,c],[c,a]]) {
          if ((v.y < .85) === (w.y < .85)) continue;
          const t = (.85-v.y)/(w.y-v.y);
          cuts.push([v.x+t*(w.x-v.x),v.z+t*(w.z-v.z)]);
        }
        if (cuts.length===2) {
          const [lo,hi] = cuts.sort((v,w)=>v[1]-w[1]);
          const first = Math.ceil((lo[1]-Z0)*SCALE-.5), end = Math.ceil((hi[1]-Z0)*SCALE-.5);
          for (let row=first;row<end;row++) {
            const t = ((row+.5)/SCALE+Z0-lo[1])/(hi[1]-lo[1]);
            if (!postRows.has(row)) postRows.set(row,[]);
            postRows.get(row).push(lo[0]+t*(hi[0]-lo[0]));
          }
        }
      }
      if (lip && a.y > (gate ? 1.78 : .95) && i % (gate ? 9 : 21) === 0)
        drips.push([a.x, a.y - .016, a.z]);
    }
    for (const [row, crossings] of postRows) {
      crossings.sort((x,y)=>x-y);
      for (let i=0;i+1<crossings.length;i+=2) {
        const start=Math.floor((crossings[i]-X0)*SCALE), end=Math.ceil((crossings[i+1]-X0)*SCALE);
        blocked.fill(1,row*CELLS+start,row*CELLS+end);
      }
    }
  });
  function allowed(x, z) {
    const cell = index(x, z);
    return cell >= 0 && support[cell] && !blocked[cell];
  }
  return {
    drips, tank, rail,
    isPuddle(x, z) { return !!water[index(x,z)]; },
    dripFloor(x, z) { return lower[index(x, z)] ?? -4; },
    impact(x, z) {
      const cell = index(x, z), y = top[cell] ?? -4;
      return [x - WIND[0] * y, y, z - WIND[1] * y, plant[cell] || 0];
    },
    canWalk(x, z) {
      // Sample the player's footprint, including the centre, to slide along thin rails.
      for (const [dx, dz] of FOOTPRINT) if (!allowed(x + dx, z + dz)) return false;
      return true;
    },
  };
}

const FOOTPRINT = [[0, 0], ...Array.from({ length: 12 }, (_, i) => [
  .22 * Math.cos(i * Math.PI / 6), .22 * Math.sin(i * Math.PI / 6),
])];
