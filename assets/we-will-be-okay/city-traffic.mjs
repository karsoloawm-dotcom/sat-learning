// Traffic uses Three world coordinates (the Blender plan's y becomes -z).
// build-tokyo.py lays out 62 x 61 m parcels on a tar plane at -0.42 m.
// These straight sections were clearance-checked against tokyo-ultra.glb,
// including Shiba footprints, raised lots, the diagonal railway and the canal.
import * as THREE from './vendor/three.module.min.mjs';

const street = (x, z, endX, endZ) => ({ x, z, endX, endZ, height: -.42, kind: 'street' });
const roads = [
  street(31, 96, 31, 251), street(-93, 107, -93, 313),
  street(-155, 107, -155, 340), street(-279, -68, -279, 397),
  street(31, 286, 31, 444), street(-31, 319, -31, 445),
  street(-728, 152.5, -287, 152.5), street(-270, 152.5, -162, 152.5),
  street(-735, -91.5, -349, -91.5), street(-740, 30.5, -349, 30.5),
  street(-740, -274.5, -188, -274.5), street(-452, -396.5, 150, -396.5),
  street(-155, -381, -155, -162), street(31, -381, 31, -12),
  street(93, -381, 93, 59), street(-24, -30.5, 25, -30.5),
  street(217, 15, 217, 445), street(279, -385, 279, 37),
  street(279, 84, 279, 440), street(341, -339, 341, 440),
];
for (const y of [-360, -74, 293]) {
  const x = 154 + 48 * Math.sin(y * .005);
  roads.push({ x: x - 59, z: -y, endX: x + 59, endZ: -y, height: 2.8, kind: 'bridge' });
}
// scenes.mjs adds two 14 x 60 m overpasses, perpendicular to the elevated
// railway. Their top is at 20 m and the entire group exists only in tokyoHigh.
const rail = new THREE.Vector2(.93, .37).normalize();
for (const s of [-182, 182]) {
  const x = -112 + rail.x * s, z = -62 + rail.y * s;
  roads.push({ x: x - rail.y * 30, z: z + rail.x * 30,
    endX: x + rail.y * 30, endZ: z - rail.x * 30, height: 20, kind: 'overpass' });
}

// Midpoints include the outgoing transition, when film.mjs still draws the
// previous shot. Leave enough lane at both ends for the whole travelling shot.
const shots = {
  tokyoHigh: { middle: 147.7, half: 9.5, spacing: 118 },
  tokyoLow: { middle: 249.3, half: 8.6, spacing: 29 },
  riverSun: { middle: 87.8, half: 4.6, spacing: 43 },
  roofsSun: { middle: 108.8, half: 6.6, spacing: 43 },
};
const paint = ['#bbbdb4', '#d1c9b4', '#304d63', '#967268', '#646f74', '#c5c9ca', '#465958', '#a6a18c'];
const styles = [
  { width: 1.74, height: 1.44, length: 4.50, roofBack: -.23, roofFront: .12, hood: .29 }, // saloon
  { width: 1.65, height: 1.56, length: 3.58, roofBack: -.34, roofFront: .16, hood: .33 }, // hatch
  { width: 1.78, height: 1.92, length: 4.22, roofBack: -.39, roofFront: .23, hood: .41 }, // delivery van
];

function carShell(style) {
  const positions = [], colors = [];
  function quad(a, b, c, d, tint) {
    for (const p of [a,b,d,b,c,d]) {
      positions.push(...p);
      colors.push(...tint);
    }
  }
  // Rings run from the rear bumper to the nose, with chamfered corners.
  function ring(w, back, front, y, bevel) {
    return [[-w+bevel,y,back], [w-bevel,y,back], [w,y,back+bevel*.5],
      [w,y,front-bevel*.5], [w-bevel,y,front], [-w+bevel,y,front],
      [-w,y,front-bevel*.5], [-w,y,back+bevel*.5]];
  }
  function belt(lower, upper, colour) {
    for (let i = 0; i < lower.length; i++) {
      const j = (i+1) % lower.length;
      quad(lower[j],lower[i],upper[i],upper[j],colour);
    }
  }
  const sill = ring(.45,-.48,.48,.12,.07);
  const bumper = ring(.50,-.5,.50,.30,.10);
  const shoulder = ring(.48,-.47,.48,.53,.10);
  const glazing = ring(.44,style.roofBack-.07,style.hood,.54,.06);
  const roof = ring(.38,style.roofBack,style.roofFront,.96,.07);
  const roofCap = ring(.36,style.roofBack+.012,style.roofFront-.012,1,.06);
  belt(sill,bumper,[.16,.18,.20]);
  belt(bumper,shoulder,[.86,.89,.93]);
  belt(shoulder,glazing,[.90,.92,.93]);
  belt(glazing,roof,[.12,.19,.25]);
  belt(roof,roofCap,[.76,.81,.83]);
  for (let i = 1; i < 7; i++) {
    for (const p of [roofCap[0], roofCap[i+1], roofCap[i]]) {
      positions.push(...p); colors.push(.94,.97,1);
    }
  }
  for (const side of [-1,1]) {
    // The B-pillar divides the side glazing. Four low-sided tyres carry the sill.
    const x = side*.002;
    const pillar = [[side*.44+x,.54,-.09],[side*.44+x,.54,-.065],
      [side*.38+x,.96,-.065],[side*.38+x,.96,-.09]];
    if (side > 0) pillar.reverse();
    quad(...pillar,[.41,.44,.46]);
    for (const axle of [-.30,.30]) {
      const edge = [];
      for (let k = 0; k < 8; k++) {
        const a = Math.PI * k / 4;
        edge.push([side*.492,(.30+.30*Math.cos(a))/style.height,axle+.30*Math.sin(a)/style.length]);
      }
      for (let k = 1; k < 7; k++) {
        const face = [edge[0],edge[k],edge[k+1]];
        if (side < 0) face.reverse();
        for (const p of face) { positions.push(...p); colors.push(.055,.059,.066); }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

// A mip-filtered falloff keeps the paired lights soft below a pixel at 920 m.
// Each lens, halo or elongated road reflection needs just two triangles.
function lampFalloff() {
  const size = 32, pixels = new Uint8Array(size*size*4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1);
      const intensity = 1 - THREE.MathUtils.smoothstep(r,.16,.97);
      pixels.fill(Math.round(255*intensity*intensity),(y*size+x)*4,(y*size+x+1)*4);
    }
  }
  const texture = new THREE.DataTexture(pixels,size,size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function lightGeometry(streaks) {
  const positions = [], colours = [], uvs = [], indices = [];
  function lens(x, y, z, w, reach, colour, power, tilt = 0) {
    const start = positions.length / 3;
    for (const [dx,dz] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      positions.push(x+w*dx,y+tilt*dz,z+reach*dz);
      colours.push(...colour,power);
      uvs.push((dx+1)/2,(dz+1)/2);
    }
    indices.push(start,start+2,start+1,start,start+3,start+2);
  }
  for (const front of [-1,1]) {
    const colour = front > 0 ? [5.4,4.25,2.65] : [3.8,.095,.035];
    for (const side of [-1,1]) {
      if (streaks) {
        lens(side*.33,.034,front*(front > 0 ? .92 : .74),.22,front > 0 ? .56 : .37,colour,front > 0 ? .34 : .28);
      } else {
        // Sloped lenses read both from directly overhead and down by the river.
        lens(side*.33,.49,front*.491,.17,.034,colour,1,-front*.085);
        lens(side*.33,.51,front*.508,.36,.16,colour,.31,-front*.06);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours,4));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  return geometry;
}

function noise(seed) {
  const n = Math.sin(seed*12.9898+4.13)*43758.5453;
  return n - Math.floor(n);
}

function fleet(shot, ultra) {
  const {half, spacing} = shots[shot];
  const cars = [];
  roads.forEach((road, index) => {
    const {x,z,endX,endZ,height,kind} = road;
    if (kind === 'overpass' && shot !== 'tokyoHigh') return;
    if (shot === 'tokyoHigh' && kind === 'street' && index % 3 === 1) return;
    if ((shot === 'riverSun' || shot === 'roofsSun') && Math.max(x,endX) < -30) return;
    const length = Math.hypot(endX-x,endZ-z);
    const dx = (endX-x)/length, dz = (endZ-z)/length;
    for (const direction of [-1,1]) {
      const seed = index*7 + direction + 2;
      const speed = Math.min((length-14)/(2*half)*.85, (kind === 'street' ? 6 : 9) + 2.8*noise(seed));
      const usable = length-8-2*half*speed;
      const count = Math.max(1, Math.ceil(usable / (spacing * (ultra ? 1 : 1.3))));
      // All cars in a lane share a velocity. Jitter stays within the car's own
      // slot, so spacing holds throughout the shot, including reverse seeks.
      for (let i = 0; i < count; i++) {
        const id = seed*113+i;
        const offset = 4+half*speed + (i+.18+.64*noise(id+8))*usable/count;
        const lane = direction * (kind === 'street' ? 1.64 : 2.48);
        cars.push({ x: x+dx*offset+dz*lane, z: z+dz*offset-dx*lane, height,
          yaw: Math.atan2(dx*direction,dz*direction), speed, type: Math.floor(noise(id+3)*3),
          paint: paint[Math.floor(noise(id+9)*paint.length)], wet: kind === 'street' && shot === 'tokyoHigh' });
      }
    }
  });
  return cars;
}

function attach(root, {ultra, renderer}) {
  if (!renderer.capabilities.isWebGL2) return null; // the instanced cars need WebGL2, like the other city layers
  const group = new THREE.Group();
  group.name = 'District traffic';
  root.add(group);
  const seconds = { value: 0 };
  const bodyMaterial = new THREE.MeshLambertMaterial({vertexColors:true});
  const falloff = lampFalloff();
  const glow = new THREE.MeshBasicMaterial({ vertexColors:true, transparent:true, alphaMap:falloff,
    blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true });
  const wetGlow = glow.clone();
  wetGlow.defines = { WET_TRAFFIC_ROAD: 1 };
  // The CPU uploads each lane pose once on a cut. The same absolute clock
  // advances paint, lenses and road glints in the vertex shader between cuts.
  for (const material of [bodyMaterial,glow,wetGlow]) {
    material.onBeforeCompile = shader => {
      shader.uniforms.trafficSeconds = seconds;
      shader.vertexShader = 'attribute float trafficRate; uniform float trafficSeconds;\n' +
        shader.vertexShader.replace('#include <begin_vertex>',
          `#include <begin_vertex>
           transformed.z += trafficSeconds * trafficRate;
           #ifdef WET_TRAFFIC_ROAD
             vec2 tar = (instanceMatrix * vec4(transformed,1.)).xz;
             float pools = sin(tar.x*.27 + tar.y*.48) + .7*sin(tar.y*.81 - tar.x*.12);
             vColor.a *= smoothstep(-.85,.4,pools);
           #endif`);
      // Additive light loses energy in the mist. Adding the fog colour itself
      // would turn a distant red lens into a second patch of bright haze.
      if (material.transparent) shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
        #ifdef FOG_EXP2
          gl_FragColor.a *= exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
        #endif`);
    };
  }
  const fleets = Object.fromEntries(Object.keys(shots).map(shot => [shot,fleet(shot,ultra)]));
  const largest = Math.max(...Object.values(fleets).map(cars => cars.length));
  function batch(geometry, material, name, capacity) {
    const mesh = new THREE.InstancedMesh(geometry,material,capacity);
    geometry.setAttribute('trafficRate',new THREE.InstancedBufferAttribute(new Float32Array(capacity),1));
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false; // shader positions span several blocks beyond the poses at mid-shot
    group.add(mesh);
    return mesh;
  }
  const bodies = styles.map((s,i) => batch(carShell(s),bodyMaterial,'Traffic body '+i,
    Math.max(...Object.values(fleets).map(cars => cars.filter(car => car.type === i).length))));
  const lamps = batch(lightGeometry(false),glow,'Traffic lenses',largest);
  const glints = batch(lightGeometry(true),wetGlow,'Wet tar glints',fleets.tokyoHigh.filter(car => car.wet).length);
  const pose = new THREE.Object3D(), colour = new THREE.Color();
  let current;
  function place(mesh, rate) {
    mesh.geometry.attributes.trafficRate.setX(mesh.count,rate);
    mesh.setMatrixAt(mesh.count++,pose.matrix);
  }
  return {
    update(frame, shot) {
      group.visible = Object.hasOwn(shots,shot);
      if (!group.visible) return;
      if (current !== shot) {
        current = shot;
        group.children.forEach(mesh => { mesh.count = 0; });
        for (const car of fleets[shot]) {
          const {width,height,length} = styles[car.type];
          pose.position.set(car.x,car.height,car.z);
          pose.rotation.y = car.yaw;
          pose.scale.set(width,height,length);
          pose.updateMatrix();
          const body = bodies[car.type], rate = car.speed/length;
          body.setColorAt(body.count,colour.set(car.paint));
          place(body,rate);
          place(lamps,rate);
          if (car.wet) place(glints,rate);
        }
        group.children.forEach(mesh => {
          mesh.visible = mesh.count > 0;
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          mesh.geometry.attributes.trafficRate.needsUpdate = true;
        });
      }
      const { middle, half } = shots[shot];
      seconds.value = frame.reduced ? 0 : THREE.MathUtils.clamp(frame.time-middle,-half,half);
    },
    dispose() {
      group.removeFromParent();
      group.children.forEach(mesh => { mesh.geometry.dispose(); mesh.dispose(); });
      bodyMaterial.dispose();
      glow.dispose();
      wetGlow.dispose();
      falloff.dispose();
    },
  };
}

export default { attach };
