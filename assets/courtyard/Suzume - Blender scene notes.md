# Suzume flooded courtyard | Blender scene notes

The editable scene recreates the supplied reference as a bright summer courtyard. The warm directional sun reaches the white door, eastern plaster wing and exposed steel flanges. Blue sky fill keeps the shaded western wall readable. The floodwater reflects the actual door and courtyard geometry, with two ripple scales and a separate layer of fine glints.

- [Editable Blender scene](Suzume%20-%20flooded%20courtyard.blend)
- [1080p Cycles render](Suzume%20-%20daylight%20preview.png)
- [Astra-to-Sol art direction](Suzume%20-%20flooded%20courtyard%20-%20Astra%20to%20Sol.md)

## Open and edit

Open the scene in Blender 5.3 and use the camera named **Hero · flooded courtyard**. The 24 mm camera sits 0.81 m above the flood surface. In the hero frame the door is centred, measuring about 8% of the image width. Its top and threshold sit at about 47% and 76% of frame height. An alternate camera lets you inspect the courtyard from a slight offset.

The scene has eight named collections. The door and threshold, each courtyard wing, the bent steel frame, the floodwater, vegetation, backdrop and lighting can be edited independently. Repeated façade details are batched by material. Select a mesh and enter Edit Mode to adjust an individual pane, rail or trim segment.

The sky image is packed into the Blender file. It sits on a distant backdrop plane visible in the hero camera and water reflections. Lighting comes from a separate blue world fill and sun, so changing the sky image alone will not change the daylight. The west façade uses a sun occluder in the camera and lighting collection.

## Scope and verification

The reference is a single frame. Courtyard depth, the hidden sides of the wings and the distant hillside are inferred. The façade, cloud formations and fine weathering are stylized approximations. The scene is framed for the attached hero view.

Rendered the 1920 × 1080 hero frame in Cycles and inspected the result. Reopened the saved file in a fresh Blender session, confirmed its hero camera and render settings, and verified that its image dependency was packed.
