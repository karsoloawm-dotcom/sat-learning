// Lamps sit in the same metre grid as build-tokyo.py. Its northing points along Three's -Z.
import * as THREE from './vendor/three.module.min.mjs';
import { mergeGeometries } from './vendor/BufferGeometryUtils.mjs';

const POOL = 0, BULB = 1, BEACON = 2, FLOOD = 3;
const at = (x, north, height) => new THREE.Vector3(x, height, -north);

// Use the real ribbon glass. The district finish already supplies facade-space bays and
// their screen derivatives, so distant panes fade into the plate before they can alias.
function lightWindows(root, uniforms) {
  const finishes = new Map();
  // In daylight windows drop to 10-20%, turn office white and stay mostly on the shade faces;
  // every window also fades into the haze with distance so far towers recede.
  const daylight = `
        float cityDistance = length(vViewPosition);
        float cityFade = exp(-pow(cityDistance*cityMist*1.4, 2.));
        float sunLit = clamp(dot(inverseTransformDirection(normal, viewMatrix), citySun), 0., 1.);
        float dayScale = mix(1., .16*(1.-.8*smoothstep(.05,.4,sunLit)), cityDay) * cityFade;`;
  root.traverse(({ material }) => {
    const kind = material?.name.split('.')[0];
    if ((kind !== 'glass' && kind !== 'lamp') || finishes.has(material)) return;
    const compile = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey;
    finishes.set(material, { compile, cacheKey });
    material.customProgramCacheKey = () => cacheKey.call(material) + '/occupied-windows';
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = 'uniform float cityTime, cityDay, cityMist; uniform vec3 citySun;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>', kind === 'lamp' ? `#include <emissivemap_fragment>${daylight}
        // The pale lamp panes catch the sun as peach stickers; by day they read as dark glass.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07,.10,.13), cityDay*.88);
        float lampValue = dot(totalEmissiveRadiance, vec3(.3,.5,.2));
        totalEmissiveRadiance = mix(totalEmissiveRadiance, lampValue*vec3(.82,.94,1.08), cityDay) * dayScale;
        ` : `#include <emissivemap_fragment>${daylight}
        vec3 address = floor(vec3(bay, dot(districtPoint.xz, wallNormal.xz) * .15 + .5));
        vec3 h = fract(address * vec3(.1031,.1030,.0973));
        h += dot(h, h.yzx + 33.33);
        float key = fract((h.x+h.y)*h.z);
        float tenant = fract(key * 59.43);
        float clock = fract(cityTime / (24. + 37.*tenant) + key*31.);
        float occupied = smoothstep(.02,.035,clock) * (1.-smoothstep(.68,.70,clock));
        vec2 edge = min(cell - vec2(.11,.12), vec2(.87,.88) - cell);
        vec2 pane = smoothstep(-width*.5, width*.5, edge);
        vec3 room = mix(mix(vec3(1.75,.81,.30), vec3(.54,.92,1.13), step(.66,tenant)), vec3(.86,.95,1.05), cityDay);
        totalEmissiveRadiance += room * (pane.x*pane.y*face*detail*dayScale)
          * step(.865,key) * mix(occupied, .85, step(.53,fract(key*47.)));
        `);
    };
    material.needsUpdate = true;
  });
  return () => {
    for (const [material, { compile, cacheKey }] of finishes) {
      material.onBeforeCompile = compile;
      material.customProgramCacheKey = cacheKey;
      material.needsUpdate = true;
    }
  };
}

function lampGeometry() {
  // A single mesh per fixture, with the bracket reaching toward the carriageway (+X).
  const parts = [
    new THREE.CylinderGeometry(.10,.17,6.4,5).translate(0,3.2,0),
    new THREE.BoxGeometry(1.65,.13,.14).translate(.78,6.35,0),
    new THREE.BoxGeometry(.85,.18,.47).translate(1.62,6.26,0),
  ];
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return geometry;
}

function glowMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 lightData;
      uniform float cityTime, cityMist;
      uniform vec4 cityKinds; // strength of pools, bulbs, beacons and floods
      varying vec2 local;
      varying vec3 ink;
      varying float kind, strength;
      void main() {
        local = uv * 2. - 1.;
        kind = lightData.x;
        ink = instanceColor;
        vec4 view = modelViewMatrix * instanceMatrix * vec4(position,1.);
        if (kind == 1. || kind == 2.) {
          view = modelViewMatrix * instanceMatrix[3];
          // The corona has an optical footprint even when its physical emitter is subpixel.
          float diameter = max(length(instanceMatrix[0].xyz), -view.z * .0025);
          view.xy += position.xy * diameter;
        }
        float blink = 1.;
        if (kind == 2.) {
          float cycle = fract(cityTime / lightData.z + lightData.y);
          blink = .025 + .975 * smoothstep(.06,.17,cycle) * (1.-smoothstep(.38,.56,cycle));
        }
        float depth = max(-view.z,0.) * cityMist;
        strength = cityKinds[int(kind)] * blink * exp(-depth*depth*.70 - depth*1.2);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec2 local;
      varying vec3 ink;
      varying float kind, strength;
      void main() {
        float d = dot(local,local);
        float a;
        if (kind == 3.) {
          // Paired uplighters widen and lose intensity as they climb each crown.
          float climb = local.y*.5+.5;
          float width = .17+.87*climb;
          a = .66*exp(-2.5*local.x*local.x/(width*width))*(1.-smoothstep(.05,1.,climb));
        } else if (kind == 0.) {
          a = .70 * exp(-3.8*d) * (1.-smoothstep(.55,1.,d));
        } else {
          a = (kind == 2. ? 1.3 : 1.) * (exp(-24.*d) + .30*exp(-4.5*d))*(1.-smoothstep(.63,1.,d));
        }
        gl_FragColor = vec4(ink, clamp(a*strength,0.,1.));
        #include <colorspace_fragment>
      }`,
  });
}

// Strengths of pools, bulbs, beacons and floods. At 2:27 the strings are the pools; by day the lamps are off.
const KINDS = {
  tokyoHigh: new THREE.Vector4(1.25, 0, 1, 1), tokyoLow: new THREE.Vector4(.45, .3, 1, .4), day: new THREE.Vector4(0, 0, .5, 0),
};

function attach(root, { ultra, scene, renderer }) {
  if (!renderer.capabilities.isWebGL2) return null; // instanced glows and the int-indexed strengths need WebGL2
  const uniforms = {
    cityTime: { value: 0 }, cityMist: { value: .00038 }, cityDay: { value: 0 },
    citySun: { value: new THREE.Vector3(85, 35, -68).normalize() }, cityKinds: { value: new THREE.Vector4() },
  };
  const restoreGlass = lightWindows(root, uniforms);
  const group = new THREE.Group();
  group.name = 'City lighting';
  const lamps = [], patches = [];
  const layout = new THREE.Object3D();
  function matrix(point, ry, rx, w, h) {
    layout.position.copy(point);
    layout.rotation.set(rx,ry,0,'YXZ');
    layout.scale.set(w,h,1);
    layout.updateMatrix();
    return layout.matrix.clone();
  }
  function patch(kind, point, ry, rx, w, h, color, phase = 0, period = 1) {
    patches.push({ matrix: matrix(point, ry, rx, w, h), color, data: [kind, phase, period] });
  }
  function lamp(x, north, base, turn, cool) {
    lamps.push(matrix(at(x,north,base),turn,0,1,1));
    const reachX = Math.cos(turn), reachN = Math.sin(turn);
    const color = cool ? '#cfe6f2' : '#ff9a45';
    patch(BULB, at(x+1.62*reachX,north+1.62*reachN,base+6.12),0,0,4.3,4.3,color);
    patch(POOL, at(x+2.5*reachX,north+2.5*reachN,base+.045),turn,-Math.PI/2,9,14,color);
  }
  // Strings of lamps along every street between build-tokyo.py's 62 x 61 m parcels, 4.5 m in from
  // the centre line, one in seven a cool LED. Leave the canal, the Shiba park and the railway clear.
  const step = ultra ? 20 : 28;
  const open = (x, north) => Math.abs(x - 154 - 48*Math.sin(north*.005)) < 54
    || (x > -285 && x < -15 && north > -108 && north < 172) || Math.abs(north + 285 - x*.47) < 16;
  let count = 0;
  for (let ix = -11; ix <= 10; ix++) {
    const x = 31 + 62*ix + 4.5;
    for (let n = -600; n <= 600; n += step) if (!open(x, n)) lamp(x, n, -.42, Math.PI, ++count % 7 === 0);
  }
  for (let iy = -10; iy <= 9; iy++) {
    const north = 30.5 + 61*iy + 4.5;
    for (let x = -650; x <= 650; x += step) if (!open(x, north)) lamp(x, north, -.42, -Math.PI/2, ++count % 7 === 0);
  }
  for (const north of [-360,-74,293]) {
    const center = 154 + 48*Math.sin(north*.005);
    for (let i = -2; i <= 2; i++) {
      const side = i%2 === 0 ? 1 : -1;
      lamp(center+i*21,north+side*5.7,2.8,-side*Math.PI/2,true);
    }
  }

  function beacon(x,n,h,phase,period) {
    patch(BEACON,at(x,n,h),0,0,8,8,'#ff3128',phase,period);
  }
  beacon(-150,30,182.1,.12,2.45);
  beacon(-120,191,155.4*.89,.69,2.72);
  for (const [x,n,scale,angle,phase] of [
    [-73,-53,1,.17,.26], [232,122,1.14,-.12,.81], [-245,-220,1.07,.21,.42],
  ]) {
    const c = Math.cos(angle), s = Math.sin(angle);
    beacon(x+(2*c-4*s)*scale,n+(2*s+4*c)*scale,93*scale,phase,2.18+phase);
    // West Lantern's upper glass storey starts at 66.5m; its street face is 7.8m south.
    for (const offset of [-5.1,5.1]) {
      const lateral = offset*scale, front = -7.87*scale;
      patch(FLOOD,at(x+c*lateral-s*front,n+s*lateral+c*front,72.1*scale),
        angle,0,8.4*scale,11.1*scale,'#ffba79');
    }
  }
  for (const [x,phase] of [[-286,.06],[-250,.63]]) {
    beacon(x,230,125.4,phase,2.56);
    for (const dx of [-5.4,5.4]) {
      patch(FLOOD,at(x+dx,217.93,114),0,0,10.2,9.9,'#ffcc93');
    }
  }

  const fixtures = new THREE.InstancedMesh(lampGeometry(),new THREE.MeshBasicMaterial({ color:'#53616b' }),lamps.length);
  lamps.forEach((m,i) => fixtures.setMatrixAt(i,m));
  const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(),glowMaterial(uniforms),patches.length);
  const data = [];
  const tint = new THREE.Color();
  patches.forEach((p,i) => {
    glow.setMatrixAt(i,p.matrix);
    glow.setColorAt(i,tint.set(p.color));
    data.push(...p.data);
  });
  glow.geometry.setAttribute('lightData',new THREE.InstancedBufferAttribute(new Float32Array(data),3));
  group.add(fixtures,glow);
  root.add(group);
  return {
    update(frame,shot) {
      uniforms.cityTime.value = frame.reduced ? 0 : frame.time;
      uniforms.cityKinds.value.copy(KINDS[shot] ?? KINDS.day);
      uniforms.cityDay.value = shot === 'tokyoHigh' ? 0 : shot === 'tokyoLow' ? .85 : 1;
      uniforms.cityMist.value = scene.fog?.density ?? 0;
    },
    dispose() {
      group.removeFromParent();
      restoreGlass();
      for (const mesh of group.children) {
        mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

export default { attach };
