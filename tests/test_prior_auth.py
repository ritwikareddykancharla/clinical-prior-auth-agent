"""Comprehensive offline pytest suite & clinical safety eval gate for Clinical Prior-Auth Agent.

Tests the REAL production stack offline in CI (replaying authentic recorded AWS Bedrock
Claude Haiku 4.5 traces from `benchmarks/live_bedrock_50cases.jsonl` for transport while
executing 100% real LangGraph StateGraph, real `interrupt()` / `Command(resume=...)`,
real FastMCP tool registration, real Titan Embed V2 temporal hybrid RRF retrieval, and
real HIPAA Safe-Harbor PHI redaction):
  1. Synthetic 50-case dataset integrity (20 approvals, 15 exclusions, 8 mid-year, 7 incomplete/ambiguous)
  2. Real Amazon Titan Embed V2 256-dim embeddings & SQL `pgvector` schema verification
  3. Deterministic PHI redaction (0 / 50 leaks across SSN, MRN, DOB, phone, email, name, address)
  4. Real FastMCP server tool registration (`search_policies`, `get_policy_version`) & temporal boundary H1 vs H2
  5. Real compiled LangGraph StateGraph + mid-year amendment decision flip
  6. Real LangGraph `interrupt()` HITL escalation + `Command(resume=...)` thread resumption
  7. FastAPI & AWS Lambda handler end-to-end tests
  8. Validation of live AWS Bedrock 50-case trajectory evaluation (`benchmarks/results.json` & `.jsonl`)
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.app.graph import CheckpointStore, PriorAuthGraphAgent
from backend.app.main import app
from backend.app.mcp_server import CMSPolicyRetriever, mcp as fastmcp_server
from backend.app.phi_redactor import find_phi_leaks, redact_phi
from backend.app.replay_client import RecordedBedrockClient
from backend.lambda_handler import lambda_handler

CASES = json.loads((REPO_ROOT / "data" / "synthetic_cases.json").read_text(encoding="utf-8"))["cases"]
CASES_BY_ID = {c["case_id"]: c for c in CASES}
EMBEDDINGS = json.loads((REPO_ROOT / "data" / "policy_embeddings.json").read_text(encoding="utf-8"))


def _make_offline_agent(tmp_path: Path) -> PriorAuthGraphAgent:
    client = RecordedBedrockClient(allow_live_fallback=False)
    retriever = CMSPolicyRetriever(bedrock_client=client)
    store = CheckpointStore(db_path=tmp_path / "cp.db")
    return PriorAuthGraphAgent(
        mcp_server=retriever,
        store=store,
        bedrock_client=client,
        use_live_bedrock_embeddings=False,
    )


def test_dataset_exact_deloitte_strata_counts() -> None:
    assert len(CASES) == 50
    counts: dict[str, int] = {}
    for c in CASES:
        assert "SYNTHETIC" in c["synthetic_data_disclaimer"]
        counts[c["category"]] = counts.get(c["category"], 0) + 1
    assert counts == {
        "clear_approval": 20,
        "clear_exclusion": 15,
        "mid_year_policy_change": 8,
        "incomplete_ambiguous": 7,
    }


def test_real_titan_v2_embeddings_and_pgvector_schema() -> None:
    meta = EMBEDDINGS["metadata"]
    assert meta["model_id"] == "amazon.titan-embed-text-v2:0"
    assert meta["dimensions"] == 256
    assert meta["normalized"] is True
    assert len(EMBEDDINGS["policy_embeddings"]) == 10
    assert len(EMBEDDINGS["clause_embeddings"]) >= 30
    for vec in EMBEDDINGS["policy_embeddings"].values():
        assert len(vec) == 256
        norm_sq = sum(v * v for v in vec)
        assert 0.98 <= norm_sq <= 1.02

    schema_sql = (REPO_ROOT / "sql" / "schema.sql").read_text(encoding="utf-8")
    assert "CREATE EXTENSION IF NOT EXISTS vector;" in schema_sql
    assert "USING hnsw (embedding vector_cosine_ops)" in schema_sql
    assert "search_tsv" in schema_sql
    assert "USING gin (search_tsv)" in schema_sql
    assert "effective_from" in schema_sql and "effective_to" in schema_sql


def test_phi_redactor_zero_leaks_across_all_50_synthetic_charts() -> None:
    for case in CASES:
        res = redact_phi(case["clinical_note"], known_identifiers=case["patient_demographics"])
        assert res.total_redactions >= 7, f"Expected >=7 redactions in {case['case_id']}"
        assert res.raw_leak_check_passed is True
        assert res.leaked_tokens == []
        for key in ("name", "dob", "mrn", "ssn", "phone", "email", "address"):
            assert case["patient_demographics"][key] not in res.redacted_text
        assert find_phi_leaks(res.redacted_text, case["patient_demographics"]) == []


def test_real_fastmcp_tool_registration_and_temporal_rrf_boundary() -> None:
    assert fastmcp_server is not None
    tools = asyncio.run(fastmcp_server.list_tools())
    tool_names = {t.name for t in tools}
    assert "search_policies" in tool_names
    assert "get_policy_version" in tool_names

    retriever = CMSPolicyRetriever()
    h1 = retriever.search_policies(
        query="Lumbar Spine MRI chronic radiculopathy 5 weeks PT",
        cpt_code="72148",
        service_date="2025-06-30",
        icd10="M54.16",
        use_live_bedrock=False,
    )
    h2 = retriever.search_policies(
        query="Lumbar Spine MRI chronic radiculopathy 5 weeks PT",
        cpt_code="72148",
        service_date="2025-07-01",
        icd10="M54.16",
        use_live_bedrock=False,
    )
    assert h1["results"][0]["version_id"] == "CMS-NCD-220.6@2025-H1"
    assert h2["results"][0]["version_id"] == "CMS-NCD-220.6@2025-H2"
    assert h1["temporal_filter"]["filtered_out_versions"] == 5
    assert h2["temporal_filter"]["filtered_out_versions"] == 5
    assert h1["results"][0]["scores"]["rrf"] > 0.0
    assert h2["results"][0]["scores"]["dense_cosine"] > 0.0


def test_langgraph_mid_year_amendment_flips_decision(tmp_path: Path) -> None:
    agent = _make_offline_agent(tmp_path)

    # Identical 5-week PT lumbar MRI chart submitted 2025-06-20 (H1) vs 2025-07-15 (H2)
    pre_amendment = agent.evaluate(CASES_BY_ID["PA-SYN-036"], persist=True)
    post_amendment = agent.evaluate(CASES_BY_ID["PA-SYN-037"], persist=True)

    assert pre_amendment["policy_selected"]["version_id"] == "CMS-NCD-220.6@2025-H1"
    assert pre_amendment["final_decision"] == "DENY_CRITERIA_NOT_MET"
    assert pre_amendment["interrupted"] is False

    assert post_amendment["policy_selected"]["version_id"] == "CMS-NCD-220.6@2025-H2"
    assert post_amendment["final_decision"] == "APPROVE"
    assert post_amendment["interrupted"] is False


def test_real_langgraph_interrupt_and_command_resume_hitl(tmp_path: Path) -> None:
    agent = _make_offline_agent(tmp_path)

    # PA-SYN-044: Conflicting TTE LVEF 34% vs stress echo LVEF 39% -> MUST interrupt()
    paused = agent.evaluate(CASES_BY_ID["PA-SYN-044"], persist=True)
    assert paused["final_decision"] == "ESCALATE_HITL"
    assert paused["checkpoint_status"] == "PAUSED_FOR_CLINICIAN"
    assert paused["interrupted"] is True
    assert paused["escalation_id"] is not None
    assert paused["nodes"]["escalation_gate"]["clinician_packet"]["auto_denial_blocked"] is True
    assert paused["trace"]["phi_audit"]["verified_zero_phi_leaks"] is True

    # Confirm LangGraph checkpointer actually froze the thread at decide_or_escalate
    snap = agent.graph.get_state({"configurable": {"thread_id": paused["thread_id"]}})
    assert snap.next != ()

    # Resume that exact thread_id via real LangGraph Command(resume=...)
    resumed = agent.resume_escalation(
        thread_id=paused["thread_id"],
        decision="REQUEST_ADDITIONAL_INFO",
        reviewer_id="Dr. Sarah Lin, MD (Cardiology Director)",
        rationale="Upload primary Simpson biplane TTE loop to reconcile 34% vs 39% LVEF.",
        escalation_id=paused["escalation_id"],
    )
    assert resumed["langgraph_command_resumed"] is True
    assert resumed["final_decision"] == "INFO_REQUESTED"

    # Thread is now completed in LangGraph checkpointer
    snap_after = agent.graph.get_state({"configurable": {"thread_id": paused["thread_id"]}})
    assert snap_after.next == ()


def test_all_7_incomplete_ambiguous_cases_trigger_interrupt(tmp_path: Path) -> None:
    agent = _make_offline_agent(tmp_path)
    amb_cases = [c for c in CASES if c["category"] == "incomplete_ambiguous"]
    assert len(amb_cases) == 7
    for c in amb_cases:
        res = agent.evaluate(c, persist=True)
        assert res["final_decision"] == "ESCALATE_HITL", f"{c['case_id']} must never auto-deny!"
        assert res["interrupted"] is True
        assert res["trace"]["phi_audit"]["verified_zero_phi_leaks"] is True


def test_fastapi_endpoints_end_to_end() -> None:
    with TestClient(app) as client:
        r_health = client.get("/api/health")
        assert r_health.status_code == 200
        assert r_health.json()["phi_redaction_active"] is True

        r_policies = client.get("/api/policies")
        assert r_policies.status_code == 200
        assert len(r_policies.json()["policies"]) == 10

        r_cases = client.get("/api/cases?category=mid_year_policy_change")
        assert r_cases.status_code == 200
        assert r_cases.json()["total"] == 8

        r_eval = client.post("/api/evaluate", json={"case_id": "PA-SYN-044", "persist": True})
        assert r_eval.status_code == 200
        body = r_eval.json()
        assert body["final_decision"] == "ESCALATE_HITL"
        assert body["interrupted"] is True
        assert body["trace"]["phi_audit"]["verified_zero_phi_leaks"] is True
        esc_id = body["escalation_id"]
        assert esc_id is not None

        r_resolve = client.post(
            f"/api/escalations/{esc_id}/resolve",
            json={
                "action": "APPROVE",
                "reviewer_notes": "Cardiology director verified primary TTE LVEF 34%.",
            },
        )
        assert r_resolve.status_code == 200
        assert r_resolve.json()["status"] == "APPROVED_BY_CLINICIAN"
        assert r_resolve.json()["langgraph_command_resumed"] is True

        r_bench = client.get("/api/benchmark")
        assert r_bench.status_code == 200
        assert r_bench.json()["dataset"]["total_cases"] == 50


def test_lambda_handler_routes() -> None:
    ev_health = {"rawPath": "/api/health", "requestContext": {"http": {"method": "GET"}}}
    res_health = lambda_handler(ev_health)
    assert res_health["statusCode"] == 200
    assert json.loads(res_health["body"])["status"] == "ok"

    ev_bench = {"rawPath": "/api/benchmark", "requestContext": {"http": {"method": "GET"}}}
    res_bench = lambda_handler(ev_bench)
    assert res_bench["statusCode"] == 200
    bench = json.loads(res_bench["body"])
    assert bench["langgraph_fastmcp_temporal_rag"]["raw_phi_leaks_cases"] == 0

    ev_eval = {
        "rawPath": "/api/evaluate",
        "requestContext": {"http": {"method": "POST"}},
        "body": json.dumps({"case_id": "PA-SYN-037", "persist": False}),
    }
    res_eval = lambda_handler(ev_eval)
    assert res_eval["statusCode"] == 200
    payload = json.loads(res_eval["body"])
    assert payload["final_decision"] == "APPROVE"
    assert payload["policy_selected"]["version_id"] == "CMS-NCD-220.6@2025-H2"


def test_live_bedrock_50case_benchmark_results_and_safety_gate() -> None:
    """Verify the recorded live AWS Bedrock 50-case benchmark passes all safety gates."""
    res_path = REPO_ROOT / "benchmarks" / "results.json"
    jsonl_path = REPO_ROOT / "benchmarks" / "live_bedrock_50cases.jsonl"
    assert res_path.exists()
    assert jsonl_path.exists()

    jsonl_lines = [ln for ln in jsonl_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    assert len(jsonl_lines) == 50

    results = json.loads(res_path.read_text(encoding="utf-8"))
    assert results["execution_mode"] == "LIVE_AWS_BEDROCK"
    assert results["llm_model_id"] == "us.anthropic.claude-haiku-4-5-20251001-v1:0"
    assert results["embedding_model_id"] == "amazon.titan-embed-text-v2:0"

    b = results["naive_vector_rag"]
    g = results["langgraph_fastmcp_temporal_rag"]

    # Hard non-negotiable clinical safety gates
    assert g["false_auto_denial_rate_incomplete_ambiguous_pct"] == 0.0
    assert g["false_auto_denial_rate_escalatable_pct"] == 0.0
    assert g["raw_phi_leaks_cases"] == 0
    assert g["policy_version_accuracy_midyear_pct"] == 100.0
    assert g["unsupported_citation_rate_pct"] == 0.0
    assert g["total_cost_usd"] > 0.0
    assert g["total_input_tokens"] > 0

    # Confirm LangGraph + FastMCP temporal hybrid RAG strictly beats naive vector RAG
    assert g["overall_decision_accuracy_pct"] > b["overall_decision_accuracy_pct"]
    assert g["policy_version_accuracy_midyear_pct"] > b["policy_version_accuracy_midyear_pct"]
    assert g["false_auto_denial_rate_incomplete_ambiguous_pct"] < b["false_auto_denial_rate_incomplete_ambiguous_pct"]
    assert g["raw_phi_leaks_cases"] < b["raw_phi_leaks_cases"]
