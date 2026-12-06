import * as React from "react"
import {
  RiAlertLine,
  RiCheckDoubleLine,
  RiCheckFill,
  RiCloseCircleLine,
  RiFileTextLine,
  RiMailSendLine,
  RiShieldCheckLine,
  RiUserHeartLine,
} from "@create-ui/assets/icons"

import { resolveEscalationApi } from "@/data/api"
import type { EscalationItem } from "@/data/types"
import { Badge } from "@/components/ui/badge"
import { Button, ButtonLabel } from "@/components/ui/button"
import { Chip } from "@/components/ui/chip"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"

type QueueFilter = "ALL" | "PENDING_REVIEW" | "RESOLVED"

function statusVariant(status: EscalationItem["status"]) {
  if (status === "PENDING_REVIEW") return "warning" as const
  if (status === "APPROVED_BY_CLINICIAN") return "success" as const
  if (status === "INFO_REQUESTED") return "info" as const
  return "danger" as const
}

export function EscalationQueueView({
  escalations,
  apiMode,
  onEscalationUpdated,
  onInspectCase,
}: {
  escalations: EscalationItem[]
  apiMode: "live" | "snapshot"
  onEscalationUpdated: (updated: EscalationItem) => void
  onInspectCase: (caseId: string) => void
}) {
  const [filter, setFilter] = React.useState<QueueFilter>("ALL")
  const [selectedId, setSelectedId] = React.useState<string>(
    escalations[0]?.escalation_id ?? ""
  )
  const [notes, setNotes] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  const filtered = React.useMemo(() => {
    return escalations.filter((item) => {
      if (filter === "PENDING_REVIEW") return item.status === "PENDING_REVIEW"
      if (filter === "RESOLVED") return item.status !== "PENDING_REVIEW"
      return true
    })
  }, [escalations, filter])

  const selected = React.useMemo(
    () =>
      filtered.find((e) => e.escalation_id === selectedId) ??
      filtered[0] ??
      null,
    [filtered, selectedId]
  )

  React.useEffect(() => {
    if (selected && selected.escalation_id !== selectedId) {
      setSelectedId(selected.escalation_id)
    }
  }, [selected, selectedId])

  const handleAction = async (
    action: "APPROVE" | "REQUEST_ADDITIONAL_INFO" | "DENY_WITH_ATTESTATION"
  ) => {
    if (!selected) return
    setSubmitting(true)
    const defaultNote =
      action === "APPROVE"
        ? "Medical director reviewed primary clinical record and approved coverage exception."
        : action === "REQUEST_ADDITIONAL_INFO"
          ? "Issued provider RFI for missing/updated prerequisite labs and imaging."
          : "Physician-attested non-coverage after full peer clinical review."
    const finalNote = notes.trim() || defaultNote

    try {
      const res = await resolveEscalationApi(
        selected.escalation_id,
        action,
        finalNote,
        apiMode
      )
      onEscalationUpdated({
        ...selected,
        status: res.status,
        reviewer_action: res.reviewer_action,
        reviewer_notes: res.reviewer_notes,
        resolved_at: res.resolved_at,
      })
      setNotes("")
      toast({
        variant:
          action === "APPROVE"
            ? "success"
            : action === "REQUEST_ADDITIONAL_INFO"
              ? "info"
              : "warning",
        appearance: "soft",
        icon: action === "APPROVE" ? <RiCheckFill /> : <RiMailSendLine />,
        title: `Escalation ${selected.escalation_id} updated`,
        description: `Checkpoint resumed → ${res.status} for ${selected.case_id}.`,
        progress: true,
      })
    } finally {
      setSubmitting(false)
    }
  }

  const pendingCount = escalations.filter(
    (e) => e.status === "PENDING_REVIEW"
  ).length

  return (
    <div className="flex flex-col gap-6">
      {/* Header + Filter Chips */}
      <div className="border-light bg-static shadow-neutral-xs flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-heading-h6 text-strongest">
              HITL Clinician Escalation Queue
            </h2>
            <Badge variant="warning" appearance="soft" size="sm">
              {pendingCount} Pending Review
            </Badge>
          </div>
          <p className="text-ui-caption-md text-placeholder mt-0.5">
            Paused LangGraph SQLite checkpoints where the Escalation Gate blocked
            automated denial due to missing labs, stale dates, or conflicting notes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["ALL", `All (${escalations.length})`],
              ["PENDING_REVIEW", `Pending (${pendingCount})`],
              ["RESOLVED", `Resolved (${escalations.length - pendingCount})`],
            ] as const
          ).map(([key, label]) => (
            <Chip
              key={key}
              selected={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </Chip>
          ))}
        </div>
      </div>

      {/* Master-Detail Clinician Workbench */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Queue List */}
        <div className="flex flex-col gap-3 xl:col-span-5">
          {filtered.length === 0 ? (
            <div className="border-light bg-static flex flex-col items-center justify-center gap-2 rounded-2xl border p-8 text-center">
              <RiShieldCheckLine className="size-8 text-emerald-500" />
              <p className="text-body-sm text-strongest font-medium">
                No escalations in this filter
              </p>
              <p className="text-ui-caption-xs text-placeholder">
                Run an ambiguous or missing-lab case in the Trace Lab to queue a
                new clinician review packet.
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const isSelected = selected?.escalation_id === item.escalation_id
              return (
                <button
                  key={item.escalation_id}
                  type="button"
                  onClick={() => setSelectedId(item.escalation_id)}
                  className={`flex flex-col gap-2.5 rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? "border-emerald-500 bg-emerald-500/5 shadow-sm"
                      : "border-light bg-static hover:bg-weakest"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-strongest">
                        {item.escalation_id}
                      </span>
                      <Badge variant="neutral" appearance="soft" size="sm">
                        {item.case_id}
                      </Badge>
                    </div>
                    <Badge
                      variant={statusVariant(item.status)}
                      appearance="soft"
                      size="sm"
                    >
                      {item.status}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-body-sm text-strongest font-semibold">
                      {item.procedure_name}
                    </p>
                    <p className="text-ui-caption-xs text-placeholder mt-0.5 font-mono">
                      DOS {item.service_date} · {item.policy_version_id}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Badge
                      variant={item.priority === "HIGH" ? "danger" : "warning"}
                      appearance="soft"
                      size="sm"
                    >
                      {item.priority} · {item.recommended_action}
                    </Badge>
                    <span className="text-ui-caption-xs text-placeholder">
                      {item.packet.critic_flags.length} Critic flag(s)
                    </span>
                  </div>
                </button>
              )
            })
          )}
        </div>

        {/* Inspection & Clinician Attestation Panel */}
        <div className="xl:col-span-7">
          {selected ? (
            <div className="border-light bg-static shadow-neutral-xs flex flex-col gap-5 rounded-2xl border p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <RiUserHeartLine className="size-5 text-emerald-600 dark:text-emerald-400" />
                    <h3 className="text-heading-h6 text-strongest">
                      {selected.case_id} · {selected.procedure_name}
                    </h3>
                  </div>
                  <p className="text-ui-caption-xs text-placeholder mt-1 font-mono">
                    Thread {selected.thread_id} · Active Policy{" "}
                    {selected.policy_version_id} · DOS {selected.service_date}
                  </p>
                </div>
                <Button
                  variant="neutral-light"
                  appearance="outline"
                  size="sm"
                  onClick={() => onInspectCase(selected.case_id)}
                >
                  <RiFileTextLine />
                  <ButtonLabel>Inspect Full Trace</ButtonLabel>
                </Button>
              </div>

              {/* Critic Audit Flags */}
              <div className="flex flex-col gap-2">
                <span className="text-ui-caption-xs text-placeholder font-semibold uppercase tracking-wide">
                  Critic Audit Flags (Auto-Denial Blocked)
                </span>
                {selected.packet.critic_flags.map((flag, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-sm"
                  >
                    <RiAlertLine className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div>
                      <span className="font-mono text-xs font-semibold text-strongest">
                        [{flag.code}]
                      </span>
                      <p className="text-body-sm text-body mt-0.5">
                        {flag.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Missing / Expired Docs */}
              {selected.packet.missing_or_stale_documents.length > 0 ? (
                <div className="border-light bg-weakest flex flex-col gap-2 rounded-xl border p-4">
                  <span className="text-ui-caption-xs text-placeholder font-semibold uppercase tracking-wide">
                    Requested Clinical Documentation
                  </span>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-strongest">
                    {selected.packet.missing_or_stale_documents.map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {/* Verified Policy Citations */}
              <div className="flex flex-col gap-2">
                <span className="text-ui-caption-xs text-placeholder font-semibold uppercase tracking-wide">
                  Verified Active Policy Citations ({selected.policy_version_id})
                </span>
                <div className="flex flex-col gap-2">
                  {selected.packet.verified_citations.map((cit) => (
                    <div
                      key={cit.clause_id}
                      className="border-light bg-weakest flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
                    >
                      <RiCheckDoubleLine className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <span className="font-mono font-semibold text-strongest">
                          {cit.clause_id}
                        </span>
                        <span className="text-placeholder ml-2 italic">
                          &ldquo;{cit.span}&rdquo;
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Resolution Form or Audit Record */}
              {selected.status === "PENDING_REVIEW" ? (
                <div className="border-light flex flex-col gap-3 border-t pt-4">
                  <label
                    htmlFor="clinician-notes"
                    className="text-body-sm text-strongest font-medium"
                  >
                    Clinician Attestation / Provider RFI Instructions
                  </label>
                  <Textarea
                    id="clinician-notes"
                    rows={3}
                    placeholder="Enter medical director clinical rationale or exact lab/imaging request..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="primary"
                      appearance="solid"
                      size="sm"
                      disabled={submitting}
                      onClick={() => void handleAction("APPROVE")}
                    >
                      <RiCheckFill />
                      <ButtonLabel>Approve Authorization</ButtonLabel>
                    </Button>
                    <Button
                      variant="neutral-light"
                      appearance="outline"
                      size="sm"
                      disabled={submitting}
                      onClick={() =>
                        void handleAction("REQUEST_ADDITIONAL_INFO")
                      }
                    >
                      <RiMailSendLine />
                      <ButtonLabel>Request Additional Labs / Notes</ButtonLabel>
                    </Button>
                    <Button
                      variant="danger"
                      appearance="soft"
                      size="sm"
                      disabled={submitting}
                      onClick={() => void handleAction("DENY_WITH_ATTESTATION")}
                    >
                      <RiCloseCircleLine />
                      <ButtonLabel>Physician-Attested Non-Coverage</ButtonLabel>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                  <div className="flex items-center justify-between">
                    <Badge
                      variant={statusVariant(selected.status)}
                      appearance="soft"
                      size="sm"
                    >
                      RESOLVED · {selected.status}
                    </Badge>
                    <span className="font-mono text-xs text-placeholder">
                      {selected.resolved_at
                        ? new Date(selected.resolved_at).toLocaleString()
                        : ""}
                    </span>
                  </div>
                  <p className="text-body-sm text-strongest mt-1">
                    {selected.reviewer_notes}
                  </p>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
