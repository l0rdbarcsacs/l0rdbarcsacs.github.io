/* hud.mjs — everything on this page that is made of text.

   The scene is optional; this is not. Every figure the page states is read from
   the same JSON the renderer reads, at runtime, so the document and the geometry
   can never disagree — and so a stale deploy is visible as a stale timestamp
   rather than as a number quietly rotting inside the markup.

   Nothing here is hard-coded from a screenshot of the API. Where the data cannot
   support a claim, the copy says so instead of rounding the claim into existence.

   Events dispatched on `document`, for the renderer to subscribe to:
     system:select   {id, index, system}   a system card was chosen
     section:enter   {id, index}           a section reached the middle of the viewport
     hud:ready       {contributions, languages, meta}
*/

import {SYSTEMS, RIG, TIMELINE} from "./systems.mjs"

const $ = sel => document.querySelector(sel)
const root = document.documentElement

/* ── DOM helpers ───────────────────────────────────────────────────────────
   Built as nodes rather than as innerHTML: the language names, repository
   figures and timestamps all originate in an API response, and a template
   literal is the wrong place to find that out. */

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined)
      continue
    if (k === "class") node.className = v
    else if (k === "text") node.textContent = v
    else if (k === "style") node.setAttribute("style", v)
    else if (k.startsWith("on")) node.addEventListener(k.slice(2).toLowerCase(), v)
    else if (k in node && k !== "list") node[k] = v
    else node.setAttribute(k, v)
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)))
  }
  return node
}

const clear = node => { while (node.firstChild) node.removeChild(node.firstChild) }

/* ── Formatting ────────────────────────────────────────────────────────────── */

const nf = new Intl.NumberFormat("en-US")
const num = n => nf.format(n)

/** SI, decimal — these are file sizes reported by GitHub in bytes, not blocks. */
function bytes(n) {
  const units = ["B", "kB", "MB", "GB"]
  let v = n, i = 0
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

/** Precision follows magnitude: 0.006% is a real answer, 0.0% is a shrug. */
function percent(share) {
  const v = share * 100
  const digits = v >= 10 ? 1 : v >= 1 ? 2 : 3
  return `${v.toFixed(digits)}%`
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** ISO date strings are parsed by hand: `new Date("2025-07-27")` is UTC midnight
    and renders as the 26th for anyone west of Greenwich, this account included. */
function parts(iso) {
  const [y, m, d] = iso.split("-").map(Number)
  return {y, m, d}
}
const monthKey = iso => iso.slice(0, 7)
const monthLabel = key => {
  const [y, m] = key.split("-").map(Number)
  return `${MONTHS[m - 1]} ${y}`
}
const dayLabel = iso => {
  const {y, m, d} = parts(iso)
  return `${MONTHS[m - 1]} ${d}, ${y}`
}

/* ── Failure surface ───────────────────────────────────────────────────────── */

function fail(message) {
  const box = $("#fail")
  if (!box) return
  box.textContent = message
  box.hidden = false
}

async function getJSON(path) {
  const res = await fetch(path, {cache: "no-cache"})
  if (!res.ok)
    throw new Error(`${path} — HTTP ${res.status}`)
  return res.json()
}

/* ── 02 · Contribution city ────────────────────────────────────────────────── */

/** The public/private split, derived only from fields that actually exist.

    contributions.json currently carries GitHub's `restrictedContributionsCount`
    as `private` — activity in repositories the query may count but may not
    attribute. That is NOT the same quantity as "commits made in private
    repositories": work in private repositories the token *can* read is itemised
    into `commits` and `pullRequests` like any other, and nothing in the file
    separates those two populations again.

    So: if the baker ever emits an explicit public figure, print the exact split.
    Until then, print what the file supports and name the gap. Inventing the
    other number would be the one dishonest thing on a page whose entire argument
    is that the numbers are real. */
function splitOf(c) {
  const authored = c.commits + c.pullRequests
  const explicitPublic =
    Number.isFinite(c.publicCommits) && Number.isFinite(c.publicPullRequests)
      ? c.publicCommits + c.publicPullRequests
      : Number.isFinite(c.public) ? c.public : null

  if (explicitPublic === null)
    return {authored, known: false}

  const priv = Math.max(0, authored - explicitPublic)
  return {
    authored,
    known: true,
    public: explicitPublic,
    private: priv,
    share: authored > 0 ? priv / authored : 0,
    repos: Number.isFinite(c.privateRepos) ? c.privateRepos : null,
  }
}

function honestyCopy(c, first, last) {
  const s = splitOf(c)
  const p = el("p", {class: "prose", id: "city-honesty"})

  if (s.known) {
    p.append(
      el("strong", {text: `${percent(s.share)} of my commits and pull requests land in private repositories`}),
      ` — ${num(s.private)} against ${num(s.public)} public`,
      s.repos ? `, across ${num(s.repos)} closed repositories` : "",
      ". Every box in the model above includes that private work in aggregate. ",
      "The code stays closed; the volume does not.",
    )
    return p
  }

  p.append(
    "Read it knowing what it counts. The calendar is baked by an authenticated query that " +
    "can see private repositories, so private work is inside every figure on this page — as " +
    "a number, never as a name. ",
    el("strong", {text: `${num(c.total)} contributions`}),
    ` between ${dayLabel(first)} and ${dayLabel(last)}: `,
    `${num(c.commits)} commits, ${num(c.pullRequests)} pull requests, ${num(c.issues)} issues. `,
    `${num(c.private)} of them are marked restricted, which is GitHub's word for activity it `,
    "will count but will not attribute. What the file does ",
    el("em", {text: "not"}),
    ` carry is a public-versus-private breakdown of the other ${num(c.total - c.private)}, ` +
    "so this page does not print one. The short version it does support: the public surface " +
    "of this account is a rounding error against the private one, and the geometry above is " +
    "the only place most of that work is visible at all.",
  )
  return p
}

function renderCity(c) {
  const days = c.days
  const first = days[0].date
  const last = days.at(-1).date
  const active = days.filter(d => d.count > 0)
  const peak = days.reduce((a, b) => (b.count > a.count ? b : a), days[0])

  $("#city-honesty").replaceWith(honestyCopy(c, first, last))

  const cell = (term, value, sub) =>
    el("div", {}, el("dt", {text: term}), el("dd", {}, value, sub ? el("small", {text: sub}) : null))

  const ledger = $("#city-ledger")
  clear(ledger)
  ledger.append(
    cell("Contributions", num(c.total), `${dayLabel(first)} — ${dayLabel(last)}`),
    cell("Commits", num(c.commits), "authored, all repositories"),
    cell("Pull requests", num(c.pullRequests), "opened"),
    cell("Restricted", num(c.private), "counted, never attributed"),
    cell("Active days", num(active.length), `of ${num(days.length)} · ${percent(active.length / days.length)}`),
    cell("Busiest day", num(peak.count), dayLabel(peak.date)),
  )

  // Monthly roll-up. The window is a rolling year, so its first and last buckets
  // are partial by construction and are labelled as such rather than left to
  // look like a collapse in output.
  const buckets = new Map()
  for (const d of days) {
    const k = monthKey(d.date)
    const b = buckets.get(k) ?? {total: 0, active: 0, peak: 0}
    b.total += d.count
    if (d.count > 0) b.active++
    if (d.count > b.peak) b.peak = d.count
    buckets.set(k, b)
  }

  const keys = [...buckets.keys()]
  const body = $("#city-months tbody")
  clear(body)
  for (const [i, k] of keys.entries()) {
    const b = buckets.get(k)
    const partial = i === 0 || i === keys.length - 1
    body.append(el("tr", {},
      el("th", {scope: "row"}, monthLabel(k), partial ? el("small", {class: "u-part", text: " partial"}) : null),
      el("td", {class: "num", text: num(b.total)}),
      el("td", {class: "num", text: num(b.active)}),
      el("td", {class: "num", text: num(b.peak)}),
    ))
  }
}

/* ── 03 · Languages ────────────────────────────────────────────────────────── */

function renderLanguages(data) {
  const langs = data.languages
  const top = langs[0]

  $("#lang-intro").replaceWith(el("p", {class: "prose", id: "lang-intro"},
    `${langs.length} languages across ${num(data.repoCount)} non-fork repositories I own, `,
    `public and private, ${bytes(data.total)} of source in total. `,
    top ? `${top.name} holds ${percent(top.share)} of it — ` : "",
    top ? `which is the single most useful thing to know before reading anything else here, ` : "",
    top ? `and the reason the bars below are not linear.` : "",
  ))

  // Log axis. The floor is half the smallest language so the smallest bar is
  // short but never zero-width — a language with a thousand bytes in it is still
  // a language that was written.
  const maxB = Math.max(...langs.map(l => l.bytes))
  const minB = Math.min(...langs.map(l => l.bytes))
  const lo = Math.log10(Math.max(1, minB / 2))
  const hi = Math.log10(maxB)
  const span = Math.max(hi - lo, 0.0001)
  const width = b => `${(((Math.log10(b) - lo) / span) * 100).toFixed(2)}%`

  const bars = $("#lang-bars")
  clear(bars)
  for (const l of langs) {
    bars.append(el("div", {class: "bar", style: `--tick:${(100 / span).toFixed(3)}%`},
      el("span", {class: "bar__name", text: l.name}),
      el("div", {class: "bar__track"},
        el("div", {class: "bar__fill", style: `width:${width(l.bytes)};background:${l.color || "var(--acc-dim)"}`}),
      ),
      el("span", {class: "bar__meta", text: `${bytes(l.bytes)} · ${l.repos} repo${l.repos === 1 ? "" : "s"}`}),
    ))
  }
  bars.append(el("div", {class: "bars__axis"},
    el("span", {text: bytes(10 ** lo)}),
    el("span", {text: "log scale · one tick per decade"}),
    el("span", {text: bytes(maxB)}),
  ))

  const body = $("#lang-table tbody")
  clear(body)
  for (const l of langs) {
    body.append(el("tr", {},
      el("th", {scope: "row"},
        el("span", {class: "lang-swatch", "aria-hidden": "true", style: `background:${l.color || "currentColor"}`}),
        l.name,
      ),
      el("td", {class: "num", text: num(l.bytes)}),
      el("td", {class: "num", text: percent(l.share)}),
      el("td", {class: "num", text: num(l.repos)}),
    ))
  }
}

/* ── 04 · Systems ──────────────────────────────────────────────────────────── */

function renderSystems() {
  const list = $("#sys-tabs")
  const panel = $("#sys-panel")
  clear(list)

  const tabs = SYSTEMS.map((s, i) => el("button", {
    type: "button",
    class: "sysbtn",
    role: "tab",
    id: `tab-${s.id}`,
    "aria-controls": "sys-panel",
    "aria-selected": "false",
    tabIndex: -1,
    "data-index": String(i),
  },
    el("span", {class: "sysbtn__idx", text: `S-0${i + 1}`}),
    el("span", {class: "sysbtn__name", text: s.name}),
    el("span", {class: "sysbtn__kind", text: s.kind}),
  ))
  list.append(...tabs)

  let current = -1
  let syncing = false

  function select(index, {focus = false, echo = true} = {}) {
    if (index === current && focus === false) return
    current = index
    const s = SYSTEMS[index]

    for (const [i, t] of tabs.entries()) {
      const on = i === index
      t.setAttribute("aria-selected", String(on))
      t.tabIndex = on ? 0 : -1
      t.style.setProperty("--hue", SYSTEMS[i].hue)
    }
    if (focus) tabs[index].focus()

    panel.setAttribute("aria-labelledby", `tab-${s.id}`)
    panel.style.setProperty("--hue", s.hue)
    clear(panel)
    panel.append(
      el("h3", {class: "sysdet__name", text: s.name}),
      el("p", {class: "sysdet__kind", text: s.kind}),
      el("p", {class: "sysdet__summary", text: s.summary}),
      el("dl", {class: "sysdet__metrics"},
        // Each pair is boxed so the label stays above its own value. A bare
        // dt/dd sequence in an auto-fit grid puts them in adjacent columns and
        // silently re-pairs every label with the wrong number.
        s.metrics.map(([k, v]) => el("div", {}, el("dt", {text: k}), el("dd", {text: v}))),
      ),
      el("p", {class: "sysdet__stacklabel", id: `stack-${s.id}`, text: "Stack"}),
      el("ul", {class: "stack", role: "list", "aria-labelledby": `stack-${s.id}`},
        s.stack.map(t => el("li", {text: t})),
      ),
    )

    document.dispatchEvent(new CustomEvent("system:select", {
      detail: {id: s.id, index, system: s},
    }))
    // src/main.mjs listens on `scene:focus` and answers on `scene:select`, so the
    // two halves are bound both ways: picking a card moves the node in the scene,
    // and picking the node in the scene moves the card. `echo` breaks the loop.
    if (echo && !syncing)
      document.dispatchEvent(new CustomEvent("scene:focus", {detail: {id: s.id}}))
  }

  document.addEventListener("scene:select", e => {
    const id = e?.detail?.id
    const i = SYSTEMS.findIndex(s => s.id === id)
    if (i < 0 || i === current) return
    syncing = true
    select(i, {echo: false})
    syncing = false
  })

  list.addEventListener("click", e => {
    const btn = e.target.closest(".sysbtn")
    if (btn) select(Number(btn.dataset.index), {focus: true})
  })

  // Roving tabindex. Both axes are wired: the list is vertical on a wide screen
  // and the reader has no way to know that, so left/right must work too.
  list.addEventListener("keydown", e => {
    const n = tabs.length
    let next = null
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = (current + 1) % n
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = (current - 1 + n) % n
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = n - 1
    if (next === null) return
    e.preventDefault()
    select(next, {focus: true})
  })

  // src/main.mjs is imported dynamically by src/plain.mjs, so it registers its
  // `scene:focus` listener AFTER this module has run — the initial selection
  // below is dispatched into a void and the orbit starts with no node selected
  // while S-01 is visibly highlighted here. main.mjs announces itself when it is
  // live; re-send whatever is selected by then.
  document.addEventListener("scene:ready", () => {
    if (current >= 0)
      document.dispatchEvent(new CustomEvent("scene:focus", {detail: {id: SYSTEMS[current].id}}))
  }, {once: true})

  select(0)
  return select
}

/* ── 05 · Rig ──────────────────────────────────────────────────────────────── */

function renderRig() {
  const body = $("#rig-table tbody")
  clear(body)
  for (const r of RIG) {
    body.append(el("tr", {},
      el("th", {scope: "row", text: r.node}),
      el("td", {text: r.spec}),
      el("td", {text: r.role}),
    ))
  }

  const line = $("#timeline")
  clear(line)
  for (const t of TIMELINE) {
    line.append(el("li", {},
      el("span", {class: "timeline__year", text: t.year}),
      el("span", {},
        el("span", {class: "timeline__label", text: t.label}),
        el("span", {class: "timeline__org", text: t.org}),
      ),
    ))
  }
}

/* ── Footer ────────────────────────────────────────────────────────────────── */

function renderFooter(meta) {
  const when = new Date(meta.generatedAt)
  const stamp = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/Santiago",
  }).format(when)

  const hours = Math.max(0, Math.round((Date.now() - when.getTime()) / 3.6e6))
  const age = hours < 1 ? "under an hour ago"
    : hours < 48 ? `${hours} hour${hours === 1 ? "" : "s"} ago`
    : `${Math.round(hours / 24)} days ago`

  const gen = $("#foot-gen")
  clear(gen)
  gen.append(
    "Data baked ",
    el("time", {dateTime: meta.generatedAt, text: stamp}),
    el("span", {text: `America/Santiago · ${age} · account ${meta.login}`}),
    el("span", {text:
      "Rebaked daily by the deploy workflow. These figures are as fresh as the last " +
      "deploy and never pretend to be live — a stale build shows up above as a stale date."}),
  )
}

/* ── Navigation state ──────────────────────────────────────────────────────── */

function wireScrollspy() {
  const ids = ["intro", "city", "languages", "systems", "rig"]
  const links = new Map(ids.map(id => [id, document.querySelector(`[data-nav="${id}"]`)]))
  const ticks = new Map(ids.map(id => [id, document.querySelector(`[data-rail="${id}"]`)]))
  let active = null

  const mark = id => {
    if (id === active) return
    active = id
    for (const [key, a] of links) {
      if (!a) continue
      if (key === id) a.setAttribute("aria-current", "true")
      else a.removeAttribute("aria-current")
    }
    for (const [key, t] of ticks) {
      if (!t) continue
      if (key === id) t.setAttribute("data-active", "")
      else t.removeAttribute("data-active")
    }
    document.dispatchEvent(new CustomEvent("section:enter", {detail: {id, index: ids.indexOf(id)}}))
  }

  if (!("IntersectionObserver" in window)) {
    mark("intro")
    return
  }

  const io = new IntersectionObserver(entries => {
    // Whichever qualifying section is nearest the middle of the viewport wins;
    // taking the last entry in the callback picks arbitrarily when two cross at
    // once, which shows up as the rail flickering on a fast scroll.
    const mid = window.innerHeight / 2
    let best = null, bestD = Infinity
    for (const s of ids.map(i => document.getElementById(i))) {
      if (!s) continue
      const r = s.getBoundingClientRect()
      if (r.bottom < 0 || r.top > window.innerHeight) continue
      const d = Math.abs(r.top + r.height / 2 - mid)
      if (d < bestD) { bestD = d; best = s.id }
    }
    if (best) mark(best)
    void entries
  }, {rootMargin: "-40% 0px -40% 0px", threshold: [0, 0.01, 0.5, 1]})

  for (const id of ids) {
    const node = document.getElementById(id)
    if (node) io.observe(node)
  }
  mark("intro")
}

/* ── Header telemetry ──────────────────────────────────────────────────────── */

function wireTelemetry() {
  const out = $("#telemetry")
  if (!out) return

  if (root.dataset.mode !== "full") {
    const reason = window.__plain?.reason ?? "plain"
    out.textContent = `Plain · ${reason}`
    return
  }

  // src/main.mjs marks a degraded start by putting `no-webgl` on <html> rather
  // than by throwing, so the readout has to watch for it as well as for a
  // failed import.
  const degraded = () => root.classList.contains("no-webgl")

  let last = 0
  const tick = now => {
    if (now - last > 400) {
      last = now
      const s = window.__scene
      out.textContent = degraded() ? "Plain · no webgl"
        : !s ? "GL · boot"
        : s.ready === false ? `GL · ${s.tier ?? "init"}`
        : `GL · ${s.tier ?? "ok"} · ${Math.round(s.fps ?? 0)} fps`
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)

  document.addEventListener("scene:failed", () => { out.textContent = "Plain · scene error" }, {once: true})
}

/* ── Boot ──────────────────────────────────────────────────────────────────── */

renderSystems()
renderRig()
wireScrollspy()
wireTelemetry()

try {
  const [contributions, languages, meta] = await Promise.all([
    getJSON("data/contributions.json"),
    getJSON("data/languages.json"),
    getJSON("data/meta.json"),
  ])

  renderCity(contributions)
  renderLanguages(languages)
  renderFooter(meta)

  document.dispatchEvent(new CustomEvent("hud:ready", {detail: {contributions, languages, meta}}))
} catch (err) {
  console.error("hud: data load failed", err)
  fail(`Could not load the baked data (${err.message}). The figures below are missing, not zero — ` +
       `open data/contributions.json directly to check.`)
}
