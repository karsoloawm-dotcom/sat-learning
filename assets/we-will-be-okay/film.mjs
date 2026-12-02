import { drawCity } from "./city.mjs";
import { drawFlight } from "./flight.mjs";
import { clamp, drawGlass, drawShelter, drawSignal, drawSky, smooth } from "./graphics.mjs";

const WIDTH = 1280;
const HEIGHT = 720;
const END = 336.104082;
const BEAT = .46875;
const RETURN = 211.387;
const TAU = Math.PI * 2;
const RENDERERS = { city: drawCity, flight: drawFlight, glass: drawGlass, sky: drawSky, shelter: drawShelter, signal: drawSignal };

export const CHAPTERS = [
  { time: 0, title: "Rain over the lines" },
  { time: 53.734, title: "The rooftop" },
  { time: 121.372, title: "Above the weather" },
  { time: 196.744, title: "Choosing the rain" },
  { time: 304.649, title: "The city wakes" },
];

// The instrumental entrance, bridge, and final lift use measured track onsets.
// Other cuts follow the vocal phrases and the subdivision of the returning beat.
const SHOTS = [
  [0, "glass", "title"],
  [12.4, "city", "night", "dissolve"],
  [22.7, "shelter", "crossing", "shutter"],
  [32.6, "glass", "rush"],
  [40.3, "city", "approach", "shutter", "tabataRain"],
  [47.3, "sky", "radar"],
  [53.734, "city", "rooftop", "aperture", "roofRain"],
  [62.78, "shelter", "empty", "dissolve"],
  [72.15, "flight", "fold", "dissolve"],
  [83.42, "sky", "isobars"],
  [91.402, "flight", "rise", "line"],
  [95.15, "glass", "reverse"],
  [98.9, "city", "approach", "shutter"],
  [102.65, "sky", "sun", "aperture"],
  [106.4, "flight", "rise"],
  [110.15, "sky", "sun"],
  [114.239, "signal", "pulse", "dissolve"],
  [117.62, "glass", "still", "dissolve"],
  [121.372, "sky", "break", "aperture"],
  [128.87, "flight", "flight", "dissolve"],
  [139.18, "sky", "return", "line"],
  [147.62, "city", "flood", "shutter", "tokyoHigh"],
  [155.12, "flight", "flight"],
  [162.62, "sky", "isobars", "dissolve"],
  [170.12, "shelter", "close", "line"],
  [177.62, "city", "flood", "shutter"],
  [185.12, "flight", "rise"],
  [192.62, "sky", "radar"],
  [196.744, "signal", "pulse", "dissolve"],
  [202.949, "shelter", "empty", "dissolve"],
  [207.637, "glass", "still", "dissolve"],
  [211.387, "sky", "ascension", "refraction"],
  [218.887, "flight", "flight", "line", "roofLight"],
  [226.387, "shelter", "close", "shutter"],
  [233.887, "city", "flood"],
  [241.387, "sky", "return", "aperture"],
  [248.887, "flight", "flight", null, "tokyoLow"],
  [256.387, "city", "approach", "shutter"],
  [263.887, "shelter", "return", "dissolve"],
  [271.387, "sky", "sun", "line"],
  [278.887, "city", "flood"],
  [286.387, "flight", "release", "dissolve"],
  [291.082, "sky", "break", "line"],
  [292.947, "signal", "pulse"],
  [295.93, "shelter", "return", "aperture"],
  [299.852, "city", "dawn", "shutter"],
  [302.657, "flight", "release"],
  [303.602, "sky", "return"],
  [304.649, "city", "dawn", "dissolve", "tabataMorning"],
  [318.11, "flight", "release", "dissolve"],
  [325.07, "signal", "final", "dissolve"],
];

function shotIndex(time) {
  let lo = 0, hi = SHOTS.length;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (SHOTS[mid][0] <= time) lo = mid;
    else hi = mid;
  }
  return lo;
}

function hash(seed) {
  const value = Math.sin(seed * 13.762 + 3.116) * 15381.529;
  return value - Math.floor(value);
}

function paper() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(192, 192);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = hash(i / 4);
    const ink = value < .46 ? 10 : 249;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = ink;
    pixels.data[i + 3] = Math.round(21 * Math.abs(value * 2 - 1));
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

function energyAt(time) {
  const arcs = [[1, .08], [39, .19], [53, .32], [91, .72], [114, .22], [121, .87], [195, .62], [197, .08], [211, 1], [291, .96], [294, .26], [295.93, 1], [304.65, .14], [329, .04]];
  for (let i = 1; i < arcs.length; i++) {
    const [end, to] = arcs[i];
    if (time < end) {
      const [start, from] = arcs[i - 1];
      const approach = Math.min((end - start) * .26, 1.6);
      return from + (to - from) * smooth(end - approach, end, time);
    }
  }
  return arcs.at(-1)[1];
}

function drawShot(ctx, index, time, reduced, drawLocation) {
  const [start, renderer, mode, , location] = SHOTS[index];
  const end = SHOTS[index + 1]?.[0] ?? END;
  const energy = energyAt(time);
  const beats = (time - RETURN) / BEAT;
  const beatPhase = beats - Math.floor(beats);
  const pulse = energy * Math.exp(-beatPhase * 6) * (reduced ? .2 : 1);
  const local = Math.max(0, time - start);
  ctx.save();
  try {
    const frame = { time, local, progress: clamp(local / (end - start)), pulse, mode, reduced, energy };
    if (!location || !drawLocation(ctx, { ...frame, mode: location })) RENDERERS[renderer](ctx, frame);
  } finally {
    ctx.restore();
  }
}

function blend(ctx, previous, style, progress, reduced) {
  ctx.save();
  if (style === "dissolve" || reduced) {
    ctx.globalAlpha = 1 - progress;
  } else if (style === "aperture") {
    const radius = progress * 1480;
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, HEIGHT);
    ctx.moveTo(672 + radius, 330);
    ctx.arc(672, 330, radius, 0, TAU);
    ctx.clip("evenodd");
  } else {
    const edge = (WIDTH + 490) * progress - 250;
    ctx.beginPath();
    ctx.moveTo(edge + 185, 0);
    ctx.lineTo(WIDTH, 0);
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(edge - 160, HEIGHT);
    ctx.closePath();
    ctx.clip();
  }
  ctx.drawImage(previous, 0, 0, WIDTH, HEIGHT);
  ctx.restore();
  if (reduced || style === "dissolve" || progress < .011 || progress > .987) return;
  ctx.save();
  ctx.strokeStyle = style === "line" ? "#eea476" : "#e0eae0";
  ctx.globalAlpha = Math.sin(progress * Math.PI) * .68;
  ctx.lineWidth = style === "line" ? 3 : 1.4;
  ctx.beginPath();
  if (style === "aperture") ctx.arc(672, 330, progress * 1480, 0, TAU);
  else {
    const edge = (WIDTH + 490) * progress - 250;
    ctx.moveTo(edge + 185, 0);
    ctx.lineTo(edge - 160, HEIGHT);
  }
  ctx.stroke();
  ctx.restore();
}

export function createFilm(canvas, { use3D = true } = {}) {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser could not start the film canvas.");
  const previous = document.createElement("canvas");
  previous.width = WIDTH;
  previous.height = HEIGHT;
  const previousCtx = previous.getContext("2d");
  const texture = paper();
  const grain = ctx.createPattern(texture, "repeat");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastTime = 0;
  let locations, disposed = false, ultra = false;
  const locationsReady = use3D ? import("./tokyo.mjs").then(({ createTokyoRenderer }) => {
    if (disposed) return;
    locations = createTokyoRenderer(() => { if (!disposed) draw(lastTime); });
    locations.setQuality(ultra);
    return locations.prepare();
  }).catch(error => console.warn("Tokyo 3D scenes unavailable", error)) : Promise.resolve();

  function drawLocation(pen, frame) {
    if (!locations) return false;
    try {
      return locations.draw(pen, frame, canvas.width, canvas.height);
    } catch (error) {
      console.warn("Could not draw Tokyo 3D scenes", error);
      locations.dispose();
      locations = undefined;
      return false;
    }
  }

  function draw(seconds) {
    const time = clamp(Number.isFinite(seconds) ? seconds : 0, 0, END);
    lastTime = time;
    const index = shotIndex(time);
    const [start, , , transition] = SHOTS[index];
    const duration = transition === "dissolve" || motion.matches ? 1.18 : transition === "aperture" ? .94 : .59;
    const progress = clamp((time - start) / duration);
    ctx.save();
    try {
      ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
      const stormStart = RETURN - 3 * BEAT;
      const stormEnd = RETURN + 5 * BEAT;
      const inStormTransition = time >= stormStart && time < stormEnd;
      if (inStormTransition) {
        const storm = shotIndex(RETURN);
        const phase = smooth(stormStart, stormEnd, time);
        drawShot(ctx, storm, time, motion.matches, drawLocation);
        drawShot(previousCtx, storm - 1, time, motion.matches, drawLocation);
        if (motion.matches) {
          blend(ctx, previous, "dissolve", phase, true);
        } else {
          // Warm light first catches the glass bead, then spreads along the slant of the rain.
          const radius = 2 + 1340 * phase * phase;
          previousCtx.save();
          previousCtx.translate(640, 362);
          previousCtx.rotate(-.28);
          previousCtx.scale(1 + .35 * phase, 1);
          const edge = previousCtx.createRadialGradient(0, 0, 0, 0, 0, radius);
          edge.addColorStop(0, "#000");
          edge.addColorStop(.66, "#000");
          edge.addColorStop(.84, "rgba(0,0,0,.64)");
          edge.addColorStop(1, "transparent");
          previousCtx.globalCompositeOperation = "destination-out";
          previousCtx.fillStyle = edge;
          previousCtx.globalAlpha = smooth(0, .12, phase);
          previousCtx.fillRect(-radius, -radius, radius * 2, radius * 2);
          previousCtx.restore();
          ctx.drawImage(previous, 0, 0, WIDTH, HEIGHT);
        }
      } else {
        drawShot(ctx, index, time, motion.matches, drawLocation);
      }
      if (!inStormTransition && index > 0 && transition && progress < 1) {
        drawShot(previousCtx, index - 1, time, motion.matches, drawLocation);
        blend(ctx, previous, transition, smooth(0, 1, progress), motion.matches);
      }
      ctx.fillStyle = grain;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      if (time > 333.2) {
        ctx.fillStyle = `rgba(3,7,15,${smooth(333.2, END, time)})`;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
      }
    } finally {
      ctx.restore();
    }
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(1.7, window.devicePixelRatio || 1);
    const pixelWidth = ultra ? 3840 : Math.min(1920, Math.max(2, Math.round(width * dpr)));
    const pixelHeight = ultra ? 2160 : Math.min(1080, Math.max(2, Math.round(height * dpr)));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    draw(lastTime);
  }
  return {
    draw,
    resize,
    ready: locationsReady,
    setQuality(value) {
      ultra = value === "4k";
      locations?.setQuality(ultra);
      resize();
    },
    dispose() {
      disposed = true;
      locations?.dispose();
      previous.width = previous.height = texture.width = texture.height = 0;
      canvas.width = canvas.height = 0;
    },
  };
}
