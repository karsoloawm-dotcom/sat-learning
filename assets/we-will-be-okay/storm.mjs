import * as THREE from './vendor/three.module.min.mjs';

// The storm breaks on the rooftop (3:27.6-3:46.4). A bead hangs under the fence rail with the torii upside down inside
// it, slips into the musical return, and lands in the puddle that spans two pavers in front of the gate. The ripple
// bends the gate's reflection, a cloud shadow slides off the tiles toward the camera, and one tilt finds the real gate
// in sunlight while rain still falls over the next block.
const W = 1280;
const H = 720;
const TAU = Math.PI * 2;
const START = 207.637;
const SLIP = 210.86; // the swell after the breath in the music
const FALL = 12000; // px/s² for the bead, so it leaves the frame at about the speed the drop enters the next shot
const CUT = 211.16; // the bead leaves the frame; the drop enters the puddle shot at the same speed
const LAND = 211.387; // the musical return
const V = (x, y, height) => new THREE.Vector3(x, height, -y);
const DECK = 24.02;
const PUDDLE = V(.74, 3.62, DECK); // its far half lies on the next paver: the seam runs at y 4.25
const SEAM = -4.25;
const GATE = V(.07, 9.76, 26.4);
const BEAD = { x: 630, r: 78 }; // lined up with where the drop enters the puddle shot
const RAIL = [176, 190]; // the rail's top edge at the left and right of the frame
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, p) => a + (b - a) * p;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
const bump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));

// Puddle and tilt keyframes: settle over the puddle, then one move up to the gate.
const KEYS = [
  [CUT, V(.8, 2.6, 24.56), V(.76, 3.7, DECK + .34), 44], // room above the water for the drop to arrive
  [212.4, V(.77, 2.52, 24.58), V(.75, 3.8, DECK), 44],
  [214.7, V(.76, 2.48, 24.6), V(.75, 3.8, DECK), 44],
  [220.6, V(.58, 3.35, 25.3), V(.08, 9.76, 26.3), 50],
  [226.4, V(.5, 3.7, 25.36), V(.05, 9.76, 26.45), 50],
];

function canvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function rainTexture() {
  const c = canvas(256, 512);
  const pen = c.getContext('2d');
  pen.strokeStyle = '#e4eef5';
  for (let i = 0; i < 260; i++) {
    const x = (i * 97.13) % 256, y = (i * 211.7) % 512, len = 18 + (i * 37) % 40;
    pen.globalAlpha = .3 + (i % 5) * .1;
    pen.lineWidth = 1.2 + (i % 3) * .6;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x - len * .12, y + len);
    pen.stroke();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 2);
  return texture;
}

function veilTexture() {
  const c = canvas(128, 256);
  const pen = c.getContext('2d');
  const g = pen.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(40,48,60,.9)');
  g.addColorStop(.5, 'rgba(70,82,96,.62)');
  g.addColorStop(1, 'rgba(120,132,142,0)');
  pen.fillStyle = g;
  pen.fillRect(0, 0, 128, 256);
  const sides = pen.createLinearGradient(0, 0, 128, 0);
  sides.addColorStop(0, '#000');
  sides.addColorStop(.3, 'rgba(0,0,0,0)');
  sides.addColorStop(.7, 'rgba(0,0,0,0)');
  sides.addColorStop(1, '#000');
  pen.globalCompositeOperation = 'destination-out';
  pen.fillStyle = sides;
  pen.fillRect(0, 0, 128, 256);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A paper streamer (shide): four zigzag panels hanging from a pivot at the top.
function shide(material) {
  const positions = [];
  const panel = (x0, y0, x1, y1) => positions.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0);
  for (let i = 0; i < 4; i++) panel(i % 2 ? -.045 : 0, -i * .095, i % 2 ? .02 : .065, -(i + 1) * .095 + .004);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

export function createStorm({ renderer, scene, camera, sun, overcast, lanterns, sky, actor, attach }) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // Rain over the next block: a veil and scrolling streaks beyond the roof, behind the gate on the right.
  const rain = rainTexture();
  const curtain = new THREE.Group();
  const sheet = new THREE.PlaneGeometry(62, 86);
  const veil = new THREE.Mesh(sheet, new THREE.MeshBasicMaterial({ map: veilTexture(), transparent: true, depthWrite: false, fog: false }));
  const streaks = new THREE.Mesh(sheet, new THREE.MeshBasicMaterial({ map: rain, alphaMap: veil.material.map, transparent: true, opacity: .95, depthWrite: false, fog: false }));
  streaks.position.z = .5;
  curtain.add(veil, streaks);
  curtain.position.copy(V(27, 30, 36));
  curtain.rotation.y = -.3;
  group.add(curtain);

  // The cloud's shadow: an invisible sheet between the sun and the roof whose edge slides toward the camera.
  const cloud = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  cloud.rotation.x = -Math.PI / 2;
  cloud.castShadow = true;
  group.add(cloud);

  // Two paper streamers on the gate's own shimenawa, near the pillars, free to lift in the gust.
  const paper = new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: .7, side: THREE.DoubleSide, emissive: '#2a2620' });
  const streamers = [-1.0, 1.1].map((x, i) => {
    const pivot = new THREE.Group();
    pivot.position.copy(V(x, 9.7, 26.64));
    pivot.add(shide(paper));
    pivot.scale.setScalar(1.35);
    pivot.userData.phase = i * 1.7;
    group.add(pivot);
    return pivot;
  });

  // Planar reflection of the roof for the puddle.
  const mirror = new THREE.WebGLRenderTarget(16, 16);
  const mirrorCamera = new THREE.PerspectiveCamera();
  const mirrorClip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -(DECK + .006))];
  const bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);

  // The sky changes from storm to sun by blending the two cloud textures.
  const skyCanvas = canvas(sky[0].image.width, sky[0].image.height);
  const skyPen = skyCanvas.getContext('2d');
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  let skyMix = -1;

  const soft = canvas(640, 360);
  const softPen = soft.getContext('2d');
  const lens = canvas(256, 256);
  const lensPen = lens.getContext('2d');
  const coldSun = new THREE.Color('#e1ebf9'), warmSun = new THREE.Color('#ffd5a1');
  const coldFog = new THREE.Color('#879fae'), warmFog = new THREE.Color('#b7c7c9');
  const projected = new THREE.Vector3();

  function look(position, target, fov) {
    camera.position.copy(position);
    camera.up.set(0, 1, 0);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function screen(point) {
    projected.copy(point).project(camera);
    return [(projected.x + 1) * W / 2, (1 - projected.y) * H / 2, projected.z];
  }

  function light(model, t, ultra) {
    const s = smooth(212.2, 216.4, t);
    if (Math.abs(s - skyMix) > .002) {
      skyMix = s;
      skyPen.globalAlpha = 1;
      skyPen.drawImage(sky[0].image, 0, 0);
      skyPen.globalAlpha = s;
      skyPen.drawImage(sky[1].image, 0, 0);
      skyTexture.needsUpdate = true;
    }
    scene.background = skyTexture;
    scene.fog.density = mix(.0105, .0062, s);
    scene.fog.color.copy(coldFog).lerp(warmFog, s);
    overcast.intensity = mix(2.26, 1.38, s);
    sun.color.copy(coldSun).lerp(warmSun, s);
    sun.intensity = mix(1.1, 4.25, s);
    lanterns.forEach(lamp => { lamp.visible = true; lamp.intensity = mix(12.2, 5, s); });
    // The sunlit edge on the deck travels from behind the gate (y 14) to behind the camera (y -4).
    const edge = mix(14, -4, smoother(212.5, 215.6, t)) + 17.8;
    cloud.position.copy(V(0, edge - 200, DECK + 8));
    const resolution = ultra ? 4096 : 2048;
    renderer.shadowMap.enabled = true;
    sun.castShadow = true;
    const center = V(0, 7, 24), span = 23;
    sun.position.copy(center).addScaledVector(V(13, 20, 9).normalize(), span * 1.9);
    sun.target.position.copy(center);
    sun.target.updateMatrixWorld();
    if (sun.shadow.mapSize.x !== resolution) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(resolution, resolution);
    }
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: .1, far: span * 4.5 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = .07;
    renderer.shadowMap.needsUpdate = true;
    model.water.sun.value = s;
    rain.offset.y = (t * 1.9) % 1;
    const gust = bump(217.6, 218.6, 220.4, 222.6, t);
    streamers.forEach(pivot => {
      const { phase } = pivot.userData;
      pivot.rotation.x = -(.06 + gust * .95 + (.05 + gust * .22) * Math.sin(t * 6.3 + phase));
      pivot.rotation.z = (.04 + gust * .1) * Math.sin(t * 3.7 + phase * 2);
    });
    return s;
  }

  function reflect(model) {
    const width = Math.max(2, renderer.domElement.width >> 1), height = Math.max(2, renderer.domElement.height >> 1);
    if (mirror.width !== width || mirror.height !== height) mirror.setSize(width, height);
    mirrorCamera.copy(camera);
    mirrorCamera.position.y = 2 * DECK - camera.position.y;
    const forward = camera.getWorldDirection(new THREE.Vector3());
    forward.y = -forward.y;
    mirrorCamera.up.set(0, -1, 0);
    mirrorCamera.lookAt(mirrorCamera.position.clone().add(forward));
    mirrorCamera.updateMatrixWorld();
    model.water.mirrorMatrix.value.copy(bias).multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
    model.water.mirrorMix.value = 0;
    renderer.clippingPlanes = mirrorClip;
    renderer.setRenderTarget(mirror);
    renderer.render(scene, mirrorCamera);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = [];
    model.water.mirror.value = mirror.texture;
    model.water.mirrorMix.value = 1;
  }

  function streaksOver(pen, t, amount, slant = 1) {
    if (amount <= 0) return;
    pen.beginPath();
    for (let i = 0; i < 120; i++) {
      const d = (i * 29 % 103) / 103;
      const x = ((i * 197.221 - t * (21 + d * 47) * slant) % W + W) % W;
      const y = (i * 117.027 + t * (125 + 157 * d) * 2.4) % H;
      pen.moveTo(x, y);
      pen.lineTo(x - 4 - 10 * d, y + 9 + 24 * d);
    }
    pen.strokeStyle = `rgba(214,232,244,${.26 * amount})`;
    pen.lineWidth = 1;
    pen.stroke();
  }

  function vignette(pen, warmth) {
    const edge = pen.createRadialGradient(650, 330, 250, 640, 360, 780);
    edge.addColorStop(0, '#0b1d3100');
    edge.addColorStop(1, warmth > .5 ? '#2a344638' : '#0c1a3366');
    pen.fillStyle = edge;
    pen.fillRect(0, 0, W, H);
  }

  // A water bead drawn as a lens: the view behind it, turned upside down, with a dark rim and a bright crescent.
  function drawBead(pen, x, y, r, stretch, sharp) {
    pen.save();
    pen.translate(x, y);
    pen.scale(1 / Math.sqrt(stretch), stretch);
    pen.beginPath();
    pen.arc(0, 0, r, 0, TAU);
    pen.save();
    pen.clip();
    pen.fillStyle = '#16283a';
    pen.fillRect(-r, -r, 2 * r, 2 * r);
    pen.rotate(Math.PI);
    pen.filter = sharp < .99 ? `blur(${((1 - sharp) * 3.2).toFixed(2)}px)` : 'none';
    pen.drawImage(lens, -r * 1.18, -r * 1.18, r * 2.36, r * 2.36);
    pen.filter = 'none';
    pen.rotate(-Math.PI);
    const rim = pen.createRadialGradient(0, 0, r * .45, 0, 0, r);
    rim.addColorStop(0, 'rgba(10,22,36,0)');
    rim.addColorStop(.78, 'rgba(10,22,36,.32)');
    rim.addColorStop(1, 'rgba(6,14,26,.9)');
    pen.fillStyle = rim;
    pen.fillRect(-r, -r, 2 * r, 2 * r);
    const crescent = pen.createRadialGradient(0, r * .55, r * .1, 0, r * .4, r * .75);
    crescent.addColorStop(0, 'rgba(232,248,246,.45)');
    crescent.addColorStop(1, 'rgba(232,248,246,0)');
    pen.fillStyle = crescent;
    pen.fillRect(-r, -r, 2 * r, 2 * r);
    pen.restore();
    pen.strokeStyle = 'rgba(214,243,237,.55)';
    pen.lineWidth = 1.3;
    pen.stroke();
    pen.fillStyle = 'rgba(255,255,255,.9)';
    pen.beginPath();
    pen.ellipse(-r * .36, -r * .42, r * .13, r * .08, -.6, 0, TAU);
    pen.fill();
    pen.restore();
  }

  function drawRail(pen, t) {
    const [y0, y1] = RAIL;
    pen.save();
    const steel = pen.createLinearGradient(0, y0 - 16, 0, y1 + 16);
    steel.addColorStop(0, '#2c3c4c');
    steel.addColorStop(.35, '#8aa3b4');
    steel.addColorStop(.55, '#203142');
    steel.addColorStop(1, '#0c1724');
    pen.fillStyle = steel;
    pen.beginPath();
    pen.moveTo(-10, y0 - 14);
    pen.lineTo(W + 10, y1 - 14);
    pen.lineTo(W + 10, y1 + 14);
    pen.lineTo(-10, y0 + 14);
    pen.closePath();
    pen.fill();
    // Small beads already hanging along the underside, out of focus.
    for (let i = 0; i < 14; i++) {
      const x = 40 + i * 93 + (i % 3) * 17;
      if (Math.abs(x - BEAD.x) < 90) continue;
      const y = mix(y0, y1, x / W) + 16 + (i % 2) * 2;
      const r = 5 + (i * 7 % 5);
      pen.fillStyle = 'rgba(150,190,205,.38)';
      pen.beginPath();
      pen.arc(x, y + r * .6, r, 0, TAU);
      pen.fill();
      pen.fillStyle = 'rgba(255,255,255,.55)';
      pen.fillRect(x - r * .4, y + r * .1, 2, 2);
    }
    pen.restore();
  }

  function drawBeadShot(pen, model, t) {
    const drift = clamp((t - START) / (CUT - START));
    // The view inside the bead: from the bead toward the gate, narrow lens.
    look(V(-1.05 + .1 * drift, 1.15, 25.05), V(.07, 9.76, 25.75), 46);
    renderer.render(scene, camera);
    const source = renderer.domElement, side = source.height * .6;
    lensPen.drawImage(source, (source.width - side) / 2, (source.height - side) / 2, side, side, 0, 0, 256, 256);
    // The soft background: the same roof from just behind the bead.
    look(V(-1.3 + .14 * drift, .8, 25.2 - .05 * drift), V(.4, 9.76, 25.55), 40);
    renderer.render(scene, camera);
    softPen.filter = 'blur(5px)';
    softPen.drawImage(source, -12, -8, 664, 376);
    softPen.filter = 'none';
    pen.drawImage(soft, 0, 0, W, H);
    pen.fillStyle = 'rgba(12,26,44,.28)';
    pen.fillRect(0, 0, W, H);
    streaksOver(pen, t, .8);
    drawRail(pen, t);

    const sharp = smooth(208.2, 209.8, t);
    const swell = smooth(209.6, SLIP, t);
    const fall = Math.max(0, t - SLIP);
    const r = BEAD.r * (1 + .1 * swell);
    const stretch = 1 + .16 * swell + (fall > 0 ? .22 : 0) + Math.sin(t * 9) * .012 * (1 - swell);
    const x = BEAD.x;
    const railY = mix(RAIL[0], RAIL[1], x / W) + 14;
    const y = railY + r * (1.02 + .14 * swell) + .5 * FALL * fall * fall;
    // The neck that holds the bead to the rail thins, then lets go and leaves a small bead behind.
    pen.fillStyle = 'rgba(150,190,205,.3)';
    if (fall <= 0) {
      const neck = r * (.38 - .24 * swell);
      pen.beginPath();
      pen.moveTo(x - neck, railY - 2);
      pen.quadraticCurveTo(x - neck * .6, y - r * .8, x - r * .7, y - r * .62);
      pen.lineTo(x + r * .7, y - r * .62);
      pen.quadraticCurveTo(x + neck * .6, y - r * .8, x + neck, railY - 2);
      pen.closePath();
      pen.fill();
    } else {
      pen.beginPath();
      pen.arc(x, railY + 7, 7 + 2 * Math.exp(-fall * 20) * Math.sin(fall * 60), 0, TAU);
      pen.fill();
    }
    drawBead(pen, x, y, r, stretch, sharp);
    vignette(pen, 0);
  }

  function drawPuddleShot(pen, model, t, s, reduced) {
    let i = 0;
    while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
    const [t0, p0, l0, f0] = KEYS[i], [t1, p1, l1, f1] = KEYS[i + 1];
    const u = i === 0 ? smooth(LAND, t1, t) : i === 2 ? smoother(t0, t1, t) : clamp((t - t0) / (t1 - t0));
    const position = p0.clone().lerp(p1, u);
    const direction = l0.clone().sub(p0).normalize().lerp(l1.clone().sub(p1).normalize(), u).normalize();
    look(position, position.clone().add(direction), mix(f0, f1, u));

    const ripples = model.water.ripples.value;
    ripples[0].set(PUDDLE.x, PUDDLE.z, LAND, reduced ? 0 : 1);
    ripples[1].set(PUDDLE.x - .22, PUDDLE.z + .18, 212.15, reduced ? 0 : .32);
    ripples[2].set(PUDDLE.x + .16, PUDDLE.z - .3, 212.9, reduced ? 0 : .26);
    model.water.split.value.set(SEAM, bump(211.42, 211.7, 212.9, 214.1, t), smooth(213.4, 215.4, t));
    reflect(model);
    renderer.render(scene, camera);
    model.water.mirrorMix.value = 0;
    pen.drawImage(renderer.domElement, 0, 0, W, H);

    // The falling drop and its splash, placed by the 3D camera.
    if (t < LAND) {
      const ahead = LAND - t;
      const top = V(PUDDLE.x, -PUDDLE.z, DECK + 4.6 * ahead + 4.9 * ahead * ahead);
      const tail = V(PUDDLE.x, -PUDDLE.z, DECK + 4.6 * (ahead + .02) + 4.9 * (ahead + .02) ** 2);
      const [x, y] = screen(top), [, y0] = screen(tail);
      const r = 9;
      pen.save();
      pen.translate(x, y);
      pen.scale(1, Math.max(1, (y - y0) / r * .5 + 1));
      pen.fillStyle = 'rgba(190,226,236,.75)';
      pen.beginPath();
      pen.arc(0, 0, r, 0, TAU);
      pen.fill();
      pen.fillStyle = 'rgba(255,255,255,.9)';
      pen.fillRect(-3, -4, 3, 3);
      pen.restore();
    } else if (t < LAND + .5 && !reduced) {
      const age = t - LAND;
      pen.fillStyle = `rgba(226,244,248,${.85 * (1 - age / .5)})`;
      for (let k = 0; k < 9; k++) {
        const a = k / 9 * TAU + .3, speed = .55 + (k * 37 % 10) / 30, up = 1.1 + (k * 53 % 10) / 18;
        const height = up * age - 4.9 * age * age;
        if (height < 0) continue;
        const [x, y] = screen(new THREE.Vector3(PUDDLE.x + Math.cos(a) * speed * age, DECK + height, PUDDLE.z + Math.sin(a) * speed * age));
        pen.beginPath();
        pen.arc(x, y, 2.4, 0, TAU);
        pen.fill();
      }
    }
    streaksOver(pen, t, 1 - smooth(213, 215.4, t));
    // Daylight wash once the sun is through.
    if (s > 0) {
      const wash = pen.createRadialGradient(330, 110, 0, 330, 110, 700);
      wash.addColorStop(0, `rgba(255,233,191,${.45 * s})`);
      wash.addColorStop(.42, `rgba(255,234,197,${.17 * s})`);
      wash.addColorStop(1, 'rgba(197,213,229,0)');
      pen.fillStyle = wash;
      pen.fillRect(0, 0, W, H);
    }
    vignette(pen, s);
  }

  return {
    draw(pen, frame, ultra) {
      const model = attach('rooftop');
      if (!model) return false;
      const t = frame.time;
      group.visible = true;
      actor.visible = false;
      const s = light(model, t, ultra);
      model.water.time.value = frame.reduced ? 0 : t;
      if (t < CUT) {
        cloud.visible = true;
        drawBeadShot(pen, model, t);
      } else {
        drawPuddleShot(pen, model, t, s, frame.reduced);
      }
      return true;
    },
    hide() {
      group.visible = false;
    },
    dispose() {
      mirror.dispose();
      rain.dispose();
      skyTexture.dispose();
      group.traverse(obj => {
        if (!obj.isMesh) return;
        obj.geometry.dispose();
        obj.material.map?.dispose();
        obj.material.dispose();
      });
    },
  };
}
