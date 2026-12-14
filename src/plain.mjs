/* plain.mjs — decides whether this page runs the WebGL scene or is just a
   document, and owns the visible switch between the two.

   The cheap half of the decision (URL parameter, stored choice, reduced motion)
   already ran as an inline script in <head>, because a module script executes
   after parsing and would let a canvas paint before we could take it away. This
   file owns the expensive half — actually asking for a WebGL2 context — and may
   downgrade to plain afterwards.

   Precedence, highest first:
     1. ?plain=1 / ?plain=0        an explicit request in this URL
     2. localStorage               an explicit request from a previous visit
     3. prefers-reduced-motion     a system-level request
     4. WebGL2 availability        a hard capability floor, can only downgrade

   (2) sitting above (3) is deliberate. Reduced motion picks the default, but a
   reader who has explicitly asked for the scene has overridden the default on
   purpose, and silently ignoring them would make the switch a lie. Nothing on
   the page requires the scene: every figure is in the markup either way.

   The scene module is imported dynamically and its failure is not the reader's
   problem. If src/main.mjs throws, the canvas is removed and the document
   carries on, because the document was always the deliverable. */

const KEY = "cerberus:mode"
const root = document.documentElement

/** @returns {boolean} true if this browser can give us the context the scene needs. */
function hasWebGL2() {
  try {
    const probe = document.createElement("canvas")
    const gl = probe.getContext("webgl2")
    if (!gl)
      return false
    // Release it immediately: probing must not hold a context slot open on
    // machines where those are scarce.
    gl.getExtension("WEBGL_lose_context")?.loseContext()
    return true
  } catch {
    return false
  }
}

function readParam() {
  const q = new URL(location.href).searchParams.get("plain")
  return q === "1" ? "plain" : q === "0" ? "full" : null
}

function readStored() {
  try {
    const v = localStorage.getItem(KEY)
    return v === "plain" || v === "full" ? v : null
  } catch {
    return null
  }
}

function store(mode) {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    /* Private mode, or storage disabled. The URL parameter still carries the
       choice through the navigation; only persistence is lost. */
  }
}

const explicit = readParam() ?? readStored()
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches

let mode = explicit ?? (reduced ? "plain" : "full")
let reason =
  explicit ? "your choice" :
  reduced ? "reduced motion" : "webgl"

if (mode === "full" && !hasWebGL2()) {
  mode = "plain"
  reason = "no webgl2"
}

root.dataset.mode = mode

// An explicit choice in the URL is what a fresh visitor's link looks like after
// they use the switch, so record it as the standing preference.
if (readParam())
  store(mode)

const canvas = document.getElementById("scene")
if (mode === "plain")
  canvas?.remove()

/* The mode switch is only available with scripting. Keep it a regular link
   so a reload preserves the current chapter, including a direct deep link. */
const toggle = document.getElementById("mode-toggle")
const label = document.getElementById("mode-toggle-label")
if (toggle && label) {
  const next = mode === "plain" ? "full" : "plain"
  const url = new URL(location.href)
  url.searchParams.set("plain", next === "plain" ? "1" : "0")
  const updateHref = () => { toggle.href = `${url.pathname}${url.search}${location.hash}` }
  updateHref()
  window.addEventListener("hashchange", updateHref)
  label.textContent = next === "plain" ? "Plain text" : "Full graphics"
  toggle.addEventListener("click", () => store(next))
  toggle.hidden = false
}

/* Read by hud.mjs for the header telemetry line, and by anything else that
   wants to know what happened without re-deriving it. */
window.__plain = {mode, reason}

if (mode === "full") {
  import("./main.mjs").catch(err => {
    // The scene is the one part of this page that is allowed to fail quietly.
    console.error("scene: failed to start, continuing as a document", err)
    root.dataset.mode = "plain"
    document.getElementById("scene")?.remove()
    window.__plain = {mode: "plain", reason: "scene error"}
    document.dispatchEvent(new CustomEvent("scene:failed", {detail: {error: String(err)}}))
  })
}
