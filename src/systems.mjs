/* The systems that orbit the core. Hand-authored, not derived: these are the
   things worth explaining, and every figure here is the same one published in the
   CV and on the profile README. Nothing is invented for the visualisation. */

export const SYSTEMS = [
  {
    id: "aeon",
    name: "AEON-COPPER",
    kind: "Real-time price prediction",
    orbit: 1.00,
    speed: 0.62,
    tilt: 0.10,
    hue: "#00ff66",
    summary:
      "Copper priced for trading desks in under 15 ms. A five-model deep-learning ensemble over 80+ features — news sentiment, HMM regime detection, conformal prediction intervals.",
    metrics: [["latency", "~15 ms"], ["features", "80+"], ["models", "5"]],
    stack: ["TensorFlow 2.21", "PyTorch 2.11", "Rust", "ONNX", "SpacetimeDB", "CUDA"],
  },
  {
    id: "hft",
    name: "CERBERUS HFT",
    kind: "AI-driven trading engine",
    orbit: 1.34,
    speed: 0.44,
    tilt: -0.22,
    hue: "#7dffa8",
    summary:
      "84 Chilean and international instruments tracked live. A GPU LSTM via burn-cuda fused with Kalman-filter and Ornstein-Uhlenbeck estimators, retraining every 10 seconds. Rust, for the latency floor.",
    metrics: [["instruments", "84"], ["retrain", "10 s"], ["language", "Rust"]],
    stack: ["Rust 1.94", "burn-cuda", "SpacetimeDB v2", "Astro", "Lightweight Charts"],
  },
  {
    id: "cmf",
    name: "CMF COMPLIANCE",
    kind: "Multi-agent regulatory review",
    orbit: 1.68,
    speed: 0.33,
    tilt: 0.30,
    hue: "#4589ff",
    summary:
      "Five specialised verifiers — capital ratios, cybersecurity, FinTech law — orchestrated through LangGraph across 11 containers. Replaces weeks of manual document review for Chilean banks.",
    metrics: [["verifiers", "5"], ["containers", "11"], ["domain", "RegTech"]],
    stack: ["Amazon Bedrock", "LangGraph", "Qdrant", "PostgreSQL 17", "Redis 8.2"],
  },
  {
    id: "autoresearch",
    name: "AUTORESEARCH",
    kind: "Self-directed ML agent",
    orbit: 2.02,
    speed: 0.26,
    tilt: -0.14,
    hue: "#ffb000",
    summary:
      "An agent that runs its own experiments: writes the code, trains, evaluates, iterates. Roughly 12 experiments an hour and 100 overnight, unattended, on a single consumer GPU.",
    metrics: [["exp / hour", "~12"], ["overnight", "~100"], ["GPU", "RTX 3070"]],
    stack: ["PyTorch 2.11", "CUDA", "Muon + AdamW"],
  },
  {
    id: "luxtts",
    name: "LUXTTS",
    kind: "Local voice synthesis",
    orbit: 2.36,
    speed: 0.20,
    tilt: 0.19,
    hue: "#ff00aa",
    summary:
      "Voice cloning at 150x real time in under 1 GB of VRAM, 48 kHz output, entirely local. No cloud, no audio leaving the machine.",
    metrics: [["speed", "150x RT"], ["VRAM", "<1 GB"], ["output", "48 kHz"]],
    stack: ["Transformers", "ONNX Runtime"],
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
]
