import * as THREE from './vendor/three.module.min.mjs';
import { WIND } from './rooftop-surface.mjs';

export const DENSITY = { drizzle: .16, rain: .49, downpour: 1 };
const FIELD = 64, SPAN = 16;
const fieldUV = '((p + vec2(5.,12.)) / 16.)';
export const impactGLSL = `
  uniform sampler2D strikes, plantStrikes;
  uniform float rainTime;
  vec4 strikeAt(vec2 p) { return texture2D(strikes, ${fieldUV}); }
  float bendImpulse(vec2 p) {
    vec4 hit = texture2D(plantStrikes, ${fieldUV});
    float age = max(0., rainTime - hit.z);
    return hit.w * exp(-8.*age-16.*length(hit.xy-p)) * cos(19.*age);
  }
  vec2 rippleSlope(vec2 p) {
    vec2 slope = vec2(0.);
    for (int j=-1; j<=1; j++) for (int i=-1; i<=1; i++) {
      vec4 hit = strikeAt(p + vec2(float(i),float(j))*.25);
      vec2 d = p-hit.xy;
      float r = length(d), age = max(0., rainTime-hit.z);
      float wave = (r-(.24+.15*fract(hit.x*21.17+hit.y*7.93))*age)*134.;
      slope += d/max(.008,r) * cos(wave) * exp(-.45*abs(wave)-4.6*age) * hit.w;
    }
    return slope;
  }`;

function batch(template, landing, cycle, uniforms, body, fragment) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = template.index;
  for (const [name, attr] of Object.entries(template.attributes)) geo.setAttribute(name, attr);
  geo.setAttribute('landing', landing);
  geo.setAttribute('cycle', cycle);
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 landing,cycle;
      uniform float rainTime;
      varying float opacity;
      varying vec2 vUv;
      void main() {
        vUv=uv;
        float age=fract(rainTime/cycle.x+cycle.y)*cycle.x;
        vec3 p=landing.xyz;
        ${body}
      }`,
    fragmentShader: `varying float opacity; varying vec2 vUv;
      void main() {
        ${fragment}
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

export function makeDrops(surface, ultra) {
  const count = ultra ? 9000 : 3450;
  const targets = new Float32Array(count * 4), timing = new Float32Array(count * 4);
  const data = new Float32Array(FIELD * FIELD * 4);
  const texture = new THREE.DataTexture(data, FIELD, FIELD, THREE.RGBAFormat, THREE.FloatType);
  const plantData = new Float32Array(data.length);
  const plantTexture = new THREE.DataTexture(plantData, FIELD, FIELD, THREE.RGBAFormat, THREE.FloatType);
  plantTexture.needsUpdate = true;
  texture.needsUpdate = true;
  const uniforms = { strikes: { value: texture }, plantStrikes: { value: plantTexture }, rainTime: { value: 0 } };
  let seed = 271983;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) {
    const drip = i % 14 === 0 && surface.drips.length;
    let hit, height;
    if (drip) {
      const lip = surface.drips[Math.floor(random() * surface.drips.length)];
      hit = [lip[0], surface.dripFloor(lip[0], lip[2]), lip[2], 0];
      height = Math.max(.1, lip[1] - hit[1]);
    } else {
      const far = i % 4 === 0;
      hit = surface.impact(-5 + random() * (far ? 34 : 13) - (far ? 12 : 0),
        -12 + random() * (far ? 28 : 16) - (far ? 14 : 0));
      height = 6.5 + random() * 2 - hit[1];
    }
    targets.set(hit, i * 4);
    timing.set([drip ? .6 + random() * .8 : height / (5.4 + random() * 2.8),
      random(), height, drip ? -1 - random() : .5 + random()], i * 4);
  }
  const landing = new THREE.InstancedBufferAttribute(targets, 4);
  const cycle = new THREE.InstancedBufferAttribute(timing, 4);
  const plane = new THREE.PlaneGeometry(1, 1);
  const streaks = batch(plane, landing, cycle, uniforms, `
    float fall=age/cycle.x, drip=step(cycle.w,0.);
    float h=cycle.z*(1.-mix(fall,fall*fall,drip));
    vec3 path=vec3(-${WIND[0]}*(1.-drip),1.,-${WIND[1]}*(1.-drip));
    p+=path*h;
    float depth=-(modelViewMatrix*vec4(p,1.)).z;
    float len=min(cycle.z-h,.048+.108*cycle.y+.024*abs(cycle.w));
    p+=path*(position.y+.5)*min(len,max(0.,depth)*.023/projectionMatrix[1][1]);
    vec4 view=modelViewMatrix*vec4(p,1.);
    view.x+=position.x*(.004+.0025*abs(cycle.w));
    gl_Position=projectionMatrix*view;
    opacity=min(.28,.17+.095*abs(cycle.w))*smoothstep(0.,.07,fall)*smoothstep(.13,.85,depth);
  `, `float edge=1.-pow(abs(vUv.x*2.-1.),2.);
    gl_FragColor=vec4(.61,.75,.84,edge*opacity*(1.-.72*vUv.y));`);
  // One small crown per strike. The droplets arc outward and fall under gravity.
  const crown = new THREE.BufferGeometry(), vertices = [], uvs = [];
  for (let i = 0; i < 6; i++) {
    for (const [side, tip] of [[-1,0],[1,0],[0,1]]) {
      vertices.push(i * 1.0472, side, tip); uvs.push(side*.5+.5, tip);
    }
  }
  crown.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  crown.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const splashes = batch(crown, landing, cycle, uniforms, `
    float life=clamp(age/(.115+.035*abs(cycle.w)),0.,1.);
    float angle=position.x+cycle.y*6.28;
    vec2 direction=vec2(cos(angle),sin(angle));
    float size=(.32+.22*cycle.y)*(.70+.30*fract(sin(angle*13.7)*4375.));
    p.xz+=size*(direction*(.004+.07*life+position.z*.012)
      +vec2(direction.y,-direction.x)*position.y*.005*(1.-life));
    p.y+=.003+size*(.058*sin(life*3.14159)+position.z*.017*(1.-life));
    opacity=(1.-life)*(.16+.13*cycle.y)*step(-.05,landing.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  `, 'gl_FragColor=vec4(.68,.81,.86,opacity);');
  const group = new THREE.Group();
  group.add(streaks, splashes);
  const veil = new THREE.Mesh(new THREE.CylinderGeometry(22,22,30,64,1,true),
    new THREE.ShaderMaterial({
      uniforms:{rainTime:uniforms.rainTime, density:{value:1}},
      side:THREE.BackSide, transparent:true, depthWrite:false,
      vertexShader:`varying vec3 point; void main(){point=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec3 point; uniform float density,rainTime;
        void main(){
          vec2 p=point.xz+vec2(.81,.31)*(point.y*.23-rainTime*.32);
          float banks=smoothstep(-.4,.9,sin(p.x*.49+p.y*.22)+.65*sin(p.y*.79-p.x*.18));
          float gauze=.5+.5*sin(dot(p,vec2(3.1,2.7))+sin(p.x*1.9));
          gl_FragColor=vec4(.43,.54,.62,density*.19*banks*(.6+.4*gauze)*(1.-smoothstep(7.,15.,abs(point.y))));
          #include <colorspace_fragment>
        }`
    }));
  veil.position.set(1,2,-4);
  veil.renderOrder=-1;
  group.add(veil);
  const boot = new THREE.Mesh(crown, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, stepTime: { value: -10 } }, transparent:true, depthWrite:false, side:THREE.DoubleSide,
    vertexShader:`uniform float rainTime,stepTime; varying float opacity;
      void main(){
        float t=clamp((rainTime-stepTime)*3.7,0.,1.);
        vec2 d=vec2(cos(position.x),sin(position.x));
        vec2 across=d*(.028+.23*t+position.z*.025)+vec2(d.y,-d.x)*position.y*.012*(1.-t);
        float h=.14*sin(t*3.1416)+.035*position.z*(1.-t);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(across.x,h,across.y,1.);
        opacity=.78*(1.-t);
      }`,
    fragmentShader:'varying float opacity;void main(){gl_FragColor=vec4(.69,.83,.9,opacity);}',
  }));
  boot.frustumCulled=false;
  group.add(boot);
  let active = count, previous = 0;
  function strike(x,z,t,strength,field=data) {
    const i = Math.floor((x+5)/SPAN*FIELD), j = Math.floor((z+12)/SPAN*FIELD);
    if (i<0 || j<0 || i>=FIELD || j>=FIELD) return;
    const k = 4*(i+j*FIELD);
    field[k] = x; field[k+1] = z; field[k+2] = t; field[k+3] = strength;
  }
  return {
    group, uniforms,
    footstep(x,z,t) {
      strike(x,z,t,2.5);
      boot.position.set(x,.025,z); boot.material.uniforms.stepTime.value=t;
    },
    density(amount) {
      veil.material.uniforms.density.value=amount;
      active = Math.round(count*amount);
      streaks.geometry.instanceCount = splashes.geometry.instanceCount = active;
    },
    update(t) {
      uniforms.rainTime.value = t;
      if (t === previous) return;
      const dt = Math.min(.22, Math.max(0, t-previous));
      for (let i=0; i<active*4; i+=4) {
        if (targets[i+1] < -.05) continue;
        const period = timing[i], phase = t/period+timing[i+1];
        const age = (phase-Math.floor(phase))*period;
        if (age>=dt) continue;
        if (targets[i+3]) strike(targets[i],targets[i+2],t-age,1,plantData);
        else if (targets[i+1]<.12) strike(targets[i],targets[i+2],t-age,.55+.35*Math.abs(timing[i+3]));
      }
      texture.needsUpdate = true;
      plantTexture.needsUpdate = true;
      previous = t;
    },
    dispose() {
      veil.material.dispose(); veil.geometry.dispose();
      for (const mesh of [streaks,splashes]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      boot.material.dispose(); crown.dispose(); plane.dispose(); texture.dispose(); plantTexture.dispose();
    },
  };
}
