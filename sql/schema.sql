-- Clinical Prior-Authorization Agent — PostgreSQL + pgvector + tsvector Schema
-- Supports SQL-first temporal effective-date filtering, HNSW dense cosine search
-- (Amazon Titan Text Embeddings V2, 256-dim normalized), BM25/tsvector full-text
-- search with GIN indexing, Reciprocal Rank Fusion (RRF), and HITL review queues.

CREATE EXTENSION IF NOT EXISTS vector;

-- ---------------------------------------------------------------------------
-- 1. Temporal CMS NCD/LCD Policy Clauses (SQL-first effective-date isolation)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS policy_clauses (
    id              BIGSERIAL PRIMARY KEY,
    policy_id       TEXT NOT NULL,
    version_id      TEXT NOT NULL,
    clause_id       TEXT NOT NULL UNIQUE,
    title           TEXT NOT NULL,
    specialty       TEXT NOT NULL,
    cpt_code        TEXT NOT NULL,
    procedure_codes TEXT[] NOT NULL DEFAULT '{}',
    icd10_examples  TEXT[] NOT NULL DEFAULT '{}',
    effective_from  DATE NOT NULL,
    effective_to    DATE,
    amendment_summary TEXT NOT NULL DEFAULT '',
    clause_title    TEXT NOT NULL,
    clause_text     TEXT NOT NULL,
    verbatim_span   TEXT NOT NULL,
    required_evidence TEXT NOT NULL DEFAULT '',
    embedding       vector(256) NOT NULL,
    search_tsv      tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
        setweight(to_tsvector('english', coalesce(clause_title, '')), 'A') ||
        setweight(to_tsvector('english', coalesce(clause_text, '')), 'B') ||
        setweight(to_tsvector('english', coalesce(cpt_code, '')), 'A')
    ) STORED,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Temporal + CPT B-tree composite index for mandatory SQL-first pre-filtering
CREATE INDEX IF NOT EXISTS idx_policy_clauses_temporal_cpt
    ON policy_clauses (cpt_code, effective_from, effective_to);

-- HNSW cosine similarity index for 256-dim Amazon Titan Embed Text V2 vectors
CREATE INDEX IF NOT EXISTS idx_policy_clauses_embedding_hnsw
    ON policy_clauses
    USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- GIN full-text index for BM25/ts_rank_cd lexical scoring
CREATE INDEX IF NOT EXISTS idx_policy_clauses_search_tsv
    ON policy_clauses
    USING gin (search_tsv);

-- ---------------------------------------------------------------------------
-- 2. Reference SQL-First Temporal Hybrid RRF Query (executed by FastMCP)
-- ---------------------------------------------------------------------------
-- Parameters:
--   $1: service_date (DATE)
--   $2: cpt_code     (TEXT, optional — NULL matches all active CPTs)
--   $3: query_vec    (vector(256) from amazon.titan-embed-text-v2:0)
--   $4: query_text   (TEXT, PHI-redacted clinical query)
--   $5: rrf_k        (INT, default 60)
--   $6: top_k        (INT, default 8)
--
-- WITH active_clauses AS (
--     SELECT *
--     FROM policy_clauses
--     WHERE effective_from <= $1::date
--       AND (effective_to IS NULL OR effective_to >= $1::date)
--       AND ($2::text IS NULL OR $2::text = ANY(procedure_codes) OR cpt_code = $2::text)
-- ),
-- vec_ranked AS (
--     SELECT
--         clause_id,
--         1 - (embedding <=> $3::vector) AS cosine_similarity,
--         ROW_NUMBER() OVER (ORDER BY embedding <=> $3::vector ASC) AS rank_vec
--     FROM active_clauses
-- ),
-- lex_ranked AS (
--     SELECT
--         clause_id,
--         ts_rank_cd(search_tsv, websearch_to_tsquery('english', $4)) AS bm25_score,
--         ROW_NUMBER() OVER (ORDER BY ts_rank_cd(search_tsv, websearch_to_tsquery('english', $4)) DESC) AS rank_bm25
--     FROM active_clauses
-- )
-- SELECT
--     a.policy_id,
--     a.version_id,
--     a.clause_id,
--     a.title,
--     a.effective_from,
--     a.effective_to,
--     a.clause_title,
--     a.clause_text,
--     a.verbatim_span,
--     a.required_evidence,
--     v.cosine_similarity,
--     l.bm25_score,
--     (1.0 / ($5 + v.rank_vec)) + (1.0 / ($5 + l.rank_bm25)) AS rrf_score
-- FROM active_clauses a
-- JOIN vec_ranked v USING (clause_id)
-- JOIN lex_ranked l USING (clause_id)
-- ORDER BY rrf_score DESC
-- LIMIT $6;

-- ---------------------------------------------------------------------------
-- 3. HITL Review Queue & Audit Trace Ledger (complements LangGraph PostgresSaver)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hitl_escalations (
    escalation_id       TEXT PRIMARY KEY,
    thread_id           TEXT NOT NULL UNIQUE,
    case_id             TEXT NOT NULL,
    service_date        DATE NOT NULL,
    cpt_code            TEXT NOT NULL,
    procedure_name      TEXT NOT NULL,
    policy_version_id   TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
    priority            TEXT NOT NULL DEFAULT 'HIGH',
    recommended_action  TEXT NOT NULL,
    review_packet_json  JSONB NOT NULL,
    reviewer_decision   TEXT,
    reviewer_id         TEXT,
    reviewer_rationale  TEXT,
    resolved_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_traces (
    trace_id            TEXT PRIMARY KEY,
    thread_id           TEXT NOT NULL,
    case_id             TEXT NOT NULL,
    workflow            TEXT NOT NULL,
    model_id            TEXT NOT NULL,
    total_duration_ms   DOUBLE PRECISION NOT NULL,
    input_tokens        INTEGER NOT NULL DEFAULT 0,
    output_tokens       INTEGER NOT NULL DEFAULT 0,
    cost_usd            DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    phi_zero_leaks      BOOLEAN NOT NULL,
    trace_json          JSONB NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
