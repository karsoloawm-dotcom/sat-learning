import { lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');

// Public runtime files only. Keep this list in sync with index.html, module
// imports and the scene IDs in assets/dream-lantern/shots.json.
const courtyardFile = 'assets/courtyard/Suzume - courtyard walkthrough.html';
const files = [
  courtyardFile,
  'index.html',
  'byo3d-scene.txt',
  'byo3d-scene-hq.txt',
  'grand-piano.1.txt', // Built-in playable SoundFont, split into two text chunks.
  'grand-piano.2.txt',
  'reaper-girl.txt',
  'reaper-girl-v4.txt',
  'assets/unmei-buildings/1-house.glb',
  'assets/unmei-buildings/10-convenience-store.glb',
  'assets/unmei-buildings/11-coin-laundry.glb',
  'assets/unmei-buildings/12-stop-sign.glb',
  'assets/unmei-buildings/13-scramble-glass-corner.glb',
  'assets/unmei-buildings/14-scramble-dark-glass-store.glb',
  'assets/unmei-buildings/15-station-front-screens.glb',
  'assets/unmei-buildings/16-center-gai-wedge.glb',
  'assets/unmei-buildings/17-silver-cylinder-mall.glb',
  'assets/unmei-buildings/2-koenji-shop.glb',
  'assets/unmei-buildings/3-shibuya-midrise.glb',
  'assets/unmei-buildings/4-minato-skyscraper.glb',
  'assets/unmei-buildings/5-apartment-mansion.glb',
  'assets/unmei-buildings/6-wooden-house.glb',
  'assets/unmei-buildings/7-modern-townhouse.glb',
  'assets/unmei-buildings/8-apaato.glb',
  'assets/unmei-buildings/9-ramen-shop.glb',
  'assets/unmei-buildings/detail.mjs',
  'assets/unmei-buildings/tomare.webp',
  'assets/dream-lantern/dream-lantern.mjs',
  'assets/dream-lantern/ink.mjs',
  'assets/dream-lantern/itomori-clip-details.mjs',
  'assets/dream-lantern/itomori-landmarks.mjs',
  'assets/dream-lantern/itomori-power.mjs',
  'assets/dream-lantern/itomori-town.mjs',
  'assets/dream-lantern/itomori-walk.css',
  'assets/dream-lantern/itomori-walk.mjs',
  'assets/dream-lantern/kit.mjs',
  'assets/dream-lantern/lake.glb',
  'assets/dream-lantern/shots.json',
  'assets/dream-lantern/timing.json',
  'assets/dream-lantern/timing.mjs',
  'assets/dream-lantern/transitions.mjs',
  'assets/dream-lantern/walk.html',
  'assets/dream-lantern/scenes/_fallback.mjs',
  'assets/dream-lantern/scenes/_template.mjs',
  'assets/dream-lantern/scenes/city.mjs',
  'assets/dream-lantern/scenes/city/cloud-day.webp',
  'assets/dream-lantern/scenes/city/cloud-night.webp',
  'assets/dream-lantern/scenes/city/lookout.webp',
  'assets/dream-lantern/scenes/cord.mjs',
  'assets/dream-lantern/scenes/lake.mjs',
  'assets/dream-lantern/scenes/lanterns.mjs',
  'assets/dream-lantern/scenes/pages.mjs',
  'assets/dream-lantern/scenes/rail.mjs',
  'assets/dream-lantern/scenes/rooms.mjs',
  'assets/dream-lantern/scenes/shadows.mjs',
  'assets/dream-lantern/scenes/sky.mjs',
  'assets/dream-lantern/scenes/sky/cloud-deck.webp',
  'assets/dream-lantern/scenes/sky/cloud-relief.webp',
  'assets/dream-lantern/scenes/stairs.mjs',
  'assets/hanako/anatomy.mjs',
  'assets/hanako/faces.mjs',
  'assets/hanako/hanako-rig-2.txt',
  'assets/mansion/afterlife-encounters.mjs',
  'assets/mansion/afterlife-hollower.mjs',
  'assets/mansion/afterlife-mansion.mjs',
  'assets/mansion/afterlife-night.mjs',
  'assets/mansion/afterlife-set-pieces.mjs',
  'assets/mansion/bath-death.mjs',
  'assets/mansion/bell-and-portrait.json',
  'assets/mansion/blade-death.mjs',
  'assets/mansion/hollower-feed.mjs',
  'assets/mansion/hollower-head.mjs',
  'assets/mansion/hollower-rebirth.mjs',
  'assets/mansion/hollower-rig.mjs',
  'assets/mansion/hollower-torso.mjs',
  'assets/mansion/keeper-hunt.mjs',
  'assets/mansion/mansion-interior.mjs',
  'assets/mansion/stair-performance.mjs',
  'assets/mansion/stair-sound.mjs',
  'assets/nagi-mori/Nagi Mori.glb',
  'assets/nagi-mori/afterlife-nagi.mjs',
  'assets/nagi-mori/nagi-anatomy.mjs',
  'assets/nagi-mori/nagi-face.mjs',
  'assets/nagi-mori/nagi-white-thing.mjs',
  // We will be okay: runtime files only. The soundtrack comes from the Sounds slot egg_weokay; the .blend files,
  // atlas JPGs (embedded in the GLBs) and build-tokyo.py stay out.
  'assets/we-will-be-okay/we-will-be-okay.mjs',
  'assets/we-will-be-okay/player.css',
  'assets/we-will-be-okay/film.mjs',
  'assets/we-will-be-okay/cinema.mjs',
  'assets/we-will-be-okay/city-life.mjs',
  'assets/we-will-be-okay/city-fireworks.mjs',
  'assets/we-will-be-okay/city-lights.mjs',
  'assets/we-will-be-okay/city-signs.mjs',
  'assets/we-will-be-okay/city-traffic.mjs',
  'assets/we-will-be-okay/grade.mjs',
  'assets/we-will-be-okay/district-grade.mjs',
  'assets/we-will-be-okay/tokyo.mjs',
  'assets/we-will-be-okay/commuter-train.mjs',
  'assets/we-will-be-okay/rooftop.mjs',
  'assets/we-will-be-okay/rooftop-explore.mjs',
  'assets/we-will-be-okay/rooftop-explore.css',
  'assets/we-will-be-okay/rooftop-rain.mjs',
  'assets/we-will-be-okay/rooftop-surface.mjs',
  'assets/we-will-be-okay/rooftop-drops.mjs',
  'assets/we-will-be-okay/rooftop-audio.mjs',
  'assets/we-will-be-okay/audio/CREDITS.md',
  'assets/we-will-be-okay/audio/rain.m4a',
  'assets/we-will-be-okay/audio/concrete.m4a',
  'assets/we-will-be-okay/audio/metal.m4a',
  'assets/we-will-be-okay/audio/step.m4a',
  'assets/we-will-be-okay/opening.webp',
  'assets/we-will-be-okay/graphics.mjs',
  'assets/we-will-be-okay/flight.mjs',
  'assets/we-will-be-okay/city.mjs',
  'assets/we-will-be-okay/storm.mjs',
  'assets/we-will-be-okay/scenes.mjs',
  'assets/we-will-be-okay/vendor/three.module.min.mjs',
  'assets/we-will-be-okay/vendor/GLTFLoader.mjs',
  'assets/we-will-be-okay/vendor/BufferGeometryUtils.mjs',
  'assets/we-will-be-okay/vendor/THREE-LICENSE.txt',
  'assets/we-will-be-okay/3d/overgrown-rooftop.glb',
  'assets/we-will-be-okay/3d/overgrown-rooftop-ultra.glb',
  'assets/we-will-be-okay/3d/tabata.glb',
  'assets/we-will-be-okay/3d/commuter-train.glb',
  'assets/we-will-be-okay/3d/tabata-ultra.glb',
  'assets/we-will-be-okay/3d/tokyo.glb',
  'assets/we-will-be-okay/3d/tokyo-ultra.glb',
];
// Netlify recommends deploy files of 10 MB or less. MV models above PART are written as numbered parts, listed in
// 3d/parts.json, which assets/we-will-be-okay/tokyo.mjs joins again.
const PART = 9 * 1024 ** 2;
const LIMIT = 10 * 1000 ** 2;
const splitDir = 'assets/we-will-be-okay/3d/';

// Serve a dedicated page for missing paths.
const notFound = '<!doctype html><meta charset="utf-8"><title>Page not found</title><h1>Page not found</h1>\n';
// Omit the optional train sound and anime voice clip embedded in the source.
const index = (await readFile(join(root, 'index.html'), 'utf8'))
  .replace('const hosted = false; // The static build ships without optional sound files.', 'const hosted = true;')
  .replace(/^const (?:TRN_SND|TRN_GLTV)="data:audio\/[^"\r\n]+";\r?\n/gm, '');

// The offline copy embeds Three.js. The hosted frame imports the same pinned module already shipped by the site.
const offlineCourtyard = await readFile(join(root, courtyardFile), 'utf8');
const courtyard = offlineCourtyard.replace(
  /<script type="text\/plain" id="three">[\s\S]*?<\/script>/,
  '<script type="text/plain" id="three" data-module="../we-will-be-okay/vendor/three.module.min.mjs"></script>'
);
if (courtyard === offlineCourtyard) throw new Error('Courtyard Three.js payload missing.');
const runtimeText = new Map([['index.html', index], [courtyardFile, courtyard]]);

let bytes = Buffer.byteLength(notFound);
for (const file of files) {
  const stat = await lstat(join(root, file));
  if (!stat.isFile()) throw new Error(`${file} must be a regular file.`);
  const size = runtimeText.has(file) ? Buffer.byteLength(runtimeText.get(file)) : stat.size;
  bytes += size;
}

await rm(output, { recursive: true, force: true });
const parts = {};
let fileCount = 2; // 404.html and parts.json
for (const file of files) {
  const target = join(output, file);
  await mkdir(dirname(target), { recursive: true });
  const data = runtimeText.has(file) ? Buffer.from(runtimeText.get(file)) : await readFile(join(root, file));
  if (file.startsWith(splitDir) && data.length > PART) {
    const name = file.slice(splitDir.length);
    parts[name] = Math.ceil(data.length / PART);
    for (let i = 0; i < parts[name]; i++) await writeFile(`${target}.${i}`, data.subarray(i * PART, (i + 1) * PART));
    fileCount += parts[name];
    continue;
  }
  if (data.length > LIMIT) throw new Error(`${file} is ${(data.length / 1000 ** 2).toFixed(1)} MB, above Netlify's 10 MB per-file guidance.`);
  await writeFile(target, data);
  fileCount++;
}
await writeFile(join(output, splitDir, 'parts.json'), JSON.stringify(parts));
await writeFile(join(output, '404.html'), notFound);

console.log(`Built dist/ with ${fileCount} files (${(bytes / 1024 ** 2).toFixed(2)} MiB).`);
