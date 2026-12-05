import * as THREE from './vendor/three.module.min.mjs';
import { mergeGeometries } from './vendor/BufferGeometryUtils.mjs';
import { CAR_PITCH, TABATA_PASSENGER_Y, TABATA_WINDOW_STATIONS } from './commuter-train.mjs';

// Extra pieces for the re-edit's 3D shots, layered on the Blender sets by tokyo.mjs:
//   carriage (0:40)  the last carriage at Tabata, seen from behind the wet fence across the tracks
//   vending  (3:46)  a half-flooded vending machine at street level, a wake passing through its reflection
//   tokyoHigh (2:19) a lit train on a viaduct, measuring the blocks between two overpasses
//   tabataMorning (5:04) the dawn train, seen only as window light travelling over the wet paving
// Each shot can move the train (train), add meshes and set them up before the render (before), and draw
// 2D on top of the frame with the 3D camera's projection (after).
const W = 1280;
const H = 720;
const TAU = Math.PI * 2;
const V = (x, y, height) => new THREE.Vector3(x, height, -y);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function trainTravel(camera, train) {
  // Measure the entire consist at zero track offset, including the tail of the last car.
  const parked = train.position.z;
  train.position.z = 0;
  const bounds = new THREE.Box3().setFromObject(train, true);
  train.position.z = parked;
  camera.updateMatrixWorld();
  const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const { planes } = new THREE.Frustum().setFromProjectionMatrix(view);
  const track = new THREE.Vector3().setFromMatrixColumn(train.parent.matrixWorld, 2);
  const clearances = planes.slice(0, 2).map(plane => {
    const { x, y, z } = plane.normal;
    const corner = new THREE.Vector3(x > 0 ? bounds.max.x : bounds.min.x,
      y > 0 ? bounds.max.y : bounds.min.y, z > 0 ? bounds.max.z : bounds.min.z);
    return (plane.distanceToPoint(corner) + .65) / plane.normal.dot(track);
  });
  return { entry: Math.min(...clearances), exit: Math.max(...clearances) };
}

function canvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

// The chain-link fence right in front of the lens: soft wires with beads of water caught at the crossings.
function drawFence(pen, time, cabinLight) {
  pen.save();
  pen.strokeStyle = 'rgba(28,38,48,.55)';
  pen.lineWidth = 3.2;
  pen.filter = 'blur(1.6px)';
  const step = 74;
  pen.beginPath();
  for (let k = -H; k < W + H; k += step) {
    pen.moveTo(k, 0);
    pen.lineTo(k + H, H);
    pen.moveTo(k, H);
    pen.lineTo(k + H, 0);
  }
  pen.stroke();
  if (cabinLight) {
    const [left, right] = cabinLight;
    const glow = pen.createLinearGradient(left, 0, right, 0);
    glow.addColorStop(0, 'rgba(191,222,245,0)');
    glow.addColorStop(.28, 'rgba(191,222,245,.19)');
    glow.addColorStop(.72, 'rgba(191,222,245,.20)');
    glow.addColorStop(1, 'rgba(191,222,245,0)');
    pen.strokeStyle = glow;
    pen.lineWidth = 2.6;
    pen.stroke();
  }
  pen.filter = 'none';
  // Water catches along the wire, then runs to its next intersection.
  pen.beginPath();
  for (let i = 0; i < 20; i++) {
    const run = (i * 13.6 + time * (1.2 + i % 4)) % (step / 2);
    const y = (i * 137 % H) + run;
    const x = (i * 113 % 19 - 4) * step + y;
    pen.moveTo(x, y);
    pen.lineTo(x + 2 + i % 5, y + 2 + i % 5);
  }
  pen.lineWidth = 1.35;
  pen.strokeStyle = 'rgba(202,227,240,.52)';
  pen.stroke();
  // A post at the left edge, out of focus.
  pen.fillStyle = 'rgba(14,20,28,.82)';
  pen.filter = 'blur(5px)';
  pen.fillRect(36, -10, 44, H + 20);
  pen.filter = 'none';
  pen.restore();
}

// A small figure under an orange umbrella, inside one lit window.
function drawPassenger(pen, x, y, size, alpha) {
  pen.save();
  pen.globalAlpha = alpha;
  pen.fillStyle = '#1b2230';
  pen.beginPath();
  pen.ellipse(x, y + size * .55, size * .28, size * .5, 0, 0, TAU);
  pen.fill();
  pen.beginPath();
  pen.arc(x, y + size * .02, size * .17, 0, TAU);
  pen.fill();
  pen.fillStyle = '#ef7a4c';
  pen.beginPath();
  pen.moveTo(x - size * .62, y - size * .02);
  pen.quadraticCurveTo(x, y - size * .62, x + size * .62, y - size * .02);
  pen.closePath();
  pen.fill();
  pen.strokeStyle = '#1b2230';
  pen.lineWidth = Math.max(1, size * .04);
  pen.beginPath();
  pen.moveTo(x + size * .05, y - size * .3);
  pen.lineTo(x + size * .05, y + size * .35);
  pen.stroke();
  pen.restore();
}

function drinksTexture() {
  const c = canvas(256, 512);
  const pen = c.getContext('2d');
  pen.fillStyle = '#dfe9ee';
  pen.fillRect(0, 0, 256, 512);
  const colours = ['#d9463b', '#2f7fd0', '#f2c14e', '#3aa36b', '#f08a3c', '#8f5bc8', '#e8e8e8', '#2c3540'];
  // Four shelves, each with a strip of buttons under it; the bottom strip is what the water reaches.
  for (let row = 0; row < 4; row++) {
    const top = 22 + row * 118;
    pen.fillStyle = '#f7fbfc';
    pen.fillRect(10, top, 236, 80);
    for (let i = 0; i < 6; i++) {
      const x = 22 + i * 38, colour = colours[(row * 3 + i * 5) % colours.length];
      pen.fillStyle = colour;
      pen.fillRect(x, top + 14, 26, 56);
      pen.fillStyle = 'rgba(255,255,255,.55)';
      pen.fillRect(x + 4, top + 18, 5, 46);
      pen.fillStyle = '#20262e';
      pen.fillRect(x + 3, top + 84, 20, 10);
      pen.fillStyle = (row + i) % 3 ? '#5fd3ff' : '#ff6b5c';
      pen.fillRect(x + 8, top + 86, 10, 6);
    }
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function vendingMachine() {
  const group = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: '#aeb9c0', roughness: .55, metalness: .2 });
  const stripe = new THREE.MeshStandardMaterial({ color: '#c8483c', roughness: .5 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1d242c', roughness: .6 });
  const drinks = drinksTexture();
  const panel = new THREE.MeshStandardMaterial({ map: drinks, emissive: '#ffffff', emissiveMap: drinks, emissiveIntensity: .72, roughness: .2 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.84, .74), body);
  box.position.y = .92;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(.86, 1.12), panel);
  front.position.set(0, 1.3, .371);
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(.7, .2), dark);
  bay.position.set(0, .34, .371);
  const slot = new THREE.Mesh(new THREE.PlaneGeometry(.12, .3), dark);
  slot.position.set(.36, .9, .372);
  const glow = new THREE.PointLight('#cfefff', 2.4, 4.5, 2);
  glow.position.set(0, 1.25, 1.0);
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.04, .14, .76), stripe);
  band.position.y = 1.9;
  group.add(box, band, front, bay, slot, glow);
  group.userData.dispose = () => drinks.dispose();
  return group;
}

// Flood water with a planar reflection; chop breaks the mirrored image except in the calm strip behind a wake.
function floodWater(mirror) {
  const uniforms = { time: { value: 0 }, wake: { value: 0 }, mirrorMatrix: { value: new THREE.Matrix4() } };
  const material = new THREE.MeshStandardMaterial({ color: '#0e181c', roughness: .15, metalness: 0, transparent: true, opacity: .93 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { floodTime: uniforms.time, floodWake: uniforms.wake, floodMirror: { value: mirror.texture }, floodMatrix: uniforms.mirrorMatrix });
    shader.vertexShader = 'varying vec3 floodPoint;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nfloodPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = 'varying vec3 floodPoint; uniform float floodTime; uniform float floodWake; uniform sampler2D floodMirror; uniform mat4 floodMatrix;\n'
      + shader.fragmentShader.replace('#include <opaque_fragment>', `
        // A ring from a wake source off the left of frame: the crest, then a calm strip behind it.
        float along = floodWake - distance(floodPoint.xz, vec2(-1.6, 17.2));
        float calm = exp(-pow((along - .5) / .42, 2.));
        float crest = exp(-pow(along / .1, 2.)) * .45;
        vec2 chop = vec2(sin(floodPoint.z*31. + floodTime*5.3) + sin(floodPoint.x*23. - floodTime*4.1 + floodPoint.z*7.),
                         cos(floodPoint.x*27. + floodTime*4.7) + sin(floodPoint.z*19. + floodTime*6.2));
        vec2 bend = chop * .0045 * (1. - calm) + vec2(0., crest * .012);
        vec4 projected = floodMatrix * vec4(floodPoint, 1.);
        vec3 mirrored = texture2D(floodMirror, projected.xy / projected.w + bend).rgb;
        vec3 eye = normalize(cameraPosition - floodPoint);
        float grazing = pow(1. - max(0., eye.y), 2.);
        outgoingLight = mix(outgoingLight, mirrored * vec3(.6,.68,.7), .62 + .3*grazing) + crest * vec3(.3,.36,.38);
        #include <opaque_fragment>`);
  };
  return { material, uniforms };
}

function lightTexture() {
  const c = canvas(64, 64);
  const pen = c.getContext('2d');
  const g = pen.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,226,170,1)');
  g.addColorStop(.6, 'rgba(255,214,150,.55)');
  g.addColorStop(1, 'rgba(255,214,150,0)');
  pen.fillStyle = g;
  pen.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// A short commuter train on a viaduct with an overpass at each end; the cars hide while under an overpass.
const ROUTE = { from: V(-112, 62, 0), dir: new THREE.Vector3(.93, 0, .37).normalize(), deck: 12, bridges: [-182, 182] };
function rulerTrain() {
  const group = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: '#4c5456', roughness: .95 });
  const steel = new THREE.MeshStandardMaterial({ color: '#77898c', roughness: .46, metalness: .38 });
  const at = s => ROUTE.from.clone().addScaledVector(ROUTE.dir, s);
  const turn = Math.atan2(-ROUTE.dir.z, ROUTE.dir.x);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(640, 1.4, 5), concrete);
  deck.position.copy(at(0)).setY(ROUTE.deck - .7);
  deck.rotation.y = turn;
  group.add(deck);
  const trackParts = [
    new THREE.BoxGeometry(390, .10, .075).translate(0, .18, -.65),
    new THREE.BoxGeometry(390, .10, .075).translate(0, .18, .65),
    new THREE.BoxGeometry(390, .04, .04).translate(0, 5.30, 0),
  ];
  for (let s = -192; s <= 192; s += 16) {
    trackParts.push(new THREE.BoxGeometry(.14, 6.05, .14).translate(s, 3.03, -2.1));
    trackParts.push(new THREE.BoxGeometry(.09, .10, 2.3).translate(s, 5.72, -1.04));
  }
  const track = new THREE.Mesh(mergeGeometries(trackParts), steel);
  trackParts.forEach(part => part.dispose());
  track.position.copy(deck.position).setY(ROUTE.deck);
  track.rotation.y = turn;
  group.add(track);
  for (const s of ROUTE.bridges) {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 60), concrete);
    bridge.position.copy(at(s)).setY(ROUTE.deck + 7);
    bridge.rotation.y = turn;
    group.add(bridge);
  }
  // Lightweight stand-ins run until the shared Blender stock arrives, and stay if it never does.
  const standInBody = new THREE.BoxGeometry(2.9, 3.1, CAR_PITCH - .7).translate(0, 2.35, 0);
  const standInSkin = new THREE.MeshStandardMaterial({ name: 'Commuter stand-in', color: '#b6c0c3', roughness: .4, metalness: .5 });
  const standIns = Array.from({ length: 5 }, () => new THREE.Mesh(standInBody, standInSkin));
  const cars = [];
  const ruler = {
    group,
    cars,
    setCars(stock) {
      cars.forEach(car => car.removeFromParent());
      if (cars[0] === standIns[0] && stock !== standIns) {
        standInBody.dispose();
        standInSkin.dispose();
      }
      cars.splice(0, cars.length, ...stock);
      for (const car of cars) {
        car.rotation.y = turn - Math.PI / 2;
        car.traverse(mesh => { mesh.castShadow = false; });
        group.add(car);
      }
    },
    // front: distance of the train's nose along the route; cars under an overpass or beyond it are hidden.
    place(front) {
      cars.forEach((car, i) => {
        const s = front - (i + .5) * CAR_PITCH;
        car.position.copy(at(s)).setY(ROUTE.deck);
        car.visible = s > ROUTE.bridges[0] + 6 && s + 9.7 < ROUTE.bridges[1] - 5;
      });
    },
  };
  ruler.setCars(standIns);
  return ruler;
}

export function createScenes({ renderer, scene, camera }) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const projected = new THREE.Vector3();
  const project = point => {
    projected.copy(point).project(camera);
    return [(projected.x + 1) * W / 2, (1 - projected.y) * H / 2, projected.z];
  };

  // ---- vending machine ----
  const machine = vendingMachine();
  const mirror = new THREE.WebGLRenderTarget(16, 16);
  const mirrorCamera = new THREE.PerspectiveCamera();
  const mirrorPlane = new THREE.Plane();
  const reflectedLook = new THREE.Vector3();
  const bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  const flood = floodWater(mirror);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), flood.material);
  water.rotation.x = -Math.PI / 2;
  const ray = new THREE.Raycaster();
  let ground = null;
  const vend = new THREE.Group();
  vend.add(machine, water);
  group.add(vend);
  const SPOT = V(3.2, -14.2, 0); // the machine stands at the foot of the Tabata slope
  const DEPTH = .9; // over the bottom strip of buttons, just under the bottom shelf

  function groundAt(root, point) {
    ray.set(new THREE.Vector3(point.x, 60, point.z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(root, true).find(h => h.object.visible);
    return hit ? hit.point.y : 0;
  }

  const pavingUniforms = {
    pavingMatrix: flood.uniforms.mirrorMatrix,
    pavingPlane: { value: new THREE.Vector4(0, 0, 0, 1000) },
    pavingMirror: { value: null },
    pavingRough: { value: 0 },
  };

  function reflect(slope, height, maxWidth) {
    const width = Math.min(maxWidth, Math.max(2, renderer.domElement.width >> 1));
    const tall = Math.max(2, Math.round(width * renderer.domElement.height / renderer.domElement.width));
    if (mirror.width !== width || mirror.height !== tall) mirror.setSize(width, tall);
    mirrorPlane.normal.set(0, 1, slope).normalize();
    mirrorPlane.constant = -height * mirrorPlane.normal.y;
    mirrorCamera.copy(camera);
    mirrorCamera.position.addScaledVector(mirrorPlane.normal, -2 * mirrorPlane.distanceToPoint(camera.position));
    camera.getWorldDirection(reflectedLook).reflect(mirrorPlane.normal);
    mirrorCamera.up.setFromMatrixColumn(camera.matrixWorld, 1).reflect(mirrorPlane.normal);
    mirrorCamera.lookAt(reflectedLook.add(mirrorCamera.position));
    mirrorCamera.updateMatrixWorld();
    flood.uniforms.mirrorMatrix.value.copy(bias).multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
    pavingUniforms.pavingMirror.value = null;
    const { x, y, z } = mirrorPlane.normal;
    pavingUniforms.pavingPlane.value.set(x,y,z,mirrorPlane.constant);
    mirrorPlane.constant -= .018;
    const visible = water.visible, target = renderer.getRenderTarget(), clips = renderer.clippingPlanes;
    const shadows = renderer.shadowMap.needsUpdate;
    try {
      water.visible = false;
      renderer.clippingPlanes = [mirrorPlane];
      renderer.setRenderTarget(mirror);
      renderer.render(scene, mirrorCamera);
    } finally {
      renderer.setRenderTarget(target);
      renderer.clippingPlanes = clips;
      renderer.shadowMap.needsUpdate = shadows;
      water.visible = visible;
    }
  }

  // ---- Tokyo overhead: the train as a ruler ----
  const ruler = rulerTrain();
  group.add(ruler.group);

  // ---- Tabata dawn: window light from a train below the crest ----
  const patchTexture = lightTexture();
  const patchMaterial = new THREE.MeshBasicMaterial({ map: patchTexture, color: '#ffd9a0', transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
  const patchGeometry = new THREE.PlaneGeometry(2.2, 1.15);
  const patches = new THREE.Group();
  TABATA_WINDOW_STATIONS.forEach(() => patches.add(new THREE.Mesh(patchGeometry, patchMaterial)));
  group.add(patches);
  let paving = null; // ground height along the strip beside the tracks, sampled once
  const trainPaths = new WeakMap();

  const shots = {
    tokyoHigh: {
      before(frame) {
        // The nose comes out from under the first overpass at 1.8 s and goes under the second just before the cut.
        ruler.place(ROUTE.bridges[0] + 26 * (frame.local - 1.8));
      },
      after(pen) {
        // A soft halo so the lit train reads from this height and pulls the eye along the blocks.
        pen.save();
        pen.globalCompositeOperation = 'lighter';
        for (const car of ruler.cars) {
          if (!car.visible) continue;
          const [x, y] = project(car.position);
          const halo = pen.createRadialGradient(x, y, 0, x, y, 26);
          halo.addColorStop(0, 'rgba(255,214,150,.5)');
          halo.addColorStop(1, 'rgba(255,214,150,0)');
          pen.fillStyle = halo;
          pen.fillRect(x - 26, y - 26, 52, 52);
        }
        pen.restore();
      },
    },
    tabataMorning: {
      hideTrain: true,
      before(frame, model) {
        // On the wet path, which climbs 0.1176 m per metre from 0.3 m at y -12 (Floor . paint in the GLB).
        const offset = -36 + 96 * clamp((frame.local - 3) / 5.6);
        patches.children.forEach((patch, i) => {
          const y = TABATA_WINDOW_STATIONS[i] + offset;
          patch.visible = y > -12 && y < 39;
          patch.position.copy(V(-.35, y, .3 + (y + 12) * .1176 + .03));
          patch.rotation.set(-Math.PI / 2 + Math.atan(.1176), 0, 0);
        });
      },
      after() {},
    },
    carriage: {
      train(frame, model) {
        if (!trainPaths.has(model.train)) trainPaths.set(model.train, trainTravel(camera, model.train));
        const { entry, exit } = trainPaths.get(model.train);
        // Ease over the full musical phrase. Both endpoints leave room outside the frustum.
        return THREE.MathUtils.lerp(entry, exit, smooth(0, 1, frame.progress));
      },
      before() {},
      after(pen, frame, model) {
        if (!model.train) return drawFence(pen, frame.time);
        const offset = -model.train.position.z;
        // Keep the projection locked to its physical window as the train moves.
        const windowY = TABATA_PASSENGER_Y + offset;
        const seat = V(-9.0, windowY, 2.25);
        const [x, y, z] = project(seat);
        if (z < 1 && x > -60 && x < W + 60) {
          const [, y1] = project(V(-9.0, windowY, 1.95));
          const [left, top] = project(V(-9.30, windowY + .53, 2.6)), [right, bottom] = project(V(-9.30, windowY - .53, 1.83));
          pen.save();
          pen.beginPath();
          pen.rect(left, top, right - left, bottom - top);
          pen.clip();
          drawPassenger(pen, x, y, Math.abs(y1 - y) * 1.9, 1);
          pen.restore();
        }
        const [first] = project(V(-9.28, 33.9 + offset, 2.2));
        const [last] = project(V(-9.28, -3.9 + offset, 2.2));
        const leftFence = Math.max(-80, Math.min(first, last));
        const rightFence = Math.min(W + 80, Math.max(first, last));
        drawFence(pen, frame.reduced ? 0 : frame.time, rightFence > leftFence + 20 ? [leftFence, rightFence] : null);
      },
    },
    vending: {
      before(frame, model) {
        if (ground === null) ground = groundAt(model.root, SPOT);
        machine.position.set(SPOT.x, ground, SPOT.z);
        machine.rotation.y = .35;
        const level = ground + DEPTH;
        water.position.set(SPOT.x, level, SPOT.z);
        flood.uniforms.time.value = frame.reduced ? 0 : frame.time;
        // The wake crosses from left to right through the reflection in the middle of the shot.
        flood.uniforms.wake.value = 3.2 + 4.2 * smooth(.3, 3.5, frame.local);
        camera.position.set(SPOT.x + .95, level + .32, SPOT.z + 2.55);
        camera.lookAt(SPOT.x + .12, level + .42, SPOT.z);
        reflect(0, level, renderer.domElement.width >> 1);
      },
      after() {},
    },
  };

  return {
    shots,
    pavingUniforms,
    reflectPaving(mode, ultra) {
      if (!['tabataRain', 'tabataMorning', 'carriage'].includes(mode)) return;
      const slope = mode === 'carriage' ? 0 : .117;
      reflect(slope, slope ? 1.7 : -.2, ultra ? 640 : 384);
      pavingUniforms.pavingMirror.value = mirror.texture;
      pavingUniforms.pavingRough.value = Number(mode === 'tabataMorning');
    },
    use(name) {
      const shot = shots[name];
      group.visible = !!shot;
      vend.visible = name === 'vending';
      ruler.group.visible = name === 'tokyoHigh';
      patches.visible = name === 'tabataMorning';
      return shot;
    },
    hide() {
      group.visible = false;
    },
    setTrainCars(cars) {
      ruler.setCars(cars);
    },
    dispose() {
      ruler.setCars([]);
      mirror.dispose();
      patchTexture.dispose();
      machine.userData.dispose();
      group.traverse(obj => {
        if (!obj.isMesh) return;
        obj.geometry.dispose();
        obj.material.dispose();
      });
    },
  };
}
