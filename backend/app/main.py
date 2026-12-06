"""FastAPI application for the Auditable Healthcare Prior-Authorization Agent."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend.app.graph import CheckpointStore, PriorAuthGraphAgent
from backend.app.mcp_server import CMSPolicyMCPServer

REPO_ROOT = Path(__file__).resolve().parents[2]
CASES_PATH = REPO_ROOT / "data" / "synthetic_cases.json"
BENCHMARK_PATH = REPO_ROOT / "benchmarks" / "results.json"


def _load_cases() -> list[dict[str, Any]]:
    raw = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    return raw["cases"]


mcp_server = CMSPolicyMCPServer()
store = CheckpointStore()
agent = PriorAuthGraphAgent(mcp_server=mcp_server, store=store)


def _seed_initial_escalations() -> None:
    """Seed representative escalated cases into SQLite on fresh start so the HITL
    Clinician Queue is immediately inspectable."""
    if store.list_escalations():
        return
    cases = _load_cases()
    seed_ids = ["PA-SYN-041", "PA-SYN-042", "PA-SYN-037", "PA-SYN-045", "PA-SYN-022"]
    by_id = {c["case_id"]: c for c in cases}
    for cid in seed_ids:
        if cid in by_id:
            agent.evaluate(by_id[cid], persist=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _seed_initial_escalations()
    yield


app = FastAPI(
    title="Auditable Healthcare Prior-Authorization Agent",
    description=(
        "LangGraph-style 3-node (Proposer -> Critic -> Escalation Gate) clinical prior-auth "
        "engine with MCP temporal hybrid policy retrieval, HIPAA Safe-Harbor PHI redaction, "
        "OpenTelemetry trace waterfalls, and SQLite HITL clinician queue. 100% synthetic data."
    ),
    version="1.0.0",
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
    case_id: str | None = Field(default=None, description="ID of a synthetic case (e.g., PA-SYN-028)")
    custom_case: dict[str, Any] | None = Field(
        default=None, description="Optional ad-hoc synthetic clinical case payload"
    )
    persist: bool = Field(default=True, description="Persist checkpoint, trace, and HITL escalation")


class EscalationResolutionRequest(BaseModel):
    action: str = Field(
        ...,
        description="Clinician decision: APPROVE, REQUEST_ADDITIONAL_INFO, or DENY_WITH_ATTESTATION",
    )
    reviewer_notes: str = Field(default="", description="Clinical rationale or requested lab instructions")
    reviewer_name: str = Field(default="Dr. Sarah Lin, MD (Medical Director)")


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "clinical-prior-auth-agent",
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
    try:
        resolved = store.resolve_escalation(
            escalation_id=escalation_id,
            action=req.action,
            reviewer_notes=req.reviewer_notes,
            reviewer_name=req.reviewer_name,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if resolved is None:
        raise HTTPException(status_code=404, detail=f"Escalation {escalation_id} not found")
    return resolved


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
