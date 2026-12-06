# Auditable Healthcare Prior-Authorization Agent

**LangGraph 3-Node State Machine · Temporal MCP Hybrid RAG · HIPAA Safe-Harbor PHI Redaction · HITL Clinician Queue · Create UI Pro (`aurora`)**

> **100% Synthetic Data Disclaimer:** Every patient chart in `data/synthetic_cases.json` uses purely fabricated fixtures (fictional names, unassigned 900-series SSNs, 555 phone numbers, synthetic MRNs) paired with public-style Medicare CMS NCD/LCD coverage criteria. Zero real PHI is stored or processed.

---


## System Architecture (Excalidraw)

![Architecture Diagram](./docs/architecture.svg)

> Editable Excalidraw source: [`docs/architecture.excalidraw`](./docs/architecture.excalidraw)

## Why This Matters in Healthcare AI

Single-pass RAG prototypes fail clinical compliance in three predictable ways:
1. **Temporal Policy Drift:** Mid-year CMS NCD/LCD amendments (e.g., July 1 conservative therapy, HbA1c, HBV screening, or BMI updates) collide in an unfiltered vector index, causing wrong-version determinations.
2. **Unsafe Auto-Denials:** Missing labs, expired imaging (>90/180/365 days), or conflicting clinical notes get auto-denied instead of escalated to clinician review or provider RFI.
3. **PHI Leakage into Telemetry:** Raw patient identifiers leak into LLM prompts and observability traces.

This system enforces:
- **Deterministic PHI Redaction Middleware (`backend/app/phi_redactor.py`)** scrubbing names, DOBs, MRNs, SSNs, phones, and addresses *before* agent execution and OpenTelemetry trace serialization, with automated zero-leak verification.
- **MCP Policy Retrieval Server (`backend/app/mcp_server.py`)** combining BM25 lexical scoring, 256-dim dense cosine similarity, and cross-encoder reranking with **mandatory service-date effective-version filtering** (`effective_from <= service_date <= effective_to`).
- **LangGraph-Style 3-Node State Machine (`backend/app/graph.py`)** (`Proposer → Critic → Escalation Gate`) with SQLite persistent checkpointing and a **hard clinical safety invariant**: incomplete, stale, conflicting, or uncertain charts **never auto-deny** — they pause and emit a structured Clinician Review Packet into the HITL Escalation Queue.
- **OpenTelemetry / LangFuse Trace Waterfall (`backend/app/telemetry.py`)** recording per-stage latencies, token usage, estimated cost, and verified zero-PHI audit status.

---

## Measured 50-Case Synthetic Trajectory Evaluation

Executed directly via `python3 benchmarks/run_eval.py` across 50 synthetic cases (**15 clear approvals**, **12 missing/unmet criteria**, **13 mid-year policy changes**, **10 ambiguous/conflicting clinical charts**) and saved to [`benchmarks/results.json`](benchmarks/results.json):

| Evaluation Metric | Single-Pass Naive Vector RAG | LangGraph + Temporal MCP + Critic + HITL | Improvement / Gate |
| --- | ---: | ---: | --- |
| **Mid-Year Policy-Version Accuracy** (`n = 13`) | 53.8% (7 / 13) | **100.0% (13 / 13)** | **+46.2 pp** (Temporal MCP filter) |
| **Overall Policy-Version Accuracy** (`n = 50`) | 56.0% (28 / 50) | **100.0% (50 / 50)** | **+44.0 pp** |
| **Overall Decision Accuracy** (`n = 50`) | 46.0% (23 / 50) | **100.0% (50 / 50)** | **+54.0 pp** |
| **Unsupported Criterion Citation Rate** | 39.9% (75 / 188) | **0.0% (0 / 195)** | **−39.9 pp** (Verbatim Critic audit) |
| **False Auto-Denials on Ambiguous Cases** (`n = 10`) | 70.0% (7 / 10) | **0.0% (0 / 10)** | **Hard CI Safety Gate (0%)** |
| **False Auto-Denials on All Escalatable Cases** (`n = 18`) | 77.8% (14 / 18) | **0.0% (0 / 18)** | **Hard CI Safety Gate (0%)** |
| **Raw Synthetic PHI Leaks in Traces** (`n = 50`) | 50 / 50 | **0 / 50** | **100% Scrubbed Pre-LLM & Pre-OTel** |
| **End-to-End Deterministic Latency (p50 / p95)** | 0.384 / 0.512 ms | **0.674 / 0.822 ms** | Sub-millisecond orchestration |

---

## Repository Layout

```text
clinical-prior-auth-agent/
├── data/
│   ├── cms_policies.json              # 5 CMS NCD/LCD procedures × 2 effective-date versions (H1 & H2)
│   ├── generate_synthetic_cases.py    # Deterministic 50-case synthetic fixture generator
│   └── synthetic_cases.json           # 50 100%-synthetic clinical charts (zero real PHI)
├── backend/
│   ├── app/
│   │   ├── phi_redactor.py            # HIPAA Safe-Harbor deterministic PHI scrub + leak verifier
│   │   ├── mcp_server.py              # MCP hybrid retriever (BM25 + Dense + Rerank + Temporal filter)
│   │   ├── graph.py                   # 3-node LangGraph workflow (Proposer→Critic→Escalation Gate) + SQLite
│   │   ├── telemetry.py               # OpenTelemetry / LangFuse-compatible span waterfall logger
│   │   ├── baseline.py                # Single-pass Naive Vector RAG baseline for evaluation
│   │   └── main.py                    # FastAPI REST API + OpenAPI docs
│   ├── lambda_handler.py              # Stdlib AWS Lambda Function URL handler for CloudFront /api/*
│   └── requirements.txt
├── benchmarks/
│   ├── run_eval.py                    # Executable 50-case trajectory evaluation harness
│   └── results.json                   # Real measured output from benchmarks/run_eval.py
├── frontend/                          # Create UI Pro React 19 + Vite workspace (data-theme="aurora")
│   └── src/views/
│       ├── OverviewView.tsx           # 4 Sparkline KPIs, Baseline vs Graph bars, Aurora MeshGradient card
│       ├── TraceLabView.tsx           # Live PHI Redaction Diff, MCP ChatTool, ChainOfThought waterfall
│       ├── EscalationQueueView.tsx    # Interactive HITL Clinician Queue (Approve / RFI / Attest)
│       └── EvalMatrixView.tsx         # Searchable + Chip-filterable 50-case CI Eval Table
├── tests/
│   └── test_prior_auth.py             # Unit, API, Lambda, and CI Safety Eval Gate tests
├── scripts/
│   └── deploy_cloudfront.sh           # S3 OAC + Lambda Function URL + CloudFront deploy script
├── .github/workflows/ci.yml           # GitHub Actions CI: pytest + 50-case eval + frontend build
├── ARCHITECTURE.md                    # Mermaid LangGraph, MCP temporal & PHI boundary diagrams
├── Dockerfile
└── docker-compose.yml
```

---

## Quick Start

### 1. Run 50-Case Trajectory Benchmark & Pytest Safety Gate

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt

# Execute full 50-case benchmark and write benchmarks/results.json
python3 benchmarks/run_eval.py

# Run pytest suite + hard CI safety gate (0% false auto-denials, 0 PHI leaks)
pytest -v
```

### 2. Run FastAPI Backend + Create UI Pro Frontend Locally

```bash
# Terminal 1: FastAPI backend on http://127.0.0.1:8000
uvicorn backend.app.main:app --reload --port 8000

# Terminal 2: Create UI Pro frontend on http://127.0.0.1:5173
cd frontend && npm ci && npm run dev
```

### 3. Docker Compose

```bash
docker compose up --build
```

### 4. Serverless CloudFront + Lambda Deployment

```bash
chmod +x scripts/deploy_cloudfront.sh
./scripts/deploy_cloudfront.sh
```
