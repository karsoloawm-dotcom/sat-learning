// Shibuya Ekimae, Unmei no Kimi. Plan coordinates are metres east and north,
// matching the OpenStreetMap extract SHIBY (© OpenStreetMap contributors).
// The frontages are an interpretation of the night view from Hachiko Square.
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a, b, t) => a + (b - a) * t;
const along = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

function randomStream(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Approach from the station. The left and right branches south of the
// crossing run either side of the bus plaza. Keep these aligned with SHIBY.
const approaches = [
  [[-36, 7.2], [-63, 10], 13.6, 2],
  [[25, -.9], [61, -2.9], 13.6, 2],
  [[10, 27], [18, 62], 8, 1],
  [[-24.4, -24], [-32.3, -55], 8, 1],
  [[.3, -24], [-12.4, -59], 10.5, 1]
];

function roadLine(ctx, pts, width, color, dash = []) {
  ctx.beginPath();
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
}

function approach(ctx, [a, b, width, lanes]) {
  const length = distance(a, b), half = width / 2;
  ctx.save();
  ctx.translate(...a);
  ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
  // Inbound traffic keeps left, on the negative side of the local Y axis.
  ctx.fillStyle = '#30323c';
  ctx.fillRect(-1, -half, length + 1, width);
  roadLine(ctx, [[0, 0], [length, 0]], .14, '#d99843');
  roadLine(ctx, [[.4, -.15], [.4, -half + .2]], .42, '#c7ced5');
  for (const side of [-1, 1]) {
    const at = (half - .36) * side;
    roadLine(ctx, [[0, at], [length, at]], .12, '#a5abb0');
    if (lanes > 1) roadLine(ctx, [[1, at / 2], [length, at / 2]], .14, '#b2b8bf', [3, 3]);
    for (let i = 2; i < length; i += 6) {
      ctx.fillStyle = '#171a23';
      ctx.fillRect(i, at - .15, .75, .3);
      for (let j = 0; j < 6; j++) {
        ctx.fillStyle = '#565859';
        ctx.fillRect(i + j * .12, at - .14, .042, .27);
      }
    }
  }
  for (let lane = 0; lane < lanes; lane++) {
    const y = -(lane + .5) * half / lanes;
    for (let x = 5; x < length - 4; x += 15) {
      roadLine(ctx, [[x + 3, y], [x, y]], .22, '#bac1c9');
      roadLine(ctx, [[x + 1, y - .48], [x, y], [x + 1, y + .48]], .22, '#bac1c9');
    }
  }
  ctx.restore();
}

function crossing(ctx, [a, b, width], index, random) {
  const length = distance(a, b);
  ctx.save();
  ctx.translate(...a);
  ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
  // A stripe spans the width of the footway. Leave a small gap at each kerb.
  const count = Math.round((length - 1) / .95);
  const step = (length - 1) / count;
  for (let i = 0; i < count; i++) {
    const x = .5 + step * (i + .25);
    // Keep one continuous right-of-way where the two diagonals intersect.
    if (index === 5 && Math.abs(x - 19.5) < 3.1) continue;
    const v = 168 + Math.floor(random() * 19);
    ctx.fillStyle = `rgb(${v},${v + 5},${v + 10})`;
    ctx.fillRect(x, -width / 2, step * .51, width);
    for (let j = 0; j < 14; j++) {
      ctx.fillStyle = 'rgba(34,39,52,.32)';
      ctx.fillRect(x + random() * .35, (random() - .5) * width, random() * .14, .1);
    }
  }
  for (const [x, dir] of [[0, -1], [length, 1]]) {
    ctx.fillStyle = '#d8a442';
    ctx.fillRect(x + dir * .85, -width * .38, dir * .45, width * .76);
    ctx.fillRect(x + dir * .85, -.16, dir * 2.6, .32);
  }
  ctx.restore();
}

// Painted once onto the near road texture, also used for the paper cut.
export function paintJunction(ctx, crossings) {
  const random = randomStream(109);
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  // Station forecourt, Centre-gai entrance and the paved corners.
  for (const [x, y, w, h] of [[-40, -25, 68, 49], [-40, 21, 68, 11], [5, -40, 37, 26]]) {
    ctx.fillStyle = '#686470';
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < w; i++) {
      for (let j = 0; j < h; j++) {
        ctx.fillStyle = random() > .5 ? '#7d7981' : '#74717b';
        ctx.fillRect(x + i, y + j, .96, .96);
      }
    }
  }
  const asphalt = new Path2D(`M-41 1 L-33 -1 Q-27 -2 -25 -7 L-29 -25
    L-21 -28 Q-18 -21 -13 -21 Q-5 -21 -4 -28 L5 -26 L8 -15
    Q9 -9 17 -8 L29 -8 L29 5.7 L21 7 Q13 8 15 18 L19 33
    L7 36 L3 23 Q1 17 -6 17 L-20 17 Q-25 17 -30 14 L-41 15 Z`);
  ctx.strokeStyle = '#aca6a2';
  ctx.lineWidth = .58;
  ctx.stroke(asphalt);
  ctx.fillStyle = '#30323c';
  ctx.fill(asphalt);
  for (const leg of approaches) approach(ctx, leg);
  // Hook of the bus turnaround and corner tactile routes.
  roadLine(ctx, [[-24.9,-25.4],[-21,-23],[-17,-21.2],[-14,-20.9],[-10.4,-21.2],[-6,-23.3],[-1.2,-29.7]], 6, '#30323c');
  roadLine(ctx, [[-17,18],[-21,24],[-28,31],[-37,40]], .33, '#c09c49');
  roadLine(ctx, [[13,-12],[19,-16],[33,-17]], .33, '#c09c49');
  roadLine(ctx, [[22,9],[17,10],[16,17],[20,30]], .33, '#c09c49');
  for (const [x,y] of [[-11,4],[9,1],[3,13],[-28,10],[13,-5],[-7,-10]]) {
    ctx.fillStyle = '#232631';
    ctx.beginPath(); ctx.arc(x, y, .36, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = .04; ctx.strokeStyle = '#53535a'; ctx.stroke();
  }
  crossings.forEach((c, i) => crossing(ctx, c, i, random));
  ctx.restore();
}

// Elevation drawings share a single mipmapped texture. The projection follows
// each bend of the surveyed frontage so the LED walls wrap around the corners.
const SIZE = 1024;
const COLS = 3;
const ROWS = 2;
const QFRONT = 0, MAGNET = 1, CENTER = 2, WEST = 3, SHOPS = 4, SIGNS = 5;
const ink = '#0e1421', white = '#f4f6fa';
function elevationAtlas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * size;
  canvas.height = ROWS * size;
  const g = canvas.getContext('2d');
  const random = randomStream(1989);
  const rect = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  function gradient(x, y, w, h, ...colors) {
    const ramp = g.createLinearGradient(x, y, x + w * .2, y + h);
    colors.forEach((c, i) => ramp.addColorStop(i / (colors.length - 1), c));
    rect(x, y, w, h, ramp);
  }
  function label(text, x, y, w, h, color = white, family = 'sans-serif', weight = 900) {
    g.save();
    g.font = `${weight} 100px ${family}`;
    g.fillStyle = color;
    const m = g.measureText(text);
    const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    g.translate(x, y);
    g.scale(w / m.width, h / (height || 100));
    g.fillText(text, 0, m.actualBoundingBoxAscent);
    g.restore();
  }
  function board(x, y, w, h, bg, text, color, family) {
    rect(x - 4, y - 5, w + 8, h + 10, ink);
    rect(x, y, w, h, bg);
    label(text, x + .06*w, y + .18*h, .88*w, .64*h, color, family);
  }
  function fins(x, y, w, h, n, color) {
    for (let i = 0; i <= n; i++) rect(x + i * w / n - 1, y, 2, h, color);
  }
  // Glass curtain wall with floor slabs, recessed lights, transoms, furniture
  // and silhouettes behind the mullions. Use continuous colour across each floor.
  function glass(x, y, w, h, floors, bays, warm = false) {
    const dx = w / bays, dy = h / floors;
    rect(x, y, w, h, '#131e2d');
    for (let j = 0; j < floors; j++) {
      const top = y + dy*j;
      const bright = warm || random() > .4;
      for (let i = 0; i < bays; i++) {
        const left = x + dx*i;
        const lit = bright && random() > .09;
        gradient(left, top, dx, dy, ...(lit ?
          (warm ? ['#6d4531','#ffe8b0','#d49156','#3a292a'] : ['#3b485a','#b5d8e3','#668293','#192d43']) :
          ['#162135','#314055','#14203a']));
        if (lit) {
          rect(left + 3, top + dy*.19, dx*.74, 2, white);
          for (let s = 0; s < 5; s++) {
            const hh = (.12 + random() * .28) * dy;
            rect(left + s*dx/5, top + dy - hh, dx/5, hh, 'rgba(13,16,28,.65)');
          }
          if (warm) {
            rect(left, top + dy*.7, dx, 3, '#392d31');
            if (random() < .65) {
              g.fillStyle = '#2c2330';
              const xHead=left+dx*(.25+random()*.5), yHead=top+dy*(.51+.065*random());
              g.beginPath(); g.arc(xHead,yHead,dy*.039,0,Math.PI*2); g.fill();
              g.beginPath(); g.ellipse(xHead,yHead+dy*.135,dy*.078,dy*.105,0,0,Math.PI*2); g.fill();
              rect(xHead-dy*.05,top+dy*.285,dy*.1,dy*.015,'#fff7bc');
            }
          }
        }
        rect(left, top, 2, dy, '#111c2b');
        rect(left + 2, top, 1, dy, '#637188');
      }
      rect(x, top, w, dy*.11, '#141d2a');
      rect(x, top + dy*.11, w, 2, '#7c8b99');
      rect(x, top + dy*.34, w, 2, '#1e293b');
      rect(x, top + dy*.94, w, dy*.06, '#141722');
    }
  }
  function lightbox(x, y, w, h, palette, art) {
    rect(x - 9, y - 12, w + 18, h + 24, '#080e19');
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    gradient(x, y, w, h, ...palette);
    g.translate(x, y); g.scale(w / 1000, h / 500);
    art();
    g.restore();
    for (let i = 0; i < h; i += 4) rect(x, y+i, w, 1, '#21163842');
  }
  function disc(x,y,r,color) {
    g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fillStyle=color; g.fill();
  }
  function song() {
    // A red thread crosses the illuminated skyline on Q's Eye.
    for (let i=0; i<140; i++) disc(random()*1000,random()*365,random()*3,'#ffe4d69a');
    for (let i=0; i<70; i++) {
      const top=445-random()**2*118;
      rect(i*15,top,15,500-top,'#13173ea9');
      for (let j=top+6; j<500; j+=9) if (random()<.65) rect(i*15+3,j,6,3,'#ffca9cbd');
    }
    g.shadowColor='#ff315f'; g.shadowBlur=17;
    for (let i=0; i<15; i++) {
      g.beginPath();
      g.moveTo(-10,405-i*17);
      g.bezierCurveTo(398,-220+i*20,491,665-i*19,1050,54-i*5);
      g.lineWidth=i===5 ? 8 : 1.5;
      g.strokeStyle=i===5 ? '#ff143d' : '#ffaaa8ae';
      g.stroke();
    }
    g.shadowColor='#19072b'; g.shadowBlur=10;
    label('運命の君',235,123,610,177,'#fff8eb','serif');
    label('U N M E I    N O    K I M I',319,354,450,34);
  }
  function record() {
    // The record on the corner video wall faces the station plaza.
    for (let i=-6; i<18; i++) {
      g.fillStyle='#ff504528';
      g.beginPath(); g.moveTo(i*70,0); g.lineTo(i*70+350,500); g.lineTo(i*70+400,500); g.lineTo(i*70+50,0); g.fill();
    }
    disc(746,247,230,'#200f2f');
    for (let i=0; i<28; i++) {
      g.lineWidth=2; g.strokeStyle=i%5===0 ? '#72406d' : '#42214e';
      g.beginPath(); g.arc(746,247,95+i*4.8,0,Math.PI*2); g.stroke();
    }
    disc(746,247,89,'#ff5a37'); disc(746,247,70,'#ef2042'); disc(746,247,10,ink);
    label('渋谷',192,60,331,155,'#fff4de');
    label('SOUND',174,248,390,83);
    label('N I G H T    S E S S I O N',183,368,375,33,'#fee7a9');
  }
  function cosmetics() {
    for (let i=0; i<44; i++) disc(random()*1000,random()*500,random()**2*39,'#ccfaff34');
    for (const [x,y,w,h] of [[730,45,105,401],[607,158,98,302],[807,257,134,209]]) {
      const shine = g.createLinearGradient(x,y,x+w,y);
      ['#70c7fa','#1462b6','#01308a','#1260ba','#bfeeff'].forEach((c,i)=>shine.addColorStop(i*.25,c));
      rect(x,y,w,h,shine);
      rect(x-1,y,w+2,h*.21,'#e0edf9');
      rect(x+w*.13,y,w*.17,h*.21,white);
      rect(x,y+h*.21,w,5,'#baa26d');
      label('DHC',x+w*.14,y+h*.42,w*.72,w*.21,white,'serif');
    }
    label('透明感、つづく。',53,136,509,83,white,'serif');
    label('D H C',91,298,350,68,'#f3feff','serif');
  }
  function tile(id, fn) {
    g.save();
    g.translate(id % COLS * size, Math.floor(id / COLS) * size);
    g.scale(size / SIZE, size / SIZE);
    g.beginPath(); g.rect(0, 0, SIZE, SIZE); g.clip();
    rect(0, 0, SIZE, SIZE, ink);
    fn();
    g.restore();
  }
  tile(QFRONT, () => {
    // The tall slatted media wall stands over two transparent retail levels.
    gradient(0, 0, 1024, 774, '#32475f','#526a85','#172638');
    for (let i = 3; i < 771; i += 6) rect(0, i, 1024, 3, '#0c192b');
    fins(4, 0, 1016, 770, 28, '#8494aeb0');
    label('Q F R O N T', 660, 30, 323, 29);
    lightbox(50, 146, 922, 391, ['#0e1e53','#064e94','#7e4182','#ef565b'], song);
    rect(45, 553, 934, 52, '#111523');
    label('SHIBUYA     •     Q’S EYE', 240, 566, 316, 23, '#a9efff');
    label('渋谷駅前交差点', 684, 564, 259, 27);
    glass(0, 625, 1024, 125, 2, 27);
    glass(0, 758, 1024, 266, 2, 26, true);
    rect(0,727,1024,62,'#142528');
    label('STARBUCKS   COFFEE',235,740,634,34);
    board(250, 873, 632, 57, '#141924', 'T S U T A Y A');
    rect(0, 1010, 1024, 14, '#28262f');
  });
  tile(MAGNET, () => {
    gradient(0, 0, 1024, 1024, '#464859','#171924','#544351');
    fins(0, 0, 1024, 1024, 60, '#131927');
    label('M A G N E T',202,40,640,60,'#faf9ed');
    label('by SHIBUYA109', 520, 122, 315, 23, '#f4edef');
    lightbox(40, 193, 944, 354, ['#f6261c','#a30034','#94043a','#340f48'], record);
    glass(0, 574, 1024, 450, 4, 24);
    rect(0,577,1024,113,'#15141f');
    label('MAG’S   PARK',207,603,422,46);
    label('ROOFTOP   ↑',687,621,226,26,'#ff5a53');
    board(0, 808, 1024, 56, '#18141d', 'M A G N E T    b y    S H I B U Y A 1 0 9');
    glass(0, 879, 1024, 145, 1, 19, true);
    for (const x of [0,1008]) rect(x,0,16,1024,'#ff3848');
  });
  tile(CENTER, () => {
    glass(0, 0, 1024, 1024, 7, 23);
    board(0, 0, 1024, 146, '#003c9f', 'D H C', '#fff', 'serif');
    lightbox(24, 166, 976, 393, ['#53b6df','#007bcb','#1949a1'], cosmetics);
    board(4, 593, 1016, 96, '#f9f0df', '大 盛 堂 書 店', '#122334', 'serif');
    glass(0, 704, 1024, 316, 2, 20, true);
    board(0, 815, 1024, 64, '#942739', 'TAISEIDO    BOOKSELLERS');
  });
  tile(WEST, () => {
    glass(0, 0, 1024, 1024, 10, 16);
    board(4, 6, 1016, 133, '#ece6e1', '渋谷駅前ビル', '#173c8b');
    lightbox(33, 177, 958, 372, ['#531259','#fa1557','#ff8620'], () => label('東京',95,90,652,285,white,'serif'));
    glass(0, 601, 1024, 418, 3, 19, true);
    board(2, 714, 1020, 61, '#f5b52a', 'L’OCCITANE   CAFÉ', '#17234c', 'serif');
    board(2, 858, 1020, 78, '#f8b929', 'L’OCCITANE', '#14264d', 'serif');
  });
  tile(SHOPS, () => {
    glass(0, 0, 1024, 1024, 9, 17);
    const shops = [
      ['#bd2543','カラオケ'], ['#1544ad','コンタクト'], ['#e46424','居酒屋'],
      ['#045d61','カフェ'], ['#b32a54','美容室'], ['#17213c','音楽教室']
    ];
    shops.forEach(([bg, text], i) => {
      const x = i % 3 * 342;
      const y = 235 + 330 * Math.floor(i / 3);
      board(x + 4, y, 331, 76, bg, text);
    });
    glass(0, 790, 1024, 234, 2, 22, true);
    board(0, 843, 560, 63, '#172331','DRUG  STORE');
    board(568, 843, 456, 63, '#c9292b','免税  TAX FREE');
  });
  tile(SIGNS, () => {
    board(0,0,1024,160,'#252334','渋谷センター街','#ffeacd','serif');
    board(0,170,1024,133,'#182541','SHIBUYA   CENTER-GAI','#fff');
    board(0,316,1024,126,'#162c60','↑  渋谷駅   Shibuya Sta.','#ebf4f9');
    board(0,455,1024,117,'#177257','JR   渋谷駅   ハチ公口');
    board(0,584,1024,113,'#232631','東京メトロ   Shibuya');
    const colors = ['#fa2442','#1c46ab','#c93555','#224758','#db3a17','#8241bd'];
    ['カラオケ','渋谷駅前','居酒屋','珈琲店','焼肉','ゲーム'].forEach((text, i) => {
      const x = i * 170;
      rect(x + 4, 710, 162, 314, colors[i]);
      [...text].forEach((c, j) => label(c, x + 24, 720 + j * 298/text.length, 122, 263/text.length));
    });
  });
  return canvas;
}

// Survey anchors lie inside the building outlines. Keep these lots out of the
// generic midrise replacement pass, including its random rooftop signs.
const gate = [[-32.1,26.1],[-23.4,32.1]];
const landmarks = [
  {name: 'QFRONT', point: [-15,42], tile: QFRONT, start: 0, count: 4},
  {name: 'MAGNET', point: [33,28], tile: MAGNET, start: 0, count: 2},
  {name: 'Centre-gai', point: [-51,37], tile: CENTER, start: 0, count: 2},
  {name: 'Ekimae', point: [-54,-19], tile: WEST, start: 5, count: 3},
];

export function landmarkAt(b, inside) {
  if (b.h < 10 || b.mh || b.pt || Math.hypot(...b.p[0]) > 100) return;
  return landmarks.find(({point}) => inside(...point, b.p));
}

function offset(a, b, depth) {
  const d = depth / distance(a, b);
  const shift = p => [p[0] + (b[1]-a[1])*d, p[1] - (b[0]-a[0])*d];
  return [shift(a), shift(b)];
}

// Bevelled corners with a larger radius on the two wraparound screens.
function frontage(b, spec) {
  const {p} = b;
  const idx = i => p[(spec.start + i) % p.length];
  if (spec.tile === MAGNET) {
    const north = along(p.at(-1), p[0], .96);
    // Continuous convex face from the park side down to the station side.
    return [north, [20.5, 22.4], [20.6, 21], [21.6, 18.5], [23.4, 16],
      [25.9, 14.1], [28.5, 13.1], [32.2, 12.9], p[2]];
  }
  if (spec.tile === QFRONT) {
    return [along(p[0], p[1], .52), [-23.6,33.3], [-21.3,32.3], [-18.2,31.65],
      [-15.3,31.55], [-12,31.8], [-8.7,32.5], [-5,33.4], [-3.5,34.1], [-2.5,36.6]];
  }
  return Array.from({length: spec.count+1}, (_, i) => idx(i));
}

// A single batch of folded elevations, and a single batch for the metalwork.
// Frames use the same metre coordinates as the buildings and the mirror pass.
export function addDistrict(T, area, buildings, crossings, cars, carColors) {
  const {gp, mats, detailCleanup, inside} = area;
  const positions = [], uvs = [], colors = [];
  const parts = [], matrix = new T.Matrix4();
  const metal = '#344154', dark = '#172034', silver = '#677483';
  const random = randomStream(2026);
  function beam(a, b, low, high, width, color, brightness = 1) {
    const d = distance(a, b);
    if (d < .001) return;
    matrix.makeRotationY(Math.atan2(b[1] - a[1], b[0] - a[0]));
    matrix.scale(new T.Vector3(d, high - low, width));
    matrix.setPosition((a[0]+b[0])/2, (high+low)/2, -(a[1]+b[1])/2);
    parts.push([matrix.clone(), new T.Color(color).multiplyScalar(brightness)]);
  }
  function post(p, low, high, width, color) {
    beam([p[0]-width/2,p[1]], [p[0]+width/2,p[1]], low, high, width, color);
  }
  // Draw a section of a tile onto a polyline. Split at every survey vertex
  // and interpolate UVs by arc length, including the bend in the Q's Eye.
  function wrap(path, low, high, tile, crop = [0,0,SIZE,SIZE], gain = 1) {
    const [left, top, w, h] = crop;
    const u = t => (tile % COLS + (left + 2 + (w-4)*t) / SIZE) / COLS;
    const v = t => 1 - (Math.floor(tile / COLS) + (top + 2 + (h-4)*t) / SIZE) / ROWS;
    const lengths = path.slice(1).map((p, i) => distance(p, path[i]));
    const total = lengths.reduce((sum, l) => sum + l, 0);
    let progress = 0;
    lengths.forEach((d, i) => {
      const a = path[i], b = path[i+1], start = progress;
      progress += d / total;
      const shade = gain * (.85 + .15 * Math.abs(b[0]-a[0])/d);
      for (const [p,y,s,t] of [[a,low,start,1],[b,low,progress,1],[b,high,progress,0],
        [b,high,progress,0],[a,high,start,0],[a,low,start,1]]) {
        positions.push(p[0], y, -p[1]);
        uvs.push(u(s), v(t));
        colors.push(shade, shade, shade);
      }
    });
  }
  function blade(a, b, height, index) {
    const [p, q] = offset(a,b,.2);
    const [r,s] = offset(a,b,1.65);
    const foot = along(p,q,.16), tip = along(r,s,.16);
    const top = Math.min(height - 1, 10 + random()*10);
    beam(foot, tip, 4, top, .32, dark);
    for (const side of [-1,1]) {
      const line = offset(foot,tip,side*.17);
      wrap(side < 0 ? line.reverse() : line, 4.1, top-.1, SIGNS, [index*170+4,710,162,314], 1.7);
    }
  }
  function shopWall(a,b,high) {
    const len = distance(a,b);
    if (len < 4) return;
    const bottom = offset(a,b,.13);
    const n = Math.max(1, Math.round(len/27)), h = Math.min(high, 29);
    for (let i = 0; i < n; i++) {
      const side = [along(...bottom, i/n), along(...bottom, (i+1)/n)];
      wrap(side, .12, h, SHOPS, [0,SIZE*(1-h/29),SIZE,SIZE*h/29], .66 + .24*random());
      blade(...side, h, Math.floor(random()*6));
      beam(...side, 3.6, 3.84, 1.1, silver);
    }
  }
  for (const b of buildings) {
    const spec = landmarkAt(b, inside);
    if (!spec) continue;
    const path = frontage(b, spec);
    const h = b.h;
    // Push out along the bisector of each corner to keep skins joined.
    const outer = path.map((p, i) => {
      const l = i === 0 ? p : path[i-1], r = path[i+1] || p;
      const k = .42 / distance(l,r);
      return [p[0] + (r[1]-l[1])*k,p[1] - (r[0]-l[0])*k];
    });
    wrap(outer, .12, h, spec.tile, undefined, 1.12);
    const bands = [[.12,.22,.65],[3.75,.2,1.6],[h-.12,.28,.95]];
    if (spec.tile === QFRONT) bands.push([10.42,.35,1], [18.2,.28,.6], [40,.4,.7]);
    if (spec.tile === MAGNET) bands.push([9.9,.36,.8], [14.7,.28,.7], [28.6,.24,.6]);
    if (spec.tile === WEST) bands.push([9.7,.24,.7], [15.5,.28,.6]);
    for (let i=1; i<outer.length; i++) {
      const a=outer[i-1], c=outer[i];
      for (const [level,depth,width] of bands) {
        beam(a, c, level-depth, level, width, metal);
        beam(...offset(a,c,width/2), level-.054, level, .064, '#e5d9c9', .74);
      }
      // Steel uprights over the lower glass, and the roof safety rail.
      const n = Math.ceil(distance(a,c)/2.5);
      for (let j=0; j<n; j++) {
        const p = along(a,c,j/n);
        post(p,0,3.75,.22,metal);
        post(p,h,h+.88,.065,silver);
      }
      beam(a,c,h+.82,h+.9,.08,silver);
      // Recessed strips under the awnings pick out the bend at street level.
      beam(...offset(a,c,.72),3.45,3.54,.09,'#ffdc95',1.65);
      if (spec.tile===QFRONT || spec.tile===MAGNET) {
        const q = spec.tile===QFRONT;
        for (const level of (q ? [21,39.6] : [15.2,27.98])) {
          beam(...offset(a,c,.14),level,level+.16,.29,metal);
          beam(...offset(a,c,.3),level+.12,level+.16,.04,q?'#58caff':'#ff2942',2.25);
        }
        for (let j=0; j<n*3; j++) {
          const p=along(a,c,j/(n*3));
          post(p,q ? 39.8 : 28.2,h*(q ? .93 : .84),.086,q ? silver : dark);
        }
      }
    }
    // Close the returns between the projecting display wall and the block.
    for (const i of [0,outer.length-1]) beam(path[i],outer[i],0,h,.18,metal);
    for (let i=0; i<b.p.length; i++) {
      if ((i-spec.start+b.p.length)%b.p.length < spec.count) continue;
      const a=b.p[i], c=b.p[(i+1)%b.p.length];
      if (spec.tile === MAGNET && i===b.p.length-1) shopWall(a, path[0], h);
      else shopWall(a, c, h);
    }
    if (spec.tile === QFRONT) {
      shopWall(b.p[0], path[0], h);
      // Curtain-wall returns between the media wall and the side streets.
      for (const [a,c] of [[b.p[0],path[0]], [b.p[4],b.p[5]]]) {
        wrap(offset(a,c,.16),h*.63,h,QFRONT,[0,0,600,133],.63);
      }
    }
    // Recessed rooftop mechanical equipment and louvres, following the lot.
    const [cx, cy] = spec.point;
    for (let i=-2; i<=2; i++) {
      const a=[cx+i*2.1,cy-1.5], c=[a[0],cy+2.6];
      if (!inside(...a,b.p) || !inside(...c,b.p)) continue;
      beam(a,c,h-1,h+1.2,1.7,metal);
      for (let j=0; j<7; j++) {
        const [x,y] = along(a,c,(j+.5)/7);
        beam([x-.79,y],[x+.79,y],h+1.2,h+1.28,.31,silver,.52);
      }
    }
  }

  // Portal at the mouth of the pedestrian street, behind the metro stair.
  for (const p of gate) {
    post(p,0,7.35,.29,metal);
    post(p,1.1,6.1,.31,'#dfab6a');
    post(p,6.95,7.52,.48,'#ffc16d');
  }
  beam(...gate,4.85,6.98,.57,dark);
  wrap(offset(...gate,.3),5.64,6.88,SIGNS,[0,0,1024,160],1.75);
  wrap(offset(...gate,.3),4.93,5.6,SIGNS,[0,170,1024,133],1.4);
  // The small covered subway stairs are open steel and glass shelters.
  for (const [a,b] of [[[-11.6,22.1],[-3.7,23.3]], [[17.4,15],[22.7,9.2]],
    [[-36.6,18.9],[-28.9,19.6]], [[-38,-13.7],[-38.6,-22.8]], [[32.7,5.6],[41.2,4.9]]]) {
    const far = offset(a,b,-2.8);
    beam(...offset(a,b,-1.4),.02,.13,2.6,dark);
    beam(...offset(a,b,-1.4),3.06,3.3,3.1,metal);
    for (const edge of [[a,b],far]) {
      beam(...edge,.15,.97,.18,'#485060');
      beam(...edge,2.95,3.05,.19,'#fcd798',1.7);
      for (const t of [0,.33,.67,1]) post(along(...edge,t),0,3.15,.12,silver);
    }
    for (let i=0; i<=9; i++) {
      beam(along(a,b,i/9),along(...far,i/9),3.3,3.38,.073,silver);
    }
    wrap(offset(a,b,.14),2.38,3.22,SIGNS,[0,584,1024,113],1.3);
  }
  // Station fascia and a sign pointing to the Hachiko exit.
  wrap([[42,-15],[52,-13.8],[64,-12.35]],5.5,8.6,SIGNS,[0,455,1024,117]);
  const sign = [[-8,28.3],[-1,29.3]];
  post(sign[1],0,6,.17,metal);
  beam(...sign,4.8,6,.14,dark);
  wrap(offset(...sign,.08),4.85,5.96,SIGNS,[0,316,1024,126]);

  // Rails end before the six pedestrian routes. Stanchions, kerb reflectors
  // and signal housings are all in one instance buffer.
  for (const [a,b] of [[[-57,18],[-36,15.7]], [[-55,.7],[-37,-1.8]], [[25,7.3],[47,5.5]],
    [[24,-9.1],[41,-11]], [[16.8,25],[23.4,54]], [[4,28],[10,54]], [[-32,-22],[-38,-46]],
    [[5.8,-23],[.6,-42]]]) {
    const count = Math.ceil(distance(a,b)/2);
    for (let i=0; i<=count; i++) {
      const p=along(a,b,i/count);
      post(p,.03,1.05,.098,silver);
      if (i%3===0) post(p,.8,.89,.106,'#ffd28a');
    }
    for (const level of [.38,.68,.98]) beam(a,b,level,level+.052,.063,silver);
  }
  for (const [a,b] of crossings.slice(0,4)) {
    for (const e of [a,b]) {
      const p = along([1,3],e,1.12);
      post(p,2.77,3.41,.37,dark);
      beam([p[0]-.2,p[1]], [p[0]+.8,p[1]],5,5.48,.32,dark);
    }
  }
  // Stopped vehicles are static for the entire shot. Put the bodywork,
  // glazing, doors and wheels in the same instanced batch as the railings.
  for (const [x,y,dx,dy,ci,bus] of cars) {
    const l=bus?10.8:4.5, w=bus?2.5:1.76, col=carColors[ci];
    function panel(u,v,width,length,low,high,color,emit=0) {
      const at=t=>[x+dx*(u+t)-dy*v,y+dy*(u+t)+dx*v];
      const rgb=(color[0]<<16)|(color[1]<<8)|color[2];
      beam(at(-length/2),at(length/2),low,high,width,rgb,.38+emit);
    }
    const rubber=[13,17,27], glass=[44,57,81];
    if(bus){
      panel(0,0,w,l,.34,3.08,[201,215,206],.09);
      panel(0,0,w+.04,l+.04,1.42,2.71,glass,.24);
      panel(0,0,w+.05,l+.05,.75,1.14,[32,157,119],.23);
      panel(0,0,w+.05,l+.05,1.18,1.28,[255,153,64],.46);
      panel(0,0,1.78,5.1,3.08,3.34,[163,170,184],.15);
      panel(l/2,0,2.12,.07,2.73,3.02,rubber);
      panel(l/2+.04,0,1.45,.05,2.8,2.98,[255,172,39],1.35);
      for(const side of [-1,1]) for(let i=-4;i<=4;i++) {
        panel(i*1.16,side*1.28,.06,.11,1.42,2.71,rubber);
        panel(i*1.16+.55,side*1.28,.05,.96,2.48,2.58,[255,214,165],1.15);
      }
    } else {
      panel(0,0,w,l,.25,.94,col,.13);
      panel(-.22,0,w-.18,l*.56,.93,1.42,glass,.14);
      panel(-.27,0,w-.31,2.17,1.41,1.5,col,.16);
      panel(-.37,0,w-.14,.14,.94,1.43,rubber);
      panel(l/2,0,1.05,.04,.43,.74,rubber);
      if(ci===0)panel(0,0,.57,.24,1.5,1.68,[255,203,98],1.4);
    }
    for(const sd of [-1,1]){
      for(const axle of [-1,1]) panel(axle*l*.31,sd*(w/2-.09),.28,bus ? .94 : .63,.02,bus ? .88 : .57,rubber);
      panel(l/2,sd*(w/2-.27),.38,.09,.62,.76,[255,240,217],2.5);
      panel(-l/2,sd*(w/2-.27),.34,.08,.68,.86,[241,43,36],1.4);
    }
  }

  const atlas = new T.CanvasTexture(elevationAtlas(SIZE));
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 8;
  const media = new T.MeshBasicMaterial({map:atlas,vertexColors:true,side:T.DoubleSide});
  // The record highlights and passing light on the two other screens run
  // from the film clock. No canvas uploads are needed during playback.
  media.onBeforeCompile = shader => {
    shader.uniforms.filmTime = area.rU.uT;
    shader.fragmentShader = 'uniform float filmTime;\n' + shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 panel = vec2(vMapUv.x*3., (1.-vMapUv.y)*2.);
      if (panel.y < 0.56 && panel.y > 0.15) {
        if (panel.x > 1.04 && panel.x < 1.96 && panel.y > 0.19 && panel.y < 0.534) {
          vec2 p = (panel-vec2(1.727,0.361))*vec2(1.08,1.45);
          float radius = length(p);
          if (radius > .089 && radius < .23) {
            float spec = pow(abs(dot(normalize(p), vec2(cos(filmTime*2.),sin(filmTime*2.)))),14.);
            diffuseColor.rgb += vec3(.32,.13,.21)*spec;
          }
        } else if (panel.x < .95 || panel.x > 2.03) {
          float shine = fract(panel.x*.44 + panel.y*.18-filmTime*.22)-.5;
          diffuseColor.rgb *= 1.+.45*exp(-shine*shine*180.);
        }
      }
    `);
  };
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs,2));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors,3));
  const walls = new T.Mesh(geometry,media);
  walls.name = 'Shibuya • QFRONT, MAGNET, Center-gai and Ekimae';
  const trim = new T.MeshBasicMaterial();
  const hardware = new T.InstancedMesh(new T.BoxGeometry(),trim,parts.length);
  hardware.name = 'Shibuya • canopies, fins, rails and signals';
  parts.forEach(([m,c],i) => { hardware.setMatrixAt(i,m); hardware.setColorAt(i,c); });
  gp.add(walls,hardware);
  mats.push(media,trim);
  detailCleanup.push(() => atlas.dispose());
  area.updateCrowd = assembleCrowd(T,area,crossings);
}

// Opposing streams leave each kerb in staggered rows. Each person has a
// stable route and gait so seeking the film never resets or drifts the crowd.
function walkers(crossings) {
  const random = randomStream(226);
  const people = [];
  const palette = [0x283049,0x424761,0x141c32,0x1d2848,0xb1c8d7,0x8792b3,0x394669,
    0x6c6276,0xd9d3c9,0x428495,0x1a2231,0x585565,0x885573,0xba8c62];
  function add(x,y,dx,dy,speed,delay) {
    people.push({x,y,dx,dy,speed,delay,phase:random()*6.28,
      color:palette[Math.floor(random()*palette.length)],radius:.445+random()*.125,
      height:.91+random()*.17});
  }
  crossings.forEach(([a,b,w],i) => {
    for (const [from,to] of [[a,b],[b,a]]) {
      const d = distance(from,to);
      const dx = (to[0]-from[0])/d, dy = (to[1]-from[1])/d;
      const lanes = Math.floor(w / 1.15);
      const rows = i===4 ? 9 : i===5 ? 6 : 7;
      for (let j=0; j<rows; j++) for (let k=0; k<lanes; k++) {
        if (random() < .13) continue;
        const offset = ((k+.5+random()*.46)/lanes-.5)*w;
        const back = .55 + j*.99 + random()*.57;
        const x = from[0] - back*dx - dy*offset;
        const y = from[1] - back*dy + dx*offset;
        const delay = random()*1.1 + j*.08;
        add(x,y,dx,dy,1.36+random()*.59,delay);
      }
    }
  });
  // Foot traffic in the station forecourt and along the shop fronts.
  for (const [a,b,w,count] of [
    [[11,-14],[34,-15],4,36], [[-33,17],[-5,21],3,36],
    [[-19,28],[-5,30],3,30], [[-25,29],[-41,44],5,42],
    [[-39,17],[-64,20],3,27], [[18,20],[24,49],2,22],
    [[1,28],[9,56],3,26], [[-34,-6],[-57,-3],2,26]
  ]) {
    const len=distance(a,b), dx=(b[0]-a[0])/len, dy=(b[1]-a[1])/len;
    for (let j=0; j<count; j++) {
      const u=random(), f=(random()-.5)*w, dir=u<.5?1:-1;
      add(lerp(a[0],b[0],u)-f*dy, lerp(a[1],b[1],u)+f*dx, dx*dir,dy*dir,random()*.65,0);
    }
  }
  return people;
}

function walk(p, elapsed, hero, partner) {
  const travel = p.speed*Math.max(0,elapsed-1.1-p.delay);
  const sway = .36 * Math.sin(travel*.43+p.phase);
  let x=p.x+travel*p.dx-sway*p.dy, y=p.y+travel*p.dy+sway*p.dx;
  // Give the central couple a little room without clearing their whole lane.
  for (const [cx,cy] of [hero,partner]) {
    const dx=x-cx, dy=y-cy, d=Math.hypot(dx,dy);
    if (d<2.5) {
      const step = (2.5-d)*.66 / Math.max(.05,d);
      x+=dx*step;
      y+=dy*step;
    }
  }
  return [x,y,Math.sin(p.phase+4.8*travel)];
}

// The crossing has hundreds of moving figures. A single shared coat mesh,
// segmented umbrellas and pooled contact shadows keep them to three draws.
function assembleCrowd(T, area, crossings) {
  const people=walkers(crossings), count=people.length+2;
  const dummy = new T.Object3D(), tint = new T.Color();
  function batch(name, geometry, options) {
    const material = new T.MeshBasicMaterial(options);
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    area.mats.push(material);
    area.gp.add(mesh);
    return mesh;
  }
  // Each row is radius, height and brightness. Dark valleys between panels
  // and a specular crest give the wet fabric a rounded, ribbed silhouette.
  function lathe(segments, draw) {
    const vertices=[], colors=[], indices=[];
    function part(rows, color, cx=0, cz=0, depth=1, fluted=false) {
      const base=vertices.length/3;
      rows.forEach(([r,y,light],row)=>{
        for (let i=0;i<segments;i++) {
          const angle=i*Math.PI*2/segments, ridge=fluted && i%2===0;
          const value=light*(ridge ? .68 : 1)*(.8+.2*Math.cos(angle-.8));
          vertices.push(cx+r*Math.cos(angle),y-(ridge?r*.052:0),cz+r*depth*Math.sin(angle));
          tint.set(color).multiplyScalar(value).toArray(colors,colors.length);
          if (row>0) {
            const a=base+(row-1)*segments+i, b=base+(row-1)*segments+(i+1)%segments;
            indices.push(a,b,a+segments,b,b+segments,a+segments);
          }
        }
      });
    }
    draw(part);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setIndex(indices);
    return geo;
  }
  const canopy = lathe(16, part => {
    part([[1,0,.43],[.95,.06,.95],[.7,.27,1.32],[.28,.395,1.1],[0,.43,1.7]],white,0,0,1,true);
    part([[.04,.4,.28],[.026,.48,.58],[0,.485,1.2]],white);
  });
  const coat = lathe(6, part => {
    for (const side of [-1,1]) {
      part([[.062,.045,.5],[.07,.41,.89],[.077,.87,1]],'#323248',side*.095);
      part([[.07,.018,.9],[.068,.108,1]],'#191b2b',side*.095,.038,1.68);
      part([[.048,.84,.7],[.078,1.28,1.1],[.054,1.39,1.5]],'#414760',side*.206);
    }
    part([[.216,.61,.55],[.18,1,.93],[.243,1.36,1.26],[.085,1.48,1.08]],'#555970',0,0,.73);
    part([[.072,1.4,.55],[.126,1.56,.81],[.1,1.71,.65],[0,1.76,.66]],'#543b39');
    part([[.016,1,.6],[.016,2.2,.75]],'#677483',.13,.06);
  });
  const umbrellas=batch('Rain umbrellas',canopy,{vertexColors:true,side:T.DoubleSide});
  const bodies=batch('Crossing pedestrians',coat,{vertexColors:true,side:T.DoubleSide});
  const stride=new T.InstancedBufferAttribute(new Float32Array(count),1);
  stride.setUsage(T.DynamicDrawUsage);
  coat.setAttribute('stride',stride);
  bodies.material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float stride;\n' + shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.z += sign(position.x)*max(0.,.75-position.y)*stride*.37;
    `);
  };
  const shade = new T.CircleGeometry(.53,9);
  shade.rotateX(-Math.PI/2);
  const shadows=batch('Pavement shadows',shade,{color:0x080d1c,transparent:true,opacity:.43,depthWrite:false});
  const coats=[0xa5b1c3,0x82849c,0x54546a,0x98abbb,0x5a6487,0xe5ae97];
  function person(i,x,y,angle,height,radius,step,spin) {
    dummy.position.set(x,.03,-y);
    dummy.rotation.y=angle;
    dummy.scale.setScalar(height);
    dummy.updateMatrix();
    bodies.setMatrixAt(i,dummy.matrix);
    stride.setX(i,step);
    dummy.position.y=1.83*height+.023*Math.abs(step);
    dummy.rotation.y=spin;
    dummy.scale.setScalar(radius);
    dummy.updateMatrix();
    umbrellas.setMatrixAt(i,dummy.matrix);
    dummy.position.y=.028;
    dummy.scale.set(.83,1,1.25);
    dummy.updateMatrix();
    shadows.setMatrixAt(i,dummy.matrix);
  }
  for (let i=0;i<count;i++) {
    const color = i<people.length ? people[i].color : i===people.length ? 0xff3220 : 0x284aff;
    tint.set(color).multiplyScalar(i<people.length ? .66 : 2.8);
    umbrellas.setColorAt(i,tint);
    bodies.setColorAt(i,tint.set(coats[i%coats.length]));
  }
  return ({elapsed,her,him,meet,aft}) => {
    people.forEach((p,i) => {
      const [x,y,step]=walk(p,elapsed,her,him);
      person(i,x,y,Math.atan2(p.dx,-p.dy),p.height,p.radius,step,p.phase+.07*elapsed);
    });
    const phase = Math.sin(elapsed*7);
    person(count-2,...her,2.55,1,.81+.09*meet,phase,elapsed*.5);
    person(count-1,...him,-.59,1.04,.77*(1-.45*aft),-phase,-elapsed*.5);
    stride.needsUpdate=true;
    for (const mesh of [umbrellas,bodies,shadows]) mesh.instanceMatrix.needsUpdate=true;
  };
}

// The lightweight cut keeps the ink and paper look. Project the same lots,
// elevations, traffic and walkers with an orthographic camera. All the
// expensive canvas work is done once on entry, even when playback is paused.
export function createPaper(buildings, streets, inside, crossings, cars) {
  const size = 512, atlas = elevationAtlas(size);
  const ground = document.createElement('canvas');
  const extent = 128;
  ground.width = ground.height = 2048;
  const ctx = ground.getContext('2d'), k = ground.width/(2*extent);
  ctx.setTransform(k,0,0,-k,ground.width/2,ground.height/2);
  ctx.fillStyle = '#545365';
  ctx.fillRect(-extent,-extent,extent*2,extent*2);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const {type,width,path} of streets) {
    if (type<=2) roadLine(ctx,path,width,'#30323c');
  }
  paintJunction(ctx,crossings);
  ctx.fillStyle = '#160e3466';
  ctx.fillRect(-extent,-extent,extent*2,extent*2);
  ctx.globalCompositeOperation = 'lighter';
  for (const [x,y,r,color] of [[-38,18,23,'#568fdf54'],[-10,23,23,'#46b2ff50'],
    [22,12,21,'#f8375650'],[-36,-6,18,'#ffaf6052'],[3,4,14,'#d178be24']]) {
    const glow = ctx.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,color); glow.addColorStop(1,'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  ctx.globalCompositeOperation = 'source-over';
  for (const [x,y,dx,dy,color,bus] of cars) {
    const length=bus?10.8:4.5, w=bus?2.5:1.76;
    ctx.save(); ctx.translate(x,y); ctx.rotate(Math.atan2(dy,dx));
    ctx.fillStyle = bus?'#47a28b':['#202230','#413c58','#d5d6db','#89899c','#853750','#515369'][color];
    ctx.fillRect(-length/2,-w/2,length,w);
    ctx.fillStyle = '#0e1830'; ctx.fillRect(.17*length,-w*.45,.16*length,w*.9);
    ctx.fillStyle = '#ffedc4';
    for (const side of [-1,1]) ctx.fillRect(length*.5,w*.33*side-.13,.21,.26);
    ctx.restore();
  }
  const lots = buildings.filter(b=>!b.mh && b.p.some(([x,y])=>Math.abs(x)<110 && Math.abs(y)<112))
    .map(b=>{
      const spec=landmarkAt(b,inside);
      const path=spec && frontage(b,spec);
      const center=b.p.reduce((v,p)=>[v[0]+p[0]/b.p.length,v[1]+p[1]/b.p.length],[0,0]);
      return {b,spec,path,center};
    });
  const people = walkers(crossings);
  for (const p of people) p.rgb=[p.color>>16,(p.color>>8)&255,p.color&255];

  return function render(g,W,H,{elapsed,phase,aft,target,her,him},brolly) {
    const angle=.27+.21*phase+.11*aft, c=Math.cos(angle), s=Math.sin(angle);
    const tilt=.68+.255*phase, rise=Math.sqrt(1-tilt*tilt);
    const zoom=lerp(Math.min(H/87,W/119),Math.min(H/31,W/34),phase)/(1+aft*.23);
    const ox=W/2-zoom*(c*target[0]+s*target[1]);
    const oy=H/2+zoom*((1-phase)*18-tilt*(s*target[0]-c*target[1]));
    const depth=([x,y])=>tilt*(s*x-c*y);
    const project=(p,h=0)=>[ox+zoom*(c*p[0]+s*p[1]),oy+zoom*(depth(p)-h*rise),0,zoom];
    g.save();
    g.fillStyle='#252037'; g.fillRect(0,0,W,H);
    // North is already up in the ground texture, unlike the raw plan points.
    g.transform(zoom*c,zoom*s*tilt,-zoom*s,zoom*c*tilt,ox,oy);
    g.drawImage(ground,-extent,-extent,2*extent,2*extent);
    g.restore();

    // Transformed image strips keep lettering continuous across angled fronts.
    function wall(path,height,tile) {
      // The paper camera is orthographic. Don't lose the start of a sign
      // on the back of a fold or compress whole letters onto its thin edge.
      const lengths=path.slice(1).map(([x,y],i)=>{
        const dx=x-path[i][0],dy=y-path[i][1];
        return Math.max(0,dx*c+dy*s);
      });
      const total=lengths.reduce((sum,length)=>sum+length,0);
      if (total<.05) return;
      let u=0;
      const drop=height*rise*zoom;
      lengths.forEach((len,i)=>{
        const [x,y]=project(path[i]), [x2,y2]=project(path[i+1]);
        const width=len/total*size;
        if (x2>x && x<W && x2>0 && Math.max(y,y2)>0 && Math.min(y,y2)-drop<H) {
          g.save();
          g.transform(x2-x+.35,y2-y,0,drop,x,y-drop);
          if (tile===SHOPS) {
            const levels=Math.max(1,Math.round(height/8));
            for(let row=0;row<levels;row++) {
              g.drawImage(atlas,size,size,size,.21*size,0,row/levels,1,1/levels);
            }
            g.fillStyle='#120e306b';g.fillRect(0,0,1,1);
          } else if (tile===SIGNS) {
            g.fillStyle='#3f4763';g.fillRect(0,0,1,1);
            g.drawImage(atlas,size*2,size*(1+584/SIZE),size,113*size/SIZE,0,.02,1,.32);
            g.fillStyle='#141a31';g.fillRect(0,.35,1,.38);
            g.fillStyle='#798099';
            for(let j=0;j<5;j++)g.fillRect(j*.249,.34,.023,.44);
          } else {
            g.drawImage(atlas,tile%COLS*size+u,Math.floor(tile/COLS)*size,width,size,0,0,1,1);
          }
          g.restore();
        }
        u+=width;
      });
    }
    for (const p of people) {
      const [x,y]=walk(p,elapsed,her,him);
      const q=project([x,y],1.9);
      if (q[0]<-zoom || q[0]>W+zoom || q[1]<-zoom || q[1]>H+zoom) continue;
      g.fillStyle='#10132a99';
      g.fillRect(q[0]-zoom*.17,q[1],zoom*.34,zoom*rise*1.9);
      brolly(q,p.radius,p.rgb,p.phase+elapsed*.08);
    }
    lots.sort((a,b)=>depth(a.center)-depth(b.center));
    for (const {b,path,spec,center} of lots) {
      // The subdued back faces and roofs read as a single folded sheet.
      for (let i=0; i<b.p.length; i++) {
        const a=b.p[i], end=b.p[(i+1)%b.p.length];
        const [x,y]=project(a), [x2,y2]=project(end);
        if (x2<=x) continue;
        const dy=zoom*rise*b.h;
        g.fillStyle='#292c46';
        g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.lineTo(x2,y2-dy);g.lineTo(x,y-dy);g.fill();
        if (b.h>8 && distance(a,end)>5) wall([a,end],b.h,SHOPS);
        if (b.h===4.6 && distance(a,end)>5) wall([a,end],b.h,SIGNS);
      }
      g.beginPath();
      for (const p of b.p) {
        const [x,y]=project(p,b.h);
        g.lineTo(x,y);
      }
      g.closePath();g.fillStyle='#25273d';g.fill();
      g.lineWidth=1;g.strokeStyle='#777697';g.stroke();
      if (spec) {
        // Flat parapets, vents and access hatches on the large roofs.
        g.save();g.clip();
        const [x,y]=project(center,b.h);
        g.transform(zoom*c,zoom*s*tilt,zoom*s,-zoom*c*tilt,x,y);
        for (let i=-4; i<=4; i++) {
          g.fillStyle='#35374e';g.fillRect(i*3,-5,2.65,9);
          g.fillStyle='#1b2034';g.fillRect(i*3+.22,-4,2.2,7);
          g.fillStyle='#4b4d64';
          for (let j=0; j<10; j++) g.fillRect(i*3+.25,-3.8+j*.66,2,.32);
        }
        g.restore();
        wall(path,b.h,spec.tile);
      }
    }
    const [a,b]=gate.map(p=>project(p,6.98));
    const height=zoom*rise*2.13;
    g.save();
    g.fillStyle='#47455b';
    for (const [x,y] of [a,b]) g.fillRect(x,y,.22*zoom,zoom*rise*7);
    g.transform(b[0]-a[0],b[1]-a[1],0,height,a[0],a[1]);
    g.drawImage(atlas,size*2,size,size,size*.30,0,0,1,1);
    g.restore();
    return [project(her,2),project(him,2)];
  };
}
