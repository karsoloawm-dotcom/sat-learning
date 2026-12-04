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
        gl_FragColor=vec4(mix(horizon,clouds*vec3(.71,.78,.82)*(1.-.42*smoothstep(.22,.87,d.y)),smoothstep(-.10,.32,d.y)*.9),1.);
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
      float pool=${puddle ? '1.' : 'smoothstep(relief-.09,relief+.08,saturation*.22-.49)'};
      vec2 slope=rippleSlope(p);
      float grain=sin(p.x*119.+sin(p.y*71.))*sin(p.y*111.);
      vec3 eye=normalize(cameraPosition-wetPoint);
      vec3 n=normalize(vec3(slope.x*.14+grain*.016,1.,slope.y*.14));
      vec4 projection=mirrorVP*vec4(wetPoint.x,.018,wetPoint.z,1.);
      vec2 st=.5+.5*projection.xy/projection.w;
      st+=slope*.003+(1.-pool)*(normal.xy*.009+grain*.003);
      vec3 image=texture2D(mirror,clamp(st,.002,.998),3.*(1.-pool)).rgb;
      float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),2.1);
      float gloss=mix(.025+.07*fresnel,.34+.48*fresnel,pool);
      vec3 paving=${puddle ? 'outgoingLight*.76' : 'mix(dry,wet,.72)*(.80+.10*grain+.21*dot(normal-nonPerturbedNormal,vec3(.4,.8,.2)))'};
      outgoingLight=mix(paving,image,gloss);
      float d=p.x-1.15;
      outgoingLight+=vec3(.009,.014,.019)*fresnel*(1.-pool)*exp(-.48*d*d);
      outgoingLight+=vec3(.12,.16,.18)*length(slope)*pool;
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'rain-slab-' + puddle;
  return mat;
}

// The GLB packs three eight-point leaves per instanced sprig. Retain the
// sampled span, orientation and pigment of each, then curve its midrib.
function leafSprig(source, rows, grass, fern) {
  const positions=[], colors=[], normals=[], uv=[], indices=[];
  const attr=source.attributes.position, pigment=source.attributes.color;
  const count=source.index?.count ?? attr.count;
  const vertex=j=>source.index ? source.index.getX(j) : j;
  const stride=fern ? 12 : grass ? 9 : 18;
  for (let start=0;start<count;) {
    // Fern stems use the atlas corners. Each four-triangle leaflet starts
    // at the center of the atlas tile's upper edge.
    const tex=source.attributes.uv;
    if (fern && !(Math.abs(tex.getX(vertex(start))-.25)<.001 && tex.getY(vertex(start))>.48)) {
      for (let j=0;j<3;j++) {
        const i=vertex(start++);
        indices.push(positions.length/3);
        positions.push(attr.getX(i),attr.getY(i),attr.getZ(i));
        const n=source.attributes.normal;
        normals.push(n.getX(i),n.getY(i),n.getZ(i));
        colors.push(pigment.getX(i),pigment.getY(i),pigment.getZ(i));
        uv.push(.5,.5);
      }
      continue;
    }
    if (start+stride>count) break;
    const points=[], color=new THREE.Color(0,0,0);
    for (let j=start;j<start+stride;j++) {
      const i=vertex(j);
      points.push(new THREE.Vector3().fromBufferAttribute(attr,i));
      if (pigment) color.add(new THREE.Color().fromBufferAttribute(pigment,i));
    }
    if (pigment) color.multiplyScalar(1/stride); else color.setRGB(.15,.26,.07);
    start+=stride;
    let root=points[0], tip=root, span=0;
    for (const a of points) for (const b of points) {
      const length=a.distanceToSquared(b);
      if (length>span) { span=length; root=a; tip=b; }
    }
    if (fern) { root=points[0]; tip=points[8]; }
    else if (root.lengthSq()>tip.lengthSq()) [root,tip]=[tip,root];
    const axis=tip.clone().sub(root).normalize(), side=new THREE.Vector3();
    for (const p of points) {
      const delta=p.clone().sub(root);
      delta.addScaledVector(axis,-delta.dot(axis));
      if (delta.lengthSq()>side.lengthSq()) side.copy(delta);
    }
    const columns=grass ? 2 : rows>3 ? 5 : 3;
    const base=positions.length/3, width=side.length()*(fern ? .72 : 1), up=side.clone().cross(axis).normalize();
    const winding=up.y<0 ? 1 : -1;
    if (up.y<0) up.negate();
    side.normalize();
    for (let row=0;row<=rows;row++) for (let col=0;col<columns;col++) {
      const t=row/rows, u=2*col/(columns-1)-1, bow=Math.sin(t*Math.PI);
      const p=root.clone().lerp(tip,t).addScaledVector(side,width*u)
        .addScaledVector(up,width*bow*(.42-.27*u*u));
      const normal=up.clone().addScaledVector(side,.54*u*bow)
        .addScaledVector(axis,-width*Math.PI*Math.cos(t*Math.PI)*(.42-.27*u*u)/Math.max(.001,Math.sqrt(span))).normalize();
      normal.multiplyScalar(winding);
      normals.push(...normal.toArray());
      positions.push(...p.toArray()); colors.push(color.r,color.g,color.b); uv.push(col/(columns-1),t);
      const k=base+row*columns+col;
      if (row<rows && col<columns-1) indices.push(k,k+columns,k+1,k+1,k+columns,k+columns+1);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setIndex(indices);
  return geo;
}

function wetPlant(source, uniforms) {
  const mat = source.clone();
  mat.flatShading = false;
  mat.roughness = .36;
  mat.metalness = 0;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = 'varying float plantTone; varying vec3 leafPoint;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 pigment=diffuseColor.rgb*mix(vec3(.52,.67,.55),vec3(.74,.73,.52),plantTone);
      float green=smoothstep(.0,.07,pigment.g-pigment.r*.87);
      float luma=dot(pigment,vec3(.2126,.7152,.0722));
      pigment=mix(pigment,mix(pigment,vec3(luma),.32)*.33,green);
      float wrap=.40+.17*abs(normal.y)+.045*normal.x;
      float grazing=pow(1.-min(1.,abs(dot(normal,normalize(vViewPosition)))),4.);
      outgoingLight=pigment*wrap + min(reflectedLight.directSpecular,vec3(.045))*.46
        + green*grazing*vec3(.005,.009,.012);
      vec2 b=vec2(leafPoint.x+.54*leafPoint.y,leafPoint.z+.71*leafPoint.y)*51.;
      vec2 cell=floor(b);
      float seed=fract(sin(dot(cell,vec2(21.3,75.6)))*4938.);
      vec2 off=fract(b)-vec2(.25+.5*seed,.30+.4*fract(seed*16.1));
      float bead=(1.-smoothstep(.06,.17,length(off)))*step(.89,seed);
      outgoingLight+=bead*vec3(.07,.09,.085)*(1.-smoothstep(.10,.38,length(fwidth(b))));
      #include <opaque_fragment>`);
    shader.vertexShader = impactGLSL + 'varying float plantTone; varying vec3 leafPoint; uniform float saturation;\n' +
      shader.vertexShader.replace('#include <project_vertex>', `
        mat4 shoot=modelMatrix;
        #ifdef USE_INSTANCING
          shoot=shoot*instanceMatrix;
        #endif
        vec3 tip=(shoot*vec4(transformed,1.)).xyz;
        plantTone=fract(sin(dot(shoot[3].xz,vec2(73.1,29.4)))*1247.3);
        float h=clamp(tip.y-max(0.,shoot[3].y),0.,1.);
        float angle=1.1*sin(dot(tip.xz,vec2(2.3,1.7)));
        leafPoint=tip;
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
  const cards = [], swaps = [], made = new Map(), omitted = [drops.group];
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
    const grass=/Bentgrass/i.test(name) && mesh.isInstancedMesh;
    const fern=name==='Linked hero plants1' && mat.name==='Flower bank';
    const leafCard=grass || fern || /Foreground.leaves|Shrubs.and.ivy|Weeds/i.test(name) && mesh.isInstancedMesh;
    if (leafCard) cards.push([mesh,mesh.geometry,leafSprig(mesh.geometry,grass || fern ? 3 : ultra ? 6 : 3,grass,fern)]);
    if (!(floor || puddle || plant || /torii|shrine|rail|tank|iron|zinc/i.test(mat.name+' '+name))) return;
    const key = mat.uuid + (floor ? 'floor' : leafCard ? 'card' : '');
    if (!made.has(key)) {
      let wet;
      if (floor || puddle) wet = wetFloor(mat, puddle, uniforms, mirror);
      else if (plant) {
        wet = wetPlant(mat, uniforms);
        if (leafCard) {
          const compile=wet.onBeforeCompile;
          wet.onBeforeCompile=shader=>{
            compile(shader);
            shader.vertexShader='varying vec2 bladeUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbladeUV=uv;');
            shader.fragmentShader='varying vec2 bladeUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
              #include <color_fragment>
              float width=pow(max(.001,sin(bladeUV.y*3.14159)),.66);
              float across=abs(2.*bladeUV.x-1.);
              if(across>width)discard;
              float vein=exp(-across*35.)+.20*pow(.5+.5*cos((bladeUV.y-across*.22)*70.),12.);
              diffuseColor.rgb*=.73+.16*vein+.105*(1.-across*across);`);
          };
          wet.customProgramCacheKey=()=>'rain-leaf-card';
        }
      }
      else {
        wet = mat.clone(); wet.color.multiplyScalar(.72); wet.roughness=.20;
        wet.metalness=.12;
        if (mat.name==='Torii vermilion') {
          wet.roughness=.42; wet.metalness=.02; wet.color.copy(mat.color).multiplyScalar(.80);
          wet.onBeforeCompile=shader=>{
            shader.vertexShader='varying vec3 timber;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntimber=position;');
            shader.fragmentShader='varying vec3 timber;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
              #include <color_fragment>
              float streak=.5+.5*sin((timber.x+timber.z*.7)*108.+sin(timber.y*3.));
              diffuseColor.rgb=diffuseColor.rgb*vec3(1.06,.86,.79)+vec3(.026,.002,.001);
              diffuseColor.rgb*=.89+.11*streak;
            `);
          };
          wet.customProgramCacheKey=()=>'rain-vermilion';
        } else if (/steel|iron|zinc/i.test(mat.name)) {
          wet.roughness=.53; wet.metalness=.07;
          wet.onBeforeCompile=shader=>{
            shader.vertexShader='varying vec3 steelPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsteelPoint=(modelMatrix*vec4(position,1.)).xyz;');
            shader.fragmentShader='varying vec3 steelPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
              #include <color_fragment>
              vec2 st=vec2(dot(steelPoint.xz,vec2(1.,.79)),steelPoint.y);
              float streak=sin(st.x*32.+1.3*sin(st.x*13.+st.y*2.))*sin(st.x*11.-st.y*3.);
              diffuseColor.rgb=mix(diffuseColor.rgb*.64,vec3(.105,.045,.025),smoothstep(.35,.93,streak)*.72);
            `);
          };
          wet.customProgramCacheKey=()=>'rain-painted-steel';
        }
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
    for (const [mesh,dry,wet] of cards) mesh.geometry=on ? wet : dry;
    for (const [mesh,dry,wet] of swaps) mesh.material = on ? wet : dry;
    for (const layer of layers) layer.visible = !on;
    dome.visible = drops.group.visible = fill.visible = rim.visible = on;
    scene.fog = on ? fog : originalFog;
    
    scene.onBeforeRender = on ? beforeRoof : sunnyReflection;
    mirror.invalidate();
  }
  drops.density(amount); setRain(true);
  return {
    scene, presets: roof.presets, surface, setRain,
    setDensity(name) { amount = DENSITY[name]; drops.density(amount); },
    inPuddle(x,z) { return rainy && (saturation.value*.22-.49>puddleLevel(x,z) || surface.isPuddle(x,z)); },
    footstep(x,z) { drops.footstep(x,z,time); },
    render(camera, dt, reduced) {
      renderer.shadowMap.enabled = !rainy;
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
      for (const [,,geo] of cards) geo.dispose();
      for (const mat of made.values()) mat.dispose();
      roof.dispose();
    },
  };
}
