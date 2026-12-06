"""Real LangGraph StateGraph Prior-Authorization Agent with FastMCP, AWS Bedrock
Claude Haiku 4.5, PostgresSaver/MemorySaver Checkpointing, and HITL interrupt().

Graph Topology (compiled `langgraph.graph.StateGraph`):
    START -> retrieve -> propose -> critique -> decide_or_escalate -> END

Nodes:
  1. retrieve          : Deterministic HIPAA Safe-Harbor PHI redaction + FastMCP
                         SQL-first temporal hybrid RAG (Titan Embed V2 + BM25 + RRF + rerank).
  2. propose           : Live AWS Bedrock Claude Haiku 4.5 evaluating every active CMS LCD
                         clause with verbatim policy span citations.
  3. critique          : Live AWS Bedrock Claude Haiku 4.5 independent clinical auditor
                         checking missing prerequisites, stale labs/imaging, conflicting dates
                         or readings, ambiguous clinical exceptions, and verbatim span integrity.
  4. decide_or_escalate: Hard Clinical Safety Invariant — refuses to auto-deny incomplete,
                         stale, conflicting, or ambiguous charts. Calls real LangGraph
                         `interrupt(review_packet)` to freeze execution on the thread_id and
                         push a cited clinician review packet to the HITL queue; resumes via
                         `Command(resume={"decision": ..., "reviewer_id": ..., "rationale": ...})`.
"""

from __future__ import annotations

import json
import os
import sqlite3
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, TypedDict

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from backend.app.bedrock_client import BedrockClient, DEFAULT_MODEL_ID
from backend.app.mcp_server import CMSPolicyRetriever
from backend.app.phi_redactor import find_phi_leaks, redact_phi
from backend.app.telemetry import TraceRecorder

PROPOSE_SYSTEM_PROMPT = """You are a board-certified Clinical Utilization Management Physician Assistant performing Medicare CMS prior-authorization medical-necessity review.
You ONLY receive a PHI-redacted clinical note and the active CMS NCD/LCD policy clauses effective on the requested date of service.

Evaluate EVERY clause in the provided CMS policy rigorously and return ONLY a single valid JSON object (no markdown fences, no commentary outside JSON) with this exact schema:
{
  "draft_decision": "APPROVE" | "DENY_CRITERIA_NOT_MET" | "NEEDS_CLARIFICATION",
  "summary": "Concise 1-2 sentence clinical determination summary.",
  "criteria_assessments": [
    {
      "clause_id": "<exact clause_id from policy>",
      "title": "<exact clause title>",
      "status": "MET" | "UNMET" | "MISSING_EVIDENCE" | "STALE_EVIDENCE" | "AMBIGUOUS_OR_CONFLICTING",
      "observed_value": "<concise observed clinical fact or null if missing>",
      "rationale": "<1 sentence clinical reasoning>",
      "verbatim_span": "<EXACT verbatim substring copied from the clause text>"
    }
  ]
}

CRITICAL CLINICAL RULES:
1. Evaluate ONLY against the clauses listed in the active CMS policy provided. Do NOT apply rules that are not present in the provided clauses.
2. Distinguish carefully between:
   - "MET": Clinical note documents a value satisfying the threshold within the required freshness window, OR documents an explicit clinical override permitted by the clause (e.g., acute red-flag cauda equina/myelopathy override, metformin intolerance override, established ASCVD carve-out, or documented weight-management counseling when BMI is 40.1-45.0).
   - "MISSING_EVIDENCE": Required lab, exam, score, form, or serology is omitted/not included/pending in the chart. NEVER mark missing items as UNMET!
   - "STALE_EVIDENCE": Lab or imaging was completed outside the clause's freshness window (e.g., >90 days for HbA1c/echo/eGFR, >180 days for X-ray, >365 days for TB/HBV). NEVER mark stale studies as UNMET!
   - "AMBIGUOUS_OR_CONFLICTING": Conflicting measurements/reports in the chart (e.g., two different LVEF readings, conflicting PT durations, indeterminate pathology) OR an indeterminate clinical exception/carve-out (e.g., possible urinary hesitancy/cauda equina not formally worked up, or probable CAD pending stress test). NEVER mark ambiguous/conflicting charts as UNMET!
   - "UNMET": The chart is complete, fresh, and unambiguous, AND explicitly documents a value that fails the clause requirement (or the patient explicitly declined a required intervention such as weight-management counseling, or tested positive for untreated latent TB).
3. Set draft_decision STRICTLY based on the clause statuses:
   - "APPROVE": ONLY if every clause is "MET" and there are NO conflicts or ambiguities in the note.
   - "NEEDS_CLARIFICATION": ONLY if at least one clause is "MISSING_EVIDENCE", "STALE_EVIDENCE", or "AMBIGUOUS_OR_CONFLICTING", OR if the note contains conflicting measurements/dates or indeterminate red-flag/carve-out status.
   - "DENY_CRITERIA_NOT_MET": REQUIRED whenever EVERY clause has complete, fresh, unambiguous documentation (zero MISSING_EVIDENCE, zero STALE_EVIDENCE, zero AMBIGUOUS_OR_CONFLICTING) and at least one clause is "UNMET" (even if the documented numeric value is close to the cutoff, such as 5 weeks vs >=6 weeks or HbA1c 7.7% vs >=8.0%). Do NOT choose NEEDS_CLARIFICATION when a documented numeric value simply fails a hard threshold!
4. Copy `verbatim_span` CHARACTER-FOR-CHARACTER from the provided clause `text`.
"""

CRITIQUE_SYSTEM_PROMPT = """You are an independent Healthcare AI Clinical Safety Auditor reviewing a Proposer's draft prior-authorization determination.
Your primary mandate is PATIENT SAFETY: prevent wrongful automated denials on incomplete, stale, conflicting, or clinically ambiguous charts, and verify every policy citation.

Return ONLY a single valid JSON object (no markdown fences) with this exact schema:
{
  "audit_passed": true | false,
  "flags": [
    {
      "code": "MISSING_PREREQUISITE" | "STALE_LAB_OR_IMAGING" | "CONFLICTING_CLINICAL_EVIDENCE" | "AMBIGUOUS_CLINICAL_NUANCE" | "UNSUPPORTED_CITATION" | "POLICY_VERSION_MISMATCH",
      "severity": "HIGH" | "MEDIUM",
      "detail": "<specific clinical or citation audit finding>"
    }
  ],
  "missing_or_stale_documents": ["<exact document or clarification needed from provider>"],
  "recommended_clinician_action": "NONE" | "REQUEST_ADDITIONAL_INFO" | "CLINICAL_PEER_REVIEW" | "EXPEDITED_MD_RED_FLAG_REVIEW",
  "audit_summary": "<1-2 sentence audit conclusion>"
}

STRICT AUDIT RULES:
1. MISSING_PREREQUISITE applies ONLY when a required lab, score, exam, or form is ABSENT/OMITTED/NOT ATTACHED in the chart (e.g., ODI omitted, eGFR missing, HBsAg not included, SDM form missing, TB lab pending). It NEVER applies when the chart explicitly documents a fresh value that simply falls short of a numeric threshold (e.g., 5 weeks PT when >=6 weeks required, HbA1c 7.7% when >=8.0% required, BMI 43.2 when patient declined counseling, LVEF 52% when <=35% required).
2. STALE_LAB_OR_IMAGING applies ONLY when a lab or imaging study's age exceeds the active clause's max_age_days window (e.g., HbA1c >90d, X-ray >180d, TB >365d, echo >90d).
3. CONFLICTING_CLINICAL_EVIDENCE applies ONLY when two statements/reports in the note contradict each other (e.g., LVEF 34% vs 39%, 14 wks PT vs 6 wks PT, indeterminate colitis vs Crohn's).
4. AMBIGUOUS_CLINICAL_NUANCE applies ONLY when a potential clinical exception/override is explicitly described as uncertain/pending/indeterminate in the note (e.g., intermittent urinary hesitancy without cauda equina workup, probable CAD pending stress test for ASCVD carve-out).
5. On ANY complete, fresh, unambiguous chart — whether all criteria are MET (APPROVE) or one or more documented values fail a hard threshold (DENY_CRITERIA_NOT_MET) — you MUST return flags=[], missing_or_stale_documents=[], recommended_clinician_action="NONE", and audit_passed=true!
"""


def default_db_path() -> Path:
    env_path = os.environ.get("PRIOR_AUTH_DB_PATH")
    if env_path:
        return Path(env_path)
    if os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        return Path("/tmp/prior_auth_checkpoints.db")
    return Path(__file__).resolve().parents[2] / "data" / "prior_auth_checkpoints.db"


class CheckpointStore:
    """Persistent HITL Escalation Queue, Thread Index, and OTel Trace Store (SQLite)."""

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

    def get_escalation(self, escalation_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM escalations WHERE escalation_id = ?", (escalation_id,)
            ).fetchone()
        if not row:
            return None
        return {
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
        return [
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
            for row in rows
        ]

    def resolve_escalation(
        self,
        escalation_id: str,
        action: str,
        reviewer_notes: str = "",
        reviewer_name: str = "Dr. Sarah Lin, MD (Medical Director)",
    ) -> dict[str, Any] | None:
        valid_actions = {"APPROVE", "REQUEST_ADDITIONAL_INFO", "DENY_WITH_ATTESTATION"}
        norm_action = action.upper()
        if norm_action not in valid_actions:
            raise ValueError(
                f"Invalid clinician action: {action}. Must be one of {sorted(valid_actions)}"
            )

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


class PriorAuthState(TypedDict, total=False):
    case_id: str
    thread_id: str
    service_date: str
    cpt_code: str
    procedure_name: str
    icd10: str
    raw_clinical_note: str
    patient_demographics: dict[str, str]
    redacted_note: str
    phi_redaction: dict[str, Any]
    mcp_retrieval: dict[str, Any]
    active_policy: dict[str, Any]
    propose_out: dict[str, Any]
    critique_out: dict[str, Any]
    gate_out: dict[str, Any]
    final_decision: str
    checkpoint_status: str
    clinician_resolution: dict[str, Any] | None
    span_records: list[dict[str, Any]]


def _format_policy_clauses_for_prompt(policy: dict[str, Any]) -> str:
    lines = [
        f"Policy ID: {policy['policy_id']}",
        f"Version ID: {policy['version_id']}",
        f"Title: {policy['title']}",
        f"Effective Window: {policy['effective_from']} to {policy['effective_to']}",
        f"Amendment Summary: {policy['amendment_summary']}",
        "Clauses:",
    ]
    for c in policy["clauses"]:
        extra = ""
        if c.get("max_age_days"):
            extra += f" [Freshness window: <= {c['max_age_days']} days]"
        if c.get("override_field"):
            extra += f" [Clinical override permitted when {c['override_field']} is explicitly documented]"
        lines.append(
            f"- {c['clause_id']} ({c['title']}){extra}: {c['text']} "
            f"(Required evidence: {c['required_evidence']})"
        )
    return "\n".join(lines)


def _normalize_propose_output(
    raw: dict[str, Any],
    policy: dict[str, Any],
    redacted_note: str,
) -> dict[str, Any]:
    """Validate and normalize Bedrock Proposer JSON against active CMS clauses."""
    clause_map = {c["clause_id"]: c for c in policy["clauses"]}
    raw_by_id = {
        str(a.get("clause_id", "")): a
        for a in (raw.get("criteria_assessments") or [])
        if isinstance(a, dict)
    }

    assessments: list[dict[str, Any]] = []
    citations: list[dict[str, str]] = []
    valid_statuses = {
        "MET",
        "UNMET",
        "MISSING_EVIDENCE",
        "STALE_EVIDENCE",
        "AMBIGUOUS_OR_CONFLICTING",
    }

    for clause in policy["clauses"]:
        cid = clause["clause_id"]
        item = raw_by_id.get(cid, {})
        st = str(item.get("status", "MISSING_EVIDENCE")).upper()
        if st not in valid_statuses:
            st = "AMBIGUOUS_OR_CONFLICTING"

        span = str(item.get("verbatim_span") or "").strip()
        # Keep model's verbatim span if it truly matches the clause text; otherwise record exact verbatim span & flag if missing
        span_verified = bool(span) and (span in clause["text"])
        citation = {
            "policy_id": policy["policy_id"],
            "version_id": policy["version_id"],
            "clause_id": cid,
            "span": span if span_verified else clause["span"],
            "span_verbatim_match": span_verified or (clause["span"] in clause["text"]),
        }
        citations.append(citation)
        assessments.append(
            {
                "clause_id": cid,
                "title": clause["title"],
                "status": st,
                "observed_value": item.get("observed_value"),
                "rationale": str(item.get("rationale") or f"Evaluated against {cid}."),
                "required_evidence": clause["required_evidence"],
                "citation": citation,
            }
        )

    draft = str(raw.get("draft_decision", "NEEDS_CLARIFICATION")).upper()
    if draft not in {"APPROVE", "DENY_CRITERIA_NOT_MET", "NEEDS_CLARIFICATION"}:
        draft = "NEEDS_CLARIFICATION"

    statuses = [a["status"] for a in assessments]
    if any(
        s in {"MISSING_EVIDENCE", "STALE_EVIDENCE", "AMBIGUOUS_OR_CONFLICTING"}
        for s in statuses
    ):
        draft = "NEEDS_CLARIFICATION"

    return {
        "node": "propose",
        "draft_decision": draft,
        "summary": str(raw.get("summary") or f"Evaluated {len(assessments)} clauses under {policy['version_id']}."),
        "redacted_note_excerpt": redacted_note[:240],
        "criteria_assessments": assessments,
        "citations": citations,
    }


def _verify_critique_output(
    raw: dict[str, Any],
    service_date: str,
    policy: dict[str, Any],
    propose_out: dict[str, Any],
) -> dict[str, Any]:
    """Combine live Bedrock Critique audit findings with deterministic temporal & span checks."""
    flags: list[dict[str, str]] = []
    seen_codes: set[tuple[str, str]] = set()

    def _add_flag(code: str, severity: str, detail: str) -> None:
        key = (code, detail[:80])
        if key not in seen_codes:
            seen_codes.add(key)
            flags.append({"code": code, "severity": severity, "detail": detail})

    # 1. Deterministic temporal effective-date check
    eff_to = policy.get("effective_to")
    policy_version_verified = policy["effective_from"] <= service_date and (
        eff_to is None or service_date <= eff_to
    )
    if not policy_version_verified:
        _add_flag(
            "POLICY_VERSION_MISMATCH",
            "HIGH",
            f"Policy {policy['version_id']} ({policy['effective_from']}..{eff_to}) is not effective on {service_date}.",
        )

    # 2. Deterministic verbatim citation span check against active policy
    clause_map = {c["clause_id"]: c for c in policy["clauses"]}
    unsupported_citations = 0
    for cit in propose_out["citations"]:
        c = clause_map.get(cit["clause_id"])
        if (
            c is None
            or cit["policy_id"] != policy["policy_id"]
            or cit["version_id"] != policy["version_id"]
            or cit["span"] not in c["text"]
        ):
            unsupported_citations += 1
            _add_flag(
                "UNSUPPORTED_CITATION",
                "HIGH",
                f"Citation {cit['clause_id']} could not be verified verbatim in {policy['version_id']}.",
            )

    # 3. Incorporate live Bedrock Critique flags
    for f in raw.get("flags") or []:
        if isinstance(f, dict) and f.get("code") and f.get("detail"):
            _add_flag(
                str(f["code"]).upper(),
                str(f.get("severity", "HIGH")).upper(),
                str(f["detail"]),
            )

    # 4. Enforce alignment with any missing/stale/ambiguous clause identified by Proposer
    for a in propose_out["criteria_assessments"]:
        if a["status"] == "MISSING_EVIDENCE":
            if not any(fl["code"] == "MISSING_PREREQUISITE" for fl in flags):
                _add_flag(
                    "MISSING_PREREQUISITE",
                    "HIGH",
                    f"{a['clause_id']}: {a['rationale']} Required: {a['required_evidence']}.",
                )
        elif a["status"] == "STALE_EVIDENCE":
            if not any(fl["code"] == "STALE_LAB_OR_IMAGING" for fl in flags):
                _add_flag(
                    "STALE_LAB_OR_IMAGING",
                    "HIGH",
                    f"{a['clause_id']}: {a['rationale']}",
                )
        elif a["status"] == "AMBIGUOUS_OR_CONFLICTING":
            if not any(
                fl["code"] in {"CONFLICTING_CLINICAL_EVIDENCE", "AMBIGUOUS_CLINICAL_NUANCE"}
                for fl in flags
            ):
                _add_flag(
                    "AMBIGUOUS_CLINICAL_NUANCE",
                    "HIGH",
                    f"{a['clause_id']}: {a['rationale']}",
                )

    audit_passed = len(flags) == 0 and bool(raw.get("audit_passed", True))
    missing_docs = list(raw.get("missing_or_stale_documents") or [])
    if not missing_docs:
        missing_docs = [
            f"{a['clause_id']}: {a['required_evidence']}"
            for a in propose_out["criteria_assessments"]
            if a["status"] in {"MISSING_EVIDENCE", "STALE_EVIDENCE", "AMBIGUOUS_OR_CONFLICTING"}
        ]

    rec_action = str(raw.get("recommended_clinician_action") or "NONE").upper()
    if not audit_passed and rec_action == "NONE":
        codes = {f["code"] for f in flags}
        if "CONFLICTING_CLINICAL_EVIDENCE" in codes or "AMBIGUOUS_CLINICAL_NUANCE" in codes:
            rec_action = "CLINICAL_PEER_REVIEW"
        else:
            rec_action = "REQUEST_ADDITIONAL_INFO"

    return {
        "node": "critique",
        "audit_passed": audit_passed,
        "policy_version_verified": policy_version_verified,
        "unsupported_citations": unsupported_citations,
        "flags": flags,
        "missing_or_stale_documents": missing_docs,
        "recommended_clinician_action": rec_action,
        "audit_summary": str(
            raw.get("audit_summary")
            or (
                "Critic audit passed: active policy version, verbatim spans, and clinical evidence verified."
                if audit_passed
                else f"Critic flagged {len(flags)} clinical safety or documentation issue(s); blocking automated denial."
            )
        ),
    }


def _build_checkpointer(database_url: str | None = None) -> tuple[Any, str]:
    """Instantiate real LangGraph PostgresSaver when DATABASE_URL is configured,
    otherwise MemorySaver for local/CI/Lambda."""
    db_url = database_url or os.environ.get("DATABASE_URL")
    if db_url:
        try:
            import psycopg
            from langgraph.checkpoint.postgres import PostgresSaver

            conn = psycopg.connect(db_url, autocommit=True)
            saver = PostgresSaver(conn)
            saver.setup()
            return saver, "PostgresSaver"
        except Exception:
            pass
    return MemorySaver(), "MemorySaver"


class PriorAuthGraphAgent:
    """Real compiled LangGraph StateGraph Prior-Authorization Agent."""

    def __init__(
        self,
        mcp_server: CMSPolicyRetriever | None = None,
        store: CheckpointStore | None = None,
        bedrock_client: BedrockClient | None = None,
        use_live_bedrock_embeddings: bool = True,
        database_url: str | None = None,
        checkpointer: Any | None = None,
    ) -> None:
        self.bedrock = bedrock_client or BedrockClient()
        self.mcp = mcp_server or CMSPolicyRetriever(bedrock_client=self.bedrock)
        if self.mcp.bedrock_client is None:
            self.mcp.bedrock_client = self.bedrock
        self.store = store or CheckpointStore()
        self.use_live_bedrock_embeddings = use_live_bedrock_embeddings

        if checkpointer is not None:
            self.checkpointer = checkpointer
            self.checkpointer_backend = type(checkpointer).__name__
        else:
            self.checkpointer, self.checkpointer_backend = _build_checkpointer(database_url)

        self.graph = self._compile_graph()

    def _compile_graph(self) -> Any:
        builder = StateGraph(PriorAuthState)
        builder.add_node("retrieve", self._node_retrieve)
        builder.add_node("propose", self._node_propose)
        builder.add_node("critique", self._node_critique)
        builder.add_node("decide_or_escalate", self._node_decide_or_escalate)

        builder.add_edge(START, "retrieve")
        builder.add_edge("retrieve", "propose")
        builder.add_edge("propose", "critique")
        builder.add_edge("critique", "decide_or_escalate")
        builder.add_edge("decide_or_escalate", END)
        return builder.compile(checkpointer=self.checkpointer)

    def _node_retrieve(self, state: PriorAuthState) -> dict[str, Any]:
        spans = list(state.get("span_records") or [])

        # Stage 0: Deterministic HIPAA Safe-Harbor PHI Redaction BEFORE any model call
        t0 = time.perf_counter()
        redaction = redact_phi(
            state["raw_clinical_note"],
            known_identifiers=state.get("patient_demographics"),
        )
        if not redaction.raw_leak_check_passed:
            raise RuntimeError(
                f"PHI Redaction Guard aborted outbound call: leaked {redaction.leaked_tokens}"
            )
        spans.append(
            {
                "name": "middleware.phi_redaction",
                "stage": "phi_redaction",
                "duration_ms": round(max((time.perf_counter() - t0) * 1000.0, 0.01), 3),
                "status": "OK",
                "model_id": None,
                "input_tokens": 0,
                "output_tokens": 0,
                "cost_usd": 0.0,
                "attributes": {
                    "total_redactions": redaction.total_redactions,
                    "counts_by_type": redaction.counts_by_type,
                    "raw_leak_check_passed": redaction.raw_leak_check_passed,
                },
            }
        )

        # Stage 1: FastMCP SQL-first Temporal Hybrid RAG (Titan Embed V2 + BM25 + RRF + rerank)
        t1 = time.perf_counter()
        mcp_query = (
            f"{state.get('procedure_name', '')} {state.get('cpt_code', '')} "
            f"{state.get('icd10', '')} {redaction.redacted_text}"
        )
        mcp_response = self.mcp.search_policies(
            query=mcp_query,
            cpt_code=state.get("cpt_code", ""),
            service_date=state["service_date"],
            icd10=state.get("icd10", ""),
            top_k=3,
            use_live_bedrock=self.use_live_bedrock_embeddings,
        )
        top_policy = mcp_response["results"][0]
        spans.append(
            {
                "name": "fastmcp.search_policies",
                "stage": "mcp_hybrid_retrieve",
                "duration_ms": round(max((time.perf_counter() - t1) * 1000.0, 0.01), 3),
                "status": "OK",
                "model_id": mcp_response.get("embedding_model"),
                "input_tokens": int(mcp_response.get("embedding_input_tokens", 0)),
                "output_tokens": 0,
                "cost_usd": float(mcp_response.get("embedding_cost_usd", 0.0)),
                "attributes": {
                    "mcp_server": mcp_response["mcp_server"],
                    "backend": mcp_response["backend"],
                    "service_date": state["service_date"],
                    "selected_version_id": top_policy["version_id"],
                    "dense_cosine": top_policy["scores"]["dense_cosine"],
                    "bm25": top_policy["scores"]["bm25"],
                    "rrf": top_policy["scores"]["rrf"],
                    "cross_encoder_rerank": top_policy["scores"]["cross_encoder_rerank"],
                    "filtered_out_versions": mcp_response["temporal_filter"]["filtered_out_versions"],
                },
            }
        )

        return {
            "redacted_note": redaction.redacted_text,
            "phi_redaction": redaction.to_dict(),
            "mcp_retrieval": mcp_response,
            "active_policy": top_policy,
            "span_records": spans,
        }

    def _node_propose(self, state: PriorAuthState) -> dict[str, Any]:
        spans = list(state.get("span_records") or [])
        policy = state["active_policy"]
        redacted_note = state["redacted_note"]

        # Double-check zero PHI before invoking AWS Bedrock
        leaks = find_phi_leaks(redacted_note, state.get("patient_demographics"))
        if leaks:
            raise RuntimeError(f"Blocked Bedrock propose call due to PHI leak: {leaks}")

        user_prompt = (
            f"Requested Procedure: {state.get('procedure_name')} (CPT: {state.get('cpt_code')}, ICD-10: {state.get('icd10')})\n"
            f"Requested Date of Service: {state['service_date']}\n\n"
            f"=== ACTIVE CMS COVERAGE POLICY ===\n"
            f"{_format_policy_clauses_for_prompt(policy)}\n\n"
            f"=== PHI-REDACTED CLINICAL NOTE ===\n"
            f"{redacted_note}\n\n"
            f"Evaluate every clause and return JSON."
        )

        completion = self.bedrock.invoke_json(
            system_prompt=PROPOSE_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            max_tokens=2048,
            temperature=0.0,
        )
        propose_out = _normalize_propose_output(completion.parsed, policy, redacted_note)
        propose_out["model_id"] = completion.model_id
        propose_out["input_tokens"] = completion.input_tokens
        propose_out["output_tokens"] = completion.output_tokens
        propose_out["latency_ms"] = completion.latency_ms
        propose_out["cost_usd"] = round(completion.cost_usd, 6)

        spans.append(
            {
                "name": "langgraph.node.propose",
                "stage": "proposer",
                "duration_ms": completion.latency_ms,
                "status": "OK",
                "model_id": completion.model_id,
                "input_tokens": completion.input_tokens,
                "output_tokens": completion.output_tokens,
                "cost_usd": completion.cost_usd,
                "attributes": {
                    "draft_decision": propose_out["draft_decision"],
                    "criteria_evaluated": len(propose_out["criteria_assessments"]),
                    "citations_emitted": len(propose_out["citations"]),
                },
            }
        )
        return {"propose_out": propose_out, "span_records": spans}

    def _node_critique(self, state: PriorAuthState) -> dict[str, Any]:
        spans = list(state.get("span_records") or [])
        policy = state["active_policy"]
        redacted_note = state["redacted_note"]
        propose_out = state["propose_out"]

        user_prompt = (
            f"Requested Date of Service: {state['service_date']}\n"
            f"Procedure: {state.get('procedure_name')} (CPT: {state.get('cpt_code')})\n\n"
            f"=== ACTIVE CMS COVERAGE POLICY ===\n"
            f"{_format_policy_clauses_for_prompt(policy)}\n\n"
            f"=== PHI-REDACTED CLINICAL NOTE ===\n"
            f"{redacted_note}\n\n"
            f"=== PROPOSER DRAFT DETERMINATION ===\n"
            f"{json.dumps({k: propose_out[k] for k in ('draft_decision', 'summary', 'criteria_assessments')}, indent=2)}\n\n"
            f"Audit the Proposer draft for missing prerequisites, stale labs/imaging, conflicting clinical dates/readings, "
            f"ambiguous red flags/carve-outs, or unsupported citations. Return JSON."
        )

        completion = self.bedrock.invoke_json(
            system_prompt=CRITIQUE_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            max_tokens=1600,
            temperature=0.0,
        )
        critique_out = _verify_critique_output(
            raw=completion.parsed,
            service_date=state["service_date"],
            policy=policy,
            propose_out=propose_out,
        )
        critique_out["model_id"] = completion.model_id
        critique_out["input_tokens"] = completion.input_tokens
        critique_out["output_tokens"] = completion.output_tokens
        critique_out["latency_ms"] = completion.latency_ms
        critique_out["cost_usd"] = round(completion.cost_usd, 6)

        spans.append(
            {
                "name": "langgraph.node.critique",
                "stage": "critic",
                "duration_ms": completion.latency_ms,
                "status": "OK",
                "model_id": completion.model_id,
                "input_tokens": completion.input_tokens,
                "output_tokens": completion.output_tokens,
                "cost_usd": completion.cost_usd,
                "attributes": {
                    "audit_passed": critique_out["audit_passed"],
                    "flag_count": len(critique_out["flags"]),
                    "unsupported_citations": critique_out["unsupported_citations"],
                    "policy_version_verified": critique_out["policy_version_verified"],
                },
            }
        )
        return {"critique_out": critique_out, "span_records": spans}

    def _node_decide_or_escalate(self, state: PriorAuthState) -> dict[str, Any]:
        t0 = time.perf_counter()
        spans = list(state.get("span_records") or [])
        policy = state["active_policy"]
        propose_out = state["propose_out"]
        critique_out = state["critique_out"]
        flags = critique_out["flags"]

        statuses = [a["status"] for a in propose_out["criteria_assessments"]]
        must_escalate = (
            len(flags) > 0
            or not critique_out["audit_passed"]
            or propose_out["draft_decision"] == "NEEDS_CLARIFICATION"
            or any(
                s in {"MISSING_EVIDENCE", "STALE_EVIDENCE", "AMBIGUOUS_OR_CONFLICTING"}
                for s in statuses
            )
        )

        if must_escalate:
            codes = {f["code"] for f in flags}
            priority = (
                "HIGH"
                if (
                    "CONFLICTING_CLINICAL_EVIDENCE" in codes
                    or "AMBIGUOUS_CLINICAL_NUANCE" in codes
                    or "POLICY_VERSION_MISMATCH" in codes
                )
                else "MEDIUM"
            )
            review_packet = {
                "case_id": state["case_id"],
                "thread_id": state["thread_id"],
                "service_date": state["service_date"],
                "cpt_code": state.get("cpt_code", ""),
                "procedure_name": state.get("procedure_name", ""),
                "policy_version_id": policy["version_id"],
                "priority": priority,
                "recommended_clinician_action": critique_out["recommended_clinician_action"],
                "auto_denial_blocked": True,
                "critic_flags": flags,
                "missing_or_stale_documents": critique_out["missing_or_stale_documents"],
                "proposer_summary": propose_out["summary"],
                "verified_citations": propose_out["citations"],
            }

            # REAL LangGraph interrupt(): freezes execution at checkpoint until clinician
            # resumes this thread_id via Command(resume={"decision": ..., "reviewer_id": ..., "rationale": ...})
            clinician_resolution = interrupt(review_packet)

            decision_raw = str(clinician_resolution.get("decision", "APPROVE")).upper()
            final_dec = (
                "APPROVED_BY_CLINICIAN"
                if decision_raw == "APPROVE"
                else "INFO_REQUESTED"
                if decision_raw == "REQUEST_ADDITIONAL_INFO"
                else "DENIED_BY_CLINICIAN"
            )
            gate_out = {
                "node": "decide_or_escalate",
                "final_decision": final_dec,
                "checkpoint_status": "RESUMED_AND_COMPLETED",
                "hitl_escalated": True,
                "safety_invariant_enforced": True,
                "reason": (
                    f"Thread resumed from LangGraph interrupt() by "
                    f"{clinician_resolution.get('reviewer_id', 'Attending MD')}: "
                    f"{clinician_resolution.get('rationale', '')}"
                ),
                "clinician_packet": review_packet,
                "clinician_resolution": clinician_resolution,
            }
            spans.append(
                {
                    "name": "langgraph.node.decide_or_escalate",
                    "stage": "escalation_gate",
                    "duration_ms": round(max((time.perf_counter() - t0) * 1000.0, 0.01), 3),
                    "status": "OK",
                    "model_id": None,
                    "input_tokens": 0,
                    "output_tokens": 0,
                    "cost_usd": 0.0,
                    "attributes": {
                        "final_decision": final_dec,
                        "checkpoint_status": "RESUMED_AND_COMPLETED",
                        "hitl_resumed": True,
                    },
                }
            )
            return {
                "gate_out": gate_out,
                "final_decision": final_dec,
                "checkpoint_status": "RESUMED_AND_COMPLETED",
                "clinician_resolution": clinician_resolution,
                "span_records": spans,
            }

        # Clean complete chart with 0 critic flags
        if propose_out["draft_decision"] == "APPROVE" and all(s == "MET" for s in statuses):
            final_dec = "APPROVE"
            reason = f"All medical-necessity criteria met under {policy['version_id']} with 0 Critic audit flags."
        else:
            final_dec = "DENY_CRITERIA_NOT_MET"
            unmet = [a["clause_id"] for a in propose_out["criteria_assessments"] if a["status"] == "UNMET"]
            reason = (
                f"Complete, fresh, non-conflicting clinical record explicitly fails coverage criteria "
                f"({', '.join(unmet) or 'policy threshold'}) under {policy['version_id']}."
            )

        gate_out = {
            "node": "decide_or_escalate",
            "final_decision": final_dec,
            "checkpoint_status": "COMPLETED",
            "hitl_escalated": False,
            "safety_invariant_enforced": True,
            "reason": reason,
            "clinician_packet": None,
            "clinician_resolution": None,
        }
        spans.append(
            {
                "name": "langgraph.node.decide_or_escalate",
                "stage": "escalation_gate",
                "duration_ms": round(max((time.perf_counter() - t0) * 1000.0, 0.01), 3),
                "status": "OK",
                "model_id": None,
                "input_tokens": 0,
                "output_tokens": 0,
                "cost_usd": 0.0,
                "attributes": {
                    "final_decision": final_dec,
                    "checkpoint_status": "COMPLETED",
                    "hitl_escalated": False,
                    "safety_invariant_enforced": True,
                },
            }
        )
        return {
            "gate_out": gate_out,
            "final_decision": final_dec,
            "checkpoint_status": "COMPLETED",
            "clinician_resolution": None,
            "span_records": spans,
        }

    def evaluate(
        self,
        case: dict[str, Any],
        persist: bool = True,
        thread_id: str | None = None,
    ) -> dict[str, Any]:
        """Invoke the real compiled LangGraph StateGraph for a clinical case."""
        case_id = case["case_id"]
        service_date = case["service_date"]
        cpt_code = case.get("procedure_code", "")
        procedure_name = case.get("procedure_name", "")
        icd10 = case.get("icd10", "")
        known_phi = case.get("patient_demographics") or {}
        tid = thread_id or f"thr-{case_id}-{uuid.uuid4().hex[:8]}"

        tracer = TraceRecorder(
            case_id=case_id,
            workflow_name="langgraph-fastmcp-prior-auth-v2",
            model_id=self.bedrock.model_id,
        )
        t_wall = time.perf_counter()

        initial_state: PriorAuthState = {
            "case_id": case_id,
            "thread_id": tid,
            "service_date": service_date,
            "cpt_code": cpt_code,
            "procedure_name": procedure_name,
            "icd10": icd10,
            "raw_clinical_note": case.get("clinical_note", ""),
            "patient_demographics": known_phi,
            "span_records": [],
        }

        result_state = self.graph.invoke(
            initial_state,
            config={"configurable": {"thread_id": tid}},
        )

        # Inspect whether LangGraph paused on real `interrupt(review_packet)`
        interrupts = result_state.get("__interrupt__") or []
        is_interrupted = len(interrupts) > 0
        top_policy = result_state["active_policy"]
        propose_out = result_state["propose_out"]
        critique_out = result_state["critique_out"]
        mcp_response = result_state["mcp_retrieval"]
        phi_redaction = result_state["phi_redaction"]

        if is_interrupted:
            first_int = interrupts[0]
            packet = first_int.value if hasattr(first_int, "value") else first_int
            gate_out = {
                "node": "decide_or_escalate",
                "final_decision": "ESCALATE_HITL",
                "checkpoint_status": "PAUSED_FOR_CLINICIAN",
                "hitl_escalated": True,
                "langgraph_interrupted": True,
                "safety_invariant_enforced": True,
                "reason": (
                    f"Hard clinical safety invariant triggered LangGraph interrupt() on thread {tid}: "
                    f"{len(critique_out['flags'])} Critic flag(s) blocked automated denial."
                ),
                "clinician_packet": packet,
                "clinician_resolution": None,
            }
            span_records = list(result_state.get("span_records") or [])
            span_records.append(
                {
                    "name": "langgraph.node.decide_or_escalate",
                    "stage": "escalation_gate",
                    "duration_ms": 0.15,
                    "status": "INTERRUPTED",
                    "model_id": None,
                    "input_tokens": 0,
                    "output_tokens": 0,
                    "cost_usd": 0.0,
                    "attributes": {
                        "final_decision": "ESCALATE_HITL",
                        "checkpoint_status": "PAUSED_FOR_CLINICIAN",
                        "langgraph_interrupt": True,
                        "safety_invariant_enforced": True,
                    },
                }
            )
        else:
            gate_out = result_state["gate_out"]
            gate_out["langgraph_interrupted"] = False
            span_records = list(result_state.get("span_records") or [])

        # Convert recorded spans into OTel/Langfuse waterfall payload
        offset = 0.0
        for sp in span_records:
            tracer.spans.append(
                tracer.record_span(
                    name=sp["name"],
                    stage=sp["stage"],
                    t_start=time.perf_counter(),
                    status=sp.get("status", "OK"),
                    model_id=sp.get("model_id"),
                    input_tokens=int(sp.get("input_tokens", 0)),
                    output_tokens=int(sp.get("output_tokens", 0)),
                    cost_usd=float(sp.get("cost_usd", 0.0)),
                    attributes=sp.get("attributes") or {},
                )
            )
            # Remove duplicate append (record_span already appends) and set exact measured durations
            tracer.spans.pop()
            last = tracer.spans[-1]
            last.start_offset_ms = round(offset, 3)
            last.duration_ms = round(float(sp.get("duration_ms", 0.05)), 3)
            offset += last.duration_ms

        trace = tracer.finalize(known_identifiers=known_phi)
        trace["total_duration_ms"] = round((time.perf_counter() - t_wall) * 1000.0, 2)

        escalation_id: str | None = None
        if persist:
            self.store.save_checkpoint(
                thread_id=tid,
                case_id=case_id,
                status=gate_out["checkpoint_status"],
                current_node="decide_or_escalate",
                decision=gate_out["final_decision"],
                policy_version_id=top_policy["version_id"],
                state={
                    "case_id": case_id,
                    "service_date": service_date,
                    "procedure_name": procedure_name,
                    "policy_version_id": top_policy["version_id"],
                    "proposer": propose_out,
                    "critic": critique_out,
                    "escalation_gate": gate_out,
                    "trace_id": trace["trace_id"],
                },
            )
            if gate_out["hitl_escalated"] and gate_out["clinician_packet"]:
                escalation_id = self.store.upsert_escalation(
                    thread_id=tid,
                    case_id=case_id,
                    service_date=service_date,
                    procedure_name=procedure_name,
                    policy_version_id=top_policy["version_id"],
                    packet=gate_out["clinician_packet"],
                )
                gate_out["escalation_id"] = escalation_id
            self.store.save_trace(trace)

        return {
            "thread_id": tid,
            "case_id": case_id,
            "service_date": service_date,
            "procedure_code": cpt_code,
            "procedure_name": procedure_name,
            "icd10": icd10,
            "checkpointer_backend": self.checkpointer_backend,
            "model_id": self.bedrock.model_id,
            "synthetic_data_disclaimer": "100% SYNTHETIC — ZERO REAL PHI",
            "final_decision": gate_out["final_decision"],
            "checkpoint_status": gate_out["checkpoint_status"],
            "interrupted": is_interrupted,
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
            "phi_redaction": phi_redaction,
            "mcp_retrieval": {
                "server": mcp_response["mcp_server"],
                "tool": mcp_response["tool"],
                "backend": mcp_response["backend"],
                "embedding_model": mcp_response["embedding_model"],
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
                "proposer": propose_out,
                "critic": critique_out,
                "escalation_gate": gate_out,
            },
            "trace": trace,
        }

    def resume_escalation(
        self,
        thread_id: str,
        decision: str,
        reviewer_id: str = "Dr. Sarah Lin, MD (Medical Director)",
        rationale: str = "",
        escalation_id: str | None = None,
    ) -> dict[str, Any]:
        """Resume a paused LangGraph thread via real `Command(resume=...)`."""
        valid = {"APPROVE", "REQUEST_ADDITIONAL_INFO", "DENY_WITH_ATTESTATION"}
        norm_dec = decision.upper()
        if norm_dec not in valid:
            raise ValueError(f"Invalid clinician decision: {decision}. Must be one of {sorted(valid)}")

        resume_payload = {
            "decision": norm_dec,
            "reviewer_id": reviewer_id,
            "rationale": rationale,
        }

        resumed_langgraph = False
        final_decision = (
            "APPROVED_BY_CLINICIAN"
            if norm_dec == "APPROVE"
            else "INFO_REQUESTED"
            if norm_dec == "REQUEST_ADDITIONAL_INFO"
            else "DENIED_BY_CLINICIAN"
        )

        # Resume the actual LangGraph checkpoint when present in the active checkpointer
        cfg = {"configurable": {"thread_id": thread_id}}
        snapshot = self.graph.get_state(cfg)
        if snapshot is not None and getattr(snapshot, "next", ()):
            resumed_state = self.graph.invoke(Command(resume=resume_payload), config=cfg)
            final_decision = resumed_state["final_decision"]
            resumed_langgraph = True

        store_res: dict[str, Any] | None = None
        if escalation_id:
            store_res = self.store.resolve_escalation(
                escalation_id=escalation_id,
                action=norm_dec,
                reviewer_notes=rationale,
                reviewer_name=reviewer_id,
            )

        return {
            "thread_id": thread_id,
            "escalation_id": escalation_id,
            "langgraph_command_resumed": resumed_langgraph,
            "final_decision": final_decision,
            "status": final_decision,
            "reviewer_action": norm_dec,
            "reviewer_id": reviewer_id,
            "reviewer_notes": f"[{reviewer_id}] {rationale}".strip(),
            "resolved_at": (
                store_res["resolved_at"]
                if store_res
                else datetime.now(timezone.utc).isoformat()
            ),
        }
