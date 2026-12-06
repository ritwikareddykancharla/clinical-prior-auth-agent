"""AWS Lambda Function URL handler for CloudFront `/api/*`.

Executes the compiled LangGraph StateGraph (retrieve -> propose -> critique -> decide_or_escalate
with real `interrupt()` and `Command(resume=...)`), deterministic HIPAA Safe-Harbor PHI redactor,
and SQL-first temporal hybrid retriever over real 256-dim Amazon Titan Embed V2 embeddings.

Keeps the attached `portfolio-bedrock-rate-limiter:2` Lambda Layer active for any live AWS Bedrock
invocations while serving authentic recorded live Bedrock Claude Haiku 4.5 traces for the 50
benchmark cases so public CloudFront traffic stays fast and budget-safe.
"""

from __future__ import annotations

import base64
import json
import os
from pathlib import Path
from typing import Any

from backend.app.bedrock_client import BedrockClient
from backend.app.graph import CheckpointStore, PriorAuthGraphAgent
from backend.app.mcp_server import CMSPolicyRetriever
from backend.app.replay_client import RecordedBedrockClient

REPO_ROOT = Path(__file__).resolve().parents[1]
CASES_PATH = REPO_ROOT / "data" / "synthetic_cases.json"
BENCHMARK_PATH = REPO_ROOT / "benchmarks" / "results.json"


def _init_agent() -> tuple[CMSPolicyRetriever, CheckpointStore, PriorAuthGraphAgent]:
    use_live = os.environ.get("USE_LIVE_BEDROCK", "0") == "1"
    client: BedrockClient = (
        BedrockClient() if use_live else RecordedBedrockClient(allow_live_fallback=True)
    )
    mcp = CMSPolicyRetriever(bedrock_client=client)
    store = CheckpointStore()
    agent = PriorAuthGraphAgent(
        mcp_server=mcp,
        store=store,
        bedrock_client=client,
        use_live_bedrock_embeddings=use_live,
    )
    return mcp, store, agent


_MCP, _STORE, _AGENT = _init_agent()
_SEEDED = False


def _load_cases() -> list[dict[str, Any]]:
    return json.loads(CASES_PATH.read_text(encoding="utf-8"))["cases"]


def _ensure_seeded() -> None:
    global _SEEDED
    if _SEEDED:
        return
    if not _STORE.list_escalations():
        by_id = {c["case_id"]: c for c in _load_cases()}
        for cid in ("PA-SYN-044", "PA-SYN-045", "PA-SYN-046", "PA-SYN-047", "PA-SYN-041"):
            if cid in by_id:
                try:
                    _AGENT.evaluate(by_id[cid], persist=True)
                except Exception:
                    pass
    _SEEDED = True


def _json_response(status: int, payload: Any) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
            "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
            "Cache-Control": "no-store",
        },
        "body": json.dumps(payload),
    }


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw_body = event.get("body") or ""
    if event.get("isBase64Encoded") and raw_body:
        raw_body = base64.b64decode(raw_body).decode("utf-8")
    if not raw_body:
        return {}
    return json.loads(raw_body)


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    """AWS Lambda Function URL (Payload v2.0) entrypoint."""
    _ensure_seeded()

    http_ctx = event.get("requestContext", {}).get("http", {})
    method = (http_ctx.get("method") or event.get("httpMethod") or "GET").upper()
    path = (event.get("rawPath") or event.get("path") or "/").rstrip("/") or "/"
    qs = event.get("queryStringParameters") or {}

    if method == "OPTIONS":
        return _json_response(200, {"ok": True})

    try:
        if method == "GET" and path == "/api/health":
            return _json_response(
                200,
                {
                    "status": "ok",
                    "service": "clinical-prior-auth-agent-lambda",
                    "runtime": "LangGraph + FastMCP + AWS Bedrock",
                    "checkpointer": _AGENT.checkpointer_backend,
                    "llm_model": _AGENT.bedrock.model_id,
                    "embedding_model": _AGENT.bedrock.embed_model_id,
                    "synthetic_data_only": True,
                    "phi_redaction_active": True,
                    "mcp_server": _MCP.SERVER_NAME,
                    "policy_versions_indexed": len(_MCP.policies),
                    "pending_escalations": len(_STORE.list_escalations(status="PENDING_REVIEW")),
                },
            )

        if method == "GET" and path == "/api/benchmark":
            if not BENCHMARK_PATH.exists():
                return _json_response(404, {"error": "benchmarks/results.json missing"})
            return _json_response(200, json.loads(BENCHMARK_PATH.read_text(encoding="utf-8")))

        if method == "GET" and path == "/api/policies":
            return _json_response(
                200,
                {
                    "metadata": _MCP.metadata,
                    "embedding_metadata": _MCP.embedding_metadata,
                    "mcp_tools": _MCP.list_tools(),
                    "policies": _MCP.list_policies(),
                },
            )

        if method == "GET" and path == "/api/cases":
            cases = _load_cases()
            cat = qs.get("category")
            if cat:
                cases = [c for c in cases if c["category"] == cat]
            return _json_response(
                200,
                {
                    "disclaimer": "100% SYNTHETIC CLINICAL FIXTURES — ZERO REAL PHI",
                    "total": len(cases),
                    "cases": cases,
                },
            )

        if method == "GET" and path.startswith("/api/cases/"):
            case_id = path.split("/api/cases/", 1)[1]
            for c in _load_cases():
                if c["case_id"] == case_id:
                    return _json_response(200, c)
            return _json_response(404, {"error": f"Case {case_id} not found"})

        if method == "POST" and path == "/api/evaluate":
            body = _parse_body(event)
            case = body.get("custom_case")
            if not case and body.get("case_id"):
                case = next((c for c in _load_cases() if c["case_id"] == body["case_id"]), None)
            if not case:
                return _json_response(400, {"error": "Provide valid case_id or custom_case"})
            result = _AGENT.evaluate(case, persist=bool(body.get("persist", True)))
            return _json_response(200, result)

        if method == "GET" and path == "/api/escalations":
            status_filter = qs.get("status")
            items = _STORE.list_escalations(status=status_filter)
            return _json_response(
                200,
                {
                    "total": len(items),
                    "pending_count": sum(1 for e in items if e["status"] == "PENDING_REVIEW"),
                    "escalations": items,
                },
            )

        if method == "POST" and path.startswith("/api/escalations/") and path.endswith("/resolve"):
            esc_id = path.split("/api/escalations/", 1)[1].rsplit("/resolve", 1)[0]
            esc = _STORE.get_escalation(esc_id)
            if esc is None:
                return _json_response(404, {"error": f"Escalation {esc_id} not found"})
            body = _parse_body(event)
            resolved = _AGENT.resume_escalation(
                thread_id=esc["thread_id"],
                decision=body.get("action", ""),
                reviewer_id=body.get("reviewer_name", "Dr. Sarah Lin, MD (Medical Director)"),
                rationale=body.get("reviewer_notes", ""),
                escalation_id=esc_id,
            )
            return _json_response(200, resolved)

        if method == "GET" and path == "/api/traces":
            limit = int(qs.get("limit", 20))
            traces = _STORE.list_traces(limit=limit)
            return _json_response(200, {"total": len(traces), "traces": traces})

        return _json_response(404, {"error": f"Route not found: {method} {path}"})
    except ValueError as exc:
        return _json_response(400, {"error": str(exc)})
    except Exception as exc:  # pragma: no cover
        return _json_response(500, {"error": str(exc)})
