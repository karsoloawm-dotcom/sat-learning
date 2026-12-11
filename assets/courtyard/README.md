# Suzume courtyard | Orchestrator handoff

Open the root HTML in Chrome or type **door** in the site's Search field. Enter at the low door view or choose **Start at the arcade** to wade in from the perimeter.

## Local music

In the site, open **Sounds → Add songs** and assign a private audio file to **Flooded Courtyard**. Select **Music** in the walkthrough to loop it under the ambience. **Sound** mutes both tracks.

For a standalone HTML or loopback build, place a private copy named `song.m4a` beside the HTML. The browser's Sounds slot takes priority when the walkthrough is open inside the site. Keep the song on your device.

## Edit and rebuild

The editable modules live under `Source/Courtyard expansion`. The ring dimensions are in `layout.mjs`, arches and glazing in `arcade.mjs`, and roof steelwork in `dome-ribs.mjs`. Edit `lake.mjs` for mirror water and `door-island.mjs` for the rubble footing. The composer regenerates `walk.mjs` and `template.html` from these modules and the earlier polish source.

Run from the extracted folder with Python 3:

    python "Source/Courtyard expansion/expand.py" "Source"

The builder updates the root walkthrough and writes a second copy under `Source/Courtyard expansion` for the browser checks. The pinned Three.js module and its license are bundled. The build runs offline. Browser verification is optional and uses Playwright, Pillow, and Chrome:

    python "Source/Courtyard expansion/check.py" full

The Blender file preserves the original editable scene. The current build imports its door meshes. Run `node tools/courtyard-capture.mjs --gpu --channel chrome` from the site repository to capture the six fixed views in both lighting modes.

## App entry and lighting

Type **door** in the site Search field. Close the walkthrough to return to Search. The site build ships the playable HTML and reuses the shared Three.js module. The root HTML also runs offline by itself.

Daytime is the default. Use the lighting button or press **T** while walking to switch to midnight. Both modes use the same geometry with reduced motion. The shadow map refreshes when the player crosses a nine-metre grid boundary or a lighting change.

For scene integrations, listen for the window event `courtyard-lighting`. Its detail contains `mode` (day or midnight), `sky` (the sky mesh), and `direction` (normalized direction toward the sun or moon). The latest detail is available in `window.courtyardLighting`. Captures can call `window.setCourtyardLighting("midnight")` or open the page with `?time=midnight`.
