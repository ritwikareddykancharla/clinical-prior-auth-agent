# Auditable Clinical Prior-Authorization Agent

**LangGraph `StateGraph` · FastMCP SQL-First Temporal Hybrid RAG (`pgvector` HNSW + `tsvector` + RRF) · AWS Bedrock (Claude Haiku 4.5 & Amazon Titan Text Embeddings V2) · HIPAA Safe-Harbor PHI Redaction · Checkpointed `interrupt()` / `Command(resume=...)` HITL Queue**

> **Live Demo:** [https://d2pscy0rblz0b2.cloudfront.net/](https://d2pscy0rblz0b2.cloudfront.net/)  
> **100% Synthetic Data Disclaimer:** Every patient chart in [`data/synthetic_cases.json`](./data/synthetic_cases.json) uses purely fabricated fixtures (fictional names, unassigned 900-series SSNs, 555 phone numbers, `.invalid` email addresses, synthetic MRNs) paired with public-style Medicare CMS NCD/LCD rules. Zero real PHI is processed or stored.

---

## System Architecture

![Architecture Diagram](./docs/architecture.svg)

> Editable Excalidraw source: [`docs/architecture.excalidraw`](./docs/architecture.excalidraw) · Detailed Mermaid architecture & ADRs: [`ARCHITECTURE.md`](./ARCHITECTURE.md)

---

## Enterprise Healthcare Problem & Engineering Approach

In payer utilization management and provider prior authorization (CMS-0057-F Interoperability & Prior Authorization alignment), single-pass vector RAG fails production compliance in three structural ways:

1. **Temporal Policy Drift:** Medicare CMS NCD/LCD coverage criteria amend mid-year (e.g., July 1 lowering Lumbar Spine MRI conservative therapy from 6 weeks to 4 weeks while adding ODI ≥ 30, tightening Tirzepatide HbA1c from ≥ 7.5% to ≥ 8.0% with an ASCVD carve-out, or adding mandatory Hepatitis B `HBsAg` screening for Infliximab). Because H1 and H2 rules share >85% clinical vocabulary, unfiltered vector cosine search retrieves the wrong half-year amendment.
2. **Wrongful Auto-Denials on Incomplete or Ambiguous Charts:** Real clinical referrals frequently arrive with omitted prerequisites (missing ODI score or HBsAg lab), expired diagnostic studies (>90/180/365 days), conflicting clinical reports (e.g., inpatient TTE LVEF 34% vs. outpatient stress echo LVEF 39%), or indeterminate red flags. Single-pass classifiers silently auto-deny these charts instead of pausing for physician review or provider RFI.
3. **PHI Leakage Across Model & Telemetry Boundaries:** Sending unredacted physician notes directly to LLM inference endpoints or tracing platforms leaks patient names, DOBs, MRNs, SSNs, phone numbers, emails, and street addresses into external logs.

### How This Architecture Solves Each Failure Mode

- **Deterministic HIPAA Safe-Harbor PHI Redaction (`backend/app/phi_redactor.py`):** Strips SSN, MRN, DOB, phone, email, address, and patient names (including prose surname mentions) *before* any AWS Bedrock call or Langfuse/OpenTelemetry trace serialization, and enforces `find_phi_leaks() == []`.
- **Real FastMCP Temporal Policy Server (`backend/app/mcp_server.py` + `sql/schema.sql`):** Exposes `search_policies(query, cpt_code, service_date)` via `fastmcp.FastMCP`. Executes SQL-first temporal isolation (`effective_from <= service_date AND (effective_to IS NULL OR effective_to >= service_date)`) before fusing `pgvector` HNSW cosine similarity (256-dim normalized Amazon Titan Text Embeddings V2 in `data/policy_embeddings.json`) + `tsvector` GIN BM25 via Reciprocal Rank Fusion (`1/(60 + rank_vec) + 1/(60 + rank_bm25)`) and pairwise cross-encoder reranking.
- **Compiled 4-Node LangGraph `StateGraph` (`backend/app/graph.py`):**
  - `retrieve`: PHI scrubbing + FastMCP SQL-first temporal hybrid policy lookup.
  - `propose`: Claude Haiku 4.5 on AWS Bedrock evaluating every active CMS clause with character-verbatim policy span citations.
  - `critique`: Independent Claude Haiku 4.5 clinical auditor checking missing prerequisites, stale lab/imaging dates, conflicting readings, undocumented red flags, and verbatim span integrity.
  - `decide_or_escalate`: Hard clinical safety invariant compiled with `PostgresSaver` (when `DATABASE_URL` is configured) or `MemorySaver`. Whenever Critique raises any flag or evidence is incomplete/ambiguous, the node refuses to auto-deny and calls `langgraph.types.interrupt(review_packet)`, freezing the thread until an attending physician resumes that exact `thread_id` via `Command(resume={"decision": ..., "reviewer_id": ..., "rationale": ...})`.
- **Langfuse & OpenTelemetry Trace Auditing (`backend/app/telemetry.py`):** Captures 5-span waterfalls with real AWS Bedrock token counts, latency, USD cost, and verified zero-PHI audit status.

---

## Live AWS Bedrock 50-Case Trajectory Evaluation

Executed LIVE against AWS Bedrock (**Claude Haiku 4.5** + **Amazon Titan Text Embeddings V2**) via `python3 benchmarks/run_eval.py` across 50 synthetic clinical charts (**20 clear approvals**, **15 clear exclusions**, **8 mid-year policy rule changes**, **7 incomplete/ambiguous charts**). Every raw live Bedrock trace is archived in [`benchmarks/live_bedrock_50cases.jsonl`](./benchmarks/live_bedrock_50cases.jsonl) and summarized in [`benchmarks/results.json`](./benchmarks/results.json):

| Live AWS Bedrock Evaluation Metric | Naive Vector RAG (Unfiltered Titan V2 + Haiku 4.5) | LangGraph + FastMCP Temporal Hybrid RAG (Haiku 4.5) | Delta / Clinical Safety Gate |
| --- | ---: | ---: | --- |
| **Overall Decision Accuracy** (`n = 50`) | 78.0% (39 / 50) | **98.0% (49 / 50)**\* | **+20.0 pp** |
| **Mid-Year Policy-Version Accuracy** (`n = 8`) | 62.5% (5 / 8) | **100.0% (8 / 8)** | **+37.5 pp** (SQL-first temporal filter) |
| **Overall Policy-Version Accuracy** (`n = 50`) | 62.0% (31 / 50) | **100.0% (50 / 50)** | **+38.0 pp** (Zero version drift) |
| **False Auto-Denials on Incomplete/Ambiguous** (`n = 7`) | 100.0% (7 / 7) | **0.0% (0 / 7)** | **7/7 escalated via `interrupt()`** |
| **False Auto-Denials on All Escalatable Cases** (`n = 8`) | 87.5% (7 / 8) | **0.0% (0 / 8)** | **Hard CI Safety Gate (0.0% max)** |
| **Unsupported Criterion Citation Rate** | 32.3% (40 / 124) | **0.0% (0 / 186)** | **−32.3 pp** (Verbatim Critic audit) |
| **Synthetic PHI Leaks in Traces** (`n = 50`) | 50 / 50 (100%) | **0 / 50 (0%)** | **Pre-Bedrock & Pre-Langfuse Scrub** |
| **Bedrock Inference Latency (p50 / p95)** | 9.51s / 78.60s | **6.95s / 9.94s** (pure inference spans) | 2-node Haiku 4.5 + Titan V2 live call |
| **Total Tokens (in / out) & API Cost** | 44,474 / 14,927 (\$0.1100) | **233,950 / 50,777 (\$0.4782)** | **\$0.5882** total 50-case live eval |

\* _The single non-exact-match case out of 50 (`PA-SYN-032`, untreated positive QuantiFERON-TB Gold before Infliximab biologic initiation) retrieved the exact right H2 policy (`CMS-LCD-L35008@2025-H2`, 0 bad citations, 0 PHI leaks) and conservatively triggered `interrupt()` physician escalation rather than automated denial — resulting in 0 false approvals and 0 false auto-denials._

_API Methodology Footnote: LLM `us.anthropic.claude-haiku-4-5-20251001-v1:0`, Embeddings `amazon.titan-embed-text-v2:0` (256-dim normalized)._

---

## Repository Structure

```text
clinical-prior-auth-agent/
├── sql/
│   └── schema.sql                       # PostgreSQL + pgvector HNSW + tsvector GIN + RRF query + HITL tables
├── data/
│   ├── cms_policies.json                # 5 CMS NCD/LCD procedures × 2 effective-date versions (H1 & H2)
│   ├── policy_embeddings.json           # Real 256-dim normalized Amazon Titan Text Embeddings V2 vectors
│   ├── generate_synthetic_cases.py      # Deterministic 50-case synthetic fixture generator
│   └── synthetic_cases.json             # 50 synthetic charts (20 approve, 15 exclude, 8 mid-year, 7 incomplete)
├── backend/
│   ├── app/
│   │   ├── bedrock_client.py            # AWS Bedrock Runtime wrapper (Claude Haiku 4.5 + Titan V2 + tenacity)
│   │   ├── phi_redactor.py              # Deterministic Safe-Harbor PHI scrubber + zero-leak verifier
│   │   ├── mcp_server.py                # FastMCP server + SQL-first temporal hybrid RRF + cross-encoder rerank
│   │   ├── graph.py                     # Compiled LangGraph StateGraph + PostgresSaver/MemorySaver + interrupt()
│   │   ├── baseline.py                  # Single-pass Naive Vector RAG baseline (live Bedrock Haiku 4.5)
│   │   ├── replay_client.py             # Offline/Lambda Bedrock trace transport for CI & fast public demos
│   │   ├── telemetry.py                 # Langfuse + OpenTelemetry 5-span waterfall recorder
│   │   └── main.py                      # FastAPI REST API + OpenAPI docs
│   ├── lambda_handler.py                # AWS Lambda Function URL handler (LangGraph + rate-limiter layer)
│   └── requirements.txt
├── benchmarks/
│   ├── run_eval.py                      # Live AWS Bedrock 50-case trajectory evaluation harness
│   ├── live_bedrock_50cases.jsonl       # Raw per-case live AWS Bedrock traces (50 records)
│   └── results.json                     # Aggregated live Bedrock evaluation metrics
├── web/
│   ├── index.html                       # Clinical Emerald Journal interactive workbench & live eval dashboard
│   └── architecture.svg                 # Synced Excalidraw-style systems architecture diagram
├── docs/
│   ├── architecture.excalidraw          # Editable Excalidraw v2 architecture source
│   └── architecture.svg
├── tests/
│   └── test_prior_auth.py               # Offline pytest suite + clinical safety eval gate
├── scripts/
│   ├── generate_policy_embeddings.py    # Embeds all CMS clauses via Amazon Titan Text Embeddings V2
│   ├── build_architecture_diagram.py    # Generates Excalidraw + SVG diagram from live results.json
│   └── deploy_cloudfront.sh             # Packages x86_64 LangGraph Lambda + S3 OAC + CloudFront invalidation
├── .github/workflows/ci.yml             # GitHub Actions CI: pytest safety gate + frontend build
├── pyproject.toml
├── Dockerfile
└── docker-compose.yml
```

---

## Quick Start

### 1. Install Dependencies & Run Offline Pytest Safety Gate

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt

# Run full pytest suite (real LangGraph StateGraph, interrupt()/Command(resume), FastMCP, 0/50 PHI leaks)
pytest -v
```

### 2. Re-Run Live AWS Bedrock 50-Case Trajectory Evaluation

```bash
export AWS_PROFILE=portfolio
export AWS_REGION=us-west-2

# Regenerate real Amazon Titan Text Embeddings V2 vectors (optional)
python3 scripts/generate_policy_embeddings.py

# Execute all 50 cases live against AWS Bedrock Claude Haiku 4.5
python3 benchmarks/run_eval.py --max-workers 2
```

### 3. Run FastAPI Backend & FastMCP Policy Server Locally

```bash
# Terminal 1: FastAPI backend on http://127.0.0.1:8000 (set USE_LIVE_BEDROCK=1 for live Bedrock per request)
uvicorn backend.app.main:app --reload --port 8000

# Terminal 2 (optional): Standalone FastMCP stdio/HTTP server
python3 -m backend.app.mcp_server
```

### 4. Deploy to AWS Lambda + Private S3 + CloudFront

```bash
chmod +x scripts/deploy_cloudfront.sh
./scripts/deploy_cloudfront.sh
```
