"""LangGraph-Style 3-Node Prior-Authorization State Machine with SQLite Checkpointing.

Graph topology:
    [PHI Redactor] -> [MCP Temporal Hybrid Retriever]
        -> Node 1: ProposerNode   (evaluates criteria, drafts rationale + verbatim citations)
        -> Node 2: CriticNode     (audits policy-version match, missing/stale labs,
                                   conflicting dates/evidence, citation span integrity)
        -> Node 3: EscalationGate (HARD SAFETY INVARIANT: never auto-denies when
                                   incomplete, stale, conflicting, or uncertain; pauses
                                   checkpoint and enqueues structured HITL review packet)

Persists graph checkpoints, HITL clinician escalation queue, and OTel traces in SQLite.
"""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.app.mcp_server import CMSPolicyMCPServer
from backend.app.phi_redactor import redact_phi
from backend.app.telemetry import TraceRecorder, estimate_tokens


def default_db_path() -> Path:
    env_path = os.environ.get("PRIOR_AUTH_DB_PATH")
    if env_path:
        return Path(env_path)
    # AWS Lambda filesystem is read-only outside /tmp
    if os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        return Path("/tmp/prior_auth_checkpoints.db")
    return Path(__file__).resolve().parents[2] / "data" / "prior_auth_checkpoints.db"


class CheckpointStore:
    """SQLite persistence layer for LangGraph checkpoints, HITL escalations, and OTel traces."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path) if db_path else default_db_path()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS checkpoints (
                    thread_id TEXT PRIMARY KEY,
                    case_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    current_node TEXT NOT NULL,
                    decision TEXT NOT NULL,
                    policy_version_id TEXT NOT NULL,
                    state_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS escalations (
                    escalation_id TEXT PRIMARY KEY,
                    thread_id TEXT NOT NULL,
                    case_id TEXT NOT NULL,
                    service_date TEXT NOT NULL,
                    procedure_name TEXT NOT NULL,
                    policy_version_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    recommended_action TEXT NOT NULL,
                    priority TEXT NOT NULL,
                    packet_json TEXT NOT NULL,
                    reviewer_action TEXT,
                    reviewer_notes TEXT,
                    resolved_at TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS traces (
                    trace_id TEXT PRIMARY KEY,
                    case_id TEXT NOT NULL,
                    workflow TEXT NOT NULL,
                    total_duration_ms REAL NOT NULL,
                    phi_verified INTEGER NOT NULL,
                    trace_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

    def save_checkpoint(
        self,
        thread_id: str,
        case_id: str,
        status: str,
        current_node: str,
        decision: str,
        policy_version_id: str,
        state: dict[str, Any],
    ) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO checkpoints
                    (thread_id, case_id, status, current_node, decision, policy_version_id, state_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(thread_id) DO UPDATE SET
                    status=excluded.status,
                    current_node=excluded.current_node,
                    decision=excluded.decision,
                    state_json=excluded.state_json,
                    updated_at=excluded.updated_at
                """,
                (
                    thread_id,
                    case_id,
                    status,
                    current_node,
                    decision,
                    policy_version_id,
                    json.dumps(state),
                    now,
                    now,
                ),
            )

    def upsert_escalation(
        self,
        thread_id: str,
        case_id: str,
        service_date: str,
        procedure_name: str,
        policy_version_id: str,
        packet: dict[str, Any],
    ) -> str:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT escalation_id FROM escalations WHERE case_id = ? AND status = 'PENDING_REVIEW'",
                (case_id,),
            ).fetchone()
            if existing:
                esc_id = existing["escalation_id"]
                conn.execute(
                    """
                    UPDATE escalations
                    SET thread_id=?, service_date=?, procedure_name=?, policy_version_id=?,
                        recommended_action=?, priority=?, packet_json=?
                    WHERE escalation_id=?
                    """,
                    (
                        thread_id,
                        service_date,
                        procedure_name,
                        policy_version_id,
                        packet["recommended_clinician_action"],
                        packet["priority"],
                        json.dumps(packet),
                        esc_id,
                    ),
                )
                return esc_id

            esc_id = f"ESC-{uuid.uuid4().hex[:8].upper()}"
            conn.execute(
                """
                INSERT INTO escalations
                    (escalation_id, thread_id, case_id, service_date, procedure_name, policy_version_id,
                     status, recommended_action, priority, packet_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', ?, ?, ?, ?)
                """,
                (
                    esc_id,
                    thread_id,
                    case_id,
                    service_date,
                    procedure_name,
                    policy_version_id,
                    packet["recommended_clinician_action"],
                    packet["priority"],
                    json.dumps(packet),
                    now,
                ),
            )
            return esc_id

    def list_escalations(self, status: str | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if status:
                rows = conn.execute(
                    "SELECT * FROM escalations WHERE status = ? ORDER BY created_at DESC",
                    (status,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM escalations ORDER BY created_at DESC"
                ).fetchall()
        results: list[dict[str, Any]] = []
        for row in rows:
            results.append(
                {
                    "escalation_id": row["escalation_id"],
                    "thread_id": row["thread_id"],
                    "case_id": row["case_id"],
                    "service_date": row["service_date"],
                    "procedure_name": row["procedure_name"],
                    "policy_version_id": row["policy_version_id"],
                    "status": row["status"],
                    "recommended_action": row["recommended_action"],
                    "priority": row["priority"],
                    "packet": json.loads(row["packet_json"]),
                    "reviewer_action": row["reviewer_action"],
                    "reviewer_notes": row["reviewer_notes"],
                    "resolved_at": row["resolved_at"],
                    "created_at": row["created_at"],
                }
            )
        return results

    def resolve_escalation(
        self,
        escalation_id: str,
        action: str,
        reviewer_notes: str = "",
        reviewer_name: str = "Dr. Attending Reviewer (MD)",
    ) -> dict[str, Any] | None:
        valid_actions = {"APPROVE", "REQUEST_ADDITIONAL_INFO", "DENY_WITH_ATTESTATION"}
        norm_action = action.upper()
        if norm_action not in valid_actions:
            raise ValueError(f"Invalid clinician action: {action}. Must be one of {sorted(valid_actions)}")

        now = datetime.now(timezone.utc).isoformat()
        new_status = (
            "APPROVED_BY_CLINICIAN"
            if norm_action == "APPROVE"
            else "INFO_REQUESTED"
            if norm_action == "REQUEST_ADDITIONAL_INFO"
            else "DENIED_BY_CLINICIAN"
        )
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM escalations WHERE escalation_id = ?",
                (escalation_id,),
            ).fetchone()
            if not row:
                return None

            note_entry = f"[{reviewer_name}] {reviewer_notes}".strip()
            conn.execute(
                """
                UPDATE escalations
                SET status=?, reviewer_action=?, reviewer_notes=?, resolved_at=?
                WHERE escalation_id=?
                """,
                (new_status, norm_action, note_entry, now, escalation_id),
            )
            conn.execute(
                """
                UPDATE checkpoints
                SET status='RESUMED_AND_COMPLETED', decision=?, updated_at=?
                WHERE thread_id=?
                """,
                (new_status, now, row["thread_id"]),
            )
            updated = conn.execute(
                "SELECT * FROM escalations WHERE escalation_id = ?",
                (escalation_id,),
            ).fetchone()

        return {
            "escalation_id": updated["escalation_id"],
            "thread_id": updated["thread_id"],
            "case_id": updated["case_id"],
            "status": updated["status"],
            "reviewer_action": updated["reviewer_action"],
            "reviewer_notes": updated["reviewer_notes"],
            "resolved_at": updated["resolved_at"],
        }

    def save_trace(self, trace: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO traces
                    (trace_id, case_id, workflow, total_duration_ms, phi_verified, trace_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    trace["trace_id"],
                    trace["case_id"],
                    trace["workflow"],
                    trace["total_duration_ms"],
                    1 if trace["phi_audit"]["verified_zero_phi_leaks"] else 0,
                    json.dumps(trace),
                    trace["created_at"],
                ),
            )

    def list_traces(self, limit: int = 20) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT trace_json FROM traces ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [json.loads(r["trace_json"]) for r in rows]


def _evaluate_clause(clause: dict[str, Any], facts: dict[str, Any]) -> dict[str, Any]:
    """Evaluate a single CMS policy clause against structured clinical facts.

    Returns status in {'MET', 'UNMET', 'MISSING_EVIDENCE', 'STALE_EVIDENCE', 'UNCERTAIN_OVERRIDE'}.
    """
    override_field = clause.get("override_field")
    if override_field:
        override_val = facts.get(override_field)
        if override_val is True:
            return {
                "status": "MET",
                "observed_value": f"{override_field}=True (clinical override)",
                "rationale": f"Clinical exception '{override_field}' is explicitly documented, satisfying {clause['clause_id']}.",
            }
        if override_val is None and facts.get("ambiguous_clinical_nuance"):
            # Potential clinical exception is ambiguous — flag for Critic/HITL!
            return {
                "status": "UNCERTAIN_OVERRIDE",
                "observed_value": f"{override_field}=None (ambiguous note)",
                "rationale": f"Potential exception '{override_field}' is indeterminate in clinical note; cannot auto-deny.",
            }

    field_name = clause["field"]
    val = facts.get(field_name)
    if val is None:
        return {
            "status": "MISSING_EVIDENCE",
            "observed_value": None,
            "rationale": f"Required clinical evidence '{clause['required_evidence']}' ({field_name}) is missing from submitted packet.",
        }

    # Check lab/imaging freshness requirement (max_age_days)
    age_field = clause.get("age_field")
    max_age = clause.get("max_age_days")
    if age_field and max_age is not None:
        age_val = facts.get(age_field)
        if age_val is None:
            return {
                "status": "MISSING_EVIDENCE",
                "observed_value": f"{field_name}={val}, {age_field}=None",
                "rationale": f"Collection date for '{field_name}' is missing (must verify <= {max_age} days prior to service date).",
            }
        if age_val > max_age:
            return {
                "status": "STALE_EVIDENCE",
                "observed_value": f"{field_name}={val} ({age_val}d old > {max_age}d limit)",
                "rationale": f"Documented {field_name}={val} was collected {age_val} days ago, exceeding the {max_age}-day freshness window.",
            }

    # Determine effective threshold (supporting conditional overrides like ASCVD or BMI weight counseling)
    threshold = clause["threshold"]
    cond = clause.get("conditional_override")
    uncertain_conditional = False
    if cond:
        cond_val = facts.get(cond["field"])
        if cond_val == cond["equals"]:
            threshold = cond["alt_threshold"]
        elif cond_val is None:
            # Check if the value sits in the conditional window (between primary & alt threshold)
            alt_t = cond["alt_threshold"]
            op = clause["operator"]
            if op == ">=" and alt_t <= val < threshold:
                uncertain_conditional = True
            elif op == "<=" and threshold < val <= alt_t:
                uncertain_conditional = True

    if uncertain_conditional:
        return {
            "status": "UNCERTAIN_OVERRIDE",
            "observed_value": f"{field_name}={val}, {cond['field']}=None",
            "rationale": (
                f"Observed {field_name}={val} falls in the conditional carve-out band "
                f"(threshold {threshold} vs {cond['alt_threshold']} if {cond['field']}={cond['equals']}), "
                f"but '{cond['field']}' is not definitively documented."
            ),
        }

    op = clause["operator"]
    passed = False
    if op == ">=":
        passed = val >= threshold
    elif op == "<=":
        passed = val <= threshold
    elif op == "==":
        passed = val == threshold
    elif op == "in":
        passed = val in threshold

    if passed:
        return {
            "status": "MET",
            "observed_value": val,
            "rationale": f"Observed {field_name}={val} satisfies policy requirement ({op} {threshold}).",
        }

    return {
        "status": "UNMET",
        "observed_value": val,
        "rationale": f"Observed {field_name}={val} does not meet policy threshold ({op} {threshold}).",
    }


class PriorAuthGraphAgent:
    """3-Node LangGraph-style Prior Authorization Agent with SQLite Checkpointing."""

    def __init__(
        self,
        mcp_server: CMSPolicyMCPServer | None = None,
        store: CheckpointStore | None = None,
    ) -> None:
        self.mcp = mcp_server or CMSPolicyMCPServer()
        self.store = store or CheckpointStore()

    def evaluate(
        self,
        case: dict[str, Any],
        persist: bool = True,
    ) -> dict[str, Any]:
        """Run full auditable pipeline:
        PHI Redaction -> MCP Temporal Hybrid Retrieve -> Proposer -> Critic -> Escalation Gate."""
        case_id = case["case_id"]
        service_date = case["service_date"]
        procedure_code = case.get("procedure_code", "")
        procedure_name = case.get("procedure_name", "")
        icd10 = case.get("icd10", "")
        known_phi = case.get("patient_demographics") or {}
        clinical_facts = case.get("clinical_facts") or {}

        thread_id = f"thr-{case_id}-{uuid.uuid4().hex[:6]}"
        tracer = TraceRecorder(case_id=case_id, workflow_name="langgraph-prior-auth-v1")

        # ------------------------------------------------------------------
        # Stage 0: Deterministic PHI Redaction Middleware (BEFORE model/logs)
        # ------------------------------------------------------------------
        t0 = tracer.start_span()
        redaction = redact_phi(case.get("clinical_note", ""), known_identifiers=known_phi)
        tracer.record_span(
            name="middleware.phi_redaction",
            stage="phi_redaction",
            t_start=t0,
            status="OK" if redaction.raw_leak_check_passed else "ERROR",
            attributes={
                "total_redactions": redaction.total_redactions,
                "counts_by_type": redaction.counts_by_type,
                "raw_leak_check_passed": redaction.raw_leak_check_passed,
            },
        )
        redacted_note = redaction.redacted_text

        # ------------------------------------------------------------------
        # Stage 1: MCP Hybrid + Temporal Effective-Date Policy Retrieval
        # ------------------------------------------------------------------
        t1 = tracer.start_span()
        mcp_query = f"{procedure_name} {procedure_code} {icd10} {redacted_note}"
        mcp_response = self.mcp.search_cms_policies(
            query=mcp_query,
            service_date=service_date,
            procedure_code=procedure_code,
            icd10=icd10,
            top_k=3,
        )
        top_policy = mcp_response["results"][0]
        tracer.record_span(
            name="mcp.search_cms_policies",
            stage="mcp_hybrid_retrieve",
            t_start=t1,
            input_tokens=estimate_tokens(mcp_query),
            output_tokens=estimate_tokens(json.dumps(top_policy["clauses"])),
            attributes={
                "mcp_server": mcp_response["mcp_server"],
                "service_date": service_date,
                "selected_policy_id": top_policy["policy_id"],
                "selected_version_id": top_policy["version_id"],
                "bm25": top_policy["scores"]["bm25"],
                "dense_cosine": top_policy["scores"]["dense_cosine"],
                "cross_encoder_rerank": top_policy["scores"]["cross_encoder_rerank"],
                "filtered_out_versions": mcp_response["temporal_filter"]["filtered_out_versions"],
            },
        )

        # ------------------------------------------------------------------
        # Node 1: ProposerNode — Criterion-by-Criterion Evaluation & Citations
        # ------------------------------------------------------------------
        t2 = tracer.start_span()
        proposer_out = self._run_proposer(
            redacted_note=redacted_note,
            clinical_facts=clinical_facts,
            policy=top_policy,
        )
        tracer.record_span(
            name="langgraph.node.proposer",
            stage="proposer",
            t_start=t2,
            input_tokens=estimate_tokens(redacted_note) + estimate_tokens(json.dumps(top_policy["clauses"])),
            output_tokens=estimate_tokens(json.dumps(proposer_out)),
            attributes={
                "draft_decision": proposer_out["draft_decision"],
                "criteria_evaluated": len(proposer_out["criteria_assessments"]),
                "citations_emitted": len(proposer_out["citations"]),
            },
        )

        # ------------------------------------------------------------------
        # Node 2: CriticNode — Independent Audit for Gaps, Conflicts & Spans
        # ------------------------------------------------------------------
        t3 = tracer.start_span()
        critic_out = self._run_critic(
            service_date=service_date,
            clinical_facts=clinical_facts,
            policy=top_policy,
            proposer_out=proposer_out,
        )
        tracer.record_span(
            name="langgraph.node.critic",
            stage="critic",
            t_start=t3,
            input_tokens=estimate_tokens(json.dumps(proposer_out)),
            output_tokens=estimate_tokens(json.dumps(critic_out)),
            attributes={
                "audit_passed": critic_out["audit_passed"],
                "flag_count": len(critic_out["flags"]),
                "unsupported_citations": critic_out["unsupported_citations"],
                "policy_version_verified": critic_out["policy_version_verified"],
            },
        )

        # ------------------------------------------------------------------
        # Node 3: EscalationGateNode — Hard Clinical Safety Invariant
        # ------------------------------------------------------------------
        t4 = tracer.start_span()
        gate_out = self._run_escalation_gate(
            case_id=case_id,
            service_date=service_date,
            procedure_name=procedure_name,
            policy=top_policy,
            proposer_out=proposer_out,
            critic_out=critic_out,
        )
        tracer.record_span(
            name="langgraph.node.escalation_gate",
            stage="escalation_gate",
            t_start=t4,
            input_tokens=estimate_tokens(json.dumps(critic_out)),
            output_tokens=estimate_tokens(json.dumps(gate_out)),
            attributes={
                "final_decision": gate_out["final_decision"],
                "checkpoint_status": gate_out["checkpoint_status"],
                "hitl_escalated": gate_out["hitl_escalated"],
                "safety_invariant_enforced": gate_out["safety_invariant_enforced"],
            },
        )

        trace = tracer.finalize(known_identifiers=known_phi)

        # Persist SQLite checkpoint, escalation packet (if paused), and OTel trace
        escalation_id: str | None = None
        if persist:
            checkpoint_state = {
                "case_id": case_id,
                "service_date": service_date,
                "procedure_name": procedure_name,
                "policy_version_id": top_policy["version_id"],
                "proposer": proposer_out,
                "critic": critic_out,
                "escalation_gate": gate_out,
                "trace_id": trace["trace_id"],
            }
            self.store.save_checkpoint(
                thread_id=thread_id,
                case_id=case_id,
                status=gate_out["checkpoint_status"],
                current_node="escalation_gate",
                decision=gate_out["final_decision"],
                policy_version_id=top_policy["version_id"],
                state=checkpoint_state,
            )
            if gate_out["hitl_escalated"] and gate_out["clinician_packet"]:
                escalation_id = self.store.upsert_escalation(
                    thread_id=thread_id,
                    case_id=case_id,
                    service_date=service_date,
                    procedure_name=procedure_name,
                    policy_version_id=top_policy["version_id"],
                    packet=gate_out["clinician_packet"],
                )
                gate_out["escalation_id"] = escalation_id
            self.store.save_trace(trace)

        return {
            "thread_id": thread_id,
            "case_id": case_id,
            "service_date": service_date,
            "procedure_code": procedure_code,
            "procedure_name": procedure_name,
            "icd10": icd10,
            "synthetic_data_disclaimer": "100% SYNTHETIC — ZERO REAL PHI",
            "final_decision": gate_out["final_decision"],
            "checkpoint_status": gate_out["checkpoint_status"],
            "escalation_id": escalation_id,
            "policy_selected": {
                "policy_id": top_policy["policy_id"],
                "version_id": top_policy["version_id"],
                "title": top_policy["title"],
                "effective_from": top_policy["effective_from"],
                "effective_to": top_policy["effective_to"],
                "amendment_summary": top_policy["amendment_summary"],
                "scores": top_policy["scores"],
            },
            "phi_redaction": redaction.to_dict(),
            "mcp_retrieval": {
                "server": mcp_response["mcp_server"],
                "tool": mcp_response["tool"],
                "temporal_filter": mcp_response["temporal_filter"],
                "top_candidates": [
                    {
                        "version_id": r["version_id"],
                        "title": r["title"],
                        "effective_from": r["effective_from"],
                        "effective_to": r["effective_to"],
                        "scores": r["scores"],
                    }
                    for r in mcp_response["results"]
                ],
            },
            "nodes": {
                "proposer": proposer_out,
                "critic": critic_out,
                "escalation_gate": gate_out,
            },
            "trace": trace,
        }

    def _run_proposer(
        self,
        redacted_note: str,
        clinical_facts: dict[str, Any],
        policy: dict[str, Any],
    ) -> dict[str, Any]:
        assessments: list[dict[str, Any]] = []
        citations: list[dict[str, str]] = []

        for clause in policy["clauses"]:
            ev = _evaluate_clause(clause, clinical_facts)
            citation = {
                "policy_id": policy["policy_id"],
                "version_id": policy["version_id"],
                "clause_id": clause["clause_id"],
                "span": clause["span"],
            }
            citations.append(citation)
            assessments.append(
                {
                    "clause_id": clause["clause_id"],
                    "title": clause["title"],
                    "status": ev["status"],
                    "observed_value": ev["observed_value"],
                    "rationale": ev["rationale"],
                    "required_evidence": clause["required_evidence"],
                    "citation": citation,
                }
            )

        statuses = [a["status"] for a in assessments]
        if all(s == "MET" for s in statuses):
            draft_decision = "APPROVE"
            summary = (
                f"All {len(assessments)} medical-necessity criteria under "
                f"{policy['version_id']} are met with verbatim policy citations."
            )
        elif any(s in {"MISSING_EVIDENCE", "STALE_EVIDENCE", "UNCERTAIN_OVERRIDE"} for s in statuses):
            draft_decision = "NEEDS_CLARIFICATION"
            summary = (
                f"Incomplete, stale, or uncertain evidence detected across "
                f"{sum(1 for s in statuses if s != 'MET')} clause(s) of {policy['version_id']}."
            )
        else:
            draft_decision = "DENY_CRITERIA_NOT_MET"
            unmet_ids = [a["clause_id"] for a in assessments if a["status"] == "UNMET"]
            summary = (
                f"Complete clinical record explicitly fails hard coverage criteria "
                f"({', '.join(unmet_ids)}) under {policy['version_id']}."
            )

        return {
            "node": "Proposer",
            "draft_decision": draft_decision,
            "summary": summary,
            "redacted_note_excerpt": redacted_note[:240],
            "criteria_assessments": assessments,
            "citations": citations,
        }

    def _run_critic(
        self,
        service_date: str,
        clinical_facts: dict[str, Any],
        policy: dict[str, Any],
        proposer_out: dict[str, Any],
    ) -> dict[str, Any]:
        flags: list[dict[str, str]] = []

        # Audit 1: Temporal effective-date verification
        policy_version_verified = (
            policy["effective_from"] <= service_date <= policy["effective_to"]
        )
        if not policy_version_verified:
            flags.append(
                {
                    "code": "POLICY_VERSION_MISMATCH",
                    "severity": "HIGH",
                    "detail": (
                        f"Selected policy {policy['version_id']} ({policy['effective_from']}..{policy['effective_to']}) "
                        f"is not effective on service_date {service_date}."
                    ),
                }
            )

        # Audit 2: Verbatim clause citation & span verification
        clause_map = {c["clause_id"]: c for c in policy["clauses"]}
        unsupported_citations = 0
        for cit in proposer_out["citations"]:
            c = clause_map.get(cit["clause_id"])
            if (
                c is None
                or cit["policy_id"] != policy["policy_id"]
                or cit["version_id"] != policy["version_id"]
                or cit["span"] not in c["text"]
            ):
                unsupported_citations += 1
                flags.append(
                    {
                        "code": "UNSUPPORTED_CITATION",
                        "severity": "HIGH",
                        "detail": f"Citation {cit['clause_id']} could not be verified verbatim against {policy['version_id']}.",
                    }
                )

        # Audit 3: Missing prerequisites, expired lab dates, and uncertain clinical overrides
        for a in proposer_out["criteria_assessments"]:
            if a["status"] == "MISSING_EVIDENCE":
                flags.append(
                    {
                        "code": "MISSING_PREREQUISITE",
                        "severity": "HIGH",
                        "detail": f"{a['clause_id']}: {a['rationale']} Required: {a['required_evidence']}.",
                    }
                )
            elif a["status"] == "STALE_EVIDENCE":
                flags.append(
                    {
                        "code": "STALE_LAB_OR_IMAGING",
                        "severity": "HIGH",
                        "detail": f"{a['clause_id']}: {a['rationale']}",
                    }
                )
            elif a["status"] == "UNCERTAIN_OVERRIDE":
                flags.append(
                    {
                        "code": "UNCERTAIN_CLINICAL_EXCEPTION",
                        "severity": "HIGH",
                        "detail": f"{a['clause_id']}: {a['rationale']}",
                    }
                )

        # Audit 4: Conflicting clinical reports or documented clinical nuance
        for conflict in clinical_facts.get("conflicting_evidence") or []:
            flags.append(
                {
                    "code": "CONFLICTING_CLINICAL_EVIDENCE",
                    "severity": "HIGH",
                    "detail": conflict,
                }
            )

        nuance = clinical_facts.get("ambiguous_clinical_nuance")
        if nuance:
            flags.append(
                {
                    "code": "AMBIGUOUS_CLINICAL_NUANCE",
                    "severity": "HIGH",
                    "detail": nuance,
                }
            )

        return {
            "node": "Critic",
            "audit_passed": len(flags) == 0,
            "policy_version_verified": policy_version_verified,
            "unsupported_citations": unsupported_citations,
            "flags": flags,
            "audit_summary": (
                "Critic verified temporal policy version, verbatim clause spans, lab freshness, and clinical consistency with 0 flags."
                if len(flags) == 0
                else f"Critic raised {len(flags)} audit flag(s) requiring mandatory clinician HITL escalation."
            ),
        }

    def _run_escalation_gate(
        self,
        case_id: str,
        service_date: str,
        procedure_name: str,
        policy: dict[str, Any],
        proposer_out: dict[str, Any],
        critic_out: dict[str, Any],
    ) -> dict[str, Any]:
        """Enforce hard safety invariant: NEVER auto-deny on incomplete, stale,
        conflicting, or uncertain clinical evidence."""
        flags = critic_out["flags"]
        must_escalate = len(flags) > 0 or proposer_out["draft_decision"] == "NEEDS_CLARIFICATION"

        if must_escalate:
            flag_codes = {f["code"] for f in flags}
            if flag_codes & {"CONFLICTING_CLINICAL_EVIDENCE", "AMBIGUOUS_CLINICAL_NUANCE", "UNCERTAIN_CLINICAL_EXCEPTION"}:
                recommended_action = "MEDICAL_DIRECTOR_REVIEW"
                priority = "HIGH"
            else:
                recommended_action = "REQUEST_ADDITIONAL_INFO"
                priority = "MEDIUM"

            missing_items = [
                a["required_evidence"]
                for a in proposer_out["criteria_assessments"]
                if a["status"] in {"MISSING_EVIDENCE", "STALE_EVIDENCE", "UNCERTAIN_OVERRIDE"}
            ]
            packet = {
                "case_id": case_id,
                "service_date": service_date,
                "procedure_name": procedure_name,
                "active_policy_version": policy["version_id"],
                "priority": priority,
                "recommended_clinician_action": recommended_action,
                "auto_denial_blocked": True,
                "critic_flags": flags,
                "missing_or_stale_documents": missing_items,
                "verified_citations": proposer_out["citations"],
                "clinician_prompt": (
                    "Safety Gate paused automated adjudication (zero auto-denial invariant). "
                    "Please review Critic audit flags and either Approve, Request Additional Labs/Notes, "
                    "or issue a Clinician-Attested Non-Coverage Determination."
                ),
            }
            return {
                "node": "EscalationGate",
                "final_decision": "ESCALATE_HITL",
                "checkpoint_status": "PAUSED_FOR_CLINICIAN",
                "hitl_escalated": True,
                "safety_invariant_enforced": True,
                "reason": f"Auto-denial blocked by safety invariant ({len(flags)} Critic flag(s)). Routed to HITL Clinician Queue.",
                "clinician_packet": packet,
            }

        # Zero Critic flags: complete, verified, non-conflicting evidence
        final_decision = proposer_out["draft_decision"]
        return {
            "node": "EscalationGate",
            "final_decision": final_decision,
            "checkpoint_status": "COMPLETED",
            "hitl_escalated": False,
            "safety_invariant_enforced": True,
            "reason": (
                "All active policy criteria verified with 0 Critic flags -> Approved."
                if final_decision == "APPROVE"
                else "Complete, non-conflicting record explicitly fails documented hard clinical thresholds with 0 missing/stale evidence -> Criteria Not Met."
            ),
            "clinician_packet": None,
        }
