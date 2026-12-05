import fireworks from './city-fireworks.mjs';
import lights from './city-lights.mjs';
import signs from './city-signs.mjs';
import traffic from './city-traffic.mjs';

// Extra life for the Tokyo set, one module per layer so each can be built separately.
// layer.attach(root, { renderer, scene, ultra }) returns null or an instance with:
//   update(frame, shot, camera)        before the 3D render; shot is tokyoHigh, tokyoLow, riverSun or roofsSun
//   overlay(pen, frame, shot, camera)  optional 2D pass in film units (1280x720) after the render
//   dispose()
// Add 3D objects under root. Everything must follow frame.time alone (renders seek) and honour frame.reduced.
export function attachCityLife(root, context) {
  const live = [fireworks, lights, signs, traffic].map(layer => layer.attach(root, context)).filter(Boolean);
  return {
    // Called every frame: plain loops with fixed arguments, so nothing is allocated.
    update(frame, shot, camera) { for (const layer of live) layer.update?.(frame, shot, camera); },
    overlay(pen, frame, shot, camera) { for (const layer of live) layer.overlay?.(pen, frame, shot, camera); },
    dispose() { for (const layer of live) layer.dispose?.(); },
  };
}
