/* The systems that orbit the core. Hand-authored, not derived: these are the
   things worth explaining. Every figure comes from the audited project data on
   jose.cerberus.cl (src/data/profile.ts); nothing is invented for the
   visualisation. */

export const SYSTEMS = [
  {
    id: "prescience",
    name: "CERBERUS PRESCIENCE",
    kind: "Multi-tenant market OS",
    orbit: 1.00,
    speed: 0.62,
    tilt: 0.10,
    hue: "#00ff66",
    summary:
      "A SaaS market platform: a multi-tenant position book with FIFO ledger and per-leg valuation, market planes for macro, breadth, sectors and systemic risk, and a per-ticker surface with GPU forecasts, gamma exposure and risk-neutral densities. Cold data ships with its basis_status and reason — never a fabricated value.",
    metrics: [["API routes", "59"], ["MCP tools", "67"], ["test modules", "172"]],
    stack: ["Python", "FastAPI", "TimescaleDB", "Chronos-2", "Astro 7", "MCP"],
  },
  {
    id: "compliance",
    name: "CERBERUS COMPLIANCE",
    kind: "Chilean regulatory warehouse",
    orbit: 1.34,
    speed: 0.44,
    tilt: -0.22,
    hue: "#4589ff",
    summary:
      "Ingests and serves the Chilean regulatory corpus — CMF filings, IFRS statements, SII data and OFAC/UN/EU sanctions — over Postgres + pgvector, TimescaleDB and Qdrant. Telar answers cite-or-refuse: when the corpus does not support a claim, it says so instead of guessing. The same surface ships as REST /v1, a Python SDK and a 97-tool MCP server.",
    metrics: [["essential facts", "22,935"], ["IFRS rows", "2.25M"], ["MCP tools", "97"]],
    stack: ["Python", "FastAPI", "pgvector", "Qdrant", "Celery", "LangGraph"],
  },
  {
    id: "sdk",
    name: "COMPLIANCE SDK",
    kind: "Typed Python client",
    orbit: 1.68,
    speed: 0.33,
    tilt: 0.30,
    hue: "#00d9ff",
    summary:
      "The official Python client for the compliance API: 120 endpoints across 48 typed resource modules, sync and async, cursor pagination across three dialects, retries and RFC 7807 errors. A drift test diffs the SDK surface against the live OpenAPI document, so the client cannot silently fall behind the API. Published on PyPI with py.typed.",
    metrics: [["endpoints", "120"], ["resources", "48"], ["coverage gate", "95%"]],
    stack: ["Python", "httpx", "Pydantic v2", "mypy strict", "PyPI"],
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
      "A Rust scraper publishes 84 Chilean and international instruments every second to SpacetimeDB; a shared LSTM trains on burn-cuda and blends with Kalman, Ornstein-Uhlenbeck and regime heuristics; an Astro dashboard renders the result. It nowcasts a 300-second horizon and stops there — no order execution, no sizing, no broker: signals, not trades.",
    metrics: [["instruments", "84"], ["ingest tick", "1 s"], ["horizon", "300 s"]],
    stack: ["Rust", "burn-cuda", "SpacetimeDB", "Astro 5", "LSTM"],
  },
  {
    id: "foundry",
    name: "AGENT FOUNDRY",
    kind: "Declarative agent factory",
    orbit: 2.36,
    speed: 0.20,
    tilt: 0.19,
    hue: "#ff00aa",
    summary:
      "One company.yaml declares roles, tools and escalation paths; the pipeline builds, evaluates and deploys an ADK agent tree to Vertex AI Agent Runtime. Its first deployment, HAL 9000-CS, orchestrates nine specialists over a 1,265-document corpus, with a deterministic protocol auditor that uses no LLM and no network.",
    metrics: [["specialists", "9"], ["grounded docs", "1,265"], ["environments", "2"]],
    stack: ["google-adk", "Vertex AI", "A2A", "BigQuery", "Python"],
  },
]

/** The rig the systems above are built and benchmarked on. */
export const RIG = [
  {node: "CERBERUS-MAINFRAME", spec: "Ryzen 7 7700 · RTX 3070 8 GB · 32 GB DDR5-6400 · 4 TB NVMe", role: "ML training, GPU inference"},
  {node: "CERBERUS-HPC", spec: "IBM X6 3850 · 48 vCPU · 512 GB RAM", role: "Local LLM cluster — vLLM + RAG"},
  {node: "CERBERUS-MOBILE", spec: "ThinkPad T14 · i7-1165G7 · 32 GB", role: "Remote development"},
]

export const TIMELINE = [
  {year: "2022", label: "ML/HPC Research Engineer", org: "Universidad de Chile"},
  {year: "2023", label: "SRE · DevSecOps", org: "GETTRX · Progestión"},
  {year: "2023", label: "CTO & AI Engineering Lead", org: "Cerberus Soluciones"},
  {year: "2024", label: "Sr. AI Solutions Architect", org: "Tooxs"},
  {year: "2025", label: "Sr. Tech Lead & AI Integration Architect", org: "Open Source Integrators"},
  {year: "2026", label: "AI Engineer", org: "Mallplaza"},
]
