import * as THREE from './vendor/three.module.min.mjs';
import { GLTFLoader } from './vendor/GLTFLoader.mjs';

const ROOT = new URL('./3d/', import.meta.url);
const RAIN_LIGHT = new THREE.Color('#c4d9eb');
const OVERCAST = new THREE.Color('#929fae');
const CLEAR = new THREE.Color('#ffffff');

const CLOUD_DRIFT = `
  vec2 driftingCloudUV(vec2 uv, float seconds) {
    // Work in the opening's elliptical coordinates to roll the cloud rim.
    vec2 scale = vec2(.107,.092);
    vec2 p = (uv - vec2(.50625,.6145))/scale;
    float bank = smoothstep(1.02,1.95,length(p)), ring = 1.-bank;
    float angle = .24*sin(seconds*.28)*ring;
    float c = cos(angle), s = sin(angle);
    vec2 twisted = mat2(c,s,-s,c)*p*(1.-.047*sin(seconds*.62)*ring);
    vec2 opening = vec2(.0036*sin(seconds*.39),.0023*sin(seconds*.30));
    vec2 edge = smoothstep(vec2(0.),vec2(.07),min(uv,1.-uv));
    vec2 drift = vec2(-.029*sin(seconds*.17), .009*sin(seconds*.21));
    return uv + (twisted-p)*scale - opening*ring + drift*bank*edge;
  }
`;

const SHAFTS = [
  [[1.48,-.29,-6.09],[6.34,24.8,-53],2.72,.103],
  [[2.39,-.25,-6.30],[5.71,24.1,-51],.77,.086],
  [[.64,-.20,-6.19],[5.35,24.6,-52],.62,.064],
];

const STORM_REFLECTION = `
  uniform sampler2D stormAtlas;
  vec3 wetStormReflection(vec3 ray, vec3 blue, float seconds, float openingVisible) {
    float azimuth = atan(ray.x,-ray.z) - .01005*sin(seconds*.39);
    float elevation = asin(clamp(ray.y,-1.,1.)) + .0048*sin(seconds*.30);
    vec2 offset = vec2((azimuth-.0174533)*.891,elevation-.471239);
    float angle = -.25*sin(seconds*.28);
    float c = cos(angle), s = sin(angle);
    // Undo the rim's rotation in the tangent plane before measuring the ellipse.
    vec2 opening = (mat2(c,s,-s,c)*offset)/vec2(.171,.085)/(1.+.10*sin(seconds*.62));
    float aperture = 1.-smoothstep(.98,1.22,length(opening));
    vec2 uv = vec2(.5+azimuth/6.2831853,.5-elevation/3.14159265);
    return mix(texture2D(stormAtlas,uv).rgb,blue,aperture*openingVisible);
  }
`;

function animateSky(material, clock) {
  material.onBeforeCompile = shader => {
    shader.uniforms.clock = clock;
    shader.fragmentShader = 'uniform float clock;\n' + CLOUD_DRIFT
      + shader.fragmentShader.replace('#include <map_fragment>',
        'diffuseColor *= texture2D(map, driftingCloudUV(vMapUv, clock));');
  };
}

async function loadModel(file) {
  const loader = new GLTFLoader();
  const response = await fetch(new URL(file, ROOT));
  if (response.ok) return loader.parseAsync(await response.arrayBuffer(), ROOT.href);
  if (response.status !== 404) throw new Error(`Could not fetch ${file}: ${response.status}`);
  const manifest = await fetch(new URL('parts.json', ROOT));
  const count = manifest.ok && (await manifest.json())[file];
  if (!Number.isInteger(count) || count < 1) throw new Error('Missing rooftop model ' + file);
  const parts = await Promise.all(Array.from({length: count}, async (_, i) => {
    const part = await fetch(new URL(file + '.' + i, ROOT));
    if (!part.ok) throw new Error('Missing part ' + i + ' of ' + file);
    return part.arrayBuffer();
  }));
  return loader.parseAsync(await new Blob(parts).arrayBuffer(), ROOT.href);
}

// Integrate the same feathered, bounded column used by the native Cycles volume.
// The entry/exit distances are clipped to both ends of the cylinder.
export function shaft(foot, top, radius, gain, weather) {
  const a = new THREE.Vector3(...foot), b = new THREE.Vector3(...top);
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0,1,0);
  const aperture = new THREE.Vector3();
  const length = a.distanceTo(b);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { radius: {value: radius}, lengthM: {value: length}, gain: {value: gain}, weather },
    vertexShader: `
      varying vec3 surface, eye;
      void main() {
        surface = position;
        eye = (inverse(modelViewMatrix) * vec4(0.,0.,0.,1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 surface, eye;
      uniform float radius, lengthM, gain, weather;
      void main() {
        vec3 d = normalize(surface-eye);
        float A = max(dot(d.xz,d.xz),1.e-6), B = dot(eye.xz,d.xz);
        float root = sqrt(max(0.,B*B-A*(dot(eye.xz,eye.xz)-radius*radius)));
        float lo = max(0.,(-B-root)/A), hi = (-B+root)/A;
        if(abs(d.y)>.0001) {
          vec2 cap = (vec2(-.5,.5)*lengthM-eye.y)/d.y;
          lo=max(lo,min(cap.x,cap.y)); hi=min(hi,max(cap.x,cap.y));
        }
        float stepM=max(0.,hi-lo)/12., sum=0.;
        for(int i=0;i<12;i++){
          vec3 p=eye+d*(lo+(float(i)+.5)*stepM);
          float r = length(p.xz)/radius;
          float core = 1.-smoothstep(.03,.85,r);
          float halo = .09*(1.-smoothstep(.55,1.,r));
          sum += (core+halo)*(1.-smoothstep(.24,1.,p.y/lengthM+.5));
        }
        gl_FragColor=vec4(1.,.76,.47,(1.-exp(-gain*sum*stepM))*(1.-weather));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 24), material);
  mesh.renderOrder = 2;
  return {
    mesh,
    update(seconds, index) {
      // Convert the same UV displacement as CLOUD_DRIFT to metres at this shaft.
      aperture.copy(b);
      aperture.x += -b.z*THREE.MathUtils.degToRad(160)*.0036*Math.sin(seconds*.39);
      aperture.y -= -b.z*630/300*.0023*Math.sin(seconds*.30);
      axis.copy(aperture).sub(a);
      mesh.position.copy(a).lerp(aperture,.5);
      mesh.scale.y = axis.length()/length;
      mesh.quaternion.setFromUnitVectors(up,axis.normalize());
      mesh.visible = weather.value < .999;
      material.uniforms.gain.value = gain*(.91+.09*Math.cos(seconds*.95+index*1.2)+.045*Math.sin(seconds*2.1+index*.8));
    },
  };
}

function projectMeadow(shader, clock, weather, { bend, sampleCanopy }) {
  if (bend) Object.assign(shader.uniforms, { clock, weather });
  shader.vertexShader = (bend ? 'uniform float clock,weather;\n' : '')
    + (sampleCanopy ? 'varying vec3 meadow;\n' : '')
    + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 roofPoint = vec4(transformed,1.);
      #ifdef USE_BATCHING
        roofPoint = batchingMatrix*roofPoint;
      #endif
      #ifdef USE_INSTANCING
        roofPoint = instanceMatrix*roofPoint;
      #endif
      roofPoint = modelMatrix*roofPoint;
      ${sampleCanopy ? 'meadow = roofPoint.xyz;' : ''}
      ${bend ? `
        // Evaluate wind at each shoot's origin and anchor its roots.
        vec4 origin = vec4(0.,0.,0.,1.);
        #ifdef USE_BATCHING
          origin = batchingMatrix*origin;
        #endif
        #ifdef USE_INSTANCING
          origin = instanceMatrix*origin;
        #endif
        origin = modelMatrix*origin;
        float height = clamp(roofPoint.y - max(0.,origin.y), 0., 1.5);
        float phase = origin.x*1.55 + origin.z*.82;
        float gust = .44*sin(phase-clock*2.) + .23*sin(.63*phase-clock*3.67);
        float sway = .25*height*height*gust*(1.+weather*.48);
        roofPoint.xyz += vec3(sway, -.20*abs(sway), .44*sway);
      ` : ''}
      vec4 mvPosition = viewMatrix*roofPoint;
      gl_Position = projectionMatrix*mvPosition;`)
      // The lighting and distance shaders need the same bent position as projection.
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = roofPoint;');
}

function canopyLighting(mat, atlas, clock, weather, surface, mirror) {
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { roofAtlas: {value: atlas}, clock, weather });
    if (mirror) Object.assign(shader.uniforms, mirror.uniforms);
    projectMeadow(shader, clock, weather, { bend: surface === 'foliage', sampleCanopy: true });
    shader.fragmentShader = 'uniform sampler2D roofAtlas; uniform float clock,weather; varying vec3 meadow;\n'
      + (mirror ? 'uniform sampler2D puddleMirror; uniform float mirrorWeight; uniform mat4 mirrorProjection;\n' : '')
      + shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec2 p=vec2(meadow.x,-meadow.z);
        vec2 st=clamp((p+vec2(5.,3.))/13.,.001,.999);
        vec2 uv=vec2(.5*st.x,1.-.5*st.y);
        vec3 dry=texture2D(roofAtlas,uv,1.).rgb, wet=texture2D(roofAtlas,uv+vec2(.5,-.5),1.).rgb;
        float cloud=.91+.09*sin(p.x*1.8+p.y*.72-clock*.32+sin(p.y*.97+clock*.13));
        vec3 baked=mix(dry*cloud,wet,weather);
        ${surface === 'ground' ? `
          vec3 key = normalize(mat3(viewMatrix) * vec3(.21,.71,-.67));
          float relief = dot(normal - nonPerturbedNormal, key);
          outgoingLight = baked * (.82 + .26*relief);
          ${mirror ? `
          vec4 projected = mirrorProjection * vec4(meadow.x,.016,meadow.z,1.);
          vec2 mirrorUV = projected.xy / projected.w;
          vec2 margin = min(mirrorUV,1.-mirrorUV);
          float inside = smoothstep(.002,.075,min(margin.x,margin.y));
          mirrorUV = clamp(mirrorUV,.004,.996);
          vec2 blur = roughnessFactor*vec2(.034,.047);
          vec3 reflection = .40*texture2D(puddleMirror,mirrorUV).rgb;
          reflection += .15*(texture2D(puddleMirror,mirrorUV+vec2(blur.x,0.)).rgb
            + texture2D(puddleMirror,mirrorUV-vec2(blur.x,0.)).rgb
            + texture2D(puddleMirror,mirrorUV+vec2(0.,blur.y)).rgb
            + texture2D(puddleMirror,mirrorUV-vec2(0.,blur.y)).rgb);
          vec3 eye = normalize(cameraPosition - meadow);
          float sheen = (.075+.41*pow(1.-clamp(eye.y,0.,1.),2.5))*(1.12-roughnessFactor);
          outgoingLight = mix(outgoingLight, reflection*vec3(.80,.89,.97), sheen*mirrorWeight*inside);
          ` : ''}
        ` : surface === 'craft' ? `
          float nearGround = 1.-smoothstep(.04,.68,meadow.y);
          outgoingLight *= 1.-nearGround*clamp(.32-length(baked)*.25,.03,.30);
          outgoingLight += diffuseColor.rgb*(.045+baked*.18);
          // In rain the torii stays a dark wet vermilion, with a faint sky sheen on its top faces.
          float vermilion = smoothstep(.06,.2,diffuseColor.r-diffuseColor.g);
          float topFace = pow(max(0.,dot(normal,normalize(mat3(viewMatrix)*vec3(0.,1.,0.)))),4.);
          outgoingLight += weather*vermilion*(diffuseColor.rgb*.11 + vec3(.09,.12,.16)*topFace*.7);
          outgoingLight = mix(outgoingLight,vec3(.16,.21,.28),1.-exp(-.0032*length(cameraPosition-meadow)));
          // Stepping stones and footings take the floor's baked light (they read as holes
          // under realtime rain light alone): a touch lighter than the slabs, with a wet
          // sheen on top and darker, water-filled edges.
          float setts = 1.-smoothstep(.07,.16,meadow.y);
          vec3 up = inverseTransformDirection(normal, viewMatrix);
          float top = smoothstep(.55,.92,up.y);
          vec3 eye = normalize(cameraPosition-meadow);
          float sheen = (.03+.16*pow(1.-clamp(eye.y,0.,1.),3.))*(.55+.45*weather)*top;
          vec3 stone = baked*mix(.62,1.08,top)*mix(.9,.46,weather) + sheen*vec3(.36,.42,.48);
          outgoingLight = mix(outgoingLight,stone,setts);
        ` : `
          float source=max(.04,dot(diffuseColor.rgb,vec3(.22,.66,.12)));
          float lightLevel=dot(baked,vec3(.22,.66,.12));
          vec3 transmitted=diffuseColor.rgb*(.08+1.8*lightLevel)+baked*.20;
          outgoingLight=outgoingLight*cloud*.56+transmitted*min(1.,source*8.);
          float air=1.-exp(-.0016*length(cameraPosition-meadow));
          outgoingLight=mix(outgoingLight,vec3(.18,.26,.34),air);
        `}
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `roof-${surface}-${!!mirror}`;
}
function districtLighting(material, clock, weather, stormAtlas) {
  const glazing = material.name.startsWith('District glazing');
  const lamps = material.name.startsWith('District windows');
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { clock, weather });
    if (stormAtlas) shader.uniforms.districtAtlas = { value: stormAtlas };
    shader.vertexShader = 'varying vec3 districtPoint;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 districtVertex = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        districtVertex = instanceMatrix * districtVertex;
      #endif
      districtPoint = (modelMatrix * districtVertex).xyz;
      #include <project_vertex>`);
    shader.fragmentShader = `varying vec3 districtPoint; uniform float clock, weather;
      // Mean tone of the slate storm atlas, linear.
      const vec3 DISTRICT_HAZE = vec3(.10,.155,.20);
      float districtCloudHeight() {
        return districtPoint.y + 5.*sin(districtPoint.x*.20 + districtPoint.z*.075 - clock*.076)
          + 3.*sin(districtPoint.z*.28 + districtPoint.y*.16);
      }
      ${stormAtlas ? `
      uniform sampler2D districtAtlas;
      vec3 districtCloud(vec3 ray) {
        float az = atan(ray.x,-ray.z) - .01005*sin(clock*.39);
        float el = asin(clamp(ray.y,-1.,1.)) + .0048*sin(clock*.30);
        return texture2D(districtAtlas,vec2(.5+az/6.2831853,.5-el/3.14159265)).rgb;
      }` : ''}
    `
      + shader.fragmentShader.replace('#include <opaque_fragment>', `
        float cloud = .79 + .21*sin(districtPoint.x*.42 + districtPoint.z*.29 - clock*.21 + sin(districtPoint.z*.15));
        float distanceToRoof = length(cameraPosition - districtPoint);
        float depth = 1. - exp(-max(0., distanceToRoof - 7.)*(.029 + .012*weather));
        float cloudTop = smoothstep(-1., 24., districtCloudHeight());
        // Haze grows with distance (about 20% on the nearest blocks, 70% on the skyline) and
        // thickens toward the street, but never dissolves a tower: silhouettes stay solid.
        float far = smoothstep(12., 95., distanceToRoof);
        float street = smoothstep(-2., -22., districtPoint.y);
        float veil = clamp(mix(.2, .7, far) + .18*street + .1*cloudTop*far + .05*weather, 0., .82);
        vec3 wall = inverseTransformDirection(normal, viewMatrix);
        float facade = 1. - smoothstep(.25, .6, abs(wall.y));
        vec3 direct = outgoingLight*cloud;
        ${lamps ? '' : `
        // Suppress the close rooftop's warm spot spill on distant plaster.
        direct *= vec3(.71,.88,1.03)/(.96+1.32*dot(direct,vec3(.22,.65,.13)));
        `}
        vec3 lit = direct + diffuseColor.rgb*.14;
        ${lamps ? `
        // One lit room per modelled pane: amber, brightest at the ceiling, darker at the sill,
        // some behind a blind or a drawn curtain. The UV runs 0-1 across the pane quad.
        vec2 room = (vec2(vUv.x, 1. - vUv.y)*2. - .018)/.964;
        float upward = dFdx(room.y)*dFdx(districtPoint.y) + dFdy(room.y)*dFdy(districtPoint.y);
        if (upward < 0.) room.y = 1. - room.y;
        float pick = fract(sin(dot(floor(districtPoint*.9), vec3(12.99,78.23,37.72)))*43758.55);
        float glow = mix(.42, 1.08, smoothstep(.05, .95, room.y));
        glow *= 1. - .55*step(.72, pick)*step(.5, fract(room.y*7.))*smoothstep(.6, .2, room.y);
        glow *= 1. - .6*step(pick, .2)*smoothstep(.34, .22, room.x);
        lit = vec3(1., .50, .13)*1.7*glow;
        veil *= .45;` : `
        // Shaft-side faces warm up in the sunny finale; the far sides cool.
        float sunward = dot(wall.xz, normalize(vec2(3., -20.) - districtPoint.xz));
        lit *= mix(vec3(1.), mix(vec3(.80,.88,1.05), vec3(1.28,1.04,.80), smoothstep(-.3,.6,sunward)), facade*(1. - weather));
        ${glazing ? 'lit *= .5; // one consistent dark glass that mirrors the sky' : ''}
        `}
        vec3 toBreak = (districtPoint - vec3(4.10, 3., -24.4))*vec3(.13, .16, .12);
        float spill = exp(-dot(toBreak, toBreak));
        lit += vec3(.078, .057, .035)*spill*(1. - weather)*cloud;
        vec3 fog = mix(vec3(.107, .167, .208), vec3(.19, .25, .29), cloudTop);
        vec3 lineOfSight = normalize(districtPoint - cameraPosition);
        ${stormAtlas ? `
        fog = mix(fog,DISTRICT_HAZE*mix(.95,.72,weather),smoothstep(.15,1.,cloudTop));
        ${glazing ? `
        vec3 reflected = districtCloud(reflect(lineOfSight,wall));
        float reflection = .07 + .2*pow(1. - clamp(abs(dot(wall,lineOfSight)),0.,1.),2.);
        lit += reflected*reflection*(.42 + .58*cloud);
        // Squared via dot(): GLSL pow() is undefined for the negative offsets left of and below the rim.
        vec2 rimOffset = vec2((districtPoint.x-17.8)*.39, (districtPoint.y-9.)*.102);
        float towerRim = exp(-dot(rimOffset, rimOffset));
        lit += vec3(.30,.19,.10)*towerRim*max(0.,-wall.x)*(1. - weather);` : ''}
        ` : ''}
        float value = dot(lit,vec3(.22,.65,.13));
        lit = mix(lit,value*vec3(.73,.89,1.07),.12+.32*far);
        outgoingLight = mix(lit, mix(fog, fog*vec3(.74,.88,1.07),far), veil);
        #include <opaque_fragment>`)
      .replace('#include <colorspace_fragment>', `
        #include <colorspace_fragment>
        ${stormAtlas ? `
        // Sink the upper facade toward the overall cloud tone after tone mapping, without
        // sampling the clouds behind it (that read as see-through towers).
        vec3 backdropColor = DISTRICT_HAZE*mix(.91,.65,weather);
        float dissolved = .45*smoothstep(8.,31.,districtCloudHeight())*smoothstep(12.,95.,length(cameraPosition-districtPoint));
        gl_FragColor.rgb = mix(gl_FragColor.rgb,linearToOutputTexel(vec4(backdropColor,1.)).rgb,dissolved);
        ` : ''}
      `);
  };
  // Lit panes need their quad UVs for the ceiling-to-sill gradient.
  if (lamps) material.defines = { ...material.defines, USE_UV: '' };
  material.customProgramCacheKey = () => `rooftop-district-${glazing}-${lamps}-${!!stormAtlas}`;
}

function rainCurtain() {
  // Fixed seed and absolute film time keep cuts, seeks and swapped halves identical.
  const count = 850;
  const positions = new Float32Array(count * 6);
  const ends = new Float32Array(count * 2);
  let seed = 4387;
  const next = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    const p = [(next() - .5) * 17, next() * 6, (next() - .5) * 16];
    positions.set(p, i * 6);
    positions.set(p, i * 6 + 3);
    ends[i * 2 + 1] = .06 + next() * .10;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('tip', new THREE.BufferAttribute(ends, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, amount: { value: 0 } },
    vertexShader: `
      uniform float time;
      attribute float tip;
      void main() {
        float h = mod(position.y - time * (3.8 + .22 * position.y), 6.);
        vec3 p = vec3(position.x + (h - 3.) * .19, h, position.z);
        p.xy += vec2(.19, 1.) * tip;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float amount;
      void main() {
        gl_FragColor = vec4(.55, .67, .77, .35 * amount);
        #include <colorspace_fragment>
      }`,
  });
  const rain = new THREE.LineSegments(geometry, material);
  rain.name = 'Rain over the parapet';
  rain.frustumCulled = false;
  return rain;
}

function puddleReflection(scene, group, surfaces, floor, rain, variants, clock, weather, ultra) {
  const target = new THREE.WebGLRenderTarget(ultra ? 768 : 480, ultra ? 432 : 270);
  const camera = new THREE.PerspectiveCamera();
  const up = new THREE.Vector3(), forward = new THREE.Vector3(), surfacePoint = new THREE.Vector3();
  const frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  const previousWorld = new THREE.Matrix4(), previousProjection = new THREE.Matrix4();
  const bias = new THREE.Matrix4().set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
  const uniforms = {
    puddleMirror: { value: target.texture },
    mirrorProjection: { value: new THREE.Matrix4() },
    mirrorWeight: { value: 0 },
  };
  const mirrorSurface = surfaces.find(mesh => mesh.name === 'web_Torii_mirror_puddle') ?? surfaces[0];
  const receivers = [...surfaces, ...floor];
  const previousBeforeRender = scene.onBeforeRender;
  let lastClock, lastWeather, lastHeight, lastVisibility, reflecting = false;

  function beforeScene(renderer, world, eye, renderTarget) {
    if (reflecting) return;
    previousBeforeRender.call(this,renderer,world,eye,renderTarget);
    if (!group.visible || !eye.isPerspectiveCamera || renderer.xr.isPresenting) return;
    viewProjection.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection,eye.coordinateSystem,eye.reversedDepth);
    if (receivers.every(mesh => !mesh.visible || !frustum.intersectsObject(mesh))) return;
    const height = surfacePoint.set(0, .016, 0).applyMatrix4(mirrorSurface.matrixWorld).y;
    camera.position.setFromMatrixPosition(eye.matrixWorld);
    if (camera.position.y <= height) return;
    const visibility = variants.reduce((bits,mesh) => (bits << 1) | Number(mesh.visible),0);
    if (clock.value === lastClock && weather.value === lastWeather && height === lastHeight
        && visibility === lastVisibility && previousWorld.equals(eye.matrixWorld)
        && previousProjection.equals(eye.projectionMatrix)) return;
    camera.position.y = 2*height - camera.position.y;
    camera.up.copy(up.setFromMatrixColumn(eye.matrixWorld, 1));
    camera.up.y *= -1;
    eye.getWorldDirection(forward);
    forward.y *= -1;
    camera.lookAt(forward.add(camera.position));
    camera.updateMatrixWorld();
    camera.projectionMatrix.copy(eye.projectionMatrix);
    camera.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
    uniforms.mirrorProjection.value.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    clip.constant = -height - .002;

    // The three puddle meshes share a plane. Draw once for this camera and time,
    // without re-entering from water or changing the outer film pass's settings.
    const activeTarget = renderer.getRenderTarget();
    const cubeFace = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const previousClipping = renderer.clippingPlanes, autoShadows = renderer.shadowMap.autoUpdate;
    const hidden = [...receivers, rain].filter(mesh => mesh.visible);
    reflecting = true;
    for (const mesh of hidden) mesh.visible = false;
    try {
      renderer.clippingPlanes = [...previousClipping, clip];
      // Consume any pending shadow update here instead of reflecting last frame's foliage pose.
      // The meshes hidden for this pass cast no shadows, so the outer pass reuses the same map
      // and a seek to the same frame always reflects the same shadows.
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(world, camera);
      uniforms.mirrorWeight.value = 1;
      lastClock = clock.value;
      lastWeather = weather.value;
      lastHeight = height;
      lastVisibility = visibility;
      previousWorld.copy(eye.matrixWorld);
      previousProjection.copy(eye.projectionMatrix);
    } finally {
      renderer.setRenderTarget(activeTarget, cubeFace, mip);
      renderer.clippingPlanes = previousClipping;
      renderer.shadowMap.autoUpdate = autoShadows;
      for (const mesh of hidden) mesh.visible = true;
      reflecting = false;
    }
  }
  // Run before the outer pass prepares its clipping uniforms and draw list.
  scene.onBeforeRender = beforeScene;
  return { uniforms, dispose() {
    if (scene.onBeforeRender === beforeScene) scene.onBeforeRender = previousBeforeRender;
    target.dispose();
  } };
}

function reflectSky(material, skyMap, clock, weather, openingVisible, gate, stormAtlas, mirror) {
  // The horizon, cloud opening and glitter in the water follow the actual viewing ray.
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { vault: { value: skyMap }, clock, weather, openingVisible });
    if (mirror) Object.assign(shader.uniforms, mirror.uniforms);
    if (stormAtlas) shader.uniforms.stormAtlas = { value: stormAtlas };
    if (gate) shader.uniforms.gateFromWorld = { value: gate };
    shader.vertexShader = 'varying vec3 rooftopPoint;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nrooftopPoint = (modelMatrix * vec4(transformed, 1.)).xyz;'
    );
    shader.fragmentShader = `
      varying vec3 rooftopPoint;
      uniform sampler2D vault;
      uniform float clock, weather, openingVisible;
      ${mirror ? 'uniform sampler2D puddleMirror; uniform mat4 mirrorProjection; uniform float mirrorWeight;' : ''}
    ` + CLOUD_DRIFT + (stormAtlas ? STORM_REFLECTION : '') + (gate ? `
      uniform mat4 gateFromWorld;
      float boxSilhouette(vec2 p, vec2 center, vec2 halfSize) {
        vec2 d = abs(p-center)-halfSize;
        return 1.-smoothstep(-.008,.025,max(d.x,d.y));
      }
      // Wet concrete gets a distorted planar silhouette of the torii joinery.
      vec3 toriiReflection(vec3 start, vec3 ray, vec3 sky) {
        vec3 p=(gateFromWorld*vec4(start,1.)).xyz;
        vec3 r=(gateFromWorld*vec4(ray,0.)).xyz;
        float distanceToGate=-p.z/min(-.0001,r.z);
        if (r.z>=-.0001 || distanceToGate<=0. || distanceToGate>22.) return sky;
        vec2 q=p.xy+r.xy*distanceToGate;
        // Classic gate: posts lean in 5 degrees, nuki 27% down, kasagi overhanging 45%.
        float post=boxSilhouette(vec2(abs(q.x)+.0873*(q.y-.13),q.y),vec2(.76,1.),vec2(.067,.86));
        float bar=boxSilhouette(q,vec2(0.,1.40),vec2(.82,.042));
        float lintel=boxSilhouette(vec2(q.x,q.y-.03*q.x*q.x),vec2(0.,1.82),vec2(1.17,.11));
        return mix(sky,vec3(.27,.066,.029),max(post,max(bar,lintel))*.72);
      }
    ` : '') + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec2 p = rooftopPoint.xz;
      vec2 cell = floor(p*8.0);
      float phase = fract(sin(dot(cell,vec2(41.17,63.29)))*275.19 + clock*.83);
      vec2 offset = fract(p*8.0)-.5;
      float radius = length(offset);
      float ring = cos(45.*(radius - phase*.72)) * exp(-16.*abs(radius - phase*.72)) * (1. - phase);
      vec2 n = offset * ring + .19*vec2(sin(44.*p.y + clock),sin(38.*p.x - 13.*p.y + clock*1.4));
      vec3 eye = normalize(cameraPosition - rooftopPoint);
      vec3 refl = reflect(-eye, normalize(vec3(n.x*(.003+.025*weather),1.,n.y*(.006+.021*weather))));
      vec2 uv = vec2(.5 + atan(refl.x, -refl.z)/2.7925268,
                     (540.-300.*refl.y/max(.025,length(refl.xz)))/630.);
      uv = clamp(uv,.001,.999);
      vec3 reflected = texture2D(vault, driftingCloudUV(uv, clock)).rgb;
      ${stormAtlas ? 'reflected = wetStormReflection(refl,reflected,clock,openingVisible);' : ''}
      ${gate ? 'reflected = toriiReflection(rooftopPoint,refl,reflected);' : ''}
      ${mirror ? `
      vec4 projected = mirrorProjection * vec4(rooftopPoint, 1.);
      vec2 wetUV = projected.xy / projected.w + n*(.0009 + .009*weather);
      vec2 margin = min(wetUV, 1.-wetUV);
      float inside = smoothstep(0., .025, min(margin.x,margin.y));
      vec3 sceneReflection = texture2D(puddleMirror, clamp(wetUV,.001,.999)).rgb;
      reflected = mix(reflected,sceneReflection,mirrorWeight*inside*mix(.95,.73,openingVisible));
      ` : ''}
      // About half a stop under the paving's sky so the puddles don't lead the eye.
      reflected *= .71*mix(vec3(.86,.91,.96),vec3(.64,.75,.82),weather);
      outgoingLight = mix(vec3(.020,.028,.033) + outgoingLight*.40, reflected,
        .40 + .48*pow(1.-max(0.,eye.y),1.8));
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `roof-water-${!!gate}-${!!stormAtlas}-${!!mirror}`;
}

/**
 * Load one independent location into a film pass. quality uses the player's 'auto'
 * or '4k' value. presets.lowWide, .highWide, .flowers and .toriiClose are PerspectiveCameras
 * authored in the .blend at 16:9. update takes seconds and rain from 0 (light
 * shower under the opening) to 1 (full rain).
 * The caller owns renderer size, tone mapping, shadow enablement and pass order.
 *
 * Optional handles for variants sharing this set:
 * floorMaterial and puddleMaterial are the live surface materials (or null).
 * vegetationMaterials is an array of live foliage materials with wind support.
 * sky is the complete backdrop group. hole is the painted opening and rim
 * inside sky. Hide either via .visible; with just hole hidden, update() closes the
 * storm cover behind it. opening.value (0-1, default 1) parts that cover over the
 * visible hole for an animated reveal. beams is an array of light-shaft meshes, shown
 * only with the opening; rain is the built-in streaks object. Far-away light patches follow update(t, rain).
 * Material and object handles are owned by this set and released by dispose().
 */
export async function addRooftop(scene, { quality = 'auto', renderer } = {}) {
  const ultra = quality === '4k';
  const file = 'overgrown-rooftop' + (ultra ? '-ultra' : '') + '.glb';
  const { scene: group } = await loadModel(file);
  group.name = 'Overgrown rooftop';
  const presets = Object.fromEntries(['lowWide', 'highWide', 'flowers', 'toriiClose'].map(name => [name, group.getObjectByName('preset_' + name)]));
  const geometries = new Set(), materials = new Set(), textures = new Set(), instances = [];
  const foliage = [];
  const cloudMeshes = [], backdrop = [], aperture = [], puddles = [], groundMeshes = [];
  const craft = new Set(), district = new Set();
  let sky, cloudCover, cloudRim, cloudBanks, water, ground;
  const anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 1);
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    if (mesh.isInstancedMesh) instances.push(mesh);
    const mat = mesh.material;
    materials.add(mat);
    for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value);
    if (mat.map) mat.map.anisotropy = anisotropy;
    if (mat.name === 'Painted sky' || mat.name === 'Painted sky still') {
      sky ??= new THREE.MeshBasicMaterial({ map: mat.map ?? mat.emissiveMap, side: THREE.DoubleSide,
        depthWrite: false, fog: false, toneMapped: false });
      mesh.material = sky;
      mesh.renderOrder = -100;
      aperture.push(mesh);
      materials.add(sky);
    } else if (mat.name === 'Storm cloud cover') {
      cloudCover ??= new THREE.MeshBasicMaterial({ map: mat.map ?? mat.emissiveMap,
        side: THREE.DoubleSide, depthWrite: true, fog: false, toneMapped: false });
      mesh.material = cloudCover;
      backdrop.push(mesh);
      cloudMeshes.push(mesh);
      materials.add(cloudCover);
    } else if (mat.name === 'Storm aperture alpha') {
      cloudRim ??= new THREE.MeshBasicMaterial({ map: mat.emissiveMap ?? mat.map, vertexColors: true,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
      mesh.material = cloudRim;
      mesh.renderOrder = -10;
      aperture.push(mesh);
      cloudMeshes.push(mesh);
      materials.add(cloudRim);
    } else if (mat.name === 'Storm bank alpha') {
      cloudBanks ??= new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true,
        depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
      mesh.material = cloudBanks;
      mesh.renderOrder = 1;
      backdrop.push(mesh);
      cloudMeshes.push(mesh);
      materials.add(cloudBanks);
    } else {
      mesh.receiveShadow = true;
      mesh.castShadow = !['Puddle', 'Wet paving fringe', 'Crevice', 'Canopy lightmap'].includes(mat.name);
      if (mat.name === 'Puddle') {
        water = mat;
        mat.depthWrite = false;
        mesh.renderOrder = 2;
        puddles.push(mesh);
      }
      if (mat.name === 'Wet paving fringe') {
        mat.depthWrite = false;
        mesh.renderOrder = 1;
      }
      if (mat.name.startsWith('Tank steel')) mat.emissive.setRGB(.019,.025,.028);
      if (mat.name.startsWith('Storm-aged tank paint') && mat.map) {
        mat.emissiveMap = mat.map;
        mat.emissive.setRGB(.11,.13,.14);
        mat.emissiveIntensity = .42;
      }
      if (mat.name === 'Canopy lightmap') {
        ground = mat;
        groundMeshes.push(mesh);
      }
      if (mat.name === 'Botanical pigment' || mat.name === 'Flower bank') foliage.push(mesh);
      if (mat.name.startsWith('Torii ') || mat.name.startsWith('Shrine ')) craft.add(mat);
      // The floor grate shares the railings' iron; give it the floor's baked light so it
      // reads as wet rusted iron in rain instead of a black hole.
      if (mesh.name.includes('Grated_scupper')) {
        mesh.material = mat.clone();
        materials.add(mesh.material);
        craft.add(mesh.material);
      }
      if (mat.name.startsWith('District ')) {
        mesh.castShadow = mesh.receiveShadow = false;
        district.add(mat);
      }
    }
  });
  const clock = { value: 0 }, weather = { value: 0 };
  const skyNode = new THREE.Group(), hole = new THREE.Group();
  skyNode.name = 'Rooftop sky';
  hole.name = 'Cloud opening paint and rim';
  skyNode.add(hole);
  group.add(skyNode);
  // Closed storm cover drawn first, shown whenever hole is hidden, so callers never see
  // the empty background through the opening. While handles.opening is below 1 it is drawn
  // over the painted sky instead, with a torn hole that grows to the painted opening.
  const opening = { value: 1 };
  const overcast = cloudCover?.map ? new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    uniforms: { atlas: { value: cloudCover.map }, clock, weather, opening: { value: 0 } },
    vertexShader: `varying vec3 overcastPoint;
      void main() {
        overcastPoint = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(overcastPoint, 1.);
      }`,
    fragmentShader: `uniform sampler2D atlas; uniform float clock, weather, opening; varying vec3 overcastPoint;
      void main() {
        vec3 ray = normalize(overcastPoint - cameraPosition);
        float az = atan(ray.x,-ray.z) - .01005*sin(clock*.39);
        float el = asin(clamp(ray.y,-1.,1.)) + .0048*sin(clock*.30);
        vec2 uv = vec2(.5+az/6.2831853,.5-el/3.14159265);
        float alpha = 1.;
        if (opening > 0.) {
          // The painted opening's ellipse (see STORM_REFLECTION), scaled by how far it has opened.
          vec2 offset = vec2((az-.0174533)*.891, el-.471239);
          float angle = -.25*sin(clock*.28), c = cos(angle), s = sin(angle);
          float r = length((mat2(c,s,-s,c)*offset)/vec2(.171,.085)) / max(opening, .001);
          float tear = dot(texture2D(atlas, uv*vec2(5.,3.)).rgb, vec3(.33));
          alpha = smoothstep(.62, 1.18, r + .45*(tear-.5));
        }
        gl_FragColor = vec4(texture2D(atlas,uv).rgb*mix(.91,.65,weather),alpha);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    // Opaque-list blending, so it still sorts by renderOrder ahead of the set.
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })) : null;
  if (overcast) {
    overcast.name = 'Closed storm cover';
    overcast.renderOrder = -1000;
    overcast.frustumCulled = false;
    overcast.visible = false;
    skyNode.add(overcast);
    geometries.add(overcast.geometry);
    materials.add(overcast.material);
  }
  for (const mesh of backdrop) skyNode.attach(mesh);
  for (const mesh of aperture) hole.attach(mesh);
  const vegetationMaterials = [...new Set(foliage.map(mesh => mesh.material))];
  for (const material of district) districtLighting(material, clock, weather, cloudCover?.map);
  if (sky) animateSky(sky, clock);
  if (ground?.map) {
    for (const mat of vegetationMaterials) {
      canopyLighting(mat, ground.map, clock, weather, 'foliage');
    }
    for (const mat of craft) canopyLighting(mat, ground.map, clock, weather, 'craft');
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    const distance = new THREE.MeshDistanceMaterial();
    for (const mat of [depth, distance]) {
      mat.onBeforeCompile = shader => projectMeadow(shader, clock, weather, { bend: true });
      materials.add(mat);
    }
    for (const mesh of foliage) {
      mesh.customDepthMaterial = depth;
      mesh.customDistanceMaterial = distance;
    }
  }
  const anchor = group.getObjectByName('ToriiReflectionAnchor');
  group.updateMatrixWorld(true);
  const rain = rainCurtain();
  rain.renderOrder = 3;
  const beams = SHAFTS.map(([foot,top,radius,gain]) => shaft(foot,top,radius,gain,weather));
  const beamMeshes = beams.map(({ mesh }) => mesh);
  const openingVisible = { value: 1 };
  const mirror = water && sky?.map && scene.isScene
    ? puddleReflection(scene, group, puddles, groundMeshes, rain, [skyNode,hole,...beamMeshes], clock, weather, ultra) : null;
  if (ground?.map) canopyLighting(ground, ground.map, clock, weather, 'ground', mirror);
  if (water && sky?.map) {
    reflectSky(water,sky.map,clock,weather,openingVisible,anchor?.matrixWorld.clone().invert(),cloudCover?.map,mirror);
  }
  geometries.add(rain.geometry);
  materials.add(rain.material);
  const fill = new THREE.HemisphereLight('#a9c8ee', '#445651', .48);
  const sun = new THREE.DirectionalLight(RAIN_LIGHT, .45);
  sun.position.set(2.2, 8.2, -19);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(ultra ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: .5, far: 42 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00018;
  sun.shadow.normalBias = .009;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  for (const { mesh: beam } of beams) {
    group.add(beam);
    geometries.add(beam.geometry);
    materials.add(beam.material);
  }
  const patches = [
    [[1.9,7,-16.7],[1.72,.18,-4.16],1610,14],
    [[.2,7.1,-16],[.52,.25,-5.05],260,7],
    [[3.05,4.85,-14.3],[3.63,1.10,-7.26],305,11],
    [[-.14,1.88,-4.14],[1.15,1.32,-6.55],10,46],
    [[3.16,5.95,-10.6],[1.46,.15,-6.02],640,40],
  ].map(([pos, aim, power, angle]) => {
    const lamp = new THREE.SpotLight('#ffe2b0',power,0,THREE.MathUtils.degToRad(angle)/2,.78);
    lamp.position.fromArray(pos);
    lamp.target.position.fromArray(aim);
    group.add(lamp,lamp.target);
    return { lamp, power };
  });
  group.add(fill, sun, sun.target, rain);
  scene.add(group);
  if (renderer) renderer.shadowMap.needsUpdate = true;

  function update(t = 0, rainAmount = 0) {
    const amount = THREE.MathUtils.clamp(rainAmount, 0, 1);
    if (foliage.length && ground?.map && (clock.value !== t || weather.value !== amount)) {
      sun.shadow.needsUpdate = true;
    }
    // A preceding split pass may have consumed the renderer-wide shadow request.
    if (renderer && sun.shadow.needsUpdate) renderer.shadowMap.needsUpdate = true;
    clock.value = rain.material.uniforms.time.value = t;
    weather.value = amount;
    openingVisible.value = Number(skyNode.visible && hole.visible) * opening.value;
    if (overcast) {
      overcast.visible = !hole.visible || opening.value < 1;
      overcast.renderOrder = hole.visible ? -99 : -1000;
      overcast.material.uniforms.opening.value = hole.visible ? opening.value : 0;
    }
    if (cloudRim) cloudRim.opacity = opening.value;
    // The opening leaves the remainder of the roof in a light passing shower.
    rain.material.uniforms.amount.value = .32+.68*amount;
    sky?.color.copy(CLEAR).lerp(OVERCAST, amount * .79).multiplyScalar(.69);
    const stormLight = THREE.MathUtils.lerp(.91,.65,amount);
    cloudCover?.color.setScalar(stormLight);
    cloudRim?.color.setScalar(stormLight);
    cloudBanks?.color.setScalar(THREE.MathUtils.lerp(1.,.65,amount));
    for (const cloud of cloudMeshes) {
      cloud.rotation.x = -.0048*Math.sin(t*.30);
      cloud.rotation.y = -.01005*Math.sin(t*.39);
      if (cloud.morphTargetDictionary) {
        cloud.morphTargetInfluences[cloud.morphTargetDictionary['Opening breath']] = Math.sin(t*.62);
        cloud.morphTargetInfluences[cloud.morphTargetDictionary['Cloud rim swirl']] = Math.sin(t*.28);
      }
    }
    beams.forEach((beam,index) => beam.update(t,index));
    // No shaft without the opening, even in a light shower.
    for (const mesh of beamMeshes) mesh.visible &&= hole.visible && opening.value > 0;
    for (const {lamp,power} of patches) lamp.intensity = power*(1-amount);
    sun.intensity = THREE.MathUtils.lerp(.24,.17,amount);
    fill.intensity = THREE.MathUtils.lerp(.34,.46,amount);
  }
  update();
  return {
    group, presets, update,
    handles: {
      floorMaterial: ground ?? null, puddleMaterial: water ?? null, vegetationMaterials,
      sky: skyNode, hole, beams: beamMeshes, rain, opening,
    },
    dispose() {
      group.removeFromParent();
      mirror?.dispose();
      sun.shadow.dispose();
      instances.forEach(mesh => mesh.dispose());
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(mat => mat.dispose());
      textures.forEach(texture => { texture.dispose(); texture.image?.close?.(); });
    },
  };
}
