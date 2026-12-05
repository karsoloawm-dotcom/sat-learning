// The high-contrast print for the 3D locations: a filmic S-curve over the finished
// frame, teal shadows and warm highlights, a little midtone saturation, bloom with a
// red halation fringe, edge fringing, a soft vignette and moving grain. It runs on
// the composed film canvas, so every location (splits, storm, the opening) shares it.
const VERTEX = `#version 300 es
in vec2 corner;
out vec2 uv;
void main() { uv = corner * .5 + .5; gl_Position = vec4(corner, 0., 1.); }`;

// What glows: practical lights that stand out from their surroundings (windows, lanterns,
// wet glints), and only the very brightest broad areas, so a bright haze doesn't veil the frame.
const BRIGHT = `#version 300 es
precision highp float;
uniform sampler2D frame;
uniform float detail, surround;
in vec2 uv;
out vec4 color;
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
void main() {
  vec3 c = textureLod(frame, uv, detail).rgb;
  float l = luma(c), around = luma(textureLod(frame, uv, surround).rgb);
  float practical = smoothstep(.04, .2, l - around) * smoothstep(.3, .65, l);
  color = vec4(c * max(practical, .45 * smoothstep(.86, .99, l)), 1.);
}`;

const PRINT = `#version 300 es
precision highp float;
uniform sampler2D frame, glow;
uniform float amount, clock, surround;
in vec2 uv;
out vec4 color;
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
vec3 halo(float lod) {
  vec2 o = vec2(1.6, .9) * exp2(lod) / vec2(480., 270.);
  return .2 * (textureLod(glow, uv, lod).rgb + textureLod(glow, uv + vec2(o.x, 0.), lod).rgb + textureLod(glow, uv - vec2(o.x, 0.), lod).rgb
             + textureLod(glow, uv + vec2(0., o.y), lod).rgb + textureLod(glow, uv - vec2(0., o.y), lod).rgb);
}
void main() {
  vec2 dir = uv - .5;
  vec2 fringe = dir * dot(dir, dir) * .0042;
  vec3 source = texture(frame, uv).rgb;
  vec3 c = vec3(texture(frame, uv + fringe).r, source.g, texture(frame, uv - fringe).b);

  // Clarity: local contrast against a ~1/90-frame neighbourhood, strongest in the mids,
  // so dark streets part from lighter roofs in the flat aerials.
  float l = luma(c), local = luma(textureLod(frame, uv, surround).rgb);
  c += clamp(l - local, -.15, .15) * .75 * (4. * l * (1. - l));

  // Filmic S: deep blacks over a gently lifted toe. The S eases off above the mids so the
  // highlights keep their gradation, and it works mostly on luminance: a per-channel S alone
  // pushes the rain shots' blue cast even further.
  vec3 pre = c;
  c = clamp((c - .03) / .97, 0., 1.);
  vec3 s = .014 + .986 * mix(c, c * c * (3. - 2. * c), mix(vec3(.74), vec3(.28), smoothstep(.4, .75, c)));
  float before = luma(c), after = luma(s);
  c = mix(s, clamp(c * after / max(before, 1e-4), 0., 1.), .6);
  // The torii vermilion and the plants sit in the toe; keep their value and colour so they don't go muddy.
  float chroma = max(pre.r, max(pre.g, pre.b)) - min(pre.r, min(pre.g, pre.b));
  float keep = max(smoothstep(.03, .12, pre.r - max(pre.g, pre.b)), smoothstep(.02, .08, pre.g - max(pre.r, pre.b)))
             * smoothstep(.05, .2, chroma);
  c = mix(c, max(c, pre * 1.08), .75 * keep);

  // Teal into the shadows, warmth into the upper mids and highlights.
  l = luma(c);
  c += (1. - smoothstep(.0, .5, l)) * (1. - keep) * vec3(-.022, .012, .006);
  c += smoothstep(.32, .95, l) * vec3(.07, .022, -.05);
  l = luma(c);
  // Saturation lift in the mids, extra for warm hues so a lantern or umbrella is the one warm point in a blue frame.
  float warm = smoothstep(.0, .12, c.r - c.b);
  c = mix(vec3(l), c, 1. + (.12 + .22 * warm) * 4. * l * (1. - l));
  // Lit windows and lamps hold ~3000K instead of sinking into the blue.
  float lamp = smoothstep(.04, .18, l - local) * smoothstep(.0, .05, c.r - c.b) * smoothstep(.3, .6, l);
  c = mix(c, l * vec3(1.3, .92, .56), .6 * lamp);

  // Bloom on bright sources and wet highlights; the widest level keeps only a red-orange halation.
  vec3 bloom = .55 * halo(1.) + .45 * halo(2.5);
  vec3 halation = halo(4.) * vec3(1., .42, .2);
  c = 1. - (1. - c) * (1. - clamp(.75 * bloom + .6 * halation, 0., 1.));

  // Soft shoulder from .85: brights glow but keep their gradation instead of clipping flat.
  float peak = max(max(c.r, c.g), c.b);
  if (peak > .85) c *= (.85 + .15 * (1. - exp((.85 - peak) / .15))) / peak;

  c *= mix(.74, 1., 1. - smoothstep(.3, .98, length(dir * vec2(1.06, .84))));

  // Grain in film units, so 1080p and 4K look the same; strongest in the mids.
  vec2 cell = floor(uv * vec2(1600., 900.)) + floor(clock * 24.) * vec2(37.1, 17.3);
  float n = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  c += n * (.016 + .03 * 4. * l * (1. - l));

  color = vec4(mix(source, clamp(c, 0., 1.), amount), 1.);
}`;

export function createCinema() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false });
  if (!gl) return { draw() {}, dispose() {} };

  function program(fragment) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
    }
    gl.bindAttribLocation(p, 0, 'corner');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Cinema pass: ' + gl.getProgramInfoLog(p));
    return p;
  }
  function texture(mipmaps) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  const bright = program(BRIGHT), print = program(PRINT);
  const at = (p, name) => gl.getUniformLocation(p, name);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const frame = texture(true), glow = texture(true);
  gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, 480, 270);
  const glowTarget = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, glowTarget);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glow, 0);
  gl.useProgram(print);
  gl.uniform1i(at(print, 'frame'), 0);
  gl.uniform1i(at(print, 'glow'), 1);
  const printSurround = at(print, 'surround');
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  return {
    // amount: how much of the frame is a 3D location (0 for the drawings).
    draw(ctx, amount, time, width, height) {
      if (amount <= 0 || gl.isContextLost()) return;
      const source = ctx.canvas;
      if (canvas.width !== source.width || canvas.height !== source.height) {
        canvas.width = source.width;
        canvas.height = source.height;
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, frame);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      // Mip levels in film units: the glow buffer's 270 rows and a ~90-row neighbourhood.
      const detail = Math.max(0, Math.log2(source.height / 270)), surround = Math.log2(source.height / 90);

      gl.bindFramebuffer(gl.FRAMEBUFFER, glowTarget);
      gl.viewport(0, 0, 480, 270);
      gl.useProgram(bright);
      gl.uniform1f(at(bright, 'detail'), detail);
      gl.uniform1f(at(bright, 'surround'), surround);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, glow);
      gl.generateMipmap(gl.TEXTURE_2D);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(print);
      gl.uniform1f(at(print, 'amount'), Math.min(1, amount));
      gl.uniform1f(at(print, 'clock'), time);
      gl.uniform1f(printSurround, surround);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Same task as the draw call, so the drawing buffer is still intact.
      ctx.drawImage(canvas, 0, 0, width, height);
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.width = canvas.height = 0;
    },
  };
}
