# Itomori Town completion plan

This plan consolidates the town decisions from the walkthrough discussion. The reference views give the town its scale and mood. Review each pass on foot, from a hillside, and from the air in Dream Lantern and Zenzenzense.

## 1. Lake, shoreline, streams, and bridges

- Polish the shoreline with shallow water, reeds, rocks, and irregular grassy edges. Blend roads, slopes, and retaining walls into the banks. Remove the pier.
- Bring the five tributaries into the same reflective water system as the lake. Match sky color and reflections across day, sunset, and night. Give each channel a clear downstream current, with tighter ripples in the channel and a gradual transition to calm water at the mouth.
- Fit simple open concrete arches over the crossings. Use subtle rain marks and uneven warm-gray tones to suggest age. Check abutments, the view through the arches, and walking clearance at the road approaches.

## 2. Forest and grassland

- Make the forest feel continuous at a distance. Build thicker stands on the hills, with more varied edges and younger trees moving into the grassland. Keep the school field, lake overlooks, and sightlines across the basin open.
- At walking distance, mix leaf litter, undergrowth, roots, rocks, fallen trunks, stumps, and occasional shallow holes that look like kids dug them. Place these in small clusters, with open ground between them.
- Save birds for the separate wildlife work. Revisit dogs and cats once street layout and pedestrian routes are settled.

## 3. Town footprint and roads

- Use roughly twice the original house count as a starting target. From the air, compare the distribution of lights to the reference. Concentrate homes around existing roads and along the settled shore, then thin them out toward fields and forest.
- Check scale with door heights, road widths, and walking time between landmarks. Increase the footprint where extra lots need more room.
- Make the old roads read at street level with patched asphalt, worn markings, gutters, drainage grates, and varied shoulders. Add occasional rusty or broken guardrails, timber utility poles with faded posters, parked bicycles, and tied trash bags at plausible collection points.

## 4. Buildings and school

- Coordinate with Claude's building and interior work before swapping houses. The original target was 20–30 detailed base models with reusable material variants, including a traditional mansion, a rural police station, and a Lawson. Check entrances, roof profiles, window depth, and foundations on slopes.
- Keep Itomori High School looking like a well-kept campus built around 2020. Use light discoloration and clean painted surfaces. Keep the second story about 15% taller, with a smaller clock set into a narrow rectangular panel.
- Finish classrooms with desks, boards, storage, and details visible from the corridor and windows. Write **片割れ時** on one upstairs chalkboard. Check that the clock displays and updates the intended real-world time.

## 5. Sky, lighting, and final checks

- Tune clear daytime, warm sunset, and night as separate lighting conditions. Check cloud layers, ridge haze, long shadows, and the lake reflections in each. Give Ultra enough detail to hold up in close views and wide shots.
- Walk from the lake road through the bridge, school, and forest edge. Check collisions, slopes, model transitions, and shoreline seams. Review both films at the town shots and check frame pacing in the walkthrough.

## Snapshot included with this plan

The ZIP is a source snapshot of the GitHub baseline at `3be40c3` plus this plan. The baseline has a shared town, an arched bridge, and one modeled stream. The later five-stream and shared reflective-water pass described in the walkthrough discussion was unavailable in this checkout.

Build with `node tools/build-site.mjs`, then serve with `python -m http.server --bind 127.0.0.1 --directory dist`. Open `/assets/dream-lantern/walk.html` for the walkthrough or `/` for the main site.
