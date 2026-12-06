import * as React from "react"
import {
  RiArrowRightSLine,
  RiDashboard2Line,
  RiFileShield2Line,
  RiMoonLine,
  RiPulseLine,
  RiShieldCheckLine,
  RiSidebarFoldLine,
  RiSidebarUnfoldLine,
  RiSunLine,
  RiTableLine,
  RiUserHeartLine,
} from "@create-ui/assets/icons"

import { fetchEscalationsApi, loadInitialData } from "@/data/api"
import type {
  BenchmarkResults,
  EscalationItem,
  EvaluationResponse,
  SyntheticCase,
} from "@/data/types"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button, ButtonLabel } from "@/components/ui/button"
import {
  InlineAlert,
  InlineAlertContent,
  InlineAlertDescription,
  InlineAlertHeading,
  InlineAlertIcon,
  InlineAlertTitle,
} from "@/components/ui/inline-alert"
import {
  Sidebar,
  SidebarBrand,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/toast"
import { EscalationQueueView } from "@/views/EscalationQueueView"
import { EvalMatrixView } from "@/views/EvalMatrixView"
import { OverviewView } from "@/views/OverviewView"
import { TraceLabView } from "@/views/TraceLabView"

type NavView = "overview" | "trace-lab" | "escalations" | "eval-matrix"

const VIEW_META: Record<NavView, { title: string; subtitle: string }> = {
  overview: {
    title: "Adjudication & Safety Overview",
    subtitle:
      "50-case synthetic trajectory benchmark comparing Naive Vector RAG vs. LangGraph + Temporal MCP + HITL",
  },
  "trace-lab": {
    title: "Live Prior-Auth Trace Lab",
    subtitle:
      "Interactive PHI redaction diff, MCP temporal retrieval tool call, and Proposer → Critic → Escalation Gate waterfall",
  },
  escalations: {
    title: "HITL Clinician Escalation Queue",
    subtitle:
      "Review paused LangGraph SQLite checkpoints where auto-denials were blocked by the safety invariant",
  },
  "eval-matrix": {
    title: "50-Case CI Eval Matrix",
    subtitle:
      "Inspect policy-version accuracy, unsupported citations, Critic flags, and PHI redaction across all 50 synthetic cases",
  },
}

export default function App() {
  const [activeView, setActiveView] = React.useState<NavView>("overview")
  const [dark, setDark] = React.useState(false)
  const [apiMode, setApiMode] = React.useState<"live" | "snapshot">("snapshot")
  const [benchmark, setBenchmark] = React.useState<BenchmarkResults | null>(null)
  const [cases, setCases] = React.useState<SyntheticCase[]>([])
  const [escalations, setEscalations] = React.useState<EscalationItem[]>([])
  const [selectedCaseId, setSelectedCaseId] = React.useState<string>("PA-SYN-041")

  React.useEffect(() => {
    const root = document.documentElement
    root.setAttribute("data-theme", "aurora")
    root.classList.toggle("dark", dark)
  }, [dark])

  React.useEffect(() => {
    void loadInitialData().then((data) => {
      setApiMode(data.mode)
      setBenchmark(data.benchmark)
      setCases(data.cases)
      setEscalations(data.escalations)
    })
  }, [])

  const pendingEscalations = React.useMemo(
    () => escalations.filter((e) => e.status === "PENDING_REVIEW").length,
    [escalations]
  )

  const handleEvaluationComplete = React.useCallback(
    (res: EvaluationResponse) => {
      if (
        res.final_decision === "ESCALATE_HITL" &&
        res.nodes.escalation_gate.clinician_packet
      ) {
        if (apiMode === "live") {
          void fetchEscalationsApi("live", escalations).then(setEscalations)
        } else {
          const escId = res.escalation_id ?? `ESC-${res.case_id.slice(-3)}`
          setEscalations((prev) => {
            const exists = prev.some((e) => e.case_id === res.case_id)
            if (exists) return prev
            const packet = res.nodes.escalation_gate.clinician_packet!
            return [
              {
                escalation_id: escId,
                thread_id: res.thread_id,
                case_id: res.case_id,
                service_date: res.service_date,
                procedure_name: res.procedure_name,
                policy_version_id: res.policy_selected.version_id,
                status: "PENDING_REVIEW",
                recommended_action: packet.recommended_clinician_action,
                priority: packet.priority,
                packet,
                reviewer_action: null,
                reviewer_notes: null,
                resolved_at: null,
                created_at: new Date().toISOString(),
              },
              ...prev,
            ]
          })
        }
      }
    },
    [apiMode, escalations]
  )

  const handleEscalationUpdated = React.useCallback((updated: EscalationItem) => {
    setEscalations((prev) =>
      prev.map((e) =>
        e.escalation_id === updated.escalation_id ? updated : e
      )
    )
  }, [])

  const handleInspectCase = React.useCallback((caseId: string) => {
    setSelectedCaseId(caseId)
    setActiveView("trace-lab")
  }, [])

  const meta = VIEW_META[activeView]

  return (
    <div className="bg-weakest text-body flex min-h-screen font-body antialiased">
      {/* Collapsible Create UI Pro Sidebar */}
      <aside className="sticky top-0 h-screen shrink-0">
        <Sidebar className="h-full">
          <SidebarHeader>
            <SidebarBrand
              logo={
                <div className="flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 via-teal-500 to-indigo-600 text-white shadow-sm">
                  <RiFileShield2Line className="size-4" />
                </div>
              }
              logoClassName="bg-transparent p-0"
              title="PriorAuth AI"
              subtitle="Auditable Clinical Agent"
            />
            <SidebarTrigger>
              <RiSidebarFoldLine className="group-data-[state=collapsed]/sidebar:hidden" />
              <RiSidebarUnfoldLine className="hidden group-data-[state=collapsed]/sidebar:block" />
            </SidebarTrigger>
          </SidebarHeader>

          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Clinical Workbench</SidebarGroupLabel>
              <SidebarMenu
                value={activeView}
                onValueChange={(v) => setActiveView(v as NavView)}
              >
                <SidebarMenuItem>
                  <SidebarMenuButton
                    value="overview"
                    tooltip="Safety Overview"
                    leading={<RiDashboard2Line />}
                    trailing={<RiArrowRightSLine />}
                    label="Safety Overview"
                  />
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    value="trace-lab"
                    tooltip="Live Trace Lab"
                    leading={<RiPulseLine />}
                    trailing={<RiArrowRightSLine />}
                    label="Live Trace Lab"
                  />
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    value="escalations"
                    tooltip="HITL Escalation Queue"
                    leading={<RiUserHeartLine />}
                    trailing={
                      <Badge variant="warning" appearance="soft" size="sm">
                        {pendingEscalations}
                      </Badge>
                    }
                    label="HITL Queue"
                  />
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    value="eval-matrix"
                    tooltip="50-Case Eval Matrix"
                    leading={<RiTableLine />}
                    trailing={<RiArrowRightSLine />}
                    label="50-Case Eval Matrix"
                  />
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
          </SidebarContent>

          <SidebarFooter>
            <div className="flex flex-col gap-2 px-1 group-data-[state=collapsed]/sidebar:hidden">
              <div className="border-light bg-weakest flex items-center justify-between rounded-xl border px-3 py-2 text-xs">
                <span className="text-placeholder">Theme</span>
                <Badge variant="primary" appearance="soft" size="sm">
                  Aurora
                </Badge>
              </div>
              <div className="border-light bg-weakest flex items-center justify-between rounded-xl border px-3 py-2 text-xs">
                <span className="text-placeholder">API Origin</span>
                <Badge
                  variant={apiMode === "live" ? "success" : "info"}
                  appearance="soft"
                  size="sm"
                >
                  {apiMode === "live" ? "Live /api/*" : "Snapshot"}
                </Badge>
              </div>
            </div>
          </SidebarFooter>
        </Sidebar>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar with Breadcrumb + Safety Badges + Dark Toggle */}
        <header className="border-light bg-static/90 sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b px-6 py-3.5 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <Breadcrumb variant="neutral" size="sm">
              <BreadcrumbItem
                href="#overview"
                onClick={(e) => {
                  e.preventDefault()
                  setActiveView("overview")
                }}
              >
                Clinical Prior-Auth
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem
                href={`#${activeView}`}
                onClick={(e) => e.preventDefault()}
                aria-current="page"
              >
                {meta.title}
              </BreadcrumbItem>
            </Breadcrumb>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success" appearance="soft" size="sm">
              <RiShieldCheckLine className="size-3.5" />
              0% False Auto-Denials
            </Badge>
            <Badge variant="primary" appearance="soft" size="sm">
              LangGraph + Temporal MCP
            </Badge>
            <Button
              variant="neutral-light"
              appearance="outline"
              size="sm"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle light and dark theme"
            >
              {dark ? <RiSunLine /> : <RiMoonLine />}
              <ButtonLabel>{dark ? "Light" : "Dark"}</ButtonLabel>
            </Button>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 p-6">
          {/* Mandatory Synthetic Data + PHI Redaction InlineAlert */}
          <InlineAlert variant="success" appearance="soft" layout="horizontal">
            <InlineAlertIcon>
              <RiShieldCheckLine />
            </InlineAlertIcon>
            <InlineAlertContent>
              <InlineAlertHeading>
                <InlineAlertTitle>
                  100% Synthetic Data · HIPAA-Aware PHI Redaction Active
                </InlineAlertTitle>
                <InlineAlertDescription>
                  Zero real patient health information (PHI). Deterministic Safe-Harbor
                  middleware scrubs synthetic names, DOBs, MRNs, 900-series SSNs, 555
                  phones, and addresses prior to LLM evaluation and OpenTelemetry trace
                  export (verified 0 / 50 leaks).
                </InlineAlertDescription>
              </InlineAlertHeading>
            </InlineAlertContent>
          </InlineAlert>

          {/* View Title Header */}
          <div>
            <h1 className="text-heading-h4 text-strongest">{meta.title}</h1>
            <p className="text-body-sm text-placeholder mt-0.5">
              {meta.subtitle}
            </p>
          </div>

          {benchmark ? (
            <>
              {activeView === "overview" ? (
                <OverviewView
                  benchmark={benchmark}
                  pendingEscalations={pendingEscalations}
                  onNavigate={setActiveView}
                />
              ) : null}

              {activeView === "trace-lab" ? (
                <TraceLabView
                  cases={cases}
                  selectedCaseId={selectedCaseId}
                  onSelectCaseId={setSelectedCaseId}
                  apiMode={apiMode}
                  onEvaluationComplete={handleEvaluationComplete}
                  onOpenEscalations={() => setActiveView("escalations")}
                />
              ) : null}

              {activeView === "escalations" ? (
                <EscalationQueueView
                  escalations={escalations}
                  apiMode={apiMode}
                  onEscalationUpdated={handleEscalationUpdated}
                  onInspectCase={handleInspectCase}
                />
              ) : null}

              {activeView === "eval-matrix" ? (
                <EvalMatrixView
                  benchmark={benchmark}
                  onInspectCase={handleInspectCase}
                />
              ) : null}
            </>
          ) : (
            <div className="border-light bg-static rounded-2xl border p-8 text-center text-sm text-placeholder">
              Loading synthetic clinical evaluation workspace...
            </div>
          )}
        </main>
      </div>

      <Toaster position="bottom-right" />
    </div>
  )
}
