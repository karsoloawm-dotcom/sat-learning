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

- `--out <dir>`: output directory (defaults to `<tmpdir>/courtyard-capture`)
- `--variants <list>`: comma-separated `daytime,midnight` (default: `daytime,midnight`)
- `--viewpoints <list>`: subset of `meadow-start,collapse,pipe-closeup,lake-arrival,door,overview`
- `--frames <n>`: `requestAnimationFrame` samples per viewpoint (default: `30`)
- `--warmup <n>`: warmup frames before timing (default: `6`)
- `--html <path>`: courtyard HTML relative to repo root (default: `assets/courtyard/Suzume - courtyard walkthrough.html`)
- `--channel <name>` / `--gpu`: optional Playwright channel (e.g. `chrome`) and hardware GPU flags instead of SwiftShader software WebGL
- `--keep-hud`: keep HUD elements visible in screenshots
- `--require-midnight`: exit non-zero if the Daytime/Midnight switch is not yet wired

## Viewpoints

Camera positions match `assets/courtyard/Source/Courtyard expansion/check.py`:

1. `meadow-start` — arrival pose by the collapsed arcade (`Start at the meadow`)
2. `collapse` — `Collapsed arcade` (`pos(2.8, -7.6)` looking toward `pos(-0.3, -3.3)`, `y=0.83`)
3. `pipe-closeup` — `Pipe and glass` (`pos(1.6, -6.9)` looking toward `pos(0.7, -4.15)`, `y=0.25`)
4. `lake-arrival` — `Meadow shoreline` (`pos(7, -17)` looking toward `pos(-12, -18)`, `y=1.13`)
5. `door` — `Enlarged lake and door` (`[0, 0.77]` looking toward `[0, -9]`, `y=1.03`)
6. `overview` — `Expanded courtyard overview` (`(0, 149, 93)` looking at `(0, 0, -9)`)

## Daytime / Midnight hook

`setVariant` / `hasVariantSwitch` in `tools/courtyard-capture.mjs` contains a `TODO(day-night-switch)` hook checking for `window.setCourtyardMode`, `window.__courtyardSetMode`, `window.Courtyard.setVariant`, `window.setTimeOfDay`, or standard toggle controls (`#dayNight`, `#timeSwitch`, `#variantToggle`, `[data-variant]`, or button text matching `Midnight`/`Daytime`). Until the switch is wired into the walkthrough, the script captures `daytime` only and notes the skip in `perf.json` and `perf.md`.

## Outputs

- `<variant>__<viewpoint>.png` — `1920x1080` stills
- `contact-sheet.png` — `3`-column grid with variant, viewpoint, median, and p95 frame time
- `perf.json` — full JSON metrics (`medianMs`, `p95Ms`, `minMs`, `maxMs`, `meanMs`, `estFps`, `calls`, `triangles`)
- `perf.md` — Markdown summary table
- `errors.json` — captured browser console/page/network errors (empty array on success)
