import * as THREE from './vendor/three.module.min.mjs';

// The storm breaks on the rooftop (3:27.6-3:46.4). A bead hangs under the fence rail with the torii upside down inside
// it, slips into the musical return, and lands in the puddle that spans two pavers in front of the gate. The ripple
// bends the gate's reflection, and the clouds part over the roof: the opening tears wide in the puddle's sky and
// the light shaft lands as one tilt finds the real gate. The rest of the rooftop shots stay closed until 4:44.5.
const W = 1280;
const H = 720;
const TAU = Math.PI * 2;
const START = 207.637;
const SLIP = 210.86; // the swell after the breath in the music
const FALL = 12000; // px/s² for the bead, so it leaves the frame at about the speed the drop enters the next shot
const CUT = 211.16; // the bead leaves the frame; the drop enters the puddle shot at the same speed
const LAND = 211.387; // the musical return
const BEAD = { x: 630, r: 78 }; // lined up with where the drop enters the puddle shot
const RAIL = [176, 190]; // the rail's top edge at the left and right of the frame
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, p) => a + (b - a) * p;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };

function canvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}


function puddleSurface(mirror) {
  // The puddle's COLOR_0 alpha fades to 0 at its rim; transparency gives it a soft wet edge.
  return new THREE.ShaderMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    uniforms: {
      reflection: { value: mirror.texture },
      reflectionMatrix: { value: new THREE.Matrix4() },
      impact: { value: new THREE.Vector3() },
      age: { value: -1 },
      clock: { value: 0 },
    },
    vertexShader: `
      uniform mat4 reflectionMatrix;
      varying vec4 reflected;
      varying vec3 surface;
      varying float edge;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        surface = world.xyz;
        reflected = reflectionMatrix * world;
        #ifdef USE_COLOR_ALPHA
          edge = color.a;
        #else
          edge = 1.;
        #endif
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform sampler2D reflection;
      uniform vec3 impact;
      uniform float age, clock;
      varying vec4 reflected;
      varying vec3 surface;
      varying float edge;
      void main() {
        vec2 offset = surface.xz - impact.xz;
        float distanceToImpact = length(offset);
        float trailing = .03 + max(age, 0.) * .39 - distanceToImpact;
        float packet = smoothstep(-.031, .0, trailing) * exp(-max(trailing, 0.) * 12.);
        float slope = age > 0. ? cos(trailing * 106.) * packet * exp(-age * 1.2) : 0.;
        vec2 bend = offset / max(distanceToImpact, .001) * slope;
        // Rain rings: one drop per 18 cm cell, each on its own beat.
        vec2 cell = surface.xz / .18, id = floor(cell);
        float seed = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
        float phase = fract(clock * .8 + seed);
        vec2 away = fract(cell) - .5 - (vec2(fract(seed * 7.3), fract(seed * 13.1)) - .5) * .5;
        float radius = length(away), front = phase * .55 - radius;
        float ring = cos(front * 70.) * smoothstep(-.05, 0., front) * exp(-max(front, 0.) * 18.) * (1. - phase);
        bend += away / max(radius, .001) * ring * .3;
        slope += max(ring, 0.) * .1;
        vec2 uv = reflected.xy / reflected.w + bend * .038;
        vec3 picture = texture2D(reflection, clamp(uv, .002, .998)).rgb;
        // A deep, cool mirror of the storm sky; darker toward the soaked rim.
        vec3 water = picture * vec3(.62,.72,.84) * mix(.32, .2, 1. - edge) + vec3(.012,.018,.026);
        water += max(slope, 0.) * vec3(.38,.51,.56);
        gl_FragColor = vec4(water, smoothstep(.0, .9, edge));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function createStorm(renderer) {
  const camera = new THREE.PerspectiveCamera(46, W / H, .03, 2400);
  const mirror = new THREE.WebGLRenderTarget(16, 16);
  const scratch = new THREE.WebGLRenderTarget(1, 1);
  const mirrorCamera = new THREE.PerspectiveCamera();
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  const bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  const wet = puddleSurface(mirror);
  const layouts = new WeakMap();
  const soft = canvas(640, 360);
  const softPen = soft.getContext('2d');
  const lens = canvas(256, 256);
  const lensPen = lens.getContext('2d');
  const projected = new THREE.Vector3();

  function layout(roof) {
    if (!layouts.has(roof)) {
      const anchor = roof.group.getObjectByName('ToriiReflectionAnchor');
      const puddle = roof.group.getObjectByProperty('name', 'web_Torii_mirror_puddle')
        ?? roof.group.getObjectByProperty('name', 'web Torii mirror puddle');
      if (!anchor || !puddle) throw new Error('The storm needs the rooftop torii anchor and mirror puddle.');
      const gate = anchor.getWorldPosition(new THREE.Vector3());
      const impact = new THREE.Box3().setFromObject(puddle).getCenter(new THREE.Vector3());
      // At this angle the wet surface catches the gate's crossbar above the planting.
      const low = impact.clone().lerp(gate, -.29);
      low.y = impact.y + .59;
      const close = roof.presets.toriiClose.getWorldPosition(new THREE.Vector3());
      const reveal = roof.presets.lowWide.getWorldPosition(new THREE.Vector3()).lerp(close, .23);
      const crest = gate.clone().add(new THREE.Vector3(0, 1.35, 0));
      // Clear only the near edge of the water for the macro camera.
      const plants = [];
      roof.group.traverse(mesh => {
        if (mesh.isMesh && ['Botanical pigment', 'Flower bank'].includes(mesh.material.name)) plants.push(mesh);
      });
      const clearance = [
        new THREE.Plane(new THREE.Vector3(-1, 0, 0), impact.x - .46),
        new THREE.Plane(new THREE.Vector3(1, 0, 0), -impact.x - .46),
        new THREE.Plane(new THREE.Vector3(0, 0, -1), impact.z - .18),
        new THREE.Plane(new THREE.Vector3(0, 0, 1), -low.z - .1),
      ];
      const plantMaterials = [...new Set(plants.map(mesh => mesh.material))];
      layouts.set(roof, { puddle, impact, low, close, reveal, crest, plants, plantMaterials, clearance });
    }
    return layouts.get(roof);
  }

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
    return [(projected.x + 1) * W / 2, (1 - projected.y) * H / 2];
  }

  function reflect(scene, puddle, plants, height) {
    const width = Math.max(2, renderer.domElement.width >> 1);
    const tall = Math.max(2, renderer.domElement.height >> 1);
    if (mirror.width !== width || mirror.height !== tall) mirror.setSize(width, tall);
    mirrorCamera.copy(camera);
    mirrorCamera.position.y = 2 * height - camera.position.y;
    const forward = camera.getWorldDirection(new THREE.Vector3());
    forward.y = -forward.y;
    mirrorCamera.up.set(0, -1, 0);
    mirrorCamera.lookAt(mirrorCamera.position.clone().add(forward));
    mirrorCamera.updateMatrixWorld();
    wet.uniforms.reflectionMatrix.value.copy(bias).multiply(mirrorCamera.projectionMatrix)
      .multiply(mirrorCamera.matrixWorldInverse);
    const target = renderer.getRenderTarget();
    const planes = renderer.clippingPlanes;
    const visible = puddle.visible;
    const visiblePlants = plants.filter(mesh => mesh.visible);
    // Refresh the shadow map with every caster present before the mirror hides the plants, so a
    // seek never reflects the previous shot's shadows (the outer pass then reuses this map).
    renderer.setRenderTarget(scratch);
    renderer.render(scene, camera);
    try {
      clip.constant = -(height + .003);
      puddle.visible = false;
      for (const mesh of visiblePlants) mesh.visible = false;
      renderer.shadowMap.needsUpdate = false;
      renderer.clippingPlanes = [clip];
      renderer.setRenderTarget(mirror);
      renderer.render(scene, mirrorCamera);
    } finally {
      renderer.setRenderTarget(target);
      renderer.clippingPlanes = planes;
      puddle.visible = visible;
      for (const mesh of visiblePlants) mesh.visible = true;
    }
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

  function vignette(pen) {
    const edge = pen.createRadialGradient(650, 330, 250, 640, 360, 780);
    edge.addColorStop(0, '#0b1d3100');
    edge.addColorStop(1, '#0c1a3366');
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

  function drawRail(pen) {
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

  function drawBeadShot(pen, scene, { close, crest }, t) {
    const drift = clamp((t - START) / (CUT - START));
    const lensPosition = close.clone().add(new THREE.Vector3(.12 * drift, 0, .38));
    look(lensPosition, crest, 56);
    renderer.render(scene, camera);
    const source = renderer.domElement, side = source.height * .82;
    lensPen.drawImage(source, (source.width - side) / 2, (source.height - side) / 2, side, side, 0, 0, 256, 256);
    look(lensPosition.add(new THREE.Vector3(-.14, .06, .30)), crest, 47);
    renderer.render(scene, camera);
    // Blur fades the edges to transparent; a sharp pass underneath keeps the previous frame from showing.
    softPen.drawImage(source, -12, -8, 664, 376);
    softPen.filter = 'blur(5px)';
    softPen.drawImage(source, -12, -8, 664, 376);
    softPen.filter = 'none';
    pen.drawImage(soft, 0, 0, W, H);
    pen.fillStyle = 'rgba(12,26,44,.28)';
    pen.fillRect(0, 0, W, H);
    streaksOver(pen, t, .8);
    drawRail(pen);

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
    vignette(pen);
  }

  function drawPuddleShot(pen, scene, { puddle, impact, low, reveal, crest, plants, plantMaterials, clearance }, t, reduced) {
    const settle = smooth(LAND, 212.4, t);
    const tilt = smoother(214.2, 220.6, t);
    const position = low.clone().add(new THREE.Vector3(0, .025 * settle, 0)).lerp(reveal, tilt);
    const near = impact.clone().add(new THREE.Vector3(0, mix(.17, .015, settle), 0));
    const direction = near.sub(low).normalize().lerp(crest.clone().sub(reveal).normalize(), tilt);
    look(position, position.clone().add(direction), mix(34, 49, tilt));

    wet.uniforms.impact.value.copy(impact);
    wet.uniforms.age.value = reduced ? -1 : t - LAND;
    wet.uniforms.clock.value = reduced ? 0 : t;
    const surface = puddle.material;
    const localClipping = renderer.localClippingEnabled;
    const plantClipping = plantMaterials.map(material => [material, material.clippingPlanes, material.clipIntersection]);
    try {
      renderer.localClippingEnabled = true;
      for (const [material] of plantClipping) {
        material.clippingPlanes = clearance;
        material.clipIntersection = true;
      }
      reflect(scene, puddle, plants, impact.y);
      puddle.material = wet;
      renderer.render(scene, camera);
    } finally {
      puddle.material = surface;
      renderer.localClippingEnabled = localClipping;
      for (const [material, planes, intersection] of plantClipping) {
        material.clippingPlanes = planes;
        material.clipIntersection = intersection;
      }
    }
    pen.drawImage(renderer.domElement, 0, 0, W, H);

    // The falling drop and its splash, placed by the 3D camera.
    if (t < LAND) {
      const ahead = LAND - t;
      const top = new THREE.Vector3(impact.x, impact.y + 4.6 * ahead + 4.9 * ahead * ahead, impact.z);
      const tail = new THREE.Vector3(impact.x, impact.y + 4.6 * (ahead + .02) + 4.9 * (ahead + .02) ** 2, impact.z);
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
        const [x, y] = screen(new THREE.Vector3(impact.x + Math.cos(a) * speed * age, impact.y + height, impact.z + Math.sin(a) * speed * age));
        pen.beginPath();
        pen.arc(x, y, 2.4, 0, TAU);
        pen.fill();
      }
    }
    streaksOver(pen, t, 1 - .55 * smooth(213.4, 215.6, t));
    vignette(pen);
  }

  return {
    draw(pen, frame, scene, roof) {
      const stage = layout(roof);
      const t = frame.time;
      // After the return the clouds part (3:31.5-3:35.2), then the shaft lands as the rain eases.
      roof.handles.opening.value = smoother(211.55, 215.2, t);
      const clearing = smooth(213.4, 215.6, t);
      roof.update(frame.reduced ? 0 : frame.local, 1 - .8 * clearing);
      if (t < CUT) drawBeadShot(pen, scene, stage, t);
      else drawPuddleShot(pen, scene, stage, t, frame.reduced);
      return true;
    },
    dispose() {
      wet.dispose();
      mirror.dispose();
      scratch.dispose();
    },
  };

}
