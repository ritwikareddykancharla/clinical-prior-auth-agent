"""Replay / Offline Transport for AWS Bedrock Claude Haiku 4.5 Traces.

Allows FastAPI / AWS Lambda / offline pytest CI to execute the REAL compiled
LangGraph StateGraph (retrieve -> propose -> critique -> decide_or_escalate with
real `interrupt()` and `Command(resume=...)`) and REAL Titan V2 temporal hybrid
RRF retrieval over `data/policy_embeddings.json`, replaying authentic live AWS
Bedrock Claude Haiku 4.5 responses from `benchmarks/live_bedrock_50cases.jsonl`
for the 50 benchmark cases and falling back to live `BedrockClient` for novel
custom clinical notes when AWS credentials are available.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from backend.app.bedrock_client import (
    BedrockClient,
    BedrockCompletion,
    BedrockEmbedding,
    DEFAULT_EMBED_MODEL_ID,
    DEFAULT_MODEL_ID,
)


class RecordedBedrockClient(BedrockClient):
    """BedrockClient subclass that serves recorded live AWS Bedrock Haiku 4.5
    Propose/Critique completions from `benchmarks/live_bedrock_50cases.jsonl`
    and delegates unknown/custom prompts to live Bedrock when enabled."""

    def __init__(
        self,
        jsonl_path: str | Path | None = None,
        allow_live_fallback: bool = False,
        region_name: str | None = None,
        model_id: str | None = None,
        embed_model_id: str | None = None,
    ) -> None:
        super().__init__(
            region_name=region_name,
            model_id=model_id or DEFAULT_MODEL_ID,
            embed_model_id=embed_model_id or DEFAULT_EMBED_MODEL_ID,
        )
        repo_root = Path(__file__).resolve().parents[2]
        self.jsonl_path = Path(jsonl_path or (repo_root / "benchmarks" / "live_bedrock_50cases.jsonl"))
        self.allow_live_fallback = allow_live_fallback
        self._records_by_excerpt: list[tuple[str, dict[str, Any]]] = []
        self._records_by_date_cpt: dict[tuple[str, str, str], dict[str, Any]] = {}
        self._load_recordings()

    def _load_recordings(self) -> None:
        if not self.jsonl_path.exists():
            return
        for line in self.jsonl_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            upg = rec.get("upgraded") or {}
            red_text = (upg.get("phi_redaction") or {}).get("redacted_text", "")
            note_snippet = ""
            if "Clinical Note:" in red_text:
                note_snippet = red_text.split("Clinical Note:", 1)[1].strip()[:120]
            if note_snippet:
                self._records_by_excerpt.append((note_snippet, rec))
            key = (
                str(rec.get("service_date", "")),
                str(rec.get("procedure_code", "")),
                note_snippet[:60],
            )
            self._records_by_date_cpt[key] = rec

    def _match_recording(self, user_prompt: str) -> dict[str, Any] | None:
        for snippet, rec in self._records_by_excerpt:
            if snippet in user_prompt:
                # Also verify service date matches for mid-year paired cases!
                dos = rec.get("service_date", "")
                if not dos or dos in user_prompt:
                    return rec
        return None

    def invoke_json(
        self,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int = 1400,
        temperature: float = 0.0,
    ) -> BedrockCompletion:
        rec = self._match_recording(user_prompt)
        if rec is not None:
            upg = rec["upgraded"]
            nodes = upg["nodes"]
            is_critique = "PROPOSER DRAFT DETERMINATION" in user_prompt
            if is_critique:
                c_out = nodes["critic"]
                parsed = {
                    "audit_passed": c_out["audit_passed"],
                    "flags": c_out["flags"],
                    "missing_or_stale_documents": c_out.get("missing_or_stale_documents", []),
                    "recommended_clinician_action": c_out.get("recommended_clinician_action", "NONE"),
                    "audit_summary": c_out["audit_summary"],
                }
                return BedrockCompletion(
                    model_id=c_out.get("model_id", self.model_id),
                    raw_text=json.dumps(parsed),
                    parsed=parsed,
                    input_tokens=int(c_out.get("input_tokens", 0)),
                    output_tokens=int(c_out.get("output_tokens", 0)),
                    latency_ms=float(c_out.get("latency_ms", 1.0)),
                    cost_usd=float(c_out.get("cost_usd", 0.0)),
                )
            else:
                p_out = nodes["proposer"]
                parsed = {
                    "draft_decision": p_out["draft_decision"],
                    "summary": p_out["summary"],
                    "criteria_assessments": [
                        {
                            "clause_id": a["clause_id"],
                            "title": a["title"],
                            "status": a["status"],
                            "observed_value": a.get("observed_value"),
                            "rationale": a["rationale"],
                            "verbatim_span": (a.get("citation") or {}).get("span", ""),
                        }
                        for a in p_out["criteria_assessments"]
                    ],
                }
                return BedrockCompletion(
                    model_id=p_out.get("model_id", self.model_id),
                    raw_text=json.dumps(parsed),
                    parsed=parsed,
                    input_tokens=int(p_out.get("input_tokens", 0)),
                    output_tokens=int(p_out.get("output_tokens", 0)),
                    latency_ms=float(p_out.get("latency_ms", 1.0)),
                    cost_usd=float(p_out.get("cost_usd", 0.0)),
                )

        if self.allow_live_fallback:
            return super().invoke_json(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                max_tokens=max_tokens,
                temperature=temperature,
            )

        raise RuntimeError(
            "No recorded live Bedrock trace matched this clinical prompt and live fallback is disabled."
        )
