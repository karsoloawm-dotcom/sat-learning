# Courtyard frame capture & perf log

Captures deterministic `1920x1080` stills, a labeled contact sheet, and frame-time statistics (`median` and `p95` ms) from the Suzume flooded-courtyard walkthrough without modifying the walkthrough HTML or source modules.

The script serves the repository over local HTTP, intercepts `assets/courtyard/Suzume - courtyard walkthrough.html` in Playwright Chromium to inject `window.__courtyardCapture` and the `overview` camera override, blocks unexpected remote requests, and fails on any console error or uncaught exception.

## Setup

Node.js and npm are required. Install Playwright's Chromium browser once:

```sh
npx --yes --package=playwright@1.56.1 playwright install chromium
```

The script resolves Playwright from the local environment or npm's `_npx` cache and falls back to `npm exec --package=playwright@1.56.1` when needed.

## Usage

```sh
node tools/courtyard-capture.mjs --out ./courtyard-capture
```

Options:

- `--out <dir>`: output directory (defaults to `D:\ao-scratch\courtyard-capture` on Windows when `D:\` exists, else `<tmpdir>/courtyard-capture`; `TEMP`/`TMP`/`TMPDIR` and temporary Chromium user-data-dir profiles are routed under the scratch root and the profile is deleted automatically after each run)
- `--variants <list>`: comma-separated `daytime,midnight` (default: `daytime,midnight`)
- `--viewpoints <list>`: subset of `entry,hero,door-back,overview,ring-arcade,wading-ripple`
- `--frames <n>`: `requestAnimationFrame` samples per viewpoint (default: `30`)
- `--warmup <n>`: warmup frames before timing (default: `6`)
- `--still-time <sec>`: fixed scene clock (seconds) pinned before capturing each still so wind/water/cloud phase is deterministic (default: `0`)
- `--html <path>`: courtyard HTML relative to repo root (default: `assets/courtyard/Suzume - courtyard walkthrough.html`) or an absolute path to a built HTML file
- `--build-id <id>`: optional short source commit/build label stamped on `contact-sheet.png` and recorded in `perf.json` / `perf.md`
- `--channel <name>` / `--gpu`: optional Playwright channel (e.g. `chrome`) and hardware GPU flags instead of SwiftShader software WebGL
- `--keep-hud`: keep HUD elements visible in screenshots
- `--require-midnight`: exit non-zero if the Daytime/Midnight switch is not yet wired

## Viewpoints

1. `entry` — arrival / entry view
2. `hero` — hero framing (low over the water, door centred, steel ribs arching across the top)
3. `door-back` — view from the door looking back
4. `overview` — overview under the ribs (runtime fog and ground preserved)
5. `ring-arcade` — ring-arcade close-up
6. `wading-ripple` — wading ripple close-up

When the remake build exposes `window.courtyardViews` / `window.applyCourtyardView`, `window.setCourtyardView`, `window.setCourtyardClock`, and `window.triggerCourtyardRipple`, `courtyard-capture.mjs` uses those native hooks directly (plus `?capture=1`). On pre-remake `ao/courtyard/base` builds, it falls back to injected poses.

## Daytime / Midnight hook

`hasVariantSwitch` / `setVariant` in `tools/courtyard-capture.mjs` calls `window.setCourtyardLighting('day' | 'midnight')` and confirms `window.courtyardLighting.mode` (with fallbacks for DOM controls or other global hooks). Until the Daytime/Midnight switch is present in the target build (`ao/courtyard/base`), the script captures `daytime` only and notes the skip in `perf.json` and `perf.md`.

## Outputs

- `<variant>__<viewpoint>.png` — `1920x1080` stills
- `contact-sheet.png` — `3`-column grid with variant, viewpoint, median, and p95 frame time
- `perf.json` — full JSON metrics (`medianMs`, `p95Ms`, `minMs`, `maxMs`, `meanMs`, `estFps`, `calls`, `triangles`)
- `perf.md` — Markdown summary table
- `errors.json` — captured browser console/page/network errors (empty array on success)
