// Lamps sit in the same metre grid as build-tokyo.py. Its northing points along Three's -Z.
import * as THREE from './vendor/three.module.min.mjs';
import { mergeGeometries } from './vendor/BufferGeometryUtils.mjs';

const POOL = 0, BULB = 1, BEACON = 2, FLOOD = 3;
const at = (x, north, height) => new THREE.Vector3(x, height, -north);

// Use the real ribbon glass. The district finish already supplies facade-space bays and
// their screen derivatives, so distant panes fade into the plate before they can alias.
function lightWindows(root, uniforms) {
  const finishes = new Map();
  root.traverse(({ material }) => {
    if (material?.name.split('.')[0] !== 'glass' || finishes.has(material)) return;
    const compile = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey;
    finishes.set(material, { compile, cacheKey });
    material.customProgramCacheKey = () => cacheKey.call(material) + '/occupied-windows';
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = 'uniform float cityTime, cityStrength;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 address = floor(vec3(bay, dot(districtPoint.xz, wallNormal.xz) * .15 + .5));
        vec3 h = fract(address * vec3(.1031,.1030,.0973));
        h += dot(h, h.yzx + 33.33);
        float key = fract((h.x+h.y)*h.z);
        float tenant = fract(key * 59.43);
        float clock = fract(cityTime / (24. + 37.*tenant) + key*31.);
        float occupied = smoothstep(.02,.035,clock) * (1.-smoothstep(.68,.70,clock));
        vec2 edge = min(cell - vec2(.11,.12), vec2(.87,.88) - cell);
        vec2 pane = smoothstep(-width*.5, width*.5, edge);
        vec3 room = mix(vec3(1.75,.81,.30), vec3(.54,.92,1.13), step(.66,tenant));
        totalEmissiveRadiance += room * (pane.x*pane.y*face*detail*cityStrength)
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
      uniform float cityTime, cityStrength, cityMist;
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
          float diameter = max(length(instanceMatrix[0].xyz), -view.z * .006);
          view.xy += position.xy * diameter;
        }
        float blink = 1.;
        if (kind == 2.) {
          float cycle = fract(cityTime / lightData.z + lightData.y);
          blink = .025 + .975 * smoothstep(.06,.17,cycle) * (1.-smoothstep(.38,.56,cycle));
        }
        float depth = max(-view.z,0.) * cityMist;
        strength = cityStrength * blink * exp(-depth*depth*.70);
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

function attach(root, { ultra, scene }) {
  const uniforms = { cityTime: { value: 0 }, cityStrength: { value: 1 }, cityMist: { value: .00038 } };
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
    const color = cool ? '#c4e5ed' : '#ffc387';
    patch(BULB, at(x+1.62*reachX,north+1.62*reachN,base+6.12),0,0,4.3,4.3,color);
    patch(POOL, at(x+2.5*reachX,north+2.5*reachN,base+.045),turn,-Math.PI/2,9,14,color);
  }
  // Broken runs of lamps along the grid streets. Leave the park, railway and canal clear.
  const streets = [
    [-337,-400,420], [-275,-290,335], [-27,-430,330], [35,-405,420],
    [283,-290,390], [345,-240,315],
  ];
  if (ultra) streets.push([-461,-420,350],[-399,-360,420],[407,-315,315]);
  for (const [x, start, end] of streets) {
    for (let n = start, i = 0; n <= end; n += 32, i++) {
      if (Math.abs(n+285-x*.47) < 13 || (x === -27 && n > -202 && n < 175)) continue;
      lamp(x,n,-.42,Math.PI, i%11 === 3 || x === 283);
    }
  }
  for (const [north, west, east] of [[-149,-445,45],[156,-429,-277],[339,-397,80]]) {
    for (let x = west; x <= east; x += 36) {
      lamp(x,north,-.42,-Math.PI/2,north === 339);
    }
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
      uniforms.cityStrength.value = shot === 'tokyoHigh' ? 1 : shot === 'tokyoLow' ? .72 : .19;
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
