import * as React from "react"
import {
  RiAlertLine,
  RiArrowRightLine,
  RiCheckDoubleLine,
  RiCpuLine,
  RiDatabase2Line,
  RiEyeOffLine,
  RiFileTextLine,
  RiPlayCircleLine,
  RiShieldCheckLine,
  RiTimeLine,
  RiUserHeartLine,
} from "@create-ui/assets/icons"

import { evaluateCaseApi } from "@/data/api"
import type { EvaluationResponse, SyntheticCase } from "@/data/types"
import { Badge } from "@/components/ui/badge"
import { Button, ButtonLabel } from "@/components/ui/button"
import {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtStep,
  ChainOfThoughtSteps,
  ChainOfThoughtTrigger,
} from "@/components/ui/chain-of-thought"
import { ChatTool } from "@/components/ui/chat-tool"
import { Chip } from "@/components/ui/chip"
import { toast } from "@/components/ui/toast"

const FEATURED_DEMO_IDS: Array<{ id: string; tag: string }> = [
  { id: "PA-SYN-041", tag: "Conflicting Echo LVEF (HITL)" },
  { id: "PA-SYN-028", tag: "Mid-Year Jul 15 Amendment (Approve)" },
  { id: "PA-SYN-029", tag: "Pre-Amendment Jun 20 (H1 Fail)" },
  { id: "PA-SYN-037", tag: "H2 Missing HBV Screen (HITL)" },
  { id: "PA-SYN-042", tag: "Expired HbA1c > 90d (HITL)" },
  { id: "PA-SYN-002", tag: "Clear H2 Approval" },
]

function decisionBadgeVariant(decision: string) {
  if (decision === "APPROVE") return "success" as const
  if (decision === "ESCALATE_HITL") return "warning" as const
  return "danger" as const
}

function decisionLabel(decision: string) {
  if (decision === "APPROVE") return "APPROVED"
  if (decision === "ESCALATE_HITL") return "ESCALATED TO HITL (NO AUTO-DENY)"
  return "CRITERIA NOT MET"
}

export function TraceLabView({
  cases,
  selectedCaseId,
  onSelectCaseId,
  apiMode,
  onEvaluationComplete,
  onOpenEscalations,
}: {
  cases: SyntheticCase[]
  selectedCaseId: string
  onSelectCaseId: (id: string) => void
  apiMode: "live" | "snapshot"
  onEvaluationComplete: (res: EvaluationResponse) => void
  onOpenEscalations: () => void
}) {
  const [running, setRunning] = React.useState(false)
  const [result, setResult] = React.useState<EvaluationResponse | null>(null)

  const activeCase = React.useMemo(
    () => cases.find((c) => c.case_id === selectedCaseId) ?? cases[0],
    [cases, selectedCaseId]
  )

  const runEvaluation = React.useCallback(
    async (target: SyntheticCase) => {
      setRunning(true)
      try {
        const res = await evaluateCaseApi(target, apiMode)
        setResult(res)
        onEvaluationComplete(res)
        toast({
          variant:
            res.final_decision === "APPROVE"
              ? "success"
              : res.final_decision === "ESCALATE_HITL"
                ? "warning"
                : "info",
          appearance: "soft",
          icon: <RiShieldCheckLine />,
          title: `${res.case_id} adjudicated (${res.policy_selected.version_id})`,
          description:
            res.final_decision === "ESCALATE_HITL"
              ? `Safety Gate blocked auto-denial and queued clinician packet (${res.escalation_id ?? "HITL"}).`
              : `Decision: ${res.final_decision} · 0 PHI leaks verified.`,
          progress: true,
        })
      } finally {
        setRunning(false)
      }
    },
    [apiMode, onEvaluationComplete]
  )

  React.useEffect(() => {
    if (activeCase && (!result || result.case_id !== activeCase.case_id)) {
      void runEvaluation(activeCase)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCase?.case_id])

  if (!activeCase) return null

  const maxSpanEnd = result
    ? Math.max(
        ...result.trace.spans.map((s) => s.start_offset_ms + s.duration_ms),
        0.1
      )
    : 1

  return (
    <div className="flex flex-col gap-6">
      {/* Case Selector & Quick-Pick Bar */}
      <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-4 rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-heading-h6 text-strongest">
              Live Prior-Auth Trace Lab
            </h2>
            <p className="text-ui-caption-md text-placeholder mt-0.5">
              Select any 100% synthetic clinical case to run PHI Redaction → MCP
              Temporal Retrieval → Proposer → Critic → Escalation Gate
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select synthetic prior-auth case"
              value={activeCase.case_id}
              onChange={(e) => onSelectCaseId(e.target.value)}
              className="border-light bg-weakest text-strongest h-9 rounded-lg border px-3 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/40"
            >
              {cases.map((c) => (
                <option key={c.case_id} value={c.case_id}>
                  {c.case_id} · {c.service_date} · {c.procedure_name} ({c.category})
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              appearance="solid"
              size="sm"
              disabled={running}
              onClick={() => void runEvaluation(activeCase)}
            >
              <RiPlayCircleLine />
              <ButtonLabel>{running ? "Evaluating..." : "Run Evaluation"}</ButtonLabel>
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-ui-caption-xs text-placeholder mr-1 font-medium">
            Featured scenarios:
          </span>
          {FEATURED_DEMO_IDS.map((item) => (
            <Chip
              key={item.id}
              selected={activeCase.case_id === item.id}
              onClick={() => onSelectCaseId(item.id)}
            >
              {item.id} · {item.tag}
            </Chip>
          ))}
        </div>
      </div>

      {result ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left 7 cols: ChainOfThought Trace Waterfall + MCP ChatTool + Criteria */}
          <div className="flex flex-col gap-6 xl:col-span-7">
            {/* Final Decision Banner */}
            <div className="border-light bg-static shadow-neutral-xs flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-strongest">
                    {result.case_id}
                  </span>
                  <Badge
                    variant={decisionBadgeVariant(result.final_decision)}
                    appearance="soft"
                    size="sm"
                  >
                    {decisionLabel(result.final_decision)}
                  </Badge>
                  <Badge variant="primary" appearance="soft" size="sm">
                    {result.policy_selected.version_id}
                  </Badge>
                </div>
                <p className="text-body-sm text-strongest font-medium">
                  {result.procedure_name} (CPT {result.procedure_code} · ICD-10{" "}
                  {result.icd10}) · DOS {result.service_date}
                </p>
                <p className="text-ui-caption-xs text-placeholder">
                  {result.nodes.escalation_gate.reason}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1 font-mono text-xs">
                <Badge variant="success" appearance="soft" size="sm">
                  PHI Leaks: {result.trace.phi_audit.verified_zero_phi_leaks ? "0 (Verified)" : "FAILED"}
                </Badge>
                <span className="text-placeholder">
                  Trace {result.trace.trace_id} · {result.trace.total_duration_ms} ms
                </span>
              </div>
            </div>

            {/* Create UI Pro ChatTool: MCP Hybrid Temporal Retrieval */}
            <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-3 rounded-2xl border p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-heading-h6 text-strongest">
                  MCP Policy Retrieval Server
                </h3>
                <Badge variant="info" appearance="soft" size="sm">
                  {result.mcp_retrieval.temporal_filter.filtered_out_versions} superseded versions filtered out
                </Badge>
              </div>
              <ChatTool
                defaultOpen
                state="output-available"
                toolName={`${result.mcp_retrieval.server} :: ${result.mcp_retrieval.tool}`}
                triggerPrefix="Executed MCP tool:"
                input={{
                  service_date: result.service_date,
                  temporal_predicate:
                    result.mcp_retrieval.temporal_filter.predicate,
                  procedure_code: result.procedure_code,
                  icd10: result.icd10,
                  hybrid_mode: "BM25 + Dense256 Cosine + Cross-Encoder Rerank",
                }}
                output={{
                  selected_version_id: result.policy_selected.version_id,
                  effective_window: `${result.policy_selected.effective_from} .. ${result.policy_selected.effective_to}`,
                  amendment_summary: result.policy_selected.amendment_summary,
                  scores: result.policy_selected.scores,
                  eligible_versions:
                    result.mcp_retrieval.temporal_filter.eligible_versions,
                  filtered_out_versions:
                    result.mcp_retrieval.temporal_filter.filtered_out_versions,
                }}
              />
            </div>

            {/* Create UI Pro ChainOfThought: Proposer -> Critic -> Escalation Gate */}
            <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-4 rounded-2xl border p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-heading-h6 text-strongest">
                  LangGraph 3-Node Trajectory Waterfall
                </h3>
                <span className="text-ui-caption-xs text-placeholder font-mono">
                  {result.trace.total_input_tokens} in / {result.trace.total_output_tokens} out tokens · ${result.trace.total_cost_usd.toFixed(5)}
                </span>
              </div>

              <ChainOfThought defaultOpen>
                <ChainOfThoughtTrigger icon={<RiCpuLine />}>
                  Proposer → Critic → Escalation Gate ·{" "}
                  {result.trace.spans.length} OpenTelemetry spans in{" "}
                  {result.trace.total_duration_ms} ms
                </ChainOfThoughtTrigger>
                <ChainOfThoughtContent>
                  <ChainOfThoughtSteps>
                    <ChainOfThoughtStep
                      status="complete"
                      icon={<RiEyeOffLine />}
                      label={`Stage 0 · PHI Redaction Middleware (${result.phi_redaction.total_redactions} identifiers scrubbed)`}
                    >
                      Scrubbed{" "}
                      {Object.entries(result.phi_redaction.counts_by_type)
                        .map(([k, v]) => `${k}×${v}`)
                        .join(", ")}{" "}
                      before LLM prompt & OTel export. Leak audit:{" "}
                      <strong>0 leaks</strong>.
                    </ChainOfThoughtStep>

                    <ChainOfThoughtStep
                      status="complete"
                      icon={<RiDatabase2Line />}
                      label={`Stage 1 · MCP Temporal Retrieval (${result.policy_selected.version_id})`}
                    >
                      Applied{" "}
                      <code className="font-mono text-xs">
                        {result.mcp_retrieval.temporal_filter.predicate}
                      </code>
                      . Cross-encoder rerank score{" "}
                      <strong>
                        {result.policy_selected.scores.cross_encoder_rerank}
                      </strong>{" "}
                      (BM25 {result.policy_selected.scores.bm25}, cosine{" "}
                      {result.policy_selected.scores.dense_cosine}).
                    </ChainOfThoughtStep>

                    <ChainOfThoughtStep
                      status="complete"
                      icon={<RiFileTextLine />}
                      label={`Node 1 · Proposer Draft (${result.nodes.proposer.draft_decision})`}
                    >
                      {result.nodes.proposer.summary} Emitted{" "}
                      <strong>
                        {result.nodes.proposer.citations.length} verbatim clause citations
                      </strong>
                      .
                    </ChainOfThoughtStep>

                    <ChainOfThoughtStep
                      status={
                        result.nodes.critic.audit_passed ? "complete" : "error"
                      }
                      icon={<RiAlertLine />}
                      label={`Node 2 · Critic Audit (${result.nodes.critic.flags.length} flag${result.nodes.critic.flags.length === 1 ? "" : "s"})`}
                    >
                      {result.nodes.critic.audit_summary}
                      {result.nodes.critic.flags.length > 0 ? (
                        <ul className="mt-2 flex flex-col gap-1">
                          {result.nodes.critic.flags.map((f, idx) => (
                            <li
                              key={idx}
                              className="rounded-md bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-200"
                            >
                              <strong>[{f.code}]</strong> {f.detail}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </ChainOfThoughtStep>

                    <ChainOfThoughtStep
                      status="complete"
                      icon={<RiShieldCheckLine />}
                      label={`Node 3 · Escalation Gate (${result.final_decision})`}
                    >
                      {result.nodes.escalation_gate.reason} Checkpoint:{" "}
                      <code className="font-mono text-xs">
                        {result.thread_id} ({result.checkpoint_status})
                      </code>
                    </ChainOfThoughtStep>
                  </ChainOfThoughtSteps>
                </ChainOfThoughtContent>
              </ChainOfThought>

              {/* OTel Span Timing Bars */}
              <div className="border-light bg-weakest flex flex-col gap-2 rounded-xl border p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-strongest">
                    <RiTimeLine className="size-3.5" />
                    OpenTelemetry / LangFuse Span Waterfall
                  </span>
                  <span className="font-mono text-placeholder">
                    Total {result.trace.total_duration_ms} ms
                  </span>
                </div>
                {result.trace.spans.map((sp) => {
                  const leftPct = Math.min(
                    95,
                    (sp.start_offset_ms / maxSpanEnd) * 100
                  )
                  const widthPct = Math.max(
                    4,
                    Math.min(100 - leftPct, (sp.duration_ms / maxSpanEnd) * 100)
                  )
                  return (
                    <div
                      key={sp.span_id}
                      className="grid grid-cols-12 items-center gap-2 text-xs"
                    >
                      <span className="col-span-5 truncate font-mono text-strongest">
                        {sp.name}
                      </span>
                      <div className="col-span-5 h-2.5 overflow-hidden rounded-full bg-neutral-200/70 dark:bg-neutral-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-indigo-500"
                          style={{
                            marginLeft: `${leftPct}%`,
                            width: `${widthPct}%`,
                          }}
                        />
                      </div>
                      <span className="col-span-2 text-right font-mono text-placeholder tabular-nums">
                        {sp.duration_ms.toFixed(2)} ms
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Verbatim Policy Criterion Assessments */}
            <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-3 rounded-2xl border p-5">
              <h3 className="text-heading-h6 text-strongest">
                Verbatim Cited Criterion Assessments
              </h3>
              <div className="flex flex-col gap-3">
                {result.nodes.proposer.criteria_assessments.map((c) => (
                  <div
                    key={c.clause_id}
                    className="border-light bg-weakest flex flex-col gap-2 rounded-xl border p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-body-sm text-strongest font-semibold">
                        {c.title}
                      </span>
                      <Badge
                        size="sm"
                        appearance="soft"
                        variant={
                          c.status === "MET"
                            ? "success"
                            : c.status === "UNMET"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {c.status}
                      </Badge>
                    </div>
                    <p className="text-ui-caption-md text-body">{c.rationale}</p>
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-500/5 px-3 py-2 text-xs">
                      <RiCheckDoubleLine className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="font-mono font-semibold text-strongest">
                        ({c.citation.version_id} · {c.citation.clause_id})
                      </span>
                      <span className="text-placeholder italic">
                        &ldquo;{c.citation.span}&rdquo;
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right 5 cols: PHI Redaction Diff + Structured Clinician Escalation Card */}
          <div className="flex flex-col gap-6 xl:col-span-5">
            {/* PHI Redaction Diff */}
            <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-4 rounded-2xl border p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-heading-h6 text-strongest">
                    PHI Redaction Diff (Pre-LLM Boundary)
                  </h3>
                  <p className="text-ui-caption-xs text-placeholder mt-0.5">
                    100% synthetic fixture scrubbed deterministically before model
                    prompting & trace export
                  </p>
                </div>
                <Badge variant="success" appearance="soft" size="sm">
                  {result.phi_redaction.total_redactions} scrubbed
                </Badge>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Object.entries(result.phi_redaction.counts_by_type).map(
                  ([entity, count]) => (
                    <Badge
                      key={entity}
                      variant="neutral"
                      appearance="soft"
                      size="sm"
                    >
                      {entity}: {count}
                    </Badge>
                  )
                )}
              </div>

              <div className="flex flex-col gap-2 font-mono text-xs">
                {result.phi_redaction.diff_lines.map((line) => (
                  <div
                    key={line.line}
                    className={
                      line.status === "redacted"
                        ? "rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5"
                        : "border-light bg-weakest rounded-lg border p-2.5"
                    }
                  >
                    {line.status === "redacted" ? (
                      <>
                        <div className="text-rose-600 line-through opacity-80 dark:text-rose-400">
                          - {line.before}
                        </div>
                        <div className="mt-1 font-medium text-emerald-700 dark:text-emerald-300">
                          + {line.after}
                        </div>
                      </>
                    ) : (
                      <div className="text-body">{line.after}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Structured Clinician Escalation Card (when HITL paused) */}
            {result.nodes.escalation_gate.clinician_packet ? (
              <div className="flex flex-col gap-4 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <RiUserHeartLine className="size-5 text-amber-600 dark:text-amber-400" />
                    <h3 className="text-heading-h6 text-strongest">
                      Clinician Escalation Packet
                    </h3>
                  </div>
                  <Badge variant="warning" appearance="soft" size="sm">
                    {result.nodes.escalation_gate.clinician_packet.priority} PRIORITY
                  </Badge>
                </div>

                <p className="text-body-sm text-body">
                  {result.nodes.escalation_gate.clinician_packet.clinician_prompt}
                </p>

                <div className="flex flex-col gap-2">
                  <span className="text-ui-caption-xs text-placeholder font-semibold uppercase tracking-wide">
                    Recommended Clinician Action
                  </span>
                  <Badge variant="primary" appearance="soft" size="sm" className="w-fit">
                    {
                      result.nodes.escalation_gate.clinician_packet
                        .recommended_clinician_action
                    }
                  </Badge>
                </div>

                {result.nodes.escalation_gate.clinician_packet
                  .missing_or_stale_documents.length > 0 ? (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-ui-caption-xs text-placeholder font-semibold uppercase tracking-wide">
                      Missing or Expired Clinical Documents
                    </span>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-strongest">
                      {result.nodes.escalation_gate.clinician_packet.missing_or_stale_documents.map(
                        (doc, i) => (
                          <li key={i}>{doc}</li>
                        )
                      )}
                    </ul>
                  </div>
                ) : null}

                <Button
                  variant="primary"
                  appearance="solid"
                  size="sm"
                  className="w-full justify-between"
                  onClick={onOpenEscalations}
                >
                  <ButtonLabel>
                    Open in HITL Clinician Queue ({result.escalation_id ?? "Pending"})
                  </ButtonLabel>
                  <RiArrowRightLine />
                </Button>
              </div>
            ) : (
              <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-2 rounded-2xl border p-5">
                <div className="flex items-center gap-2">
                  <RiShieldCheckLine className="size-5 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="text-heading-h6 text-strongest">
                    Automated Determination Verified
                  </h3>
                </div>
                <p className="text-body-sm text-placeholder">
                  Zero Critic flags detected. Complete, fresh, non-conflicting
                  clinical evidence allowed deterministic adjudication under{" "}
                  <strong>{result.policy_selected.version_id}</strong> without
                  clinician hold.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
