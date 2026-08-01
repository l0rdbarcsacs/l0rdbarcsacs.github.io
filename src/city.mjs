/* CONTRIBUTION CITY — the calendar as extruded geometry.

   371 days become 371 boxes on a 53x7 grid. Height and emission both come from
   one shared normalised value, for the same reason the SVG renderer does it:
   deriving colour from GitHub's quartile `level` while deriving height from the
   raw count makes the two disagree, and most of the year collapses into a single
   near-black step.

   Instanced rendering: one 24-vertex box uploaded once, 371 instances drawn in a
   single call. At 371 boxes a per-instance draw loop would also work, but the
   instanced path keeps the door open for the multi-year view without a rewrite. */

import {createProgram, cacheUniforms} from "./scenes/gl.mjs"

const VS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_normal;
layout(location=2) in vec3 a_offset;   // grid position, per instance
layout(location=3) in float a_height;  // 0..1 normalised intensity, per instance

uniform mat4 u_viewProj;
uniform float u_rise;                  // 0..1 build-in animation
uniform float u_time;

out float v_shade;
out float v_intensity;
out float v_top;

void main() {
  float h = a_height * u_rise;
  // A gentle travelling wave so the city breathes without anything moving enough
  // to make the shape ambiguous.
  float wave = sin(u_time * 0.8 + a_offset.x * 0.25 + a_offset.z * 0.4) * 0.012;
  vec3 p = a_pos;
  p.y = p.y * max(h + wave, 0.004);
  p += a_offset;

  // Flat shading from a fixed key light: the faces have to separate without a
  // lighting model, exactly like the three-tone SVG.
  vec3 key = normalize(vec3(0.45, 0.85, 0.30));
  v_shade = 0.34 + 0.66 * max(dot(a_normal, key), 0.0);
  v_intensity = a_height;
  v_top = a_normal.y > 0.5 ? 1.0 : 0.0;

  gl_Position = u_viewProj * vec4(p, 1.0);
}`

const FS = `#version 300 es
precision highp float;
in float v_shade;
in float v_intensity;
in float v_top;
uniform vec3 u_cold;
uniform vec3 u_warm;
uniform vec3 u_hot;
uniform float u_alpha;
out vec4 frag;

void main() {
  // Two-segment ramp: cold -> warm across the bulk, warm -> hot for the tail, so
  // the busy days stay separable instead of all clipping to the brightest step.
  vec3 c = v_intensity < 0.55
    ? mix(u_cold, u_warm, v_intensity / 0.55)
    : mix(u_warm, u_hot, (v_intensity - 0.55) / 0.45);
  c *= v_shade;
  // Tops catch the light; a zero-height day still shows as a floor tile.
  c += u_hot * v_top * v_intensity * 0.28;
  frag = vec4(c, u_alpha);
}`

/** Unit box, origin at the centre of its base so scaling y grows upward. */
function boxGeometry() {
  const p = [], n = []
  const face = (a, b, c, d, nx, ny, nz) => {
    for (const v of [a, b, c, a, c, d]) {
      p.push(v[0], v[1], v[2])
      n.push(nx, ny, nz)
    }
  }
  const s = 0.42
  const A = [-s, 0, -s], B = [s, 0, -s], C = [s, 0, s], D = [-s, 0, s]
  const E = [-s, 1, -s], F = [s, 1, -s], G = [s, 1, s], H = [-s, 1, s]
  face(E, F, G, H, 0, 1, 0)      // top
  face(A, D, C, B, 0, -1, 0)     // bottom
  face(D, H, G, C, 0, 0, 1)      // +z
  face(B, F, E, A, 0, 0, -1)     // -z
  face(C, G, F, B, 1, 0, 0)      // +x
  face(A, E, H, D, -1, 0, 0)     // -x
  return {positions: new Float32Array(p), normals: new Float32Array(n), count: p.length / 3}
}

/** 98th percentile by nearest rank — one 238-commit day must not flatten the year. */
function intensityRef(counts) {
  const active = counts.filter(c => c > 0).sort((a, b) => a - b)
  if (active.length < 20)
    return Math.max(1, active.at(-1) ?? 1)
  return active[Math.min(active.length - 1, Math.ceil(0.98 * active.length) - 1)]
}

export function createCity(gl, palette, contributions) {
  const program = createProgram(gl, VS, FS)
  const u = cacheUniforms(gl, program, ["u_viewProj", "u_rise", "u_time", "u_cold", "u_warm", "u_hot", "u_alpha"])

  const box = boxGeometry()
  const days = contributions.days
  const ref = intensityRef(days.map(d => d.count))

  const offsets = new Float32Array(days.length * 3)
  const heights = new Float32Array(days.length)
  const cols = contributions.weeks

  for (const [i, d] of days.entries()) {
    // Centre the slab on the origin so the camera can orbit it without an offset.
    offsets[i * 3 + 0] = d.col - cols / 2
    offsets[i * 3 + 1] = 0
    offsets[i * 3 + 2] = d.row - 3
    heights[i] = d.count > 0 ? Math.min(1, Math.log1p(d.count) / Math.log1p(ref)) : 0
  }

  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)

  const buf = (data, loc, size, divisor = 0) => {
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0)
    if (divisor)
      gl.vertexAttribDivisor(loc, divisor)
    return b
  }

  buf(box.positions, 0, 3)
  buf(box.normals, 1, 3)
  buf(offsets, 2, 3, 1)
  buf(heights, 3, 1, 1)
  gl.bindVertexArray(null)

  const maxHeight = 4.2

  return {
    /** @param {Float32Array} viewProj  @param {number} rise 0..1  @param {number} time seconds */
    draw(viewProj, rise, time, alpha = 1) {
      if (alpha <= 0.001)
        return
      gl.useProgram(program)
      gl.bindVertexArray(vao)
      gl.uniformMatrix4fv(u.u_viewProj, false, viewProj)
      gl.uniform1f(u.u_rise, rise * maxHeight)
      gl.uniform1f(u.u_time, time)
      gl.uniform1f(u.u_alpha, alpha)
      gl.uniform3fv(u.u_cold, palette.cityCold)
      gl.uniform3fv(u.u_warm, palette.cityWarm)
      gl.uniform3fv(u.u_hot, palette.cityHot)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, box.count, days.length)
      gl.bindVertexArray(null)
    },
    dayCount: days.length,
    reference: ref,
  }
}
