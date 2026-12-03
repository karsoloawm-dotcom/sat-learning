import { drawCity } from "./city.mjs";
import { drawFlight } from "./flight.mjs";
import { createCinema } from "./cinema.mjs";
import { createGrade } from "./grade.mjs";
import { clamp, drawCanopy, drawCharm, drawGlass, drawShelter, drawSignal, drawSky, smooth } from "./graphics.mjs";

const WIDTH = 1280;
const HEIGHT = 720;
const END = 336.104082;
const BEAT = .46875;
const RETURN = 211.387;
const TAU = Math.PI * 2;
const RENDERERS = { canopy: drawCanopy, charm: drawCharm, city: drawCity, flight: drawFlight, glass: drawGlass, sky: drawSky, shelter: drawShelter, signal: drawSignal };
const OPENING_LOCATION = "overgrownRooftopSun";
let openingStill;
let rooftopPreload;

function getOpeningStill() {
  if (!openingStill) {
    openingStill = new Image();
    openingStill.fetchPriority = "high";
    openingStill.src = new URL("./opening.webp", import.meta.url).href;
  }
  return openingStill;
}

export function preloadOpening() {
  if (!rooftopPreload) {
    rooftopPreload = document.createElement("link");
    rooftopPreload.rel = "preload";
    rooftopPreload.as = "fetch";
    rooftopPreload.crossOrigin = "anonymous";
    rooftopPreload.fetchPriority = "high";
    rooftopPreload.href = new URL("./3d/overgrown-rooftop.glb", import.meta.url).href;
    document.head.append(rooftopPreload);
  }
  getOpeningStill();
}

export const CHAPTERS = [
  { time: 0, title: "Rain over the lines" },
  { time: 53.734, title: "The rooftop" },
  { time: 121.372, title: "Above the weather" },
  { time: 196.744, title: "Choosing the rain" },
  { time: 304.649, title: "The city wakes" },
];

// The instrumental entrance, bridge, and final lift use measured track onsets.
// Other cuts follow the vocal phrases and the subdivision of the returning beat.
// [start, renderer, mode, transition into the shot, 3D location, 2D framing {x, y, s}]
// The re-edit (see the repetition audit): fewer weather charts and glass beads, each umbrella beat once, off-centre
// 2D framing, one shutter and one aperture, and shot lengths that vary after the storm (18.75, 3.75, 7.5, 3.75, 15...).
const SHOTS = [
  [0, "opening", "sun", null, OPENING_LOCATION],
  [12.98, "city", "night"], // the bass attack after the opening phrase
  [22.66, "shelter", "crossing", "shutter"],
  [32.6, "city", "approach", "dissolve", "tabataRain"],
  [40.3, "city", "approach", null, "carriage"],
  [53.734, "city", "rooftop", "aperture", "roofRain"],
  [62.78, "shelter", "empty", "dissolve", null, { x: 120, s: 1.2 }],
  [72.15, "flight", "fold", "dissolve"],
  [83.42, "split", "roof", "dissolve"],
  [91.402, "flight", "rise", "line"],
  [95.15, "city", "approach"],
  [102.65, "split", "tabata", "dissolve"],
  [114.239, "signal", "pulse", "dissolve", null, { x: -120, s: 1.2 }],
  [117.62, "glass", "still", "dissolve"],
  [121.372, "sky", "break", "line", null, { x: -110, s: 1.18 }],
  [128.87, "flight", "flight", "dissolve", null, { x: -120, y: 60, s: 1.2 }],
  [139.18, "city", "flood", "dissolve", "tokyoHigh"],
  [155.12, "canopy", "shadow", "dissolve"],
  [166.37, "shelter", "close", "dissolve"],
  [177.62, "city", "flood", null, null, { y: 60, s: 1.18 }],
  [185.12, "city", "rooftop", null, "roofWide"],
  [192.62, "split", "charm"],
  [196.744, "signal", "pulse", "dissolve"],
  [202.949, "city", "rooftop", "dissolve", "fencePush"],
  // storm.mjs: the bead under the rail, the drop into the puddle on the return, the tilt up to the gate.
  [207.637, "sky", "ascension", null, "storm"],
  [226.387, "city", "flood", null, "vending"],
  [230.137, "city", "flood", "dissolve", null, { y: -60, s: 1.18 }],
  [237.637, "sky", "return", null, null, { x: 120, y: 30, s: 1.2 }],
  [241.387, "city", "flood", "dissolve", "tokyoLow"],
  [256.387, "city", "approach", "pass"],
  [263.887, "shelter", "offer", "dissolve"],
  [275.137, "flight", "release", "dissolve", null, { x: 110, y: -40, s: 1.18 }],
  [284.512, "city", "rooftop", "dissolve", "roofLight"],
  [291.082, "sky", "break", "line"],
  [292.947, "signal", "pulse"],
  [295.93, "shelter", "take"],
  [299.852, "city", "dawn"],
  [302.657, "flight", "release"],
  [303.602, "shelter", "crossing"], // a one-second callback to the overhead umbrellas
  [304.649, "city", "dawn", "dissolve", "tabataMorning"],
  [318.11, "flight", "release", "dissolve", null, { x: -110, s: 1.18 }],
  [325.07, "signal", "final", "dissolve"],
];

// Weather splits, in the spirit of the site's Zenzenzense film: two places in Tokyo at the same moment, raining on one
// side of a slanted seam and sunlit on the other. The seam drifts on its own (so renders are fixed), follows the pointer for a
// while after it moves over the film, and "Swap weather" in the player trades the sides. close: the rain side takes the
// whole frame at the end of the shot.
const SPLITS = {
  roof: { a: { location: "roofRain" }, b: { location: "riverSun", renderer: "city", mode: "flood" }, phase: 0 },
  tabata: { a: { location: "tabataRain" }, b: { location: "roofsSun", renderer: "city", mode: "dawn" }, phase: 2.1 },
  charm: { a: { renderer: "charm", mode: "rain" }, b: { renderer: "city", mode: "dawn" }, phase: 4.2, close: true },
};
const seam = { x: .5, at: -1e9, touched: false, pos: .5, swapped: false, flashAt: -1e9 };

function drawSplit(ctx, frame, spec, drawLocation) {
  const half = side => {
    if (side.location && drawLocation(ctx, { ...frame, mode: side.location })) return;
    RENDERERS[side.renderer || "sky"](ctx, { ...frame, mode: side.mode || "isobars" });
  };
  const [a, b] = seam.swapped ? [spec.b, spec.a] : [spec.a, spec.b];
  const drift = .5 + .17 * Math.sin(frame.local * .5 + spec.phase) + .05 * Math.sin(frame.local * 1.3);
  const live = seam.touched && performance.now() - seam.at < 3000;
  seam.pos = seam.touched ? seam.pos + ((live ? seam.x : drift) - seam.pos) * .16 : drift;
  let d = mix(-.2, seam.pos, smooth(0, .1, frame.progress)); // the second weather slides in from the left edge
  if (spec.close) d = mix(d, seam.swapped ? -.2 : 1.2, smooth(.72, .97, frame.progress));
  const x = d * WIDTH, lean = 90;
  half(a);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + lean, 0);
  ctx.lineTo(WIDTH + 10, 0);
  ctx.lineTo(WIDTH + 10, HEIGHT);
  ctx.lineTo(x - lean, HEIGHT);
  ctx.closePath();
  ctx.clip();
  half(b);
  ctx.restore();
  // The seam: a thin warm line with a soft glow.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = "rgba(255,226,180,.18)";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(x + lean, 0);
  ctx.lineTo(x - lean, HEIGHT);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,240,214,.75)";
  ctx.lineWidth = 2;
  ctx.stroke();
  const flash = 1 - (performance.now() - seam.flashAt) / 420;
  if (flash > 0) {
    ctx.fillStyle = `rgba(255,246,228,${.35 * flash})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  ctx.restore();
}

const mix = (a, b, p) => a + (b - a) * p;

// shotIndex is a binary search, so a shot out of order would make the ones after it unreachable.
console.assert(SHOTS.every((shot, i) => !i || shot[0] > SHOTS[i - 1][0]), 'We will be okay: SHOTS must be in time order');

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
  const [start, renderer, mode, , location, framing] = SHOTS[index];
  const end = SHOTS[index + 1]?.[0] ?? END;
  const energy = energyAt(time);
  const beats = (time - RETURN) / BEAT;
  const beatPhase = beats - Math.floor(beats);
  const pulse = energy * Math.exp(-beatPhase * 6) * (reduced ? .2 : 1);
  const local = Math.max(0, time - start);
  ctx.save();
  try {
    const frame = { time, local, progress: clamp(local / (end - start)), pulse, mode, reduced, energy };
    if (renderer === "split") return drawSplit(ctx, frame, SPLITS[mode], drawLocation);
    if (!location || !drawLocation(ctx, { ...frame, mode: location })) {
      // Off-centre framing: the 2D renderers compose on the centre, so push the picture over and scale it to cover.
      if (framing) {
        ctx.translate(WIDTH / 2 + (framing.x || 0), HEIGHT / 2 + (framing.y || 0));
        ctx.scale(framing.s, framing.s);
        ctx.translate(-WIDTH / 2, -HEIGHT / 2);
      }
      RENDERERS[renderer](ctx, frame);
    }
  } finally {
    ctx.restore();
  }
}

function blend(ctx, previous, style, progress, reduced) {
  ctx.save();
  const passing = style === "pass" && !reduced;
  const front = (WIDTH + 340) * progress; // the leading edge of a 340 px dark building crossing from just off-left to fully off-right
  if (style === "dissolve" || reduced) {
    ctx.globalAlpha = 1 - progress;
  } else if (passing) {
    ctx.beginPath();
    ctx.rect(front, 0, WIDTH - front + 1, HEIGHT); // the outgoing shot: everything ahead of the building
    ctx.clip();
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
  if (passing) {
    // The building itself: a dark wall with a few unlit windows, wider than the frame is tall.
    ctx.save();
    ctx.fillStyle = "#070b13";
    ctx.fillRect(front - 340, 0, 340, HEIGHT);
    ctx.fillStyle = "#121a28";
    for (let row = 0; row < 7; row++) for (let col = 0; col < 3; col++) ctx.fillRect(front - 310 + col * 104, 40 + row * 98, 62, 54);
    ctx.restore();
    return;
  }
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
  const grade = createGrade(ctx);
  const cinema = createCinema();
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const poster = getOpeningStill();
  let lastTime = 0;
  let locations, disposed = false, ultra = false;
  let usedOpeningFallback = false, firstLiveFrame, drew3D = false;
  let posterMissing = false, firstPosterFrame;
  const locationsReady = use3D ? import("./tokyo.mjs").then(({ createTokyoRenderer }) => {
    if (disposed) return;
    locations = createTokyoRenderer(() => { if (!disposed) draw(lastTime); });
    locations.setQuality(ultra);
    return locations.prepare();
  }).catch(error => console.warn("Tokyo 3D scenes unavailable", error)) : Promise.resolve();

  poster.decode().then(() => { if (!disposed && shotIndex(lastTime) === 0) draw(lastTime); }, () => {});

  function draw3D(pen, frame) {
    if (locations) {
      try {
        return locations.draw(pen, frame, canvas.width, canvas.height);
      } catch (error) {
        console.warn("Could not draw Tokyo 3D scenes", error);
        locations.dispose();
        locations = undefined;
      }
    }
    return false;
  }

  function drawOpeningFallback(pen, frame, live) {
    if (!live) {
      usedOpeningFallback = frame.local > 0;
      firstLiveFrame = undefined;
    } else if (!usedOpeningFallback || frame.reduced) {
      return;
    } else {
      firstLiveFrame ??= frame.local;
      const blend = smooth(0, .4, frame.local - firstLiveFrame);
      if (blend >= 1 || frame.local < firstLiveFrame) {
        usedOpeningFallback = false;
        return;
      }
      pen.globalAlpha *= 1 - blend;
    }

    if (!poster.naturalWidth) {
      posterMissing = true;
      pen.fillStyle = "#111a27";
      pen.fillRect(0, 0, WIDTH, HEIGHT);
      return;
    }
    if (posterMissing && frame.local === 0) posterMissing = false;
    if (posterMissing && !live && !frame.reduced) {
      firstPosterFrame ??= frame.local;
      const fade = smooth(0, .16, frame.local - firstPosterFrame);
      if (fade < 1 && frame.local >= firstPosterFrame) {
        pen.fillStyle = "#111a27";
        pen.fillRect(0, 0, WIDTH, HEIGHT);
        pen.globalAlpha *= fade;
      } else {
        posterMissing = false;
      }
    }
    const zoom = frame.reduced ? 0 : .035 * smooth(0, 1, frame.progress);
    pen.drawImage(poster, -WIDTH * zoom / 2, -HEIGHT * zoom / 2, WIDTH * (1 + zoom), HEIGHT * (1 + zoom));
  }

  function drawLocation(pen, frame) {
    const live = draw3D(pen, frame);
    if (frame.mode === OPENING_LOCATION) {
      drawOpeningFallback(pen, frame, live);
      return drew3D = true;
    }
    drew3D ||= live;
    return live;
  }

  function draw(seconds) {
    const time = clamp(Number.isFinite(seconds) ? seconds : 0, 0, END);
    lastTime = time;
    const index = shotIndex(time);
    const [start, , , transition] = SHOTS[index];
    const duration = transition === "dissolve" || motion.matches ? 1.18 : transition === "pass" ? 1.3 : transition === "aperture" ? .94 : .59;
    const progress = clamp((time - start) / duration);
    ctx.save();
    try {
      ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
      drew3D = false;
      drawShot(ctx, index, time, motion.matches, drawLocation);
      // The print follows the 3D locations, crossfading with them through a transition.
      let print = +drew3D;
      if (index > 0 && transition && progress < 1) {
        drew3D = false;
        drawShot(previousCtx, index - 1, time, motion.matches, drawLocation);
        print += (drew3D - print) * (1 - smooth(0, 1, progress));
        blend(ctx, previous, transition, smooth(0, 1, progress), motion.matches);
      }
      grade.draw(time);
      ctx.globalAlpha = .52;
      ctx.fillStyle = grain;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.globalAlpha = 1;
      cinema.draw(ctx, print, time, WIDTH, HEIGHT);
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
    // The weather splits: is one on screen, and the viewer's hand on the seam.
    splitAt: seconds => SHOTS[shotIndex(clamp(seconds, 0, END))][1] === "split",
    pointer(x) {
      seam.x = clamp(x);
      seam.at = performance.now();
      if (!seam.touched) seam.pos = seam.x;
      seam.touched = true;
    },
    // flash: false while paused, or the still frame would keep the flash.
    swap(flash = true) {
      seam.swapped = !seam.swapped;
      seam.flashAt = flash ? performance.now() : -1e9;
    },
    clearSwapFlash() {
      seam.flashAt = -1e9;
    },
    ready: locationsReady,
    setQuality(value) {
      ultra = value === "4k";
      locations?.setQuality(ultra);
      resize();
    },
    dispose() {
      disposed = true;
      locations?.dispose();
      grade.dispose();
      cinema.dispose();
      previous.width = previous.height = texture.width = texture.height = 0;
      canvas.width = canvas.height = 0;
    },
  };
}
