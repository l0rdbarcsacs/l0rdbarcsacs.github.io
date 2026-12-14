import {readFile, writeFile} from "node:fs/promises"
import {buildSystems, RIG, TIMELINE} from "../src/systems.mjs"

const name = "José Ignacio Concha Araya"
const site = "https://jose.cerberus.cl/"
const input = new URL("../data/portfolio.json", import.meta.url)
const htmlFile = new URL("../index.html", import.meta.url)
const moduleFile = new URL("../src/systems.mjs", import.meta.url)

const entities = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}
const html = text => text.replace(/[&<>"']/g, char => entities[char])

function replaceBlock(source, start, end, lines) {
  const open = `${start}\n`
  const close = `\n${end}`
  const from = source.indexOf(open)
  const to = source.indexOf(close, from + open.length)
  if (from < 0 || to < 0 || source.indexOf(open, from + open.length) !== -1 ||
      source.indexOf(close, to + close.length) !== -1) {
    throw new Error(`Expected one complete generated block: ${start}`)
  }
  return source.slice(0, from + open.length) + lines.join("\n") + source.slice(to)
}

function replaceHTML(source, block, indent, lines) {
  const pad = " ".repeat(indent)
  return replaceBlock(source, `${pad}<!-- sync:${block}:start -->`, `${pad}<!-- sync:${block}:end -->`,
    lines.map(line => pad + line))
}

const [raw, index, moduleSource] = await Promise.all(
  [input, htmlFile, moduleFile].map(file => readFile(file, "utf8")),
)
const profile = JSON.parse(raw)
const {headline, about, roles, reviewedAt, metrics, baselines} = profile
const cases = Object.fromEntries(profile.cases.map(({id, title, href}) => [id, {
  id, title, href: new URL(href, site).href,
}]))
const systems = buildSystems({metrics, baselines, cases})

const title = html(`${name} — ${headline}`)
const description = html(`${headline}. ${about}`)
const highlights = [
  ["Concurrent BI sessions", metrics.bi, `Median latency, down from ${baselines.bi} with Polars`],
  ["Production agents", metrics.agents, "Across my career"],
  ["Forecasting data", metrics.rows, "BigQuery rows for footfall forecasting"],
  ["Mallplaza network", metrics.malls, "Shopping centers across Chile, Peru and Colombia"],
]

let page = replaceHTML(index, "metadata", 0, [
  `<title>${title}</title>`,
  `<meta name="description" content="${description}">`,
  `<meta property="og:title" content="${title}">`,
  `<meta property="og:description" content="${description}">`,
])
page = replaceHTML(page, "profile", 6, [
  `<p class="role">${html(headline)} <span class="sep" aria-hidden="true">·</span> Santiago, Chile</p>`,
  `<p class="lede">${html(about)}</p>`,
  '<ul class="current-roles" aria-label="Current roles" role="list">',
  ...roles.map(role => `  <li>${html(role)}</li>`),
  "</ul>",
])
page = replaceHTML(page, "highlights", 6, [
  '<dl class="ledger profile-ledger" aria-label="Selected career and project figures">',
  ...highlights.map(([label, value, context]) => `  <div><dt>${html(label)}</dt><dd>${html(value)}<small>${html(context)}</small></dd></div>`),
  "</dl>",
  `<p class="note">Profile reviewed <time datetime="${html(reviewedAt)}">${html(reviewedAt)}</time>.</p>`,
])
page = replaceHTML(page, "cases", 8, systems.flatMap(system => [
  "<li>",
  `  <h3 class="sysdet__name">${html(system.name)}</h3>`,
  `  <p class="sysdet__summary">${html(system.summary)}</p>`,
  '  <dl class="sysdet__metrics">',
  ...system.metrics.map(([label, value]) => `    <div><dt>${html(label)}</dt><dd>${html(value)}</dd></div>`),
  "  </dl>",
  `  <a class="sysdet__case" href="${html(system.caseStudy.href)}">Case study: ${html(system.caseStudy.title)}</a>`,
  "</li>",
]))
page = replaceHTML(page, "rig", 12, RIG.map(({node, spec, role}) =>
  `<tr><th scope="row">${html(node)}</th><td>${html(spec)}</td><td>${html(role)}</td></tr>`,
))
page = replaceHTML(page, "timeline", 8, TIMELINE.map(({year, label, org}) =>
  `<li><span class="timeline__year">${html(year)}</span><span><span class="timeline__label">${html(label)}</span><span class="timeline__org">${html(org)}</span></span></li>`,
))

const {bi, rows, wape, alerts} = metrics
const editorial = {
  metrics: {bi, rows, wape, alerts},
  baselines: {bi: baselines.bi, alerts: baselines.alerts},
  cases: Object.fromEntries(systems.map(({caseStudy: {id, title, href}}) => [id, {title, href}])),
}
const moduleOutput = replaceBlock(moduleSource, "// sync:portfolio:start", "// sync:portfolio:end", [
  `const editorial = ${JSON.stringify(editorial, null, 2)}`,
])

if (page !== index) await writeFile(htmlFile, page)
if (moduleOutput !== moduleSource) await writeFile(moduleFile, moduleOutput)
