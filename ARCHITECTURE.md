# System Architecture — Auditable Clinical Prior-Authorization Agent

Production architecture for regulated healthcare prior authorization (CMS-0057-F Interoperability & Prior Authorization alignment, HIPAA Safe-Harbor PHI boundaries, temporal Medicare NCD/LCD versioning, and non-bypassable Human-in-the-Loop safety invariants).

> **Data Governance:** 100% synthetic clinical charts (`data/synthetic_cases.json`: fictional names, unassigned 900-series SSNs, 555 phone numbers, `.invalid` emails, synthetic MRNs) paired with public-style Medicare CMS NCD/LCD rules and real Amazon Titan Embed V2 vectors. Zero real PHI is processed or stored.

---

## 1. End-to-End LangGraph + FastMCP + AWS Bedrock Architecture

```mermaid
flowchart TD
    subgraph Intake["Clinical Intake Boundary (100% Synthetic Charts)"]
        RAW["Doctor Note + CPT + ICD-10 + Service Date<br/>(Name, DOB, MRN, 900-SSN, 555-Phone, Email, Address)"]
    end

    subgraph PHIBoundary["Deterministic HIPAA Safe-Harbor Boundary"]
        RED["PHI Redaction Middleware<br/>backend/app/phi_redactor.py"]
        LEAK{"Zero-Leak Assertion<br/>find_phi_leaks() == []"}
    end

    subgraph MCP["FastMCP Temporal Policy Server (backend/app/mcp_server.py)"]
        SQL["SQL-First Temporal Pre-Filter<br/>effective_from <= service_date<br/>AND (effective_to IS NULL OR effective_to >= service_date)"]
        HYB["Hybrid RAG + Rerank<br/>pgvector HNSW (Titan Embed V2 256d)<br/>+ tsvector GIN BM25 + RRF (k=60) + Rerank"]
        PG[("PostgreSQL + pgvector<br/>sql/schema.sql + data/policy_embeddings.json")]
    end

    subgraph Graph["Compiled LangGraph StateGraph (PostgresSaver / MemorySaver)"]
        RET["Node 1: retrieve<br/>PHI Scrub + FastMCP search_policies()"]
        PROP["Node 2: propose<br/>AWS Bedrock Claude Haiku 4.5<br/>Clause-by-clause review + verbatim spans"]
        CRIT["Node 3: critique<br/>AWS Bedrock Claude Haiku 4.5<br/>Audits missing prerequisites, stale labs,<br/>conflicting dates/readings & span integrity"]
        GATE{"Node 4: decide_or_escalate<br/>Hard Clinical Safety Invariant:<br/>Any Critic flag or missing/stale/conflict?"}
    end

    subgraph HITL["Checkpointed Outcomes & Observability"]
        APP["APPROVE<br/>All criteria met · 0 Critic flags"]
        DENY["DENY_CRITERIA_NOT_MET<br/>Complete, fresh, non-conflicting chart<br/>explicitly fails hard criterion"]
        INT["LangGraph interrupt(review_packet)<br/>Thread Frozen · Auto-Denial Blocked<br/>Resumed via Command(resume={decision, reviewer_id, rationale})"]
        OTEL["Langfuse & OpenTelemetry Trace<br/>5-Span Waterfall · 0 / 50 PHI Leaks Verified"]
    end

    RAW --> RED --> LEAK
    LEAK -->|"Redacted Clinical Note"| RET
    PG --> SQL --> HYB --> RET
    RET --> PROP --> CRIT --> GATE
    GATE -->|"0 Flags & All Met"| APP
    GATE -->|"0 Flags & Hard Fail"| DENY
    GATE -->|"Any Missing / Stale / Conflict"| INT
    RET -.-> OTEL
    PROP -.-> OTEL
    CRIT -.-> OTEL
    GATE -.-> OTEL
```

---

## 2. SQL-First Temporal Hybrid Retrieval (`sql/schema.sql` & `FastMCP`)

Why unfiltered vector RAG fails on mid-year CMS policy amendments: H1 (`2025-01-01..2025-06-30`) and H2 (`2025-07-01..2026-12-31`) clauses for the same CPT code share >85% clinical vocabulary. Pure cosine similarity over an unpartitioned vector index retrieves the wrong half-year amendment whenever the superseded or newer text happens to sit closer in embedding space.

Our `FastMCP` server (`backend/app/mcp_server.py`) enforces **SQL-first temporal isolation** before vector/lexical scoring:

1. **Temporal Predicate First:** `WHERE effective_from <= service_date AND (effective_to IS NULL OR effective_to >= service_date)` drops every non-effective version before ranking.
2. **Dense Vector Search:** Cosine distance over L2-normalized 256-dim `amazon.titan-embed-text-v2:0` vectors (`USING hnsw (embedding vector_cosine_ops)` in `pgvector`).
3. **Lexical Search:** BM25 / PostgreSQL `ts_rank_cd(search_tsv, websearch_to_tsquery(...))` with a `GIN` index on generated `tsvector`.
4. **Reciprocal Rank Fusion (RRF):** `1 / (60 + rank_vec) + 1 / (60 + rank_bm25)` followed by pairwise cross-encoder reranking over CPT/ICD alignment and clause-level overlap.

---

## 3. LangGraph `interrupt()` / `Command(resume=...)` HITL Lifecycle

```mermaid
stateDiagram-v2
    [*] --> retrieve
    retrieve --> propose: PHI redacted (0 leaks) + active CMS policy version
    propose --> critique: Bedrock Claude Haiku 4.5 clause assessments + verbatim spans
    critique --> decide_or_escalate: Bedrock Claude Haiku 4.5 audit flags

    decide_or_escalate --> COMPLETED_APPROVE: flags == 0 && all clauses MET
    decide_or_escalate --> COMPLETED_EXCLUSION: flags == 0 && complete chart UNMET
    decide_or_escalate --> INTERRUPTED_HITL: interrupt(cited_review_packet)

    INTERRUPTED_HITL --> APPROVED_BY_CLINICIAN: Command(resume=APPROVE)
    INTERRUPTED_HITL --> INFO_REQUESTED: Command(resume=REQUEST_ADDITIONAL_INFO)
    INTERRUPTED_HITL --> DENIED_BY_CLINICIAN: Command(resume=DENY_WITH_ATTESTATION)
```

---

## 4. Production Deployment Topology

- **Local / Containerized Stack (`Dockerfile` & `docker-compose.yml`):** FastAPI (`backend/app/main.py`) + standalone `FastMCP` policy server (`backend/app/mcp_server.py`) + PostgreSQL `pgvector` (`sql/schema.sql`) with `PostgresSaver` checkpointing.
- **AWS Serverless Production Deployment (`scripts/deploy_cloudfront.sh`):**
  - Private S3 origin (`clinical-auth-web-796330847946-us-west-2`) behind CloudFront OAC (`E1DEJQS65YRI2U`) serving the Clinical Emerald Journal UI (`web/index.html`) and `docs/architecture.svg`.
  - CloudFront `/api/*` behavior routing to AWS Lambda Python 3.12 (`clinical-auth-api-origin`, `backend/lambda_handler.py`) packaged with compiled `langgraph`, `tenacity`, and real `data/policy_embeddings.json`, with the `portfolio-bedrock-rate-limiter:2` DynamoDB budget guard layer attached.
