function buildArcadedRing() {
  const path = ringPath();
  const gates = new Set(rimAngles.map(angle => nearestBay(path, angle)));
  const count = path.length - 1;
  const corniceTop = 6.9;
  const depth = 3.35;
  const floor = -.38;
  const balcony = 3.55;
  const baysPerBatch = 14;
  const unit = new T.BoxGeometry(1, 1, 1);
  const masonry = finishArcadeWall(surface(0xcec4ad, .87));
  const trim = finishFacade(surface(0xd9cfb5, .80));
  const recess = surface(0x393f3a, .97);
  const metal = finish(surface(0x626154, .77, .18), 'iron');
  const glazing = finishWindow(surface(0x53666c, .37, .08));
  const plinth = finishFacade(surface(0x989680, .92));
  const batches = new Map();
  const group = new T.Group();
  group.name = 'Two-storey flooded arcade';

  // Glass set well back in stone reveals sees less of the sky dome.
  const compileGlazing = glazing.onBeforeCompile.bind(glazing);
  const glazingKey = glazing.customProgramCacheKey();
  glazing.onBeforeCompile = shader => {
    compileGlazing(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',
      'totalEmissiveRadiance *= .60;\n#include <lights_fragment_begin>');
  };
  glazing.customProgramCacheKey = () => glazingKey + '/arcade-reveal';

  function finishArcadeWall(material) {
    finishFacade(material);
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = shader => {
      compile(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', [
        'vec3 rain = texture2D(facadeWear, vec2(alongWall * 1.12, height * .16)).rgb;',
        'float stream = smoothstep(.40, .76, rain.r * .75 + rain.g * .25);',
        'float corniceRain = runoffBelow(6.56 - height, .43 + 1.05 * washes.r);',
        'float sillRain = runoffBelow(4.08 - height, .30 + .68 * washes.g);',
        'float balconyRain = runoffBelow(3.45 - height, .51 + 1.04 * washes.b);',
        'float runoff = vertical * (.17 + .61 * stream) * max(corniceRain, max(sillRain * .54, balconyRain));',
        'diffuseColor.rgb *= mix(vec3(1.), vec3(.58,.58,.51), runoff);',
        '#include <roughnessmap_fragment>',
      ].join('\n'));
      shader.uniforms.arcadeNight=midnight;
      shader.fragmentShader='uniform float arcadeNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', `
        float lowAir=exp(-max(0.,height)*.73)*smoothstep(6.,36.,length(vViewPosition));
        // Broken bands of green reflected light beneath the cornice and balcony.
        float ledgeBounce=exp(-abs(height-6.55)*1.25)+.7*exp(-abs(height-3.30)*1.55);
        outgoingLight+=(1.-arcadeNight)*ledgeBounce*vec3(.025,.13,.048)*(.65+.35*washes.g);
        outgoingLight+=mix(vec3(.032,.105,.082),vec3(.002,.004,.009),arcadeNight)*lowAir;
        #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => key + '/arcade-rain';
    return material;
  }

  const compilePlinth = plinth.onBeforeCompile.bind(plinth);
  const plinthKey = plinth.customProgramCacheKey();
  plinth.onBeforeCompile = shader => {
    compilePlinth(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', [
      'float mossHeight = .16 + .48 * washes.g;',
      'float moss = (1. - smoothstep(-.10, mossHeight, height))',
      '  * smoothstep(.29, .71, .61 * plaster.g + .39 * washes.r);',
      'float wet = 1. - smoothstep(-.04, .22 + .14 * washes.r, height);',
      'diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .29 * wet), vec3(.083,.104,.049), .78 * moss);',
      '#include <roughnessmap_fragment>',
      'roughnessFactor = mix(roughnessFactor, .60, .55 * wet);',
    ].join('\n'));
  };
  plinth.customProgramCacheKey = () => plinthKey + '/plaza-waterline';

  const lower = {radius: .305, rise: .82, spring: 2.47};
  const gate = {radius: .355, rise: 1.03, spring: 2.45};
  const upper = {radius: .242, rise: .68, spring: 1.99};
  const lowerTop = balcony - floor;
  const upperTop = 6.60 - balcony;

  function opening(shape, profile, base) {
    const {radius, rise, spring} = profile;
    shape.moveTo(-radius, base);
    shape.lineTo(-radius, spring);
    shape.absellipse(0, spring, radius, rise, Math.PI, 0, true);
    shape.lineTo(radius, base);
  }

  function panel(profile, height, base, door = false) {
    const shape = new T.Shape();
    if (door) {
      shape.moveTo(-.5, 0);
      shape.lineTo(-profile.radius, 0);
      shape.lineTo(-profile.radius, profile.spring);
      shape.absellipse(0, profile.spring, profile.radius, profile.rise, Math.PI, 0, true);
      shape.lineTo(profile.radius, 0);
      shape.lineTo(.5, 0);
      shape.lineTo(.5, height);
      shape.lineTo(-.5, height);
    } else {
      shape.moveTo(-.5, 0);
      shape.lineTo(.5, 0);
      shape.lineTo(.5, height);
      shape.lineTo(-.5, height);
      const voidShape = new T.Path();
      opening(voidShape, profile, base);
      voidShape.closePath();
      shape.holes.push(voidShape);
    }
    shape.closePath();
    const geometry = new T.ExtrudeGeometry(shape, {depth: .62, curveSegments: 12, bevelEnabled: false});
    const count = geometry.attributes.position.count;
    const normal = geometry.attributes.normal;
    // Keep the pale broad faces and the darker cut faces in one instanced material.
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const light = Math.abs(normal.getZ(i)) > .95 ? 1 : .75;
      colors.set([light, light, light], i * 3);
    }
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    return geometry;
  }

  function archRing({radius, rise, spring}, thickness) {
    const shape = new T.Shape();
    shape.moveTo(-radius - thickness, spring);
    shape.absellipse(0, spring, radius + thickness, rise + .16, Math.PI, 0, true);
    shape.lineTo(radius, spring);
    shape.absellipse(0, spring, radius, rise, 0, Math.PI, false);
    shape.closePath();
    return new T.ExtrudeGeometry(shape, {depth: .17, curveSegments: 12, bevelEnabled: false});
  }

  function archPane(profile, base) {
    const shape = new T.Shape();
    const margin = .012;
    opening(shape, {...profile, radius: profile.radius - margin, rise: profile.rise - .05}, base + .06);
    shape.closePath();
    return new T.ShapeGeometry(shape, 12);
  }

  const profiles = {
    lower: {wall: panel(lower, lowerTop, .67), trim: archRing(lower, .037), glass: archPane(lower, .67)},
    door: {wall: panel(gate, lowerTop, 0, true), trim: archRing(gate, .037)},
    upper: {wall: panel(upper, upperTop, .56), trim: archRing(upper, .031), glass: archPane(upper, .56)},
  };
  const solid = finishArcadeWall(surface(0xcec4ad, .87));
  solid.vertexColors = true;
  glazing.side = T.DoubleSide;
  const baluster = new T.LatheGeometry([
    [.125, 0], [.125, .095], [.076, .13], [.088, .25],
    [.055, .38], [.059, .48], [.10, .51], [.10, .58],
  ].map(([x, y]) => new T.Vector2(x, y)), 6);
  const brokenReturns = [-1, 1].map(side => {
    const outline = new T.Shape();
    const points = [[-.5, 0], [.5, 0], [.38, .18], [.47, .32], [.21, .43],
      [.28, .58], [.08, .66], [.15, .84], [-.17, .79], [-.26, 1], [-.5, .91]];
    outline.setFromPoints(points.map(([x, y]) => new T.Vector2(side * x, y)));
    outline.closePath();
    return new T.ExtrudeGeometry(outline, {depth: .67, steps: 1, bevelEnabled: false});
  });
  const pose = new T.Object3D();
  const tint = new T.Color();
  const random = gardenRandom(36183);
  let section, center, tangent, outward, angle;

  function point(x, z) {
    return center.clone().addScaledVector(tangent, x).addScaledVector(outward, z);
  }

  function place(geometry, material, x, y, z, sx, sy, sz, tone = 1) {
    let byGeometry = section.get(material);
    if (!byGeometry) section.set(material, byGeometry = new Map());
    let items = byGeometry.get(geometry);
    if (!items) byGeometry.set(geometry, items = []);
    const p = point(x, z);
    pose.position.set(p.x, y, p.z);
    pose.rotation.set(0, angle, 0);
    pose.scale.set(sx, sy, sz);
    pose.updateMatrix();
    items.push({matrix: pose.matrix.clone(), tone});
  }

  function bar(material, x, y, z, w, h, d, tone) {
    place(unit, material, x, y, z, w, h, d, tone);
  }

  function storey(specification, profile, bayWidth, y, base, tone, isOpen, hasGlass) {
    place(specification.wall, solid, 0, y, 0, bayWidth + .07, 1, 1, tone);
    place(specification.trim, trim, 0, y, -.14, bayWidth, 1, 1, tone);
    const spring = profile.spring;
    const jambX = (profile.radius + .014) * bayWidth;
    for (const x of [-jambX, jambX]) {
      bar(trim, x, y + (base + spring) * .5, -.075, .17, spring - base, .24, tone);
      bar(trim, x, y + spring, -.12, .22, .105, .26, tone);
    }
    bar(trim, 0, y + spring + profile.rise + .066, -.14, .22, .27, .26, tone);
    if (isOpen) return;
    const width = profile.radius * bayWidth * 2;
    bar(recess, 0, y + (base + spring + profile.rise) * .5, 1.04,
      width + .26, spring + profile.rise - base + .10, .20);
    bar(trim, 0, y + base, -.065, width + .33, .16, .43, tone);
    if (!hasGlass) return;
    place(specification.glass, glazing, 0, y, .25, bayWidth, 1, 1);
    bar(metal, 0, y + (base + spring + profile.rise) * .5, .20,
      .048, spring + profile.rise - base - .10, .08);
    bar(metal, 0, y + spring - .018, .20, width - .05, .058, .084);
  }

  for (let i = 0; i < count; i++) {
    const a = path[i], b = path[i + 1];
    const width = a.distanceTo(b);
    center = a.clone().lerp(b, .5);
    tangent = a.clone().sub(b).normalize();
    outward = v(-tangent.z, 0, tangent.x);
    angle = Math.atan2(-tangent.z, tangent.x);
    const sectionIndex = Math.floor(i / baysPerBatch);
    if (!batches.has(sectionIndex)) batches.set(sectionIndex, new Map());
    section = batches.get(sectionIndex);
    const tone = .91 + .13 * random();
    const passage = gates.has(i);
    const door = passage || i % 7 === 2 || i % 11 === 8;
    const brokenUpper = !passage && (i % 21 === 9 || i % 21 === 10);
    const half = width * .5;
    storey(door ? profiles.door : profiles.lower, door ? gate : lower, width,
      floor, door ? 0 : .67, tone, door, random() > .26);
    if (door && !passage) {
      bar(recess, 0, 1.40, 1.38, width * .79, 3.42, .24);
    }
    if (passage) {
      const inner = point(0, -1.4), outer = point(0, depth + 1.15);
      entryPassages.push({inner: inner.toArray(), outer: outer.toArray()});
    }
    for (const side of passage ? [-1, 1] : [1]) {
      const start = point(passage ? side * gate.radius * width : -half, .36);
      const end = point(side * half, .36);
      extraWalls.push([[start.x, start.z], [end.x, end.z], .26]);
    }

    const plinthWidth = door ? width * (1 - 2 * gate.radius) * .5 : width;
    for (const x of door ? [-half + plinthWidth * .5, half - plinthWidth * .5] : [0]) {
      bar(plinth, x, .055, -.043, plinthWidth + .055, .83, .32, tone);
      bar(trim, x, .465, -.065, plinthWidth + .045, .12, .37, tone);
    }
    bar(masonry, -half, 1.98, -.045, .34, 3.10, .33, tone);
    bar(trim, -half, 3.31, -.10, .50, .21, .45, tone);
    bar(trim, 0, 3.59, .14, width + .10, .20, .86, tone);
    bar(masonry, 0, balcony, depth * .50, width + .09, .21, depth + .44, tone);

    if (brokenUpper) {
      // Two neighboring gaps break the parapet and reduce the storey to torn wall returns.
      const first = i % 21 === 9;
      place(brokenReturns[1], masonry, -half + width * .13, balcony, .04,
        width * .26, first ? 2.21 : .68, 1, tone * .90);
      place(brokenReturns[0], masonry, half - width * .16, balcony, .04,
        width * .32, first ? .76 : 1.84, 1, tone * .86);
      continue;
    }
    storey(profiles.upper, upper, width, balcony, .56, tone, false, random() > .27);
    bar(masonry, -half, 5.16, -.052, .25, 2.94, .33, tone);
    bar(trim, -half, 6.49, -.08, .35, .17, .41, tone);
    bar(masonry, 0, corniceTop - .17, depth * .5, width + .08, .34, depth + .72, tone);
    bar(trim, 0, corniceTop - .055, -.15, width + .11, .14, .66, tone);
    bar(trim, 0, corniceTop + .075, -.13, width + .08, .16, .48, tone);
    bar(trim, -half + .035, corniceTop + .44, -.13, .29, .72, .36, tone);
    const brokenRail = i % 12 === 6;
    for (let spindle = 1; spindle <= 8; spindle++) {
      if (brokenRail && spindle >= 3 && spindle <= 6) continue;
      const x = width * (spindle / 9 - .5);
      place(baluster, trim, x, corniceTop + .135, -.13, 1, 1, 1, tone);
    }
    if (!brokenRail) bar(trim, 0, corniceTop + .74, -.13, width + .08, .135, .45, tone);

    if (i % 11 === 3 || i % 17 === 6) {
      const roofHeight = i % 11 === 3 ? 1.84 : 1.10;
      bar(masonry, .05, corniceTop + roofHeight * .50, 1.85, width * .91, roofHeight, 2.18, tone);
      bar(trim, .05, corniceTop + roofHeight, 1.85, width * .99, .17, 2.36, tone);
      bar(recess, .05, corniceTop + roofHeight * .57, .75, width * .36, roofHeight * .46, .026);
      for (let louver = 0; louver < 3; louver++) {
        bar(metal, .05, corniceTop + roofHeight * (.43 + louver * .12), .726,
          width * .35, .055, .05);
      }
    }
  }

  for (const section of batches.values()) {
    for (const [material, geometries] of section) for (const [geometry, items] of geometries) {
      const mesh = new T.InstancedMesh(geometry, material, items.length);
      mesh.castShadow = material !== glazing && material !== recess;
      mesh.receiveShadow = true;
      items.forEach(({matrix, tone}, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint.setScalar(tone));
      });
      group.add(mesh);
    }
  }
  scene.add(group);
  return group;
}
