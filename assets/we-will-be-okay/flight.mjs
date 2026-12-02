const WIDTH = 1280;
const HEIGHT = 720;
const TAU = Math.PI * 2;

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function smooth(start, end, value) {
    const amount = clamp((value - start) / (end - start));
    return amount * amount * (3 - 2 * amount);
}

function fract(value) {
    return value - Math.floor(value);
}

function random(index, salt = 1) {
    return fract(Math.sin(index * 127.1 + salt * 311.7) * 43758.5453);
}

const CLOUDS = Array.from({ length: 32 }, (_, index) => ({
    x: random(index, 2),
    y: random(index, 3),
    mass: random(index, 4),
    height: random(index, 5),
    form: random(index, 6),
    depth: random(index, 7),
}));

const PARTICLES = Array.from({ length: 155 }, (_, index) => ({
    angle: random(index, 11) * TAU,
    depth: random(index, 12),
    speed: random(index, 13),
    reach: random(index, 14),
    size: random(index, 15),
}));

function gradient(ctx, stops) {
    const value = ctx.createLinearGradient(0, 0, 60, HEIGHT);
    stops.forEach(([position, color]) => value.addColorStop(position, color));
    return value;
}

function glow(ctx, x, y, radius, core, middle) {
    const haze = ctx.createRadialGradient(x, y, 1, x, y, radius);
    haze.addColorStop(0, core);
    haze.addColorStop(0.43, middle);
    haze.addColorStop(1, 'transparent');
    ctx.fillStyle = haze;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function polygon(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length; index += 1) {
        ctx.lineTo(points[index].x, points[index].y);
    }
    ctx.closePath();
}

function star(ctx, x, y, size) {
    ctx.beginPath();
    ctx.moveTo(x - size, y);
    ctx.lineTo(x + size, y);
    ctx.moveTo(x, y - size);
    ctx.lineTo(x, y + size);
    ctx.stroke();
}

function vignette(ctx, amount) {
    const shade = ctx.createRadialGradient(640, 350, 224, 640, 350, 738);
    shade.addColorStop(0, 'rgba(3,9,22,0)');
    shade.addColorStop(0.62, 'rgba(3,9,22,0)');
    shade.addColorStop(1, `rgba(3,9,22,${amount})`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function camera(cx, cy, scale, roll, yaw, pitch) {
    const rollCos = Math.cos(roll);
    const rollSin = Math.sin(roll);
    const yawCos = Math.cos(yaw);
    const yawSin = Math.sin(yaw);
    const pitchCos = Math.cos(pitch);
    const pitchSin = Math.sin(pitch);
    return ([x, y, z]) => {
        const vx = x * yawCos + z * yawSin;
        const vz = z * yawCos - x * yawSin;
        const vy = y * pitchCos - vz * pitchSin;
        const depth = y * pitchSin + vz * pitchCos;
        const perspective = scale * 8 / (8 + depth);
        return {
            x: cx + (vx * rollCos - vy * rollSin) * perspective,
            y: cy - (vx * rollSin + vy * rollCos) * perspective,
            depth,
        };
    };
}

function renderPanels(ctx, panels, project, alpha, palette, edge) {
    const projected = panels.map(([shade, ...vertices]) => {
        const points = vertices.map(project);
        return { shade, points, depth: points.reduce((total, point) => total + point.depth, 0) / points.length };
    });

    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = edge;
    for (const face of projected.sort((left, right) => right.depth - left.depth)) {
        polygon(ctx, face.points);
        ctx.fillStyle = palette[face.shade];
        ctx.fill();
        ctx.stroke();
    }
    ctx.restore();
}

function birdPanels(flap, flex) {
    const keel = [0, -0.25, 0.19];
    const shoulder = [0, 0.29, -0.39];
    const back = [0, 0.21, 0.62];
    const tail = [0, 0.2, 1.75];
    const neck = [0, 0.65, -0.88];
    const head = [0, 0.72, -1.07];
    const beak = [0, 0.57, -1.57];
    const throat = [0, 0.28, -0.93];
    const panels = [];
    for (const side of [-1, 1]) {
        const wing = (x, y, z) => {
            const lift = (x - 0.14) * flap + flex * Math.max(0, x - 0.75) ** 1.5;
            const reach = x - lift * lift * 0.10;
            return [side * reach, y + lift, z];
        };
        const root = [side * 0.23, 0.04, -0.25];
        const hip = [side * 0.2, 0.04, 0.52];
        const collar = [side * 0.12, 0.28, -0.66];
        const cheek = [side * 0.065, 0.58, -1.01];
        const tailEdge = [side * 0.295, 0.05, 0.93];
        const ledge = wing(0.58, 0.045, -0.43);
        const ridge = wing(0.8, 0.26, 0.00);
        const wrist = wing(1.4, 0.25, -0.56);
        const outerFold = wing(1.68, 0.22, 0.063);
        const tip = wing(2.62, 0.39, 0.55);
        const trailing = wing(1.19, -0.035, 0.72);
        const inset = wing(0.56, -0.015, 0.62);
        const bright = side === -1 ? 0 : 1;
        const crease = side === -1 ? 2 : 3;
        panels.push(
            [4, root, keel, hip],
            [1, shoulder, hip, root],
            [bright, shoulder, back, hip],
            [3, hip, back, tailEdge],
            [bright, back, tail, tailEdge],
            [4, hip, tailEdge, tail, keel],
            [crease, root, ledge, ridge, inset],
            [bright, ledge, wrist, outerFold, ridge],
            [1, wrist, tip, outerFold],
            [crease, outerFold, tip, trailing],
            [bright, ridge, outerFold, trailing, inset],
            [4, inset, trailing, hip],
            [1, shoulder, collar, root],
            [3, throat, collar, root, keel],
            [bright, shoulder, neck, collar],
            [1, neck, head, cheek, collar],
            [3, collar, cheek, throat],
            [bright, head, beak, cheek],
            [4, cheek, beak, throat],
        );
    }
    return panels;
}

const ICE = ['#fcfcf0', '#d5e2e4', '#a8c4ce', '#638694', '#4b5f75'];
const DAWN = ['#fffdf3', '#e9e9e1', '#d1dad7', '#93aeb3', '#6e8e9d'];
const GOLD = ['#fffdf1', '#f4e9d2', '#e2d5c2', '#c7ad91', '#9f8181'];

function drawBird(ctx, frame, options) {
    const { time, pulse } = frame;
    const { x, y, size, roll, yaw, pitch, alpha = 1, palette = ICE, activity = 1 } = options;
    const wingCycle = time * 1.56 + 0.5 * Math.sin(time * 0.37);
    const flap = (0.14 + 0.18 * Math.sin(wingCycle) + 0.055 * pulse) * activity;
    const flex = 0.10 * Math.sin(wingCycle - 0.7) * activity;
    const project = camera(x, y, size, roll, yaw, pitch);
    renderPanels(ctx, birdPanels(flap, flex), project, alpha, palette, 'rgba(243,252,246,0.32)');
}

function foldingSheet(ctx, y, amount, opacity) {
    const open = 1.57 * amount;
    const radiusX = 1.57 * Math.cos(open * 0.77);
    const rise = 1.46 * Math.sin(open);
    const north = [0, 0, -1.6];
    const south = [0, rise * 0.32, 1.6];
    const center = [0, 0.19 * amount, 0];
    const west = [-radiusX, rise, -0.12 * amount];
    const east = [radiusX, rise, 0.12 * amount];
    const panels = [[2, center, west, south], [0, north, west, center], [1, north, center, east], [3, center, south, east]];
    const project = camera(640, y, 119, -0.02 + amount * 0.13, -0.11 - 0.16 * amount, 0.92 - 0.3 * amount);
    renderPanels(ctx, panels, project, opacity, ICE, 'rgba(231,253,255,0.82)');
    const outline = [north, east, south, west].map(project);
    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.strokeStyle = 'rgba(195,244,255,0.39)';
    ctx.lineWidth = 2;
    polygon(ctx, outline);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(4,56,82,0.54)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 5]);
    const points = [north, south, west, east].map(project);
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    ctx.lineTo(points[1].x, points[1].y);
    ctx.moveTo(points[2].x, points[2].y);
    ctx.lineTo(points[3].x, points[3].y);
    ctx.stroke();
    ctx.restore();
}

function renderFold(ctx, frame) {
    const { time, progress, pulse } = frame;
    const lift = smooth(0.25, 0.8, progress);
    const phase = smooth(0.12, 0.58, progress);
    const reveal = smooth(0.25, 0.67, progress);
    const figureY = 397 - 90 * lift + 10 * Math.sin(time * 0.75);

    ctx.fillStyle = gradient(ctx, [[0, '#060f1d'], [0.51, '#19435a'], [1, '#09151f']]);
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    glow(ctx, 639, 359, 500, 'rgba(150,234,255,0.31)', 'rgba(47,154,188,0.14)');

    ctx.strokeStyle = 'rgba(114,183,201,0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let offset = -14; offset <= 14; offset += 1) {
        ctx.moveTo(640 + offset * 28, 104);
        ctx.lineTo(640 + offset * 87, 730);
    }
    for (let index = 0; index < 19; index += 1) {
        const y = 107 + 635 * (index / 18) ** 1.66;
        ctx.moveTo(0, y);
        ctx.lineTo(1280, y);
    }
    ctx.stroke();

    ctx.save();
    ctx.translate(640, 385);
    ctx.rotate(-0.07 + 0.2 * lift);
    ctx.scale(1, 0.49);
    ctx.strokeStyle = 'rgba(158,223,237,0.33)';
    ctx.lineWidth = 1.5;
    for (const radius of [228, 259, 274, 343]) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, TAU);
        ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(179,234,246,0.60)';
    for (let index = 0; index < 112; index += 1) {
        const angle = index / 112 * TAU;
        const outer = index % 7 ? 269 : 279;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * 261, Math.sin(angle) * 261);
        ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
        ctx.stroke();
    }
    ctx.rotate(time * 0.12);
    ctx.strokeStyle = 'rgba(154,227,238,0.82)';
    ctx.lineWidth = 3;
    for (const angle of [0.4, 2.49, 4.58]) {
        ctx.beginPath();
        ctx.arc(0, 0, 343, angle, angle + 0.17 + 0.10 * pulse);
        ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(186,225,237,0.36)';
    for (const [x, y] of [[252, 197], [1028, 197], [316, 573], [964, 573], [640, 169], [640, 598]]) {
        star(ctx, x, y, 8);
    }
    ctx.strokeStyle = 'rgba(177,222,234,0.19)';
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(252, 197);
    ctx.lineTo(1028, 197);
    ctx.lineTo(964, 573);
    ctx.lineTo(316, 573);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    foldingSheet(ctx, figureY, phase, 1 - reveal);
    drawBird(ctx, frame, {
        x: 640, y: figureY, size: 118, roll: -0.07 + 0.15 * lift, yaw: -0.11 - 0.23 * lift,
        pitch: 0.6, alpha: reveal, activity: lift,
    });
    vignette(ctx, 0.7);
}

function cloud(ctx, x, y, width, height, variant) {
    const peak = variant;
    ctx.beginPath();
    ctx.moveTo(x - width, y + height * 0.28);
    ctx.bezierCurveTo(x - width * 0.81, y - height * 0.33, x - width * 0.53, y - height * 0.24, x - width * 0.41, y - height * 0.41);
    ctx.bezierCurveTo(x - width * 0.17, y - height * (1.02 + peak * 0.47), x + width * 0.04, y - height * (0.64 + peak * 0.37), x + width * 0.14, y - height * 0.45);
    ctx.bezierCurveTo(x + width * 0.40, y - height * (0.77 - peak * 0.39), x + width * 0.56, y - height * 0.48, x + width, y + height * 0.22);
    ctx.bezierCurveTo(x + width * 0.70, y + height * 0.39, x + width * 0.37, y + height * 0.49, x + width * 0.03, y + height * 0.45);
    ctx.bezierCurveTo(x - width * 0.22, y + height * 0.53, x - width * 0.54, y + height * 0.42, x - width, y + height * 0.28);
    ctx.closePath();
}

function cloudBanks(ctx, time, horizonX, horizonY, mode) {
    const daylight = mode === 'flight';
    const colors = daylight
        ? ['rgba(89,145,164,0.43)', 'rgba(100,164,180,0.47)', 'rgba(163,201,200,0.57)', 'rgba(230,218,193,0.63)']
        : ['rgba(18,45,67,0.80)', 'rgba(19,47,68,0.75)', 'rgba(26,58,79,0.67)', 'rgba(49,80,99,0.62)'];
    ctx.save();
    for (let layer = 0; layer < 4; layer += 1) {
        const extent = 152 + layer * 157;
        const width = 65 + layer * 58;
        ctx.fillStyle = colors[layer];
        for (let index = 0; index < 8; index += 1) {
            const item = CLOUDS[layer * 8 + index];
            const side = index % 2 === 0 ? 1 : -1;
            const vertical = index % 4 < 2 ? 1 : -1;
            const drift = 22 * Math.sin(time * (0.07 + layer * 0.026) + 13 * item.x);
            const x = horizonX + side * (extent + item.x * 115 + drift);
            const y = horizonY + vertical * (18 + layer * 75 + item.y * 145) + time % 250 * 0.24;
            const size = width * (0.78 + item.mass * 0.86);
            const height = (24 + layer * 34) * (0.6 + item.height * 1.2);
            cloud(ctx, x, y, size, height, item.form);
            ctx.fill();
            if (daylight) {
                ctx.save();
                ctx.clip();
                const color = ctx.createLinearGradient(x, y - height, x + 3, y + height * 0.5);
                color.addColorStop(0, 'rgba(255,241,213,0.88)');
                color.addColorStop(0.49, 'rgba(248,219,197,0.35)');
                color.addColorStop(1, 'rgba(248,219,197,0)');
                ctx.fillStyle = color;
                ctx.fillRect(x - size, y - height * 1.3, size * 2, height * 1.9);
                ctx.restore();
            }
        }
    }
    ctx.restore();
}

function perspectiveWeather(ctx, frame, centerX, centerY, daylight) {
    const { time, pulse } = frame;
    ctx.save();
    ctx.lineCap = 'round';
    for (let group = 0; group < 4; group += 1) {
        ctx.beginPath();
        for (let index = group; index < PARTICLES.length; index += 4) {
            const point = PARTICLES[index];
            const distance = fract(point.depth + time * (daylight ? 0.14 : 0.48) * (0.72 + 0.5 * point.speed));
            const radius = 15 + 854 * distance ** 2.75;
            const x = centerX + Math.cos(point.angle) * radius * (0.62 + point.reach);
            const y = centerY + Math.sin(point.angle) * radius * 0.82 - (daylight ? 0 : 24 * distance);
            const trail = (daylight ? 7 : 35) * distance ** 2 * (0.45 + point.size);
            ctx.moveTo(x, y);
            ctx.lineTo(
                x - trail * Math.cos(point.angle) * (0.8 + point.reach) + distance * (daylight ? 0 : 5),
                y - trail * Math.sin(point.angle) * (daylight ? 0.55 : 0.72) - distance * (daylight ? 0 : 15),
            );
        }
        ctx.strokeStyle = daylight
            ? `rgba(254,246,214,${0.18 + 0.09 * group + 0.14 * pulse})`
            : `rgba(166,217,238,${0.24 + 0.12 * group + 0.10 * pulse})`;
        ctx.lineWidth = daylight ? 0.65 + 0.22 * group : 0.65 + 0.37 * group;
        ctx.stroke();
    }
    ctx.restore();
}

function arcs(ctx, time, pulse, x, y, daylight) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.22);
    ctx.scale(1, 0.58);
    for (let index = 0; index < 9; index += 1) {
        const distance = fract(index / 9 + time * (daylight ? 0.073 : 0.17));
        const radius = 26 + distance ** 2 * 956;
        const angle = index * 1.87 + time * 0.05;
        const alpha = (1 - distance) * (daylight ? 0.28 : 0.32) * (0.68 + pulse * 0.32);
        ctx.strokeStyle = daylight ? `rgba(248,238,210,${alpha})` : `rgba(169,223,230,${alpha})`;
        ctx.lineWidth = 0.7 + distance * 2.1;
        ctx.beginPath();
        ctx.arc(0, 0, radius, angle, angle + 1.15);
        ctx.arc(0, 0, radius, angle + 2.02, angle + 3.55);
        ctx.stroke();
    }
    ctx.restore();
}

function renderStorm(ctx, frame, daylight) {
    const { time, progress, pulse } = frame;
    const centerX = 684 + 115 * Math.sin(time * 0.14 + 1.8);
    const centerY = 347 + 58 * Math.sin(time * 0.23 + 0.8);
    const build = smooth(0.08, 0.72, progress);

    ctx.fillStyle = daylight
        ? gradient(ctx, [[0, '#1a678c'], [0.33, '#57afc1'], [0.54, '#bce2cf'], [0.76, '#76b5b9'], [1, '#244e72']])
        : gradient(ctx, [[0, '#080c1b'], [0.44, '#1c3e58'], [0.53, '#1a3952'], [1, '#080d1e']]);
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const core = daylight ? 'rgba(255,237,184,0.91)' : `rgba(172,226,238,${0.2 + 0.14 * pulse + 0.13 * build})`;
    const halo = daylight ? 'rgba(248,241,209,0.49)' : 'rgba(75,145,180,0.20)';
    glow(ctx, centerX, centerY, daylight ? 460 : 390, core, halo);
    cloudBanks(ctx, time * (daylight ? 0.73 : 1.2), centerX, centerY, daylight ? 'flight' : 'rise');
    arcs(ctx, time, pulse, centerX, centerY, daylight);
    perspectiveWeather(ctx, frame, centerX, centerY, daylight);

    const wide = daylight ? 83 : 116;
    const x = (daylight ? 610 : 560) + Math.sin(time * 0.34) * wide + build * 79;
    const y = (daylight ? 380 : 431) - build * (daylight ? 56 : 147) + 23 * Math.cos(time * 0.48);
    const size = daylight ? (105 + 22 * Math.sin(time * 0.15)) : (80 + 62 * build);
    ctx.save();
    ctx.globalAlpha = daylight ? 0.7 : 0.55;
    glow(ctx, x + 6, y, size * 2.6, daylight ? 'rgba(232,243,204,0.40)' : 'rgba(129,203,222,0.28)', 'rgba(141,242,248,0.05)');
    ctx.restore();
    drawBird(ctx, frame, {
        x, y, size, roll: -0.13 + 0.23 * Math.sin(time * 0.32) + (daylight ? -0.12 : 0.04) * build,
        yaw: 0.12 + (daylight ? 0.39 : 0.63) * Math.sin(time * 0.19 + 0.8), pitch: daylight ? 0.64 : 0.48,
        palette: daylight ? DAWN : ICE, activity: daylight ? 0.55 : 1.06,
    });

    vignette(ctx, daylight ? 0.38 : 0.73);
}

function renderRelease(ctx, frame) {
    const { time, progress, pulse } = frame;
    const flight = smooth(0.02, 0.93, progress);
    const sunX = 751 + 42 * Math.sin(time * 0.06);
    const sunY = 329 - 64 * flight;
    ctx.fillStyle = gradient(ctx, [[0, '#344d69'], [0.35, '#a99e9b'], [0.55, '#f2cf98'], [0.66, '#c5b09a'], [1, '#344e68']]);
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    glow(ctx, sunX, sunY + 20, 490, 'rgba(255,242,194,0.93)', 'rgba(248,213,155,0.43)');
    ctx.fillStyle = 'rgba(255,245,208,0.73)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 53 - flight * 8, 0, TAU);
    ctx.fill();

    for (let index = 0; index < CLOUDS.length; index += 1) {
        const item = CLOUDS[index];
        const x = item.x * 1430 - 75 + Math.sin(time * 0.16 + index * 0.16) * 38;
        const y = 140 + item.y * 396;
        const width = (38 + item.mass * 201) * (1.1 + item.depth * 0.44);
        const height = (7 + item.height * 43) * (0.44 + item.depth * 0.59);
        ctx.fillStyle = index < 11 ? 'rgba(229,191,152,0.32)' : 'rgba(244,225,194,0.24)';
        cloud(ctx, x, y, width, height, item.form);
        ctx.fill();
    }

    ctx.save();
    ctx.translate(sunX + 39, 518);
    ctx.scale(1, 0.145);
    for (let index = 0; index < 13; index += 1) {
        const age = fract(index / 13 + time * 0.095);
        const alpha = Math.sin(age * Math.PI) * 0.29;
        ctx.strokeStyle = `rgba(254,232,177,${alpha})`;
        ctx.lineWidth = 1 + age * 4;
        ctx.beginPath();
        ctx.arc(0, 0, 18 + 850 * age, 0.08, 2.95);
        ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(255,241,207,0.59)';
    ctx.strokeStyle = 'rgba(255,240,212,0.55)';
    ctx.lineWidth = 0.8;
    for (let index = 0; index < 64; index += 1) {
        const point = PARTICLES[index];
        const x = WIDTH * fract(point.reach + 0.018 * time * point.speed);
        const y = HEIGHT * fract(point.depth - time * 0.014 * (0.3 + point.size));
        const flicker = 0.5 + 0.5 * Math.sin(time * 1.2 + point.angle * 8);
        const radius = (0.6 + 1.5 * point.size) * flicker;
        if (index % 9 === 0) star(ctx, x, y, radius * 3.5);
        else ctx.fillRect(x, y, radius, radius);
    }

    const birdX = 461 + 270 * flight + 34 * Math.sin(time * 0.31);
    const birdY = 442 - 191 * flight + 12 * Math.sin(time * 0.92);
    drawBird(ctx, frame, {
        x: birdX, y: birdY, size: 87 - 65 * flight, roll: -0.11 + 0.19 * Math.sin(time * 0.31),
        yaw: -0.44 + 0.32 * Math.sin(time * 0.15), pitch: 0.48, palette: GOLD, activity: 0.48 + 0.11 * pulse,
    });
    vignette(ctx, 0.49);
}

export function drawFlight(ctx, frame) {
    const sample = {
        ...frame,
        time: Number.isFinite(frame.time) ? frame.time : 0,
        progress: Number.isFinite(frame.progress) ? clamp(frame.progress) : 0,
        pulse: Number.isFinite(frame.pulse) ? clamp(frame.pulse) : 0,
    };
    ctx.save();
    if (sample.mode === 'fold') renderFold(ctx, sample);
    else if (sample.mode === 'release') renderRelease(ctx, sample);
    else renderStorm(ctx, sample, sample.mode === 'flight');
    ctx.restore();
}
