# System Architecture — Auditable Healthcare Prior-Authorization Agent

This repository implements a production-grade, auditable clinical prior-authorization decision engine targeting regulated healthcare AI workloads (CMS-0057-F Interoperability & Prior Authorization alignment, HIPAA Safe-Harbor PHI boundaries, and deterministic human-in-the-loop safety invariants).

> **Data Governance:** 100% synthetic clinical charts (fictional names, 900-series unassigned SSNs, 555 phone numbers, synthetic MRNs) + public-style Medicare CMS NCD/LCD coverage criteria. Zero real PHI.

---

## 1. End-to-End LangGraph + MCP + PHI Redaction Architecture

```mermaid
flowchart TD
    subgraph Intake["Clinical Intake Boundary (100% Synthetic Fixtures)"]
        RAW["Synthetic Patient Chart + Labs + DOS<br/>(Name, DOB, MRN, 900-SSN, 555-Phone, Address)"]
    end

    subgraph PHIBoundary["HIPAA Safe-Harbor Redaction Boundary"]
        RED["Deterministic PHI Redactor<br/>backend/app/phi_redactor.py"]
        LEAK{"Zero-Leak Assertion<br/>find_phi_leaks() == []"}
    end

    subgraph MCP["MCP Policy Retrieval Server (cms-coverage-policy-mcp)"]
        TEMP["Mandatory Temporal Filter<br/>effective_from <= service_date <= effective_to"]
        HYB["Hybrid Retrieval Engine<br/>BM25 Lexical + Dense256 Cosine + Cross-Encoder Rerank"]
        CORPUS[("Versioned CMS NCD/LCD Corpus<br/>5 Procedures × H1/H2 Amendments")]
    end

    subgraph Graph["LangGraph 3-Node State Machine (SQLite Checkpointed)"]
        PROP["Node 1: Proposer<br/>Evaluates every active clause<br/>Emits verbatim (policy_id, version_id, clause_id, span)"]
        CRIT["Node 2: Critic<br/>Audits temporal match, verbatim spans,<br/>lab freshness windows, & clinical conflicts"]
        GATE{"Node 3: Escalation Gate<br/>Hard Safety Invariant:<br/>Any Critic flag or missing lab?"}
    end

    subgraph Outputs["Auditable Outcomes & Persistence"]
        APP["APPROVE<br/>All criteria met · 0 Critic flags"]
        DENY["DENY_CRITERIA_NOT_MET<br/>Complete, fresh, non-conflicting chart<br/>explicitly fails hard threshold"]
        HITL["ESCALATE_HITL (PAUSED)<br/>Auto-Denial Blocked · Clinician Review Packet"]
        DB[("SQLite Checkpoint & Queue DB<br/>checkpoints · escalations · traces")]
        OTEL["OpenTelemetry / LangFuse Trace<br/>5-Span Waterfall · 0 PHI Leaks Verified"]
    end

    RAW --> RED --> LEAK
    LEAK -->|"Redacted Clinical Note"| TEMP
    CORPUS --> TEMP --> HYB --> PROP
    PROP --> CRIT --> GATE
    GATE -->|"0 Flags & All Met"| APP
    GATE -->|"0 Flags & Hard Fail"| DENY
    GATE -->|"Any Missing / Stale / Conflict"| HITL
    APP --> DB
    DENY --> DB
    HITL --> DB
    RED -.-> OTEL
    HYB -.-> OTEL
    PROP -.-> OTEL
    CRIT -.-> OTEL
    GATE -.-> OTEL
    OTEL --> DB
```

---

## 2. Mid-Year CMS Policy Amendment Flow (Temporal Isolation)

Why Single-Pass Naive Vector RAG fails on mid-year rule changes: dense embeddings over an unpartitioned corpus match overlapping clinical vocabulary across both H1 and H2 policy versions, retrieving the wrong amendment on **46.2% (6/13)** of mid-year cases.

```mermaid
sequenceDiagram
    participant Client as Clinical UI / API
    participant PHI as PHI Redactor
    participant MCP as MCP Policy Server
    participant LG as LangGraph (Proposer→Critic→Gate)
    participant DB as SQLite HITL Store

    Client->>PHI: Submit PA-SYN-028 (Lumbar MRI, 5 wks PT, ODI 42, DOS 2025-07-15)
    PHI->>PHI: Scrub Name, DOB, MRN, SSN, Phone, Address (6 tokens)
    PHI->>MCP: search_cms_policies(redacted_note, service_date="2025-07-15", cpt="72148")
    MCP->>MCP: Filter effective_from <= "2025-07-15" <= effective_to (drops 5 H1 versions)
    MCP->>MCP: BM25 + Dense256 Cosine + Cross-Encoder Rerank
    MCP-->>LG: CMS-NCD-220.6@2025-H2 (4-wk PT rule + ODI >= 30)
    LG->>LG: Proposer evaluates 4 clauses with verbatim spans
    LG->>LG: Critic verifies H2 effective dates, 4/4 spans, X-ray < 180d -> 0 flags
    LG->>DB: Persist COMPLETED checkpoint + 0-PHI OTel trace
    LG-->>Client: APPROVE (under H2; identical 5-wk PT chart on 2025-06-20 fails H1)
```

---

## 3. Clinical Safety Invariant (Zero Auto-Denials on Incomplete or Ambiguous Charts)

```mermaid
stateDiagram-v2
    [*] --> PHIRedaction
    PHIRedaction --> MCPTemporalRetrieve: 0 PHI leaks verified
    MCPTemporalRetrieve --> Proposer: Active effective-date policy
    Proposer --> Critic: Draft criteria + verbatim citations
    Critic --> EscalationGate: Audit flags (0..N)

    EscalationGate --> COMPLETED_APPROVE: flags == 0 && all_criteria_met
    EscalationGate --> COMPLETED_NON_COVERAGE: flags == 0 && hard_threshold_unmet
    EscalationGate --> PAUSED_FOR_CLINICIAN: flags > 0 (missing / stale / conflict / nuance)

    PAUSED_FOR_CLINICIAN --> APPROVED_BY_CLINICIAN: MD approves exception
    PAUSED_FOR_CLINICIAN --> INFO_REQUESTED: MD issues provider RFI
    PAUSED_FOR_CLINICIAN --> DENIED_BY_CLINICIAN: MD signs clinical attestation
```

---

## 4. Deployment Topology (Local Docker & Serverless AWS CloudFront + Lambda)

- **Local Full-Stack:** FastAPI (`backend/app/main.py` on `:8000`) + Create UI Pro React/Vite SPA (`frontend/` on `:5173`) with `/api` proxy and SQLite persistence (`data/prior_auth_checkpoints.db`).
- **AWS CloudFront Production Pattern (`scripts/deploy_cloudfront.sh`):**
  - Private S3 bucket (`clinical-auth-web-${ACCOUNT_ID}-${AWS_REGION}`) behind CloudFront Origin Access Control (`clinical-auth-oac`) serving `frontend/dist/`.
  - CloudFront `/api/*` behavior routing directly to a zero-dependency Python 3.12 AWS Lambda Function URL (`clinical-auth-api-origin`, handler `backend.lambda_handler.lambda_handler`) running the identical `phi_redactor`, `mcp_server`, `graph`, and SQLite `/tmp` checkpoint modules.
