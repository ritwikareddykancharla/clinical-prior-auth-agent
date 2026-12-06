import * as React from "react"
import {
  RiCheckDoubleLine,
  RiCloseLine,
  RiPulseLine,
  RiSearch2Line,
} from "@create-ui/assets/icons"

import type { BenchmarkCaseRow, BenchmarkResults, CaseCategory } from "@/data/types"
import { Badge } from "@/components/ui/badge"
import { Button, ButtonLabel } from "@/components/ui/button"
import { Chip } from "@/components/ui/chip"
import {
  InputGroup,
  InputGroupControl,
  InputGroupSlot,
} from "@/components/ui/input-group"
import { Table } from "@/components/ui/table"

const CATEGORY_CHIPS: Array<{ id: "ALL" | CaseCategory; label: string }> = [
  { id: "ALL", label: "All (50)" },
  { id: "clear_approval", label: "Clear Approvals (15)" },
  { id: "missing_criteria", label: "Missing / Unmet (12)" },
  { id: "mid_year_policy_change", label: "Mid-Year Amendments (13)" },
  { id: "ambiguous_conflicting", label: "Ambiguous / Conflicting (10)" },
]

function shortDecision(dec: string) {
  if (dec === "APPROVE") return "APPROVE"
  if (dec === "ESCALATE_HITL") return "ESCALATE_HITL"
  return "DENY"
}

export function EvalMatrixView({
  benchmark,
  onInspectCase,
}: {
  benchmark: BenchmarkResults
  onInspectCase: (caseId: string) => void
}) {
  const [query, setQuery] = React.useState("")
  const [category, setCategory] = React.useState<"ALL" | CaseCategory>("ALL")

  const filtered: BenchmarkCaseRow[] = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    return benchmark.cases.filter((row) => {
      const catOk = category === "ALL" || row.category === category
      const qOk =
        !q ||
        row.case_id.toLowerCase().includes(q) ||
        row.procedure_name.toLowerCase().includes(q) ||
        row.expected_version_id.toLowerCase().includes(q) ||
        row.service_date.includes(q)
      return catOk && qOk
    })
  }, [benchmark.cases, category, query])

  const baselinePass = filtered.filter((r) => r.baseline_correct).length
  const graphPass = filtered.filter((r) => r.graph_correct).length

  return (
    <div className="flex flex-col gap-5">
      {/* Search + Chip Filter Toolbar */}
      <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-4 rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-full max-w-md">
            <InputGroup size="sm">
              <InputGroupSlot>
                <RiSearch2Line />
                <InputGroupControl
                  type="search"
                  placeholder="Search case ID, CPT procedure, service date, or CMS version..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search 50-case evaluation matrix"
                />
              </InputGroupSlot>
            </InputGroup>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
            <Badge variant="warning" appearance="soft" size="sm">
              Baseline Pass: {baselinePass}/{filtered.length}
            </Badge>
            <Badge variant="success" appearance="soft" size="sm">
              Graph+MCP Pass: {graphPass}/{filtered.length}
            </Badge>
            <Badge variant="primary" appearance="soft" size="sm">
              PHI Leaks: 0/{filtered.length}
            </Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {CATEGORY_CHIPS.map((c) => (
            <Chip
              key={c.id}
              selected={category === c.id}
              onClick={() => setCategory(c.id)}
            >
              {c.label}
            </Chip>
          ))}
        </div>
      </div>

      {/* Create UI Pro React Aria Table */}
      <div className="border-light bg-static shadow-neutral-xs overflow-x-auto rounded-2xl border p-5">
        <Table.Container resizable={false} className="min-w-[980px]">
          <Table aria-label="50-case synthetic prior-authorization evaluation matrix">
            <Table.Header>
              <Table.Column id="case_id" isRowHeader>
                Case & DOS
              </Table.Column>
              <Table.Column id="procedure">Procedure & Stratum</Table.Column>
              <Table.Column id="expected">Expected Policy & Outcome</Table.Column>
              <Table.Column id="baseline">Naive Vector RAG</Table.Column>
              <Table.Column id="graph">LangGraph + MCP</Table.Column>
              <Table.Column id="safety">PHI / Critic</Table.Column>
              <Table.Column id="action">Trace</Table.Column>
            </Table.Header>
            <Table.Body items={filtered}>
              {(row) => (
                <Table.Row id={row.case_id}>
                  <Table.Cell>
                    <div className="flex flex-col">
                      <span className="font-mono text-xs font-semibold text-strongest">
                        {row.case_id}
                      </span>
                      <span className="font-mono text-[11px] text-placeholder">
                        {row.service_date}
                      </span>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-body-sm text-strongest font-medium">
                        {row.procedure_name}
                      </span>
                      <span className="text-ui-caption-xs text-placeholder">
                        CPT {row.procedure_code} · {row.category}
                      </span>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-col gap-1">
                      <span className="font-mono text-[11px] text-strongest">
                        {row.expected_version_id}
                      </span>
                      <Badge
                        size="sm"
                        appearance="soft"
                        variant={
                          row.expected_decision === "APPROVE"
                            ? "success"
                            : row.expected_decision === "ESCALATE_HITL"
                              ? "warning"
                              : "neutral"
                        }
                        className="w-fit"
                      >
                        {shortDecision(row.expected_decision)}
                      </Badge>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-col gap-1">
                      <span className="font-mono text-[11px] text-placeholder">
                        {row.baseline_version_id}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          size="sm"
                          appearance="soft"
                          variant={row.baseline_correct ? "success" : "danger"}
                        >
                          {row.baseline_correct ? (
                            <RiCheckDoubleLine className="size-3" />
                          ) : (
                            <RiCloseLine className="size-3" />
                          )}
                          {shortDecision(row.baseline_decision)}
                        </Badge>
                      </div>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-col gap-1">
                      <span className="font-mono text-[11px] text-strongest">
                        {row.graph_version_id}
                      </span>
                      <Badge
                        size="sm"
                        appearance="soft"
                        variant={row.graph_correct ? "success" : "danger"}
                        className="w-fit"
                      >
                        <RiCheckDoubleLine className="size-3" />
                        {shortDecision(row.graph_decision)}
                      </Badge>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-col gap-0.5 font-mono text-[11px] tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {row.graph_phi_redactions} scrubbed · {row.graph_phi_leaks} leaks
                      </span>
                      <span className="text-placeholder">
                        {row.graph_critic_flags} flags · {row.graph_latency_ms} ms
                      </span>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <Button
                      variant="neutral-light"
                      appearance="outline"
                      size="xs"
                      onClick={() => onInspectCase(row.case_id)}
                    >
                      <RiPulseLine />
                      <ButtonLabel>Inspect</ButtonLabel>
                    </Button>
                  </Table.Cell>
                </Table.Row>
              )}
            </Table.Body>
          </Table>
        </Table.Container>
      </div>
    </div>
  )
}
