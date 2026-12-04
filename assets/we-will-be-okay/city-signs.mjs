// City life: signs. See city-life.mjs for the layer contract.
// Original shop signs, tategaki neon, lightboxes, LED screens and marquees on the street faces of the busier blocks.
// One canvas atlas and three instanced draws (sign faces, their box frames, and light spill on the walls).
// Every animation is a function of frame.time.
// All names and adverts are made up for the film: no real shops, brands or logos.
import * as THREE from './vendor/three.module.min.mjs';

const FONT = '"Yu Gothic", YuGothic, "Hiragino Sans", "Noto Sans JP", Meiryo, "MS Gothic", sans-serif';

// Modes (signLook.x): 0 neon, 1 lightbox, 2 tategaki neon lighting top to bottom, 3 LED slideshow, 4 LED marquee,
// 5 unlit steel lattice.
const NEON = 0, BOX = 1, REVEAL = 2, LED = 3, MARQUEE = 4, STEEL = 5;
// Emission per kind, in linear light before the ACES curve.
const GAIN = { [NEON]: 2.6, [BOX]: 1.05, [REVEAL]: 2.6, [LED]: 1.9, [MARQUEE]: 2.3, [STEEL]: 1 };
// Per shot: [emission, wall spill, daylight]. Full glow only in the rain (tokyoHigh); in the hazy sun of tokyoLow and
// the sunny splits the tubes go dark to coloured glass, screens drop to about a third and lightboxes read as print.
const SHOT_GAIN = { tokyoHigh: [1.15, 1.4, 0], tokyoLow: [1, 0, 1], riverSun: [1, 0, 1], roofsSun: [1, 0, 1] };

// [text, style, glow or lightbox colour, text colour]
// Tenants' tategaki signs, stacked one per floor down the building corners.
const BLADES = [
  ['雨宿り', 'neon', '#ffb347'], ['喫茶夕凪', 'box', '#ffffff', '#c62828'], ['ほしぞら書店', 'box', '#ffffff', '#111111'],
  ['焼鳥 灯', 'neon', '#ffb347'], ['カラオケ', 'box', '#ffe14d', '#111111'], ['片割れ酒場', 'box', '#ffffff', '#c62828'],
  ['らーめん晴', 'box', '#d8312c', '#ffffff'], ['銭湯ゆらぎ', 'neon', '#7dff9e'], ['夜明け食堂', 'box', '#ffffff', '#111111'],
  ['麻雀', 'box', '#1f7a3f', '#ffffff'], ['しずく', 'neon', '#ff4b4b'], ['整骨院', 'box', '#ffffff', '#167a3a'],
  ['ホテル雨音', 'neon', '#6fb7ff'], ['スナック夜風', 'box', '#ffe14d', '#c62828'], ['そば虹', 'box', '#f7efe0', '#222222'],
  ['傘と珈琲', 'neon', '#ffd36b'],
];
// Paper lanterns hung in pairs at the shop fronts: [text, paper, ink]
const LANTERNS = [
  ['焼鳥', '#d32f2f', '#111111'], ['酒', '#d32f2f', '#111111'], ['おでん', '#d32f2f', '#111111'], ['', '#d32f2f'],
  ['祭', '#c62828', '#111111'], ['居酒屋', '#d32f2f', '#111111'], ['らーめん', '#d32f2f', '#111111'], ['', '#e53935'],
  ['そば', '#ffffff', '#c62828'], ['うどん', '#ffffff', '#111111'], ['串', '#d32f2f', '#111111'], ['', '#c62828'],
  ['やきとり', '#d32f2f', '#111111'], ['酒', '#ffffff', '#c62828'], ['もつ', '#d32f2f', '#111111'], ['', '#d32f2f'],
];
// [style, name, sub-line, colours]
const PANELS = [
  ['box', '夜明け食堂', '定食・おでん', '#fff6e0', '#b3261e'], ['neon', 'BAR しずく', '', '#ff8a3d'],
  ['ad', '雨のち晴れ', '新しい朝へ', '#1d4f91', '#ffb36b'], ['box', 'ほしぞら書店', '本・文具', '#1d3f8a', '#ffffff'],
  ['neon', 'カラオケ 雲の上', '', '#4fe3ff'], ['box', 'きっと大丈夫', '雨のち晴れ', '#ffffff', '#c62828'],
  ['box', 'コインランドリー', '24時間', '#ffffff', '#0b6fb3'], ['neon', '焼鳥 灯', '', '#ffb347'],
  ['box', 'ドラッグ ひかり', 'くすり・日用品', '#ffe14d', '#c62828'], ['ad', '期間限定', '夕凪ソーダ', '#00a3a3', '#e9ff8a'],
  ['neon', 'HOTEL 雨音', '', '#6fb7ff'], ['box', 'らーめん 晴', '醤油・味噌', '#d8312c', '#ffffff'],
  ['ad', '新発売', 'ほうじ茶ラテ', '#5b3a29', '#f3d9a4'], ['box', '不動産 ひだまり', '賃貸・売買', '#e8f5e9', '#1b5e20'],
  ['neon', 'GAME 星屑', '', '#7dff9e'], ['box', '英会話 そら', '', '#ffffff', '#ef6c00'],
  ['box', '夏まつり', '花火大会', '#ffe14d', '#111111'], ['box', '歯科クリニック', '', '#e3f2fd', '#0d47a1'],
  ['neon', '居酒屋 しずく', '', '#ff4b4b'], ['box', '喫茶 夕凪', '珈琲・ケーキ', '#3e2723', '#ffcc80'],
  ['ad', '流れ星', '観測会 今夜', '#0b1440', '#7fd6ff'], ['box', '整骨院', '', '#ffffff', '#2e7d32'],
  ['neon', '麻雀', '', '#7dff9e'], ['box', '花屋 こもれび', '', '#ffffff', '#2e7d32'],
  ['ad', '大売出し', '全品 半額', '#d50000', '#ffea00'], ['box', 'ホテル 雨宿り', '', '#263238', '#ffd54f'],
  ['neon', '傘と珈琲', '', '#ffd36b'], ['box', '銭湯 ゆらぎ', 'ゆ', '#0277bd', '#ffffff'],
  ['ad', '片割れ時', '上映中', '#1b3a2b', '#ffd36b'], ['box', 'クリーニング', '', '#ffffff', '#111111'],
  ['neon', 'SNACK 夜風', '', '#ff8a65'], ['box', '中華 青龍', '', '#b71c1c', '#ffd54f'],
];
// Four screens of four frames each: [background top, background bottom, accent, motif, title, sub-line]
const SCREENS = [
  [['#2f7fd1', '#ffd19a', '#fff1b8', 'sun', '雨のち晴れ', '明日 18°'], ['#0e2a4a', '#1f6aa5', '#9be7ff', 'rain', '降水確率 30%', '傘をお忘れなく'],
   ['#ffffff', '#f2f2f2', '#d32f2f', 'rings', 'きっと大丈夫', ''], ['#0d1b2a', '#1b263b', '#ffb347', 'bursts', '夏まつり', '花火大会']],
  [['#00a3a3', '#073b4c', '#e9ff8a', 'can', '夕凪ソーダ', '新発売'], ['#ff6f3c', '#ffd23f', '#ffffff', 'wave', '新しい朝', ''],
   ['#0b1440', '#2b4c9a', '#7fd6ff', 'comet', '流れ星', '観測会 今夜'], ['#d50000', '#ff6d00', '#ffea00', 'stripes', '大売出し', '全品 半額']],
  [['#5b3a29', '#c58b5a', '#f3d9a4', 'cup', 'ほうじ茶ラテ', '期間限定'], ['#1b5e20', '#66bb6a', '#f1ffe0', 'blocks', 'こもれび公園', '朝市 日曜'],
   ['#263238', '#546e7a', '#ffd54f', 'rain', '傘 お貸しします', '駅前案内所'], ['#ffe14d', '#ffc107', '#111111', 'rings', 'WE WILL BE OKAY', '']],
  [['#4fc3f7', '#e1f5fe', '#ffb300', 'sun', '本日 晴れ', '最高 21°'], ['#1b5e20', '#2e7d32', '#fff59d', 'blocks', 'ライブ 今夜', '雲の上ホール'],
   ['#004d40', '#26a69a', '#e0f2f1', 'wave', '雨音ホテル', '一泊 素泊まり'], ['#212121', '#ff3d00', '#ffd180', 'bursts', '新作 公開', '片割れ時']],
];
// Shop fascias over the ground floor: [name, lightbox colour, text colour]
const FASCIAS = [
  ['コインランドリー', '#ffffff', '#0b6fb3'], ['くすり ひかり', '#ffe14d', '#c62828'], ['ベーカリー 朝日', '#fff3e0', '#e65100'],
  ['カフェ 夕凪', '#3e2723', '#ffcc80'], ['居酒屋 しずく', '#1a1a1a', '#ff8a80'], ['花屋 こもれび', '#ffffff', '#2e7d32'],
  ['メガネの雨音', '#e3f2fd', '#0d47a1'], ['弁当 ひなた', '#fff8e1', '#bf360c'], ['クリーニング', '#ffffff', '#c62828'],
  ['書店 ほしぞら', '#1d3f8a', '#ffffff'], ['中華 青龍', '#b71c1c', '#ffd54f'], ['そば 虹', '#f7efe0', '#222222'],
  ['不動産 ひだまり', '#e8f5e9', '#1b5e20'], ['ゲーム 星屑', '#ffe14d', '#111111'], ['焼肉 炎', '#212121', '#ff7043'],
  ['美容室 そよ風', '#ffffff', '#00897b'],
];
const MARQUEES = [
  ['本日も営業中 ・ 雨の日は傘をお貸しします ・ ', '#ffb347'],
  ['明日の天気 雨のち晴れ ・ 降水確率 30% ・ 最高気温 21℃ ・ ', '#7dff9e'],
  ['新しい朝が来る ・ きっと大丈夫 ・ WE WILL BE OKAY ・ ', '#ff4b4b'],
  ['夏まつり 花火大会 開催 ・ 流れ星観測会 今夜 ・ ', '#4fe3ff'],
];

// Atlas layout in 2048 units: [x, y, width, height]
const BLADE_CELL = i => [i * 128, 0, 128, 640];
const LANTERN_CELL = i => [i * 64, 640, 64, 128];
const LATTICE_CELL = [1024, 640, 1024, 128];
const PANEL_CELL = i => [(i % 8) * 256, 768 + (i >> 3) * 128, 256, 128];
const SCREEN_CELL = s => [(s % 2) * 1024, 1280 + (s >> 1) * 144, 256, 144];
const FASCIA_CELL = i => [(i % 4) * 512, 1568 + (i >> 2) * 64, 512, 64];
const MARQUEE_CELL = i => [0, 1824 + i * 56, 2048, 56];

const pale = hex => { const v = parseInt(hex.slice(1, 7), 16); return ((v >> 16) * .3 + ((v >> 8) & 255) * .59 + (v & 255) * .11) / 255 > .6; };

function fit(pen, text, size, width, weight = 800) {
  pen.font = `${weight} ${size}px ${FONT}`;
  const measured = pen.measureText(text).width;
  if (measured > width) pen.font = `${weight} ${Math.floor(size * width / measured)}px ${FONT}`;
}

function neon(pen, text, x, y, size, colour) {
  pen.shadowColor = colour;
  pen.shadowBlur = size * .5;
  pen.fillStyle = colour;
  pen.fillText(text, x, y);
  pen.shadowBlur = size * .15;
  pen.fillText(text, x, y);
  pen.shadowBlur = 0;
  pen.globalAlpha = .55;
  pen.fillStyle = '#ffffff'; // the hot core of the tube
  pen.fillText(text, x, y);
  pen.globalAlpha = 1;
}

function board(pen, x, y, w, h, fill, edge) {
  pen.fillStyle = fill;
  pen.fillRect(x + 3, y + 3, w - 6, h - 6);
  if (!edge) return;
  pen.strokeStyle = edge;
  pen.lineWidth = 3;
  pen.strokeRect(x + 6, y + 6, w - 12, h - 12);
}

function blade(pen, [text, style, colour, ink], [x, y, w, h]) {
  const glyphs = [...text];
  const size = Math.min(92, (h - 60) / glyphs.length / 1.06);
  board(pen, x, y, w, h, style === 'neon' ? '#11141b' : colour, style === 'neon' ? colour + '88' : '#00000055');
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.font = `900 ${size}px ${FONT}`;
  const top = y + (h - glyphs.length * size * 1.06) / 2;
  glyphs.forEach((glyph, i) => {
    if (glyph === ' ') return;
    pen.save();
    pen.translate(x + w / 2, top + (i + .5) * size * 1.06);
    if (glyph === 'ー') pen.rotate(Math.PI / 2); // the long-vowel bar turns in vertical writing
    if (style === 'neon') neon(pen, glyph, 0, 0, size, colour);
    else {
      pen.fillStyle = ink;
      pen.fillText(glyph, 0, 0);
    }
    pen.restore();
  });
}

function advert(pen, x, y, w, h, top, accent, motif, index) {
  const sky = pen.createLinearGradient(x, y, x + w * .4, y + h);
  sky.addColorStop(0, top);
  sky.addColorStop(1, pale(top) ? top : '#0b0d14');
  pen.fillStyle = sky;
  pen.fillRect(x + 2, y + 2, w - 4, h - 4);
  pen.save();
  pen.beginPath();
  pen.rect(x + 2, y + 2, w - 4, h - 4);
  pen.clip();
  pen.fillStyle = accent;
  pen.strokeStyle = accent;
  const cx = x + w * .78, cy = y + h * .5;
  if (motif === 'sun' || motif === 'rings') {
    for (let r = 4; r > 0; r--) {
      pen.globalAlpha = motif === 'sun' ? .18 * (5 - r) : .5;
      pen.lineWidth = h * .04;
      pen.beginPath();
      pen.arc(cx, cy, h * .1 * r, 0, Math.PI * 2);
      motif === 'sun' ? pen.fill() : pen.stroke();
    }
  } else if (motif === 'rain') {
    pen.globalAlpha = .55;
    pen.lineWidth = h * .015;
    for (let i = 0; i < 24; i++) {
      const px = x + ((i * 53 + index * 17) % w), py = y + ((i * 37) % h);
      pen.beginPath();
      pen.moveTo(px, py);
      pen.lineTo(px - h * .04, py + h * .16);
      pen.stroke();
    }
  } else if (motif === 'bursts') {
    pen.lineWidth = h * .012;
    for (const [bx, by, br] of [[.72, .35, .28], [.9, .62, .2], [.6, .7, .16]]) {
      for (let a = 0; a < 16; a++) {
        const angle = a / 16 * Math.PI * 2;
        pen.globalAlpha = .8;
        pen.beginPath();
        pen.moveTo(x + w * bx + Math.cos(angle) * h * br * .3, y + h * by + Math.sin(angle) * h * br * .3);
        pen.lineTo(x + w * bx + Math.cos(angle) * h * br, y + h * by + Math.sin(angle) * h * br);
        pen.stroke();
      }
    }
  } else if (motif === 'wave') {
    pen.globalAlpha = .45;
    for (let k = 0; k < 3; k++) {
      pen.beginPath();
      pen.moveTo(x, y + h);
      for (let i = 0; i <= 20; i++) pen.lineTo(x + w * i / 20, y + h * (.62 + k * .12) + Math.sin(i * .7 + k * 1.9) * h * .06);
      pen.lineTo(x + w, y + h);
      pen.fill();
    }
  } else if (motif === 'stripes') {
    pen.globalAlpha = .35;
    for (let i = -4; i < 12; i++) {
      pen.beginPath();
      pen.moveTo(x + i * w / 8, y + h);
      pen.lineTo(x + i * w / 8 + h, y);
      pen.lineTo(x + i * w / 8 + h + w / 16, y);
      pen.lineTo(x + i * w / 8 + w / 16, y + h);
      pen.fill();
    }
  } else if (motif === 'comet') {
    const tail = pen.createLinearGradient(x + w * .35, y + h * .15, cx, cy);
    tail.addColorStop(0, accent + '00');
    tail.addColorStop(1, accent);
    pen.strokeStyle = tail;
    pen.lineWidth = h * .05;
    pen.beginPath();
    pen.moveTo(x + w * .35, y + h * .15);
    pen.lineTo(cx, cy);
    pen.stroke();
    pen.beginPath();
    pen.arc(cx, cy, h * .06, 0, Math.PI * 2);
    pen.fill();
  } else if (motif === 'can' || motif === 'cup') {
    // An unbranded drink, drawn from primitives.
    pen.globalAlpha = .9;
    const bw = h * (motif === 'can' ? .26 : .34), bh = h * (motif === 'can' ? .62 : .46);
    pen.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
    pen.fillStyle = '#ffffff';
    pen.globalAlpha = .7;
    pen.fillRect(cx - bw / 2, cy - bh * .1, bw, bh * .16);
  } else if (motif === 'blocks') {
    for (let i = 0; i < 6; i++) {
      pen.globalAlpha = .25 + .1 * (i % 3);
      pen.fillRect(x + w * (.5 + (i % 3) * .16), y + h * (.12 + (i >> 1) * .14), w * .13, h * .55);
    }
  }
  pen.restore();
}

function caption(pen, title, sub, x, y, w, h, ink, glow) {
  pen.textAlign = 'left';
  pen.textBaseline = 'middle';
  fit(pen, title, h * .34, w * .62, 900);
  pen.shadowColor = glow;
  pen.shadowBlur = h * .08;
  pen.fillStyle = ink;
  pen.fillText(title, x + w * .07, y + h * (sub ? .4 : .5));
  pen.shadowBlur = 0;
  if (sub) {
    fit(pen, sub, h * .17, w * .6, 700);
    pen.fillText(sub, x + w * .07, y + h * .72);
  }
}

function panel(pen, [style, name, sub, colour, ink], [x, y, w, h], index) {
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  if (style === 'neon') {
    board(pen, x, y, w, h, '#10131a', colour + '66');
    fit(pen, name, h * .46, w * .84, 900);
    neon(pen, name, x + w / 2, y + h * .52, h * .46, colour);
  } else if (style === 'box') {
    board(pen, x, y, w, h, colour, '#00000040');
    pen.fillStyle = ink;
    fit(pen, name, h * (sub ? .4 : .48), w * .86, 900);
    pen.fillText(name, x + w / 2, y + h * (sub ? .4 : .52));
    if (sub) {
      fit(pen, sub, h * .2, w * .8, 700);
      pen.fillText(sub, x + w / 2, y + h * .76);
    }
  } else {
    advert(pen, x, y, w, h, colour, ink, ['sun', 'rings', 'wave', 'bursts', 'comet', 'stripes'][index % 6], index);
    caption(pen, name, sub, x, y, w, h, pale(colour) ? '#b71c1c' : '#ffffff', ink);
  }
}

function screen(pen, [top, bottom, accent, motif, title, sub], [x, y, w, h], index) {
  const sky = pen.createLinearGradient(x, y, x, y + h);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  pen.fillStyle = sky;
  pen.fillRect(x + 2, y + 2, w - 4, h - 4);
  advert(pen, x, y, w, h, top, accent, motif, index);
  // Let the bottom colour back in under the motif so the frames don't all read dark.
  pen.globalAlpha = .4;
  pen.fillStyle = bottom;
  pen.fillRect(x + 2, y + h * .7, w - 4, h * .3 - 2);
  pen.globalAlpha = 1;
  caption(pen, title, sub, x, y, w, h, pale(top) ? accent : '#ffffff', pale(top) ? '#00000000' : accent);
}

function fascia(pen, [name, colour, ink], [x, y, w, h]) {
  board(pen, x, y, w, h, colour, '#00000033');
  pen.fillStyle = ink;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  fit(pen, name, h * .62, w * .8, 900);
  pen.fillText(name, x + w / 2, y + h * .54);
  for (const side of [-1, 1]) {
    pen.beginPath();
    pen.arc(x + w / 2 + side * w * .44, y + h / 2, h * .12, 0, Math.PI * 2);
    pen.fill();
  }
}

function marquee(pen, [text, colour], [x, y, w, h]) {
  pen.fillStyle = '#07080c';
  pen.fillRect(x, y, w, h);
  pen.font = `900 ${h * .7}px ${FONT}`;
  pen.textAlign = 'left';
  pen.textBaseline = 'middle';
  pen.save();
  // Stretch the message to exactly one strip so the scroll wraps without a seam.
  const measured = pen.measureText(text).width;
  pen.translate(x, y + h * .53);
  pen.scale(w / measured, 1);
  pen.shadowColor = colour;
  pen.shadowBlur = h * .2;
  pen.fillStyle = colour;
  pen.fillText(text, 0, 0);
  pen.restore();
}

function lantern(pen, [text, paper, ink], [x, y, w, h]) {
  const cx = x + w / 2, cy = y + h / 2;
  const body = pen.createRadialGradient(cx - w * .1, cy - h * .08, 2, cx, cy, h * .45);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(.25, paper);
  body.addColorStop(1, '#3a0d0a');
  pen.fillStyle = body;
  pen.beginPath();
  pen.ellipse(cx, cy, w * .44, h * .4, 0, 0, Math.PI * 2);
  pen.fill();
  pen.strokeStyle = '#00000033';
  pen.lineWidth = 1.5;
  for (let k = -3; k <= 3; k++) {
    pen.beginPath();
    pen.ellipse(cx, cy + k * h * .1, w * .44 * Math.sqrt(1 - (k * .25) ** 2), h * .02, 0, 0, Math.PI);
    pen.stroke();
  }
  pen.fillStyle = '#151515';
  pen.fillRect(cx - w * .26, y + h * .06, w * .52, h * .07);
  pen.fillRect(cx - w * .26, y + h * .87, w * .52, h * .07);
  const glyphs = [...text];
  if (!glyphs.length) return;
  const size = Math.min(w * .58, h * .6 / glyphs.length);
  pen.fillStyle = ink;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.font = `900 ${size}px ${FONT}`;
  glyphs.forEach((glyph, i) => pen.fillText(glyph, cx, cy + (i - (glyphs.length - 1) / 2) * size));
}

function lattice(pen, [x, y, w, h]) {
  pen.strokeStyle = '#6b757d';
  pen.lineWidth = 7;
  pen.strokeRect(x + 4, y + 4, w - 8, h - 8);
  pen.lineWidth = 5;
  pen.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = x + 4 + i * (w - 8) / 16, b = a + (w - 8) / 16;
    pen.moveTo(a, y + 4); pen.lineTo(a, y + h - 4);
    pen.moveTo(a, y + 4); pen.lineTo(b, y + h - 4);
    pen.moveTo(b, y + 4); pen.lineTo(a, y + h - 4);
  }
  pen.stroke();
}

function paintAtlas(scale) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048 * scale;
  const pen = canvas.getContext('2d');
  pen.scale(scale, scale);
  pen.fillStyle = '#07080c';
  pen.fillRect(0, 0, 2048, 2048);
  pen.clearRect(0, 640, 2048, 128); // the lanterns and the lattice are cut out (alpha-tested)
  BLADES.forEach((sign, i) => blade(pen, sign, BLADE_CELL(i)));
  LANTERNS.forEach((sign, i) => lantern(pen, sign, LANTERN_CELL(i)));
  lattice(pen, LATTICE_CELL);
  PANELS.forEach((sign, i) => panel(pen, sign, PANEL_CELL(i), i));
  SCREENS.forEach((frames, s) => frames.forEach((frame, f) => {
    const [x, y, w, h] = SCREEN_CELL(s);
    screen(pen, frame, [x + f * w, y, w, h], s * 4 + f);
  }));
  FASCIAS.forEach((sign, i) => fascia(pen, sign, FASCIA_CELL(i)));
  MARQUEES.forEach((sign, i) => marquee(pen, sign, MARQUEE_CELL(i)));
  return canvas;
}

// Integer hash of a facade and a slot, stable across runs.
function rand(x, z, slot) {
  let h = Math.imul(Math.round(x * 4), 0x27d4eb2d) ^ Math.imul(Math.round(z * 4), 0x165667b1) ^ Math.imul(slot + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The street faces of the district's buildings: vertical quads of the concrete mesh that stand on the ground.
function streetFaces(root) {
  let walls;
  root.traverse(obj => {
    if (obj.isMesh && obj.material.name.startsWith('concrete') && !obj.name.startsWith('Floor')
      && (!walls || obj.geometry.attributes.position.count > walls.geometry.attributes.position.count)) walls = obj;
  });
  if (!walls) return [];
  walls.updateWorldMatrix(true, false);
  const position = walls.geometry.attributes.position;
  const index = walls.geometry.index;
  const count = index ? index.count : position.count;
  const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  const faces = new Map();
  for (let i = 0; i < count; i += 3) {
    for (let k = 0; k < 3; k++) corner[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(walls.matrixWorld);
    const [a, b, c] = corner;
    const normal = ab.subVectors(b, a).cross(ac.subVectors(c, a));
    const length = normal.length();
    if (!length || Math.abs(normal.y) > .02 * length) continue;
    const low = Math.min(a.y, b.y, c.y), high = Math.max(a.y, b.y, c.y);
    if (low > .5 || high < 6 || high > 125) continue;
    const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x);
    const z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
    const width = Math.hypot(x1 - x0, z1 - z0);
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    if (width < 7 || Math.abs(x) > 900 || Math.abs(z) > 900) continue;
    // Both triangles of a quad span its whole bounding box.
    const key = [x0, x1, z0, z1, high].map(v => Math.round(v * 4)).join();
    if (faces.has(key)) continue;
    const nx = normal.x / Math.hypot(normal.x, normal.z), nz = normal.z / Math.hypot(normal.x, normal.z);
    // Street faces look out of their 62 x 61 m city block (the alley faces between paired buildings look in).
    const outX = x - Math.round(x / 62) * 62, outZ = z - Math.round(z / 61) * 61;
    if (nx * outX + nz * outZ < 6) continue;
    faces.set(key, { x, z, nx, nz, width, height: high });
  }
  return [...faces.values()];
}

// Busier blocks: the inner wards and the streets along the elevated railway.
function busy({ x, z }) {
  const bx = x, by = -z;
  const rail = bx < 135 ? Math.exp(-(((by + 285 - bx * .47) / 1.1 / 150) ** 2)) : 0;
  const core = 1 - THREE.MathUtils.smoothstep(Math.abs(bx) + Math.abs(by), 280, 900);
  return Math.max(rail, core * .85);
}

function placeSigns(faces) {
  const signs = [], boxes = [], spills = [];
  const up = new THREE.Vector3(0, 1, 0);
  const tint = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
  for (const face of faces) {
    const { x, z, width: W, height: H } = face;
    const r = k => rand(x, z, k);
    if (r(0) > .16 + .6 * busy(face)) continue;
    const n = new THREE.Vector3(face.nx, 0, face.nz), t = new THREE.Vector3(face.nz, 0, -face.nx);
    const flat = new THREE.Matrix4().makeBasis(t, up, n);
    // Perpendicular to the wall, seen from either side along the street.
    const side = new THREE.Matrix4().makeBasis(n, up, t.clone().negate());
    const back = new THREE.Matrix4().makeBasis(n.clone().negate(), up, t);
    const spot = (along, height, out) => new THREE.Vector3(face.x, height, face.z).addScaledVector(t, along).addScaledVector(n, out);
    const sign = (basis, p, w, h, cell, mode, glow, extra = 1) => signs.push({ basis, p, w, h, cell, mode, extra, glow, seed: rand(p.x, p.z, 99) });
    // Light spilling on the wall around a sign, in the rain.
    const spill = (along, height, w, h, mode, glow, k) => spills.push({ basis: flat, p: spot(along, height, .13), w, h, mode, glow: tint(glow, k) });
    // A flat sign in an 18 cm box frame stood off the wall.
    const mounted = (along, height, w, h, cell, mode, glow, extra) => {
      sign(flat, spot(along, height, .3), w, h, cell, mode, glow, extra);
      boxes.push({ basis: flat, p: spot(along, height, .2), size: [w + .12, h + .12, .18] });
      spill(along, height, w, h, mode, glow, mode === BOX ? .08 : .25);
    };
    // A blade sign: faces on both sides of a slim box whose neck reaches back to the wall.
    const blade = (along, height, w, h, i, mode) => {
      const out = .35 + w / 2, glow = BLADES[i][2];
      sign(side, spot(along - .06, height, out), w, h, BLADE_CELL(i), mode, glow);
      sign(back, spot(along + .06, height, out), w, h, BLADE_CELL(i), mode, glow);
      boxes.push({ basis: side, p: spot(along, height, .2 + w / 2), size: [w + .3, h + .08, .11] });
      spill(along, height, .6, h, mode, glow, mode === BOX ? .08 : .25);
    };
    // Shop fascia over the ground floor, sometimes with a pair of red lanterns.
    if (r(1) < .75) {
      const i = Math.floor(r(2) * FASCIAS.length);
      const w = Math.min(W * .82, 6 + r(3) * 9), along = (r(4) - .5) * (W - w) * .8;
      mounted(along, 3.7, w, w / 8, FASCIA_CELL(i), BOX, FASCIAS[i][1]);
      if (r(27) < .2 + .3 * busy(face)) for (const end of [-1, 1]) {
        const l = Math.floor(r(28 + end) * LANTERNS.length), p = spot(along + end * (w / 2 + .45), 2.6, .55);
        sign(flat, p, .5, 1, LANTERN_CELL(l), BOX, '#ff5a3c');
        sign(side, p, .5, 1, LANTERN_CELL(l), BOX, '#ff5a3c');
        spill(along + end * (w / 2 + .45), 2.6, .5, 1, BOX, '#ff5a3c', .3);
      }
    }
    // Tategaki tenant signs stacked one per floor down the corners: the strongest Tokyo cue.
    if (H > 11) for (const end of [-1, 1]) {
      if (r(5 + end) > .3 + .45 * busy(face)) continue;
      const floors = Math.min(7, Math.floor((H - 5.5) / 3.5));
      for (let k = 0; k < floors; k++) {
        const i = Math.floor(r(40 + end * 10 + k) * BLADES.length);
        const mode = BLADES[i][1] === 'neon' ? (r(60 + end * 10 + k) < .5 ? REVEAL : NEON) : BOX;
        blade(end * (W / 2 - .6), 6.6 + k * 3.5, .85, 3.1, i, mode);
      }
    }
    // A lightbox, neon board or poster ad on the upper floors.
    if (H > 13 && r(14) < .55) {
      const i = Math.floor(r(15) * PANELS.length);
      const w = Math.min(W * .7, 5 + r(16) * 7), h = w / 2;
      const low = 6.5 + h / 2, high = Math.max(low, H - 2.5 - h / 2);
      mounted((r(17) - .5) * (W - w) * .7, low + (high - low) * r(18), w, h, PANEL_CELL(i), PANELS[i][0] === 'neon' ? NEON : BOX, PANELS[i][3]);
    }
    // LED screens with a news marquee on the taller buildings of the busy wards.
    if (H > 26 && W > 13 && r(19) < .2 + .35 * busy(face)) {
      const s = Math.floor(r(20) * SCREENS.length);
      const w = Math.min(W * .8, 11 + r(21) * 9), h = w * 144 / 256;
      const height = THREE.MathUtils.clamp(H * .6, 9 + h / 2, H - 2.5 - h / 2);
      mounted(0, height, w, h, SCREEN_CELL(s), LED, SCREENS[s][0][1], 4);
      const m = Math.floor(r(22) * MARQUEES.length), mh = w * .07;
      mounted(0, height - h / 2 - mh, w, mh, MARQUEE_CELL(m), MARQUEE, MARQUEES[m][1], (w / mh) / (2048 / 56));
    }
    // A billboard on a steel lattice on the roof of the mid-rise blocks, leaning back to face the street and the sky.
    if (H > 8 && H < 45 && r(23) < .08 + .22 * busy(face)) {
      const i = Math.floor(r(24) * PANELS.length);
      const w = Math.min(W * .85, 10 + r(25) * 8), h = w / 2, lift = 2.5 + r(26) * 1.5;
      const along = (r(31) - .5) * (W - w) * .5, roof = H + Math.min(2, H * .09), c = Math.cos(.38), s = Math.sin(.38);
      const facing = new THREE.Vector3().copy(n).multiplyScalar(c).addScaledVector(up, s);
      const lean = new THREE.Matrix4().makeBasis(t, new THREE.Vector3().copy(up).multiplyScalar(c).addScaledVector(n, -s), facing);
      const p = spot(along, roof + lift + h / 2 * c, -2 - h / 2 * s);
      sign(lean, p, w, h, PANEL_CELL(i), PANELS[i][0] === 'neon' ? NEON : BOX, PANELS[i][3]);
      boxes.push({ basis: lean, p: p.clone().addScaledVector(facing, -.1), size: [w + .2, h + .2, .18] });
      sign(flat, spot(along, roof + lift / 2, -2), w, lift, LATTICE_CELL, STEEL, '#000000');
      sign(flat, spot(along, roof + (lift + h * c) / 2, -2.15 - h * s), w, lift + h * c, LATTICE_CELL, STEEL, '#000000');
    }
  }
  return { signs, boxes, spills };
}

const SHARED = `
uniform float signTime; uniform float signMotion; uniform float signGain; uniform float haloGain; uniform float signDay;
varying vec2 vPlane; varying vec3 vWorld;
float signHash(float n) { return fract(sin(n) * 43758.5453); }
float signHum(float mode, float seed) {
  float t = signTime + seed * 61.;
  // A few tubes and lightboxes are failing: every few seconds they stutter for a moment.
  float faulty = step(.84, signHash(seed * 91.7)) * step(mode, 2.5);
  float burst = step(fract(t / (4. + 5. * signHash(seed * 13.1))), .08);
  float stutter = step(.5, signHash(floor(t * 15.) + seed * 57.));
  float hum = (1. - faulty * burst * (1. - stutter) * .82) * (1. + .025 * sin(t * 47. + seed * 31.));
  return mix(1., hum, signMotion);
}
float signVeil() {
  float veil = 0.;
  #if defined(USE_FOG) && defined(FOG_EXP2)
    // The district's aerial haze (district-grade.mjs).
    float layer = exp(-max(vWorld.y, 0.) / 64.);
    float depth = vFogDepth * fogDensity;
    veil = 1. - exp(-depth * (.03 + .09 * layer) - depth * depth * .9);
  #endif
  return veil;
}
`;

function vertex(shader, attributes) {
  shader.vertexShader = attributes + 'varying vec2 vPlane; varying vec3 vWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', `
    #include <project_vertex>
    vPlane = uv;
    vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`);
}

function faceMaterial(uniforms) {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  material.customProgramCacheKey = () => 'city-signs-face';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    vertex(shader, 'attribute vec4 signCell; attribute vec4 signLook;\nvarying vec4 vCell; varying vec4 vLook;\n');
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvCell = signCell; vLook = signLook;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform sampler2D signAtlas; varying vec4 vCell; varying vec4 vLook;\n' + SHARED + 'void main() {')
      .replace('#include <map_fragment>', `
        vec2 uv = vPlane;
        if (!gl_FrontFacing) uv.x = 1. - uv.x; // blade signs read the right way round from both sides
        float mode = vLook.x, seed = vLook.y;
        float steel = step(4.5, mode);
        float marquee = step(3.5, mode) * (1. - steel);
        float led = step(2.5, mode) * (1. - step(3.5, mode));
        float reveal = step(1.5, mode) * (1. - step(2.5, mode));
        // LED slideshow: a new frame every 4.5 s, wiping in from the left.
        float slide = (signTime * signMotion + seed * 40.) / 4.5;
        float wipe = mix(1., smoothstep(0., .13, fract(slide)), signMotion);
        float shown = mod(floor(slide) - step(wipe, uv.x), max(vLook.z, 1.));
        // Marquee: a window of the looping strip slides left.
        vec2 raw = vec2(uv.x * mix(1., vLook.z, marquee) + marquee * (signTime * signMotion * .035 + seed), uv.y);
        vec2 even = vCell.xy + raw * vCell.zw;
        vec2 at = vCell.xy + vec2(mix(raw.x, fract(raw.x), marquee) + led * shown, raw.y) * vCell.zw;
        vec4 texel = textureGrad(signAtlas, at, dFdx(even), dFdy(even));
        if (texel.a < .5) discard; // lantern and lattice cut-outs
        vec3 light = texel.rgb;
        // LED pitch: visible dots up close, an even glow at a distance.
        vec2 grid = mix(vec2(raw.x * 440., uv.y * 12.), uv * vec2(160., 90.), led);
        vec2 cell = abs(fract(grid) - .5);
        float dots = mix(.4 + .85 * (1. - smoothstep(.2, .42, max(cell.x, cell.y))), 1., smoothstep(.35, .9, length(fwidth(grid))));
        light *= mix(1., dots, led + marquee);
        // Tategaki neon lights character by character from the top, holds, blinks twice, and repeats.
        float p = mix(3., mod(signTime + seed * 23., 7.), signMotion);
        float on = step(1. - uv.y, p / 1.6) * (1. - step(5.2, p) * step(p, 5.9) * step(.5, fract(p * 3.)));
        light *= mix(1., mix(.12, 1., mix(on, 1., signDay)), reveal);
        // Daylight: tubes go dark to coloured glass, screens drop to about a third and lose colour, lightboxes read as print.
        float tube = step(mode, .5) + reveal;
        float day = mix(1., mix(mix(.55, .35, led + marquee), .14, tube), signDay);
        light = mix(light, vec3(dot(light, vec3(.3, .59, .11))), .45 * signDay * (led + marquee));
        diffuseColor.rgb = steel > .5 ? light * mix(.3, .55, signDay) : light * vLook.w * signGain * day * signHum(mode, seed);`)
      .replace('#include <fog_fragment>', `
        // The same haze as the walls: far signs dim and lose their colour.
        float veil = signVeil();
        gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(.3, .59, .11))), veil * .6), fogColor, veil);`);
  };
  return material;
}

function haloMaterial(uniforms) {
  const material = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  material.customProgramCacheKey = () => 'city-signs-halo';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    vertex(shader, 'attribute vec4 haloLook; attribute vec3 haloColor;\nvarying vec4 vHalo; varying vec3 vHaloColor;\n');
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvHalo = haloLook; vHaloColor = haloColor;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying vec4 vHalo; varying vec3 vHaloColor;\n' + SHARED + 'void main() {')
      .replace('#include <map_fragment>', `
        vec2 q = max(abs(vPlane - .5) * 2. - vHalo.zw, 0.) / (1. - vHalo.zw);
        float d = dot(q, q);
        diffuseColor.rgb = vHaloColor * exp(-d * 4.) * (1. - smoothstep(.6, 1., d)) * haloGain * signHum(vHalo.x, vHalo.y);`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb *= 1. - signVeil();');
  };
  return material;
}

function frameMaterial(uniforms) {
  const material = new THREE.MeshStandardMaterial({ color: '#2b2f35', roughness: .55, metalness: .35 });
  material.customProgramCacheKey = () => 'city-signs-frame';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    vertex(shader, '');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', SHARED + 'void main() {')
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, signVeil());');
  };
  return material;
}

export default {
  attach(root, { renderer, ultra }) {
    if (!renderer.capabilities.isWebGL2) return null; // the face shader needs textureGrad; without it only the halos would draw
    const { signs, boxes, spills } = placeSigns(streetFaces(root));
    if (!signs.length) return null;
    const atlas = new THREE.CanvasTexture(paintAtlas(ultra ? 2 : 1));
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const uniforms = {
      signAtlas: { value: atlas }, signTime: { value: 0 }, signMotion: { value: 1 }, signGain: { value: 1 }, haloGain: { value: 1 }, signDay: { value: 0 },
    };
    const matrix = new THREE.Matrix4(), size = new THREE.Vector3();
    const place = (mesh, i, basis, p, x, y, z = 1) => mesh.setMatrixAt(i, matrix.copy(basis).scale(size.set(x, y, z)).setPosition(p));

    const face = new THREE.PlaneGeometry(1, 1);
    const cells = new Float32Array(signs.length * 4), looks = new Float32Array(signs.length * 4);
    const faces = new THREE.InstancedMesh(face, faceMaterial(uniforms), signs.length);
    signs.forEach(({ basis, p, w, h, cell: [cx, cy, cw, ch], mode, extra, seed }, i) => {
      cells.set([cx / 2048, 1 - (cy + ch) / 2048, cw / 2048, ch / 2048], i * 4);
      looks.set([mode, seed, extra, GAIN[mode]], i * 4);
      place(faces, i, basis, p, w, h);
    });
    face.setAttribute('signCell', new THREE.InstancedBufferAttribute(cells, 4));
    face.setAttribute('signLook', new THREE.InstancedBufferAttribute(looks, 4));

    const frames = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), frameMaterial(uniforms), boxes.length);
    boxes.forEach(({ basis, p, size: [x, y, z] }, i) => place(frames, i, basis, p, x, y, z));

    const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), haloMaterial(uniforms), spills.length);
    const glow = new Float32Array(spills.length * 3), haloLook = new Float32Array(spills.length * 4);
    spills.forEach(({ basis, p, w, h, mode, glow: colour }, i) => {
      // The spill reaches a metre or two past the sign across the wall.
      const reach = Math.max(1.1, .22 * Math.max(w, h));
      place(halo, i, basis, p, w + 2 * reach, h + 2 * reach);
      haloLook.set([mode, rand(p.x, p.z, 99), w / (w + 2 * reach), h / (h + 2 * reach)], i * 4);
      glow.set([colour.r, colour.g, colour.b], i * 3);
    });
    halo.geometry.setAttribute('haloLook', new THREE.InstancedBufferAttribute(haloLook, 4));
    halo.geometry.setAttribute('haloColor', new THREE.InstancedBufferAttribute(glow, 3));
    halo.renderOrder = 1; // after the opaque city, so the depth test hides spill behind buildings

    const meshes = [faces, frames, halo];
    for (const mesh of meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = mesh === frames;
      mesh.name = 'City signs';
      root.add(mesh);
    }

    return {
      update(frame, shot) {
        const [signGain, haloGain, signDay] = SHOT_GAIN[shot] ?? SHOT_GAIN.tokyoHigh;
        uniforms.signTime.value = frame.reduced ? 0 : frame.time;
        uniforms.signMotion.value = frame.reduced ? 0 : 1;
        uniforms.signGain.value = signGain;
        // Blue hour over tokyoLow (frame.dusk, tokyo.mjs): the signs come up to full glow and spill onto the walls.
        const dusk = frame.dusk ?? 0;
        uniforms.haloGain.value = haloGain + 1.4 * dusk;
        uniforms.signDay.value = signDay * (1 - dusk);
        halo.visible = uniforms.haloGain.value > 0;
      },
      dispose() {
        for (const mesh of meshes) {
          mesh.removeFromParent();
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        atlas.dispose();
        atlas.image.width = atlas.image.height = 0;
      },
    };
  },
};
