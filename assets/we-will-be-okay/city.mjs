const width = 1280;
const height = 720;
const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const palettes = {
  night: {
    sky: ["#07132b", "#223852", "#694e67"], cloud: ["#0a172a", "#14253c", "#293b51"],
    layers: ["#35475b", "#23364c", "#13253c", "#091724"], glow: "#f7acc4",
    water: ["#283448", "#0b1f33", "#060e1d"], light: ["#ffba91", "#91c8e7", "#f8dca9"],
    rail: "#132537", rain: "#bddbfb", sun: "#ffe1ba"
  },
  approach: {
    sky: ["#091d37", "#35465e", "#7a666f"], cloud: ["#0d223b", "#192e45", "#36495b"],
    layers: ["#506779", "#354e64", "#1d354b", "#0c2338"], glow: "#ffb4a3",
    water: ["#36495e", "#16283b", "#081427"], light: ["#ffd99b", "#a4e4eb", "#ee9298"],
    rail: "#172a3b", rain: "#d1f5ff", sun: "#ffceb5"
  },
  rooftop: {
    sky: ["#0a1834", "#393f66", "#b28a7d"], cloud: ["#111f37", "#243650", "#485167"],
    layers: ["#716f86", "#49516e", "#322e46", "#19273f"], glow: "#ffb58a",
    water: ["#656376", "#313951", "#111d34"], light: ["#ffce9d", "#a0cedc", "#fa9c81"],
    rail: "#28394e", rain: "#d2dfeb", sun: "#ffefc0"
  },
  flood: {
    sky: ["#182d4a", "#5a6d83", "#b9a5a4"], cloud: ["#172f49", "#2b435e", "#5b7186"],
    layers: ["#8b94a5", "#607687", "#344e63", "#1d374a"], glow: "#ffd8b2",
    water: ["#8b9ba7", "#365a6f", "#1b334d"], light: ["#ffe1ae", "#b6dde4", "#f0ae97"],
    rail: "#304b5a", rain: "#deeff5", sun: "#fff0cf"
  },
  dawn: {
    sky: ["#2d4b69", "#b4888c", "#ffcf9f"], cloud: ["#2b4662", "#566986", "#997b87"],
    layers: ["#b68786", "#816c80", "#515c72", "#2b4958"], glow: "#ffbc80",
    water: ["#dea09a", "#57858c", "#204755"], light: ["#ffe8c2", "#d1f2dc", "#ffba9b"],
    rail: "#375260", rain: "#f8ebe4", sun: "#fff5cf"
  }
};

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function skyline(seed, count, spacing) {
  const next = random(seed);
  return Array.from({length: count}, (_, index) => ({
    x: -260 + spacing * (index + next() * .66),
    top: next() ** 1.65,
    w: .58 + next() * .7,
    roof: Math.floor(next() * 5),
    id: next() * 900
  }));
}

const buildings = [
  skyline(28, 73, 25), skyline(982, 50, 36),
  skyline(608, 36, 50), skyline(147, 27, 71)
];
const raindrops = Array.from({length: 360}, (_, i) => {
  const next = random(i * 2147 + 1481);
  return [next(), next(), next(), next(), next()];
});
const ripples = Array.from({length: 540}, (_, i) => {
  const next = random(i * 7799 + 41);
  return [next(), next(), next(), next()];
});

function gradient(ctx, y0, y1, stops) {
  const result = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach((color, index) => result.addColorStop(index / (stops.length - 1), color));
  return result;
}

function polygon(ctx, coordinates, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(coordinates[0], coordinates[1]);
  for (let i = 2; i < coordinates.length; i += 2) ctx.lineTo(coordinates[i], coordinates[i + 1]);
  ctx.closePath();
  ctx.fill();
}

function line(ctx, x1, y1, x2, y2, color, weight) {
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function glow(ctx, x, y, radius, color, opacity) {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
  halo.addColorStop(0, color);
  halo.addColorStop(1, color + "00");
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.fillStyle = halo;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function clouds(ctx, frame, palette, horizon, sunX, sunY) {
  const {clock, eased, dawn, open, pulse, mode} = frame;
  ctx.fillStyle = gradient(ctx, 0, horizon + 75, palette.sky);
  ctx.fillRect(0, 0, width, height);
  glow(ctx, sunX, sunY, 146 + open * 280, palette.glow, .26 + open * .39);

  const drift = 15 * eased + Math.sin(clock * .022) * 9;
  const bands = [
    [-82, 101, 186, 135, .81],
    [20, 84, 152, 111, .77],
    [99, 70, 121, 92, .63],
    [182, 53, 99, 63, .45],
    [229, 45, 88, 58, .31]
  ];
  bands.forEach(([y, lobe, right, fall, opacity], i) => {
    const offset = drift * (1 + .27 * i);
    ctx.fillStyle = palette.cloud[Math.min(i, 2)];
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.moveTo(-190, y + lobe);
    ctx.bezierCurveTo(61 + offset, y - 25, 151 + offset, y + lobe, 325 + offset, y + lobe * .45);
    ctx.bezierCurveTo(495 + offset, y - 26, 600 + offset, y + lobe * .25, 690 + offset, y + lobe * .54);
    ctx.bezierCurveTo(775 + offset, y + lobe * .8, 869 + offset, y - fall * .62, 1010 + offset, y + lobe * .25);
    ctx.bezierCurveTo(1170 + offset, y + lobe * .9, 1226 + offset, y - right * .5, 1490, y + lobe * .32);
    ctx.lineTo(1490, y + lobe * 1.8);
    ctx.bezierCurveTo(970, y + lobe + fall * .15, 948, y + fall * .4, 779, y + lobe * 1.63);
    ctx.bezierCurveTo(519, y + lobe, 438, y + lobe * 2.1, 245, y + lobe * .98);
    ctx.bezierCurveTo(95, y + lobe * 1.2, -40, y + lobe, -190, y + lobe * 1.7);
    ctx.closePath();
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  if (open > 0) {
    const rays = [[-231, -418, .14], [-118, -228, .23], [13, 122, .16]];
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const [dx, outside, opacity] of rays) {
      const beam = ctx.createLinearGradient(sunX, sunY, sunX, horizon + 210);
      beam.addColorStop(0, palette.sun + "72");
      beam.addColorStop(.8, palette.glow + "22");
      beam.addColorStop(1, palette.glow + "00");
      ctx.globalAlpha = open * opacity * (1 + pulse * .07);
      polygon(ctx, [sunX - 9, sunY - 12, sunX + 17, sunY - 16,
        sunX + dx + outside * .16, horizon + 220, sunX + outside, horizon + 220], beam);
    }
    ctx.restore();
    glow(ctx, sunX, sunY, dawn ? 114 : 55, palette.sun, .47 * open);
    if (mode !== "rooftop") {
      ctx.globalAlpha = open * .88;
      ctx.fillStyle = palette.sun;
      ctx.beginPath();
      ctx.arc(sunX, sunY, dawn ? 20 + 8 * eased : 13, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function architecture(ctx, frame, palette, horizon, sunX) {
  const {clock, eased, floods, dawn, mode, energy} = frame;
  const limit = buildings.length;
  const reflections = [];
  for (let layer = 0; layer < limit; layer++) {
    const floor = horizon + (layer - 1) * (floods ? 4 : 17);
    const shift = (eased - .5) * (layer + 1) * (floods ? 6 : 22);
    const zoom = 1 + (layer + 1) * .017 * eased;
    const distance = [54, 91, 134, 190][layer];
    const spacing = [25, 36, 50, 71][layer];
    const base = palette.layers[layer];
    const face = palette.layers[Math.max(0, layer - 1)];
    ctx.fillStyle = base;
    ctx.fillRect(0, floor - 1, width, horizon - floor + (floods ? 16 : 97));
    for (const building of buildings[layer]) {
      const {x: home, top, w, roof, id} = building;
      const x = (home - width / 2) * zoom + width / 2 - shift;
      const span = spacing * w * zoom;
      if (x > width || x + span < -30) continue;
      const opening = Math.abs(x + span * .5 - sunX);
      const valley = floods ? mix(.13, 1, Math.min(1, opening / (layer === 3 ? 410 : 270))) : 1;
      if (floods && layer === 3 && opening < 350) continue;
      if (mode === "approach" && layer === 3 && opening < 135) continue;
      const h = (12 + top * distance) * valley;
      const y = floor - h;
      ctx.fillStyle = base;
      ctx.fillRect(x, y, span + 1, h + 10);
      if (layer > 0 && h > 16) reflections.push({x, span, h, layer});
      if (roof < 2) {
        ctx.fillRect(x + span * .12, y - 5 - (layer * 2), span * .53, 7 + layer * 2);
      }
      if (roof === 3 && h > 38) {
        line(ctx, x + span * .6, y, x + span * .6, y - 11 - layer * 7, base, .7 + layer * .2);
        if (layer > 1 && !dawn) {
          ctx.fillStyle = palette.light[2];
          ctx.globalAlpha = .5 + Math.sin(clock * 1.4 + id) * .32;
          ctx.fillRect(x + span * .6 - 1, y - 12 - layer * 7, 2, 2);
          ctx.globalAlpha = 1;
        }
      }
      if (layer === 0 || h < 15) continue;
      ctx.fillStyle = face;
      ctx.globalAlpha = .44;
      ctx.fillRect(x + span * .73, y + 1, span * .27, h);
      ctx.globalAlpha = 1;

      const column = layer === 3 ? 10 : 7.5;
      const row = layer === 3 ? 12 : 8.5;
      const sill = layer === 3 ? 1.4 : .8;
      for (let py = y + 8, j = 0; py < floor - 6; py += row, j++) {
        for (let px = x + 4, k = 0; px < x + span - 5; px += column, k++) {
          const windowId = id * (k + 1) + j * 2319.33;
          const lit = Math.sin(windowId * .1034) > (dawn ? .57 : .2);
          ctx.fillStyle = lit ? palette.light[Math.abs(Math.floor(windowId)) % 3] : palette.rail;
          ctx.globalAlpha = lit
            ? .26 + layer * .11 + energy * .04 + Math.sin(clock * .45 + windowId) * .075
            : .41;
          ctx.fillRect(px, py, column * .52, sill);
          if (lit && layer === 3) ctx.fillRect(px + 1, py + 1, column * .36, 1.25);
        }
      }
      ctx.globalAlpha = 1;
    }
  }
  return reflections;
}

function water(ctx, frame, palette, horizon, sunX, reflections) {
  const {clock, dawn, floods, open, pulse} = frame;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizon, width, height - horizon);
  ctx.clip();
  ctx.fillStyle = gradient(ctx, horizon, height, palette.water);
  ctx.fillRect(0, horizon, width, height - horizon);
  glow(ctx, sunX, horizon + 10, dawn ? 290 : 175, palette.glow, dawn ? .34 : .12);

  const mirrored = palette.layers.map(color => {
    const shade = ctx.createLinearGradient(0, horizon, 0, horizon + (floods ? 116 : 78));
    shade.addColorStop(0, color + (floods ? "b4" : "76"));
    shade.addColorStop(1, color + "00");
    return shade;
  });
  for (const {x, span, h, layer} of reflections) {
    const depth = h * (floods ? .58 : .38);
    const lo = x + Math.sin(clock * .52 + x * .04) * 4;
    polygon(ctx, [x, horizon, x + span, horizon, lo + span * .96, horizon + depth * .41,
      lo + span * .77, horizon + depth * .53, lo + span * .87, horizon + depth * .77,
      lo + span * .54, horizon + depth, lo + span * .22, horizon + depth * .77,
      lo + span * .13, horizon + depth * .42], mirrored[layer]);
  }

  if (!floods) {
    const nearX = sunX - 128;
    polygon(ctx, [sunX - 6, horizon, sunX + 12, horizon, nearX + 277, height, nearX - 170, height], "#132638");
    line(ctx, sunX - 6, horizon + 2, nearX - 170, height, palette.rail, 3);
    line(ctx, sunX + 12, horizon + 2, nearX + 277, height, palette.light[1] + "45", 2);
    line(ctx, sunX + 4, horizon + 3, nearX + 108, height, palette.glow + "63", 2.25);
  }

  for (const [fx, fy, spread, phase] of ripples) {
    const yUnit = .012 + fy ** 2 * .985;
    const y = horizon + (height - horizon) * yUnit;
    const wave = Math.sin(phase * 96 + clock * (1 + fy * 1.8) - y * .06);
    const x = fx * width + wave * (1.5 + 10 * yUnit);
    const length = (2 + 16 * spread) * (.28 + yUnit * 2.1) * (floods ? 1.32 : .78);
    const sunPath = Math.abs(x - sunX) < (23 + yUnit * 114) * (1 + open * .43);
    const alpha = (.07 + phase * .12 + .075 * wave) * (sunPath ? 1.9 + open : 1);
    if (alpha < .03) continue;
    ctx.globalAlpha = Math.min(.73, alpha);
    line(ctx, x, y, x + length, y, sunPath ? palette.sun : palette.light[1],
      .4 + yUnit * .9 + (sunPath ? pulse * .28 : 0));
  }
  ctx.globalAlpha = 1;
  if (floods) line(ctx, 0, horizon, width, horizon, palette.light[1] + "55", .8);
  ctx.restore();
}

function railway(ctx, frame, palette, horizon) {
  const {mode, clock, eased, floods, reduced} = frame;
  if (floods && mode !== "dawn") {
    const x = mix(975, 930, eased);
    const y = horizon + 106;
    const face = palette.layers[3];
    for (let i = 0; i < 13; i++) {
      const u = i / 12;
      const x0 = mix(x, 758, u);
      const y0 = mix(y, horizon + 9, u);
      const pole = mix(66, 9, u);
      const overhang = mix(18, 3, u);
      line(ctx, x0, y0, x0, y0 - pole, face, mix(2.4, .7, u));
      line(ctx, x0, y0 - pole, x0 - overhang, y0 - pole - 3, face, 1.8);
      glow(ctx, x0 - overhang, y0 - pole - 3, mix(14, 2, u), palette.light[0], .40);
      line(ctx, x0 - overhang - 2, y0 - pole - 3, x0 - overhang + 2, y0 - pole - 3,
        palette.light[0], mix(1.6, .7, u));
      ctx.globalAlpha = .36;
      line(ctx, x0 - overhang, y0 + 1, x0 - overhang - 2, y0 + 14 - u * 11, palette.light[0], 1);
      ctx.globalAlpha = 1;
    }
    polygon(ctx, [0, horizon + 27, 125, horizon + 26, 240, horizon + 18, 414, horizon + 17,
      291, horizon + 23, 107, horizon + 36, 0, horizon + 38], palette.rail);
    return;
  }

  const y = mode === "dawn" ? horizon + 28 : horizon + (mode === "night" ? -37 : -45);
  const shift = (eased - .5) * 37;
  const weight = mode === "dawn" ? .75 : 1;
  for (let x = -30 + shift; x < width + 60; x += 115) {
    ctx.fillStyle = palette.rail;
    ctx.fillRect(x, y + 8, 12 * weight, floods ? 37 : 121);
    polygon(ctx, [x - 25, y + 8, x + 37, y + 8, x + 18, y + 24, x - 4, y + 24], palette.rail);
    if (floods) continue;
    line(ctx, x + 5, y - 22, x + 5, y - 59, palette.rail, 1.6);
    line(ctx, x - 5, y - 59, x + 22, y - 59, palette.rail, 1.25);
    ctx.strokeStyle = palette.rail;
    ctx.lineWidth = .9;
    ctx.beginPath();
    ctx.moveTo(x + 5, y - 52);
    ctx.quadraticCurveTo(x + 60, y - 45, x + 120, y - 52);
    ctx.stroke();
  }
  ctx.fillStyle = palette.rail;
  ctx.fillRect(0, y, width, 11 * weight);
  line(ctx, 0, y + 1, width, y + 1, palette.light[1] + "70", .8);

  const carWidth = mode === "dawn" ? 68 : 105;
  const length = carWidth * 6;
  const lead = reduced ? 945 : mix(-38, width + length + 14, Math.min(1, clock * .014 % 1));
  const carTop = y - Math.round(18 * weight);
  if (lead < 0 || lead - length > width) return;
  for (let i = 0; i < 6; i++) {
    const x = lead - carWidth * (i + 1);
    if (x + carWidth < 0 || x > width) continue;
    const nose = i === 0 ? 7 : 1;
    polygon(ctx, [x, y, x, carTop + 3, x + 4, carTop, x + carWidth - nose - 2, carTop,
      x + carWidth - 2, carTop + nose, x + carWidth - 2, y], palette.layers[1]);
    ctx.fillStyle = palette.light[2] + "bd";
    ctx.fillRect(x + 1, y - 4, carWidth - 3, 1.3);
    for (let win = 0; win < 8; win++) {
      const wx = x + 4 + win * (carWidth - 9) / 8;
      ctx.fillStyle = win % 4 === 0 ? palette.light[1] : palette.light[0];
      ctx.fillRect(wx, carTop + 4, (carWidth - 10) / 8 - 2.3, 4.4 * weight);
    }
  }
  glow(ctx, lead - 2, y - 7, mode === "dawn" ? 12 : 24, palette.sun, .58);
}

function stationCanopy(ctx, frame, palette) {
  const {mode, eased} = frame;
  if (mode === "night") {
    const dark = "#071425";
    const slide = eased * 39;
    polygon(ctx, [0, 0, 400 - slide, 0, 244 - slide, 106, 0, 183], dark);
    line(ctx, 0, 181, 247 - slide, 104, palette.light[1] + "62", 1.8);
    polygon(ctx, [87 - slide, 133, 99 - slide, 130, 102 - slide, height, 87 - slide, height], dark);
    line(ctx, 102 - slide, 130, 102 - slide, height, palette.rail, 1.25);
    polygon(ctx, [1042 + slide, 0, width, 0, width, 83, 1195 + slide, 56], dark);
    line(ctx, 1123 + slide, 31, width, 81, palette.light[1] + "50", 1);
  }
  if (mode === "approach") {
    ctx.strokeStyle = palette.layers[3];
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 33 + i * 18);
      ctx.quadraticCurveTo(640, 219 + i * 9, width, 20 + i * 17);
      ctx.stroke();
    }
    polygon(ctx, [0, 293, 76, 304, 125, 396, 60, 433, 0, 427], palette.layers[3]);
    line(ctx, 0, 427, 60, 433, palette.light[2] + "aa", 2);
    glow(ctx, 34, 421, 61, palette.light[2], .34);
  }
}

function rooftop(ctx, frame, palette, sunX, sunY) {
  const {clock, eased} = frame;
  const roofY = mix(472, 451, eased);
  const gateX = mix(759, 700, eased);
  const floor = gradient(ctx, roofY, height, ["#655767", "#394559", "#121e35"]);
  const dark = "#1c2a40";

  polygon(ctx, [0, roofY + 83, 241, roofY + 2, 1049, roofY - 7, 1280, roofY + 49, 1280, height, 0, height], floor);
  line(ctx, 0, roofY + 83, 241, roofY + 2, "#c3908667", 3);
  line(ctx, 1049, roofY - 7, 1280, roofY + 49, "#d5bbaf55", 2);

  const expansionJoints = [[110, 0], [270, 42], [411, 278], [568, 488], [725, 769], [879, 1095], [1014, 1304]];
  for (const [far, near] of expansionJoints) {
    line(ctx, far, roofY + 8 + (far < 241 ? (241 - far) * .32 : 0), near, height, "#1f2b4177", 1.2);
  }
  for (let i = 0; i < 7; i++) {
    const y = roofY + 9 + i * i * 7.4;
    line(ctx, 24, y + 13, width - 8, y - 10, "#17263d61", .8 + i * .17);
  }

  for (let i = 0; i < 18; i++) {
    const x = 246 + 47 * i;
    const y = roofY + 2 - i * .48;
    line(ctx, x, y, x + 1, y - 41, dark, i % 4 === 0 ? 3.8 : 1);
  }
  line(ctx, 243, roofY - 40, 1049, roofY - 49, dark, 4);
  line(ctx, 243, roofY - 10, 1049, roofY - 19, dark, 1.5);

  const puddles = [[284, 96, 109, 12], [492, 143, 141, 19], [887, 92, 114, 11], [1054, 161, 163, 21], [646, 194, 74, 9]];
  for (const [x, offset, rx, ry] of puddles) {
    const y = roofY + offset;
    const reflection = ctx.createLinearGradient(x - rx, y, x + rx, y);
    reflection.addColorStop(0, "#283850");
    reflection.addColorStop(.57, x > 421 && x < 970 ? "#927773" : "#546579");
    reflection.addColorStop(1, "#2d3c53");
    ctx.fillStyle = reflection;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, -.047, 0, TAU);
    ctx.fill();
    line(ctx, x - rx * .66, y + ry * .31, x + rx * .61, y + ry * .15, "#d9b7ac60", .8);
    const pulse = clock * 2 + x * .31;
    const ripple = 3 + 23 * (pulse % 1);
    ctx.strokeStyle = "#d6d8de7d";
    ctx.globalAlpha = 1 - pulse % 1;
    ctx.beginPath();
    ctx.ellipse(x + rx * .22, y - ry * .1, ripple, ripple * .15, 0, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const gateY = roofY + 74;
  const light = ctx.createLinearGradient(0, sunY, 0, gateY + 116);
  light.addColorStop(0, "#ffe0b700");
  light.addColorStop(.46, "#ffe8bb2d");
  light.addColorStop(.74, "#ffd19b4b");
  light.addColorStop(1, "#fbb38800");
  polygon(ctx, [sunX - 23, sunY, sunX + 58, sunY, gateX + 67, gateY + 112, gateX - 198, gateY + 99], light);
  glow(ctx, gateX - 5, gateY - 87, 170, palette.glow, .18);

  ctx.save();
  ctx.translate(gateX, gateY);
  ctx.globalAlpha *= .51;
  polygon(ctx, [-63, 4, 66, 4, 163, 33, -109, 37], "#1c2538");
  ctx.globalAlpha = 1;
  for (const x of [-60, 59]) {
    polygon(ctx, [x - 8, 3, x - 13, -3, x - 8, -146, x + 5, -146, x + 8, -4, x + 4, 3], "#a6574b");
    line(ctx, x - 6, -139, x - 8, -7, "#f5b27b", 2.2);
    ctx.fillStyle = "#26293a";
    ctx.fillRect(x - 13, -20, 22, 23);
    line(ctx, x - 14, -1, x + 11, -1, "#af8280", 1.2);
  }
  polygon(ctx, [-91, -107, 91, -105, 91, -96, -91, -97], "#c67b5d");
  line(ctx, -89, -108, 90, -106, "#ffbb7a", 2);
  polygon(ctx, [-112, -154, -79, -145, 84, -145, 110, -155, 105, -140,
    81, -132, -81, -132, -107, -141], "#b76c55");
  line(ctx, -108, -151, -80, -141, "#fac288", 2);
  line(ctx, -82, -141, 82, -141, "#ffd9a3", 2);
  polygon(ctx, [-115, -161, -77, -152, 79, -152, 114, -162, 110, -153, 80, -143, -78, -143, -112, -153], "#293142");
  ctx.fillStyle = "#e5b380";
  ctx.fillRect(-7, -138, 13, 30);
  ctx.fillStyle = "#783f3a";
  ctx.fillRect(-4, -135, 7, 24);
  line(ctx, -82, -83, 82, -83, "#e5bd92a6", 1.6);
  ctx.restore();

  polygon(ctx, [0, roofY + 101, 113, roofY + 71, 153, roofY + 76, 0, roofY + 128], "#435262");
  polygon(ctx, [0, roofY + 128, 153, roofY + 76, 153, roofY + 122, 0, roofY + 193], "#202e46");
}

function rain(ctx, frame, palette, horizon) {
  const {clock, energy, dawn, floods, open, reduced} = frame;
  const count = dawn ? 97 : floods ? 173 : 346;
  ctx.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const [fx, fy, speed, scale, glitter] = raindrops[i];
    const y = (fy * 850 + clock * (142 + speed * 500)) % 850 - 65;
    const x = ((fx * (width + 200) + y * .23 + clock * 12) % (width + 200)) - 115;
    const stretch = (9 + scale ** 2 * 33) * (reduced ? .67 : 1);
    ctx.globalAlpha = (.06 + glitter * .16) * (1 - open * .51) + .05 * energy;
    line(ctx, x, y, x - stretch * .28, y - stretch, palette.rain, .32 + scale * .64);
    if (floods && i % 4 === 0 && y > horizon && y < height) {
      ctx.globalAlpha *= .58;
      ctx.strokeStyle = palette.light[1];
      ctx.lineWidth = .65;
      ctx.beginPath();
      ctx.ellipse(x, y, 2 + glitter * 7, .64 + glitter * 1.3, 0, 0, TAU);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawCity(ctx, frame) {
  const mode = Object.hasOwn(palettes, frame.mode) ? frame.mode : "night";
  const reduced = Boolean(frame.reduced);
  const palette = palettes[mode];
  const dawn = mode === "dawn";
  const roof = mode === "rooftop";
  const floods = dawn || mode === "flood";
  const progress = Math.max(0, Math.min(1, frame.progress || 0));
  const eased = reduced ? .5 : smooth(progress);
  const clock = reduced ? 18 : Math.max(0, frame.time || 0);
  const open = dawn ? .65 + .35 * eased : roof ? .56 : floods ? .28 : 0;
  const view = {mode, reduced, dawn, floods, eased, clock, open,
    energy: Math.max(0, Math.min(1, frame.energy || 0)), pulse: reduced ? 0 : (frame.pulse || 0)};
  const horizon = roof ? mix(441, 429, eased) : floods ? mix(368, 391, eased) : mix(459, 472, eased);
  const sunX = dawn ? mix(677, 708, eased) : roof ? mix(803, 757, eased) : mix(715, 690, eased);
  const sunY = dawn ? horizon - 31 - eased * 12 : roof ? 168 : horizon - 73;

  ctx.save();
  clouds(ctx, view, palette, horizon, sunX, sunY);
  const reflections = architecture(ctx, view, palette, horizon, sunX);
  water(ctx, view, palette, horizon, sunX, reflections);
  if (roof) rooftop(ctx, view, palette, sunX, sunY);
  else {
    railway(ctx, view, palette, horizon);
    stationCanopy(ctx, view, palette);
  }
  rain(ctx, view, palette, horizon);
  const vignette = ctx.createRadialGradient(width * .51, height * .49, 250, width * .51, height * .49, 770);
  vignette.addColorStop(0, "#05112400");
  vignette.addColorStop(1, dawn ? "#102b3946" : "#030a1b9d");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
