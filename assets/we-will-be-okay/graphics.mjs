const W = 1280;
const H = 720;
const TAU = Math.PI * 2;
const INK = "#070d1b";
const ICE = "#bce8e6";
const PAPER = "#f0e8d4";
const AMBER = "#ff9d61";
export const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const mix = (a, b, t) => a + (b - a) * t;
const fract = x => x - Math.floor(x);
const rand = i => fract(Math.sin(i * 23.1407 + 19.461) * 41573.1458);
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function fill(g, color) {
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
}

function linear(g, x, y, ex, ey, stops) {
  const color = g.createLinearGradient(x, y, ex, ey);
  for (const [position, value] of stops) color.addColorStop(position, value);
  return color;
}

function glow(g, x, y, radius, stops) {
  const color = g.createRadialGradient(x, y, 0, x, y, radius);
  for (const [position, value] of stops) color.addColorStop(position, value);
  g.fillStyle = color;
  g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function ell(g, x, y, rx, ry, rotation = 0, start = 0, end = TAU) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rotation, start, end);
}

function path(g, points, close = false) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
  if (close) g.closePath();
}

function cross(g, x, y, size) {
  g.beginPath();
  g.moveTo(x - size, y);
  g.lineTo(x + size, y);
  g.moveTo(x, y - size);
  g.lineTo(x, y + size);
  g.stroke();
}

const particles = Array.from({length: 280}, (_, i) => ({
  x: rand(i * 5 + 3), y: rand(i * 5 + 4), z: rand(i * 5 + 5),
  phase: rand(i * 5 + 6), turn: rand(i * 5 + 7) * TAU,
}));

function rain(g, f, strength, upward = false) {
  const time = f.time * (upward ? -1 : 1) * (f.reduced ? .3 : 1);
  for (let layer = 0; layer < 3; layer++) {
    g.beginPath();
    const depth = layer / 2;
    for (let i = layer; i < (f.reduced ? 95 : 220) * strength; i += 3) {
      const {x, y, z} = particles[i];
      const yy = fract(y + time * (.16 + depth * .76 + z * .2)) * (H + 70) - 35;
      const xx = fract(x - time * (.026 + depth * .096)) * (W + 94) - 47;
      const length = 7 + depth * 26 + z * depth * 26;
      g.moveTo(xx, yy);
      g.lineTo(xx - length * .255, yy + length);
    }
    g.strokeStyle = layer === 2 ? "rgba(208,241,252,.33)" : "rgba(148,204,246,.19)";
    g.lineWidth = .65 + depth * .72;
    g.stroke();
  }
}

function aperture(g, x, y, radius, f, warm) {
  const time = f.time * (f.reduced ? .2 : 1);
  for (let i = 0; i < 10; i++) {
    const r = radius * (.58 + i * .1) + Math.sin(time * 1.2 - i * .52) * 7;
    const start = time * (.14 + i * .045) + i * 1.22;
    g.strokeStyle = i === 4 ? (warm ? "#b04b3d" : AMBER)
      : (warm ? "rgba(31,70,81,.24)" : "rgba(145,200,227,.3)");
    g.lineWidth = i === 4 ? 2.1 : .9;
    ell(g, x, y, r, r, 0, start, start + (i % 3 === 0 ? .34 : 4.5));
    g.stroke();
  }
  g.strokeStyle = warm ? "rgba(44,72,71,.7)" : "rgba(147,202,221,.6)";
  for (let i = 0; i < 72; i++) {
    const a = i * TAU / 72 - time * .056;
    const r = radius * 1.57;
    const inner = r - (i % 6 === 0 ? 10 : 4);
    path(g, [[x + inner * Math.cos(a), y + inner * Math.sin(a)], [x + r * Math.cos(a), y + r * Math.sin(a)]]);
    g.stroke();
  }
}

function filament(g, x, y, f, color, scale = 1) {
  const t = f.time * .8;
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.rotate(-.13 + Math.sin(t * .41) * .13);
  g.strokeStyle = color;
  g.lineWidth = 1.45;
  g.beginPath();
  g.moveTo(-80, 6);
  g.bezierCurveTo(-30, -46, 35, 45, 80, -6);
  g.stroke();
  for (const [a,b] of [[-80,6], [80,-6]]) {
    g.fillStyle = color;
    ell(g, a, b, 4, 4);
    g.fill();
    g.strokeStyle = color;
    ell(g, a, b, 10, 10);
    g.stroke();
  }
  g.restore();
}

export function drawGlass(g, f) {
  const still = f.mode === "still";
  const rush = f.mode === "rush";
  const title = f.mode === "title";
  const x = title ? 1011 : still ? 640 : 655 + 230 * Math.sin(f.time * .082);
  const y = title ? 332 : still ? 362 : 318 + 64 * Math.sin(f.time * .17);
  fill(g, linear(g, 0, 0, 1184, 720, [[0, INK], [.48, "#101f3b"], [1, "#10314c"]]));
  glow(g, x, y, still ? 344 : 660, [[0, still ? "#284560" : "#2a6377"], [.46, "#193d59a0"], [1, "#14274900"]]);
  const speed = f.reduced ? .2 : 1;
  for (let layer = 0; layer < 9; layer++) {
    const base = (layer + 1) * 63;
    const shift = Math.sin(f.time * .23 + layer * .77) * 36 * speed;
    g.fillStyle = layer % 2 === 0 ? "#65a3ca0f" : "#060e2119";
    path(g, [[0, base + shift], [460, base - 45 + shift], [1280, base - 240 + shift], [1280, base - 219 + shift], [490, base - 12 + shift], [0, base + 42 + shift]], true);
    g.fill();
    g.strokeStyle = "#5196c22e";
    g.lineWidth = 1.2;
    g.stroke();
  }
  for (let i = 0; i < (still ? 20 : 56); i++) {
    const {x, y, phase, z} = particles[i];
    const xx = fract(x + f.time * (.005 + z * .043) * speed * (rush ? 3 : 1)) * 1440 - 80;
    const yy = y * H + 18 * Math.sin(f.time * .78 + phase * TAU);
    const width = 6 + z * z * (rush ? 200 : 72);
    const shade = i % 9 === 0 ? "#ffc27c" : (i % 3 === 1 ? "#bfd5f3" : "#62b2d7");
    g.fillStyle = linear(g, xx - width, yy, xx + width, yy + .4, [[0, shade + "00"], [.66, shade + "3b"], [.84, shade + "70"], [1, shade + "00"]]);
    g.fillRect(xx - width, yy, width * 2, 1 + z * (rush ? 5 : 2));
  }
  const radius = (still ? 61 : title ? 79 : 105) + f.pulse * 4;
  aperture(g, x, y, radius, f, false);
  g.save();
  ell(g, x, y, radius * .74, radius * .74);
  g.clip();
  glow(g, x - radius * .37, y - radius * .42, radius * 1.58, [[0, "#e9f7f5e8"], [.16, "#8ec3d0a8"], [.56, "#2143607a"], [1, "#080d21ec"]]);
  for (let i = 0; i < 11; i++) {
    const yy = y + (i - 6) * 8 + Math.sin(f.time + i) * 4;
    g.fillStyle = i % 3 === 0 ? "#c4f8f83d" : "#0a20385b";
    g.fillRect(x - radius, yy, radius * 2, 1 + i * .12);
  }
  g.restore();
  ell(g, x, y, radius * .74, radius * .74);
  g.strokeStyle = "#d6f3ed8c";
  g.lineWidth = 1.5;
  g.stroke();
  if (still) filament(g, x, y, f, AMBER, .65);
  rain(g, f, still ? .14 : rush ? 1.24 : .72, f.mode === "reverse");
  g.strokeStyle = "#cfeced6b";
  [[49, 53], [1231, 53], [49, 667], [1231, 667]].forEach(([a,b]) => cross(g, a, b, 6));
}

const waveColors = ["#3b7c92", "#82b9c5", "#9ddbd7", "#578aab", "#e5eee2"];

function drawAscension(g, f) {
  const time = f.local * (f.reduced ? .4 : 1);
  const expansion = smooth(0, 2.7, time);
  const x = 644 + expansion * 48 + Math.sin(time * .74) * 24;
  const y = 351 - expansion * 75;
  const radius = 49 + expansion * 75 + f.pulse * 12;
  fill(g, linear(g, 0, 0, W, H, [[0, "#073859"], [.47, "#167d89"], [1, "#ef9b72"]]));
  glow(g, x, y, 760, [[0, "#ffeacc"], [.22, "#ffe3a1"], [.52, "#a1dac2ba"], [1, "#609aa700"]]);

  // Each contour is a folded sheet in perspective, drawn back-to-front.
  for (let i = 17; i >= 0; i--) {
    const depth = i / 17;
    const size = radius * 1.22 + 37 + Math.pow(depth, 1.37) * 791;
    const breath = Math.sin(time * 1.6 - depth * 12) * (5 + depth * 18);
    const angle = time * .165 + depth * 1.86;
    const sy = .65 + depth * .28;
    const points = [];
    for (let k = 0; k <= 96; k++) {
      const a = k / 96 * TAU;
      const bend = 1 + .122 * Math.sin(a * 3 + angle) + .045 * Math.sin(a * 7 - angle * 2);
      const r = (size + breath + f.pulse * 18 * depth) * bend;
      points.push([x + r * Math.cos(a) + Math.sin(depth * 8 - time) * 18 * depth, y + r * Math.sin(a) * sy + depth * depth * 79]);
    }
    path(g, points, true);
    if (i % 3 === 0) {
      g.fillStyle = linear(g, x - size * .9, y - size * .75, x + size, y + size * .55, [
        [0, i % 6 === 0 ? "#123e7028" : "#fff4cf50"], [.47, "#d2f0d62d"], [1, "#f4936449"],
      ]);
      g.fill();
    }
    g.strokeStyle = i % 4 === 0 ? "#fff5dbe2" : i % 3 === 0 ? "#e97b5a93" : "#e5ffeb70";
    g.lineWidth = i % 4 === 0 ? 2.1 + depth * 2 : 1.2;
    g.stroke();
  }

  const count = f.reduced ? 45 : 117;
  for (let i = 0; i < count; i++) {
    const {phase, turn, z} = particles[i];
    const q = fract(phase + time * (.32 + z * .19));
    const dist = radius * 1.16 + q * q * (900 + z * 400);
    const a = turn + time * .085 + .18 * q;
    const cx = x + Math.cos(a) * dist;
    const cy = y + Math.sin(a) * dist * .79 + q * 52;
    const length = (4 + 26 * z * q) * (1 + f.pulse * .54);
    const thick = 1 + 7 * z * q;
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    path(g, [[length, 0], [-thick, -thick], [-length * .92, 0], [0, thick]], true);
    g.fillStyle = i % 7 === 0 ? "#f47759ac" : i % 3 === 0 ? "#0e576d70" : "#fff7d9ca";
    g.fill();
    g.restore();
  }

  glow(g, x, y, radius * 2.45, [[0, "#fff5db"], [.18, "#fff5d9"], [.44, "#ffcc8fc7"], [1, "#ffe6ad00"]]);
  ell(g, x, y, radius, radius);
  g.fillStyle = linear(g, x - radius * .8, y - radius, x + radius, y + radius * .9,
    [[0, "#fff6d1"], [.53, "#ffd290"], [1, "#ec7b55"]]);
  g.fill();
  g.strokeStyle = "#fffae5";
  g.lineWidth = 2.2;
  g.stroke();
  aperture(g, x, y, radius + 18, f, true);
  filament(g, x, y + 1, f, "#8e4d43", .24 + expansion * .27);
}

export function drawSky(g, f) {
  const mode = f.mode;
  if (mode === "ascension") {
    drawAscension(g, f);
    return;
  }
  const bright = mode === "break" || mode === "return";
  const sun = mode === "sun" || mode === "break" || mode === "return";
  const radar = mode === "radar";
  const pulse = f.pulse;
  const time = f.time * (f.reduced ? .25 : 1);
  const progress = smooth(0, 1, f.progress);
  const x = radar ? 762 : mode === "sun" ? 850 - 180 * progress : 673 + 96 * Math.sin(time * .084);
  const y = radar ? 352 : mode === "return" ? 381 : 328 - (mode === "break" ? progress * 92 : 0);
  const core = (bright ? 114 : sun ? 90 : radar ? 59 : 25) + (4 + 7 * f.energy) * pulse;
  fill(g, linear(g, 0, 0, W * .4, H, bright
    ? [[0, "#79b0b1"], [.54, "#bfddc9"], [1, "#e8c996"]]
    : [[0, "#090f24"], [.6, "#163951"], [1, "#0f283f"]]));
  glow(g, x, y, bright ? 620 : 500, bright
    ? [[0, "#f9e9b9"], [.44, "#f1ddad55"], [1, "#f1ddad00"]]
    : [[0, sun ? "#db784ec7" : "#6dbdd886"], [.44, "#3a819663"], [1, "#315f9b00"]]);

  if (radar) {
    g.beginPath();
    for (let i = 48; i < W; i += 38) { g.moveTo(i, 0); g.lineTo(i, H); }
    for (let i = 16; i < H; i += 38) { g.moveTo(0, i); g.lineTo(W, i); }
    g.strokeStyle = "#86c4e51b";
    g.lineWidth = 1;
    g.stroke();
  }

  for (let i = 0; i < 27; i++) {
    const level = (i - 13) / 13;
    const polarity = level < 0 ? -1 : 1;
    const spread = (mode === "break" ? 140 * progress : bright ? 160 : 52) + (1 - Math.abs(level)) * 19;
    g.beginPath();
    for (let q = -12; q <= W + 10; q += 10) {
      const d = (q - x) / (165 + 64 * Math.abs(level));
      const deflection = Math.exp(-d * d) * spread * polarity;
      const yy = y + deflection * (1 - Math.abs(level) * .67) + level * 466
        + 20 * Math.sin(q * .007 - i * .23 + time * .57)
        + 9 * Math.sin(q * .014 + i * .67 - time * .78);
      if (q < 0) { if (q === -12) g.moveTo(q, yy); else g.lineTo(q, yy); }
      else g.lineTo(q, yy);
    }
    if (i % 4 === 0 || bright) {
      g.strokeStyle = bright ? "#214f602c" : "#7cc0d229";
      g.lineWidth = bright ? 4 + i % 4 : 7;
      g.stroke();
    }
    g.strokeStyle = bright ? (i % 4 === 0 ? "#faffdfb0" : "#417b8e6b") : waveColors[i % 5] + (i % 5 === 4 ? "84" : "9a");
    g.lineWidth = i % 5 === 0 ? 1.8 : .9;
    g.stroke();
  }

  if (sun) {
    const count = f.reduced ? 58 : 112;
    for (let i = 0; i < count; i++) {
      const {z, turn, phase} = particles[i];
      const trail = fract(phase + time * .48 * (.18 + z * .6));
      const radius = core + 25 + trail * trail * (360 + z * 440);
      const length = z * z * (12 + trail * 30) * (.62 + pulse * .75);
      g.strokeStyle = bright ? (i % 3 === 0 ? "#f8ffe0bc" : "#9f55434c") : (i % 4 === 0 ? "#ffb67cab" : "#a5def496");
      const angle = turn + time * .06;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      g.lineWidth = z < .5 ? 1 : 1.4;
      path(g, [[x + radius * cos, y + radius * sin], [x + (radius + length) * cos, y + (radius + length) * sin]]);
      g.stroke();
    }
  }

  aperture(g, x, y, core + 20, f, bright);
  if (sun) {
    g.save();
    ell(g, x, y, core, core);
    g.clip();
    fill(g, linear(g, x - core * .7, y - core, x + core, y + core, [[0, "#fff0ba"], [.58, "#ffbe82"], [1, "#e26746"]]));
    g.strokeStyle = "#9c3a3563";
    g.lineWidth = 1.3;
    for (let i = 0; i < 42; i++) {
      const yy = (i - 21) * core / 21 + y;
      g.beginPath();
      g.moveTo(x - core, yy);
      g.quadraticCurveTo(x - core * .25, yy + Math.sin(time * 1.4 + i * .34) * 14, x + core, yy);
      g.stroke();
    }
    g.restore();
  } else {
    g.strokeStyle = AMBER;
    g.lineWidth = 2;
    cross(g, x, y, 11);
    if (!radar) rain(g, f, .3, true);
  }
  if (radar) {
    const angle = time * .52;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    const beam = linear(g, 0, 0, 278, 0, [[0, "#bde9dc00"], [.68, "#a1d8db39"], [1, "#bde9dc00"]]);
    path(g, [[0, 0], [338, -71], [346, 3]], true);
    g.fillStyle = beam;
    g.fill();
    g.strokeStyle = "#bde9dcb0";
    g.lineWidth = 1;
    path(g, [[0, 0], [341, 0]]);
    g.stroke();
    g.restore();
  }
}

function umbrella(g, x, y, width, color, angle, height = .68) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.strokeStyle = color === "warm" ? "#ffe1ae" : "#c4f4ed";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, -width * .04);
  g.lineTo(0, width * .61);
  g.bezierCurveTo(0, width * .78, -width * .23, width * .78, -width * .23, width * .66);
  g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI + i * Math.PI / 8;
    const b = a + Math.PI / 8;
    const ax = Math.cos(a) * width, ay = Math.sin(a) * width * height;
    const bx = Math.cos(b) * width, by = Math.sin(b) * width * height;
    g.beginPath();
    g.moveTo(0, -width * height);
    g.quadraticCurveTo(ax * .71, ay - width * .13, ax, ay);
    g.quadraticCurveTo((ax + bx) * .5, (ay + by) * .5 - width * .042, bx, by);
    g.quadraticCurveTo(bx * .71, by - width * .13, 0, -width * height);
    g.closePath();
    const light = color === "warm" ? ["#fb9a63", "#d75f48", "#ef7950", "#ffb279"] : ["#a9dedb", "#6eaeb5", "#8bc6c6", "#cfefdc"];
    const dark = color === "warm" ? "#63293c" : "#294a62";
    g.fillStyle = linear(g, 0, -width * height, 0, 0, [[0, light[i % 4]], [.88, dark]]);
    g.fill();
    g.strokeStyle = color === "warm" ? "#ffc6a061" : "#d2fff15b";
    g.stroke();
  }
  g.restore();
}

function figure(g, x, y, feet, lean = 0) {
  g.fillStyle = "#0c1526";
  ell(g, x + lean, y + 6, 18, 22);
  g.fill();
  path(g, [[x + 13 + lean, y + 23], [x + 30, feet - 71], [x + 13, feet - 61],
    [x + 18, feet], [x + 6, feet], [x - 4, feet - 38], [x - 14, feet + 2],
    [x - 26, feet + 2], [x - 22, feet - 62], [x - 31, feet - 67], [x - 17 + lean, y + 23]], true);
  g.fill();
}

export function drawShelter(g, f) {
  // offer (4:24) and take (4:56) are the two halves of the umbrella exchange.
  const exchange = f.mode === "offer" || f.mode === "take";
  const closing = f.mode === "close" || f.mode === "return" || exchange;
  const warm = f.mode === "return" || exchange;
  const overhead = f.mode === "crossing";
  const lonely = f.mode === "empty";
  const p = smooth(0, 1, f.progress);
  const time = f.time * (f.reduced ? .23 : 1);
  const center = closing ? 704 : 654;
  const y = overhead ? 360 : 417;
  const move = warm ? 42 : closing ? mix(215, 99, p) : 214 + Math.sin(time * .5) * 27;
  fill(g, linear(g, 0, 0, 0, H, warm
    ? [[0, "#435f71"], [.53, "#829f9e"], [.7, "#e7b894"], [1, "#132f46"]]
    : [[0, "#081425"], [.46, "#172f48"], [.70, "#264b5f"], [1, "#0d152b"]]));
  glow(g, center, warm ? 348 : 435, warm ? 560 : 443, [[0, warm ? "#ffe8b1" : "#337180"], [.38, warm ? "#e79b7148" : "#2d6c895b"], [1, "#27557800"]]);

  const horizon = overhead ? 320 : 443;
  g.beginPath();
  for (let i = -15; i <= 15; i++) {
    g.moveTo(center + i * 17, horizon);
    g.lineTo(center + i * 141, H);
  }
  for (let i = 1; i < 13; i++) {
    const shift = fract(i / 13 + time * .11);
    const yy = horizon + shift * shift * (H - horizon);
    g.moveTo(0, yy);
    g.lineTo(W, yy);
  }
  g.strokeStyle = warm ? "#f5e6bc46" : "#8accde45";
  g.lineWidth = 1;
  g.stroke();

  for (let i = 0; i < (f.reduced ? 16 : 40); i++) {
    const point = particles[i + 80];
    const life = fract(point.phase + time * (.38 + point.z * .44));
    const px = point.x * (W + 100) - 50;
    const py = horizon + point.y * point.y * (H - horizon);
    const depth = .19 + (py - horizon) / (H - horizon);
    const width = 4 + life * depth * (45 + point.z * 36);
    g.strokeStyle = warm ? "#ffe1b3" : ICE;
    g.globalAlpha = (1 - life) * .48 * depth * smooth(0, .17, life);
    ell(g, px, py, width, width * (.13 + depth * .12));
    g.stroke();
  }
  g.globalAlpha = 1;

  if (overhead) {
    g.save();
    g.translate(640, 365);
    g.rotate(.26 + .14 * Math.sin(time * .15));
    for (let i = -4; i <= 4; i++) {
      g.fillStyle = "#c5dcde52";
      g.fillRect(-385, i * 36 - 10, 770, 20);
    }
    g.restore();
  }

  const swing = f.reduced ? 0 : Math.sin(time * 2.1) * 4;
  const shelters = exchange
    ? [[center - 84, y + 14, 0, "blue", 0], [center + 96, y - 16, 0, "blue", 0]] // the shorter one left, the taller one right
    : lonely
    ? [[center - 82, y + 21, 104, "blue", -.12]]
    : [[center - move, y + swing, closing ? 133 : 108, "blue", -.13], [center + move, y - swing - (overhead ? 79 : 20), closing ? 108 : 98, "warm", .12]];
  const shared = [center, y - 33, 149, "warm", swing * .022];
  const offer = f.mode === "offer";
  // Offer: the umbrella travels from over the taller figure to over the gap and waits there.
  // Take: the other hand takes the handle, then a tilt sends water off the right edge.
  const reach = offer ? smooth(.03, .2, f.progress) : 1;
  const tilt = offer ? 0 : smooth(.42, .66, f.progress) * .26;
  const held = [mix(center + 96, center - 8, reach), y - 54, 130, "warm", -.08 * reach + tilt];
  const canopies = exchange ? [held] : warm ? [shared] : shelters;
  for (const [x, y, width, color, angle] of canopies) {
    if (overhead) {
      for (let i = 0; i < 10; i++) {
        const start = i * TAU / 10 + time * (closing ? .12 : .2);
        g.beginPath();
        g.moveTo(x,y);
        g.arc(x, y, width * .83, start, start + TAU / 10);
        g.closePath();
        g.fillStyle = color === "warm" ? (i % 2 ? "#a95152" : "#e98764") : (i % 2 ? "#477f91" : "#95c8cb");
        g.fill();
        g.strokeStyle = "#e2f0eb70";
        g.stroke();
      }
      continue;
    }
    const plane = warm ? 558 : color === "warm" ? 541 : 558;
    g.save();
    g.beginPath();
    // Rain interrupts the broad reflection with narrow strips of visible water.
    for (let r = plane; r < H; r += 5.4) {
      const ripple = 1 + Math.sin(r * .19 + time * 2.2) * .82;
      g.rect(x - width * 1.3 + ripple * 13, r, width * 2.6, 2 + ripple);
    }
    g.clip();
    g.globalAlpha = .24;
    g.translate(0, plane * 1.65);
    g.scale(1, -.65);
    umbrella(g, x, y, width * .89, color, angle, .51);
    g.restore();
  }
  if (!overhead) {
    for (const [x, y, , color] of shelters) {
      const feet = color === "warm" ? 541 : 558;
      const lean = warm ? (color === "warm" ? -5 : 4) : 0;
      g.fillStyle = "#101a2c93";
      ell(g, x, feet + 2, 35, 5);
      g.fill();
      g.save();
      g.globalAlpha = .42;
      g.translate(0, feet * 1.66);
      g.scale(1, -.66);
      figure(g, x, y, feet, lean);
      g.restore();
      figure(g, x, y, feet, lean);
    }
    for (const [x, y, width, color, angle] of canopies) {
      umbrella(g, x, y - width * .02, width, color, angle + swing * .009);
      if (exchange) continue;
      g.fillStyle = "#e9c6a6";
      ell(g, x + (color === "warm" ? 9 : -5), y + 29, 4, 4);
      g.fill();
    }
    if (exchange) exchangeDetails(g, f, held, shelters, swing, offer, time);
  }
  if (lonely || f.mode === "close") {
    g.globalAlpha = lonely ? .6 : .7 * (1 - p);
    filament(g, center + 30, 219, f, AMBER, .86);
    g.globalAlpha = 1;
  }
  rain(g, f, warm ? .51 : .88);
}

function exchangeDetails(g, f, [cx, cy, width, , angle], [[lx, ly], [rx, ry]], swing, offer, time) {
  const a = angle + swing * .009;
  const top = cy - width * .02;
  const grip = [cx - Math.sin(a) * width * .64, top + Math.cos(a) * width * .64];
  const arm = (x0, y0, x1, y1, k) => {
    g.strokeStyle = "#0c1526";
    g.lineWidth = 8;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + 14, mix(x0, x1, k), mix(y0, y1, k));
    g.stroke();
    g.fillStyle = "#e9c6a6";
    ell(g, mix(x0, x1, k), mix(y0, y1, k), 4.5, 4.5);
    g.fill();
  };
  arm(rx - 12, ry + 26, grip[0], grip[1], 1);
  if (offer) {
    // The taller figure's far shoulder is out in the rain: drops break on it.
    g.strokeStyle = "rgba(226,244,248,.7)";
    g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) {
      const life = fract(time * 1.7 + i * .23);
      const x = rx + 10 + i * 4, y = ry + 18 - i * 2;
      g.globalAlpha = 1 - life;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 6 + life * 6, y - 4 - life * 5);
      g.stroke();
    }
    g.globalAlpha = 1;
    return;
  }
  // Take: the other hand rises to the handle and takes the weight.
  const k = smooth(.1, .36, f.progress);
  arm(lx + 10, ly + 26, grip[0] - 6, grip[1] + 4, k);
  // Water runs off the lowered edge onto the first person's shoe.
  const flow = smooth(.5, .64, f.progress);
  if (flow <= 0) return;
  const edge = [cx + Math.cos(a) * width, top + Math.sin(a) * width * .68 + 4];
  const shoe = [rx + 14, 556];
  g.fillStyle = "rgba(220,240,248,.8)";
  for (let i = 0; i < 14; i++) {
    const p = fract(time * 2.6 + i / 14);
    const x = mix(edge[0], shoe[0], p * .7), y = edge[1] + p * p * (shoe[1] - edge[1]);
    g.globalAlpha = flow * (1 - p * .4);
    ell(g, x, y, 1.6, 3.2);
    g.fill();
  }
  g.globalAlpha = flow * .8;
  g.strokeStyle = "rgba(220,240,248,.8)";
  g.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    const p = fract(time * 2.2 + i / 3);
    g.beginPath();
    g.ellipse(shoe[0], shoe[1], 4 + p * 16, 1 + p * 3, 0, Math.PI, TAU);
    g.stroke();
  }
  g.globalAlpha = 1;
}

// 2:35 A shadow gets there first: looking up through a translucent station canopy, the paper bird's angular shadow
// races across the ribs, breaks over the open gap between two roofs and lands on a sleeve, which turns over as it leaves.
export function drawCanopy(g, f) {
  const time = f.time * (f.reduced ? .2 : 1);
  const t = f.local;
  fill(g, linear(g, 0, 0, W, H, [[0, "#8fb3c6"], [.5, "#dfe7df"], [1, "#f6dcb8"]]));
  for (let i = 0; i < 7; i++) {
    const p = particles[i + 200];
    glow(g, fract(p.x + time * .006 * (1 + p.z)) * 1500 - 110, p.y * 520, 170 + p.z * 160, [[0, "#ffffffb0"], [.6, "#ffffff40"], [1, "#ffffff00"]]);
  }
  const gap = x => 452 - x * .16; // the open strip between the far roof and the near one
  const far = pen => { pen.beginPath(); pen.moveTo(0, 0); pen.lineTo(W, 0); pen.lineTo(W, gap(W) - 26); pen.lineTo(0, gap(0) - 26); pen.closePath(); };
  const near = pen => { pen.beginPath(); pen.moveTo(0, gap(0) + 26); pen.lineTo(W, gap(W) + 26); pen.lineTo(W, H); pen.lineTo(0, H); pen.closePath(); };
  const roof = (shape, vx, vy, spacing, weight) => {
    g.save();
    shape(g);
    g.clip();
    g.fillStyle = "rgba(236,240,234,.38)";
    g.fillRect(0, 0, W, H);
    g.beginPath();
    for (let i = -14; i <= 22; i++) { g.moveTo(vx, vy); g.lineTo(i * spacing, H + 60); }
    g.strokeStyle = "#2a3946";
    g.lineWidth = weight;
    g.stroke();
    g.beginPath();
    for (let j = 0; j < 10; j++) { const yy = vy + (j + 1) * (j + 1) * 9 + j * 30; g.moveTo(0, yy + 40); g.lineTo(W, yy - 160); }
    g.lineWidth = weight * .6;
    g.stroke();
    for (let i = 0; i < 40; i++) {
      const p = particles[i + 120];
      const x = p.x * W, y = fract(p.y + (i % 7 === 0 ? time * .05 : 0)) * H;
      g.fillStyle = "rgba(255,255,255,.7)";
      ell(g, x, y, 2 + p.z * 3, 2.6 + p.z * 4);
      g.fill();
    }
    g.restore();
  };
  roof(far, 560, -620, 120, 5);
  roof(near, 760, 210, 150, 9);
  // The shadow races down-right from 3.4 s: it rides the far roof, vanishes over the gap, crosses the near roof.
  const run = clamp((t - 3.4) / 2.6);
  if (run > 0 && run < 1) {
    const sx = mix(-180, 1180, run), sy = mix(60, 610, run);
    g.save();
    if (sy < gap(sx)) far(g); else near(g);
    g.clip();
    g.filter = "blur(2px)";
    bird(g, sx, sy, 170 + 70 * run, time, "rgba(18,28,42,.62)");
    g.filter = "none";
    g.restore();
  }
  // The near roof's edge beam, close to the lens.
  g.fillStyle = "#1c2833";
  g.beginPath();
  g.moveTo(0, gap(0) + 18); g.lineTo(W, gap(W) + 18); g.lineTo(W, gap(W) + 40); g.lineTo(0, gap(0) + 40);
  g.closePath();
  g.fill();
  // A raised arm in the lower right; the shadow lands on the sleeve and the hand turns over as it leaves.
  const turn = smooth(6.1, 7.0, t);
  g.save();
  g.translate(1010, 640);
  g.rotate(-.5);
  const sleeve = pen => { pen.beginPath(); pen.roundRect(-20, -62, 520, 124, 44); };
  g.fillStyle = "#26344c";
  sleeve(g);
  g.fill();
  g.fillStyle = "#33445f";
  g.fillRect(40, -62, 8, 124);
  g.fillStyle = "#1a2538";
  g.beginPath();
  g.roundRect(-34, -66, 36, 132, 14);
  g.fill();
  const face = Math.cos(turn * Math.PI); // back of the hand, edge-on, then the open palm
  g.save();
  g.translate(-110, 0);
  g.scale(1, Math.max(.16, Math.abs(face)) * (face < 0 ? -1 : 1));
  g.fillStyle = face > 0 ? "#cfa587" : "#efcdb0";
  g.beginPath();
  g.ellipse(0, 0, 84, 56, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(-8, -58, 40, 18, -.5, 0, TAU);
  g.fill();
  if (face < 0) {
    g.strokeStyle = "rgba(170,120,100,.6)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-50, 10); g.quadraticCurveTo(-10, 26, 40, 6);
    g.stroke();
  }
  g.restore();
  const across = clamp((t - 5.5) / .9);
  if (across > 0 && across < 1) {
    sleeve(g);
    g.clip();
    g.filter = "blur(1.5px)";
    bird(g, mix(-60, 520, across), mix(-30, 40, across), 190, time, "rgba(6,10,20,.6)");
    g.filter = "none";
  }
  g.restore();
  rain(g, f, .12);
}

// A teru teru bozu, the paper-and-cloth charm hung in a window to ask for fine weather, the same in both halves of the
// 3:12 split: mode "rain" outside a dark wet window, "sun" with warm light on the cloth.
export function drawCharm(g, f) {
  const sun = f.mode === "sun";
  const time = f.time * (f.reduced ? .2 : 1);
  fill(g, linear(g, 0, 0, 0, H, sun
    ? [[0, "#9cc6e0"], [.55, "#f3e6c9"], [1, "#f7c993"]]
    : [[0, "#0a1426"], [.6, "#1b3350"], [1, "#22405a"]]));
  if (sun) {
    glow(g, 1010, 120, 700, [[0, "#fff4d6f0"], [.3, "#ffe3a870"], [1, "#ffffff00"]]);
    g.save();
    g.globalAlpha = .16;
    g.fillStyle = "#fff3d0";
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(1010, 120);
      g.lineTo(-200 + i * 260, H);
      g.lineTo(-90 + i * 260, H);
      g.closePath();
      g.fill();
    }
    g.restore();
  } else {
    // Beads and runs on the glass.
    for (let i = 0; i < 70; i++) {
      const p = particles[i + 60];
      const run = i % 5 === 0 ? fract(p.phase + time * (.05 + p.z * .08)) : 0;
      const x = p.x * W, y = (p.y + run) % 1 * H;
      g.fillStyle = "rgba(170,210,236,.45)";
      ell(g, x, y, 2 + p.z * 4, 3 + p.z * 5);
      g.fill();
      if (run) {
        g.strokeStyle = "rgba(150,196,230,.22)";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x, y - 60 * p.z - 10);
        g.lineTo(x, y);
        g.stroke();
      }
    }
    rain(g, f, .9);
  }
  // The window frame: a cross of mullions and the sill.
  g.fillStyle = sun ? "#5a4636" : "#0b111c";
  g.fillRect(0, 0, W, 26);
  g.fillRect(0, H - 70, W, 70);
  g.fillRect(150, 0, 18, H);
  g.fillRect(0, H / 2 + 40, 150, 16);
  // The charm hangs left of centre, on the rain side of the 3:12 split, and sways.
  const sway = Math.sin(time * 1.25) * .07;
  const top = [400, 26];
  g.save();
  g.translate(...top);
  g.rotate(sway);
  g.strokeStyle = sun ? "#7a6a58" : "#55687c";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, 238);
  g.stroke();
  const cloth = sun ? ["#fffaf0", "#f2dcc0"] : ["#c9d8e6", "#7e93aa"];
  g.fillStyle = linear(g, -90, 300, 90, 420, [[0, cloth[0]], [1, cloth[1]]]);
  g.beginPath();
  g.moveTo(-58, 300);
  for (let i = 0; i <= 8; i++) {
    const x = -112 + i * 28, wave = Math.sin(time * 2 + i * 1.3) * 6;
    g.quadraticCurveTo(x - 14, 476 + wave + (i % 2) * 10, x, 462 + wave);
  }
  g.lineTo(58, 300);
  g.closePath();
  g.fill();
  g.fillStyle = cloth[0];
  g.beginPath();
  g.arc(0, 292, 62, 0, TAU);
  g.fill();
  g.fillStyle = sun ? "#e9cfae" : "#8ea2b8";
  g.beginPath();
  g.ellipse(18, 304, 40, 46, 0, -1.2, 1.3);
  g.fill();
  g.strokeStyle = sun ? "#d0a26a" : "#5f748c";
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(-50, 340);
  g.quadraticCurveTo(0, 356, 50, 340);
  g.stroke();
  // A small drawn face, smiling in the sun, flat in the rain.
  g.fillStyle = "#3a3a46";
  ell(g, -20, 284, 5, 6);
  g.fill();
  ell(g, 18, 284, 5, 6);
  g.fill();
  g.strokeStyle = "#3a3a46";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-14, 310);
  g.quadraticCurveTo(0, sun ? 322 : 310, 14, 310);
  g.stroke();
  g.restore();
}

// The paper bird's flat, angular silhouette, flapping.
function bird(g, x, y, size, time, colour) {
  const flap = Math.sin(time * 9) * .5 + .5;
  g.save();
  g.translate(x, y);
  g.rotate(.52);
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(size * .5, 0);
  g.lineTo(size * .05, -size * (.15 + .5 * flap));
  g.lineTo(-size * .1, -size * .04);
  g.lineTo(-size * .5, -size * .06);
  g.lineTo(-size * .1, size * .04);
  g.lineTo(size * .05, size * (.15 + .5 * flap));
  g.closePath();
  g.fill();
  g.restore();
}

export function drawSignal(g, f) {
  const final = f.mode === "final";
  const scale = final ? 1 - .14 * f.progress : 1;
  const x = final ? 640 : 641 + 43 * Math.sin(f.time * .16);
  const y = final ? 338 : 363;
  fill(g, final ? "#090f1d" : "#080f20");
  glow(g, x, y, 488, [[0, final ? "#3b4350" : "#274455"], [.49, final ? "#1d2947a9" : "#193b525b"], [1, "#13294300"]]);
  if (!final) {
    aperture(g, x, y, 103 * scale, f, false);
    for (let i = 0; i < 6; i++) {
      const t = fract(i / 6 + f.time * .21 * (f.reduced ? .3 : 1));
      ell(g, x, y, 137 + t * 307, 137 + t * 307);
      g.strokeStyle = `rgba(154,210,224,${.15 * (1 - t)})`;
      g.stroke();
    }
  }
  const height = final ? 76 : 244;
  g.beginPath();
  for (let i = final ? 45 : 0; i < (final ? 105 : 150); i++) {
    const {x: rx, y: ry, z, phase} = particles[i];
    const px = rx * W, py = 360 + (ry - .5) * height + Math.sin(phase * TAU + f.time * .58) * 12;
    g.moveTo(px + z * 1.9, py);
    g.arc(px, py, .42 + z * 1.5, 0, TAU);
  }
  g.fillStyle = final ? "#c7e1dfa2" : "#88bccc81";
  g.fill();
  filament(g, x, y, f, final ? PAPER : AMBER, final ? .84 : 1.42);
}
