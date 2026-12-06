"""Single-Pass Naive Vector RAG Baseline (for Head-to-Head Benchmark Evaluation).

Deliberately models a typical single-pass RAG prior-authorization prototype:
  - Dense vector similarity ONLY across all indexed policy versions (NO service-date
    effective-version filter -> susceptible to mid-year policy drift!)
  - Single-pass decision without Critic verification (emits citations that may belong
    to superseded/wrong versions or ungrounded clauses)
  - No Escalation Gate safety invariant -> auto-denies whenever any criterion fails,
    is missing, is stale, or has conflicting clinical evidence!
  - No PHI redaction middleware before prompt logging (demonstrates why deterministic
    PHI scrubbing is essential).
"""

from __future__ import annotations

import time
from typing import Any

from backend.app.graph import _evaluate_clause
from backend.app.mcp_server import CMSPolicyMCPServer


class NaiveVectorRAGBaseline:
    """Single-pass vector RAG baseline without temporal filter, Critic, or HITL gate."""

    def __init__(self, mcp_server: CMSPolicyMCPServer | None = None) -> None:
        self.mcp = mcp_server or CMSPolicyMCPServer()

    def evaluate(self, case: dict[str, Any]) -> dict[str, Any]:
        t0 = time.perf_counter()
        clinical_facts = case.get("clinical_facts") or {}
        query = f"{case.get('procedure_name', '')} {case.get('clinical_note', '')}"

        # Unfiltered vector retrieval across H1 and H2 versions
        retrieved = self.mcp.naive_vector_retrieve(
            query=query,
            procedure_code=case.get("procedure_code"),
            top_k=1,
        )[0]

        assessments = []
        citations = []
        for clause in retrieved["clauses"]:
            ev = _evaluate_clause(clause, clinical_facts)
            assessments.append(
                {
                    "clause_id": clause["clause_id"],
                    "status": ev["status"],
                    "rationale": ev["rationale"],
                }
            )
            citations.append(
                {
                    "policy_id": retrieved["policy_id"],
                    "version_id": retrieved["version_id"],
                    "clause_id": clause["clause_id"],
                    "span": clause["span"],
                }
            )

        # Single-pass naive logic: if all retrieved clauses are MET -> APPROVE,
        # otherwise AUTO-DENY (even when labs are missing, expired, or conflicting!).
        if all(a["status"] == "MET" for a in assessments):
            decision = "APPROVE"
        else:
            decision = "DENY_CRITERIA_NOT_MET"

        duration_ms = round(max((time.perf_counter() - t0) * 1000.0, 0.01), 3)
        return {
            "case_id": case["case_id"],
            "service_date": case["service_date"],
            "policy_version_id": retrieved["version_id"],
            "decision": decision,
            "citations": citations,
            "duration_ms": duration_ms,
            # Naive baseline logs raw prompt without PHI scrubbing
            "raw_trace_payload": f"case={case['case_id']} prompt={case.get('clinical_note', '')}",
        }
