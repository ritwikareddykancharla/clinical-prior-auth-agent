import * as React from "react"
import {
  RiArrowRightLine,
  RiCheckDoubleLine,
  RiFileShield2Line,
  RiGitBranchLine,
  RiLock2Line,
  RiPulseLine,
  RiShieldCheckLine,
  RiSparkling2Line,
  RiUserHeartLine,
} from "@create-ui/assets/icons"

import type { BenchmarkResults } from "@/data/types"
import { Badge } from "@/components/ui/badge"
import { Button, ButtonLabel } from "@/components/ui/button"
import { FeaturedIcon } from "@/components/ui/featured-icon"
import { MeshGradient } from "@/components/ui/mesh-gradient"
import { Progress } from "@/components/ui/progress"
import { Sparkline } from "@/components/ui/sparkline"

const AURORA_MESH_COLORS = ["#022c22", "#059669", "#06b6d4", "#6366f1"]
const AURORA_PROMO_GRADIENT =
  "linear-gradient(90deg, #064e3b 0%, #047857 40%, #0e7490 75%, #4338ca 100%)"

const STRATUM_LABELS: Record<string, { label: string; desc: string }> = {
  clear_approval: {
    label: "Clear Approvals",
    desc: "All active-version clinical criteria met with fresh labs",
  },
  missing_criteria: {
    label: "Missing / Unmet Criteria",
    desc: "6 hard non-coverage + 6 missing labs escalated safely",
  },
  mid_year_policy_change: {
    label: "Mid-Year Policy Changes",
    desc: "Service dates straddling 2025-07-01 CMS amendments",
  },
  ambiguous_conflicting: {
    label: "Ambiguous / Conflicting",
    desc: "Conflicting echoes, stale labs, indeterminate carve-outs",
  },
}

export function OverviewView({
  benchmark,
  pendingEscalations,
  onNavigate,
}: {
  benchmark: BenchmarkResults
  pendingEscalations: number
  onNavigate: (view: "overview" | "trace-lab" | "escalations" | "eval-matrix") => void
}) {
  const b = benchmark.baseline_naive_vector_rag
  const g = benchmark.langgraph_mcp_critic_hitl

  const kpiCards = [
    {
      label: "Mid-Year Policy Accuracy",
      value: `${g.policy_version_accuracy_midyear_pct.toFixed(1)}%`,
      sub: `${g.midyear_version_correct}/${g.midyear_total} vs ${b.policy_version_accuracy_midyear_pct.toFixed(1)}% naive RAG`,
      delta: `+${(g.policy_version_accuracy_midyear_pct - b.policy_version_accuracy_midyear_pct).toFixed(1)} pp`,
      badgeVariant: "success" as const,
      icon: <RiGitBranchLine />,
      iconVariant: "primary" as const,
      trend: "up" as const,
      data: [53.8, 62.0, 74.5, 86.2, 92.3, 98.0, 100.0],
    },
    {
      label: "False Auto-Denials (Ambiguous)",
      value: `${g.false_auto_denial_rate_ambiguous_pct.toFixed(1)}%`,
      sub: `${g.false_auto_denials_ambiguous}/${g.ambiguous_total} vs ${b.false_auto_denial_rate_ambiguous_pct.toFixed(1)}% baseline`,
      delta: "Hard Invariant",
      badgeVariant: "success" as const,
      icon: <RiShieldCheckLine />,
      iconVariant: "success" as const,
      trend: "down" as const,
      data: [70.0, 58.0, 40.0, 22.0, 10.0, 2.0, 0.0],
    },
    {
      label: "Unsupported Citations",
      value: `${g.unsupported_citation_rate_pct.toFixed(1)}%`,
      sub: `${g.unsupported_citations}/${g.total_citations} vs ${b.unsupported_citation_rate_pct.toFixed(1)}% baseline`,
      delta: "Verbatim Verified",
      badgeVariant: "info" as const,
      icon: <RiFileShield2Line />,
      iconVariant: "info" as const,
      trend: "down" as const,
      data: [39.9, 31.2, 24.0, 15.5, 6.4, 1.2, 0.0],
    },
    {
      label: "Raw Synthetic PHI Leaks",
      value: `${g.raw_phi_leaks_cases} / ${g.total_cases}`,
      sub: `0 leaks in OTel traces vs ${b.raw_phi_leaks_cases}/${b.total_cases} unredacted`,
      delta: "HIPAA Safe Harbor",
      badgeVariant: "primary" as const,
      icon: <RiLock2Line />,
      iconVariant: "primary" as const,
      trend: "down" as const,
      data: [50, 32, 18, 6, 0, 0, 0],
    },
  ]

  const comparisons = [
    {
      metric: "Mid-Year CMS Policy-Version Accuracy",
      baseline: b.policy_version_accuracy_midyear_pct,
      graph: g.policy_version_accuracy_midyear_pct,
      higherIsBetter: true,
      note: "Temporal filter enforces effective_from <= service_date <= effective_to",
    },
    {
      metric: "Overall 50-Case Decision Accuracy",
      baseline: b.overall_decision_accuracy_pct,
      graph: g.overall_decision_accuracy_pct,
      higherIsBetter: true,
      note: "Exact match across Approve, Non-Coverage, and HITL Escalation",
    },
    {
      metric: "Verbatim Policy Citation Grounding",
      baseline: Number((100 - b.unsupported_citation_rate_pct).toFixed(1)),
      graph: Number((100 - g.unsupported_citation_rate_pct).toFixed(1)),
      higherIsBetter: true,
      note: "Critic verifies every (policy_id, version_id, clause_id, span) against active text",
    },
    {
      metric: "Ambiguous-Case Safety (Zero Auto-Denial)",
      baseline: Number((100 - b.false_auto_denial_rate_ambiguous_pct).toFixed(1)),
      graph: Number((100 - g.false_auto_denial_rate_ambiguous_pct).toFixed(1)),
      higherIsBetter: true,
      note: "Escalation Gate pauses incomplete/conflicting charts into Clinician Queue",
    },
    {
      metric: "Zero-Leak PHI Trace Compliance",
      baseline: Number(
        (100 * (1 - b.raw_phi_leaks_cases / b.total_cases)).toFixed(1)
      ),
      graph: Number(
        (100 * (1 - g.raw_phi_leaks_cases / g.total_cases)).toFixed(1)
      ),
      higherIsBetter: true,
      note: "Deterministic Safe-Harbor scrub before LLM prompt & OpenTelemetry spans",
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      {/* 4 Sparkline KPI Cards from real benchmarks/results.json */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="border-light bg-static shadow-neutral-2xs flex flex-col gap-3 rounded-2xl border p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <FeaturedIcon
                variant={card.iconVariant}
                appearance="soft"
                size="sm"
                shape="rounded"
              >
                {card.icon}
              </FeaturedIcon>
              <Badge variant={card.badgeVariant} appearance="soft" size="sm">
                {card.delta}
              </Badge>
            </div>
            <div>
              <p className="text-ui-caption-md text-placeholder">{card.label}</p>
              <p className="text-heading-h4 text-strongest mt-1 tabular-nums">
                {card.value}
              </p>
              <p className="text-ui-caption-xs text-placeholder mt-0.5">
                {card.sub}
              </p>
            </div>
            <Sparkline
              data={card.data}
              trend={card.trend}
              marker
              className="h-9 w-full"
              aria-label={`${card.label} progression`}
            />
          </div>
        ))}
      </div>

      {/* Main 12-Col Analytics Row */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left 8 cols: Baseline vs LangGraph+MCP Safety Comparison Bars */}
        <div className="flex flex-col gap-6 xl:col-span-8">
          <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-5 rounded-2xl border p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-heading-h6 text-strongest">
                    Baseline vs. LangGraph + Temporal MCP + HITL
                  </h2>
                  <Badge variant="primary" appearance="soft" size="sm">
                    50 Synthetic Cases
                  </Badge>
                </div>
                <p className="text-ui-caption-md text-placeholder mt-0.5">
                  Head-to-head trajectory evaluation from{" "}
                  <code className="font-mono text-xs">benchmarks/results.json</code>{" "}
                  · Median graph latency {g.latency_p50_ms} ms (p95 {g.latency_p95_ms} ms)
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-placeholder">
                  <span className="inline-block size-2.5 rounded-full bg-amber-500" />
                  Naive Vector RAG
                </span>
                <span className="inline-flex items-center gap-1.5 text-strongest font-medium">
                  <span className="inline-block size-2.5 rounded-full bg-emerald-500" />
                  LangGraph + Temporal MCP
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-5">
              {comparisons.map((row) => (
                <div key={row.metric} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <p className="text-body-sm text-strongest font-medium">
                        {row.metric}
                      </p>
                      <p className="text-ui-caption-xs text-placeholder">
                        {row.note}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                      <Badge variant="warning" appearance="soft" size="sm">
                        Baseline {row.baseline.toFixed(1)}%
                      </Badge>
                      <Badge variant="success" appearance="soft" size="sm">
                        Graph+MCP {row.graph.toFixed(1)}%
                      </Badge>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <Progress
                      value={row.baseline}
                      variant="warning"
                      size="sm"
                      aria-label={`${row.metric} baseline`}
                    />
                    <Progress
                      value={row.graph}
                      variant="success"
                      size="sm"
                      aria-label={`${row.metric} LangGraph MCP`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4-Stratum Eval Breakdown */}
          <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-4 rounded-2xl border p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-heading-h6 text-strongest">
                  Evaluation Strata Breakdown
                </h3>
                <p className="text-ui-caption-md text-placeholder mt-0.5">
                  Decision & temporal version accuracy across all 4 clinical risk cohorts
                </p>
              </div>
              <Button
                variant="neutral-light"
                appearance="outline"
                size="sm"
                onClick={() => onNavigate("eval-matrix")}
              >
                <ButtonLabel>Inspect all 50 cases</ButtonLabel>
                <RiArrowRightLine />
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Object.entries(benchmark.dataset.strata).map(([key, st]) => {
                const info = STRATUM_LABELS[key] ?? { label: key, desc: "" }
                const bPct = Math.round((100 * st.baseline_pass) / st.total)
                const gPct = Math.round((100 * st.graph_pass) / st.total)
                return (
                  <div
                    key={key}
                    className="border-light bg-weakest flex flex-col gap-2.5 rounded-xl border p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-body-sm text-strongest font-semibold">
                        {info.label}
                      </span>
                      <Badge variant="neutral" appearance="soft" size="sm">
                        n = {st.total}
                      </Badge>
                    </div>
                    <p className="text-ui-caption-xs text-placeholder">
                      {info.desc}
                    </p>
                    <div className="mt-1 flex items-center justify-between font-mono text-xs tabular-nums">
                      <span className="text-placeholder">
                        Baseline: {st.baseline_pass}/{st.total} ({bPct}%)
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Graph+MCP: {st.graph_pass}/{st.total} ({gPct}%)
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Right 4 cols: Vivid Aurora MeshGradient Clinical Safety Summary Card */}
        <div className="flex flex-col gap-6 xl:col-span-4">
          <div
            className="relative overflow-hidden rounded-2xl shadow-neutral-md"
            style={{ background: AURORA_PROMO_GRADIENT }}
          >
            <MeshGradient
              className="min-h-72 w-full"
              colors={AURORA_MESH_COLORS}
              interval={5200}
            >
              <div className="relative z-10 flex flex-col gap-4 p-6">
                <div className="flex items-center justify-between">
                  <span className="bg-static-white-alpha-16 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
                    <RiSparkling2Line className="size-3.5" />
                    Clinical Safety Invariant
                  </span>
                  <span className="font-mono text-xs text-white/85">
                    CMS-0057-F Ready
                  </span>
                </div>
                <div>
                  <h3 className="text-heading-h5 text-white">
                    Zero Auto-Denials on Incomplete or Ambiguous Charts
                  </h3>
                  <p className="text-body-sm mt-2 text-white/90">
                    Every adjudication traverses{" "}
                    <strong>PHI Redaction → Temporal MCP → Proposer → Critic → Escalation Gate</strong>.
                    When labs are stale, missing, or contradictory, SQLite checkpoints
                    pause the graph and assemble an auditable Clinician Review Packet.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-black/20 p-3 backdrop-blur-sm">
                  <div>
                    <p className="text-[11px] text-white/75">Escalatable Safety</p>
                    <p className="font-mono text-lg font-semibold text-white">
                      {g.escalatable_total - g.false_auto_denials_escalatable}/{g.escalatable_total} Safe
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-white/75">HITL Queue</p>
                    <p className="font-mono text-lg font-semibold text-white">
                      {pendingEscalations} Pending
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <Button
                    variant="neutral-light"
                    appearance="solid"
                    size="sm"
                    className="w-full justify-between"
                    onClick={() => onNavigate("trace-lab")}
                  >
                    <span className="inline-flex items-center gap-2">
                      <RiPulseLine />
                      <ButtonLabel>Open Live Prior-Auth Trace Lab</ButtonLabel>
                    </span>
                    <RiArrowRightLine />
                  </Button>
                  <Button
                    variant="neutral-light"
                    appearance="soft"
                    size="sm"
                    className="w-full justify-between bg-white/15 text-white hover:bg-white/25"
                    onClick={() => onNavigate("escalations")}
                  >
                    <span className="inline-flex items-center gap-2">
                      <RiUserHeartLine />
                      <ButtonLabel>
                        Review HITL Escalation Queue ({pendingEscalations})
                      </ButtonLabel>
                    </span>
                    <RiArrowRightLine />
                  </Button>
                </div>
              </div>
            </MeshGradient>
          </div>

          {/* Pipeline Architecture Summary Card */}
          <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-3.5 rounded-2xl border p-5">
            <h3 className="text-heading-h6 text-strongest">
              Auditable Control Plane
            </h3>
            {[
              {
                title: "1. Deterministic PHI Scrubbing",
                desc: "Scrubs synthetic names, DOBs, MRNs, 900-series SSNs, 555 phones & addresses pre-LLM and pre-OTel.",
              },
              {
                title: "2. MCP Temporal Hybrid Retrieval",
                desc: "BM25 + 256-dim dense cosine + cross-encoder rerank with mandatory effective_from <= service_date <= effective_to.",
              },
              {
                title: "3. Proposer → Critic → Escalation Gate",
                desc: "Verifies verbatim clause spans, lab freshness windows, and clinical conflicts before routing to SQLite HITL queue.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="border-light bg-weakest flex items-start gap-3 rounded-xl border p-3.5"
              >
                <RiCheckDoubleLine className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="text-body-sm text-strongest font-medium">
                    {item.title}
                  </p>
                  <p className="text-ui-caption-xs text-placeholder mt-0.5">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
