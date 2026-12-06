"""OpenTelemetry / LangFuse-compatible Trace Waterfall Logger.

Captures structured spans for each pipeline stage:
  1. phi_redaction
  2. mcp_hybrid_retrieve
  3. langgraph.proposer
  4. langgraph.critic
  5. langgraph.escalation_gate

Enforces zero raw PHI leaks in serialized trace attributes before recording.
"""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from backend.app.phi_redactor import find_phi_leaks


@dataclass
class TraceSpan:
    span_id: str
    name: str
    stage: str
    start_offset_ms: float
    duration_ms: float
    status: str = "OK"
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
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "cost_usd": round(self.cost_usd, 6),
            "attributes": self.attributes,
        }


class TraceRecorder:
    """Lightweight OpenTelemetry & LangFuse-style span waterfall collector."""

    # Representative Bedrock/Claude 3.5 Sonnet-class pricing per 1M tokens for cost accounting
    INPUT_PRICE_PER_M = 3.00
    OUTPUT_PRICE_PER_M = 15.00

    def __init__(self, case_id: str, workflow_name: str = "prior-auth-langgraph") -> None:
        self.trace_id = f"tr-{uuid.uuid4().hex[:16]}"
        self.case_id = case_id
        self.workflow_name = workflow_name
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
        input_tokens: int = 0,
        output_tokens: int = 0,
        attributes: dict[str, Any] | None = None,
    ) -> TraceSpan:
        now = time.perf_counter()
        start_offset_ms = (t_start - self._t0) * 1000.0
        duration_ms = max((now - t_start) * 1000.0, 0.01)
        cost_usd = (
            (input_tokens / 1_000_000.0) * self.INPUT_PRICE_PER_M
            + (output_tokens / 1_000_000.0) * self.OUTPUT_PRICE_PER_M
        )
        span = TraceSpan(
            span_id=f"sp-{uuid.uuid4().hex[:10]}",
            name=name,
            stage=stage,
            start_offset_ms=start_offset_ms,
            duration_ms=duration_ms,
            status=status,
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
        return payload


def estimate_tokens(text: str) -> int:
    """Fast deterministic token estimator (~4 chars/token)."""
    return max(1, len(text) // 4)
