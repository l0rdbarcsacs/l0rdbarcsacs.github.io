/* Project snapshots from the public CV and case studies at jose.cerberus.cl.
   Unlike the contribution calendar, these are not live GitHub metrics. */

export const SYSTEMS = [
  {
    id: "footfall",
    name: "FOOTFALL FORECASTS",
    kind: "Mallplaza · visitor traffic",
    orbit: 1.00,
    speed: 0.62,
    tilt: 0.10,
    hue: "#00ff66",
    summary:
      "How many visitors should a shopping center expect? I trained LightGBM models on 2.19 billion BigQuery rows to forecast a range from the 10th to the 90th percentile. The flagship forecast reached 9.49% weighted absolute percentage error. The false-alert rate fell from 54% to 5.2%.",
    metrics: [["BigQuery rows", "2.19B"], ["Flagship WAPE", "9.49%"], ["False alerts", "5.2%"]],
    stack: ["BigQuery", "LightGBM", "Python"],
  },
  {
    id: "portal",
    name: "ENTERPRISE AI PORTAL",
    kind: "Mallplaza · analytics",
    orbit: 1.34,
    speed: 0.44,
    tilt: -0.22,
    hue: "#4589ff",
    summary:
      "I led delivery of Mallplaza’s AI portal after handoff. I isolated agent services on Cloud Run, enforced role-based access and ran ten specialists in parallel per round. Switching the analytics workload to Polars cut median BI session latency under concurrent load from 29.6 seconds to 57.7 milliseconds.",
    metrics: [["BI p50", "57.7 ms"], ["API routes", "103"], ["Tests", "1,930+"]],
    stack: ["Google ADK", "Cloud Run", "PostgreSQL 18", "Polars", "Model Armor"],
  },
  {
    id: "prescience",
    name: "CERBERUS PRESCIENCE",
    kind: "Portfolio valuation and risk",
    orbit: 1.68,
    speed: 0.33,
    tilt: 0.30,
    hue: "#00d9ff",
    summary:
      "A missing price is not a zero. I built GPU inference and helped design an API that reports the timestamp and status of each price. If the system can value only part of a portfolio, it identifies the excluded positions and explains why.",
    metrics: [["Accounting", "FIFO"], ["Amounts", "Decimal"], ["Inference", "GPU"]],
    stack: ["Python", "FastAPI", "TimescaleDB", "Chronos-2", "MCP"],
  },
  {
    id: "market",
    name: "MARKET-STATE ENGINE",
    kind: "84 instruments at 1 s",
    orbit: 2.02,
    speed: 0.26,
    tilt: -0.14,
    hue: "#ffb000",
    summary:
      "I helped build a prototype that tracks 84 instruments. A Rust scraper writes observations to SpacetimeDB. A GPU-backed LSTM and statistical filters estimate market conditions for a dashboard. The prototype does not generate trading signals or place orders.",
    metrics: [["Instruments", "84"], ["Ingest tick", "1 s"], ["Output", "Nowcast"]],
    stack: ["Rust", "burn-cuda", "SpacetimeDB", "Astro 5", "LSTM"],
  },
  {
    id: "compliance",
    name: "CERBERUS COMPLIANCE",
    kind: "Chilean financial regulation",
    orbit: 2.36,
    speed: 0.20,
    tilt: 0.19,
    hue: "#ff00aa",
    summary:
      "I designed five specialist reviewers for Chilean financial regulation, then helped build a copilot that checks citations against the source documents. Reviewers can open the evidence or see what the system could not establish. The typed Python SDK checks its API coverage against the OpenAPI specification.",
    metrics: [["Reviewers", "5"], ["Client", "Python"], ["Contract", "OpenAPI"]],
    stack: ["FastAPI", "pgvector", "Qdrant", "LangGraph", "Pydantic"],
  },
]

/** Local development and research hardware. */
export const RIG = [
  {node: "CERBERUS-MAINFRAME", spec: "Ryzen 7 7700 · RTX 3070 8 GB · 32 GB DDR5-6400 · 4 TB NVMe", role: "ML training, GPU inference"},
  {node: "CERBERUS-HPC", spec: "IBM X6 3850 · 48 vCPU · 512 GB RAM", role: "Local LLM cluster — vLLM + RAG"},
  {node: "CERBERUS-MOBILE", spec: "ThinkPad T14 · i7-1165G7 · 32 GB", role: "Remote development"},
]

export const TIMELINE = [
  {year: "2022", label: "ML/HPC Research Engineer", org: "Universidad de Chile · 2022–2023"},
  {year: "2023", label: "B.Sc. in Physics · Best Final Project", org: "Universidad de Chile · Quantum simulation with CUDA"},
  {year: "2023", label: "Site Reliability Engineer", org: "GETTRX"},
  {year: "2023", label: "DevSecOps Engineer", org: "Progestión Chile · 2023–2024"},
  {year: "2023", label: "Co-founder & CTO", org: "Cerberus Soluciones · Selected work, 2023–2026"},
  {year: "2024", label: "Senior AI Solutions Architect", org: "Tooxs · 2024–2025"},
  {year: "2024", label: "2nd place · IBM Qiskit challenge", org: "QuSantiago Quantum Computing Hackathon"},
  {year: "2025", label: "Senior Tech Lead & AI Integration Architect", org: "Open Source Integrators · Sep 2025 – Jun 2026"},
  {year: "2026", label: "AI Engineer", org: "Mallplaza (Falabella Group) · Aug 2026 – present"},
]
