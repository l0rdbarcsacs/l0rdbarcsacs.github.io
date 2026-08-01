/* ═══════════════════════════════════════════════════════════════════════════
   main.mjs — the conductor.

   One WebGL2 canvas, fixed behind the whole document, for the entire session.
   Five scenes built once at boot and cross-faded by a scroll-driven state
   machine. Nothing is created, destroyed, or re-uploaded while the page is being
   read: a scroll handler that touches the GPU is a scroll handler that stutters.

   ── THE FOUR DECISIONS WORTH KNOWING ────────────────────────────────────────

   1. THE MODULE GRAPH IS LOADED DYNAMICALLY, INSIDE A try. A static `import` that
      fails takes the whole module down before a single line of it runs, so no
      amount of error handling further down can save the page — and the brief for
      this file is that a failure degrades to the static content rather than
      leaving a black rectangle. Loading the scene graph with `await Promise.all`
      of dynamic imports costs one microtask and converts every failure mode
      (missing file, bad shader, no WebGL2, lost context) into the same
      `degrade()` call. It is also what makes this file survivable while its
      siblings are still being written.

   2. THE SCENE RENDERS INTO AN FBO WITH A DEPTH ATTACHMENT, ON EVERY TIER,
      including the tier that switches the CRT off. `getGL` requests
      `depth: false`, so the DEFAULT framebuffer has no depth buffer at all —
      and CONTRIBUTION CITY is 371 solid boxes that need one. Without it the
      boxes composite in instance order, which is calendar order, which puts the
      far side of the slab on top of the near side from most camera angles.
      An offscreen target with its own DEPTH_COMPONENT16 renderbuffer fixes that
      properly, and costs one fullscreen blit on the tier that skips the CRT.
      (The city's box winding is clockwise-outward, so it is drawn with
      `frontFace(CW)`; that state is set and cleared around its draw because the
      fullscreen triangles every other pass uses are wound the other way and
      would be culled.)

   3. TWO SCENES USE A CAMERA MATRIX AND TWO DO NOT. `city` and `orbit` take a
      real viewProj from mat4.mjs. `core-particles` and `rings` were written for
      the 1280x420 hero and project in screen space from `{scale, center, camZ}` —
      they are, deliberately, a billboarded layer. Rather than rewrite them, the
      2D view is DRIVEN from the same choreography, so the core shrinks and
      drifts in step with the 3D camera and the two paradigms read as one space.

   4. ALPHA IS PUSHED THROUGH THE PALETTE FOR THE TWO SCENES THAT HAVE NO ALPHA
      ARGUMENT. `core.draw` and `rings.draw` read `palette.alpha` out of the
      closure they were built with. They are therefore built with per-scene
      SHALLOW COPIES of the palette, whose `alpha` this file rewrites each frame.
      That is the whole cross-fade for those two layers, and it needs no edit to
      files this module does not own.

   ── CONTRACT WITH index.html ────────────────────────────────────────────────

   Everything below is optional. With an empty <body> this module still runs.

     canvas          `canvas[data-scene]`, or `#scene`. Created and prepended to
                     <body> if absent. Only positioned by this file if the
                     stylesheet has not already made it `position: fixed`.
     sections        elements matching `[data-section]`, in document order. The
                     attribute VALUE snaps that section to a stage when it is one
                     of: intro|hero|core, city|contrib|contributions,
                     languages|lang|galaxy, systems|orbit, rig|timeline|about|
                     contact. Unrecognised or absent values are distributed
                     evenly. Falls back to `main > section`, then `section`, then
                     to raw scroll fraction.
     html classes    `scene-ready` once the first frame is on screen.
                     `scene-static` under prefers-reduced-motion.
                     `no-webgl` if anything at all went wrong — style the page to
                     be complete and readable under this class.
     html dataset    `data-system` = selected system id, `data-system-hover` =
                     hovered one. Both empty when nothing is picked.
     events          `scene:select` (CustomEvent, detail {id, system}) is
                     dispatched on `document` when a SYSTEMS ORBIT node is
                     picked. `scene:stage` (detail {index, name}) on every stage
                     change. `scene:ready` (detail {tier, renderer}) once, when
                     the scene is live and its listeners are attached — this file
                     is imported dynamically, so anything that dispatched state
                     at parse time must re-announce it here. Listening for
                     `scene:focus` (detail {id}) selects a node from the DOM side.
     window.__scene  {ready, tier, fps, ...} — read by the verification step.
   ═══════════════════════════════════════════════════════════════════════════ */

const root = document.documentElement

/* Live diagnostics. Declared before anything can fail so the verification step
   always has an object to read, even on the degraded path. */
const scene = {
  ready: false,
  tier: "unknown",
  fps: 0,
  progress: 0,
  stage: "intro",
  selected: null,
  dpr: 1,
  particles: 0,
  post: false,
  reducedMotion: false,
  renderer: "",
  error: null,
}
window.__scene = scene

let warned = false
function degrade(reason, err) {
  scene.error = reason
  scene.ready = false
  root.classList.add("no-webgl")
  root.classList.remove("scene-ready")
  if (!warned) {
    warned = true
    // Once. A context that is lost and restored in a loop must not fill the
    // console with the same line a thousand times.
    console.warn(`[scene] disabled (${reason}) — falling back to static content`, err ?? "")
  }
}

/* ── Small maths ─────────────────────────────────────────────────────────── */

const TAU = Math.PI * 2
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x)

/** Smoothstep between two thresholds — the only easing used, everywhere. */
function smooth(a, b, x) {
  const t = clamp01((x - a) / (b - a || 1e-6))
  return t * t * (3 - 2 * t)
}

/** Piecewise track over the stage domain, smoothstepped between keys so the
 *  first derivative is zero at every keyframe and no joint is visible. */
function trackAt(keys, x) {
  if (x <= keys[0][0]) return keys[0][1]
  const last = keys[keys.length - 1]
  if (x >= last[0]) return last[1]
  for (let i = 1; i < keys.length; i++) {
    if (x < keys[i][0]) {
      const [x0, v0] = keys[i - 1]
      const [x1, v1] = keys[i]
      return v0 + (v1 - v0) * smooth(x0, x1, x)
    }
  }
  return last[1]
}

/** Frame-rate independent exponential approach. `lambda` is the reciprocal of
 *  the time constant, so the result of a 16 ms frame and of two 8 ms frames is
 *  the same — which is the entire point of integrating against dt. */
function damp(current, target, lambda, dt) {
  return target + (current - target) * Math.exp(-lambda * dt)
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "")
  if (!m) return null
  return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255]
}

/* ── Stage model ─────────────────────────────────────────────────────────── */

const STAGE_NAMES = ["intro", "city", "languages", "systems", "rig"]
const STAGES = STAGE_NAMES.length

const STAGE_ALIASES = {
  intro: 0, hero: 0, core: 0, boot: 0,
  city: 1, contrib: 1, contributions: 1, calendar: 1,
  languages: 2, lang: 2, galaxy: 2, stack: 2,
  systems: 3, orbit: 3, projects: 3, work: 3,
  rig: 4, timeline: 4, about: 4, contact: 4, end: 4,
}

/* ── Choreography ────────────────────────────────────────────────────────────
   Every track below is a function of `p`, the position in stage space: 0 at the
   top of the intro, 5 at the bottom of the last section. Section k occupies
   [k, k+1).

   The camera tracks are the load-bearing ones. They descend continuously —
   radius 60 → 13.5, elevation 1.15 rad → 0.20 rad — so the whole page is one
   uninterrupted move from "high above an empty field" to "skimming the city" to
   "inside the orbit". There is no cut anywhere in this table, and the values are
   damped on top of it, so even a jump-scroll to an anchor arrives as a glide.

   THE AZIMUTH OVER THE CITY IS SMALL ON PURPOSE, and this was got wrong first
   time. CONTRIBUTION CITY is 53 world units long and 7 deep. At an azimuth of
   0.64 rad the eye's own x lands at 15.7 — INSIDE the slab — so the camera ends
   up standing over the middle of its own subject, the near end falls out of the
   bottom-right corner, the far end vanishes to a point, and half the frame is
   empty black. A long, shallow subject has to be shot close to face-on: the
   azimuth stays under ~0.5 rad for the whole city stage and only opens up once
   the towers have started to fade, when it is turning to face the orbit instead.

   The radii follow from the same geometry. At a 50° vertical fov and a 16:9
   frame the visible half-width is 0.83x the camera distance, so a 26.5-unit half
   slab needs ~32 units to fit whole and less than that to overflow the frame
   deliberately — which is exactly what the low pass at p=2.4 is doing. */

const CAM_AZ = [[0, 0.16], [1.15, 0.24], [1.6, 0.34], [2.0, 0.46], [2.4, 0.62], [2.8, 0.80], [3.2, 1.05], [4, 1.35], [5, 1.75]]
const CAM_EL = [[0, 1.15], [1.15, 0.78], [1.6, 0.52], [2.0, 0.26], [2.4, 0.19], [2.8, 0.34], [3.2, 0.66], [4, 0.52], [5, 0.66]]
const CAM_RAD = [[0, 60], [1.15, 47], [1.6, 41], [2.0, 34], [2.4, 28], [2.8, 22], [3.2, 15.5], [4, 15.0], [5, 18]]
const CAM_TY = [[0, 2.2], [1.15, 1.6], [2.0, 1.0], [2.6, 0.7], [3.2, 0.0], [5, 0.0]]

/* Lateral offset of the look-at point. Zero for the city, which is symmetric and
   fills the frame anyway; negative through the orbit stage, which pushes the
   whole system right of centre and leaves the left third for the section's own
   type — the same composition the hero uses. */
const CAM_TX = [[0, 0], [2.6, 0], [3.2, -1.7], [4.1, -1.2], [5, 0]]

/* Scene weights. Every pair overlaps — no scene reaches 0 before its successor
   has started, which is what keeps the transitions dissolves rather than cuts. */
const A_CORE = [[0, 1], [0.45, 1], [1.15, 0], [3.75, 0], [4.35, 1], [5, 1]]
const A_RINGS = [[0, 1], [0.5, 1], [1.2, 0], [3.7, 0], [4.3, 0.95], [5, 0.95]]
const A_CITY = [[0, 0], [0.55, 0], [1.15, 1], [2.3, 1], [2.95, 0]]
const A_ORBIT = [[0, 0], [2.45, 0], [3.1, 1], [4.05, 1], [4.6, 0]]

/* CONTRIBUTION CITY's build-in, and its retreat: the towers sink back to a
   quarter height as the camera leaves, so the city recedes as geometry and not
   only as opacity. */
const CITY_RISE = [[0, 0], [0.6, 0], [1.3, 1], [2.25, 1], [2.95, 0.3], [5, 0.22]]

/* THE CORE dissolves back toward its nebula as you leave the intro — the same
   morph the hero loop uses, driven by scroll instead of by a clock — and
   re-forms for the closing stage. */
const CORE_MORPH = [[0, 1], [0.55, 0.97], [1.15, 0.22], [3.7, 0.22], [4.4, 1], [5, 1]]

/* Screen placement of the billboarded core, in NDC. It sits right of centre in
   the intro (the left third of a hero carries type) and centres for the calm
   closing stage. */
const CORE_X = [[0, 0.30], [1, 0.22], [3.9, 0.10], [4.6, 0], [5, 0]]
const CORE_Y = [[0, 0.05], [1, 0.18], [4.2, -0.04], [5, -0.04]]
const CORE_ZOOM = [[0, 1], [1, 0.7], [3.9, 0.5], [4.5, 0.86], [5, 0.9]]

/* Bloom is scaled DOWN over CONTRIBUTION CITY. Everywhere else the scene is
   additive points on black, where the 6-tap bloom is the whole look; the city is
   371 solid, flat-shaded boxes whose tops already carry an emissive term, and at
   full bloom the tallest weeks clip to white and take the colour ramp with them.
   Half the bloom keeps the towers reading as green at both ends of the ramp. */
const BLOOM_GAIN = [[0, 1], [0.9, 1], [1.3, 0.5], [2.5, 0.5], [3.0, 1], [5, 1]]

const FOV = 0.87            // 50°
const LOOP = 26             // seconds; the hero's periodic terms wrap on this
const CORE_CAM_Z = 3.4      // matches the hero's fake-perspective divisor

/* ── Boot ────────────────────────────────────────────────────────────────── */

async function boot() {
  /* 1. The module graph. One failure here is one degrade(), not a dead page. */
  const rel = path => new URL(path, import.meta.url).href
  const [GL, Palette, Backdrop, CoreMod, RingsMod, CrtMod, CityMod, OrbitMod, SystemsMod, Mat4, Quality] =
    await Promise.all([
      import(rel("./scenes/gl.mjs")),
      import(rel("./scenes/palette.mjs")),
      import(rel("./scenes/backdrop.mjs")),
      import(rel("./scenes/core-particles.mjs")),
      import(rel("./scenes/rings.mjs")),
      import(rel("./scenes/crt.mjs")),
      import(rel("./city.mjs")),
      import(rel("./orbit.mjs")),
      import(rel("./systems.mjs")),
      import(rel("./mat4.mjs")),
      import(rel("./quality.mjs")),
    ])

  /* 2. Canvas. One, persistent, behind everything. */
  const canvas = ensureCanvas()

  const gl = GL.getGL(canvas)
  if (!gl) {
    degrade("no-webgl2")
    return
  }

  const quality = Quality.detectQuality(gl)
  scene.tier = quality.tier
  scene.renderer = quality.renderer
  scene.particles = quality.particleCount
  scene.post = quality.post.enabled

  /* 3. Data. All three in parallel; the page is useless without any of them, so
        a rejection here is a degrade rather than a partial scene. */
  const [contributions, languages, meta] = await Promise.all([
    fetchJson(rel("../data/contributions.json")),
    fetchJson(rel("../data/languages.json")),
    fetchJson(rel("../data/meta.json")),
  ])
  if (!Array.isArray(contributions?.days) || !contributions.days.length)
    throw new Error("contributions.json: days[] missing or empty")
  if (!Array.isArray(languages?.languages))
    throw new Error("languages.json: languages[] missing")
  scene.data = {contributions, languages, meta}

  /* 4. Theme and palettes. Each scene that cannot take a per-draw alpha gets its
        own shallow copy, whose `alpha` this file rewrites every frame. */
  const themeName = root.dataset.theme
    || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
  const palette = Palette.paletteFor(themeName)
  const baseAlpha = palette.alpha
  const bgPal = {...palette, bgGlow: Float32Array.from(palette.bgGlow)}
  const corePal = {...palette}
  const ringPal = {...palette}

  /* The dominant language tints the backdrop halo as CONTRIBUTION CITY recedes:
     the languages stage is a transit, and this is what makes it a transit with
     the data in it rather than an empty gap between two scenes. */
  const topLang = languages.languages[0]
  const langRgb = hexToRgb(topLang?.color) || palette.bgGlow
  const haloBase = palette.bgGlow

  /* 5. Scenes, built once. */
  const geo = CoreMod.buildGeometry()
  const count = Math.min(geo.COUNT, quality.particleCount)
  // Particles draw their group independently from the PRNG inside one
  // interleaved loop, so the first `count` of them are a uniform subset of the
  // whole structure — truncation thins the cloud, it does not amputate a lobe.
  const coreGeo = count === geo.COUNT ? geo : {
    COUNT: count,
    nebula: geo.nebula.subarray(0, count * 3),
    target: geo.target.subarray(0, count * 3),
    attrs: geo.attrs.subarray(0, count * 4),
  }

  const backdrop = Backdrop.createBackdrop(gl, bgPal)
  const core = CoreMod.createCore(gl, corePal, coreGeo)
  const rings = RingsMod.createRings(gl, ringPal)
  const city = CityMod.createCity(gl, palette, contributions)
  const orbit = OrbitMod.createOrbit(gl, palette)
  const SYSTEMS = SystemsMod.SYSTEMS

  /* 6. Render targets. See decision 2 in the header for why the depth
        renderbuffer exists on every tier. */
  const sceneFbo = GL.createFbo(gl, 2, 2)
  const depthRb = gl.createRenderbuffer()
  const crt = quality.post.enabled ? new CrtMod.CrtPost(gl) : null
  const blit = quality.post.enabled ? null : createBlit(gl, GL)

  let vw = 2
  let vh = 2
  let dpr = 1
  let cssW = 1
  let cssH = 1

  function sizeTargets(w, h) {
    GL.resizeFbo(gl, sceneFbo, w, h)
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fb)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindRenderbuffer(gl.RENDERBUFFER, null)
    if (crt) crt.resize(w, h)
  }

  function applySize() {
    const nw = Math.max(1, canvas.clientWidth || window.innerWidth)
    const nh = Math.max(1, canvas.clientHeight || window.innerHeight)
    const nd = quality.dprFor(nw, nh)
    const w = Math.max(2, Math.round(nw * nd))
    const h = Math.max(2, Math.round(nh * nd))
    if (w === vw && h === vh && nd === dpr) return false
    cssW = nw
    cssH = nh
    dpr = nd
    vw = w
    vh = h
    canvas.width = w
    canvas.height = h
    sizeTargets(w, h)
    scene.dpr = nd
    return true
  }
  applySize()

  /* 7. Section geometry. Re-measured on resize and whenever the document's own
        box changes (late fonts, lazy images, an expanded <details>). */
  let sectionEls = []
  let metrics = []

  function collectSections() {
    let els = [...document.querySelectorAll("[data-section]")]
    if (!els.length) els = [...document.querySelectorAll("main > section")]
    if (!els.length) els = [...document.querySelectorAll("section")]
    sectionEls = els
    measure()
  }

  function measure() {
    const y = window.scrollY
    metrics = sectionEls.map((el, i) => {
      const r = el.getBoundingClientRect()
      const name = (el.dataset.section || el.id || "").toLowerCase().split(/[\s_-]/)[0]
      const alias = STAGE_ALIASES[name]
      return {
        top: r.top + y,
        height: Math.max(1, r.height),
        // A named section pins itself to its stage; unnamed ones are spread
        // evenly across the remaining domain, so a five-section page with no
        // attributes still choreographs correctly.
        stage: Number.isInteger(alias) ? alias : (i * STAGES) / Math.max(1, sectionEls.length),
      }
    })
  }

  /** Position in stage space, 0..STAGES. */
  function progressNow() {
    if (!metrics.length) {
      const span = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      return clamp01(window.scrollY / span) * STAGES
    }
    // The anchor sits above the middle of the viewport: a scene should commit to
    // a section slightly before that section is centred, or every transition
    // reads as late.
    const anchor = window.scrollY + window.innerHeight * 0.42
    if (anchor <= metrics[0].top) return metrics[0].stage
    for (let i = 0; i < metrics.length; i++) {
      const m = metrics[i]
      const isLast = i === metrics.length - 1
      if (anchor < m.top + m.height || isLast) {
        const f = clamp01((anchor - m.top) / m.height)
        const next = isLast ? STAGES : metrics[i + 1].stage
        return m.stage + (next - m.stage) * f
      }
    }
    return STAGES
  }

  collectSections()

  /* 8. Input. */
  let ptrX = 0
  let ptrY = 0
  let ptrDX = 0
  let ptrDY = 0
  let selected = null
  let hovered = null
  let lastViewProj = null

  function select(id) {
    if (id === selected) return
    selected = id
    scene.selected = id
    root.dataset.system = id || ""
    document.dispatchEvent(new CustomEvent("scene:select", {
      detail: {id, system: id ? SYSTEMS.find(s => s.id === id) || null : null},
    }))
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)")

  /* 9. The frame.

        `t` is the scene clock in seconds and is the ONLY clock any scene sees;
        `dt` is the real elapsed time, clamped so a tab that was throttled does
        not integrate a two-second step into the damping and snap the camera. */

  let p = progressNow()
  let camAz = trackAt(CAM_AZ, p)
  let camEl = trackAt(CAM_EL, p)
  let camRad = trackAt(CAM_RAD, p)
  let camTy = trackAt(CAM_TY, p)
  let camTx = trackAt(CAM_TX, p)
  let t = 0
  let stageIndex = Math.min(STAGES - 1, Math.floor(p))
  let stageChangedAt = -10
  let grainFrame = 0

  function render(dt, settle = false) {
    const targetP = progressNow()
    // The progress itself is damped, not only the camera: a trackpad flick
    // delivers a 400 px jump in one frame, and easing the parameter is what
    // turns that into a glide instead of a lurch.
    p = settle ? targetP : damp(p, targetP, 9, dt)
    scene.progress = p

    const nextStage = Math.min(STAGES - 1, Math.max(0, Math.floor(p)))
    if (nextStage !== stageIndex) {
      stageIndex = nextStage
      stageChangedAt = t
      scene.stage = STAGE_NAMES[stageIndex]
      document.dispatchEvent(new CustomEvent("scene:stage", {
        detail: {index: stageIndex, name: STAGE_NAMES[stageIndex]},
      }))
    }

    t += dt

    /* Pointer parallax — damped hard, and small. Anything larger than this on a
       scroll-driven camera fights the scroll for control of the frame. */
    ptrDX = settle ? 0 : damp(ptrDX, ptrX, 3.2, dt)
    ptrDY = settle ? 0 : damp(ptrDY, ptrY, 3.2, dt)

    // A slow idle drift so a stationary reader is never looking at a still.
    const drift = settle ? 0 : Math.sin(t * 0.07) * 0.03

    /* `perspective` fixes the VERTICAL field of view, so a portrait viewport
       shows proportionally less of the world horizontally — on a 390x844 phone
       the systems camera framed for 16:9 cropped three of the five bodies off
       the sides, which turns "five systems" into a picture of two. Backing the
       camera off by the reciprocal of the aspect is the exact fit; the 0.8
       exponent softens it, because a literal fit on a tall screen parks
       everything in a small central band, and the cap stops a freak viewport
       from pushing the camera into the far plane. CONTRIBUTION CITY is 53 units
       long and still crops here — a 53:7 slab cannot be shown whole at 0.46
       aspect without becoming a hairline, and a cropped year reads fine. */
    const fit = clamp(Math.pow(1 / Math.min(1, vw / vh), 0.8), 1, 2.1)

    const azT = trackAt(CAM_AZ, p) + ptrDX * 0.10 + drift
    const elT = clamp(trackAt(CAM_EL, p) + ptrDY * 0.06, 0.06, 1.45)
    const radT = trackAt(CAM_RAD, p) * fit * (1 - ptrDY * 0.012)
    const tyT = trackAt(CAM_TY, p)
    const txT = trackAt(CAM_TX, p)

    if (settle) {
      camAz = azT
      camEl = elT
      camRad = radT
      camTy = tyT
      camTx = txT
    } else {
      camAz = damp(camAz, azT, 6, dt)
      camEl = damp(camEl, elT, 6, dt)
      camRad = damp(camRad, radT, 5, dt)
      camTy = damp(camTy, tyT, 5, dt)
      camTx = damp(camTx, txT, 5, dt)
    }

    const target = [camTx, camTy, 0]
    const eye = Mat4.orbitEye(camAz, camEl, camRad, target)
    const viewProj = Mat4.multiply(
      Mat4.perspective(FOV, vw / vh, 0.5, 320),
      Mat4.lookAt(eye, target, [0, 1, 0]),
    )
    lastViewProj = viewProj

    /* Hero-loop parameters. Periodic in LOOP so the rings and the twinkle never
       develop a seam, exactly as the baked hero does. */
    const u = (t / LOOP) % 1
    const morph = trackAt(CORE_MORPH, p)
    const params = {
      u,
      rotation: u * TAU,
      morph,
      glow: 0.25 + 0.75 * morph,
      ringPhases: [u * TAU, u * TAU * 2, u * TAU * 3],
    }

    /* The billboarded core's screen frame. worldPx is tied to the smaller
       viewport axis so the structure keeps its proportion on a phone held
       upright as well as on an ultrawide. */
    const wide = cssW / cssH >= 1.3
    const zoom = trackAt(CORE_ZOOM, p)
    const worldPx = clamp(0.19 * Math.min(cssW, cssH), 84, 250) * zoom
    const cx = (wide ? trackAt(CORE_X, p) : 0) + ptrDX * 0.03
    const cy = trackAt(CORE_Y, p) + ptrDY * 0.025
    const view2d = {
      w: vw,
      h: vh,
      dpr,
      scale: [(worldPx * dpr) / (vw / 2), (worldPx * dpr) / (vh / 2)],
      center: [cx, cy],
      // gl_FragCoord's origin is bottom-left, so the halo centre is measured
      // from the bottom.
      corePx: [(cx * 0.5 + 0.5) * vw, (cy * 0.5 + 0.5) * vh],
      camZ: CORE_CAM_Z,
      // Fewer particles have to cover the same volume, so each one grows. The
      // square root keeps the total lit area roughly constant across tiers
      // instead of leaving the low tier looking like a thin sprinkle.
      pointBase: 1.9 * dpr * Math.sqrt(worldPx / 130) * (1 + 0.5 * (1 - count / geo.COUNT)),
    }

    const aCore = trackAt(A_CORE, p)
    const aRings = trackAt(A_RINGS, p)
    const aCity = trackAt(A_CITY, p)
    const aOrbit = trackAt(A_ORBIT, p)
    const rise = trackAt(CITY_RISE, p)

    // Halo tint: full phosphor everywhere except across the languages transit.
    // The window is tight — it opens as the city starts to recede and is shut
    // again before SYSTEMS ORBIT arrives, which has its own five colours and
    // does not want a blue wash behind them.
    const langMix = smooth(1.7, 2.4, p) * (1 - smooth(2.7, 3.15, p))
    for (let i = 0; i < 3; i++)
      bgPal.bgGlow[i] = haloBase[i] + (langRgb[i] - haloBase[i]) * langMix * 0.55

    corePal.alpha = baseAlpha * aCore
    ringPal.alpha = baseAlpha * aRings

    /* ── Draw ─────────────────────────────────────────────────────────────── */
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fb)
    gl.viewport(0, 0, vw, vh)
    gl.depthMask(true)
    gl.clearColor(0, 0, 0, 1)
    gl.clearDepth(1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(false)

    backdrop.draw(view2d, params)

    if (aCity > 0.004) {
      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LEQUAL)
      gl.depthMask(true)
      // The box geometry in city.mjs is wound clockwise as seen from outside.
      gl.enable(gl.CULL_FACE)
      gl.frontFace(gl.CW)
      gl.cullFace(gl.BACK)
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.FUNC_ADD)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      city.draw(viewProj, rise, t, aCity)
      gl.disable(gl.CULL_FACE)
      gl.disable(gl.DEPTH_TEST)
      gl.depthMask(false)
      // Restore the winding the fullscreen passes assume.
      gl.frontFace(gl.CCW)
    }

    // SYSTEMS ORBIT is a glow layer: depth-tested against nothing, so a body
    // behind a fading tower still reads. It sets its own blend function.
    orbit.draw(viewProj, t, aOrbit, selected)

    gl.enable(gl.BLEND)
    gl.blendEquation(gl.FUNC_ADD)
    if (palette.additive) gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    if (aRings > 0.004) rings.draw(view2d, params)
    if (aCore > 0.004) core.draw(view2d, params)
    gl.disable(gl.BLEND)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)

    /* ── Resolve ─────────────────────────────────────────────────────────── */
    if (crt) {
      // palette.decay is calibrated per 1/20 s (the hero renders at 20 fps).
      // Re-anchoring it to dt is what stops the phosphor trail from getting
      // shorter every time the frame rate goes up.
      const decay = palette.decay > 0 ? Math.pow(palette.decay, dt * 20) : 0
      const tex = crt.accumulate(sceneFbo.tex, decay)
      grainFrame = (grainFrame + 1) % 233280
      crt.composite(tex, {
        crt: palette.crt,
        bloom: palette.bloom * quality.post.bloom * trackAt(BLOOM_GAIN, p),
        barrel: palette.barrel * quality.post.barrel * 1.6,
        // A short brightness surge when a stage flips — a tube reacting to a
        // change of signal. Decays in under a second and never repeats.
        surge: settle ? 0 : Math.exp(-(t - stageChangedAt) * 4) * 0.22,
        time: t,
        fx: quality.post.fx,
        wobble: 0.0005 * quality.post.wobble,
        grainSeed: (grainFrame * 9301 + 49297) % 233280,
        grainAmp: palette.grain * quality.post.grain,
      })
    } else {
      blit(sceneFbo.tex, vw, vh)
    }
  }

  /* 10. Loop, or a single settled frame. */

  let raf = 0
  let running = false
  let last = 0
  let frames = 0
  let fpsAt = 0
  let onScreen = true

  function loop(now) {
    raf = requestAnimationFrame(loop)
    const dt = clamp((now - last) / 1000, 0.0005, 0.05)
    last = now
    render(dt)
    frames++
    if (now - fpsAt >= 500) {
      scene.fps = Math.round((frames * 1000) / (now - fpsAt))
      frames = 0
      fpsAt = now
    }
    if (!scene.ready) {
      scene.ready = true
      root.classList.add("scene-ready")
    }
  }

  function start() {
    if (running || reduced.matches) return
    running = true
    last = performance.now()
    fpsAt = last
    frames = 0
    raf = requestAnimationFrame(loop)
  }

  function stop() {
    if (!running) return
    running = false
    cancelAnimationFrame(raf)
    scene.fps = 0
  }

  function updateRunning() {
    if (document.hidden || !onScreen) stop()
    else start()
  }

  /** One frame, no motion, no loop. Used for prefers-reduced-motion. */
  function settleOnce() {
    stop()
    if (crt) crt.clear()
    // A fixed clock so the still is deterministic: the bodies are spread, the
    // core is formed, nothing is caught mid-transition.
    t = 7.5
    // Two passes — the first seeds the damped state, the second draws it. The
    // second is what reaches the screen; neither advances a clock.
    render(0.016, true)
    render(0.016, true)
    scene.ready = true
    scene.fps = 0
    root.classList.add("scene-ready", "scene-static")
  }

  /* 11. Listeners. */

  let resizeTimer = 0
  function onResize() {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      applySize()
      measure()
      if (reduced.matches) settleOnce()
    }, 120)
  }
  window.addEventListener("resize", onResize, {passive: true})
  window.addEventListener("orientationchange", onResize, {passive: true})

  // Late layout — webfonts, images, an expanded section — moves every section
  // boundary. Debounced through the same path so it costs one measure().
  let measureTimer = 0
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => {
      clearTimeout(measureTimer)
      measureTimer = setTimeout(measure, 150)
    }).observe(document.body)
  }
  window.addEventListener("load", () => {
    measure()
    if (reduced.matches) settleOnce()
  }, {once: true})

  /* Under reduced motion there is no rAF loop, so nothing re-projects the camera
     when the document moves: the still rendered at boot stays on screen for the
     whole page and four of the five sections are read against the intro's core.
     Re-settle instead — one settled frame per animation frame of scrolling, the
     scene clock frozen at 7.5 s, no drift and no pointer parallax. That is a new
     photograph per scroll position, not motion. */
  let settleQueued = 0
  window.addEventListener("scroll", () => {
    if (!reduced.matches || settleQueued) return
    settleQueued = requestAnimationFrame(() => {
      settleQueued = 0
      settleOnce()
    })
  }, {passive: true})

  document.addEventListener("visibilitychange", updateRunning)

  // A fixed, full-viewport canvas always intersects — until a stylesheet or a
  // `?plain=1` mode hides it, which is exactly the case this is here to catch.
  if (typeof IntersectionObserver === "function") {
    new IntersectionObserver(entries => {
      onScreen = entries[entries.length - 1].isIntersecting
      updateRunning()
    }, {threshold: 0}).observe(canvas)
  }

  window.addEventListener("pointermove", e => {
    ptrX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1
    ptrY = 1 - (e.clientY / Math.max(1, window.innerHeight)) * 2
    if (!lastViewProj || trackAt(A_ORBIT, p) < 0.35) {
      if (hovered) {
        hovered = null
        root.dataset.systemHover = ""
      }
      return
    }
    const id = orbit.pick(ptrX, ptrY, lastViewProj)
    if (id !== hovered) {
      hovered = id
      root.dataset.systemHover = id || ""
    }
  }, {passive: true})

  window.addEventListener("click", e => {
    if (!lastViewProj || trackAt(A_ORBIT, p) < 0.35) return
    // Never swallow a real interaction: the canvas is pointer-events:none and
    // this listener only reads.
    if (e.target instanceof Element && e.target.closest("a,button,input,select,textarea,[role=button]")) return
    const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1
    const ny = 1 - (e.clientY / Math.max(1, window.innerHeight)) * 2
    const id = orbit.pick(nx, ny, lastViewProj)
    select(id === selected ? null : id)
  }, {passive: true})

  document.addEventListener("scene:focus", e => select(e?.detail?.id ?? null))

  canvas.addEventListener("webglcontextlost", e => {
    e.preventDefault()
    stop()
    degrade("context-lost")
  })

  /* 12. Go.

        `scene:ready` is announced because this module is imported DYNAMICALLY by
        plain.mjs, while hud.mjs is a static <script type="module"> — so the HUD
        has already dispatched its initial `scene:focus` by the time the listener
        above exists, and the orbit would start with nothing selected while a
        card is visibly highlighted. Anything holding DOM-side state re-announces
        it here. */
  document.dispatchEvent(new CustomEvent("scene:ready", {
    detail: {tier: quality.tier, renderer: quality.renderer},
  }))

  scene.reducedMotion = reduced.matches
  if (reduced.matches) {
    settleOnce()
  } else {
    updateRunning()
  }
  // A change of the OS setting mid-session is a real thing on a laptop.
  reduced.addEventListener("change", () => {
    scene.reducedMotion = reduced.matches
    root.classList.toggle("scene-static", reduced.matches)
    if (reduced.matches) settleOnce()
    else updateRunning()
  })
}

/* ── Helpers that need no scene state ────────────────────────────────────── */

function ensureCanvas() {
  let c = document.querySelector("canvas[data-scene]") || document.getElementById("scene")
  if (!c) {
    c = document.createElement("canvas")
    c.id = "scene"
    c.dataset.scene = ""
    document.body.prepend(c)
  }
  c.setAttribute("aria-hidden", "true")
  // Only impose layout if the stylesheet has not already done it — an inline
  // style would otherwise outrank whatever index.html asked for.
  if (getComputedStyle(c).position !== "fixed") {
    Object.assign(c.style, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      display: "block",
      zIndex: "0",
      pointerEvents: "none",
    })
  }
  return c
}

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.json()
}

/** The no-CRT resolve path: one textured triangle, no persistence, no bloom.
 *  Written here rather than borrowed from CrtPost so the low tier never
 *  constructs the post-process at all — no programs, no two extra full-res
 *  framebuffers. */
function createBlit(gl, GL) {
  const prog = GL.createProgram(gl, `#version 300 es
layout(location=0) in vec2 a_pos;
void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }`, `#version 300 es
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_res;
out vec4 frag;
void main(){ frag = vec4(texture(u_tex, gl_FragCoord.xy / u_res).rgb, 1.0); }`)
  const vao = GL.createFullscreenVAO(gl)
  const U = GL.cacheUniforms(gl, prog, ["u_tex", "u_res"])
  return (tex, w, h) => {
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    gl.useProgram(prog)
    gl.bindVertexArray(vao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(U.u_tex, 0)
    gl.uniform2f(U.u_res, w, h)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindVertexArray(null)
  }
}

/* Function declarations above are hoisted, so this is the last line that runs
   and the only entry point. Every failure inside boot() — a missing module, an
   unavailable context, a 404 on the baked data, a shader that will not
   compile — lands here and turns into a readable static page. */
boot().catch(err => degrade(err?.message || "boot-failed", err))
