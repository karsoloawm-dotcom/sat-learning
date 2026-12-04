import * as THREE from './vendor/three.module.min.mjs';

// City life: fireworks over the two Tokyo aerials. See city-life.mjs for the layer contract.
// Bursts land on film.mjs's beat grid (128 BPM, counted from RETURN). The beats are the strongest onsets
// in the soundtrack inside each shot: tokyoHigh's accents at 2:20.1, 2:25.8, 2:27.2, 2:30.5, 2:32.3 and 2:34.2,
// and tokyoLow's single shell, then the run after the drop-out at 4:10.8 up to the peak at 4:15.0.
const BEAT = .46875;
const RETURN = 211.387;
const W = 1280;
const H = 720;
const RISE = 1.6; // seconds from the launch to the burst
const PEONY = 0, CHRYSANTHEMUM = 1, WILLOW = 2;
// Per kind: life and trail length in seconds, [Auto, Ultra] stars and trail segments per star.
const KINDS = [
  { life: 1.7, trail: .22, tiers: [[80, 1], [120, 2]] },
  { life: 2.6, trail: .5, tiers: [[100, 2], [150, 3]] },
  { life: 3.8, trail: 1.1, tiers: [[60, 5], [90, 8]] }, // enough segments for the trail to follow its droop
];
// [beat, shot, kind, map x, map y, height, radius m, colour, second colour]. Positions use tokyo.mjs's
// V(x, y, height) and were solved from screen points with each shot's camera at its burst time.
// Golds and roses against tokyoHigh's blue. tokyoLow's shells burst in pale haze, so none of them burns white:
// saturated magenta, orange, violet and teal.
const SHELLS = [
  [-152, 'tokyoHigh', PEONY, -273, -123, 260, 95, '#ff8fa8', '#ffd08a'],
  [-140, 'tokyoHigh', CHRYSANTHEMUM, 143, 133, 300, 115, '#ffc46b'],
  [-137, 'tokyoHigh', CHRYSANTHEMUM, -155, 47, 320, 140, '#b98cff'],
  [-130, 'tokyoHigh', WILLOW, -275, -194, 280, 120, '#ffb85c'],
  [-126, 'tokyoHigh', PEONY, 44, -160, 250, 95, '#7fe0ff', '#eaf6ff'],
  [-126, 'tokyoHigh', PEONY, 142, 94, 290, 100, '#ff7f9c', '#ffe0b8'],
  [-122, 'tokyoHigh', WILLOW, -85, -55, 300, 150, '#ffbe66'],
  [78, 'tokyoLow', PEONY, -647, 209, 155, 110, '#ff5c9a', '#ffd6e6'],
  [86, 'tokyoLow', CHRYSANTHEMUM, -252, 552, 167, 130, '#ff8a2a'],
  [88, 'tokyoLow', PEONY, -773, 276, 196, 130, '#8f6bff', '#ff7fbf'],
  [90, 'tokyoLow', CHRYSANTHEMUM, -396, 436, 162, 120, '#ff5c86'],
  [91, 'tokyoLow', PEONY, -198, 500, 147, 90, '#3fd6ff', '#e6fbff'],
  [93, 'tokyoLow', WILLOW, -657, 386, 224, 190, '#ff9a24'],
].map(([beat, shot, kind, x, y, height, radius, color, after = color]) => ({
  t0: RETURN + beat * BEAT, shot, kind, radius, life: KINDS[kind].life, color, after,
  origin: new THREE.Vector3(x, height, -y),
  rgb: [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)),
}));
const SHOTS = new Set(SHELLS.map(shell => shell.shot));

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// How brightly a shell burns at a time: the burst flash, then the slow fade of its stars (as in the shader).
function burning(shell, time) {
  const tau = time - shell.t0;
  if (tau < 0 || tau > shell.life) return [0, 0];
  const flash = 2.2 * Math.exp(-tau * 8);
  return [(1 + flash) * (1 - smooth(.5 * shell.life, shell.life, tau)), flash];
}

// Each instance is one segment of a star's trail (or the rising shell's tail), drawn as a ribbon in screen space
// between two times on the star's path, so the streaks stay continuous at any speed and resolution.
const vertexShader = `
  #define COUNT ${SHELLS.length}
  uniform float uTime, uFocal, uMinPx, uMist;
  uniform vec2 uRes;
  uniform vec4 uOrigin[COUNT], uShape[COUNT];
  uniform vec3 uColor[COUNT], uAfter[COUNT];
  attribute vec3 aDir;   // star direction and speed, or the rising shell's lean at the launch point
  attribute vec4 aSpark; // shell, head lag in seconds, seed (<0 for the rising shell), head position along the trail
  attribute vec2 aTail;  // tail lag, tail position along the trail
  varying vec3 vColor;
  varying float vGlow, vSide;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  // Where a star is a time tau after its shell's burst, its brightness (w), and its colour.
  vec4 star(int i, float tau, float along, out vec3 color) {
    vec4 o = uOrigin[i];
    float kind = uShape[i].x, radius = uShape[i].y, life = uShape[i].z, seed = aSpark.z;
    if (seed < 0.) {
      float s = clamp(tau / ${RISE.toFixed(2)} + 1., 0., 1.);
      vec3 p = mix(vec3(o.x + aDir.x, 4., o.z + aDir.z), o.xyz, 1. - (1. - s) * (1. - s));
      color = vec3(1., .8, .55);
      return vec4(p, step(-${RISE.toFixed(2)}, tau) * step(tau, 0.) * (1. - along) * (.55 + .45 * hash(floor(uTime * 30.))));
    }
    // Thrown out against air drag (k), then falling, carried a little downwind. The willow's heavy stars brake hard
    // and fall from the start (terminal .5 radius/s); the drift is what bends its tails when seen from above.
    float k = kind > 1.5 ? 2.2 : kind > .5 ? 1.9 : 2.6;
    float t = max(tau, 0.), e = exp(-k * t);
    vec3 p = o.xyz + aDir * radius * (1. - e);
    p += vec3(.6, -1., .3) * radius * (kind > 1.5 ? .5 : .3 / life) * (t - (1. - e) / k);
    float age = t / (life * (.8 + .2 * seed));
    float glow = step(0., tau) * (1. - smoothstep(.55, 1., age)) * (1. + 1.2 * exp(-t * 8.)) * pow(1. - along, 2.);
    if (kind > .5 && kind < 1.5 && age > .45) glow *= .25 + .75 * step(.5, hash(floor(uTime * 24.) + seed * 311.)); // crackle
    color = kind > 1.5 ? mix(uColor[i], vec3(.85, .42, .15), smoothstep(.3, 1., age))
      : kind > .5 ? mix(mix(vec3(1., .95, .86), uColor[i], .5), uColor[i], smoothstep(0., .35, age))
      : mix(uColor[i], uAfter[i], smoothstep(.35, .55, age));
    color = mix(color, vec3(1., .72, .38), along * .6); // trails burn warmer
    return vec4(p, glow);
  }
  void main() {
    int i = int(aSpark.x);
    float tau = uTime - uOrigin[i].w, end = position.x;
    vec3 headColor, tailColor;
    vec4 head = star(i, tau - aSpark.y, aSpark.w, headColor);
    vec4 tail = star(i, tau - aTail.x, aTail.y, tailColor);
    vec4 near = modelViewMatrix * vec4(head.xyz, 1.), far = modelViewMatrix * vec4(tail.xyz, 1.);
    vec4 view = end < .5 ? near : far;
    // Through haze, but kept brighter than the city's own fog so the light reads (the overlay adds the scatter).
    float depth = -view.z * uMist;
    float glow = mix(head.w, tail.w, end) * exp(-depth * depth * .25 - depth * .05);
    float px = uShape[i].y * (uShape[i].x > 1.5 ? .008 : .011) * (1. - .6 * end) * uFocal / -view.z;
    glow *= min(1., px / uMinPx); // hairline stars dim rather than shimmer
    px = max(px, uMinPx);
    vec4 a = projectionMatrix * near, b = projectionMatrix * far;
    vec2 line = (a.xy / a.w - b.xy / b.w) * uRes;
    vec2 along = length(line) > 1e-3 ? normalize(line) : vec2(1., 0.);
    vec4 clip = end < .5 ? a : b;
    clip.xy += (vec2(-along.y, along.x) * position.y + along * (.5 - end)) * px / uRes * clip.w;
    gl_Position = head.w + tail.w < .004 ? vec4(2., 2., 2., 1.) : clip;
    vColor = mix(headColor, tailColor, end);
    vGlow = glow;
    vSide = position.y;
  }`;
// Premultiplied 'over': near-additive light on the dark blue city; in thicker haze (uCover) the stars cover more
// of the pale air behind them so their colour still reads.
const fragmentShader = `
  uniform float uCover;
  varying vec3 vColor;
  varying float vGlow, vSide;
  void main() {
    float a = vGlow * (.7 * exp(-vSide * vSide * 2.5) + .6 * exp(-vSide * vSide * 12.));
    gl_FragColor = vec4(vColor * a, min(1., a) * uCover);
  }`;

function attach(root, { renderer, scene, ultra }) {
  let seed = 9137;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const dirs = [], sparks = [], tails = [];
  SHELLS.forEach((shell, i) => {
    const { trail, tiers } = KINDS[shell.kind];
    const [count, segments] = tiers[+ultra];
    for (let n = 0; n < count; n++) {
      // An even sphere of stars with jittered speeds, so the shells don't look machined.
      const y = 1 - 2 * (n + .5) / count, ring = Math.sqrt(1 - y * y), a = n * 2.39996 + i;
      const speed = .84 + .16 * random(), star = random();
      for (let j = 0; j < segments; j++) {
        dirs.push(Math.cos(a) * ring * speed, y * speed, Math.sin(a) * ring * speed);
        sparks.push(i, j * trail / segments, star, j / segments);
        tails.push((j + 1) * trail / segments, (j + 1) / segments);
      }
    }
    dirs.push((random() - .5) * .12 * shell.origin.y, 0, (random() - .5) * .12 * shell.origin.y);
    sparks.push(i, 0, -1, 0);
    tails.push(.22, 1);
  });
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  geometry.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(dirs), 3));
  geometry.setAttribute('aSpark', new THREE.InstancedBufferAttribute(new Float32Array(sparks), 4));
  geometry.setAttribute('aTail', new THREE.InstancedBufferAttribute(new Float32Array(tails), 2));
  geometry.instanceCount = sparks.length / 4;
  const raw = hex => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace); // written straight to the canvas
  const uniforms = {
    uTime: { value: 0 }, uFocal: { value: 1 }, uMinPx: { value: 1 }, uMist: { value: 0 }, uCover: { value: .5 }, uRes: { value: new THREE.Vector2() },
    uOrigin: { value: SHELLS.map(({ origin, t0 }) => new THREE.Vector4(origin.x, origin.y, origin.z, t0)) },
    uShape: { value: SHELLS.map(({ kind, radius, life }) => new THREE.Vector4(kind, radius, life, 0)) },
    uColor: { value: SHELLS.map(shell => raw(shell.color)) },
    uAfter: { value: SHELLS.map(shell => raw(shell.after)) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, toneMapped: false, fog: false,
    side: THREE.DoubleSide, // a ribbon's winding follows its direction on screen
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const streaks = new THREE.Mesh(geometry, material);
  streaks.frustumCulled = false;
  streaks.visible = false;
  // The burst light on the city below. It always exists (at zero when idle), so the light count never changes
  // and the district materials never recompile.
  const light = new THREE.PointLight('#ffd2a0', 0, 0, 1);
  root.add(streaks, light);
  const size = new THREE.Vector2();
  const glowAt = new THREE.Vector3();

  return {
    update(frame, shot, camera) {
      const active = SHOTS.has(shot);
      streaks.visible = active && !frame.reduced;
      light.intensity = 0;
      if (!active) return;
      renderer.getDrawingBufferSize(size);
      uniforms.uTime.value = frame.time;
      uniforms.uRes.value.copy(size).multiplyScalar(.5);
      uniforms.uFocal.value = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      uniforms.uMinPx.value = 1.2 * size.y / H;
      uniforms.uMist.value = scene.fog?.density ?? 0;
      uniforms.uCover.value = Math.min(1, Math.max(.5, uniforms.uMist.value * 600));
      // One light at the burning shells' centre of brightness, tinted by their colours.
      let total = 0;
      const tint = [0, 0, 0];
      light.position.set(0, 0, 0);
      for (const shell of SHELLS) {
        if (shell.shot !== shot) continue;
        const weight = (frame.reduced ? .18 : burning(shell, frame.time)[0]) * shell.radius / 100;
        if (!weight) continue;
        total += weight;
        light.position.addScaledVector(shell.origin, weight);
        shell.rgb.forEach((c, k) => tint[k] += c * weight);
      }
      if (!total) return;
      light.position.divideScalar(total);
      light.color.setRGB(...tint.map(c => (c / total + 255) / 510), THREE.SRGBColorSpace); // half towards white
      // Scaled by the viewing distance so the tint reads the same from 900 m up as from the low pass.
      light.intensity = total * .32 * camera.position.distanceTo(light.position);
    },
    overlay(pen, frame, shot, camera) {
      if (!SHOTS.has(shot)) return;
      const haze = Math.min(1.2, Math.max(.45, (scene.fog?.density ?? 0) * 700));
      const focal = H / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      let lift = 0;
      pen.save();
      pen.globalCompositeOperation = 'lighter';
      for (const shell of SHELLS) {
        if (shell.shot !== shot) continue;
        // Reduced motion keeps only a gentle, still glow where each shell would burst.
        const [glow, flash] = frame.reduced ? [.35, 0] : burning(shell, frame.time);
        if (glow < .01) continue;
        glowAt.copy(shell.origin).project(camera);
        if (glowAt.z > 1) continue;
        const x = (glowAt.x + 1) / 2 * W, y = (1 - glowAt.y) / 2 * H;
        const r = shell.radius / camera.position.distanceTo(shell.origin) * focal * (1.7 + .6 * haze);
        const [red, green, blue] = shell.rgb;
        const air = pen.createRadialGradient(x, y, 0, x, y, r);
        air.addColorStop(0, `rgba(${red},${green},${blue},${Math.min(.6, .26 * glow * haze)})`);
        air.addColorStop(.35, `rgba(${red},${green},${blue},${Math.min(.25, .1 * glow * haze)})`);
        air.addColorStop(1, `rgba(${red},${green},${blue},0)`);
        pen.fillStyle = air;
        pen.fillRect(x - r, y - r, 2 * r, 2 * r);
        lift += flash * shell.radius / 100;
      }
      if (lift > .01) {
        // The flash briefly lifts the whole sky of haze.
        pen.fillStyle = `rgba(255,226,196,${Math.min(.07, .02 * lift * haze)})`;
        pen.fillRect(0, 0, W, H);
      }
      pen.restore();
    },
    dispose() {
      root.remove(streaks, light);
      geometry.dispose();
      material.dispose();
    },
  };
}

export default { attach };
