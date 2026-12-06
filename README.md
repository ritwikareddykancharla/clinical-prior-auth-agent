# Auditable Clinical Prior-Authorization Agent

[![Live Demo](https://img.shields.io/badge/Live_Console-AWS_CloudFront-047857?style=for-the-badge)](https://d2pscy0rblz0b2.cloudfront.net/)
[![CI Safety Gate](https://github.com/ritwikareddykancharla/clinical-prior-auth-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/ritwikareddykancharla/clinical-prior-auth-agent/actions/workflows/ci.yml)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white)](./pyproject.toml)
[![LangGraph](https://img.shields.io/badge/Orchestration-LangGraph_StateGraph-1E293B?style=flat-square)](./backend/app/graph.py)
[![FastMCP](https://img.shields.io/badge/Tool_Boundary-FastMCP-0369A1?style=flat-square)](./backend/app/mcp_server.py)
[![AWS Bedrock](https://img.shields.io/badge/Inference-AWS_Bedrock_(Claude_Haiku_4.5_&_Titan_V2)-FF9900?style=flat-square)](./benchmarks/results.json)

**Production-grade Healthcare & Regulated Agentic AI Reference Architecture** — built with a compiled 4-node **LangGraph `StateGraph`**, persistent **`PostgresSaver` / `MemorySaver` thread checkpointing**, **`FastMCP` SQL-first temporal hybrid RAG (`pgvector` HNSW + `tsvector` GIN BM25 + Reciprocal Rank Fusion + pairwise reranking)**, **deterministic pre-LLM HIPAA Safe-Harbor PHI redaction**, **checkpointed `interrupt()` / `Command(resume=...)` clinician escalation**, and **Langfuse / OpenTelemetry 5-span audit traces** evaluated live on **AWS Bedrock (Claude Haiku 4.5 + Amazon Titan Text Embeddings V2)**.

> **Live Interactive Workbench & 50-Case Trajectory Explorer:** [https://d2pscy0rblz0b2.cloudfront.net/](https://d2pscy0rblz0b2.cloudfront.net/)  
> **100% Synthetic Data Disclaimer:** Every patient chart in [`data/synthetic_cases.json`](./data/synthetic_cases.json) uses fabricated fixtures (fictional names, unassigned 900-series SSNs, 555 phone numbers, `.invalid` emails, synthetic MRNs) paired with public-style Medicare CMS NCD/LCD rules. Zero real Protected Health Information (PHI) is processed or stored.

---

## System Architecture & Execution Sequence

### 1. System & Data-Flow Architecture

![System Architecture](./docs/architecture.svg)

> Editable Excalidraw v2 source: [`docs/architecture.excalidraw`](./docs/architecture.excalidraw) · Detailed Mermaid architecture & ADRs: [`ARCHITECTURE.md`](./ARCHITECTURE.md)

### 2. End-to-End Execution & HITL Recovery Sequence

![Execution Sequence](./docs/sequence_diagram.svg)

> Editable Excalidraw v2 source: [`docs/sequence_diagram.excalidraw`](./docs/sequence_diagram.excalidraw)

---

## Real Enterprise Use Case & Production Failure Modes

Health plans, third-party administrators, and integrated delivery networks process millions of utilization-management (UM) prior-authorization requests per year across high-cost radiology (Lumbar Spine MRI), specialty biologics (Infliximab, Tirzepatide), implantable cardiology devices (Primary Prevention ICD), and orthopedic surgery (Total Knee Arthroplasty). Under **CMS-0057-F Interoperability & Prior Authorization** turnaround rules and **HIPAA Privacy/Security** boundaries, naive single-pass RAG prototypes fail production sign-off in four structural ways — and every subsystem in this repository exists to eliminate one of them:

1. **Temporal Policy Drift in Vector Space (Mid-Year CMS Amendments):**  
   Medicare National and Local Coverage Determinations (NCD/LCD) amend mid-year — for example, on July 1, **CMS-NCD-220.6** lowers lumbar MRI conservative-therapy duration from 6 weeks to 4 weeks while adding an Oswestry Disability Index (`ODI >= 30`) requirement; **CMS-LCD-L38912** tightens Tirzepatide HbA1c from `>= 7.5%` to `>= 8.0%` while adding an ASCVD carve-out; and **CMS-LCD-L35008** adds mandatory Hepatitis B (`HBsAg`) serology prior to Infliximab infusion. Because H1 and H2 versions share >85% clinical vocabulary, unfiltered cosine top-k search across an unpartitioned vector store retrieves the wrong effective-date version (**62.5% mid-year accuracy** in our live Bedrock baseline).  
   **Production Fix:** [`backend/app/mcp_server.py`](./backend/app/mcp_server.py) and [`sql/schema.sql`](./sql/schema.sql) enforce **SQL-first temporal pre-filtering** (`WHERE effective_from <= service_date AND (effective_to IS NULL OR effective_to >= service_date)`) *before* fusing `pgvector` HNSW cosine similarity (256-dim normalized Amazon Titan Text Embeddings V2) with `tsvector` GIN BM25 lexical scores via Reciprocal Rank Fusion (`1/(60 + rank_vec) + 1/(60 + rank_bm25)`) and pairwise cross-encoder reranking. Result: **100.0% policy-version accuracy (50/50 overall, 8/8 mid-year)**.

2. **Wrongful Auto-Denials on Incomplete, Stale, or Conflicting Charts:**  
   Real clinical referrals arrive with missing prerequisites (omitted ODI score, missing HBsAg or eGFR lab), expired diagnostics (>90/180/365 days old), discordant measurements (e.g., inpatient TTE LVEF 34% vs. outpatient stress echo LVEF 39%), or undocumented cauda equina red flags. Single-pass classifiers convert missing paperwork into automated denials (**100.0% false auto-denials on incomplete/ambiguous charts — 7/7 — in our live Bedrock baseline**), creating severe patient-safety and regulatory-audit exposure.  
   **Production Fix:** [`backend/app/graph.py`](./backend/app/graph.py) compiles a 4-node **LangGraph `StateGraph`** (`retrieve -> propose -> critique -> decide_or_escalate`) backed by `PostgresSaver` (when `DATABASE_URL` is configured) or `MemorySaver`. The independent **Critique** node audits the **Propose** node's draft for missing prerequisites, stale dates, conflicting readings, and ungrounded policy citations. Whenever Critique raises *any* flag or evidence is incomplete/ambiguous, `_node_decide_or_escalate` refuses to auto-deny and executes `langgraph.types.interrupt(review_packet)`, freezing durable thread state until an attending physician resumes the exact `thread_id` via `Command(resume={"decision": ..., "reviewer_id": ..., "rationale": ...})`. Result: **0.0% false auto-denials (0/7 incomplete/ambiguous, 0/8 all escalatable)**.

3. **Hallucinated or Superseded Policy Citations:**  
   Medical directors and external review organizations require every approval or denial rationale to point to an exact medical-necessity clause active on the date of service. Naive single-pass prompting produced **32.3% unsupported citations (40/124)** in our live Bedrock evaluation.  
   **Production Fix:** `_normalize_propose_output` and `_verify_critique_output` verify every emitted citation verbatim against the retrieved active policy clauses before disposition. Result: **0.0% unsupported citations (0/186 live citations)**.

4. **PHI Leakage Into Foundation Model Payloads & Observability Backends:**  
   Forwarding raw EHR notes to external LLM APIs or tracing systems copies patient names, DOBs, MRNs, SSNs, phone numbers, emails, and street addresses into inference logs (**50/50 cases leaked synthetic PHI in our naive baseline**).  
   **Production Fix:** [`backend/app/phi_redactor.py`](./backend/app/phi_redactor.py) runs deterministic HIPAA Safe-Harbor redaction across all 7 identifier classes (including prose surname mentions) *before* any embedding, Bedrock Converse call, or Langfuse/OpenTelemetry span is constructed, asserting `find_phi_leaks() == []`. Result: **0/50 PHI leaks**.

---

## Production Capabilities Matrix

| Enterprise Agentic AI Requirement | Concrete Implementation | Exact File & Symbol | Verified Evidence |
| --- | --- | --- | --- |
| **Multi-Step Agent Orchestration** | Compiled 4-node LangGraph `StateGraph` (`retrieve` → `propose` → `critique` → `decide_or_escalate`) | [`backend/app/graph.py`](./backend/app/graph.py) (`PriorAuthGraphAgent._compile_graph`) | **98.0%** live decision accuracy (`49/50`, `+20.0 pp` vs. baseline) |
| **Persistent Agent Memory & Checkpointing** | Durable `PostgresSaver` (`DATABASE_URL`) / `MemorySaver` + `checkpoints` & `escalations` audit tables | [`backend/app/graph.py`](./backend/app/graph.py) (`_build_checkpointer`, `CheckpointStore`) | Exact `thread_id` frozen & resumed across restarts |
| **Human-in-the-Loop (HITL) Escalation** | Native LangGraph `interrupt(review_packet)` pause & physician `Command(resume=...)` continuation | [`backend/app/graph.py`](./backend/app/graph.py) (`_node_decide_or_escalate`, `resolve_escalation`) | **7/7** incomplete/ambiguous charts escalated; **0.0%** false auto-denials |
| **Temporal Hybrid RAG (`pgvector` + BM25 + RRF)** | SQL-first `effective_from <= service_date <= effective_to` + `pgvector` HNSW (256d) + `tsvector` GIN + RRF (`k=60`) + rerank | [`sql/schema.sql`](./sql/schema.sql) (`policy_clauses`), [`backend/app/mcp_server.py`](./backend/app/mcp_server.py) (`CMSPolicyRetriever`) | **100.0%** policy-version accuracy (`50/50` overall, `8/8` mid-year) |
| **Typed Tool Boundary (`FastMCP`)** | `fastmcp.FastMCP` server exposing `search_policies(query, cpt_code, service_date)` & `get_policy_version` | [`backend/app/mcp_server.py`](./backend/app/mcp_server.py) (`@mcp.tool()`) | Agents never issue raw SQL or bypass temporal predicates |
| **Pre-LLM Guardrails & HIPAA Privacy** | Deterministic 7-class Safe-Harbor PHI scrubber + post-scrub zero-leak assertion before LLM/telemetry | [`backend/app/phi_redactor.py`](./backend/app/phi_redactor.py) (`redact_phi`, `find_phi_leaks`) | **0 / 50** synthetic PHI leaks (vs. `50 / 50` naive RAG) |
| **Grounding & Critic Verification** | Independent Critique LLM pass + verbatim policy-span substring verifier | [`backend/app/graph.py`](./backend/app/graph.py) (`_node_critique`, `_verify_critique_output`) | **0.0%** unsupported citations (`0 / 186` vs. `32.3%` baseline) |
| **Observability & Audit Telemetry** | 5-span trace waterfall exported to **Langfuse** & **OpenTelemetry** JSON with tokens, USD cost & 0-PHI status | [`backend/app/telemetry.py`](./backend/app/telemetry.py) (`TraceRecorder`, `_export_to_langfuse`) | Live per-case spans persisted in `traces` + `/api/traces` |
| **Resilient Cloud Inference & Packaging** | AWS Bedrock client with `tenacity` backoff, FastAPI ASGI, `Dockerfile`, `docker-compose.yml`, AWS Lambda + CloudFront OAC | [`backend/app/bedrock_client.py`](./backend/app/bedrock_client.py), [`Dockerfile`](./Dockerfile), [`scripts/deploy_cloudfront.sh`](./scripts/deploy_cloudfront.sh) | Live deployment at `d2pscy0rblz0b2.cloudfront.net` |
| **Automated CI Trajectory Safety Gate** | GitHub Actions blocking CI asserting LangGraph `interrupt`/`Command(resume)`, `FastMCP`, 0% false auto-denials, 0 PHI leaks | [`.github/workflows/ci.yml`](./.github/workflows/ci.yml), [`tests/test_prior_auth.py`](./tests/test_prior_auth.py) | Blocking pytest + Vite frontend build on every push |

---

## Live AWS Bedrock 50-Case Trajectory Evaluation

Executed **live against AWS Bedrock** (**Claude Haiku 4.5** + **Amazon Titan Text Embeddings V2**) via `python3 benchmarks/run_eval.py` across 50 synthetic clinical charts (**20 clear approvals**, **15 clear exclusions**, **8 mid-year policy changes**, **7 incomplete/ambiguous charts**). All 50 raw per-case live traces are archived in [`benchmarks/live_bedrock_50cases.jsonl`](./benchmarks/live_bedrock_50cases.jsonl) and aggregated in [`benchmarks/results.json`](./benchmarks/results.json).

### Head-to-Head Evaluation Metrics (`benchmarks/results.json`)

| Live AWS Bedrock Evaluation Metric | Naive Vector RAG (Unfiltered Titan V2 + Haiku 4.5) | LangGraph + FastMCP Temporal Hybrid RAG (Haiku 4.5) | Measured Delta / Safety Gate |
| --- | ---: | ---: | --- |
| **Overall Decision Accuracy** (`n = 50`) | 78.0% (39 / 50) | **98.0% (49 / 50)**\* | **+20.0 pp** |
| **Overall Policy-Version Accuracy** (`n = 50`) | 62.0% (31 / 50) | **100.0% (50 / 50)** | **+38.0 pp** (Zero version drift) |
| **Mid-Year Policy-Version Accuracy** (`n = 8`) | 62.5% (5 / 8) | **100.0% (8 / 8)** | **+37.5 pp** (SQL-first temporal filter) |
| **False Auto-Denials — Incomplete / Ambiguous** (`n = 7`) | 100.0% (7 / 7) | **0.0% (0 / 7)** | **7/7 escalated via `interrupt()`** |
| **False Auto-Denials — All Escalatable Cases** (`n = 8`) | 87.5% (7 / 8) | **0.0% (0 / 8)** | **Hard CI Safety Gate (0.0% max)** |
| **Unsupported Criterion Citation Rate** | 32.3% (40 / 124) | **0.0% (0 / 186)** | **−32.3 pp** (Verbatim Critic audit) |
| **Synthetic PHI Leaks in Traces** (`n = 50`) | 50 / 50 (100%) | **0 / 50 (0%)** | **Pre-Bedrock & Pre-Langfuse Scrub** |
| **Bedrock Pure Inference Latency (p50 / p95)** | 9,508.61 ms / 78,603.74 ms | **6,767.06 ms / 9,935.39 ms** | 2-node Haiku 4.5 + Titan V2 spans |
| **Total Tokens (Input / Output) & Live API Cost** | 44,474 / 14,927 (\$0.1100) | **233,950 / 50,777 (\$0.4782)** | **\$0.5882** total 50-case live spend |

### Stratified Accuracy Breakdown (`n = 50`)

| Clinical Case Stratum | Cases | Naive Vector RAG Pass | LangGraph + FastMCP Pass | Safety Significance |
| --- | ---: | ---: | ---: | --- |
| Clear Approvals | 20 | 65.0% (13 / 20) | **100.0% (20 / 20)** | Eliminates wrong-version denials on eligible patients |
| Clear Exclusions | 15 | 60.0% (9 / 15) | **93.3% (14 / 15)**\* | Single non-match safely escalated to physician (`interrupt()`) |
| Mid-Year Policy Changes (H1 ↔ H2) | 8 | 62.5% (5 / 8) | **100.0% (8 / 8)** | SQL `effective_from <= service_date` removes vector collision |
| Incomplete / Ambiguous Charts | 7 | 0.0% (0 / 7) | **100.0% (7 / 7)** | 7/7 frozen in HITL queue instead of wrongful auto-denial |

\* _The single non-exact-match case out of 50 (`PA-SYN-032`, untreated positive QuantiFERON-TB Gold prior to Infliximab initiation) retrieved the exact H2 policy (`CMS-LCD-L35008@2025-H2`), emitted 0 unsupported citations and 0 PHI leaks, and conservatively escalated via `interrupt()` for attending physician review rather than issuing an automated denial — yielding **0 false approvals** and **0 false auto-denials** across all 50 cases._

> _Benchmark API Methodology Footnote: Executed live in `us-west-2` on AWS Bedrock Runtime (`llm_model_id=us.anthropic.claude-haiku-4-5-20251001-v1:0`, `embedding_model_id=amazon.titan-embed-text-v2:0`, 256-dim normalized vectors). End-to-end paced wall-clock p50/p95 including rate-limit backoff was `18,701.57 ms` / `179,719.53 ms`; pure Bedrock inference latency p50/p95 was `6,767.06 ms` / `9,935.39 ms`._

---

## Key Architectural Trade-Offs (ADRs)

1. **SQL-First Temporal Partitioning vs. Post-Retrieval Metadata Filtering:** Filtering `effective_from <= service_date <= effective_to` inside the PostgreSQL CTE *before* HNSW/BM25 ranking guarantees that a superseded amendment can never consume a top-k slot, trading negligible B-tree index overhead for 100.0% version determinism.
2. **2-Pass Propose + Critique (~4.3× Token Spend) vs. Single-Pass Classification:** Running an independent Critique pass adds \$0.0074/chart over naive RAG (\$0.0096 vs. \$0.0022), an intentional trade-off in regulated healthcare where a single wrongful auto-denial carries vastly higher clinical and CMS audit cost than sub-cent inference overhead.
3. **Deterministic Pre-LLM Regex/Lexical PHI Scrubber vs. NER-Only Redaction:** Deterministic Safe-Harbor scrubbing plus post-scrub `find_phi_leaks()` assertions guarantees predictable sub-millisecond latency and zero silent probabilistic misses across structured EHR headers and prose surnames.

---

## Repository Structure

```text
clinical-prior-auth-agent/
├── sql/
│   └── schema.sql                       # PostgreSQL + pgvector HNSW + tsvector GIN + RRF CTE + hitl_escalations DDL
├── data/
│   ├── cms_policies.json                # 5 CMS NCD/LCD procedures × 2 effective-date versions (2025-H1 & 2025-H2)
│   ├── policy_embeddings.json           # Real 256-dim normalized Amazon Titan Text Embeddings V2 vectors
│   ├── generate_synthetic_cases.py      # Deterministic 50-case synthetic clinical fixture generator
│   └── synthetic_cases.json             # 50 synthetic charts (20 approve, 15 exclude, 8 mid-year, 7 incomplete)
├── backend/
│   ├── app/
│   │   ├── bedrock_client.py            # AWS Bedrock Runtime wrapper (Claude Haiku 4.5 + Titan V2 + tenacity)
│   │   ├── phi_redactor.py              # Deterministic Safe-Harbor PHI scrubber + find_phi_leaks() verifier
│   │   ├── mcp_server.py                # FastMCP server + SQL-first temporal hybrid RRF + cross-encoder rerank
│   │   ├── graph.py                     # Compiled LangGraph StateGraph + PostgresSaver/MemorySaver + interrupt()
│   │   ├── baseline.py                  # Single-pass Naive Vector RAG baseline (live Bedrock Haiku 4.5)
│   │   ├── replay_client.py             # Recorded Bedrock trace transport for deterministic offline CI & demos
│   │   ├── telemetry.py                 # Langfuse + OpenTelemetry 5-span waterfall recorder
│   │   └── main.py                      # FastAPI REST API + OpenAPI docs
│   ├── lambda_handler.py                # AWS Lambda Function URL handler (LangGraph + rate-limiter)
│   └── requirements.txt
├── benchmarks/
│   ├── run_eval.py                      # Live AWS Bedrock 50-case trajectory evaluation harness
│   ├── live_bedrock_50cases.jsonl       # Raw per-case live AWS Bedrock traces (50 records)
│   └── results.json                     # Aggregated live Bedrock evaluation metrics
├── docs/
│   ├── architecture.excalidraw          # Editable Excalidraw v2 System & Data-Flow source
│   ├── architecture.svg                 # Crisp Excalidraw-style System Architecture SVG
│   ├── sequence_diagram.excalidraw      # Editable Excalidraw v2 Execution & HITL Sequence source
│   └── sequence_diagram.svg             # Crisp Excalidraw-style Execution Sequence SVG
├── web/
│   ├── index.html                       # Interactive Clinical Workbench, 2-tab Excalidraw viewer & eval dashboard
│   ├── architecture.svg                 # Deployed Excalidraw System Architecture SVG
│   └── sequence_diagram.svg             # Deployed Excalidraw Execution Sequence SVG
├── tests/
│   └── test_prior_auth.py               # Offline pytest suite + blocking clinical safety eval gate
├── scripts/
│   ├── generate_policy_embeddings.py    # Embeds all CMS clauses via Amazon Titan Text Embeddings V2
│   └── deploy_cloudfront.sh             # Packages x86_64 LangGraph Lambda + S3 OAC + CloudFront invalidation
├── .github/workflows/ci.yml             # GitHub Actions CI: pytest safety gate + frontend build
├── ARCHITECTURE.md                      # Detailed Mermaid diagrams & ADRs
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

### 2. Re-Run the Live AWS Bedrock 50-Case Trajectory Evaluation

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

# Terminal 2 (optional): Standalone FastMCP server
python3 -m backend.app.mcp_server
```

### 4. Deploy to AWS Lambda + Private S3 + CloudFront

```bash
chmod +x scripts/deploy_cloudfront.sh
./scripts/deploy_cloudfront.sh
```
