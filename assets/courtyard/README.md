# Suzume courtyard | Orchestrator handoff

Open the HTML at the root of this folder in Chrome. Choose **Start at the meadow** for the collapsed arcade. This is the current 3× version, with a shoreline of about 300 metres and a building ring of about 447 metres. Extend or remove bays to change the ring while keeping the building dimensions at walking scale.

## Local music

In the site, open **Sounds → Add songs** and assign a private audio file to **Flooded Courtyard**. Select **Music** in the walkthrough to loop it under the ambience. **Sound** mutes both tracks.

For a standalone HTML or loopback build, place a private copy named `song.m4a` beside the HTML. The browser's Sounds slot takes priority when the walkthrough is open inside the site. Keep the song on your device.

## Edit and rebuild

- `Source/Courtyard expansion/layout.mjs` sets the lake and ring layout.
- `Source/Courtyard expansion/meadow.mjs` defines the grass and paths.
- `Source/Courtyard expansion/collapse.mjs` defines the collapsed arcade, rusted pipes, and glass.
- `Source/Courtyard expansion/expand.py` composes the playable module from those files and the baseline in `Source/Courtyard polish`. Apply lasting changes to that baseline, the composition script, or the three modules. The composer regenerates the expansion's `walk.mjs` and `template.html`.

Run from the extracted folder with Python 3:

    python "Source/Courtyard expansion/expand.py" "Source"

The builder updates the root walkthrough and writes a second copy under `Source/Courtyard expansion` for the browser checks. The pinned Three.js module and its license are bundled. The build runs offline. Browser verification is optional and uses Playwright, Pillow, and Chrome:

    python "Source/Courtyard expansion/check.py" full

The Blender file is the original editable courtyard scene used for the baked meshes. The enlarged ring, meadow, collapse, and walk controls live in the browser source above.


## App entry and lighting

Type **door** in the site Search field. Close the walkthrough to return to Search. The site build ships the playable HTML and reuses the shared Three.js module. The root HTML also runs offline by itself.

Daytime is the default. Use the lighting button or press **T** while walking to switch to midnight. Both modes use the same geometry with reduced motion. The shadow map refreshes when the player crosses a nine-metre grid boundary or a lighting change.

For scene integrations, listen for the window event `courtyard-lighting`. Its detail contains `mode` (day or midnight), `sky` (the sky mesh), and `direction` (normalized direction toward the sun or moon). The latest detail is available in `window.courtyardLighting`. Captures can call `window.setCourtyardLighting("midnight")` or open the page with `?time=midnight`.
