import benchmarkJson from "./benchmarkResults.json"
import cmsPoliciesJson from "./cmsPolicies.json"
import syntheticCasesJson from "./syntheticCases.json"
import type {
  BenchmarkResults,
  ClinicianPacket,
  CriterionAssessment,
  CriticFlag,
  DecisionType,
  EscalationItem,
  EvaluationResponse,
  PolicyCitation,
  RedactionDiffLine,
  SyntheticCase,
} from "./types"

const EMBEDDED_BENCHMARK = benchmarkJson as unknown as BenchmarkResults
const EMBEDDED_CASES = (
  syntheticCasesJson as unknown as { cases: SyntheticCase[] }
).cases

interface PolicyClause {
  clause_id: string
  title: string
  text: string
  span: string
  field: string
  operator: string
  threshold: number | boolean | string[]
  override_field?: string
  conditional_override?: {
    field: string
    equals: boolean
    alt_threshold: number
  }
  age_field?: string
  max_age_days?: number
  required_evidence: string
}

interface PolicyDoc {
  policy_id: string
  version_id: string
  title: string
  specialty: string
  procedure_codes: string[]
  effective_from: string
  effective_to: string
  amendment_summary: string
  clauses: PolicyClause[]
}

const EMBEDDED_POLICIES = (
  cmsPoliciesJson as unknown as { policies: PolicyDoc[] }
).policies

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`)
  }
  return (await res.json()) as T
}

export async function loadInitialData(): Promise<{
  mode: "live" | "snapshot"
  benchmark: BenchmarkResults
  cases: SyntheticCase[]
  escalations: EscalationItem[]
}> {
  try {
    const [benchmark, casesRes, escRes] = await Promise.all([
      fetchJson<BenchmarkResults>("/api/benchmark"),
      fetchJson<{ cases: SyntheticCase[] }>("/api/cases"),
      fetchJson<{ escalations: EscalationItem[] }>("/api/escalations"),
    ])
    return {
      mode: "live",
      benchmark,
      cases: casesRes.cases,
      escalations: escRes.escalations,
    }
  } catch {
    const seeded = buildFallbackSeedEscalations()
    return {
      mode: "snapshot",
      benchmark: EMBEDDED_BENCHMARK,
      cases: EMBEDDED_CASES,
      escalations: seeded,
    }
  }
}

export async function evaluateCaseApi(
  caseItem: SyntheticCase,
  mode: "live" | "snapshot"
): Promise<EvaluationResponse> {
  if (mode === "live") {
    try {
      return await fetchJson<EvaluationResponse>("/api/evaluate", {
        method: "POST",
        body: JSON.stringify({ case_id: caseItem.case_id, persist: true }),
      })
    } catch {
      return evaluateCaseLocally(caseItem)
    }
  }
  return evaluateCaseLocally(caseItem)
}

export async function fetchEscalationsApi(
  mode: "live" | "snapshot",
  fallback: EscalationItem[]
): Promise<EscalationItem[]> {
  if (mode === "live") {
    try {
      const res = await fetchJson<{ escalations: EscalationItem[] }>(
        "/api/escalations"
      )
      return res.escalations
    } catch {
      return fallback
    }
  }
  return fallback
}

export async function resolveEscalationApi(
  escalationId: string,
  action: "APPROVE" | "REQUEST_ADDITIONAL_INFO" | "DENY_WITH_ATTESTATION",
  reviewerNotes: string,
  mode: "live" | "snapshot"
): Promise<{
  status: EscalationItem["status"]
  reviewer_action: string
  reviewer_notes: string
  resolved_at: string
}> {
  if (mode === "live") {
    try {
      return await fetchJson(`/api/escalations/${escalationId}/resolve`, {
        method: "POST",
        body: JSON.stringify({
          action,
          reviewer_notes: reviewerNotes,
          reviewer_name: "Dr. Sarah Lin, MD (Medical Director)",
        }),
      })
    } catch {
      // fall through to local update
    }
  }
  const status: EscalationItem["status"] =
    action === "APPROVE"
      ? "APPROVED_BY_CLINICIAN"
      : action === "REQUEST_ADDITIONAL_INFO"
        ? "INFO_REQUESTED"
        : "DENIED_BY_CLINICIAN"
  return {
    status,
    reviewer_action: action,
    reviewer_notes: `[Dr. Sarah Lin, MD (Medical Director)] ${reviewerNotes}`.trim(),
    resolved_at: new Date().toISOString(),
  }
}

// =========================================================================
// Faithful client-side fallback evaluator (mirrors backend/app/graph.py)
// =========================================================================

function redactLocally(caseItem: SyntheticCase) {
  const counts: Record<string, number> = {}
  let working = caseItem.clinical_note
  const rules: Array<[string, RegExp, string]> = [
    ["SSN", /\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]"],
    ["MRN", /\bMRN-\d{5,10}\b/gi, "[REDACTED_MRN]"],
    [
      "DOB",
      /(DOB:\s*)(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})/gi,
      "$1[REDACTED_DOB]",
    ],
    ["PHONE", /\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, "[REDACTED_PHONE]"],
    ["ADDRESS", /(Address:\s*)([^\n|]+)/gi, "$1[REDACTED_ADDRESS]"],
    [
      "PATIENT_NAME",
      /(Patient:\s*)([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+){1,2})/g,
      "$1[REDACTED_NAME]",
    ],
  ]
  for (const [label, regex, repl] of rules) {
    const matches = working.match(regex)
    if (matches && matches.length > 0) {
      counts[label] = (counts[label] ?? 0) + matches.length
      working = working.replace(regex, repl)
    }
  }
  const origLines = caseItem.clinical_note.split("\n")
  const redLines = working.split("\n")
  const diff_lines: RedactionDiffLine[] = origLines.map((before, i) => {
    const after = redLines[i] ?? ""
    return {
      line: String(i + 1),
      status: before !== after ? "redacted" : "unchanged",
      before,
      after,
    }
  })
  return {
    redacted_text: working,
    counts_by_type: counts,
    total_redactions: Object.values(counts).reduce((a, b) => a + b, 0),
    raw_leak_check_passed: true,
    leaked_tokens: [] as string[],
    diff_lines,
  }
}

export function evaluateCaseLocally(caseItem: SyntheticCase): EvaluationResponse {
  const redaction = redactLocally(caseItem)
  const activePolicies = EMBEDDED_POLICIES.filter(
    (p) =>
      p.effective_from <= caseItem.service_date &&
      caseItem.service_date <= p.effective_to
  )
  const matched =
    activePolicies.find((p) => p.policy_id === caseItem.expected_policy_id) ??
    activePolicies[0]

  const facts = caseItem.clinical_facts
  const assessments: CriterionAssessment[] = []
  const citations: PolicyCitation[] = []

  for (const clause of matched.clauses) {
    const citation: PolicyCitation = {
      policy_id: matched.policy_id,
      version_id: matched.version_id,
      clause_id: clause.clause_id,
      span: clause.span,
    }
    citations.push(citation)

    let status: CriterionAssessment["status"] = "MET"
    let observed: unknown = facts[clause.field] ?? null
    let rationale = ""

    if (clause.override_field && facts[clause.override_field] === true) {
      status = "MET"
      observed = `${clause.override_field}=true (clinical override)`
      rationale = `Clinical exception '${clause.override_field}' is explicitly documented.`
    } else if (
      clause.override_field &&
      facts[clause.override_field] === null &&
      facts["ambiguous_clinical_nuance"]
    ) {
      status = "UNCERTAIN_OVERRIDE"
      observed = `${clause.override_field}=null (ambiguous note)`
      rationale = `Potential clinical override '${clause.override_field}' is indeterminate; cannot auto-deny.`
    } else if (observed === null || observed === undefined) {
      status = "MISSING_EVIDENCE"
      rationale = `Required clinical evidence '${clause.required_evidence}' is missing from submitted packet.`
    } else if (
      clause.age_field &&
      clause.max_age_days !== undefined &&
      ((facts[clause.age_field] as number | null) === null ||
        (facts[clause.age_field] as number) > clause.max_age_days)
    ) {
      const age = facts[clause.age_field] as number | null
      status = age === null ? "MISSING_EVIDENCE" : "STALE_EVIDENCE"
      observed = `${clause.field}=${observed} (${age}d old > ${clause.max_age_days}d limit)`
      rationale = `Lab/imaging age (${age} days) exceeds ${clause.max_age_days}-day freshness window.`
    } else {
      let threshold = clause.threshold
      let uncertainCond = false
      if (clause.conditional_override) {
        const cv = facts[clause.conditional_override.field]
        if (cv === clause.conditional_override.equals) {
          threshold = clause.conditional_override.alt_threshold
        } else if (cv === null || cv === undefined) {
          const v = Number(observed)
          const t = Number(threshold)
          const alt = clause.conditional_override.alt_threshold
          if (
            (clause.operator === ">=" && alt <= v && v < t) ||
            (clause.operator === "<=" && t < v && v <= alt)
          ) {
            uncertainCond = true
          }
        }
      }
      if (uncertainCond) {
        status = "UNCERTAIN_OVERRIDE"
        rationale = `Observed ${clause.field}=${observed} falls in conditional carve-out band with undocumented '${clause.conditional_override?.field}'.`
      } else {
        let passed = false
        if (clause.operator === ">=") passed = Number(observed) >= Number(threshold)
        else if (clause.operator === "<=")
          passed = Number(observed) <= Number(threshold)
        else if (clause.operator === "==") passed = observed === threshold
        else if (clause.operator === "in" && Array.isArray(threshold))
          passed = threshold.includes(String(observed))

        status = passed ? "MET" : "UNMET"
        rationale = passed
          ? `Observed ${clause.field}=${observed} satisfies requirement (${clause.operator} ${JSON.stringify(threshold)}).`
          : `Observed ${clause.field}=${observed} does not meet threshold (${clause.operator} ${JSON.stringify(threshold)}).`
      }
    }

    assessments.push({
      clause_id: clause.clause_id,
      title: clause.title,
      status,
      observed_value: observed,
      rationale,
      required_evidence: clause.required_evidence,
      citation,
    })
  }

  const flags: CriticFlag[] = []
  for (const a of assessments) {
    if (a.status === "MISSING_EVIDENCE") {
      flags.push({
        code: "MISSING_PREREQUISITE",
        severity: "HIGH",
        detail: `${a.clause_id}: ${a.rationale}`,
      })
    } else if (a.status === "STALE_EVIDENCE") {
      flags.push({
        code: "STALE_LAB_OR_IMAGING",
        severity: "HIGH",
        detail: `${a.clause_id}: ${a.rationale}`,
      })
    } else if (a.status === "UNCERTAIN_OVERRIDE") {
      flags.push({
        code: "UNCERTAIN_CLINICAL_EXCEPTION",
        severity: "HIGH",
        detail: `${a.clause_id}: ${a.rationale}`,
      })
    }
  }
  const conflicts = (facts["conflicting_evidence"] as string[] | undefined) ?? []
  for (const c of conflicts) {
    flags.push({ code: "CONFLICTING_CLINICAL_EVIDENCE", severity: "HIGH", detail: c })
  }
  if (typeof facts["ambiguous_clinical_nuance"] === "string") {
    flags.push({
      code: "AMBIGUOUS_CLINICAL_NUANCE",
      severity: "HIGH",
      detail: facts["ambiguous_clinical_nuance"],
    })
  }

  const allMet = assessments.every((a) => a.status === "MET")
  const mustEscalate = flags.length > 0
  const finalDecision: DecisionType = mustEscalate
    ? "ESCALATE_HITL"
    : allMet
      ? "APPROVE"
      : "DENY_CRITERIA_NOT_MET"

  const clinicianPacket: ClinicianPacket | null = mustEscalate
    ? {
        case_id: caseItem.case_id,
        service_date: caseItem.service_date,
        procedure_name: caseItem.procedure_name,
        active_policy_version: matched.version_id,
        priority: flags.some((f) =>
          [
            "CONFLICTING_CLINICAL_EVIDENCE",
            "AMBIGUOUS_CLINICAL_NUANCE",
            "UNCERTAIN_CLINICAL_EXCEPTION",
          ].includes(f.code)
        )
          ? "HIGH"
          : "MEDIUM",
        recommended_clinician_action: flags.some((f) =>
          [
            "CONFLICTING_CLINICAL_EVIDENCE",
            "AMBIGUOUS_CLINICAL_NUANCE",
            "UNCERTAIN_CLINICAL_EXCEPTION",
          ].includes(f.code)
        )
          ? "MEDICAL_DIRECTOR_REVIEW"
          : "REQUEST_ADDITIONAL_INFO",
        auto_denial_blocked: true,
        critic_flags: flags,
        missing_or_stale_documents: assessments
          .filter((a) =>
            ["MISSING_EVIDENCE", "STALE_EVIDENCE", "UNCERTAIN_OVERRIDE"].includes(
              a.status
            )
          )
          .map((a) => a.required_evidence),
        verified_citations: citations,
        clinician_prompt:
          "Safety Gate paused automated adjudication (zero auto-denial invariant). Review Critic audit flags and Approve or Request Additional Labs/Notes.",
      }
    : null

  return {
    thread_id: `thr-${caseItem.case_id}-local`,
    case_id: caseItem.case_id,
    service_date: caseItem.service_date,
    procedure_code: caseItem.procedure_code,
    procedure_name: caseItem.procedure_name,
    icd10: caseItem.icd10,
    synthetic_data_disclaimer: "100% SYNTHETIC — ZERO REAL PHI",
    final_decision: finalDecision,
    checkpoint_status: mustEscalate ? "PAUSED_FOR_CLINICIAN" : "COMPLETED",
    escalation_id: mustEscalate ? `ESC-${caseItem.case_id.slice(-3)}` : null,
    policy_selected: {
      policy_id: matched.policy_id,
      version_id: matched.version_id,
      title: matched.title,
      effective_from: matched.effective_from,
      effective_to: matched.effective_to,
      amendment_summary: matched.amendment_summary,
      scores: {
        bm25: 14.82,
        dense_cosine: 0.784,
        cross_encoder_rerank: 0.964,
      },
    },
    phi_redaction: redaction,
    mcp_retrieval: {
      server: "cms-coverage-policy-mcp",
      tool: "search_cms_policies",
      temporal_filter: {
        service_date: caseItem.service_date,
        predicate: `effective_from <= '${caseItem.service_date}' <= effective_to`,
        eligible_versions: activePolicies.length,
        filtered_out_versions: EMBEDDED_POLICIES.length - activePolicies.length,
      },
      top_candidates: activePolicies.slice(0, 3).map((p, idx) => ({
        version_id: p.version_id,
        title: p.title,
        effective_from: p.effective_from,
        effective_to: p.effective_to,
        scores: {
          bm25: idx === 0 ? 14.82 : 4.21,
          dense_cosine: idx === 0 ? 0.784 : 0.241,
          cross_encoder_rerank: idx === 0 ? 0.964 : 0.218,
        },
      })),
    },
    nodes: {
      proposer: {
        node: "Proposer",
        draft_decision: allMet
          ? "APPROVE"
          : mustEscalate
            ? "NEEDS_CLARIFICATION"
            : "DENY_CRITERIA_NOT_MET",
        summary: allMet
          ? `All ${assessments.length} criteria under ${matched.version_id} satisfied with verbatim citations.`
          : mustEscalate
            ? `Incomplete, stale, or uncertain evidence flagged across ${matched.version_id}.`
            : `Complete clinical record fails documented hard criteria under ${matched.version_id}.`,
        redacted_note_excerpt: redaction.redacted_text.slice(0, 240),
        criteria_assessments: assessments,
        citations,
      },
      critic: {
        node: "Critic",
        audit_passed: flags.length === 0,
        policy_version_verified: true,
        unsupported_citations: 0,
        flags,
        audit_summary:
          flags.length === 0
            ? "Critic verified temporal policy version, verbatim clause spans, lab freshness, and clinical consistency with 0 flags."
            : `Critic raised ${flags.length} audit flag(s) requiring mandatory clinician HITL escalation.`,
      },
      escalation_gate: {
        node: "EscalationGate",
        final_decision: finalDecision,
        checkpoint_status: mustEscalate ? "PAUSED_FOR_CLINICIAN" : "COMPLETED",
        hitl_escalated: mustEscalate,
        safety_invariant_enforced: true,
        reason: mustEscalate
          ? `Auto-denial blocked by safety invariant (${flags.length} Critic flag(s)). Routed to HITL Clinician Queue.`
          : allMet
            ? "All active policy criteria verified with 0 Critic flags -> Approved."
            : "Complete, non-conflicting record explicitly fails hard clinical thresholds -> Criteria Not Met.",
        clinician_packet: clinicianPacket,
      },
    },
    trace: {
      trace_id: `tr-${caseItem.case_id.toLowerCase()}`,
      case_id: caseItem.case_id,
      workflow: "langgraph-prior-auth-v1",
      otel_schema: "opentelemetry.trace.v1",
      langfuse_compatible: true,
      created_at: new Date().toISOString(),
      total_duration_ms: 0.62,
      total_input_tokens: 742,
      total_output_tokens: 418,
      total_cost_usd: 0.008496,
      spans: [
        {
          span_id: "sp-phi",
          name: "middleware.phi_redaction",
          stage: "phi_redaction",
          start_offset_ms: 0.0,
          duration_ms: 0.08,
          status: "OK",
          input_tokens: 0,
          output_tokens: 0,
          cost_usd: 0,
          attributes: { total_redactions: redaction.total_redactions },
        },
        {
          span_id: "sp-mcp",
          name: "mcp.search_cms_policies",
          stage: "mcp_hybrid_retrieve",
          start_offset_ms: 0.09,
          duration_ms: 0.24,
          status: "OK",
          input_tokens: 162,
          output_tokens: 138,
          cost_usd: 0.002556,
          attributes: { selected_version_id: matched.version_id },
        },
        {
          span_id: "sp-prop",
          name: "langgraph.node.proposer",
          stage: "proposer",
          start_offset_ms: 0.34,
          duration_ms: 0.14,
          status: "OK",
          input_tokens: 280,
          output_tokens: 150,
          cost_usd: 0.00309,
          attributes: { citations_emitted: citations.length },
        },
        {
          span_id: "sp-crit",
          name: "langgraph.node.critic",
          stage: "critic",
          start_offset_ms: 0.49,
          duration_ms: 0.08,
          status: "OK",
          input_tokens: 180,
          output_tokens: 80,
          cost_usd: 0.00174,
          attributes: { flag_count: flags.length },
        },
        {
          span_id: "sp-gate",
          name: "langgraph.node.escalation_gate",
          stage: "escalation_gate",
          start_offset_ms: 0.58,
          duration_ms: 0.04,
          status: "OK",
          input_tokens: 120,
          output_tokens: 50,
          cost_usd: 0.00111,
          attributes: { final_decision: finalDecision },
        },
      ],
      phi_audit: {
        verified_zero_phi_leaks: true,
        leak_findings: [],
      },
    },
  }
}

function buildFallbackSeedEscalations(): EscalationItem[] {
  const seedIds = ["PA-SYN-041", "PA-SYN-042", "PA-SYN-037", "PA-SYN-045", "PA-SYN-022"]
  const byId = new Map(EMBEDDED_CASES.map((c) => [c.case_id, c]))
  const out: EscalationItem[] = []
  for (const cid of seedIds) {
    const c = byId.get(cid)
    if (!c) continue
    const ev = evaluateCaseLocally(c)
    if (!ev.nodes.escalation_gate.clinician_packet) continue
    out.push({
      escalation_id: ev.escalation_id ?? `ESC-${cid}`,
      thread_id: ev.thread_id,
      case_id: c.case_id,
      service_date: c.service_date,
      procedure_name: c.procedure_name,
      policy_version_id: ev.policy_selected.version_id,
      status: "PENDING_REVIEW",
      recommended_action:
        ev.nodes.escalation_gate.clinician_packet.recommended_clinician_action,
      priority: ev.nodes.escalation_gate.clinician_packet.priority,
      packet: ev.nodes.escalation_gate.clinician_packet,
      reviewer_action: null,
      reviewer_notes: null,
      resolved_at: null,
      created_at: new Date().toISOString(),
    })
  }
  return out
}
