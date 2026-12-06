export type CaseCategory =
  | "clear_approval"
  | "missing_criteria"
  | "mid_year_policy_change"
  | "ambiguous_conflicting"

export type DecisionType =
  | "APPROVE"
  | "DENY_CRITERIA_NOT_MET"
  | "ESCALATE_HITL"

export interface PatientDemographics {
  name: string
  dob: string
  mrn: string
  ssn: string
  phone: string
  address: string
}

export interface SyntheticCase {
  case_id: string
  synthetic_data_disclaimer: string
  category: CaseCategory
  service_date: string
  procedure_code: string
  procedure_name: string
  icd10: string
  expected_policy_id: string
  expected_version_id: string
  expected_decision: DecisionType
  patient_demographics: PatientDemographics
  clinical_note: string
  clinical_facts: Record<string, unknown>
}

export interface BenchmarkSummaryMetrics {
  overall_decision_accuracy_pct: number
  policy_version_accuracy_all_pct: number
  policy_version_accuracy_midyear_pct: number
  midyear_version_correct: number
  midyear_total: number
  unsupported_citation_rate_pct: number
  unsupported_citations: number
  total_citations: number
  false_auto_denial_rate_ambiguous_pct: number
  false_auto_denials_ambiguous: number
  ambiguous_total: number
  false_auto_denial_rate_escalatable_pct: number
  false_auto_denials_escalatable: number
  escalatable_total: number
  raw_phi_leaks_cases: number
  total_cases: number
  latency_p50_ms: number
  latency_p95_ms: number
}

export interface BenchmarkCaseRow {
  case_id: string
  category: CaseCategory
  service_date: string
  procedure_code: string
  procedure_name: string
  expected_version_id: string
  expected_decision: DecisionType
  baseline_version_id: string
  baseline_decision: DecisionType
  baseline_correct: boolean
  baseline_unsupported_citations: number
  graph_version_id: string
  graph_decision: DecisionType
  graph_correct: boolean
  graph_unsupported_citations: number
  graph_critic_flags: number
  graph_phi_redactions: number
  graph_phi_leaks: number
  graph_latency_ms: number
}

export interface BenchmarkResults {
  generated_at: string
  dataset: {
    total_cases: number
    disclaimer: string
    strata: Record<
      string,
      { total: number; baseline_pass: number; graph_pass: number }
    >
  }
  baseline_naive_vector_rag: BenchmarkSummaryMetrics
  langgraph_mcp_critic_hitl: BenchmarkSummaryMetrics
  cases: BenchmarkCaseRow[]
}

export interface RedactionDiffLine {
  line: string
  status: "redacted" | "unchanged"
  before: string
  after: string
}

export interface PolicyCitation {
  policy_id: string
  version_id: string
  clause_id: string
  span: string
}

export interface CriterionAssessment {
  clause_id: string
  title: string
  status:
    | "MET"
    | "UNMET"
    | "MISSING_EVIDENCE"
    | "STALE_EVIDENCE"
    | "UNCERTAIN_OVERRIDE"
  observed_value: unknown
  rationale: string
  required_evidence: string
  citation: PolicyCitation
}

export interface CriticFlag {
  code: string
  severity: string
  detail: string
}

export interface ClinicianPacket {
  case_id: string
  service_date: string
  procedure_name: string
  active_policy_version: string
  priority: "HIGH" | "MEDIUM"
  recommended_clinician_action: string
  auto_denial_blocked: boolean
  critic_flags: CriticFlag[]
  missing_or_stale_documents: string[]
  verified_citations: PolicyCitation[]
  clinician_prompt: string
}

export interface TraceSpan {
  span_id: string
  name: string
  stage: string
  start_offset_ms: number
  duration_ms: number
  status: string
  input_tokens: number
  output_tokens: number
  cost_usd: number
  attributes: Record<string, unknown>
}

export interface EvaluationResponse {
  thread_id: string
  case_id: string
  service_date: string
  procedure_code: string
  procedure_name: string
  icd10: string
  synthetic_data_disclaimer: string
  final_decision: DecisionType
  checkpoint_status: string
  escalation_id: string | null
  policy_selected: {
    policy_id: string
    version_id: string
    title: string
    effective_from: string
    effective_to: string
    amendment_summary: string
    scores: {
      bm25: number
      dense_cosine: number
      cross_encoder_rerank: number
    }
  }
  phi_redaction: {
    redacted_text: string
    counts_by_type: Record<string, number>
    total_redactions: number
    raw_leak_check_passed: boolean
    leaked_tokens: string[]
    diff_lines: RedactionDiffLine[]
  }
  mcp_retrieval: {
    server: string
    tool: string
    temporal_filter: {
      service_date: string
      predicate: string
      eligible_versions: number
      filtered_out_versions: number
    }
    top_candidates: Array<{
      version_id: string
      title: string
      effective_from: string
      effective_to: string
      scores: {
        bm25: number
        dense_cosine: number
        cross_encoder_rerank: number
      }
    }>
  }
  nodes: {
    proposer: {
      node: string
      draft_decision: string
      summary: string
      redacted_note_excerpt: string
      criteria_assessments: CriterionAssessment[]
      citations: PolicyCitation[]
    }
    critic: {
      node: string
      audit_passed: boolean
      policy_version_verified: boolean
      unsupported_citations: number
      flags: CriticFlag[]
      audit_summary: string
    }
    escalation_gate: {
      node: string
      final_decision: DecisionType
      checkpoint_status: string
      hitl_escalated: boolean
      safety_invariant_enforced: boolean
      reason: string
      clinician_packet: ClinicianPacket | null
    }
  }
  trace: {
    trace_id: string
    case_id: string
    workflow: string
    otel_schema: string
    langfuse_compatible: boolean
    created_at: string
    total_duration_ms: number
    total_input_tokens: number
    total_output_tokens: number
    total_cost_usd: number
    spans: TraceSpan[]
    phi_audit: {
      verified_zero_phi_leaks: boolean
      leak_findings: string[]
    }
  }
}

export interface EscalationItem {
  escalation_id: string
  thread_id: string
  case_id: string
  service_date: string
  procedure_name: string
  policy_version_id: string
  status:
    | "PENDING_REVIEW"
    | "APPROVED_BY_CLINICIAN"
    | "INFO_REQUESTED"
    | "DENIED_BY_CLINICIAN"
  recommended_action: string
  priority: "HIGH" | "MEDIUM"
  packet: ClinicianPacket
  reviewer_action: string | null
  reviewer_notes: string | null
  resolved_at: string | null
  created_at: string
}
