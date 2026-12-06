"""OpenTelemetry & Langfuse Trace Waterfall Recorder with Pre-Emit PHI Verification.

Captures structured spans for each clinical prior-authorization pipeline stage:
  1. middleware.phi_redaction
  2. fastmcp.search_policies (Titan Embed V2 + SQL temporal filter + BM25 + RRF + rerank)
  3. langgraph.node.propose  (AWS Bedrock Claude Haiku 4.5)
  4. langgraph.node.critique (AWS Bedrock Claude Haiku 4.5)
  5. langgraph.node.decide_or_escalate (interrupt() / HITL safety gate)

Enforces zero raw PHI leaks in serialized trace attributes BEFORE recording
or exporting to Langfuse / OpenTelemetry.
"""

from __future__ import annotations

import json
import os
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from backend.app.phi_redactor import find_phi_leaks

# Official AWS Bedrock on-demand pricing (USD per 1M tokens)
HAIKU_45_INPUT_PRICE_PER_M = 1.00
HAIKU_45_OUTPUT_PRICE_PER_M = 5.00
TITAN_EMBED_V2_INPUT_PRICE_PER_M = 0.02


@dataclass
class TraceSpan:
    span_id: str
    name: str
    stage: str
    start_offset_ms: float
    duration_ms: float
    status: str = "OK"
    model_id: str | None = None
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0
    attributes: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "span_id": self.span_id,
            "name": self.name,
            "stage": self.stage,
            "start_offset_ms": round(self.start_offset_ms, 3),
            "duration_ms": round(self.duration_ms, 3),
            "status": self.status,
            "model_id": self.model_id,
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "cost_usd": round(self.cost_usd, 6),
            "attributes": self.attributes,
        }


def _export_to_langfuse(payload: dict[str, Any]) -> bool:
    """Export verified zero-PHI trace to Langfuse when credentials are configured."""
    if not (os.environ.get("LANGFUSE_PUBLIC_KEY") and os.environ.get("LANGFUSE_SECRET_KEY")):
        return False
    if not payload.get("phi_audit", {}).get("verified_zero_phi_leaks"):
        return False
    try:
        from langfuse import Langfuse

        lf = Langfuse()
        with lf.start_as_current_span(
            name=payload["workflow"],
            metadata={
                "case_id": payload["case_id"],
                "trace_id": payload["trace_id"],
                "phi_verified": True,
                "total_cost_usd": payload["total_cost_usd"],
            },
        ) as root_span:
            for sp in payload["spans"]:
                with lf.start_as_current_span(
                    name=sp["name"],
                    metadata={
                        "stage": sp["stage"],
                        "model_id": sp["model_id"],
                        "input_tokens": sp["input_tokens"],
                        "output_tokens": sp["output_tokens"],
                        "cost_usd": sp["cost_usd"],
                        **sp["attributes"],
                    },
                ):
                    pass
            root_span.update(output={"status": "verified_zero_phi"})
        lf.flush()
        return True
    except Exception:
        return False


class TraceRecorder:
    """OpenTelemetry & Langfuse span waterfall collector with zero-PHI audit gate."""

    def __init__(
        self,
        case_id: str,
        workflow_name: str = "langgraph-fastmcp-prior-auth-v2",
        model_id: str = "us.anthropic.claude-haiku-4-5-20251001-v1:0",
    ) -> None:
        self.trace_id = f"tr-{uuid.uuid4().hex[:16]}"
        self.case_id = case_id
        self.workflow_name = workflow_name
        self.model_id = model_id
        self.created_at = datetime.now(timezone.utc).isoformat()
        self._t0 = time.perf_counter()
        self.spans: list[TraceSpan] = []

    def start_span(self) -> float:
        return time.perf_counter()

    def record_span(
        self,
        name: str,
        stage: str,
        t_start: float,
        status: str = "OK",
        model_id: str | None = None,
        input_tokens: int = 0,
        output_tokens: int = 0,
        cost_usd: float | None = None,
        attributes: dict[str, Any] | None = None,
    ) -> TraceSpan:
        now = time.perf_counter()
        start_offset_ms = (t_start - self._t0) * 1000.0
        duration_ms = max((now - t_start) * 1000.0, 0.01)
        if cost_usd is None:
            if model_id and "titan-embed" in model_id:
                cost_usd = (input_tokens / 1_000_000.0) * TITAN_EMBED_V2_INPUT_PRICE_PER_M
            elif input_tokens or output_tokens:
                cost_usd = (
                    (input_tokens / 1_000_000.0) * HAIKU_45_INPUT_PRICE_PER_M
                    + (output_tokens / 1_000_000.0) * HAIKU_45_OUTPUT_PRICE_PER_M
                )
            else:
                cost_usd = 0.0
        span = TraceSpan(
            span_id=f"sp-{uuid.uuid4().hex[:10]}",
            name=name,
            stage=stage,
            start_offset_ms=start_offset_ms,
            duration_ms=duration_ms,
            status=status,
            model_id=model_id,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cost_usd=cost_usd,
            attributes=attributes or {},
        )
        self.spans.append(span)
        return span

    def finalize(self, known_identifiers: dict[str, str] | None = None) -> dict[str, Any]:
        total_ms = max((time.perf_counter() - self._t0) * 1000.0, 0.01)
        total_in = sum(s.input_tokens for s in self.spans)
        total_out = sum(s.output_tokens for s in self.spans)
        total_cost = sum(s.cost_usd for s in self.spans)

        payload: dict[str, Any] = {
            "trace_id": self.trace_id,
            "case_id": self.case_id,
            "workflow": self.workflow_name,
            "model_id": self.model_id,
            "otel_schema": "opentelemetry.trace.v1",
            "langfuse_compatible": True,
            "created_at": self.created_at,
            "total_duration_ms": round(total_ms, 3),
            "total_input_tokens": total_in,
            "total_output_tokens": total_out,
            "total_cost_usd": round(total_cost, 6),
            "spans": [s.to_dict() for s in self.spans],
        }

        serialized = json.dumps(payload)
        leaks = find_phi_leaks(serialized, known_identifiers)
        payload["phi_audit"] = {
            "verified_zero_phi_leaks": len(leaks) == 0,
            "leak_findings": leaks,
        }
        payload["langfuse_exported"] = _export_to_langfuse(payload)
        return payload


def estimate_tokens(text: str) -> int:
    """Token count fallback when provider usage metadata is absent (~4 chars/token)."""
    return max(1, len(text) // 4)
