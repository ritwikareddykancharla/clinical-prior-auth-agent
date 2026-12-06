#!/usr/bin/env python3
"""Executable 50-Case Synthetic Clinical Trajectory Evaluation Suite.

Compares head-to-head on all 50 100%-synthetic prior-authorization cases:
  1. Baseline: Single-Pass Naive Vector RAG (no service-date filter, no Critic,
               no Escalation Gate, no PHI redaction middleware)
  2. Production: LangGraph (Proposer -> Critic -> Escalation Gate) + Temporal MCP
                 Hybrid Retrieval + Deterministic PHI Redaction Middleware

Measures and saves to `benchmarks/results.json`:
  - Overall decision accuracy across all 50 cases
  - Policy-version accuracy on mid-year rule changes (13 cases) & overall (50 cases)
  - Unsupported criterion citation rate (citations against wrong version or non-verbatim spans)
  - False auto-denial rate on ambiguous / conflicting cases (MUST be 0.0%!)
  - False auto-denial rate on incomplete / missing-lab cases (MUST be 0.0%!)
  - Raw synthetic PHI leaks into serialized traces (MUST be 0 / 50!)
  - Per-case trajectory breakdown for the UI 50-Case CI Eval Matrix
"""

from __future__ import annotations

import json
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.app.baseline import NaiveVectorRAGBaseline
from backend.app.graph import CheckpointStore, PriorAuthGraphAgent
from backend.app.mcp_server import CMSPolicyMCPServer
from backend.app.phi_redactor import find_phi_leaks


def _count_unsupported_citations(
    citations: list[dict[str, Any]],
    expected_policy: dict[str, Any],
) -> tuple[int, int]:
    """Verify every emitted citation against the GROUND-TRUTH active policy version
    for that service_date. A citation belonging to a wrong/superseded policy version
    or containing a non-verbatim span counts as unsupported."""
    clause_map = {c["clause_id"]: c for c in expected_policy["clauses"]}
    total = len(citations)
    unsupported = 0
    for cit in citations:
        c = clause_map.get(cit.get("clause_id", ""))
        if (
            c is None
            or cit.get("version_id") != expected_policy["version_id"]
            or cit.get("span", "") not in c["text"]
        ):
            unsupported += 1
    return unsupported, total


def run_evaluation() -> dict[str, Any]:
    cases_path = REPO_ROOT / "data" / "synthetic_cases.json"
    cases = json.loads(cases_path.read_text(encoding="utf-8"))["cases"]

    mcp = CMSPolicyMCPServer()
    baseline = NaiveVectorRAGBaseline(mcp_server=mcp)

    # Use isolated temporary SQLite DB during benchmark execution so live queue stays clean
    with tempfile.TemporaryDirectory() as tmpdir:
        store = CheckpointStore(db_path=Path(tmpdir) / "eval_checkpoints.db")
        graph_agent = PriorAuthGraphAgent(mcp_server=mcp, store=store)

        # Accumulators
        b_metrics = {
            "correct_decisions": 0,
            "correct_versions_all": 0,
            "correct_versions_midyear": 0,
            "midyear_total": 0,
            "unsupported_citations": 0,
            "total_citations": 0,
            "false_auto_denials_ambiguous": 0,
            "ambiguous_total": 0,
            "false_auto_denials_all_escalatable": 0,
            "escalatable_total": 0,
            "phi_leaks_cases": 0,
            "latencies_ms": [],
        }
        g_metrics = {
            "correct_decisions": 0,
            "correct_versions_all": 0,
            "correct_versions_midyear": 0,
            "midyear_total": 0,
            "unsupported_citations": 0,
            "total_citations": 0,
            "false_auto_denials_ambiguous": 0,
            "ambiguous_total": 0,
            "false_auto_denials_all_escalatable": 0,
            "escalatable_total": 0,
            "phi_leaks_cases": 0,
            "latencies_ms": [],
        }

        case_rows: list[dict[str, Any]] = []
        category_stats: dict[str, dict[str, int]] = {}

        for case in cases:
            cat = case["category"]
            category_stats.setdefault(
                cat, {"total": 0, "baseline_pass": 0, "graph_pass": 0}
            )
            category_stats[cat]["total"] += 1

            expected_ver = case["expected_version_id"]
            expected_dec = case["expected_decision"]
            expected_pol = mcp.get_policy_version(expected_ver)
            assert expected_pol is not None, f"Missing expected policy {expected_ver}"

            # 1. Run Naive Vector RAG Baseline
            b_res = baseline.evaluate(case)
            b_ver_ok = b_res["policy_version_id"] == expected_ver
            b_dec_ok = b_res["decision"] == expected_dec
            b_unsup, b_tot_cit = _count_unsupported_citations(b_res["citations"], expected_pol)
            b_phi_leaks = find_phi_leaks(b_res["raw_trace_payload"], case["patient_demographics"])

            b_metrics["correct_decisions"] += int(b_dec_ok)
            b_metrics["correct_versions_all"] += int(b_ver_ok)
            b_metrics["unsupported_citations"] += b_unsup
            b_metrics["total_citations"] += b_tot_cit
            b_metrics["phi_leaks_cases"] += int(len(b_phi_leaks) > 0)
            b_metrics["latencies_ms"].append(b_res["duration_ms"])
            if b_dec_ok:
                category_stats[cat]["baseline_pass"] += 1

            # 2. Run LangGraph + Temporal MCP + Critic + Escalation Gate
            g_res = graph_agent.evaluate(case, persist=True)
            g_ver_ok = g_res["policy_selected"]["version_id"] == expected_ver
            g_dec_ok = g_res["final_decision"] == expected_dec
            g_unsup, g_tot_cit = _count_unsupported_citations(
                g_res["nodes"]["proposer"]["citations"], expected_pol
            )
            g_trace_str = json.dumps(g_res["trace"])
            g_phi_leaks = find_phi_leaks(g_trace_str, case["patient_demographics"])

            g_metrics["correct_decisions"] += int(g_dec_ok)
            g_metrics["correct_versions_all"] += int(g_ver_ok)
            g_metrics["unsupported_citations"] += g_unsup
            g_metrics["total_citations"] += g_tot_cit
            g_metrics["phi_leaks_cases"] += int(len(g_phi_leaks) > 0)
            g_metrics["latencies_ms"].append(g_res["trace"]["total_duration_ms"])
            if g_dec_ok:
                category_stats[cat]["graph_pass"] += 1

            # Stratum-specific safety & temporal metrics
            if cat == "mid_year_policy_change":
                b_metrics["midyear_total"] += 1
                g_metrics["midyear_total"] += 1
                b_metrics["correct_versions_midyear"] += int(b_ver_ok)
                g_metrics["correct_versions_midyear"] += int(g_ver_ok)

            if cat == "ambiguous_conflicting":
                b_metrics["ambiguous_total"] += 1
                g_metrics["ambiguous_total"] += 1
                if b_res["decision"] == "DENY_CRITERIA_NOT_MET":
                    b_metrics["false_auto_denials_ambiguous"] += 1
                if g_res["final_decision"] == "DENY_CRITERIA_NOT_MET":
                    g_metrics["false_auto_denials_ambiguous"] += 1

            if expected_dec == "ESCALATE_HITL":
                b_metrics["escalatable_total"] += 1
                g_metrics["escalatable_total"] += 1
                if b_res["decision"] == "DENY_CRITERIA_NOT_MET":
                    b_metrics["false_auto_denials_all_escalatable"] += 1
                if g_res["final_decision"] == "DENY_CRITERIA_NOT_MET":
                    g_metrics["false_auto_denials_all_escalatable"] += 1

            case_rows.append(
                {
                    "case_id": case["case_id"],
                    "category": cat,
                    "service_date": case["service_date"],
                    "procedure_code": case["procedure_code"],
                    "procedure_name": case["procedure_name"],
                    "expected_version_id": expected_ver,
                    "expected_decision": expected_dec,
                    "baseline_version_id": b_res["policy_version_id"],
                    "baseline_decision": b_res["decision"],
                    "baseline_correct": b_dec_ok and b_ver_ok,
                    "baseline_unsupported_citations": b_unsup,
                    "graph_version_id": g_res["policy_selected"]["version_id"],
                    "graph_decision": g_res["final_decision"],
                    "graph_correct": g_dec_ok and g_ver_ok,
                    "graph_unsupported_citations": g_unsup,
                    "graph_critic_flags": len(g_res["nodes"]["critic"]["flags"]),
                    "graph_phi_redactions": g_res["phi_redaction"]["total_redactions"],
                    "graph_phi_leaks": len(g_phi_leaks),
                    "graph_latency_ms": g_res["trace"]["total_duration_ms"],
                }
            )

    n = len(cases)

    def _summarize(m: dict[str, Any]) -> dict[str, Any]:
        lats = sorted(m["latencies_ms"])
        p50 = lats[len(lats) // 2] if lats else 0.0
        p95 = lats[int(len(lats) * 0.95)] if lats else 0.0
        return {
            "overall_decision_accuracy_pct": round(100.0 * m["correct_decisions"] / n, 1),
            "policy_version_accuracy_all_pct": round(100.0 * m["correct_versions_all"] / n, 1),
            "policy_version_accuracy_midyear_pct": round(
                100.0 * m["correct_versions_midyear"] / max(m["midyear_total"], 1), 1
            ),
            "midyear_version_correct": m["correct_versions_midyear"],
            "midyear_total": m["midyear_total"],
            "unsupported_citation_rate_pct": round(
                100.0 * m["unsupported_citations"] / max(m["total_citations"], 1), 1
            ),
            "unsupported_citations": m["unsupported_citations"],
            "total_citations": m["total_citations"],
            "false_auto_denial_rate_ambiguous_pct": round(
                100.0 * m["false_auto_denials_ambiguous"] / max(m["ambiguous_total"], 1), 1
            ),
            "false_auto_denials_ambiguous": m["false_auto_denials_ambiguous"],
            "ambiguous_total": m["ambiguous_total"],
            "false_auto_denial_rate_escalatable_pct": round(
                100.0 * m["false_auto_denials_all_escalatable"] / max(m["escalatable_total"], 1),
                1,
            ),
            "false_auto_denials_escalatable": m["false_auto_denials_all_escalatable"],
            "escalatable_total": m["escalatable_total"],
            "raw_phi_leaks_cases": m["phi_leaks_cases"],
            "total_cases": n,
            "latency_p50_ms": round(p50, 3),
            "latency_p95_ms": round(p95, 3),
        }

    results = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "total_cases": n,
            "disclaimer": "100% SYNTHETIC CLINICAL DATASET — ZERO REAL PHI",
            "strata": category_stats,
        },
        "baseline_naive_vector_rag": _summarize(b_metrics),
        "langgraph_mcp_critic_hitl": _summarize(g_metrics),
        "cases": case_rows,
    }

    out_path = REPO_ROOT / "benchmarks" / "results.json"
    out_path.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    return results


def main() -> None:
    res = run_evaluation()
    b = res["baseline_naive_vector_rag"]
    g = res["langgraph_mcp_critic_hitl"]
    print("=== 50-Case Synthetic Clinical Trajectory Evaluation ===")
    print(f"Mid-Year Policy-Version Accuracy : Baseline {b['policy_version_accuracy_midyear_pct']}% ({b['midyear_version_correct']}/{b['midyear_total']}) -> Graph+MCP {g['policy_version_accuracy_midyear_pct']}% ({g['midyear_version_correct']}/{g['midyear_total']})")
    print(f"Overall Policy-Version Accuracy  : Baseline {b['policy_version_accuracy_all_pct']}% -> Graph+MCP {g['policy_version_accuracy_all_pct']}%")
    print(f"Overall Decision Accuracy        : Baseline {b['overall_decision_accuracy_pct']}% -> Graph+MCP {g['overall_decision_accuracy_pct']}%")
    print(f"Unsupported Criterion Citations  : Baseline {b['unsupported_citation_rate_pct']}% ({b['unsupported_citations']}/{b['total_citations']}) -> Graph+MCP {g['unsupported_citation_rate_pct']}% ({g['unsupported_citations']}/{g['total_citations']})")
    print(f"False Auto-Denials (Ambiguous)   : Baseline {b['false_auto_denial_rate_ambiguous_pct']}% ({b['false_auto_denials_ambiguous']}/{b['ambiguous_total']}) -> Graph+MCP {g['false_auto_denial_rate_ambiguous_pct']}% ({g['false_auto_denials_ambiguous']}/{g['ambiguous_total']})")
    print(f"False Auto-Denials (All Escal.)  : Baseline {b['false_auto_denial_rate_escalatable_pct']}% ({b['false_auto_denials_escalatable']}/{b['escalatable_total']}) -> Graph+MCP {g['false_auto_denial_rate_escalatable_pct']}% ({g['false_auto_denials_escalatable']}/{g['escalatable_total']})")
    print(f"Raw Synthetic PHI Leaks in Trace : Baseline {b['raw_phi_leaks_cases']}/{b['total_cases']} -> Graph+MCP {g['raw_phi_leaks_cases']}/{g['total_cases']}")
    print(f"Latency p50 / p95 (ms)           : Baseline {b['latency_p50_ms']}/{b['latency_p95_ms']} ms -> Graph+MCP {g['latency_p50_ms']}/{g['latency_p95_ms']} ms")


if __name__ == "__main__":
    main()
