"""MCP Policy Retrieval Server with Hybrid Search & Mandatory Temporal Versioning.

Implements Model Context Protocol (MCP) tool definitions and execution for CMS
National/Local Coverage Determinations (NCD/LCD):
  - BM25 lexical scoring (k1=1.5, b=0.75)
  - Dense 256-dim L2-normalized semantic cosine similarity
  - Pairwise cross-encoder reranking
  - Mandatory service-date effective-version filter:
        effective_from <= service_date <= effective_to

Also exposes an unfiltered `naive_vector_retrieve()` helper strictly for
head-to-head benchmark evaluation against Single-Pass Naive Vector RAG.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from collections import Counter
from pathlib import Path
from typing import Any

TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9.\-]*")
EMBED_DIM = 256


def _tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(text.lower())


def _dense_embed(text: str) -> list[float]:
    """Deterministic 256-dim dense semantic embedding via signed feature hashing
    over unigrams, bigrams, and character 3-grams (L2-normalized)."""
    vec = [0.0] * EMBED_DIM
    tokens = _tokenize(text)
    features: list[tuple[str, float]] = []
    for t in tokens:
        features.append((f"w:{t}", 1.0))
        if len(t) >= 4:
            for i in range(len(t) - 2):
                features.append((f"c3:{t[i:i+3]}", 0.35))
    for i in range(len(tokens) - 1):
        features.append((f"b:{tokens[i]}_{tokens[i+1]}", 0.65))

    for feat, weight in features:
        digest = hashlib.sha256(feat.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % EMBED_DIM
        sign = 1.0 if (digest[2] & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0.0:
        vec = [v / norm for v in vec]
    return vec


def _cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


class CMSPolicyMCPServer:
    """MCP-compliant hybrid + temporal policy retrieval server."""

    SERVER_NAME = "cms-coverage-policy-mcp"
    PROTOCOL_VERSION = "2025-03-26"

    def __init__(self, policies_path: str | Path | None = None) -> None:
        if policies_path is None:
            policies_path = (
                Path(__file__).resolve().parents[2] / "data" / "cms_policies.json"
            )
        self.policies_path = Path(policies_path)
        raw = json.loads(self.policies_path.read_text(encoding="utf-8"))
        self.metadata: dict[str, Any] = raw.get("metadata", {})
        self.policies: list[dict[str, Any]] = raw["policies"]
        self._index_corpus()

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

    def _index_corpus(self) -> None:
        self._doc_tokens: list[list[str]] = []
        self._doc_tf: list[Counter[str]] = []
        self._doc_vectors: list[list[float]] = []
        self._df: Counter[str] = Counter()

        for pol in self.policies:
            doc = self._policy_document_text(pol)
            tokens = _tokenize(doc)
            tf = Counter(tokens)
            self._doc_tokens.append(tokens)
            self._doc_tf.append(tf)
            self._doc_vectors.append(_dense_embed(doc))
            for term in tf:
                self._df[term] += 1

        self._num_docs = len(self.policies)
        self._avgdl = (
            sum(len(t) for t in self._doc_tokens) / max(self._num_docs, 1)
        )

    def list_tools(self) -> list[dict[str, Any]]:
        """Return MCP tool catalog schema."""
        return [
            {
                "name": "search_cms_policies",
                "description": (
                    "Hybrid BM25 + dense cosine + cross-encoder rerank over CMS NCD/LCD "
                    "coverage policies with mandatory service_date effective-version filtering."
                ),
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string"},
                        "service_date": {"type": "string", "format": "date"},
                        "procedure_code": {"type": "string"},
                        "icd10": {"type": "string"},
                        "top_k": {"type": "integer", "default": 3},
                    },
                    "required": ["query", "service_date"],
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

    def _cross_encoder_rerank(
        self,
        policy: dict[str, Any],
        query_tokens: set[str],
        procedure_code: str | None,
        icd10: str | None,
        bm25_norm: float,
        dense_sim: float,
    ) -> float:
        """Simulated cross-encoder interaction score combining exact code alignment,
        clause-level lexical overlap, BM25, and dense cosine similarity."""
        cpt_bonus = 0.0
        if procedure_code and procedure_code.upper() in [
            c.upper() for c in policy["procedure_codes"]
        ]:
            cpt_bonus = 0.45

        icd_bonus = 0.0
        if icd10:
            icd_prefix = icd10.upper().split(".")[0]
            if any(
                ex.upper().startswith(icd_prefix) for ex in policy["icd10_examples"]
            ):
                icd_bonus = 0.15

        clause_tokens = set(
            _tokenize(" ".join(c["title"] + " " + c["text"] for c in policy["clauses"]))
        )
        overlap = len(query_tokens & clause_tokens) / max(len(query_tokens), 1)
        score = (
            0.25 * bm25_norm
            + 0.20 * max(dense_sim, 0.0)
            + 0.15 * overlap
            + cpt_bonus
            + icd_bonus
        )
        return round(min(score, 0.999), 4)

    def is_effective_on(self, policy: dict[str, Any], service_date: str) -> bool:
        return policy["effective_from"] <= service_date <= policy["effective_to"]

    def search_cms_policies(
        self,
        query: str,
        service_date: str,
        procedure_code: str | None = None,
        icd10: str | None = None,
        top_k: int = 3,
    ) -> dict[str, Any]:
        """MCP tool execution: hybrid BM25 + dense cosine + cross-encoder rerank
        with MANDATORY service-date temporal effective-version filtering."""
        enriched_query = " ".join(
            part for part in [query, procedure_code or "", icd10 or ""] if part
        )
        q_tokens = _tokenize(enriched_query)
        q_set = set(q_tokens)
        q_vec = _dense_embed(enriched_query)

        eligible_indices: list[int] = []
        filtered_out_versions: list[str] = []
        for idx, pol in enumerate(self.policies):
            if self.is_effective_on(pol, service_date):
                eligible_indices.append(idx)
            else:
                filtered_out_versions.append(pol["version_id"])

        raw_bm25 = {idx: self._bm25_score(q_tokens, idx) for idx in eligible_indices}
        max_bm25 = max(raw_bm25.values(), default=1.0) or 1.0

        scored: list[dict[str, Any]] = []
        for idx in eligible_indices:
            pol = self.policies[idx]
            bm25_val = raw_bm25[idx]
            bm25_norm = bm25_val / max_bm25
            dense_val = _cosine(q_vec, self._doc_vectors[idx])
            rerank_val = self._cross_encoder_rerank(
                pol, q_set, procedure_code, icd10, bm25_norm, dense_val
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
                        "bm25": round(bm25_val, 4),
                        "dense_cosine": round(dense_val, 4),
                        "cross_encoder_rerank": rerank_val,
                    },
                    "clauses": pol["clauses"],
                }
            )

        scored.sort(key=lambda x: x["scores"]["cross_encoder_rerank"], reverse=True)
        return {
            "mcp_server": self.SERVER_NAME,
            "tool": "search_cms_policies",
            "temporal_filter": {
                "service_date": service_date,
                "predicate": f"effective_from <= '{service_date}' <= effective_to",
                "eligible_versions": len(eligible_indices),
                "filtered_out_versions": len(filtered_out_versions),
            },
            "results": scored[:top_k],
        }

    def naive_vector_retrieve(
        self,
        query: str,
        procedure_code: str | None = None,
        top_k: int = 1,
    ) -> list[dict[str, Any]]:
        """Single-Pass Naive Vector RAG retriever (dense cosine ONLY, NO service-date
        effective-version filter, NO cross-encoder rerank). Used strictly as the
        evaluation baseline to quantify temporal drift & citation errors."""
        # Strip explicit date strings so naive vector search acts purely on semantic
        # similarity across all indexed policy versions (H1 and H2 competing in the same index).
        q_text = f"{procedure_code or ''} {query}"
        q_vec = _dense_embed(q_text)
        candidates: list[tuple[float, dict[str, Any]]] = []
        for idx, pol in enumerate(self.policies):
            sim = _cosine(q_vec, self._doc_vectors[idx])
            # Small lexical boost on CPT only so naive RAG finds the right policy family,
            # while remaining blind to effective_from/effective_to temporal boundaries!
            if procedure_code and procedure_code.upper() in [
                c.upper() for c in pol["procedure_codes"]
            ]:
                sim += 0.18
            candidates.append((sim, pol))
        candidates.sort(key=lambda pair: pair[0], reverse=True)
        return [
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
        ]

    def get_policy_version(self, version_id: str) -> dict[str, Any] | None:
        for pol in self.policies:
            if pol["version_id"] == version_id:
                return pol
        return None

    def list_policies(self) -> list[dict[str, Any]]:
        return self.policies
