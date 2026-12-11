// The GLB atlas stretches one tile across each building face. Sample the new
// finish in metres, preserving the building colours and modelled window ribbons.
const facade = `
  vec3 wallNormal = normalize(cross(dFdx(districtPoint), dFdy(districtPoint)));
  vec2 tangent = normalize(vec2(wallNormal.z, -wallNormal.x) + vec2(.00001));
  vec2 metres = vec2(dot(districtPoint.xz, tangent), districtPoint.y);
  vec2 bay = metres / vec2(2.85, 3.25);
  vec2 cell = fract(bay);
  vec2 width = max(fwidth(bay), vec2(.002));
  vec2 joints = 1. - smoothstep(vec2(0.), width + vec2(.012), min(cell, 1. - cell));
  float detail = 1. - smoothstep(.12, .5, max(width.x, width.y));
  float unit = fract(sin(dot(floor(bay), vec2(13.31, 71.17))) * 914.3);
  float face = 1. - smoothstep(.2, .65, abs(wallNormal.y));
`;

const concrete = facade + `
  float seam = max(joints.x, joints.y) * detail;
  diffuseColor.rgb *= mix(vec3(.68,.71,.74), vec3(.77,.79,.79), unit * detail)
                      * (1. - .27 * seam * face);
  // Inset panes on the blank sides of the extruded city parcels.
  float pane = smoothstep(.15,.20,cell.x) * (1.-smoothstep(.72,.77,cell.x))
             * smoothstep(.37,.42,cell.y) * (1.-smoothstep(.79,.84,cell.y));
  diffuseColor.rgb *= mix(vec3(1.), vec3(.42,.60,.74), pane * detail * face
                          * smoothstep(2.8,3.3,districtPoint.y));
`;
const glass = facade + `
  diffuseColor.rgb *= mix(vec3(.37,.52,.67), vec3(.72,.85,.94), cell.y * detail);
  diffuseColor.rgb *= 1. - face * detail * (.55 * joints.x + .1 * unit);
`;

const wetAsphalt = `
  vec3 eyeRay = normalize(districtPoint - cameraPosition);
  vec2 p = districtPoint.xz;
  float ripple = sin(3.1*p.x + sin(1.7*p.y)) + .5*sin(5.2*p.y + p.x);
  vec3 surfaceNormal = normalize(cross(dFdx(districtPoint), dFdy(districtPoint)));
  if (surfaceNormal.y < 0.) surfaceNormal *= -1.;
  float fresnel = pow(1.-clamp(-dot(eyeRay,surfaceNormal),0.,1.), 3.);
  float pool = sin(p.y*.66 + sin(p.x*1.72+p.y*.31)) + .56*cos(p.x*2.3-p.y*.38);
  float wet = .12 + .76*smoothstep(-.4,.55,pool + ripple*.17);
  float onPlane = 1.-smoothstep(.06,.27,abs(dot(vec4(districtPoint,1.),pavingPlane)));
  vec4 clip = pavingMatrix * vec4(districtPoint,1.);
  if (onPlane > .01 && clip.w > .001) {
    vec2 uv = clip.xy / clip.w + vec2(ripple*.0018, ripple*.0033);
    // pavingRough 1 is wet but rough concrete (5:08): a wide, vertically stretched average
    // keeps the sky's sheen but no shapes, so dark buildings don't mirror onto the deck.
    vec3 sky = vec3(0.);
    for (int i = 0; i < 12; i++) {
      float r = sqrt((float(i)+.5)/12.);
      vec2 smear = pavingRough * r * vec2(.14*cos(float(i)*2.4), .26*sin(float(i)*2.4));
      sky += texture2D(pavingMirror,clamp(uv+smear,0.,1.)).rgb;
    }
    sky /= 12.;
    outgoingLight = mix(outgoingLight*mix(.77,.86,pavingRough),sky*vec3(.78,.87,.94),
                        wet*(.32+.61*fresnel)*onPlane*(1.-.3*pavingRough));
  }
  // The key's specular lobe on the glossy wet tar clipped to flat white: roll it off
  // so the hot spot keeps its ripples under the print's bloom.
  float hot = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
  if (hot > .62) outgoingLight *= (.62 + (hot - .62) / (1. + (hot - .62) * 2.6)) / hot;
`;

export function finishDistrict(root, set, beamFoot, pavingUniforms) {
  const breakLight = { value: 0 };
  const seen = new Set();
  root.traverse(object => {
    const material = object.material;
    if (!material || seen.has(material)) return;
    seen.add(material);
    const kind = material.name.split('.')[0];
    if (kind === 'water') return; // The planar water shader owns these surfaces.
    const paving = set === 'tabata' && kind === 'tar';
    const finish = kind === 'concrete' ? concrete : kind === 'glass' ? glass : '';
    if (finish || paving) material.normalScale?.setScalar(.045);
    if (paving) {
      material.roughness = .22;
      material.metalness = .06;
    }
    // Windows and glass are decals in the facade's plane; pull them forward so they never z-fight it.
    if (kind === 'lamp' || kind === 'glass') Object.assign(material, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    if (kind === 'lamp') {
      material.emissive.set('#ffc18a');
      material.emissiveIntensity = .88;
    }
    material.customProgramCacheKey = () => [set,kind,'district'].join('/');
    material.onBeforeCompile = shader => {
      if (paving) Object.assign(shader.uniforms, pavingUniforms);
      shader.uniforms.breakStrength = breakLight;
      shader.vertexShader = 'varying vec3 districtPoint;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', '#include <project_vertex>\ndistrictPoint = (modelMatrix * vec4(transformed,1.)).xyz;');
      let frag = shader.fragmentShader;
      if (finish) frag = frag.replace('#include <map_fragment>', finish);
      if (kind === 'paint' && set === 'tokyo') {
        frag = frag.replace('#include <color_fragment>', `#include <color_fragment>
          float oxide = smoothstep(.05,.24,diffuseColor.r-diffuseColor.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.35,.098,.058), oxide*.72);`);
      }
      if (paving) frag = frag.replace('#include <opaque_fragment>', wetAsphalt + '\n#include <opaque_fragment>');
      if (set === 'tokyo') frag = frag.replace('#include <opaque_fragment>', `
        vec2 sunFoot = districtPoint.xz - beamFoot - vec2(2.43,-1.94) * districtPoint.y;
        float aperture = exp(-dot(sunFoot,sunFoot)/1300.);
        outgoingLight *= mix(vec3(1.), mix(vec3(.80,.85,.94),vec3(1.58,1.25,.94),aperture),breakStrength);
        #include <opaque_fragment>`);
      shader.uniforms.beamFoot = beamFoot;
      // Low river/railway mist: preserve near detail, build density near the
      // ground, and let higher storeys retain their silhouettes at the same depth.
      frag = frag.replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float layer = exp(-max(districtPoint.y,0.) / ${set === 'tokyo' ? '64.' : '12.'});
          float depth = vFogDepth * fogDensity;
          // Over Tokyo the haze builds with distance, keeping the near blocks clear (4:05).
          float veil = 1.-exp(-depth*(${set === 'tokyo' ? '.03+.09' : '.11+.27'}*layer)-depth*depth*${set === 'tokyo' ? '.9' : '.73'});
          gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor,veil);
        #endif`);
      shader.fragmentShader = 'varying vec3 districtPoint; uniform float breakStrength; uniform vec2 beamFoot;\n'
        + (paving ? 'uniform mat4 pavingMatrix; uniform sampler2D pavingMirror; uniform vec4 pavingPlane; uniform float pavingRough;\n' : '') + frag;
    };
  });
  return { breakLight };
}
