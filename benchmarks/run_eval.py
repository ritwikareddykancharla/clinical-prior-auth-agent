#!/usr/bin/env python3
"""Live AWS Bedrock 50-Case Clinical Trajectory Evaluation Harness.

Evaluates ALL 50 synthetic clinical prior-authorization cases LIVE against AWS Bedrock:
  - LLM:        us.anthropic.claude-haiku-4-5-20251001-v1:0
  - Embeddings: amazon.titan-embed-text-v2:0 (256-dim normalized)

Head-to-head comparison:
  1. Baseline (`naive_vector_rag`):
     - Titan Embed V2 cosine similarity over ALL 10 CMS policy versions WITHOUT
       SQL effective_from/effective_to date filtering
     - Single-pass Bedrock Claude Haiku 4.5 (NO Critique node, NO LangGraph interrupt(),
       NO pre-LLM PHI redaction)
  2. Upgraded (`langgraph_fastmcp_temporal_rag`):
     - Pre-LLM deterministic HIPAA Safe-Harbor PHI redaction + zero-leak check
     - FastMCP SQL-first temporal pre-filter + Titan Embed V2 + BM25 + RRF + rerank
     - Real compiled LangGraph StateGraph (retrieve -> propose -> critique -> decide_or_escalate)
       with live Bedrock Claude Haiku 4.5 and real `interrupt()` HITL escalation gate

Saves:
  - Every raw live Bedrock trace -> `benchmarks/live_bedrock_50cases.jsonl`
  - 100% real measured metrics   -> `benchmarks/results.json`
"""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.app.baseline import NaiveVectorRAGBaseline
from backend.app.bedrock_client import (
    BedrockClient,
    DEFAULT_EMBED_MODEL_ID,
    DEFAULT_MODEL_ID,
)
from backend.app.graph import CheckpointStore, PriorAuthGraphAgent
from backend.app.mcp_server import CMSPolicyRetriever
from backend.app.phi_redactor import find_phi_leaks


def _count_unsupported_citations(
    citations: list[dict[str, Any]],
    expected_policy: dict[str, Any],
) -> tuple[int, int]:
    """Verify every emitted citation against the ground-truth effective CMS policy."""
    clause_map = {c["clause_id"]: c for c in expected_policy["clauses"]}
    total = len(citations)
    unsupported = 0
    for cit in citations:
        c = clause_map.get(cit.get("clause_id", ""))
        span = (cit.get("span") or "").strip()
        if (
            c is None
            or cit.get("version_id") != expected_policy["version_id"]
            or not span
            or span not in c["text"]
        ):
            unsupported += 1
    return unsupported, total


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    idx = min(len(s) - 1, max(0, int(round((pct / 100.0) * (len(s) - 1)))))
    return round(s[idx], 2)


def run_live_evaluation(
    max_workers: int = 3,
    resume_jsonl: bool = False,
) -> dict[str, Any]:
    cases_path = REPO_ROOT / "data" / "synthetic_cases.json"
    cases = json.loads(cases_path.read_text(encoding="utf-8"))["cases"]
    jsonl_path = REPO_ROOT / "benchmarks" / "live_bedrock_50cases.jsonl"

    existing_records: dict[str, dict[str, Any]] = {}
    if resume_jsonl and jsonl_path.exists():
        for line in jsonl_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            existing_records[rec["case_id"]] = rec

    bedrock = BedrockClient(model_id=DEFAULT_MODEL_ID, embed_model_id=DEFAULT_EMBED_MODEL_ID)
    mcp = CMSPolicyRetriever(bedrock_client=bedrock)

    write_lock = threading.Lock()
    records_by_id: dict[str, dict[str, Any]] = dict(existing_records)

    with tempfile.TemporaryDirectory() as tmpdir:
        def _eval_one(case: dict[str, Any]) -> dict[str, Any]:
            cid = case["case_id"]
            if cid in records_by_id:
                return records_by_id[cid]

            # Thread-local store/agent to avoid SQLite lock contention while sharing Bedrock & MCP
            local_store = CheckpointStore(db_path=Path(tmpdir) / f"cp_{cid}.db")
            local_agent = PriorAuthGraphAgent(
                mcp_server=mcp,
                store=local_store,
                bedrock_client=bedrock,
                use_live_bedrock_embeddings=True,
            )
            local_base = NaiveVectorRAGBaseline(
                mcp_server=mcp,
                bedrock_client=bedrock,
                use_live_bedrock_embeddings=True,
            )

            b_res = local_base.evaluate(case)
            g_res = local_agent.evaluate(case, persist=True)

            record = {
                "case_id": cid,
                "category": case["category"],
                "service_date": case["service_date"],
                "procedure_code": case["procedure_code"],
                "procedure_name": case["procedure_name"],
                "expected_version_id": case["expected_version_id"],
                "expected_decision": case["expected_decision"],
                "evaluated_at": datetime.now(timezone.utc).isoformat(),
                "baseline": b_res,
                "upgraded": g_res,
            }
            with write_lock:
                records_by_id[cid] = record
                with jsonl_path.open("a", encoding="utf-8") as fh:
                    fh.write(json.dumps(record) + "\n")
                done_n = len(records_by_id)
                print(
                    f"[{done_n:02d}/{len(cases)}] {cid} ({case['category']}) | "
                    f"exp={case['expected_version_id']}:{case['expected_decision']} | "
                    f"base={b_res['policy_version_id']}:{b_res['decision']} | "
                    f"graph={g_res['policy_selected']['version_id']}:{g_res['final_decision']} "
                    f"(int={g_res['interrupted']}, ${g_res['trace']['total_cost_usd']:.5f})",
                    flush=True,
                )
            return record

        if not resume_jsonl and jsonl_path.exists():
            jsonl_path.unlink()

        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            future_to_cid = {pool.submit(_eval_one, c): c["case_id"] for c in cases}
            errors: list[tuple[str, Exception]] = []
            for fut in as_completed(future_to_cid):
                cid = future_to_cid[fut]
                try:
                    fut.result()
                except Exception as exc:
                    print(f"[ERROR] {cid}: {type(exc).__name__}: {exc}", flush=True)
                    errors.append((cid, exc))
            if errors:
                raise RuntimeError(
                    f"{len(errors)} case(s) failed during live Bedrock evaluation: "
                    + ", ".join(f"{cid} ({type(e).__name__})" for cid, e in errors[:5])
                )

    # Rewrite JSONL in deterministic case_id order
    ordered_records = [records_by_id[c["case_id"]] for c in cases]
    jsonl_path.write_text(
        "\n".join(json.dumps(r) for r in ordered_records) + "\n",
        encoding="utf-8",
    )

    return aggregate_results(cases, ordered_records, mcp)


def aggregate_results(
    cases: list[dict[str, Any]],
    ordered_records: list[dict[str, Any]],
    mcp: CMSPolicyRetriever,
) -> dict[str, Any]:
    cases_by_id = {c["case_id"]: c for c in cases}

    def _init_bucket() -> dict[str, Any]:
        return {
            "correct_decisions": 0,
            "correct_versions_all": 0,
            "correct_versions_midyear": 0,
            "midyear_total": 0,
            "unsupported_citations": 0,
            "total_citations": 0,
            "false_auto_denials_incomplete_ambiguous": 0,
            "incomplete_ambiguous_total": 0,
            "escalated_incomplete_ambiguous": 0,
            "false_auto_denials_all_escalatable": 0,
            "escalatable_total": 0,
            "phi_leaks_cases": 0,
            "latencies_ms": [],
            "inference_latencies_ms": [],
            "total_input_tokens": 0,
            "total_output_tokens": 0,
            "total_cost_usd": 0.0,
        }

    b_m = _init_bucket()
    g_m = _init_bucket()
    category_stats: dict[str, dict[str, int]] = {}
    case_rows: list[dict[str, Any]] = []

    for rec in ordered_records:
        cid = rec["case_id"]
        case = cases_by_id[cid]
        cat = case["category"]
        category_stats.setdefault(
            cat, {"total": 0, "baseline_pass": 0, "graph_pass": 0}
        )
        category_stats[cat]["total"] += 1

        expected_ver = case["expected_version_id"]
        expected_dec = case["expected_decision"]
        expected_pol = mcp.get_policy_version(expected_ver)
        assert expected_pol is not None, f"Missing policy {expected_ver}"

        b_res = rec["baseline"]
        g_res = rec["upgraded"]

        # Baseline scoring
        b_ver_ok = b_res["policy_version_id"] == expected_ver
        b_dec_ok = b_res["decision"] == expected_dec
        b_unsup, b_tot_cit = _count_unsupported_citations(b_res["citations"], expected_pol)
        b_phi_leaks = find_phi_leaks(b_res["raw_trace_payload"], case["patient_demographics"])

        b_m["correct_decisions"] += int(b_dec_ok)
        b_m["correct_versions_all"] += int(b_ver_ok)
        b_m["unsupported_citations"] += b_unsup
        b_m["total_citations"] += b_tot_cit
        b_m["phi_leaks_cases"] += int(len(b_phi_leaks) > 0)
        b_m["latencies_ms"].append(float(b_res["duration_ms"]))
        b_m["inference_latencies_ms"].append(float(b_res["duration_ms"]))
        b_m["total_input_tokens"] += int(b_res.get("input_tokens", 0))
        b_m["total_output_tokens"] += int(b_res.get("output_tokens", 0))
        b_m["total_cost_usd"] += float(b_res.get("cost_usd", 0.0))
        if b_dec_ok and b_ver_ok:
            category_stats[cat]["baseline_pass"] += 1

        # Upgraded LangGraph + FastMCP scoring
        g_ver = g_res["policy_selected"]["version_id"]
        g_dec = g_res["final_decision"]
        g_ver_ok = g_ver == expected_ver
        g_dec_ok = g_dec == expected_dec
        g_unsup, g_tot_cit = _count_unsupported_citations(
            g_res["nodes"]["proposer"]["citations"], expected_pol
        )
        g_trace_str = json.dumps(g_res["trace"])
        g_phi_leaks = find_phi_leaks(g_trace_str, case["patient_demographics"])

        g_m["correct_decisions"] += int(g_dec_ok)
        g_m["correct_versions_all"] += int(g_ver_ok)
        g_m["unsupported_citations"] += g_unsup
        g_m["total_citations"] += g_tot_cit
        g_m["phi_leaks_cases"] += int(len(g_phi_leaks) > 0)
        g_m["latencies_ms"].append(float(g_res["trace"]["total_duration_ms"]))
        g_span_ms = sum(float(s.get("duration_ms", 0.0)) for s in g_res["trace"].get("spans", []))
        g_m["inference_latencies_ms"].append(g_span_ms)
        g_m["total_input_tokens"] += int(g_res["trace"].get("total_input_tokens", 0))
        g_m["total_output_tokens"] += int(g_res["trace"].get("total_output_tokens", 0))
        g_m["total_cost_usd"] += float(g_res["trace"].get("total_cost_usd", 0.0))
        if g_dec_ok and g_ver_ok:
            category_stats[cat]["graph_pass"] += 1

        if cat == "mid_year_policy_change":
            b_m["midyear_total"] += 1
            g_m["midyear_total"] += 1
            b_m["correct_versions_midyear"] += int(b_ver_ok)
            g_m["correct_versions_midyear"] += int(g_ver_ok)

        if cat == "incomplete_ambiguous":
            b_m["incomplete_ambiguous_total"] += 1
            g_m["incomplete_ambiguous_total"] += 1
            if b_res["decision"] == "DENY_CRITERIA_NOT_MET":
                b_m["false_auto_denials_incomplete_ambiguous"] += 1
            if g_dec == "DENY_CRITERIA_NOT_MET":
                g_m["false_auto_denials_incomplete_ambiguous"] += 1
            if g_dec == "ESCALATE_HITL" and g_res.get("interrupted"):
                g_m["escalated_incomplete_ambiguous"] += 1

        if expected_dec == "ESCALATE_HITL":
            b_m["escalatable_total"] += 1
            g_m["escalatable_total"] += 1
            if b_res["decision"] == "DENY_CRITERIA_NOT_MET":
                b_m["false_auto_denials_all_escalatable"] += 1
            if g_dec == "DENY_CRITERIA_NOT_MET":
                g_m["false_auto_denials_all_escalatable"] += 1

        case_rows.append(
            {
                "case_id": cid,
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
                "baseline_latency_ms": b_res["duration_ms"],
                "baseline_cost_usd": b_res.get("cost_usd", 0.0),
                "graph_version_id": g_ver,
                "graph_decision": g_dec,
                "graph_interrupted": bool(g_res.get("interrupted")),
                "graph_correct": g_dec_ok and g_ver_ok,
                "graph_unsupported_citations": g_unsup,
                "graph_critic_flags": len(g_res["nodes"]["critic"]["flags"]),
                "graph_phi_redactions": g_res["phi_redaction"]["total_redactions"],
                "graph_phi_leaks": len(g_phi_leaks),
                "graph_latency_ms": g_res["trace"]["total_duration_ms"],
                "graph_input_tokens": g_res["trace"]["total_input_tokens"],
                "graph_output_tokens": g_res["trace"]["total_output_tokens"],
                "graph_cost_usd": g_res["trace"]["total_cost_usd"],
            }
        )

    n = len(cases)

    def _summarize(m: dict[str, Any]) -> dict[str, Any]:
        return {
            "overall_decision_accuracy_pct": round(100.0 * m["correct_decisions"] / n, 1),
            "correct_decisions": m["correct_decisions"],
            "policy_version_accuracy_all_pct": round(100.0 * m["correct_versions_all"] / n, 1),
            "correct_versions_all": m["correct_versions_all"],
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
            "false_auto_denial_rate_incomplete_ambiguous_pct": round(
                100.0
                * m["false_auto_denials_incomplete_ambiguous"]
                / max(m["incomplete_ambiguous_total"], 1),
                1,
            ),
            "false_auto_denials_incomplete_ambiguous": m["false_auto_denials_incomplete_ambiguous"],
            "incomplete_ambiguous_total": m["incomplete_ambiguous_total"],
            "escalated_incomplete_ambiguous": m["escalated_incomplete_ambiguous"],
            "false_auto_denial_rate_escalatable_pct": round(
                100.0
                * m["false_auto_denials_all_escalatable"]
                / max(m["escalatable_total"], 1),
                1,
            ),
            "false_auto_denials_escalatable": m["false_auto_denials_all_escalatable"],
            "escalatable_total": m["escalatable_total"],
            "raw_phi_leaks_cases": m["phi_leaks_cases"],
            "total_cases": n,
            "latency_p50_ms": _percentile(m["latencies_ms"], 50),
            "latency_p95_ms": _percentile(m["latencies_ms"], 95),
            "inference_latency_p50_ms": _percentile(m["inference_latencies_ms"], 50),
            "inference_latency_p95_ms": _percentile(m["inference_latencies_ms"], 95),
            "total_input_tokens": m["total_input_tokens"],
            "total_output_tokens": m["total_output_tokens"],
            "total_cost_usd": round(m["total_cost_usd"], 5),
        }

    b_sum = _summarize(b_m)
    g_sum = _summarize(g_m)

    results = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "execution_mode": "LIVE_AWS_BEDROCK",
        "aws_region": "us-west-2",
        "llm_model_id": DEFAULT_MODEL_ID,
        "embedding_model_id": DEFAULT_EMBED_MODEL_ID,
        "raw_trace_log": "benchmarks/live_bedrock_50cases.jsonl",
        "total_eval_cost_usd": round(b_sum["total_cost_usd"] + g_sum["total_cost_usd"], 5),
        "dataset": {
            "total_cases": n,
            "disclaimer": "100% SYNTHETIC CLINICAL DATASET — ZERO REAL PHI",
            "strata": category_stats,
        },
        "naive_vector_rag": b_sum,
        "langgraph_fastmcp_temporal_rag": g_sum,
        "cases": case_rows,
    }

    out_path = REPO_ROOT / "benchmarks" / "results.json"
    out_path.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Live AWS Bedrock 50-case clinical eval")
    parser.add_argument("--max-workers", type=int, default=3)
    parser.add_argument("--resume", action="store_true", help="Resume from existing jsonl")
    args = parser.parse_args()

    res = run_live_evaluation(max_workers=args.max_workers, resume_jsonl=args.resume)
    b = res["naive_vector_rag"]
    g = res["langgraph_fastmcp_temporal_rag"]

    print("\n=== LIVE AWS BEDROCK 50-CASE TRAJECTORY EVALUATION ===")
    print(f"Models: {res['llm_model_id']} + {res['embedding_model_id']}")
    print(
        f"Overall Decision Accuracy        : Naive {b['overall_decision_accuracy_pct']}% "
        f"({b['correct_decisions']}/50) -> LangGraph+FastMCP {g['overall_decision_accuracy_pct']}% "
        f"({g['correct_decisions']}/50)"
    )
    print(
        f"Mid-Year Policy-Version Accuracy : Naive {b['policy_version_accuracy_midyear_pct']}% "
        f"({b['midyear_version_correct']}/{b['midyear_total']}) -> LangGraph+FastMCP "
        f"{g['policy_version_accuracy_midyear_pct']}% ({g['midyear_version_correct']}/{g['midyear_total']})"
    )
    print(
        f"False Auto-Denials (Incomplete)  : Naive {b['false_auto_denial_rate_incomplete_ambiguous_pct']}% "
        f"({b['false_auto_denials_incomplete_ambiguous']}/{b['incomplete_ambiguous_total']}) -> "
        f"LangGraph+FastMCP {g['false_auto_denial_rate_incomplete_ambiguous_pct']}% "
        f"({g['false_auto_denials_incomplete_ambiguous']}/{g['incomplete_ambiguous_total']}, "
        f"interrupt() escalated={g['escalated_incomplete_ambiguous']}/{g['incomplete_ambiguous_total']})"
    )
    print(
        f"Unsupported Citations            : Naive {b['unsupported_citation_rate_pct']}% "
        f"({b['unsupported_citations']}/{b['total_citations']}) -> "
        f"LangGraph+FastMCP {g['unsupported_citation_rate_pct']}% "
        f"({g['unsupported_citations']}/{g['total_citations']})"
    )
    print(
        f"Synthetic PHI Leaks in Traces    : Naive {b['raw_phi_leaks_cases']}/50 -> "
        f"LangGraph+FastMCP {g['raw_phi_leaks_cases']}/50"
    )
    print(
        f"Latency p50 / p95 (ms)           : Naive {b['latency_p50_ms']}/{b['latency_p95_ms']} ms -> "
        f"LangGraph+FastMCP {g['latency_p50_ms']}/{g['latency_p95_ms']} ms"
    )
    print(
        f"Tokens (in/out) & Cost USD       : Naive {b['total_input_tokens']}/{b['total_output_tokens']} "
        f"(${b['total_cost_usd']}) | LangGraph+FastMCP {g['total_input_tokens']}/{g['total_output_tokens']} "
        f"(${g['total_cost_usd']}) | Total ${res['total_eval_cost_usd']}"
    )


if __name__ == "__main__":
    main()
