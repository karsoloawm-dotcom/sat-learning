# Tokyo locations

The music video uses three Blender sets. The Tokyo set combines a fictional layout with selected Shiba building footprints reused from the app’s Unmei dataset. The Tabata set depicts the rail-side approach by the station. The rooftop combines the Yoyogi Kaikan setting with an Asahi Inari-inspired torii and the overgrown approach from the visual reference.

Blender 5.3 generated the models from [build-tokyo.py](../build-tokyo.py). The model library contains four separately appendable building collections. The location file has separate **Floor** collections for the terrain and paving meshes. On the rooftop, those meshes include the deck slab, individual pavers, drains, cracks, and puddles.

Each location has a standard GLB with 1024 × 1024 colour and normal atlases and an Ultra GLB with 4096 × 4096 atlases and added geometry. The Ultra version includes smaller leaves, denser fence mesh, and finer architectural details. The film’s **4K Ultra** option renders its canvas at 3840 × 2160 and uses those GLBs with higher-resolution directional shadows.

Selected Shiba footprints are from the app’s [Tokyo Tower district dataset](../../unmei/tokyo-tower-district.geojson). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
