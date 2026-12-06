"""FastAPI application for the Auditable Clinical Prior-Authorization Agent.

Exposes REST endpoints backed by:
  - Deterministic HIPAA Safe-Harbor PHI Redaction Middleware
  - FastMCP Temporal Hybrid CMS Policy Server (SQL-first + Titan Embed V2 + BM25 + RRF + rerank)
  - Compiled LangGraph StateGraph (retrieve -> propose -> critique -> decide_or_escalate)
    with PostgresSaver/MemorySaver checkpointing and real `interrupt()` / `Command(resume=...)`
  - Live AWS Bedrock Claude Haiku 4.5 (or recorded live Bedrock replay when offline)
  - OpenTelemetry & Langfuse trace waterfall verification
"""

from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend.app.bedrock_client import BedrockClient
from backend.app.graph import CheckpointStore, PriorAuthGraphAgent
from backend.app.mcp_server import CMSPolicyRetriever
from backend.app.replay_client import RecordedBedrockClient

REPO_ROOT = Path(__file__).resolve().parents[2]
CASES_PATH = REPO_ROOT / "data" / "synthetic_cases.json"
BENCHMARK_PATH = REPO_ROOT / "benchmarks" / "results.json"


def _load_cases() -> list[dict[str, Any]]:
    return json.loads(CASES_PATH.read_text(encoding="utf-8"))["cases"]


def _build_default_client() -> tuple[BedrockClient, bool]:
    use_live = os.environ.get("USE_LIVE_BEDROCK", "0") == "1"
    if use_live:
        return BedrockClient(), True
    return RecordedBedrockClient(allow_live_fallback=True), False


_bedrock_client, _live_embed = _build_default_client()
mcp_server = CMSPolicyRetriever(bedrock_client=_bedrock_client)
store = CheckpointStore()
agent = PriorAuthGraphAgent(
    mcp_server=mcp_server,
    store=store,
    bedrock_client=_bedrock_client,
    use_live_bedrock_embeddings=_live_embed,
)


def _seed_initial_escalations() -> None:
    """Seed representative escalated cases on fresh startup so the HITL Clinician Queue
    contains real LangGraph interrupted threads ready for `Command(resume=...)`."""
    if store.list_escalations():
        return
    by_id = {c["case_id"]: c for c in _load_cases()}
    for cid in ("PA-SYN-044", "PA-SYN-045", "PA-SYN-046", "PA-SYN-047", "PA-SYN-041"):
        if cid in by_id:
            try:
                agent.evaluate(by_id[cid], persist=True)
            except Exception:
                pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _seed_initial_escalations()
    yield


app = FastAPI(
    title="Auditable Clinical Prior-Authorization Agent",
    description=(
        "LangGraph StateGraph (retrieve -> propose -> critique -> decide_or_escalate) with "
        "FastMCP SQL-first temporal hybrid RAG (pgvector HNSW + Titan Embed V2 + BM25 + RRF), "
        "AWS Bedrock Claude Haiku 4.5, deterministic HIPAA Safe-Harbor PHI redaction, "
        "LangGraph interrupt()/Command(resume=...) HITL queue, and Langfuse/OTel telemetry."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class EvaluateRequest(BaseModel):
    case_id: str | None = Field(default=None, description="Synthetic case ID (e.g. PA-SYN-037)")
    custom_case: dict[str, Any] | None = Field(
        default=None, description="Optional ad-hoc synthetic clinical case payload"
    )
    persist: bool = Field(default=True, description="Persist checkpoint, trace, and HITL queue entry")


class EscalationResolutionRequest(BaseModel):
    action: str = Field(
        ...,
        description="Clinician decision: APPROVE, REQUEST_ADDITIONAL_INFO, or DENY_WITH_ATTESTATION",
    )
    reviewer_notes: str = Field(default="", description="Clinical rationale or provider RFI details")
    reviewer_name: str = Field(default="Dr. Sarah Lin, MD (Medical Director)")


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "clinical-prior-auth-agent",
        "runtime": "LangGraph + FastMCP + AWS Bedrock",
        "checkpointer": agent.checkpointer_backend,
        "llm_model": agent.bedrock.model_id,
        "embedding_model": agent.bedrock.embed_model_id,
        "synthetic_data_only": True,
        "phi_redaction_active": True,
        "mcp_server": mcp_server.SERVER_NAME,
        "policy_versions_indexed": len(mcp_server.policies),
        "pending_escalations": len(store.list_escalations(status="PENDING_REVIEW")),
    }


@app.get("/api/policies")
def list_policies() -> dict[str, Any]:
    return {
        "metadata": mcp_server.metadata,
        "embedding_metadata": mcp_server.embedding_metadata,
        "mcp_tools": mcp_server.list_tools(),
        "policies": mcp_server.list_policies(),
    }


@app.get("/api/cases")
def list_cases(category: str | None = None) -> dict[str, Any]:
    cases = _load_cases()
    if category:
        cases = [c for c in cases if c["category"] == category]
    return {
        "disclaimer": "100% SYNTHETIC CLINICAL FIXTURES — ZERO REAL PHI",
        "total": len(cases),
        "cases": cases,
    }


@app.get("/api/cases/{case_id}")
def get_case(case_id: str) -> dict[str, Any]:
    for c in _load_cases():
        if c["case_id"] == case_id:
            return c
    raise HTTPException(status_code=404, detail=f"Case {case_id} not found")


@app.post("/api/evaluate")
def evaluate_case(req: EvaluateRequest) -> dict[str, Any]:
    target_case: dict[str, Any] | None = None
    if req.custom_case:
        target_case = req.custom_case
    elif req.case_id:
        for c in _load_cases():
            if c["case_id"] == req.case_id:
                target_case = c
                break
    else:
        raise HTTPException(status_code=400, detail="Provide either case_id or custom_case")

    if target_case is None:
        raise HTTPException(status_code=404, detail=f"Case {req.case_id} not found")

    return agent.evaluate(target_case, persist=req.persist)


@app.get("/api/escalations")
def list_escalations(status: str | None = None) -> dict[str, Any]:
    items = store.list_escalations(status=status)
    return {
        "total": len(items),
        "pending_count": sum(1 for e in items if e["status"] == "PENDING_REVIEW"),
        "escalations": items,
    }


@app.post("/api/escalations/{escalation_id}/resolve")
def resolve_escalation(escalation_id: str, req: EscalationResolutionRequest) -> dict[str, Any]:
    esc = store.get_escalation(escalation_id)
    if esc is None:
        raise HTTPException(status_code=404, detail=f"Escalation {escalation_id} not found")

    try:
        return agent.resume_escalation(
            thread_id=esc["thread_id"],
            decision=req.action,
            reviewer_id=req.reviewer_name,
            rationale=req.reviewer_notes,
            escalation_id=escalation_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/benchmark")
def get_benchmark() -> dict[str, Any]:
    if not BENCHMARK_PATH.exists():
        raise HTTPException(
            status_code=404,
            detail="Benchmark results not generated yet. Run `python3 benchmarks/run_eval.py`.",
        )
    return json.loads(BENCHMARK_PATH.read_text(encoding="utf-8"))


@app.get("/api/traces")
def list_traces(limit: int = 20) -> dict[str, Any]:
    traces = store.list_traces(limit=limit)
    return {"total": len(traces), "traces": traces}
