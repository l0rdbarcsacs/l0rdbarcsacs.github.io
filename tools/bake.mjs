#!/usr/bin/env node
/* Bakes every figure the site displays into static JSON at build time.

   The site is a plain static page on GitHub Pages: no server, no runtime token,
   no client-side API calls. That is deliberate. A token cannot be shipped to a
   browser, and the contribution data that makes this account interesting is
   private — it only exists behind an authenticated query. So CI runs this with a
   PAT, writes JSON next to the page, and the page fetches its own files.

   Consequence worth knowing: the data is as fresh as the last deploy, and the
   deploy runs daily. `generatedAt` is rendered on the page so a stale build is
   visible rather than silently pretending to be live.

   Usage: GITHUB_TOKEN=... node tools/bake.mjs */

import {writeFileSync, mkdirSync} from "node:fs"
import {fileURLToPath} from "node:url"

const LOGIN = "l0rdbarcsacs"
const GRAPHQL = "https://api.github.com/graphql"
const OUT = fileURLToPath(new URL("../data/", import.meta.url))

const token = process.env.METRICS_TOKEN ?? process.env.GITHUB_TOKEN
if (!token)
  throw new Error("bake: GITHUB_TOKEN is required")

async function gql(query, variables = {}) {
  const res = await fetch(GRAPHQL, {
    method: "POST",
    headers: {authorization: `bearer ${token}`, "content-type": "application/json"},
    body: JSON.stringify({query, variables}),
  })
  if (!res.ok)
    throw new Error(`bake: GitHub API ${res.status}`)
  const {data, errors} = await res.json()
  if (errors)
    throw new Error(`bake: ${JSON.stringify(errors)}`)
  return data
}

const LEVELS = {NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4}

async function contributions() {
  const d = await gql(`query($login:String!){
    user(login:$login){
      contributionsCollection{
        restrictedContributionsCount
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar{
          totalContributions
          weeks{ contributionDays{ date contributionCount contributionLevel } }
        }
      }
    }
  }`, {login: LOGIN})

  const c = d.user.contributionsCollection
  const cal = c.contributionCalendar
  return {
    total: cal.totalContributions,
    private: c.restrictedContributionsCount,
    commits: c.totalCommitContributions,
    pullRequests: c.totalPullRequestContributions,
    issues: c.totalIssueContributions,
    // Flat arrays: the city builder wants typed-array-friendly input, not objects.
    days: cal.weeks.flatMap((w, col) =>
      w.contributionDays.map((day, row) => ({
        col, row, date: day.date, count: day.contributionCount, level: LEVELS[day.contributionLevel] ?? 0,
      }))),
    weeks: cal.weeks.length,
  }
}

const NON_ENGINEERING = new Set([
  "HTML", "CSS", "SCSS", "Less", "Jupyter Notebook", "Dockerfile", "Makefile",
  "Batchfile", "Roff", "Procfile", "TSQL", "PLpgSQL", "Vim Script", "Nix",
])

async function languages() {
  // The exclusion list names private repositories, so it arrives as a secret and
  // is never written into this public repo. See packages/langpanel for why it
  // exists: one vendored repository contributed 15% of the chart for a language
  // its owner has never claimed.
  const cfg = process.env.PRIVACY_DENYLIST ? JSON.parse(process.env.PRIVACY_DENYLIST) : {}
  const skip = new Set((cfg.vendoredRepos ?? []).map(n => n.toLowerCase()))

  const nodes = []
  let cursor = null
  do {
    const d = await gql(`query($login:String!,$cursor:String){
      user(login:$login){
        repositories(first:100, after:$cursor, ownerAffiliations:OWNER, isFork:false){
          pageInfo{ hasNextPage endCursor }
          nodes{ name languages(first:20, orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name color } } } }
        }
      }
    }`, {login: LOGIN, cursor})
    const page = d.user.repositories
    nodes.push(...page.nodes)
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null
  } while (cursor)

  const totals = new Map()
  let repoCount = 0
  for (const repo of nodes) {
    if (skip.has(repo.name.toLowerCase()))
      continue
    repoCount++
    for (const {size, node} of repo.languages.edges) {
      if (NON_ENGINEERING.has(node.name))
        continue
      const prev = totals.get(node.name) ?? {bytes: 0, repos: 0, color: node.color}
      totals.set(node.name, {bytes: prev.bytes + size, repos: prev.repos + 1, color: node.color ?? prev.color})
    }
  }

  const ranked = [...totals.entries()]
    .map(([name, v]) => ({name, ...v}))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 12)
  const total = ranked.reduce((s, l) => s + l.bytes, 0)
  return {repoCount, total, languages: ranked.map(l => ({...l, share: l.bytes / total}))}
}

mkdirSync(OUT, {recursive: true})

const contrib = await contributions()
writeFileSync(`${OUT}contributions.json`, JSON.stringify(contrib))
console.log(`bake: contributions.json — ${contrib.total} total, ${contrib.private} private, ${contrib.days.length} days`)

const langs = await languages()
writeFileSync(`${OUT}languages.json`, JSON.stringify(langs))
console.log(`bake: languages.json — ${langs.languages.length} languages across ${langs.repoCount} repositories`)

writeFileSync(`${OUT}meta.json`, JSON.stringify({
  generatedAt: new Date().toISOString(),
  login: LOGIN,
}))
console.log("bake: meta.json")

if (contrib.total < 1000)
  throw new Error(`bake: only ${contrib.total} contributions — the token cannot see private activity, refusing to bake a misleading build`)
