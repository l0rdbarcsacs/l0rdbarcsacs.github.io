/* Project snapshots from the public CV and case studies at jose.cerberus.cl.
   Unlike the contribution calendar, these are not live GitHub metrics. */

// sync:portfolio:start
const editorial = {
  "metrics": {
    "bi": "57.7 ms",
    "rows": "2.19B",
    "wape": "9.49%",
    "alerts": "5.2%"
  },
  "baselines": {
    "bi": "29.6 s",
    "alerts": "54%"
  },
  "cases": {
    "maia": {
      "title": "How did we cut concurrent BI latency inside an AI portal?",
      "href": "https://jose.cerberus.cl/work/maia/"
    },
    "forecasting": {
      "title": "How do footfall forecasts become useful alerts?",
      "href": "https://jose.cerberus.cl/work/forecasting/"
    },
    "compliance": {
      "title": "When should an AI refuse to answer?",
      "href": "https://jose.cerberus.cl/work/compliance/"
    },
    "prescience": {
      "title": "What does a missing price look like?",
      "href": "https://jose.cerberus.cl/work/prescience/"
    },
    "market-state": {
      "title": "Where should a market model stop?",
      "href": "https://jose.cerberus.cl/work/market-state/"
    }
  }
}
// sync:portfolio:end

export function buildSystems({metrics, baselines, cases}) {
  const caseFor = id => {
    const entry = cases[id]
    if (!entry) throw new Error(`Missing portfolio case: ${id}`)
    return entry
  }

  return [
    {
      id: "portal",
      name: "ENTERPRISE AI PORTAL",
      kind: "Mallplaza · analytics",
      orbit: 1.00,
      speed: 0.62,
      tilt: 0.10,
      hue: "#4589ff",
      summary:
        `I led architecture and delivery of maIA, Mallplaza’s enterprise AI portal, after handoff. We isolated agent services on Cloud Run and enforced role-based access. With Polars, median latency for concurrent BI sessions fell from ${baselines.bi} to ${metrics.bi}.`,
      metrics: [["Concurrent BI p50 with Polars", metrics.bi]],
      stack: ["Google ADK", "Cloud Run", "PostgreSQL", "Polars", "Model Armor"],
      caseStudy: caseFor("maia"),
    },
    {
      id: "footfall",
      name: "FOOTFALL FORECASTS",
      kind: "Mallplaza · visitor traffic",
      orbit: 1.34,
      speed: 0.44,
      tilt: -0.22,
      hue: "#00ff66",
      summary:
        `I used LightGBM and BigQuery to forecast a range of visitor counts. The false-alert rate fell from ${baselines.alerts} to ${metrics.alerts}. Forecast error is a separate measure.`,
      metrics: [["BigQuery rows", metrics.rows], ["Flagship WAPE", metrics.wape], ["False-alert rate", metrics.alerts]],
      stack: ["BigQuery", "LightGBM", "Python"],
      caseStudy: caseFor("forecasting"),
    },
    {
      id: "compliance",
      name: "CERBERUS COMPLIANCE",
      kind: "Chilean financial regulation",
      orbit: 1.68,
      speed: 0.33,
      tilt: 0.30,
      hue: "#ff00aa",
      summary:
        "I designed specialist reviewers for Chilean financial regulation and helped build a copilot that checks citations against source documents. Reviewers can open the evidence or see what the system could not establish.",
      metrics: [["Client", "Python"], ["Contract", "OpenAPI"]],
      stack: ["FastAPI", "pgvector", "Qdrant", "LangGraph", "Pydantic"],
      caseStudy: caseFor("compliance"),
    },
    {
      id: "prescience",
      name: "CERBERUS PRESCIENCE",
      kind: "Portfolio valuation and risk",
      orbit: 2.02,
      speed: 0.26,
      tilt: -0.14,
      hue: "#00d9ff",
      summary:
        "I built GPU inference and helped design an API that reports the timestamp and status of each price. If the system can value only part of a portfolio, it identifies the excluded positions and explains why.",
      metrics: [["Accounting", "FIFO"], ["Amounts", "Decimal"], ["Inference", "GPU"]],
      stack: ["Python", "FastAPI", "TimescaleDB", "Chronos-2", "MCP"],
      caseStudy: caseFor("prescience"),
    },
    {
      id: "market-state",
      name: "MARKET-STATE ENGINE",
      kind: "Market-state research prototype",
      orbit: 2.36,
      speed: 0.20,
      tilt: 0.19,
      hue: "#ffb000",
      summary:
        "I helped build a prototype that writes observations for 84 instruments to SpacetimeDB. A GPU-backed LSTM and statistical filters estimate current market conditions for a dashboard. The prototype does not generate trading signals or place orders.",
      metrics: [["Output", "Nowcast"]],
      stack: ["Rust", "burn-cuda", "SpacetimeDB", "Astro", "LSTM"],
      caseStudy: caseFor("market-state"),
    },
  ]
}

export const SYSTEMS = buildSystems(editorial)

/** Local development and research hardware. */
export const RIG = [
  {node: "CERBERUS-MAINFRAME", spec: "Ryzen 7 7700 · RTX 3070 8 GB · 32 GB DDR5-6400 · 4 TB NVMe", role: "ML training, GPU inference"},
  {node: "CERBERUS-HPC", spec: "IBM X6 3850 · 48 vCPU · 512 GB RAM", role: "Local LLM cluster — vLLM + RAG"},
  {node: "CERBERUS-MOBILE", spec: "ThinkPad T14 · i7-1165G7 · 32 GB", role: "Remote development"},
]

export const TIMELINE = [
  {year: "2025", label: "Senior Tech Lead & AI Integration Architect", org: "Open Source Integrators · Sep 2025 – Jun 2026"},
  {year: "2024", label: "Senior AI Solutions Architect", org: "Tooxs · 2024–2025"},
  {year: "2023", label: "DevSecOps Engineer", org: "Progestión Chile · 2023–2024"},
  {year: "2023", label: "Site Reliability Engineer", org: "GETTRX"},
  {year: "2022", label: "ML/HPC Research Engineer", org: "Universidad de Chile · 2022–2023"},
]
