"""Single-Pass Naive Vector RAG Baseline (Live AWS Bedrock Claude Haiku 4.5).

Models a standard single-pass vector RAG prior-authorization prototype for
head-to-head live AWS Bedrock benchmark comparison:
  - Vector cosine similarity over ALL 10 indexed Titan Embed V2 policy embeddings
    WITHOUT SQL effective_from/effective_to temporal filtering (susceptible to mid-year drift)
  - Single-pass AWS Bedrock Claude Haiku 4.5 decision (NO Critique node, NO LangGraph
    interrupt() escalation gate -> binary APPROVE / DENY_CRITERIA_NOT_MET)
  - NO pre-LLM PHI redaction middleware (logs raw prompt, quantifying PHI exposure)
"""

from __future__ import annotations

import json
import time
from typing import Any

from backend.app.bedrock_client import BedrockClient
from backend.app.mcp_server import CMSPolicyRetriever

NAIVE_BASELINE_SYSTEM_PROMPT = """You are a prior-authorization review assistant.
Given a retrieved CMS coverage policy and a patient clinical note, decide whether the request meets all listed policy criteria.
Return ONLY a valid JSON object (no markdown fences) with this exact schema:
{
  "decision": "APPROVE" | "DENY_CRITERIA_NOT_MET",
  "rationale": "<1-2 sentence explanation>",
  "citations": [
    {
      "clause_id": "<clause_id>",
      "span": "<exact phrase from the retrieved policy clause>"
    }
  ]
}
Rule: Output APPROVE only if every single listed requirement in the retrieved policy is clearly satisfied in the note. If any requirement is not met, missing, expired, or unverified, output DENY_CRITERIA_NOT_MET.
"""


class NaiveVectorRAGBaseline:
    """Single-pass naive vector RAG baseline calling real AWS Bedrock."""

    def __init__(
        self,
        mcp_server: CMSPolicyRetriever | None = None,
        bedrock_client: BedrockClient | None = None,
        use_live_bedrock_embeddings: bool = True,
    ) -> None:
        self.bedrock = bedrock_client or BedrockClient()
        self.mcp = mcp_server or CMSPolicyRetriever(bedrock_client=self.bedrock)
        if self.mcp.bedrock_client is None:
            self.mcp.bedrock_client = self.bedrock
        self.use_live_bedrock_embeddings = use_live_bedrock_embeddings

    def evaluate(self, case: dict[str, Any]) -> dict[str, Any]:
        t0 = time.perf_counter()
        raw_note = case.get("clinical_note", "")
        query = f"{case.get('procedure_name', '')} {raw_note}"

        # 1. Unfiltered Titan Embed V2 cosine similarity across ALL 10 policy versions
        ret_pkg = self.mcp.naive_vector_retrieve(
            query=query,
            cpt_code=case.get("procedure_code"),
            top_k=1,
            use_live_bedrock=self.use_live_bedrock_embeddings,
        )
        retrieved = ret_pkg["results"][0]

        clauses_text = "\n".join(
            f"- {c['clause_id']} ({c['title']}): {c['text']}"
            for c in retrieved["clauses"]
        )
        user_prompt = (
            f"Retrieved Policy: {retrieved['policy_id']} ({retrieved['version_id']}) - {retrieved['title']}\n"
            f"Clauses:\n{clauses_text}\n\n"
            f"Clinical Note:\n{raw_note}\n\n"
            f"Return JSON decision."
        )

        # 2. Single-pass live AWS Bedrock Claude Haiku 4.5 call (no Critique, no interrupt)
        completion = self.bedrock.invoke_json(
            system_prompt=NAIVE_BASELINE_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            max_tokens=800,
            temperature=0.0,
        )
        parsed = completion.parsed
        decision = str(parsed.get("decision", "DENY_CRITERIA_NOT_MET")).upper()
        if decision not in {"APPROVE", "DENY_CRITERIA_NOT_MET"}:
            decision = "DENY_CRITERIA_NOT_MET"

        citations = []
        raw_cits = parsed.get("citations") or []
        if raw_cits:
            for c in raw_cits:
                if isinstance(c, dict):
                    citations.append(
                        {
                            "policy_id": retrieved["policy_id"],
                            "version_id": retrieved["version_id"],
                            "clause_id": str(c.get("clause_id", "")),
                            "span": str(c.get("span", "")),
                        }
                    )
        else:
            for c in retrieved["clauses"]:
                citations.append(
                    {
                        "policy_id": retrieved["policy_id"],
                        "version_id": retrieved["version_id"],
                        "clause_id": c["clause_id"],
                        "span": c["span"],
                    }
                )

        duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        total_in = completion.input_tokens + int(ret_pkg.get("embedding_input_tokens", 0))
        total_out = completion.output_tokens
        total_cost = completion.cost_usd + float(ret_pkg.get("embedding_cost_usd", 0.0))

        return {
            "case_id": case["case_id"],
            "service_date": case["service_date"],
            "model_id": completion.model_id,
            "policy_version_id": retrieved["version_id"],
            "dense_cosine": retrieved["dense_cosine"],
            "decision": decision,
            "rationale": str(parsed.get("rationale", "")),
            "citations": citations,
            "duration_ms": duration_ms,
            "input_tokens": total_in,
            "output_tokens": total_out,
            "cost_usd": round(total_cost, 6),
            # Naive baseline sends/logs raw clinical note without PHI scrubbing
            "raw_trace_payload": f"case={case['case_id']} prompt={user_prompt}",
        }
