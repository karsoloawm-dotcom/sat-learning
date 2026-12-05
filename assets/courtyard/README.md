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

The rebuilt HTML appears under `Source/Courtyard expansion`. The pinned Three.js module and its license are bundled. The build runs offline. Browser verification is optional and uses Playwright, Pillow, and Chrome:

    python "Source/Courtyard expansion/check.py" full

The Blender file is the original editable courtyard scene used for the baked meshes. The enlarged ring, meadow, collapse, and walk controls live in the browser source above.
