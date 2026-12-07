#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_HTML = 'assets/courtyard/Suzume - courtyard walkthrough.html';
const PLAYWRIGHT_VERSION = '1.56.1';
const SCRIPT = fileURLToPath(import.meta.url);
const VIEWPORT = { width: 1920, height: 1080 };

/**
 * Six remake viewpoints:
 * When the remake build exposes `window.courtyardViews` / `window.applyCourtyardView`,
 * those layout-computed camera poses are used directly. The fallback poses below
 * keep the harness runnable on earlier `ao/courtyard/base` / `horizon-light` builds.
 */
const VIEWPOINTS = [
  { id: 'entry', label: 'Entry view', fallbackMode: 'meadow-start' },
  { id: 'hero', label: 'Hero view', fallbackMode: 'world', from: [0, 0.42, 0.77], target: [0, 1.35, -9] },
  { id: 'door-back', label: 'Door looking back', fallbackMode: 'world', from: [0.65, 1.55, -8.3], target: [0, 1.35, 12] },
  { id: 'overview', label: 'Overview under ribs', fallbackMode: 'overview' },
  { id: 'ring-arcade', label: 'Ring-arcade close-up', fallbackMode: 'collapse-relative', from: [2.8, -7.6], target: [-0.3, -3.3], targetY: 0.83 },
  {
    id: 'wading-ripple',
    label: 'Wading ripple close-up',
    fallbackMode: 'world',
    from: [0, 1.25, -4.4],
    target: [0, 0.0, -6.2],
    fallbackRipples: [[0, -6.2, 0.35], [0.18, -5.7, 0.7]],
  },
];

const VARIANT_ALIASES = {
  day: 'daytime',
  daytime: 'daytime',
  night: 'midnight',
  midnight: 'midnight',
};

function defaultScratchRoot() {
  if (process.env.COURTYARD_SCRATCH_DIR) return path.resolve(process.env.COURTYARD_SCRATCH_DIR);
  if (process.platform === 'win32' && fs.existsSync('D:\\')) {
    return path.join('D:\\', 'ao-scratch', 'courtyard-capture');
  }
  return path.join(os.tmpdir(), 'courtyard-capture');
}

function help() {
  console.log(`Suzume flooded-courtyard capture & perf tool

Usage:
  node tools/courtyard-capture.mjs [options]

Options:
  --out <dir>         Output directory for stills, contact sheet, and perf logs
                      (default: D:\\ao-scratch\\courtyard-capture on Windows if D:\\ exists, else <tmpdir>/courtyard-capture)
  --variants <list>   Comma-separated variants: daytime,midnight (default: daytime,midnight)
  --viewpoints <list> Comma-separated viewpoint IDs (default: all 6)
                      IDs: ${VIEWPOINTS.map((v) => v.id).join(', ')}
  --frames <n>        Frame samples per viewpoint for perf stats (default: 30)
  --warmup <n>        Warmup frames before measuring (default: 6)
  --still-time <sec>  Fixed scene clock (seconds) pinned before each still (default: 0)
  --html <path>       Courtyard HTML path relative to repo root
                      (default: ${DEFAULT_HTML})
  --build-id <id>     Short source commit/build label for contact sheet and perf log
  --channel <name>    Optional Playwright browser channel (e.g. chrome)
  --gpu               Use hardware GPU flags instead of SwiftShader software WebGL
  --keep-hud          Keep on-screen HUD elements visible in screenshots
  --require-midnight  Fail if the day/midnight switch is not wired yet
  --help, -h          Show this help
`);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--gpu') args.gpu = true;
    else if (arg === '--keep-hud') args.keepHud = true;
    else if (arg === '--require-midnight') args.requireMidnight = true;
    else if (['--out', '--variants', '--viewpoints', '--frames', '--warmup', '--still-time', '--html', '--build-id', '--channel'].includes(arg)) {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`Missing value for ${arg}`);
      const keyMap = { '--build-id': 'buildId', '--still-time': 'stillTime' };
      const key = keyMap[arg] || arg.slice(2);
      args[key] = argv[++i];
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return args;
}

function npmCli() {
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    process.env.npm_execpath,
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.resolve(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function bootstrapPlaywright(argv, env) {
  if (process.env.COURTYARD_PLAYWRIGHT_BOOTSTRAPPED === '1') return null;
  const cli = npmCli();
  if (!cli) throw new Error('npm was not found next to Node.js. Install Node.js with npm, then retry.');
  const child = spawnSync(process.execPath, [
    cli,
    'exec',
    '--yes',
    `--package=playwright@${PLAYWRIGHT_VERSION}`,
    '--',
    process.execPath,
    SCRIPT,
    ...argv,
  ], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...env, COURTYARD_PLAYWRIGHT_BOOTSTRAPPED: '1' },
  });
  if (child.error) throw child.error;
  return child.status ?? 1;
}

function findPlaywright() {
  const require = createRequire(import.meta.url);
  const isUsable = (api) => {
    try { return fs.existsSync(api.chromium.executablePath()); } catch { return false; }
  };
  try {
    const local = require('playwright');
    if (isUsable(local) || require('playwright/package.json').version === PLAYWRIGHT_VERSION) return local;
  } catch {}

  const pathCandidates = [];
  for (const entry of (process.env.PATH || '').split(path.delimiter)) {
    const bin = path.join(entry, process.platform === 'win32' ? 'playwright.cmd' : 'playwright');
    if (!fs.existsSync(bin)) continue;
    const candidate = path.resolve(entry, '..', 'playwright');
    try {
      const packageRequire = createRequire(path.join(candidate, 'package.json'));
      const api = packageRequire('playwright');
      const version = packageRequire('./package.json').version;
      if (version === PLAYWRIGHT_VERSION) return api;
      if (isUsable(api)) pathCandidates.push(api);
    } catch {}
  }
  if (pathCandidates.length) return pathCandidates[0];

  const cacheDirs = [
    process.env.npm_config_cache,
    process.env.NPM_CONFIG_CACHE,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'npm-cache'),
    path.join(os.homedir(), '.npm'),
  ].filter(Boolean).map((cache) => path.join(cache, '_npx'));
  const cached = [];
  for (const cacheDir of new Set(cacheDirs)) {
    let entries = [];
    try { entries = fs.readdirSync(cacheDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()); } catch {}
    for (const entry of entries) {
      const packageJson = path.join(cacheDir, entry.name, 'node_modules', 'playwright', 'package.json');
      if (!fs.existsSync(packageJson)) continue;
      try {
        const packageRequire = createRequire(packageJson);
        const api = packageRequire('playwright');
        const version = packageRequire('./package.json').version;
        cached.push({ api, version });
      } catch {}
    }
  }
  const ready = cached.find(({ api }) => isUsable(api));
  if (ready) return ready.api;
  const pinned = cached.find(({ version }) => version === PLAYWRIGHT_VERSION);
  if (pinned) return pinned.api;
  return null;
}

function mimeType(file) {
  const ext = path.extname(file).toLowerCase();
  return ({
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav',
    '.glb': 'model/gltf-binary',
  })[ext] || 'application/octet-stream';
}

function startServer() {
  const server = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch { res.writeHead(400).end('Bad request'); return; }
    if (pathname === '/') pathname = `/${DEFAULT_HTML}`;
    const file = path.resolve(ROOT, `.${pathname}`);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== ROOT) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(file, (error, body) => {
      if (error) {
        res.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Not found');
        return;
      }
      res.writeHead(200, { 'content-type': mimeType(file), 'cache-control': 'no-store' });
      res.end(body);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, origin: `http://127.0.0.1:${address.port}` });
    });
  });
}

const NATIVE_ADAPTER_HOOK = `
window.__courtyardCapture = {
  ready() {
    if (window.courtyardReady === true) return true;
    const enter = document.getElementById('enter');
    return Boolean(
      typeof window.setCourtyardView === 'function' &&
      enter && !enter.disabled
    );
  },
  isPlaying() {
    return document.body.classList.contains('playing') || Boolean(window.courtyardPlaying);
  },
  hasNativeRemakeViews() {
    return Boolean(typeof window.applyCourtyardView === 'function' || window.courtyardViews);
  },
  applyViewpoint(vp) {
    this._currentView = vp;
    if (typeof window.applyCourtyardView === 'function') {
      window.applyCourtyardView(vp.id);
      return;
    }
    const views = typeof window.getCourtyardViews === 'function'
      ? window.getCourtyardViews()
      : window.courtyardViews;
    const preset = views && views[vp.id];
    if (preset && typeof window.setCourtyardView === 'function') {
      window.setCourtyardView(preset.pos, preset.target, preset);
      this._currentPreset = preset;
      return;
    }
    throw new Error('Remake viewpoint missing on window.courtyardViews: ' + vp.id);
  },
  hasVariantSwitch() {
    return typeof window.setCourtyardLighting === 'function';
  },
  setVariant(variant) {
    const lightingMode = variant === 'midnight' ? 'midnight' : 'day';
    if (typeof window.setCourtyardLighting === 'function') {
      window.setCourtyardLighting(lightingMode);
      const confirmed = window.courtyardLighting?.mode;
      if (confirmed && confirmed !== lightingMode) {
        throw new Error('Expected courtyardLighting.mode=' + lightingMode + ', got ' + confirmed);
      }
      return { supported: true, method: 'window.setCourtyardLighting', confirmedMode: confirmed || lightingMode };
    }
    return { supported: variant === 'daytime', method: variant === 'daytime' ? 'default-daytime' : null };
  },
  async freezeStill(clockSeconds = 0) {
    if (typeof window.setCourtyardClock === 'function') {
      window.setCourtyardClock(clockSeconds);
    }
    const preset = this._currentPreset;
    const ripples = preset?.ripples || this._currentView?.fallbackRipples;
    if (ripples && typeof window.triggerCourtyardRipple === 'function') {
      for (const [x, z, age] of ripples) {
        window.triggerCourtyardRipple(x, z, age ?? 0.35);
      }
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  },
  unfreezeClock() {
    if (typeof window.setCourtyardClock === 'function') {
      window.setCourtyardClock(null);
    }
  },
  async measureFrames(sampleCount = 30, warmup = 6) {
    const samples = [];
    await new Promise((resolve) => {
      let remainingWarmup = warmup;
      let prev = null;
      function tick(now) {
        if (remainingWarmup > 0) {
          remainingWarmup--;
          prev = now;
          requestAnimationFrame(tick);
          return;
        }
        if (prev !== null) samples.push(now - prev);
        prev = now;
        if (samples.length >= sampleCount) {
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    const canvas = document.getElementById('view') || document.querySelector('canvas');
    const gl = canvas && (canvas.getContext('webgl2') || canvas.getContext('webgl'));
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const glRenderer = gl ? (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : 'unknown';
    const info = window.courtyardRenderStats || {};
    return {
      samples,
      calls: info.calls ?? 0,
      triangles: info.triangles ?? 0,
      glRenderer: String(glRenderer || 'unknown'),
    };
  },
};
`;

const CAPTURE_HOOK = `
window.__courtyardOverhead = false;
window.__courtyardFreePos = null;
window.__courtyardFrozenClock = null;

function __courtyardPos(across, toward) {
  const c = collapseView.center;
  const o = collapseView.out;
  const t = collapseView.tangent;
  return [c.x + t.x * across + o.x * toward, c.z + t.z * across + o.z * toward];
}

function __courtyardFindVariantControl(variant) {
  const directSelectors = variant === 'midnight'
    ? ['#midnight', '#nightMode', '[data-variant="midnight"]', '[data-time="midnight"]', '[data-mode="midnight"]']
    : ['#daytime', '#dayMode', '[data-variant="daytime"]', '[data-time="daytime"]', '[data-mode="daytime"]'];
  for (const sel of directSelectors) {
    const el = document.querySelector(sel);
    if (el) return { el, kind: 'direct' };
  }
  const toggleSelectors = ['#dayNight', '#timeSwitch', '#timeMode', '#variantToggle', '#modeToggle'];
  for (const sel of toggleSelectors) {
    const el = document.querySelector(sel);
    if (el) return { el, kind: 'toggle' };
  }
  const buttons = [...document.querySelectorAll('button, [role="button"], input[type="checkbox"]')];
  const matcher = variant === 'midnight' ? /midnight|night/i : /daytime|daylight|\bday\b/i;
  for (const btn of buttons) {
    const text = (btn.textContent || '') + ' ' + (btn.getAttribute('aria-label') || '') + ' ' + (btn.title || '');
    if (matcher.test(text)) return { el: btn, kind: 'text' };
  }
  return null;
}

window.__courtyardCapture = {
  ready() {
    const enter = document.getElementById('enter');
    return Boolean(
      typeof scene !== 'undefined' &&
      typeof camera !== 'undefined' &&
      typeof renderer !== 'undefined' &&
      typeof collapseView !== 'undefined' &&
      enter && !enter.disabled
    );
  },
  isPlaying() {
    return typeof playing !== 'undefined' ? Boolean(playing) : false;
  },
  hasNativeRemakeViews() {
    return Boolean(typeof window.applyCourtyardView === 'function' || window.courtyardViews);
  },
  setOverhead(on) {
    window.__courtyardOverhead = Boolean(on);
    window.__courtyardFreePos = null;
    if (typeof reflectionTimer !== 'undefined') reflectionTimer = Infinity;
  },
  setView3D(pos, target) {
    window.__courtyardOverhead = false;
    window.__courtyardFreePos = [pos[0], pos[1], pos[2]];
    eye.set(pos[0], pos[1], pos[2]);
    const vec = new T.Vector3(target[0], target[1], target[2]).sub(eye).normalize();
    yaw = Math.atan2(-vec.x, -vec.z);
    pitch = Math.asin(T.MathUtils.clamp(vec.y, -0.999, 0.999));
    if (typeof reflectionTimer !== 'undefined') reflectionTimer = Infinity;
  },
  setView(p, target) {
    this.setView3D([p[0], 1.62 + floorAt(p[0], p[1]), p[1]], target);
    window.__courtyardFreePos = null;
  },
  setMeadowStart() {
    window.__courtyardOverhead = false;
    window.__courtyardFreePos = null;
    const { center, out, tangent } = collapseView;
    const start = center.clone().addScaledVector(out, -12).addScaledVector(tangent, 2.7);
    eye.set(start.x, 1.62 + floorAt(start.x, start.z), start.z);
    const toward = center.clone().sub(start);
    yaw = Math.atan2(-toward.x, -toward.z);
    pitch = -0.105;
    if (typeof reflectionTimer !== 'undefined') reflectionTimer = Infinity;
  },
  applyViewpoint(vp) {
    this._currentView = vp;
    if (typeof window.applyCourtyardView === 'function') {
      window.applyCourtyardView(vp.id);
      return;
    }
    const views = typeof window.getCourtyardViews === 'function'
      ? window.getCourtyardViews()
      : window.courtyardViews;
    const preset = views && views[vp.id];
    if (preset && typeof window.setCourtyardView === 'function') {
      window.setCourtyardView(preset.pos, preset.target, preset);
      this._currentPreset = preset;
      return;
    }
    const mode = vp.fallbackMode || vp.mode;
    if (mode === 'overview') {
      this.setOverhead(true);
      return;
    }
    if (mode === 'meadow-start') {
      this.setMeadowStart();
      return;
    }
    if (mode === 'collapse-relative') {
      const from = __courtyardPos(vp.from[0], vp.from[1]);
      const to = __courtyardPos(vp.target[0], vp.target[1]);
      this.setView(from, [to[0], vp.targetY, to[1]]);
      return;
    }
    if (mode === 'world') {
      this.setView3D(vp.from, vp.target);
      return;
    }
    throw new Error('Unknown viewpoint mode: ' + mode);
  },
  hasVariantSwitch() {
    if (typeof window.setCourtyardLighting === 'function') return true;
    if (typeof window.setCourtyardMode === 'function' ||
        typeof window.__courtyardSetMode === 'function' ||
        typeof window.Courtyard?.setVariant === 'function' ||
        typeof window.setTimeOfDay === 'function') {
      return true;
    }
    return Boolean(__courtyardFindVariantControl('midnight'));
  },
  setVariant(variant) {
    const lightingMode = variant === 'midnight' ? 'midnight' : 'day';
    if (typeof window.setCourtyardLighting === 'function') {
      window.setCourtyardLighting(lightingMode);
      const confirmed = window.courtyardLighting?.mode;
      if (confirmed && confirmed !== lightingMode) {
        throw new Error('Expected courtyardLighting.mode=' + lightingMode + ', got ' + confirmed);
      }
      if (typeof reflectionTimer !== 'undefined') reflectionTimer = Infinity;
      if (typeof renderer !== 'undefined' && renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
      return { supported: true, method: 'window.setCourtyardLighting', confirmedMode: confirmed || lightingMode };
    }
    if (typeof window.setCourtyardMode === 'function') {
      window.setCourtyardMode(variant);
      return { supported: true, method: 'window.setCourtyardMode' };
    }
    if (typeof window.__courtyardSetMode === 'function') {
      window.__courtyardSetMode(variant);
      return { supported: true, method: 'window.__courtyardSetMode' };
    }
    if (typeof window.Courtyard?.setVariant === 'function') {
      window.Courtyard.setVariant(variant);
      return { supported: true, method: 'window.Courtyard.setVariant' };
    }
    if (typeof window.setTimeOfDay === 'function') {
      window.setTimeOfDay(variant);
      return { supported: true, method: 'window.setTimeOfDay' };
    }
    const ctrl = __courtyardFindVariantControl(variant);
    if (ctrl) {
      if (ctrl.kind === 'toggle') {
        const pressed = ctrl.el.getAttribute('aria-pressed') === 'true' || ctrl.el.dataset.variant === 'midnight' || ctrl.el.dataset.time === 'midnight';
        const wantMidnight = variant === 'midnight';
        if (pressed !== wantMidnight) ctrl.el.click();
      } else {
        ctrl.el.click();
      }
      return { supported: true, method: 'dom:' + (ctrl.el.id || ctrl.el.tagName) };
    }
    return { supported: variant === 'daytime', method: variant === 'daytime' ? 'default-daytime' : null };
  },
  async freezeStill(clockSeconds = 0) {
    window.__courtyardFrozenClock = clockSeconds;
    elapsed = clockSeconds;
    time.value = clockSeconds;
    waterMat.uniforms.clock.value = clockSeconds;
    const ripples = this._currentPreset?.ripples || this._currentView?.fallbackRipples;
    if (ripples) {
      for (const [x, z, age] of ripples) {
        if (typeof window.triggerCourtyardRipple === 'function') {
          window.triggerCourtyardRipple(x, z, age ?? 0.35);
        } else if (typeof splash === 'function') {
          splash(x, z, clockSeconds - (age ?? 0.35));
        }
      }
      if (typeof moveDrops === 'function') moveDrops(clockSeconds);
    }
    if (typeof reflectionTimer !== 'undefined') reflectionTimer = Infinity;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  },
  unfreezeClock() {
    window.__courtyardFrozenClock = null;
  },
  async measureFrames(sampleCount = 30, warmup = 6) {
    const samples = [];
    await new Promise((resolve) => {
      let remainingWarmup = warmup;
      let prev = null;
      function tick(now) {
        if (remainingWarmup > 0) {
          remainingWarmup--;
          prev = now;
          requestAnimationFrame(tick);
          return;
        }
        if (prev !== null) samples.push(now - prev);
        prev = now;
        if (samples.length >= sampleCount) {
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const glRenderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return {
      samples,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      glRenderer: String(glRenderer || 'unknown'),
    };
  },
};
`;

function injectCaptureHook(html) {
  const hasNativeHooks = html.includes('setCourtyardView') && html.includes('setCourtyardClock');
  const scriptEnd = html.lastIndexOf('</script>');
  if (scriptEnd === -1) throw new Error('Could not find closing </script> tag in courtyard HTML');
  if (hasNativeHooks) {
    return `${html.slice(0, scriptEnd)}\n${NATIVE_ADAPTER_HOOK}\n${html.slice(scriptEnd)}`;
  }

  const clockAnchor = /([ \t]*)time\.value=reduced\.matches\?0:elapsed;\r?\n[ \t]*waterMat\.uniforms\.clock\.value=elapsed;/;
  const clockMatches = html.match(new RegExp(clockAnchor.source, 'g')) || [];
  if (clockMatches.length !== 1) {
    throw new Error(`Expected exactly 1 clock injection point, found ${clockMatches.length}`);
  }
  const clockPatch = `$1if(window.__courtyardFrozenClock!==null){\n$1  elapsed=window.__courtyardFrozenClock;\n$1  time.value=window.__courtyardFrozenClock;\n$1  waterMat.uniforms.clock.value=window.__courtyardFrozenClock;\n$1}else{\n$1  time.value=reduced.matches?0:elapsed;\n$1  waterMat.uniforms.clock.value=elapsed;\n$1}`;

  const cameraAnchor = '  camera.updateMatrixWorld();';
  const cameraCount = html.split(cameraAnchor).length - 1;
  if (cameraCount !== 1) {
    throw new Error(`Expected exactly 1 "${cameraAnchor}" injection point, found ${cameraCount}`);
  }
  const overviewPatch = `  if(window.__courtyardOverhead){
    camera.position.set(0,149,93);camera.lookAt(0,0,-9);
  }else if(window.__courtyardFreePos){
    eye.set(window.__courtyardFreePos[0],window.__courtyardFreePos[1],window.__courtyardFreePos[2]);
    camera.position.copy(eye);
  }
  camera.updateMatrixWorld();`;
  const patched = html.replace(clockAnchor, clockPatch).replace(cameraAnchor, overviewPatch);
  const patchedEnd = patched.lastIndexOf('</script>');
  return `${patched.slice(0, patchedEnd)}\n${CAPTURE_HOOK}\n${patched.slice(patchedEnd)}`;
}

function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function summarizeSamples(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const medianMs = quantile(sorted, 0.5);
  const p95Ms = quantile(sorted, 0.95);
  const minMs = sorted[0] ?? 0;
  const maxMs = sorted[sorted.length - 1] ?? 0;
  const meanMs = sorted.length ? sum / sorted.length : 0;
  const estFps = medianMs > 0 ? 1000 / medianMs : 0;
  return {
    sampleCount: sorted.length,
    medianMs: Number(medianMs.toFixed(2)),
    p95Ms: Number(p95Ms.toFixed(2)),
    minMs: Number(minMs.toFixed(2)),
    maxMs: Number(maxMs.toFixed(2)),
    meanMs: Number(meanMs.toFixed(2)),
    estFps: Number(estFps.toFixed(1)),
  };
}

function resolveBuildMeta(htmlAbs, isInsideRoot, explicitBuildId) {
  const htmlHash = crypto
    .createHash('sha256')
    .update(fs.readFileSync(htmlAbs))
    .digest('hex')
    .slice(0, 8);
  let gitRev = null;
  if (isInsideRoot) {
    const res = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
    if (res.status === 0) gitRev = (res.stdout || '').trim() || null;
  }
  const buildId = explicitBuildId || (gitRev ? `${gitRev} (html:${htmlHash})` : `html:${htmlHash}`);
  return { buildId, gitRev, htmlHash };
}

function formatPerfMarkdown(report) {
  const lines = [
    '# Courtyard Capture Performance Log',
    '',
    `- **Captured at:** ${report.capturedAt}`,
    `- **Build ID:** \`${report.buildId}\``,
    `- **Build:** \`${report.htmlPath}\``,
    `- **Viewport:** ${report.viewport.width}x${report.viewport.height}`,
    `- **WebGL renderer:** \`${report.glRenderer}\``,
    `- **Variants captured:** ${report.variantsCaptured.join(', ')}`,
  ];
  if (report.midnightStatus) {
    lines.push(`- **Midnight variant:** ${report.midnightStatus}`);
  }
  lines.push(
    '',
    '| Variant | Viewpoint | Samples | Median (ms) | p95 (ms) | Min (ms) | Max (ms) | Est. FPS | Draw Calls | Triangles |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  );
  for (const row of report.entries) {
    lines.push(
      `| ${row.variant} | ${row.label} (\`${row.id}\`) | ${row.sampleCount} | ${row.medianMs.toFixed(2)} | ${row.p95Ms.toFixed(2)} | ${row.minMs.toFixed(2)} | ${row.maxMs.toFixed(2)} | ${row.estFps.toFixed(1)} | ${row.calls} | ${row.triangles.toLocaleString('en-US')} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

async function makeContactSheet(context, frames, output, meta) {
  const columns = Math.min(3, Math.max(1, frames.length));
  const rows = Math.ceil(frames.length / columns);
  const thumbW = 640;
  const thumbH = 360;
  const labelH = 40;
  const headerH = 44;
  const sheet = await context.newPage();
  await sheet.setViewportSize({ width: columns * thumbW, height: headerH + rows * (thumbH + labelH) });
  try {
    await sheet.setContent('<!doctype html><html><body style="margin:0;background:#10131c;color:#f5f5f5;font:14px system-ui,sans-serif"></body></html>');
    const data = frames.map((frame) => ({
      image: fs.readFileSync(frame.file).toString('base64'),
      title: `${frame.variant} · ${frame.label}`,
      metrics: `med ${frame.medianMs.toFixed(1)} ms | p95 ${frame.p95Ms.toFixed(1)} ms`,
    }));
    await sheet.evaluate(({ items, cols, width, height, labelHeight, headerHeight, headerLeft, headerRight }) => {
      const canvas = document.createElement('canvas');
      canvas.width = cols * width;
      canvas.height = headerHeight + Math.ceil(items.length / cols) * (height + labelHeight);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#10131c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#161b28';
      ctx.fillRect(0, 0, canvas.width, headerHeight);
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillStyle = '#f5f5f5';
      ctx.textAlign = 'left';
      ctx.fillText(headerLeft, 14, 27);
      ctx.fillStyle = '#9db4c8';
      ctx.textAlign = 'right';
      ctx.fillText(headerRight, canvas.width - 14, 27);
      return Promise.all(items.map((item, index) => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const x = (index % cols) * width;
          const y = headerHeight + Math.floor(index / cols) * (height + labelHeight);
          ctx.drawImage(img, x, y, width, height);
          ctx.fillStyle = '#10131c';
          ctx.fillRect(x, y + height, width, labelHeight);
          ctx.fillStyle = '#f5f5f5';
          ctx.textAlign = 'left';
          ctx.fillText(item.title, x + 14, y + height + 25);
          ctx.fillStyle = '#9db4c8';
          ctx.textAlign = 'right';
          ctx.fillText(item.metrics, x + width - 14, y + height + 25);
          resolve();
        };
        img.onerror = reject;
        img.src = `data:image/png;base64,${item.image}`;
      }))).then(() => {
        document.body.appendChild(canvas);
      });
    }, {
      items: data,
      cols: columns,
      width: thumbW,
      height: thumbH,
      labelHeight: labelH,
      headerHeight: headerH,
      headerLeft: `Suzume Courtyard · Build ${meta.buildId}`,
      headerRight: `${meta.viewport.width}x${meta.viewport.height} · ${meta.variantsCaptured.join(' + ')}`,
    });
    await sheet.locator('canvas').screenshot({ path: output });
  } finally {
    await sheet.close();
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) { help(); return 0; }

  const htmlInput = options.html || DEFAULT_HTML;
  const htmlAbs = path.resolve(ROOT, htmlInput);
  if (!fs.existsSync(htmlAbs)) {
    throw new Error(`Courtyard HTML not found: ${htmlAbs}`);
  }
  const htmlRel = htmlAbs.startsWith(`${ROOT}${path.sep}`)
    ? path.relative(ROOT, htmlAbs).split(path.sep).join('/')
    : path.basename(htmlAbs);

  const requestedVariants = (options.variants || 'daytime,midnight')
    .split(',')
    .map((item) => VARIANT_ALIASES[item.trim().toLowerCase()])
    .filter(Boolean);
  if (!requestedVariants.length) {
    throw new Error('--variants must contain daytime and/or midnight');
  }
  const uniqueVariants = [...new Set(requestedVariants)];

  const selectedViewpoints = options.viewpoints
    ? options.viewpoints.split(',').map((id) => {
      const match = VIEWPOINTS.find((vp) => vp.id === id.trim());
      if (!match) throw new Error(`Unknown viewpoint "${id.trim()}". Valid IDs: ${VIEWPOINTS.map((v) => v.id).join(', ')}`);
      return match;
    })
    : VIEWPOINTS;

  const frameSamples = options.frames ? Number(options.frames) : 30;
  const warmupFrames = options.warmup ? Number(options.warmup) : 6;
  const stillTime = options.stillTime !== undefined ? Number(options.stillTime) : 0;
  if (!Number.isInteger(frameSamples) || frameSamples < 1) throw new Error('--frames must be a positive integer');
  if (!Number.isInteger(warmupFrames) || warmupFrames < 0) throw new Error('--warmup must be a non-negative integer');
  if (!Number.isFinite(stillTime) || stillTime < 0) throw new Error('--still-time must be a non-negative number');

  const scratchRoot = defaultScratchRoot();
  fs.mkdirSync(scratchRoot, { recursive: true });
  const scratchTemp = path.join(scratchRoot, 'tmp');
  fs.mkdirSync(scratchTemp, { recursive: true });
  process.env.TEMP = scratchTemp;
  process.env.TMP = scratchTemp;
  process.env.TMPDIR = scratchTemp;
  const scratchEnv = { ...process.env, TEMP: scratchTemp, TMP: scratchTemp, TMPDIR: scratchTemp };

  const playwright = findPlaywright();
  if (!playwright) {
    const status = bootstrapPlaywright(process.argv.slice(2), scratchEnv);
    if (status === null) throw new Error('Playwright is unavailable. Run `npx playwright install chromium` and retry.');
    return status;
  }

  const outDir = path.resolve(process.cwd(), options.out || scratchRoot);
  fs.mkdirSync(outDir, { recursive: true });
  const errorFile = path.join(outDir, 'errors.json');
  const userDataDir = fs.mkdtempSync(path.join(scratchRoot, 'pw-profile-'));

  let server;
  let context;
  const errors = [];
  const entries = [];
  const frames = [];
  const variantsCaptured = [];
  let midnightStatus = null;
  let glRenderer = 'unknown';

  try {
    ({ server } = await startServer());
    const { port } = server.address();
    const origin = `http://127.0.0.1:${port}`;
    const isInsideRoot = htmlAbs.startsWith(`${ROOT}${path.sep}`);
    const buildMeta = resolveBuildMeta(htmlAbs, isInsideRoot, options.buildId);
    const routePath = isInsideRoot
      ? `/${htmlRel.replace(/^\/+/, '')}`.replace(/ /g, '%20')
      : '/__courtyard_target.html';
    const targetUrl = `${origin}${routePath}`;
    const gotoUrl = `${targetUrl}?capture=1`;

    const launchArgs = options.gpu
      ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11']
      : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

    context = await playwright.chromium.launchPersistentContext(userDataDir, {
      headless: true,
      ...(options.channel ? { channel: options.channel } : {}),
      args: launchArgs,
      env: scratchEnv,
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
    });
    const page = context.pages()[0] || await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push({ type: 'console', text: msg.text(), location: msg.location() });
    });
    page.on('pageerror', (err) => {
      errors.push({ type: 'exception', text: err.stack || err.message });
    });

    await page.route('**/*', async (route) => {
      const url = route.request().url();
      const baseUrl = url.split('?')[0];
      if (baseUrl === targetUrl) {
        const rawHtml = isInsideRoot
          ? await (await route.fetch()).text()
          : fs.readFileSync(htmlAbs, 'utf8');
        const body = injectCaptureHook(rawHtml);
        return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
      }
      if (!isInsideRoot && baseUrl === origin + '/we-will-be-okay/vendor/three.module.min.mjs') {
        const vendor = path.resolve(path.dirname(htmlAbs), '../we-will-be-okay/vendor/three.module.min.mjs');
        return route.fulfill({ path: vendor, contentType: 'text/javascript' });
      }
      if (url.startsWith(`${origin}/`) || url.startsWith('data:') || url.startsWith('blob:')) {
        return route.continue();
      }
      errors.push({ type: 'remote-request', text: `Unexpected external request: ${url}` });
      return route.abort();
    });

    await page.goto(gotoUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => window.__courtyardCapture?.ready(), undefined, { timeout: 120_000 });

    const startBtn = page.locator('#meadowEntry, #enter').first();
    if (!(await page.evaluate(() => window.__courtyardCapture?.isPlaying())) && await startBtn.isVisible()) {
      await startBtn.click();
      await page.waitForFunction(() => window.__courtyardCapture?.isPlaying(), undefined, { timeout: 30_000 });
    }
    const usingNativeViews = await page.evaluate(() => window.__courtyardCapture?.hasNativeRemakeViews());
    if (!usingNativeViews) {
      console.log('Remake window.courtyardViews not detected; using fallback poses for pre-remake build.');
    }

    if (!options.keepHud) {
      await page.addStyleTag({
        content: '#reticle,#sound,#help,#hint,#music,#dayNight,#timeSwitch,#timeMode,#variantToggle,#modeToggle,#pause,#touch{visibility:hidden!important}',
      });
    }

    const hasSwitch = await page.evaluate(() => window.__courtyardCapture.hasVariantSwitch());

    for (const variant of uniqueVariants) {
      if (variant === 'midnight' && !hasSwitch) {
        const msg = 'Day/midnight switch not detected yet; skipped midnight (TODO hook in setVariant).';
        midnightStatus = msg;
        console.log(msg);
        if (options.requireMidnight) {
          throw new Error(msg);
        }
        continue;
      }

      const switched = await page.evaluate((v) => window.__courtyardCapture.setVariant(v), variant);
      if (!switched.supported) {
        const msg = `Could not activate "${variant}" variant (TODO hook in setVariant).`;
        if (variant === 'midnight') midnightStatus = msg;
        console.log(msg);
        if (options.requireMidnight) throw new Error(msg);
        continue;
      }
      variantsCaptured.push(variant);

      for (const vp of selectedViewpoints) {
        await page.evaluate((viewpoint) => {
          window.__courtyardCapture.unfreezeClock();
          window.__courtyardCapture.applyViewpoint(viewpoint);
        }, vp);
        const perfRaw = await page.evaluate(
          ({ samples, warmup }) => window.__courtyardCapture.measureFrames(samples, warmup),
          { samples: frameSamples, warmup: warmupFrames },
        );
        glRenderer = perfRaw.glRenderer || glRenderer;
        const stats = summarizeSamples(perfRaw.samples);

        const stillName = `${variant}__${vp.id}.png`;
        const stillPath = path.join(outDir, stillName);
        await page.evaluate((t) => window.__courtyardCapture.freezeStill(t), stillTime);
        await page.screenshot({ path: stillPath });
        await page.evaluate(() => window.__courtyardCapture.unfreezeClock());
        console.log(`Saved ${stillPath} (median ${stats.medianMs} ms, p95 ${stats.p95Ms} ms)`);

        const entry = {
          variant,
          id: vp.id,
          label: vp.label,
          file: stillName,
          ...stats,
          calls: perfRaw.calls,
          triangles: perfRaw.triangles,
        };
        entries.push(entry);
        frames.push({ ...entry, file: stillPath });
      }
    }

    if (!frames.length) {
      throw new Error('No frames were captured.');
    }

    const contactSheetPath = path.join(outDir, 'contact-sheet.png');
    const report = {
      capturedAt: new Date().toISOString(),
      buildId: buildMeta.buildId,
      gitRev: buildMeta.gitRev,
      htmlHash: buildMeta.htmlHash,
      htmlPath: htmlRel,
      viewport: VIEWPORT,
      glRenderer,
      variantsCaptured,
      midnightStatus,
      entries,
    };
    await makeContactSheet(context, frames, contactSheetPath, report);
    console.log(`Saved ${contactSheetPath}`);

    await context.close();
    context = null;

    const perfJsonPath = path.join(outDir, 'perf.json');
    const perfMdPath = path.join(outDir, 'perf.md');
    fs.writeFileSync(perfJsonPath, `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(perfMdPath, `${formatPerfMarkdown(report)}\n`);
    console.log(`Saved ${perfJsonPath}`);
    console.log(`Saved ${perfMdPath}`);
  } finally {
    try {
      if (context) await context.close();
    } catch (closeErr) {
      errors.push({ type: 'cleanup', text: closeErr?.stack || String(closeErr) });
    }
    try {
      if (server) await new Promise((resolve) => server.close(resolve));
    } catch (serverErr) {
      errors.push({ type: 'cleanup', text: serverErr?.stack || String(serverErr) });
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch (rmErr) {
      errors.push({ type: 'cleanup', text: rmErr?.stack || String(rmErr) });
    }
    try {
      fs.writeFileSync(errorFile, `${JSON.stringify(errors, null, 2)}\n`);
    } catch {}
  }

  if (errors.length) {
    console.error(`Captured ${errors.length} browser error(s); details: ${errorFile}`);
    for (const item of errors) console.error(`[${item.type}] ${item.text}`);
    return 1;
  }

  console.log(`No console errors or uncaught exceptions. Details: ${errorFile}`);
  return 0;
}

main().then((status) => { process.exitCode = status; }).catch((error) => {
  console.error(error.stack || error.message || String(error));
  process.exitCode = 1;
});
