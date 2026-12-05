import * as THREE from './vendor/three.module.min.mjs';

// City life: fireworks over the two Tokyo aerials. See city-life.mjs for the layer contract.
// Bursts land on film.mjs's beat grid (128 BPM, counted from RETURN). The beats are the strongest onsets
// in the soundtrack inside each shot: tokyoHigh's accents at 2:20.1, 2:25.8, 2:27.2, 2:30.5, 2:32.3 and 2:34.2,
// and tokyoLow's single shell, then the run after the drop-out at 4:10.8 up to the peak at 4:15.0.
// tokyoHigh is dusk: light shells. tokyoLow is a bright, hazy day, where light shells wash out, so it gets
// daytime colour-smoke shells (hiruhanabi) instead.
const BEAT = .46875;
const RETURN = 211.387;
const W = 1280;
const H = 720;
const RISE = 1.6; // seconds from the launch to the break
const PEONY = 0, CHRYSANTHEMUM = 1, WILLOW = 2, SMOKE = 3;
// Per kind: life and trail length in seconds, [Auto, Ultra] stars and trail segments per star.
// A smoke star burns for SMOKE_BURN seconds; its trail is the smoke it left, and the whole shell clears by its life.
const SMOKE_BURN = 1.4;
const KINDS = [
  { life: 1.9, trail: .22, tiers: [[80, 1], [120, 2]] },
  { life: 2.6, trail: .5, tiers: [[100, 2], [150, 3]] },
  { life: 3.8, trail: 1.1, tiers: [[60, 5], [90, 8]] }, // enough segments for the trail to follow its droop
  { life: 3.2, trail: 3.2, tiers: [[36, 8], [54, 12]] },
];
// [beat, shot, kind, map x, map y, height, radius m, colour, second colour]. Positions use tokyo.mjs's
// V(x, y, height) and were solved from screen points with each shot's camera at its break time. tokyoHigh's
// shells break 220-290 m above the tower top (182 m). tokyoLow's smoke shells sit fully inside the frame, and its
// climax (4:16) holds three of them with open sky between. Light shells go white-hot, then colour, then the second
// colour, then embers; a smoke shell's stars alternate its two colours.
const SHELLS = [
  [-152, 'tokyoHigh', PEONY, -181, -116, 420, 80, '#ffb43a', '#ff3a2e'],
  [-140, 'tokyoHigh', CHRYSANTHEMUM, 114, 56, 440, 90, '#8eeaff', '#16b8d8'],
  [-137, 'tokyoHigh', CHRYSANTHEMUM, -105, -26, 470, 105, '#c27bff', '#ff4f9a'],
  [-130, 'tokyoHigh', WILLOW, -206, -208, 420, 90, '#ffc35a', '#ff8a2a'],
  [-126, 'tokyoHigh', PEONY, 2, -195, 400, 70, '#bff7ff', '#20d0c0'],
  [-126, 'tokyoHigh', PEONY, 65, -29, 430, 75, '#ff4f7a', '#ffcf4a'],
  [-122, 'tokyoHigh', WILLOW, -90, -143, 450, 100, '#ffc35a', '#ff7a22'],
  [78, 'tokyoLow', SMOKE, -900, 381, 110, 85, '#d6246e', '#7a3fd6'],
  [86, 'tokyoLow', SMOKE, -426, 871, 130, 95, '#f2701d', '#d8283c'],
  [88, 'tokyoLow', SMOKE, -1069, 372, 140, 100, '#6a3fd6', '#159fb8'],
  [90, 'tokyoLow', SMOKE, -1085, 199, 145, 120, '#d8283c', '#f2701d'],
  [91, 'tokyoLow', SMOKE, -518, 855, 144, 100, '#159fb8', '#2bb673'],
  [93, 'tokyoLow', SMOKE, -924, 625, 161, 130, '#e0306e', '#f08a1a'],
].map(([beat, shot, kind, x, y, height, radius, color, after]) => ({
  t0: RETURN + beat * BEAT, shot, kind, radius, life: KINDS[kind].life,
  origin: new THREE.Vector3(x, height, -y),
  rgb: [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)),
  light: new THREE.Color(color),
  color, after,
}));
const SHOTS = new Set(SHELLS.map(shell => shell.shot));
const FIRST = Object.fromEntries([...SHOTS].map(shot => [shot, SHELLS.findIndex(shell => shell.shot === shot)]));
const raw = hex => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace); // written straight to the canvas
const SMOKE_COLOR = { tokyoHigh: raw('#4d5768'), tokyoLow: raw('#e2ddd8') }; // the puff's own colour in each shot's air

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// How brightly a shell burns at a time: the break flash, then the slow fade of its stars (as in the shader).
// A smoke shell only flashes; its smoke gives no light. Returns [glow, flash] in one reused buffer.
const burn = new Float32Array(2);
function burning(shell, time) {
  const tau = time - shell.t0;
  burn[0] = burn[1] = 0;
  if (tau < 0 || tau > shell.life) return burn;
  const flash = 2.2 * Math.exp(-tau * 8);
  burn[0] = shell.kind === SMOKE ? flash * .5 : (1 + flash) * (1 - smooth(.5 * shell.life, shell.life, tau));
  burn[1] = shell.kind === SMOKE ? flash * .5 : flash;
  return burn;
}

const shared = `
  #define COUNT ${SHELLS.length}
  uniform float uTime, uMist;
  uniform vec4 uOrigin[COUNT], uShape[COUNT];
  uniform vec3 uColor[COUNT], uAfter[COUNT];
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  // Through haze, but kept brighter than the city's own fog so the light reads (the overlay adds the scatter).
  float haze(float distance) { float depth = distance * uMist; return exp(-depth * depth * .25 - depth * .05); }`;
const noise = `
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash2(i), hash2(i + vec2(1., 0.)), f.x), mix(hash2(i + vec2(0., 1.)), hash2(i + 1.), f.x), f.y);
  }`;

// Each instance is one segment of a star's trail (or the rising shell's tail), drawn as a ribbon in screen space
// between two times on the star's path, so the streaks stay continuous at any speed and resolution.
const vertexShader = shared + `
  uniform float uFocal, uMinPx;
  uniform vec2 uRes;
  uniform vec3 uSun;
  attribute vec3 aDir;   // star direction and speed, or the rising shell's lean at the launch point
  attribute vec4 aSpark; // shell, head lag in seconds, seed (<0 for the rising shell), head position along the trail
  attribute vec2 aTail;  // tail lag, tail position along the trail
  varying vec3 vColor;
  varying float vGlow, vSide, vSmoke, vTrail, vSeed, vSunSide, vHaze;
  // Where a star is a time tau after its shell's break, its brightness (w), its colour, and whether its tip pops.
  vec4 star(int i, float tau, float along, out vec3 color, out float pop) {
    vec4 o = uOrigin[i];
    float kind = uShape[i].x, radius = uShape[i].y, life = uShape[i].z, seed = aSpark.z;
    pop = 0.;
    if (seed < 0.) {
      // The launch: a short, thin, wobbling streak that dims as it climbs (from above it foreshortens).
      float s = clamp(tau / ${RISE.toFixed(2)} + 1., 0., 1.);
      vec3 p = mix(vec3(o.x + aDir.x, 4., o.z + aDir.z), o.xyz, 1. - (1. - s) * (1. - s));
      p.xz += vec2(sin(s * 19. + o.w), cos(s * 15. + o.w)) * 2.5;
      color = vec3(1., .82, .58);
      return vec4(p, 2. * step(-${RISE.toFixed(2)}, tau) * step(tau, 0.) * (1. - along) * (1. - .6 * s)
        * (.75 + .5 * hash(floor(uTime * 30.))));
    }
    // A smoke star's trail is smoke left behind: tau is when that puff was left, along * life is its age.
    float smoke = step(2.5, kind), aged = along * life;
    // Thrown out against air drag (k), then falling, carried a little downwind. The willow's heavy stars brake hard
    // and fall from the start (terminal .5 radius/s); the drift is what bends the tails when seen from above.
    float k = smoke > .5 ? 2.4 : kind > 1.5 ? 2.2 : kind > .5 ? 1.9 : 2.6;
    float fall = smoke > .5 ? .08 : kind > 1.5 ? .5 : .3 / life;
    float t = max(tau, 0.), e = exp(-k * t);
    vec3 p = o.xyz + aDir * radius * (1. - e) + vec3(.6, -1., .3) * radius * fall * (t - (1. - e) / k);
    if (smoke > .5) {
      p += vec3(.6, -.4, .3) * radius * .1 * aged; // the smoke drifts downwind and sinks as it ages
      color = mix(seed < .5 ? uColor[i] : uAfter[i], vec3(1., .95, .85), (1. - smoothstep(0., .03, along)) * .7);
      return vec4(p, step(0., tau) * step(tau, ${SMOKE_BURN.toFixed(1)}) * .75 * (1. - smoothstep(.3 * life, life, aged))
        * (1. - smoothstep(.6 * life, life, t + aged))); // the whole shell clears
    }
    float age = t / (life * (.8 + .2 * seed));
    // A bright head leading a thin trail that fades fast; the overlay carries the break's flash.
    float glow = step(0., tau) * (1. - smoothstep(.55, 1., age)) * (1. + .6 * exp(-t * 8.)) * pow(1. - along, 3.)
      * (1. + .8 * (1. - smoothstep(0., .15, along)));
    glow *= 1. - .55 * smoothstep(.7, 1., age); // embers are dim
    glow *= .35 + .65 * smoothstep(.05, .45, t); // stars brighten as they ignite, so the young core never clips
    if (kind > 1.5 && along > .01) glow *= .55 + .9 * hash(floor(uTime * 24.) + seed * 91. + floor(along * 8.) * 13.); // sparkle
    if (age > .5) {
      pop = step(.62, hash(floor(uTime * 22.) + seed * 311.)) * step(along, .01);
      float flicker = step(.5, hash(floor(uTime * 22.) + seed * 173.));
      glow *= along < .01 ? .25 + 3. * pop : kind > .5 && kind < 1.5 ? .25 + .75 * flicker : 1.; // crackle at the tips
    }
    color = mix(vec3(1., .97, .9), uColor[i], smoothstep(0., .1, t)); // white-hot for the break's first frames
    color = mix(color, uAfter[i], smoothstep(.35, .6, age));
    color = mix(color, vec3(1., .36, .12), smoothstep(.7, 1., age));    // to embers
    color = mix(color, vec3(1., .72, .38), along * .5);                 // trails burn warmer
    return vec4(p, glow);
  }
  void main() {
    int i = int(aSpark.x);
    float tau = uTime - uOrigin[i].w, end = position.x, kind = uShape[i].x;
    vec3 headColor, tailColor;
    float headPop, tailPop;
    vec4 head = star(i, tau - aSpark.y, aSpark.w, headColor, headPop);
    vec4 tail = star(i, tau - aTail.x, aTail.y, tailColor, tailPop);
    vec4 near = modelViewMatrix * vec4(head.xyz, 1.), far = modelViewMatrix * vec4(tail.xyz, 1.);
    vec4 view = end < .5 ? near : far;
    float smoke = step(2.5, kind), trail = mix(aSpark.w, aTail.y, end), hazed = haze(-view.z);
    // Smoke keeps more of its body in the haze (it fades in colour instead, in the fragment shader).
    float glow = mix(head.w, tail.w, end) * (smoke > .5 ? .5 + .5 * hazed : hazed);
    // Light streaks taper from the head to a thin tail along the whole trail; smoke spreads as it ages.
    float width = aSpark.z < 0. ? .01 : smoke > .5 ? .035 * (1. + 3. * trail) : (kind > 1.5 ? .008 : .011) * (1. - .8 * trail);
    float px = uShape[i].y * width * uFocal / -view.z * (1. + 1.2 * headPop * (1. - end)); // a popping tip flares
    glow *= min(1., px / uMinPx); // hairline stars dim rather than shimmer
    px = max(px, uMinPx);
    vec4 a = projectionMatrix * near, b = projectionMatrix * far;
    vec2 line = (a.xy / a.w - b.xy / b.w) * uRes;
    vec2 along = length(line) > 1e-3 ? normalize(line) : vec2(1., 0.);
    vec4 clip = end < .5 ? a : b;
    // Light streaks get round-ish caps; smoke segments butt together, as overlapping caps would band it.
    clip.xy += (vec2(-along.y, along.x) * position.y + along * (.5 - end) * step(kind, 2.5)) * px / uRes * clip.w;
    gl_Position = head.w + tail.w < .004 ? vec4(2., 2., 2., 1.) : clip;
    vColor = mix(headColor, tailColor, end);
    vGlow = glow;
    vSide = position.y;
    vSmoke = smoke;
    vTrail = trail;
    vSeed = aSpark.z;
    vHaze = hazed;
    vec3 sun = (viewMatrix * vec4(uSun, 0.)).xyz;
    vSunSide = dot(vec2(-along.y, along.x), normalize(sun.xy + 1e-5)); // which side of this ribbon faces the sun
  }`;
// Light is additive, so the city shows through. Smoke is premultiplied 'over': a puffy volume lit on the sun side
// and shadowed on the other, desaturated and veiled by the distance haze.
const fragmentShader = noise + `
  uniform float uTime;
  uniform vec3 uFog;
  varying vec3 vColor;
  varying float vGlow, vSide, vSmoke, vTrail, vSeed, vSunSide, vHaze;
  void main() {
    float s = vSide * vSide;
    if (vSmoke < .5) {
      // Dimmer per star than the old 'over' blend: additively, a young shell's dense core would clip to white.
      gl_FragColor = vec4(vColor * vGlow * (.42 * exp(-s * 2.5) + .36 * exp(-s * 12.)), 0.);
      return;
    }
    float n = .6 * noise(vec2(vTrail * 14. + vSeed * 37., vSide * 1.3 + uTime * .25))
      + .4 * noise(vec2(vTrail * 31. + vSeed * 11., vSide * 2.7 - uTime * .4));
    float a = min(1., vGlow * smoothstep(.05, .8, exp(-s * 1.4) * (.45 + .9 * n)));
    vec3 color = mix(vColor, vec3(dot(vColor, vec3(.3, .59, .11))), .35) * (.6 + .55 * (.5 + .5 * vSide * vSunSide));
    color = mix(color, uFog, (1. - vHaze) * .5);
    gl_FragColor = vec4(color * a, a);
  }`;

// One billboard per shell: the smoke cloud a break leaves, lit from inside by the flash and then by its stars.
const puffVertex = shared + `
  uniform vec3 uSmoke;
  attribute float aShell;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha, vSeed;
  void main() {
    int i = int(aShell);
    vec4 o = uOrigin[i];
    float kind = uShape[i].x, radius = uShape[i].y, life = uShape[i].z, tau = uTime - o.w, t = max(tau, 0.);
    vec4 view = modelViewMatrix * vec4(o.xyz + vec3(.6, -.3, .3) * radius * .06 * t, 1.);
    view.xy += position.xy * radius * ((kind > 2.5 ? .45 : .3) + .55 * (1. - exp(-t * 1.2)));
    float lit = kind > 2.5 ? 0. : 2.4 * exp(-t * 6.) + .5 * exp(-t * 1.2) * (1. - smoothstep(.5 * life, life, t));
    vAlpha = step(0., tau) * smoothstep(0., .25, t) * (1. - smoothstep(2., 7., t)) * (kind > 2.5 ? .8 : .5) * haze(-view.z);
    vColor = uSmoke + uColor[i] * lit * .6;
    vUv = position.xy;
    vSeed = aShell * 7.31;
    gl_Position = vAlpha < .003 ? vec4(2., 2., 2., 1.) : projectionMatrix * view;
  }`;
const puffFragment = noise + `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha, vSeed;
  void main() {
    float r = length(vUv);
    if (r > 1.) discard;
    vec2 p = vUv * 2.3 + vSeed + uTime * .03;
    float n = .5 * noise(p) + .25 * noise(p * 2.07 + 3.1) + .125 * noise(p * 4.13 + 7.7);
    float a = smoothstep(.25, .7, n + .6 * (1. - r) - .3) * (1. - smoothstep(.55, 1., r)) * vAlpha;
    gl_FragColor = vec4(vColor * a, a);
  }`;

function quad(attributes) {
  const geometry = new THREE.InstancedBufferGeometry();
  for (const [name, values, size] of attributes) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), size));
  }
  geometry.instanceCount = attributes[0][1].length / attributes[0][2];
  return geometry;
}

function attach(root, { renderer, scene, ultra }) {
  // The streaks need instancing and dynamically indexed uniform arrays; without WebGL2 the layer stays off.
  if (!renderer.capabilities.isWebGL2) return null;
  let seed = 9137;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const dirs = [], sparks = [], tails = [];
  SHELLS.forEach((shell, i) => {
    const { trail, tiers } = KINDS[shell.kind];
    const [count, segments] = tiers[+ultra];
    for (let n = 0; n < count; n++) {
      // A sphere of stars with ragged directions and speeds, so the rays are uneven like a real shell's.
      const y = 1 - 2 * (n + .5) / count, ring = Math.sqrt(1 - y * y), a = n * 2.39996 + i;
      const dir = [Math.cos(a) * ring, y, Math.sin(a) * ring].map(v => v + (random() - .5) * .3);
      const speed = (.72 + .28 * random()) / Math.hypot(...dir), star = random();
      for (let j = 0; j < segments; j++) {
        dirs.push(...dir.map(v => v * speed));
        sparks.push(i, j * trail / segments, star, j / segments);
        tails.push((j + 1) * trail / segments, (j + 1) / segments);
      }
    }
    dirs.push((random() - .5) * .12 * shell.origin.y, 0, (random() - .5) * .12 * shell.origin.y);
    sparks.push(i, 0, -1, 0);
    tails.push(.12, 1);
  });
  const corners = new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3);
  const geometry = quad([['aDir', dirs, 3], ['aSpark', sparks, 4], ['aTail', tails, 2]]);
  geometry.setAttribute('position', corners);
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  const puffGeometry = quad([['aShell', SHELLS.map((_, i) => i), 1]]);
  puffGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  puffGeometry.setIndex([0, 1, 2, 2, 1, 3]);
  const uniforms = {
    uTime: { value: 0 }, uFocal: { value: 1 }, uMinPx: { value: 1 }, uMist: { value: 0 },
    uRes: { value: new THREE.Vector2() }, uSmoke: { value: new THREE.Color() }, uFog: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(85, 35, -68).normalize() }, // tokyoLow's sun, tokyo.mjs V(85, 68, 35)
    uOrigin: { value: SHELLS.map(({ origin, t0 }) => new THREE.Vector4(origin.x, origin.y, origin.z, t0)) },
    uShape: { value: SHELLS.map(({ kind, radius, life }) => new THREE.Vector4(kind, radius, life, 0)) },
    uColor: { value: SHELLS.map(shell => raw(shell.color)) },
    uAfter: { value: SHELLS.map(shell => raw(shell.after)) },
  };
  const blend = {
    uniforms, transparent: true, depthWrite: false, toneMapped: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  };
  const material = new THREE.ShaderMaterial({
    ...blend, vertexShader, fragmentShader,
    side: THREE.DoubleSide, // a ribbon's winding follows its direction on screen
  });
  const puffMaterial = new THREE.ShaderMaterial({ ...blend, vertexShader: puffVertex, fragmentShader: puffFragment });
  const streaks = new THREE.Mesh(geometry, material);
  const puffs = new THREE.Mesh(puffGeometry, puffMaterial);
  streaks.renderOrder = 2; // the stars burn in front of their smoke
  puffs.renderOrder = 1;
  for (const mesh of [streaks, puffs]) {
    mesh.frustumCulled = false;
    mesh.visible = false;
  }
  // The two brightest breaks light the rooftops and the river (the water's gloss reflects them). The lights
  // always exist (at zero when idle), so the light count never changes and the district materials never recompile.
  const lights = [0, 1].map(() => new THREE.PointLight('#ffffff', 0, 0, 1));
  root.add(puffs, streaks, ...lights);
  // Everything the per-frame paths touch is allocated here: the light ranking, vectors and the overlay's gradients
  // (unit gradients per shell, placed with a transform and dimmed with globalAlpha).
  const strength = new Float32Array(SHELLS.length), flashes = new Float32Array(SHELLS.length);
  const size = new THREE.Vector2();
  const glowAt = new THREE.Vector3();
  const white = new THREE.Color(1, 1, 1);
  const airs = [];
  let bloom;
  function shine(light, i) {
    if (i < 0) return;
    const shell = SHELLS[i];
    light.position.copy(shell.origin);
    light.color.copy(shell.light).lerp(white, Math.min(1, flashes[i] / 2.2));
    light.intensity = strength[i] * 3 * shell.origin.y; // ~3 x strength on the ground below
  }
  function gradient(pen, rgb, stops) {
    const fill = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, alpha] of stops) fill.addColorStop(at, `rgba(${rgb},${alpha})`);
    return fill;
  }

  return {
    update(frame, shot, camera) {
      const active = SHOTS.has(shot);
      streaks.visible = puffs.visible = active && !frame.reduced;
      lights[0].intensity = lights[1].intensity = 0;
      if (!active) return;
      if (frame.reduced) {
        // Reduced motion: a gentle, constant tint under the shot's first shell, and nothing animated.
        const shell = SHELLS[FIRST[shot]];
        lights[0].position.copy(shell.origin);
        lights[0].color.copy(shell.light);
        lights[0].intensity = .35 * shell.radius / 100 * shell.origin.y;
        return;
      }
      renderer.getDrawingBufferSize(size);
      uniforms.uTime.value = frame.time;
      uniforms.uRes.value.copy(size).multiplyScalar(.5);
      uniforms.uFocal.value = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      uniforms.uMinPx.value = 1.2 * size.y / H;
      uniforms.uMist.value = scene.fog?.density ?? 0;
      if (scene.fog) uniforms.uFog.value.copy(scene.fog.color).convertLinearToSRGB(); // the shaders write sRGB
      uniforms.uSmoke.value.copy(SMOKE_COLOR[shot]);
      // Short-lived coloured light from the two brightest shells (the flash at each break, then a little while
      // its stars burn), found in one pass without sorting.
      let first = -1, second = -1;
      for (let i = 0; i < SHELLS.length; i++) {
        strength[i] = flashes[i] = 0;
        if (SHELLS[i].shot !== shot) continue;
        burning(SHELLS[i], frame.time);
        strength[i] = (burn[1] + .45 * burn[0]) * SHELLS[i].radius / 100;
        flashes[i] = burn[1];
        if (!strength[i]) continue;
        if (first < 0 || strength[i] > strength[first]) {
          second = first;
          first = i;
        } else if (second < 0 || strength[i] > strength[second]) second = i;
      }
      shine(lights[0], first);
      shine(lights[1], second);
    },
    overlay(pen, frame, shot, camera) {
      if (!SHOTS.has(shot)) return;
      const haze = Math.min(1.2, Math.max(.45, (scene.fog?.density ?? 0) * 700));
      const focal = H / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      let lift = 0;
      bloom ??= gradient(pen, '255,248,234', [[0, 1], [1, 0]]);
      pen.save();
      pen.globalCompositeOperation = 'lighter';
      for (let i = 0; i < SHELLS.length; i++) {
        const shell = SHELLS[i];
        if (shell.shot !== shot) continue;
        // Reduced motion keeps only a gentle, still glow where each shell would break.
        let glow = .35, flash = 0, hot = 0;
        if (!frame.reduced) {
          burning(shell, frame.time);
          glow = burn[0];
          flash = burn[1];
          hot = flash ? Math.exp(-(frame.time - shell.t0) * 25) : 0; // the white core lasts 2-3 frames
        }
        if (glow < .01) continue;
        glowAt.copy(shell.origin).project(camera);
        if (glowAt.z > 1) continue;
        const r = shell.radius / camera.position.distanceTo(shell.origin) * focal * (1.7 + .6 * haze);
        airs[i] ??= gradient(pen, shell.rgb.join(), [[0, 1], [.35, .385], [1, 0]]);
        pen.save();
        pen.translate((glowAt.x + 1) / 2 * W, (1 - glowAt.y) / 2 * H);
        pen.scale(r, r);
        pen.globalAlpha = Math.min(.6, .26 * glow * haze);
        pen.fillStyle = airs[i];
        pen.fillRect(-1, -1, 2, 2);
        if (hot > .02) {
          pen.scale(.5, .5);
          pen.globalAlpha = Math.min(.7, .55 * hot);
          pen.fillStyle = bloom;
          pen.fillRect(-1, -1, 2, 2);
        }
        pen.restore();
        lift += flash * shell.radius / 100;
      }
      if (lift > .01) {
        // The flash briefly lifts the whole sky of haze.
        pen.globalAlpha = Math.min(.07, .02 * lift * haze);
        pen.fillStyle = '#ffe2c4';
        pen.fillRect(0, 0, W, H);
      }
      pen.restore();
    },
    dispose() {
      root.remove(puffs, streaks, ...lights);
      for (const disposable of [geometry, puffGeometry, material, puffMaterial]) disposable.dispose();
    },
  };
}

export default { attach };
