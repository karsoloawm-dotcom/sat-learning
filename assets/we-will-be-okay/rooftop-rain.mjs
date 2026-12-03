import * as THREE from './vendor/three.module.min.mjs';
import { addRooftop } from './rooftop.mjs';
import { isGround, isPlant, readSurface } from './rooftop-surface.mjs';
import { DENSITY, impactGLSL, makeDrops } from './rooftop-drops.mjs';

function stormDome(atlas, time) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { atlas: { value: atlas }, time },
    vertexShader: `varying vec3 ray;
      void main(){ ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D atlas; uniform float time; varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=vec2(fract(.5+atan(d.x,-d.z)/6.283185+.0009*time),.5-asin(d.y)/3.141593);
        vec3 clouds=texture2D(atlas,uv).rgb;
        // Replace the painted silver rim with an unbroken piece of the same cloud deck.
        float rim=1.-smoothstep(.065,.135,length((uv-vec2(.5028,.35))*vec2(1.8,1.)));
        clouds=mix(clouds,texture2D(atlas,vec2(fract(uv.x+.29),uv.y)).rgb,rim);
        vec3 horizon=vec3(.155,.205,.247);
        gl_FragColor=vec4(mix(horizon,clouds*vec3(.71,.78,.82),smoothstep(-.10,.32,d.y)*.9),1.);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat);
  dome.renderOrder = -110;
  return dome;
}

function planarReflection(renderer, scene, ultra) {
  const size = ultra ? 1024 : 384;
  const target = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: ultra,
    minFilter: ultra ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter });
  const view = new THREE.PerspectiveCamera(), matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(), forward = new THREE.Vector3(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0,1,0), -.022), plane = floorPlane.clone();
  let previous = -Infinity;
  return {
    texture: { value: target.texture }, matrix: { value: matrix },
    invalidate() { previous = -Infinity; },
    render(camera, seconds, omitted) {
      if (seconds - previous < (ultra ? 1/24 : 1/8)) return;
      previous = seconds;
      camera.updateMatrixWorld();
      view.position.copy(camera.position);
      view.position.y = .036-camera.position.y;
      forward.set(0,0,-1).applyQuaternion(camera.quaternion); forward.y *= -1;
      up.set(0,1,0).applyQuaternion(camera.quaternion); up.y *= -1;
      view.up.copy(up); view.lookAt(forward.add(view.position)); view.updateMatrixWorld();
      view.projectionMatrix.copy(camera.projectionMatrix);
      // Make the roof plane the near clip plane in the reflected camera.
      plane.copy(floorPlane).applyMatrix4(view.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = view.projectionMatrix.elements;
      q.set((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
      clip.multiplyScalar(2/clip.dot(q));
      p[2]=clip.x; p[6]=clip.y; p[10]=clip.z+1; p[14]=clip.w;
      matrix.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse);
      const old = renderer.getRenderTarget();
      const visible = omitted.filter(o => o.visible);
      try {
        visible.forEach(o => { o.visible=false; });
        renderer.setRenderTarget(target); renderer.render(scene, view);
      } finally {
        renderer.setRenderTarget(old); visible.forEach(o => { o.visible=true; });
      }
    },
    dispose() { target.dispose(); },
  };
}

function puddleLevel(x,z) {
  return .36*Math.sin(1.9*x+.73*z)+.27*Math.sin(2.13*z-.4*x)+.15*Math.sin(5.1*x+2.6*z);
}

function wetFloor(source, puddle, uniforms, mirror) {
  const mat = source.clone();
  // Preserve the authored pavement atlas and its cracks under the glaze.
  mat.onBeforeCompile = (shader, renderer) => {
    if (!puddle) source.onBeforeCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms, { mirror: mirror.texture, mirrorVP: mirror.matrix });
    shader.vertexShader = 'varying vec3 wetPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwetPoint=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = impactGLSL + `
      uniform float saturation; uniform mat4 mirrorVP; uniform sampler2D mirror;
      varying vec3 wetPoint;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      {
      vec2 p=wetPoint.xz;
      float relief=.36*sin(1.9*p.x+.73*p.y)+.27*sin(2.13*p.y-.4*p.x)+.15*sin(5.1*p.x+2.6*p.y);
      float pool=${puddle ? '1.' : 'smoothstep(relief-.09,relief+.08,saturation-.48)'};
      vec2 slope=rippleSlope(p);
      float grain=sin(p.x*119.+sin(p.y*71.))*sin(p.y*111.);
      vec3 eye=normalize(cameraPosition-wetPoint);
      vec3 n=normalize(vec3(slope.x*.14+grain*.016,1.,slope.y*.14));
      vec4 projection=mirrorVP*vec4(wetPoint.x,.018,wetPoint.z,1.);
      vec2 st=.5+.5*projection.xy/projection.w;
      st+=slope*.004+(1.-pool)*grain*.0016;
      vec3 image=texture2D(mirror,clamp(st,.002,.998),1.-pool).rgb;
      float fresnel=pow(1.-max(0.,dot(n,eye)),2.1);
      outgoingLight=mix(outgoingLight*vec3(.50,.54,.56),image,.10+.25*pool+(.40+.18*pool)*fresnel);
      outgoingLight+=vec3(.12,.16,.18)*length(slope)*pool;
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'rain-slab-' + puddle;
  return mat;
}

function wetPlant(source, uniforms) {
  const mat = source.clone();
  mat.roughness = .37;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = impactGLSL + 'uniform float saturation;\n' +
      shader.vertexShader.replace('#include <project_vertex>', `
        mat4 shoot=modelMatrix;
        #ifdef USE_INSTANCING
          shoot=shoot*instanceMatrix;
        #endif
        vec3 tip=(shoot*vec4(transformed,1.)).xyz;
        float h=clamp(tip.y-max(0.,shoot[3].y),0.,1.);
        float angle=1.1*sin(dot(tip.xz,vec2(2.3,1.7)));
        float impulse=bendImpulse(tip.xz);
        float bend=h*(.12+.53*saturation+.40*impulse);
        tip.xz+=vec2(cos(angle),sin(angle))*h*(bend+.08*sin(rainTime*2.+tip.z*4.));
        tip.y-=h*(.12*saturation+.68*bend);
        vec4 mvPosition=viewMatrix*vec4(tip,1.);
        gl_Position=projectionMatrix*mvPosition;`);
  };
  mat.customProgramCacheKey = () => 'rain-shoot';
  return mat;
}

export async function createRainRooftop(renderer, quality = 'auto') {
  const scene = new THREE.Scene(), ultra = quality === '4k';
  const beforeRoof = scene.onBeforeRender;
  const roof = await addRooftop(scene, {renderer, quality});
  const sunnyReflection = scene.onBeforeRender;
  const surface = readSurface(roof.group), drops = makeDrops(surface, ultra);
  const mirror = planarReflection(renderer, scene, ultra);
  const saturation = { value: .46 }, uniforms = {...drops.uniforms, saturation};
  const handles = roof.handles;
  const layers = handles ? [handles.sky, handles.hole, handles.rain, ...handles.beams] : [];
  const swaps = [], made = new Map(), omitted = [drops.group];
  let atlas;
  roof.group.traverse(mesh => {
    const name = mesh.name.replaceAll('_',' ');
    if (/Painted sky|Southern sky|Storm canopy|Storm aperture|Storm shelf|Rain over the parapet/i.test(name)) {
      if (/Storm canopy/i.test(name)) atlas = mesh.material.map;
      if (!handles) layers.push(mesh);
      return;
    }
    if (!mesh.isMesh) return;
    const mat=mesh.material, floor=mat===handles?.floorMaterial || isGround(mesh);
    const puddle=mat===handles?.puddleMaterial || mat.name==='Puddle';
    const plant=handles?.vegetationMaterials.includes(mat) || isPlant(mesh);
    if (floor || puddle || (plant && !ultra)) omitted.push(mesh);
    if (!(floor || puddle || plant || /torii|shrine|rail|tank|iron|zinc/i.test(mat.name+' '+name))) return;
    const key = mat.uuid + (floor ? 'floor' : '');
    if (!made.has(key)) {
      let wet;
      if (floor || puddle) wet = wetFloor(mat, puddle, uniforms, mirror);
      else if (plant) wet = wetPlant(mat, uniforms);
      else {
        wet = mat.clone(); wet.color.multiplyScalar(.72); wet.roughness=.20;
        wet.metalness=Math.min(.65, (wet.metalness || 0)+.13);
      }
      made.set(key,wet);
    }
    swaps.push([mesh, mat, made.get(key)]);
  });
  const dome = stormDome(atlas, drops.uniforms.rainTime);
  const fill = new THREE.HemisphereLight(0xc6deed,0x869b89,1.22);
  const rim = new THREE.DirectionalLight(0xcbddeb,1.7);
  rim.position.set(-4,8,-6);
  scene.add(dome,fill,rim,drops.group);
  const fog = new THREE.FogExp2('#748592',.016);
  const originalFog = scene.fog;
  let rainy, amount = 1, time = 0, elapsed = 0;
  function setRain(on) {
    rainy = on;
    for (const [mesh,dry,wet] of swaps) mesh.material = on ? wet : dry;
    for (const layer of layers) layer.visible = !on;
    dome.visible = drops.group.visible = fill.visible = rim.visible = on;
    scene.fog = on ? fog : originalFog;
    renderer.shadowMap.enabled = !on;
    scene.onBeforeRender = on ? beforeRoof : sunnyReflection;
    mirror.invalidate();
  }
  drops.density(amount); setRain(true);
  return {
    scene, presets: roof.presets, surface, setRain,
    setDensity(name) { amount = DENSITY[name]; drops.density(amount); },
    inPuddle(x,z) { return rainy && (saturation.value-.48>puddleLevel(x,z) || surface.isPuddle(x,z)); },
    footstep(x,z) { drops.footstep(x,z,time); },
    render(camera, dt, reduced) {
      elapsed += dt;
      if (!reduced) time += dt;
      roof.update(time, rainy ? 1 : 0);
      if (rainy) {
        // Saturate over several seconds; weather and motion preferences are independent.
        saturation.value += (Math.min(.96,.42+.54*amount)-saturation.value)*(1-Math.exp(-dt*.16));
        drops.update(reduced ? 3.125 : time);
        mirror.render(camera,elapsed,omitted);
      }
      renderer.render(scene,camera);
    },
    dispose() {
      mirror.dispose(); drops.dispose(); dome.geometry.dispose(); dome.material.dispose();
      for (const mat of made.values()) mat.dispose();
      roof.dispose();
    },
  };
}
