/* ═══════════════════════════════════════════════════════════════════════════
   SYSTEMS ORBIT — the five shipped systems as bodies on inclined ellipses.

   Five nodes, five paths, one hub. Small enough that the interesting decisions
   are all about legibility rather than throughput:

   · THE PATHS ARE LINE LOOPS, and their brightness is not uniform. A ring drawn
     at constant alpha reads as a wireframe diagram; the same ring with a comet
     tail decaying behind the node reads as something in motion that happens to
     have been there before. The tail is the only thing that tells you which way
     round a body is travelling, and direction of travel is most of what makes an
     orbit read as an orbit rather than as a hoop.

   · THE NODE POSITIONS ARE COMPUTED IN JS, not in the vertex shader, and then
     uploaded. The obvious version puts the ellipse maths in the shader for all
     six draws — but then `pick` has to reimplement it on the CPU, and the day
     the two implementations drift is the day the hit target stops lining up with
     the glow. One implementation, `bodyAt`, feeds both the sprite buffer and the
     hit test, so they cannot disagree. Five sin/cos pairs per frame is not a
     budget item. The PATHS do run their maths in GLSL — nothing picks against a
     path, so there is no invariant to break there.

   · DEPTH IS FAKED FROM gl_Position.w. There is no view matrix here, only the
     combined viewProj, and inverting a 4x4 to recover the eye would be forty
     lines to answer a question the matrix already contains: for a standard
     perspective * lookAt, element [15] is exactly the w of the world origin,
     i.e. the camera's distance to the scene centre along its forward axis.
     Dividing a vertex's own w by it gives a clean 0..2 depth ratio, which is
     what dims the far half of every ellipse and keeps the five orbits from
     collapsing into a flat spirograph.

   Additive by default, alpha-blended under the light palette, matching every
   other layer in the scene.
   ═══════════════════════════════════════════════════════════════════════════ */

import {createProgram, cacheUniforms, staticAttrib} from "./scenes/gl.mjs"
import {SYSTEMS} from "./systems.mjs"

/** World units per unit of `orbit` in systems.mjs (1.00 .. 2.36 → 2.6 .. 6.0). */
const ORBIT_SCALE = 2.55

/** `tilt` in systems.mjs is a small signed number in ±0.3. Read literally as
 *  radians it is a 6°–17° inclination, and at 2.6x it is still not enough:
 *  rendered, the flatter orbits came out as dead-straight lines across the frame
 *  and the set read as a spirograph rather than as a system. 3.2 spreads them to
 *  18°–62°, which is where every ellipse stays an ellipse from the stage camera
 *  and the five of them visibly nest instead of stacking. */
const INC_GAIN = 3.2

/** Radians per second per unit of `speed`. The slowest body takes ~92 s to come
 *  round; the fastest ~30 s. Anything quicker turns a background layer into
 *  something the eye tracks instead of reads. */
const RATE = 0.34

/** Vertices per path. LINE_LOOP, so this is also the segment count. At 6 world
 *  units of radius on a 2 K display a 384-gon is under half a pixel of chord
 *  error — the ellipse is a curve, not a polygon, at any zoom this site uses. */
const SEGMENTS = 384

/** Hit radius in NDC. Deliberately in NDC and not in pixels: the ellipse this
 *  makes on a wide viewport is more forgiving horizontally, which is the axis
 *  the nodes are actually spread along. */
const PICK_RADIUS = 0.075

const TAU = Math.PI * 2

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) throw new Error(`orbit: invalid hue ${hex}`)
  return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255]
}

const PATH_VS = `#version 300 es
layout(location=0) in float a_s;          // 0..1 around the ellipse

uniform mat4  u_viewProj;
uniform float u_a;                        // semi-major
uniform float u_b;                        // semi-minor
uniform float u_inc;                      // inclination, about X
uniform float u_node;                     // longitude of the ascending node, about Y
uniform float u_head;                     // where the body is right now, radians
uniform float u_alpha;
uniform float u_sel;
uniform float u_wRef;

out float v_a;
out float v_depth;

const float TAU = 6.28318530718;

void main(){
  float th = a_s * TAU;
  vec3 p = vec3(cos(th) * u_a, 0.0, sin(th) * u_b);
  float ci = cos(u_inc), si = sin(u_inc);
  p = vec3(p.x, p.y * ci - p.z * si, p.y * si + p.z * ci);
  float cn = cos(u_node), sn = sin(u_node);
  p = vec3(p.x * cn + p.z * sn, p.y, -p.x * sn + p.z * cn);

  gl_Position = u_viewProj * vec4(p, 1.0);
  v_depth = gl_Position.w / u_wRef;

  // fract() of a negative is its positive complement in GLSL, so this is 0 just
  // BEHIND the body and races to 1 the long way round in front of it — the tail
  // trails, it does not lead. The exponent is what sets how much of the ellipse
  // is lit: at 7 the tail was a spark on the node and the rest of the path was a
  // hairline, at 4.5 roughly a third of each orbit carries light and the ring
  // reads as a swept path.
  float d = fract((u_head - th) / TAU);
  float tail = pow(1.0 - d, 4.5);
  v_a = (0.15 + 0.85 * tail) * (1.0 + 0.85 * u_sel) * u_alpha;
}`

const PATH_FS = `#version 300 es
precision highp float;
in float v_a;
in float v_depth;
uniform vec3  u_col;
uniform float u_opacity;
out vec4 frag;
void main(){
  // v_depth is ~1 at the scene centre, <1 on the near arc, >1 on the far one.
  float dim = clamp(1.30 - v_depth * 0.62, 0.30, 1.15);
  frag = vec4(u_col, clamp(v_a * dim, 0.0, 1.0) * u_opacity);
}`

const NODE_VS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_col;
layout(location=2) in vec2 a_meta;        // x = system index, y = 1 for the hub

uniform mat4  u_viewProj;
uniform float u_selected;                 // index, or a value no node can match
uniform float u_time;
uniform float u_alpha;
uniform float u_px;                       // device pixels per CSS pixel
uniform float u_wRef;

out vec3  v_col;
out float v_sel;
out float v_hub;
out float v_gain;

void main(){
  float idx = a_meta.x;
  float hub = a_meta.y;
  float sel = (1.0 - hub) * step(abs(idx - u_selected), 0.25);

  gl_Position = u_viewProj * vec4(a_pos, 1.0);
  // Same depth ratio as the paths, reused as a size cue. Clamped so a body
  // swinging toward the camera cannot balloon into a disc.
  float persp = clamp(u_wRef / max(gl_Position.w, 0.001), 0.40, 2.4);
  float pulse = 0.85 + 0.15 * sin(u_time * 1.7 + idx * 2.4);

  float base = mix(28.0, 64.0, hub);
  gl_PointSize = u_px * (base + 26.0 * sel) * persp * pulse;

  v_col = a_col;
  v_sel = sel;
  v_hub = hub;
  v_gain = mix(1.0, 0.52, hub) * (0.62 + 0.38 * pulse) * (1.0 + 1.5 * sel) * u_alpha;
}`

const NODE_FS = `#version 300 es
precision highp float;
in vec3  v_col;
in float v_sel;
in float v_hub;
in float v_gain;
uniform float u_opacity;
out vec4 frag;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  // Wide soft halo plus a tight nucleus — the same two-term sprite the core
  // particles use, so a node reads as the same species of light as the rest of
  // the scene rather than as a UI dot pasted on top.
  float halo = pow(1.0 - d, 1.7) * 0.42;
  float core = pow(max(0.0, 1.0 - d * 2.6), 4.0) * 1.0 * (1.0 - v_hub * 0.55);
  // Selection is a thin annulus, not just more brightness: brightness alone is
  // ambiguous next to the pulse, a ring is not.
  float ring = v_sel * (1.0 - smoothstep(0.0, 0.055, abs(d - 0.70))) * 0.9;
  vec3 c = mix(v_col, vec3(1.0), clamp(core * 0.55, 0.0, 0.6));
  frag = vec4(c, clamp((halo + core + ring) * v_gain, 0.0, 1.0) * u_opacity);
}`

/**
 * @param {WebGL2RenderingContext} gl
 * @param {object} palette  from scenes/palette.mjs — `additive`, `alpha`, `ring`
 * @returns {{
 *   draw: (viewProj: Float32Array, time: number, alpha?: number, selectedId?: string|null) => void,
 *   pick: (ndcX: number, ndcY: number, viewProj: Float32Array) => string|null,
 *   bodies: Array<{id: string, index: number}>,
 *   screenOf: (id: string, viewProj: Float32Array) => [number, number]|null,
 *   dispose: () => void,
 * }}
 */
export function createOrbit(gl, palette) {
  const n = SYSTEMS.length

  /* One entry per system. `node` is spaced by the golden angle so no two orbits
     share an ascending node — evenly spaced longitudes at five bodies produce a
     visible pentagon from at least one camera azimuth. */
  const bodies = SYSTEMS.map((s, i) => ({
    id: s.id,
    index: i,
    a: s.orbit * ORBIT_SCALE,
    // Eccentricity scaled off the declared tilt so the flatter orbits are also
    // the rounder ones: two independent random-looking numbers per body reads as
    // noise, one derived from the other reads as a system.
    b: s.orbit * ORBIT_SCALE * (1 - (0.05 + 0.16 * Math.abs(s.tilt))),
    inc: s.tilt * INC_GAIN,
    node: i * 2.399963,
    rate: s.speed * RATE,
    phase: i * 1.94,
    col: hexToRgb(s.hue),
  }))

  const idIndex = new Map(bodies.map(b => [b.id, b.index]))

  /* Ink does not accumulate. Under the dark palette every one of these draws is
     additive, so a path at 0.15 alpha crossed by four others builds to something
     visible; under the light palette the same value is a single 15% wash of blue
     over a white sheet and the orbits all but disappear — verified, they did.
     The light variant therefore carries its own gain, exactly as palette.mjs
     already does for the core's cold colour and for the same reason. */
  const inkGain = palette.additive ? 1 : 2.8

  /* ── Programs ──────────────────────────────────────────────────────────── */
  const pathProg = createProgram(gl, PATH_VS, PATH_FS)
  const pathU = cacheUniforms(gl, pathProg, [
    "u_viewProj", "u_a", "u_b", "u_inc", "u_node", "u_head",
    "u_alpha", "u_sel", "u_wRef", "u_col", "u_opacity",
  ])

  const nodeProg = createProgram(gl, NODE_VS, NODE_FS)
  const nodeU = cacheUniforms(gl, nodeProg, [
    "u_viewProj", "u_selected", "u_time", "u_alpha", "u_px", "u_wRef", "u_opacity",
  ])

  /* ── Path VAO: one shared parameter run, reused by all five draws ──────── */
  const s = new Float32Array(SEGMENTS)
  for (let i = 0; i < SEGMENTS; i++) s[i] = i / SEGMENTS
  const pathVao = gl.createVertexArray()
  gl.bindVertexArray(pathVao)
  staticAttrib(gl, 0, s, 1)
  gl.bindVertexArray(null)

  /* ── Node VAO: static colour/meta, streamed positions ─────────────────── */
  const POINTS = n + 1                       // the bodies, plus the hub at the origin
  const positions = new Float32Array(POINTS * 3)
  const colours = new Float32Array(POINTS * 3)
  const meta = new Float32Array(POINTS * 2)
  for (const b of bodies) {
    colours.set(b.col, b.index * 3)
    meta[b.index * 2] = b.index
    meta[b.index * 2 + 1] = 0
  }
  /* The hub is phosphor, not the ring tint. Rendered in #cfe0ff it came out as a
     warm grey smudge at the centre of the frame and read as dirt on the lens
     rather than as the thing the five systems are orbiting. In the core's own
     bright green it reads as the same object that returns, formed, one section
     later — which is the point of putting anything at the origin at all. */
  colours.set(palette.particleHot, n * 3)
  meta[n * 2] = -1
  meta[n * 2 + 1] = 1

  const nodeVao = gl.createVertexArray()
  gl.bindVertexArray(nodeVao)
  const posBuf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf)
  gl.bufferData(gl.ARRAY_BUFFER, positions.byteLength, gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
  staticAttrib(gl, 1, colours, 3)
  staticAttrib(gl, 2, meta, 2)
  gl.bindVertexArray(null)

  /** The single source of truth for where a body is. Used by the sprite upload
   *  and by `pick`; nothing else may compute this. */
  function bodyAt(b, time, out, o) {
    const th = b.phase + time * b.rate
    const x = Math.cos(th) * b.a
    const z0 = Math.sin(th) * b.b
    // Inclination about X (y is 0 in the orbital plane, so the first term drops).
    const y1 = -z0 * Math.sin(b.inc)
    const z1 = z0 * Math.cos(b.inc)
    // Ascending node about Y.
    const cn = Math.cos(b.node)
    const sn = Math.sin(b.node)
    out[o] = x * cn + z1 * sn
    out[o + 1] = y1
    out[o + 2] = -x * sn + z1 * cn
    return th
  }

  const heads = new Float32Array(n)
  let lastTime = 0
  let posValid = false

  function updatePositions(time) {
    for (const b of bodies) heads[b.index] = bodyAt(b, time, positions, b.index * 3)
    positions[n * 3] = 0
    positions[n * 3 + 1] = 0
    positions[n * 3 + 2] = 0
    lastTime = time
    posValid = true
  }

  /** Project a world point with a column-major mat4. Returns null behind the eye. */
  function project(px, py, pz, m) {
    const w = m[3] * px + m[7] * py + m[11] * pz + m[15]
    if (w <= 1e-4) return null
    return [
      (m[0] * px + m[4] * py + m[8] * pz + m[12]) / w,
      (m[1] * px + m[5] * py + m[9] * pz + m[13]) / w,
    ]
  }

  return {
    /**
     * @param {Float32Array} viewProj  column-major, from mat4.mjs
     * @param {number} time            seconds; the only clock the scene has
     * @param {number} alpha           cross-fade weight, 0 skips the draw entirely
     * @param {string|null} selectedId
     */
    draw(viewProj, time, alpha = 1, selectedId = null) {
      if (alpha <= 0.002) {
        // Still advance the bodies so `pick` and a later fade-in agree with the
        // clock, but do not pay for six draw calls to render nothing.
        updatePositions(time)
        return
      }
      updatePositions(time)

      // m[15] is the w of the world origin: the camera's distance to the scene
      // centre along its forward axis. See the header.
      const wRef = Math.max(0.001, viewProj[15])
      const selIndex = selectedId != null && idIndex.has(selectedId) ? idIndex.get(selectedId) : -999
      const opacity = palette.alpha ?? 1

      gl.enable(gl.BLEND)
      gl.blendEquation(gl.FUNC_ADD)
      if (palette.additive) gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
      else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

      /* Paths first, so the sprites sit on top of their own tracks. */
      gl.useProgram(pathProg)
      gl.bindVertexArray(pathVao)
      gl.uniformMatrix4fv(pathU.u_viewProj, false, viewProj)
      gl.uniform1f(pathU.u_alpha, alpha * inkGain)
      gl.uniform1f(pathU.u_wRef, wRef)
      gl.uniform1f(pathU.u_opacity, opacity)
      for (const b of bodies) {
        gl.uniform1f(pathU.u_a, b.a)
        gl.uniform1f(pathU.u_b, b.b)
        gl.uniform1f(pathU.u_inc, b.inc)
        gl.uniform1f(pathU.u_node, b.node)
        gl.uniform1f(pathU.u_head, heads[b.index])
        gl.uniform1f(pathU.u_sel, b.index === selIndex ? 1 : 0)
        gl.uniform3fv(pathU.u_col, b.col)
        gl.drawArrays(gl.LINE_LOOP, 0, SEGMENTS)
      }

      /* Bodies. */
      gl.useProgram(nodeProg)
      gl.bindVertexArray(nodeVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions)
      gl.uniformMatrix4fv(nodeU.u_viewProj, false, viewProj)
      gl.uniform1f(nodeU.u_selected, selIndex)
      gl.uniform1f(nodeU.u_time, time)
      gl.uniform1f(nodeU.u_alpha, alpha * inkGain)
      gl.uniform1f(nodeU.u_px, window.devicePixelRatio || 1)
      gl.uniform1f(nodeU.u_wRef, wRef)
      gl.uniform1f(nodeU.u_opacity, opacity)
      gl.drawArrays(gl.POINTS, 0, POINTS)

      gl.bindVertexArray(null)
    },

    /**
     * Nearest body to a point in normalised device coordinates.
     * @returns {string|null} the system id, or null if nothing is within
     *          PICK_RADIUS. Uses the positions from the most recent draw, so the
     *          hit target is exactly what is on screen and not one frame ahead.
     */
    pick(ndcX, ndcY, viewProj) {
      if (!posValid) updatePositions(lastTime)
      let best = null
      let bestD = PICK_RADIUS
      for (const b of bodies) {
        const o = b.index * 3
        const q = project(positions[o], positions[o + 1], positions[o + 2], viewProj)
        if (!q) continue
        const d = Math.hypot(q[0] - ndcX, q[1] - ndcY)
        if (d < bestD) {
          bestD = d
          best = b.id
        }
      }
      return best
    },

    /** Where a body currently is on screen, in NDC — for parking a DOM label on
     *  it without the caller reimplementing the projection. */
    screenOf(id, viewProj) {
      const i = idIndex.get(id)
      if (i === undefined) return null
      if (!posValid) updatePositions(lastTime)
      return project(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2], viewProj)
    },

    bodies: bodies.map(b => ({id: b.id, index: b.index})),

    dispose() {
      gl.deleteProgram(pathProg)
      gl.deleteProgram(nodeProg)
      gl.deleteVertexArray(pathVao)
      gl.deleteVertexArray(nodeVao)
      gl.deleteBuffer(posBuf)
    },
  }
}
