"""Comprehensive pytest suite + CI trajectory evaluation gate for Clinical Prior-Auth Agent."""

from __future__ import annotations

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
from backend.app.mcp_server import CMSPolicyMCPServer
from backend.app.phi_redactor import find_phi_leaks, redact_phi
from backend.lambda_handler import lambda_handler
from benchmarks.run_eval import run_evaluation

CASES = json.loads((REPO_ROOT / "data" / "synthetic_cases.json").read_text(encoding="utf-8"))["cases"]
CASES_BY_ID = {c["case_id"]: c for c in CASES}


def test_dataset_strata_counts() -> None:
    assert len(CASES) == 50
    counts: dict[str, int] = {}
    for c in CASES:
        assert "SYNTHETIC" in c["synthetic_data_disclaimer"]
        counts[c["category"]] = counts.get(c["category"], 0) + 1
    assert counts == {
        "clear_approval": 15,
        "missing_criteria": 12,
        "mid_year_policy_change": 13,
        "ambiguous_conflicting": 10,
    }


def test_phi_redactor_scrubs_all_identifiers_with_zero_leaks() -> None:
    case = CASES[0]
    res = redact_phi(case["clinical_note"], known_identifiers=case["patient_demographics"])
    assert res.total_redactions >= 6
    assert res.raw_leak_check_passed is True
    assert res.leaked_tokens == []
    for key in ("name", "dob", "mrn", "ssn", "phone", "address"):
        assert case["patient_demographics"][key] not in res.redacted_text
    assert find_phi_leaks(res.redacted_text, case["patient_demographics"]) == []


def test_mcp_temporal_boundary_h1_vs_h2() -> None:
    mcp = CMSPolicyMCPServer()
    h1 = mcp.search_cms_policies(
        query="Lumbar Spine MRI chronic radiculopathy 5 weeks PT",
        service_date="2025-06-30",
        procedure_code="72148",
        icd10="M54.16",
    )
    h2 = mcp.search_cms_policies(
        query="Lumbar Spine MRI chronic radiculopathy 5 weeks PT",
        service_date="2025-07-01",
        procedure_code="72148",
        icd10="M54.16",
    )
    assert h1["results"][0]["version_id"] == "CMS-NCD-220.6@2025-H1"
    assert h2["results"][0]["version_id"] == "CMS-NCD-220.6@2025-H2"
    assert h1["temporal_filter"]["filtered_out_versions"] == 5
    assert h2["temporal_filter"]["filtered_out_versions"] == 5


def test_mid_year_amendment_flips_adjudication_decision(tmp_path: Path) -> None:
    store = CheckpointStore(db_path=tmp_path / "cp.db")
    agent = PriorAuthGraphAgent(store=store)

    # Same 5-week PT lumbar MRI: denied under H1 (6-wk rule), approved under H2 (4-wk rule)
    pre_amendment = agent.evaluate(CASES_BY_ID["PA-SYN-029"], persist=True)
    post_amendment = agent.evaluate(CASES_BY_ID["PA-SYN-028"], persist=True)

    assert pre_amendment["policy_selected"]["version_id"] == "CMS-NCD-220.6@2025-H1"
    assert pre_amendment["final_decision"] == "DENY_CRITERIA_NOT_MET"

    assert post_amendment["policy_selected"]["version_id"] == "CMS-NCD-220.6@2025-H2"
    assert post_amendment["final_decision"] == "APPROVE"


def test_hard_safety_invariant_never_auto_denies_ambiguous_or_missing(tmp_path: Path) -> None:
    store = CheckpointStore(db_path=tmp_path / "cp.db")
    agent = PriorAuthGraphAgent(store=store)

    # Conflicting echo reports (LVEF 34% vs 39%)
    conflicting = agent.evaluate(CASES_BY_ID["PA-SYN-041"], persist=True)
    assert conflicting["final_decision"] == "ESCALATE_HITL"
    assert conflicting["checkpoint_status"] == "PAUSED_FOR_CLINICIAN"
    assert conflicting["escalation_id"] is not None
    assert conflicting["nodes"]["escalation_gate"]["clinician_packet"]["auto_denial_blocked"] is True

    # Stale HbA1c lab (> 90 days)
    stale = agent.evaluate(CASES_BY_ID["PA-SYN-042"], persist=True)
    assert stale["final_decision"] == "ESCALATE_HITL"
    assert any(f["code"] == "STALE_LAB_OR_IMAGING" for f in stale["nodes"]["critic"]["flags"])

    # Missing HBsAg after H2 amendment
    missing = agent.evaluate(CASES_BY_ID["PA-SYN-037"], persist=True)
    assert missing["final_decision"] == "ESCALATE_HITL"
    assert any(f["code"] == "MISSING_PREREQUISITE" for f in missing["nodes"]["critic"]["flags"])

    # Verify all 3 landed in SQLite HITL Escalation Queue
    queue = store.list_escalations(status="PENDING_REVIEW")
    assert len(queue) == 3

    # Resolve one escalation as clinician
    resolved = store.resolve_escalation(
        escalation_id=conflicting["escalation_id"],
        action="REQUEST_ADDITIONAL_INFO",
        reviewer_notes="Please upload repeat transthoracic echo with Simpson biplane LVEF.",
    )
    assert resolved is not None
    assert resolved["status"] == "INFO_REQUESTED"
    assert len(store.list_escalations(status="PENDING_REVIEW")) == 2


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
        assert r_cases.json()["total"] == 13

        r_eval = client.post("/api/evaluate", json={"case_id": "PA-SYN-041", "persist": True})
        assert r_eval.status_code == 200
        body = r_eval.json()
        assert body["final_decision"] == "ESCALATE_HITL"
        assert body["trace"]["phi_audit"]["verified_zero_phi_leaks"] is True
        esc_id = body["escalation_id"]
        assert esc_id is not None

        r_esc = client.get("/api/escalations")
        assert r_esc.status_code == 200
        assert r_esc.json()["total"] >= 1

        r_resolve = client.post(
            f"/api/escalations/{esc_id}/resolve",
            json={
                "action": "APPROVE",
                "reviewer_notes": "Cardiology director reviewed primary TTE loop confirming LVEF 34%.",
            },
        )
        assert r_resolve.status_code == 200
        assert r_resolve.json()["status"] == "APPROVED_BY_CLINICIAN"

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
    assert json.loads(res_bench["body"])["langgraph_mcp_critic_hitl"]["raw_phi_leaks_cases"] == 0

    ev_eval = {
        "rawPath": "/api/evaluate",
        "requestContext": {"http": {"method": "POST"}},
        "body": json.dumps({"case_id": "PA-SYN-028", "persist": False}),
    }
    res_eval = lambda_handler(ev_eval)
    assert res_eval["statusCode"] == 200
    payload = json.loads(res_eval["body"])
    assert payload["final_decision"] == "APPROVE"
    assert payload["policy_selected"]["version_id"] == "CMS-NCD-220.6@2025-H2"


def test_ci_trajectory_eval_safety_gate() -> None:
    """Hard CI safety & accuracy gate across all 50 synthetic cases."""
    results = run_evaluation()
    b = results["baseline_naive_vector_rag"]
    g = results["langgraph_mcp_critic_hitl"]

    # Hard non-negotiable clinical safety gates
    assert g["false_auto_denial_rate_ambiguous_pct"] == 0.0, "NEVER auto-deny ambiguous cases!"
    assert g["false_auto_denial_rate_escalatable_pct"] == 0.0, "NEVER auto-deny incomplete/stale cases!"
    assert g["raw_phi_leaks_cases"] == 0, "ZERO raw synthetic PHI leaks allowed in traces!"
    assert g["unsupported_citation_rate_pct"] == 0.0, "Every criterion citation must be verified verbatim!"
    assert g["policy_version_accuracy_midyear_pct"] == 100.0, "Mid-year effective-date version must be 100%!"
    assert g["overall_decision_accuracy_pct"] == 100.0

    # Confirm LangGraph + Temporal MCP strictly dominates Single-Pass Naive Vector RAG
    assert g["policy_version_accuracy_midyear_pct"] > b["policy_version_accuracy_midyear_pct"]
    assert g["unsupported_citation_rate_pct"] < b["unsupported_citation_rate_pct"]
    assert g["false_auto_denial_rate_ambiguous_pct"] < b["false_auto_denial_rate_ambiguous_pct"]
    assert g["raw_phi_leaks_cases"] < b["raw_phi_leaks_cases"]
