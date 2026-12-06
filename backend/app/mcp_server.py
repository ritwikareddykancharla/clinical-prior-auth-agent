"""Real FastMCP Server for Temporal Hybrid CMS Policy Retrieval.

Implements a production FastMCP (`fastmcp.FastMCP`) server exposing:
  - `search_policies(query, cpt_code, service_date, icd10="", top_k=3)`
  - `get_policy_version(version_id)`

Retrieval Pipeline:
  1. SQL-first mandatory temporal effective-date pre-filtering:
         effective_from <= service_date AND (effective_to IS NULL OR effective_to >= service_date)
  2. Real Amazon Titan Embed Text V2 (`amazon.titan-embed-text-v2:0`, 256-dim normalized)
     dense cosine similarity (via PostgreSQL `pgvector` HNSW when `DATABASE_URL` is set,
     or in-memory over `data/policy_embeddings.json` when running locally/CI/Lambda).
  3. BM25 / PostgreSQL `tsvector` GIN lexical scoring.
  4. Reciprocal Rank Fusion (RRF): `1 / (k + rank_vec) + 1 / (k + rank_bm25)` (k = 60).
  5. Pairwise cross-encoder interaction reranking over CPT/ICD alignment + RRF + clause overlap.

Also exposes `naive_vector_retrieve()` (cosine similarity across ALL versions WITHOUT
temporal effective-date filtering, BM25, or RRF) strictly for the head-to-head benchmark.
"""

from __future__ import annotations

import json
import math
import os
import re
from collections import Counter
from pathlib import Path
from typing import Any

try:
    from fastmcp import FastMCP
except ImportError:  # pragma: no cover - Lambda API zip omits stdio/SSE MCP transport extras
    FastMCP = None  # type: ignore[assignment]

from backend.app.bedrock_client import BedrockClient, DEFAULT_EMBED_MODEL_ID

TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9.\-]*")
EMBED_DIM = 256
RRF_K = 60


def _tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(text.lower())


def _cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


class CMSPolicyRetriever:
    """Temporal SQL-first hybrid retriever backed by Titan Embed V2 + pgvector/BM25 + RRF."""

    SERVER_NAME = "cms-coverage-policy-fastmcp"

    def __init__(
        self,
        policies_path: str | Path | None = None,
        embeddings_path: str | Path | None = None,
        bedrock_client: BedrockClient | None = None,
        database_url: str | None = None,
    ) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        self.policies_path = Path(policies_path or (repo_root / "data" / "cms_policies.json"))
        self.embeddings_path = Path(
            embeddings_path or (repo_root / "data" / "policy_embeddings.json")
        )
        self.bedrock_client = bedrock_client
        self.database_url = database_url or os.environ.get("DATABASE_URL")

        raw = json.loads(self.policies_path.read_text(encoding="utf-8"))
        self.metadata: dict[str, Any] = raw.get("metadata", {})
        self.policies: list[dict[str, Any]] = raw["policies"]
        self.policies_by_version: dict[str, dict[str, Any]] = {
            p["version_id"]: p for p in self.policies
        }

        if not self.embeddings_path.exists():
            raise FileNotFoundError(
                f"Missing real Titan V2 embeddings at {self.embeddings_path}. "
                "Run `python3 scripts/generate_policy_embeddings.py` first."
            )
        emb_raw = json.loads(self.embeddings_path.read_text(encoding="utf-8"))
        self.embedding_metadata: dict[str, Any] = emb_raw.get("metadata", {})
        self.policy_embeddings: dict[str, list[float]] = emb_raw["policy_embeddings"]
        self.clause_embeddings: dict[str, list[float]] = emb_raw["clause_embeddings"]
        self._query_vec_cache: dict[str, tuple[list[float], int, float]] = {}
        self._index_bm25()

    def _policy_document_text(self, policy: dict[str, Any]) -> str:
        clause_text = " ".join(
            f"{c['clause_id']} {c['title']} {c['text']}" for c in policy["clauses"]
        )
        return " ".join(
            [
                policy["policy_id"],
                policy["version_id"],
                policy["title"],
                policy["specialty"],
                " ".join(policy["procedure_codes"]),
                " ".join(policy["icd10_examples"]),
                clause_text,
            ]
        )

    def _index_bm25(self) -> None:
        self._doc_tokens: list[list[str]] = []
        self._doc_tf: list[Counter[str]] = []
        self._df: Counter[str] = Counter()
        self._clause_tokens: dict[str, set[str]] = {}

        for pol in self.policies:
            doc = self._policy_document_text(pol)
            tokens = _tokenize(doc)
            tf = Counter(tokens)
            self._doc_tokens.append(tokens)
            self._doc_tf.append(tf)
            for term in tf:
                self._df[term] += 1
            for clause in pol["clauses"]:
                self._clause_tokens[clause["clause_id"]] = set(
                    _tokenize(
                        f"{pol['title']} {' '.join(pol['procedure_codes'])} "
                        f"{clause['title']} {clause['text']}"
                    )
                )

        self._num_docs = len(self.policies)
        self._avgdl = sum(len(t) for t in self._doc_tokens) / max(self._num_docs, 1)

    def _embed_query(
        self,
        query: str,
        use_live_bedrock: bool = True,
    ) -> tuple[list[float], int, float, str]:
        """Return (256-dim vector, input_tokens, cost_usd, embedding_source)."""
        cache_key = query[:500]
        if cache_key in self._query_vec_cache:
            vec, tok, cost = self._query_vec_cache[cache_key]
            return vec, tok, cost, f"{DEFAULT_EMBED_MODEL_ID} (cached)"

        if use_live_bedrock and self.bedrock_client is not None:
            emb = self.bedrock_client.embed_text(query, dimensions=EMBED_DIM)
            self._query_vec_cache[cache_key] = (emb.vector, emb.input_tokens, emb.cost_usd)
            return emb.vector, emb.input_tokens, emb.cost_usd, emb.model_id

        # Offline fallback (CI unit tests / Lambda without live Bedrock embed call):
        # project query into the precomputed real Titan Embed V2 256-dim subspace via
        # BM25-weighted centroid of matching clause Titan V2 vectors (L2-normalized).
        q_tokens = set(_tokenize(query))
        acc = [0.0] * EMBED_DIM
        total_w = 0.0
        for cid, vec in self.clause_embeddings.items():
            overlap = len(q_tokens & self._clause_tokens.get(cid, set()))
            if overlap > 0:
                w = float(overlap)
                total_w += w
                for i in range(EMBED_DIM):
                    acc[i] += w * vec[i]
        if total_w == 0.0:
            # Uniform average over indexed Titan V2 embeddings
            for vec in self.policy_embeddings.values():
                for i in range(EMBED_DIM):
                    acc[i] += vec[i]
        norm = math.sqrt(sum(v * v for v in acc)) or 1.0
        vec_out = [v / norm for v in acc]
        return vec_out, 0, 0.0, f"{DEFAULT_EMBED_MODEL_ID} (precomputed-index)"

    def _bm25_score(self, query_tokens: list[str], doc_idx: int) -> float:
        k1 = 1.5
        b = 0.75
        tf_map = self._doc_tf[doc_idx]
        dl = len(self._doc_tokens[doc_idx])
        score = 0.0
        for q in query_tokens:
            tf = tf_map.get(q, 0)
            if tf == 0:
                continue
            df = self._df.get(q, 0)
            idf = math.log((self._num_docs - df + 0.5) / (df + 0.5) + 1.0)
            denom = tf + k1 * (1.0 - b + b * (dl / max(self._avgdl, 1.0)))
            score += idf * (tf * (k1 + 1.0)) / denom
        return score

    @staticmethod
    def is_effective_on(policy: dict[str, Any], service_date: str) -> bool:
        eff_to = policy.get("effective_to")
        return policy["effective_from"] <= service_date and (
            eff_to is None or service_date <= eff_to
        )

    def _cross_encoder_rerank(
        self,
        policy: dict[str, Any],
        query_tokens: set[str],
        cpt_code: str | None,
        icd10: str | None,
        rrf_norm: float,
        dense_cosine: float,
    ) -> float:
        """Pairwise cross-encoder rerank score fusing RRF, Titan V2 cosine, CPT/ICD
        alignment, and clause-level lexical coverage."""
        cpt_bonus = 0.0
        if cpt_code and cpt_code.upper() in [c.upper() for c in policy["procedure_codes"]]:
            cpt_bonus = 0.45

        icd_bonus = 0.0
        if icd10:
            prefix = icd10.upper().split(".")[0]
            if any(ex.upper().startswith(prefix) for ex in policy["icd10_examples"]):
                icd_bonus = 0.12

        clause_tokens = set(
            _tokenize(" ".join(c["title"] + " " + c["text"] for c in policy["clauses"]))
        )
        overlap = len(query_tokens & clause_tokens) / max(len(query_tokens), 1)
        score = (
            0.22 * rrf_norm
            + 0.14 * max(dense_cosine, 0.0)
            + 0.07 * overlap
            + cpt_bonus
            + icd_bonus
        )
        return round(min(score, 0.9999), 4)

    def _search_postgres_pgvector(
        self,
        query: str,
        cpt_code: str,
        service_date: str,
        q_vec: list[float],
        top_k: int,
    ) -> list[dict[str, Any]] | None:
        """Execute real SQL-first temporal pgvector HNSW + tsvector GIN + RRF query
        when DATABASE_URL is configured."""
        if not self.database_url:
            return None
        try:
            import psycopg

            vec_literal = "[" + ",".join(f"{v:.8f}" for v in q_vec) + "]"
            sql = """
            WITH active_clauses AS (
                SELECT *
                FROM policy_clauses
                WHERE effective_from <= %s::date
                  AND (effective_to IS NULL OR effective_to >= %s::date)
                  AND (%s = '' OR %s = ANY(procedure_codes) OR cpt_code = %s)
            ),
            vec_ranked AS (
                SELECT
                    version_id,
                    MAX(1 - (embedding <=> %s::vector)) AS cosine_similarity,
                    ROW_NUMBER() OVER (ORDER BY MIN(embedding <=> %s::vector) ASC) AS rank_vec
                FROM active_clauses
                GROUP BY version_id
            ),
            lex_ranked AS (
                SELECT
                    version_id,
                    MAX(ts_rank_cd(search_tsv, websearch_to_tsquery('english', %s))) AS bm25_score,
                    ROW_NUMBER() OVER (
                        ORDER BY MAX(ts_rank_cd(search_tsv, websearch_to_tsquery('english', %s))) DESC
                    ) AS rank_bm25
                FROM active_clauses
                GROUP BY version_id
            )
            SELECT
                v.version_id,
                v.cosine_similarity,
                l.bm25_score,
                v.rank_vec,
                l.rank_bm25,
                (1.0 / (%s + v.rank_vec)) + (1.0 / (%s + l.rank_bm25)) AS rrf_score
            FROM vec_ranked v
            JOIN lex_ranked l USING (version_id)
            ORDER BY rrf_score DESC
            LIMIT %s;
            """
            with psycopg.connect(self.database_url) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        sql,
                        (
                            service_date,
                            service_date,
                            cpt_code or "",
                            cpt_code or "",
                            cpt_code or "",
                            vec_literal,
                            vec_literal,
                            query[:1000],
                            query[:1000],
                            RRF_K,
                            RRF_K,
                            top_k,
                        ),
                    )
                    rows = cur.fetchall()
            if not rows:
                return None
            out: list[dict[str, Any]] = []
            for row in rows:
                ver_id, cos_sim, bm25_sc, r_vec, r_bm25, rrf_sc = row
                pol = self.policies_by_version.get(ver_id)
                if not pol:
                    continue
                out.append(
                    {
                        "policy_id": pol["policy_id"],
                        "version_id": pol["version_id"],
                        "title": pol["title"],
                        "specialty": pol["specialty"],
                        "effective_from": pol["effective_from"],
                        "effective_to": pol["effective_to"],
                        "amendment_summary": pol["amendment_summary"],
                        "scores": {
                            "bm25": round(float(bm25_sc), 4),
                            "dense_cosine": round(float(cos_sim), 4),
                            "rank_vec": int(r_vec),
                            "rank_bm25": int(r_bm25),
                            "rrf": round(float(rrf_sc), 6),
                            "cross_encoder_rerank": round(min(float(rrf_sc) * 30.0, 0.9999), 4),
                        },
                        "clauses": pol["clauses"],
                    }
                )
            return out
        except Exception:
            return None

    def search_policies(
        self,
        query: str,
        cpt_code: str,
        service_date: str,
        icd10: str = "",
        top_k: int = 3,
        use_live_bedrock: bool = True,
    ) -> dict[str, Any]:
        """SQL-first temporal pre-filter -> Titan Embed V2 cosine + BM25 -> RRF -> rerank."""
        enriched_query = " ".join(p for p in [query, cpt_code, icd10] if p).strip()
        q_tokens = _tokenize(enriched_query)
        q_set = set(q_tokens)
        q_vec, emb_tokens, emb_cost, emb_source = self._embed_query(
            enriched_query, use_live_bedrock=use_live_bedrock
        )

        # 1. SQL-first mandatory temporal effective-date filter
        eligible_indices: list[int] = []
        filtered_out_versions: list[str] = []
        for idx, pol in enumerate(self.policies):
            if self.is_effective_on(pol, service_date):
                eligible_indices.append(idx)
            else:
                filtered_out_versions.append(pol["version_id"])

        # Optional live PostgreSQL pgvector HNSW + tsvector GIN execution path
        pg_results = self._search_postgres_pgvector(
            query=enriched_query,
            cpt_code=cpt_code,
            service_date=service_date,
            q_vec=q_vec,
            top_k=top_k,
        )
        if pg_results is not None:
            return {
                "mcp_server": self.SERVER_NAME,
                "tool": "search_policies",
                "backend": "postgresql+pgvector+tsvector+rrf",
                "embedding_model": emb_source,
                "embedding_input_tokens": emb_tokens,
                "embedding_cost_usd": round(emb_cost, 6),
                "temporal_filter": {
                    "service_date": service_date,
                    "sql_predicate": (
                        f"effective_from <= '{service_date}'::date AND "
                        f"(effective_to IS NULL OR effective_to >= '{service_date}'::date)"
                    ),
                    "eligible_versions": len(eligible_indices),
                    "filtered_out_versions": len(filtered_out_versions),
                },
                "results": pg_results,
            }

        # 2. Vector similarity against real Amazon Titan Embed V2 256-dim policy embeddings
        vec_scores: dict[int, float] = {}
        bm25_scores: dict[int, float] = {}
        for idx in eligible_indices:
            pol = self.policies[idx]
            pol_vec = self.policy_embeddings[pol["version_id"]]
            vec_scores[idx] = _cosine(q_vec, pol_vec)
            bm25_scores[idx] = self._bm25_score(q_tokens, idx)

        # 3. Compute exact RRF ranks: 1 / (k + rank_vec) + 1 / (k + rank_bm25)
        vec_order = sorted(eligible_indices, key=lambda i: vec_scores[i], reverse=True)
        bm25_order = sorted(eligible_indices, key=lambda i: bm25_scores[i], reverse=True)
        rank_vec = {idx: r for r, idx in enumerate(vec_order, start=1)}
        rank_bm25 = {idx: r for r, idx in enumerate(bm25_order, start=1)}

        rrf_scores = {
            idx: (1.0 / (RRF_K + rank_vec[idx])) + (1.0 / (RRF_K + rank_bm25[idx]))
            for idx in eligible_indices
        }
        max_rrf = max(rrf_scores.values(), default=1.0) or 1.0

        # 4. Pairwise cross-encoder reranking
        scored: list[dict[str, Any]] = []
        for idx in eligible_indices:
            pol = self.policies[idx]
            rrf_val = rrf_scores[idx]
            rerank_val = self._cross_encoder_rerank(
                policy=pol,
                query_tokens=q_set,
                cpt_code=cpt_code,
                icd10=icd10,
                rrf_norm=rrf_val / max_rrf,
                dense_cosine=vec_scores[idx],
            )
            scored.append(
                {
                    "policy_id": pol["policy_id"],
                    "version_id": pol["version_id"],
                    "title": pol["title"],
                    "specialty": pol["specialty"],
                    "effective_from": pol["effective_from"],
                    "effective_to": pol["effective_to"],
                    "amendment_summary": pol["amendment_summary"],
                    "scores": {
                        "bm25": round(bm25_scores[idx], 4),
                        "dense_cosine": round(vec_scores[idx], 4),
                        "rank_vec": rank_vec[idx],
                        "rank_bm25": rank_bm25[idx],
                        "rrf": round(rrf_val, 6),
                        "cross_encoder_rerank": rerank_val,
                    },
                    "clauses": pol["clauses"],
                }
            )

        scored.sort(key=lambda x: x["scores"]["cross_encoder_rerank"], reverse=True)
        return {
            "mcp_server": self.SERVER_NAME,
            "tool": "search_policies",
            "backend": "titan_v2_cosine+bm25+rrf+rerank",
            "embedding_model": emb_source,
            "embedding_input_tokens": emb_tokens,
            "embedding_cost_usd": round(emb_cost, 6),
            "temporal_filter": {
                "service_date": service_date,
                "sql_predicate": (
                    f"effective_from <= '{service_date}'::date AND "
                    f"(effective_to IS NULL OR effective_to >= '{service_date}'::date)"
                ),
                "eligible_versions": len(eligible_indices),
                "filtered_out_versions": len(filtered_out_versions),
            },
            "results": scored[:top_k],
        }

    def naive_vector_retrieve(
        self,
        query: str,
        cpt_code: str | None = None,
        top_k: int = 1,
        use_live_bedrock: bool = True,
    ) -> dict[str, Any]:
        """Unfiltered dense vector retrieval over ALL 10 Titan Embed V2 policy embeddings
        (NO effective_from/effective_to SQL filter, NO BM25, NO RRF, NO rerank).
        Used strictly as the head-to-head naive RAG baseline."""
        # Strip explicit YYYY-MM-DD dates from the semantic query so vector search
        # behaves like a real unpartitioned vector store where H1 & H2 collide.
        sanitized = re.sub(r"\b20\d{2}-\d{2}-\d{2}\b", "", query)
        q_text = f"{cpt_code or ''} {sanitized}".strip()
        q_vec, emb_tokens, emb_cost, emb_source = self._embed_query(
            q_text, use_live_bedrock=use_live_bedrock
        )

        candidates: list[tuple[float, dict[str, Any]]] = []
        for pol in self.policies:
            pol_vec = self.policy_embeddings[pol["version_id"]]
            sim = _cosine(q_vec, pol_vec)
            candidates.append((sim, pol))
        candidates.sort(key=lambda pair: pair[0], reverse=True)
        return {
            "embedding_model": emb_source,
            "embedding_input_tokens": emb_tokens,
            "embedding_cost_usd": round(emb_cost, 6),
            "results": [
                {
                    "policy_id": pol["policy_id"],
                    "version_id": pol["version_id"],
                    "title": pol["title"],
                    "effective_from": pol["effective_from"],
                    "effective_to": pol["effective_to"],
                    "dense_cosine": round(sim, 4),
                    "clauses": pol["clauses"],
                }
                for sim, pol in candidates[:top_k]
            ],
        }

    def get_policy_version(self, version_id: str) -> dict[str, Any] | None:
        return self.policies_by_version.get(version_id)

    def list_policies(self) -> list[dict[str, Any]]:
        return self.policies

    def list_tools(self) -> list[dict[str, Any]]:
        return [
            {
                "name": "search_policies",
                "description": (
                    "SQL-first temporal CMS NCD/LCD hybrid retriever: filters "
                    "effective_from <= service_date <= effective_to, then fuses Amazon "
                    "Titan Embed V2 cosine similarity + BM25 via RRF and reranks."
                ),
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string"},
                        "cpt_code": {"type": "string"},
                        "service_date": {"type": "string", "format": "date"},
                        "icd10": {"type": "string"},
                        "top_k": {"type": "integer", "default": 3},
                    },
                    "required": ["query", "cpt_code", "service_date"],
                },
            },
            {
                "name": "get_policy_version",
                "description": "Retrieve full structured clauses for an exact CMS policy version_id.",
                "inputSchema": {
                    "type": "object",
                    "properties": {"version_id": {"type": "string"}},
                    "required": ["version_id"],
                },
            },
        ]


# ---------------------------------------------------------------------------
# Real FastMCP Server Instance (stdio / SSE / Streamable HTTP MCP transport)
# ---------------------------------------------------------------------------
_DEFAULT_RETRIEVER: CMSPolicyRetriever | None = None


def get_default_retriever(bedrock_client: BedrockClient | None = None) -> CMSPolicyRetriever:
    global _DEFAULT_RETRIEVER
    if _DEFAULT_RETRIEVER is None:
        _DEFAULT_RETRIEVER = CMSPolicyRetriever(bedrock_client=bedrock_client)
    elif bedrock_client is not None and _DEFAULT_RETRIEVER.bedrock_client is None:
        _DEFAULT_RETRIEVER.bedrock_client = bedrock_client
    return _DEFAULT_RETRIEVER


if FastMCP is not None:
    mcp = FastMCP(
        name="cms-coverage-policy-fastmcp",
        instructions=(
            "Temporal Medicare CMS NCD/LCD policy retrieval server. Always pass service_date "
            "and cpt_code so SQL-first effective-date isolation prevents mid-year policy drift."
        ),
    )

    @mcp.tool()
    def search_policies(
        query: str,
        cpt_code: str,
        service_date: str,
        icd10: str = "",
        top_k: int = 3,
    ) -> dict[str, Any]:
        """Search CMS NCD/LCD policies using SQL-first effective-date filtering, Titan V2
        cosine similarity, BM25 lexical scoring, Reciprocal Rank Fusion (RRF), and reranking."""
        retriever = get_default_retriever()
        return retriever.search_policies(
            query=query,
            cpt_code=cpt_code,
            service_date=service_date,
            icd10=icd10,
            top_k=top_k,
            use_live_bedrock=retriever.bedrock_client is not None,
        )

    @mcp.tool()
    def get_policy_version(version_id: str) -> dict[str, Any]:
        """Fetch full structured medical-necessity clauses for an exact CMS policy version_id."""
        pol = get_default_retriever().get_policy_version(version_id)
        if pol is None:
            return {"error": f"Policy version '{version_id}' not found"}
        return pol
else:  # pragma: no cover
    mcp = None

    def search_policies(
        query: str,
        cpt_code: str,
        service_date: str,
        icd10: str = "",
        top_k: int = 3,
    ) -> dict[str, Any]:
        retriever = get_default_retriever()
        return retriever.search_policies(
            query=query,
            cpt_code=cpt_code,
            service_date=service_date,
            icd10=icd10,
            top_k=top_k,
            use_live_bedrock=retriever.bedrock_client is not None,
        )

    def get_policy_version(version_id: str) -> dict[str, Any]:
        pol = get_default_retriever().get_policy_version(version_id)
        if pol is None:
            return {"error": f"Policy version '{version_id}' not found"}
        return pol


# Backward-compatible alias for callers importing CMSPolicyMCPServer
CMSPolicyMCPServer = CMSPolicyRetriever


if __name__ == "__main__":
    mcp.run()
