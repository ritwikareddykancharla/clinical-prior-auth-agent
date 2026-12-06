"use client"

import * as React from "react"
import {
  RiArrowDownSLine,
  RiCheckboxCircleLine,
  RiCloseCircleLine,
  RiErrorWarningLine,
  RiForbidLine,
} from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"
import { Collapsible as CollapsiblePrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { TextShimmer } from "@/components/ui/text-shimmer"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

/* -------------------------------------------------------------------------------------------------
 * Types & helpers
 * -----------------------------------------------------------------------------------------------*/

// State names match the AI SDK `ToolUIPart` (v5 plus the v6 approval states),
// so `part.state` can be passed straight in.
type ChatToolState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approval-responded"
  | "output-available"
  | "output-error"
  | "output-denied"

function isInFlightState(state: ChatToolState | undefined) {
  return (
    state === "input-streaming" ||
    state === "input-available" ||
    state === "approval-responded"
  )
}

function stringifyToolValue(value: unknown): string {
  if (value === null) return "null"
  if (value === undefined) return ""
  if (typeof value === "string") return value

  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

const CHAT_TOOL_STATUS: Partial<
  Record<ChatToolState, { icon: typeof RiCheckboxCircleLine; tone: string }>
> = {
  "approval-requested": {
    icon: RiErrorWarningLine,
    tone: "text-warning-base",
  },
  "output-available": {
    icon: RiCheckboxCircleLine,
    tone: "text-success-base",
  },
  "output-error": { icon: RiCloseCircleLine, tone: "text-error-base" },
  "output-denied": { icon: RiForbidLine, tone: "text-body" },
}

const CHAT_TOOL_STATUS_LABELS: Record<ChatToolState, string> = {
  "input-streaming": "Preparing",
  "input-available": "Running",
  "approval-requested": "Waiting for approval",
  "approval-responded": "Running",
  "output-available": "Completed",
  "output-error": "Failed",
  "output-denied": "Denied",
}

/* -------------------------------------------------------------------------------------------------
 * Context
 * -----------------------------------------------------------------------------------------------*/

type ChatToolContextValue = {
  active: boolean
  isExpandable: boolean
  state?: ChatToolState
}

const ChatToolContext = React.createContext<ChatToolContextValue>({
  active: false,
  isExpandable: true,
})

const useChatTool = () => React.useContext(ChatToolContext)

type ChatToolGroupContextValue = {
  active: boolean
}

const ChatToolGroupContext = React.createContext<ChatToolGroupContextValue>({
  active: false,
})

const useChatToolGroup = () => React.useContext(ChatToolGroupContext)

/* -------------------------------------------------------------------------------------------------
 * Variants
 * -----------------------------------------------------------------------------------------------*/

const chatToolVariants = cva([
  // base
  "border-light rounded-component-xl w-full overflow-hidden border",
  // data-[tool-state]: only the states that need attention tint the frame
  "data-[tool-state=output-error]:border-error-weak data-[tool-state=approval-requested]:border-warning-weak",
])

// Shared by `ChatTool.Trigger` and `ChatToolGroup.Trigger`.
const chatToolTriggerVariants = cva([
  // base
  "group/chat-tool-trigger text-ui-caption-xs text-body flex min-h-9 w-full items-center justify-between gap-2 rounded-none px-3 py-2 text-start",
  // interactive
  "cursor-pointer transition-colors duration-200 hover:bg-weak active:bg-weak motion-reduce:transition-none",
  // focus: offset is pulled inward because the rounded root clips overflow
  "outline-2 outline-transparent -outline-offset-2 focus-visible:outline-primary-base",
  // data-[expandable=false]: a static row with nothing to reveal
  "data-[expandable=false]:cursor-default data-[expandable=false]:hover:bg-transparent data-[expandable=false]:active:bg-transparent",
])

const chatToolContentVariants = cva([
  // base
  "border-light overflow-hidden border-t",
  // data-[state]
  "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down",
  // motion-reduce
  "motion-reduce:animate-none",
])

const chatToolLabelVariants = cva([
  // base
  "text-ui-overline-xs text-body mb-1 uppercase",
])

const chatToolCodeVariants = cva([
  // base
  "bg-weak text-strong text-code-xs rounded-component-lg px-2.5 py-1.5 font-numeric leading-5 break-words whitespace-pre-wrap",
  "max-h-96 overflow-auto",
  // scrollbar
  "[scrollbar-color:var(--color-medium)_transparent] [scrollbar-width:thin]",
  "[&::-webkit-scrollbar]:size-3 [&::-webkit-scrollbar-track]:bg-transparent",
  "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-medium [&::-webkit-scrollbar-thumb]:bg-clip-content",
  // focus
  "outline-2 -outline-offset-2 outline-transparent focus-visible:outline-primary-base",
])

const chatToolGroupVariants = cva([
  // base
  "border-light rounded-component-xl w-full overflow-hidden border",
])

/* -------------------------------------------------------------------------------------------------
 * ChatTool
 * -----------------------------------------------------------------------------------------------*/

type ChatToolProps = React.ComponentProps<typeof CollapsiblePrimitive.Root> & {
  active?: boolean
  approveLabel?: React.ReactNode
  argsText?: string
  denialReason?: string
  errorText?: string
  input?: unknown
  isExpandable?: boolean
  onApprove?: () => void
  onReject?: () => void
  output?: unknown
  rejectLabel?: React.ReactNode
  state?: ChatToolState
  statusLabels?: Partial<Record<ChatToolState, string>>
  toolCallId?: string
  toolName?: string
  triggerPrefix?: React.ReactNode
}

function ChatToolRoot({
  active,
  approveLabel,
  argsText,
  children,
  className,
  denialReason,
  errorText,
  input,
  isExpandable,
  onApprove,
  onReject,
  output,
  rejectLabel,
  state,
  statusLabels,
  toolCallId,
  toolName,
  triggerPrefix,
  ...props
}: ChatToolProps) {
  const isActive = active ?? isInFlightState(state)

  const inputText = React.useMemo(
    () => argsText ?? stringifyToolValue(input),
    [argsText, input]
  )
  const outputText = React.useMemo(() => stringifyToolValue(output), [output])

  const hasArgs = inputText.trim() !== ""
  const hasResult =
    outputText !== "" && state !== "output-error" && state !== "output-denied"
  const hasError = !!errorText
  const hasDenial = state === "output-denied" && !!denialReason
  const hasApproval =
    state === "approval-requested" && !!(onApprove || onReject)
  const hasMeta = !!toolCallId
  const hasBody = hasArgs || hasResult || hasError || hasDenial || hasMeta
  const hasPreset = hasBody || !!toolName || !!triggerPrefix
  const expandable = isExpandable ?? (!!children || hasBody)

  const context = React.useMemo<ChatToolContextValue>(
    () => ({ active: isActive, isExpandable: expandable, state }),
    [isActive, expandable, state]
  )

  const preset = hasPreset ? (
    <>
      <ChatToolTrigger>
        <ChatToolStatusIcon />
        {triggerPrefix ? (
          <span data-slot="chat-tool-trigger-prefix">{triggerPrefix}</span>
        ) : null}
        {triggerPrefix && toolName ? " " : null}
        {toolName ? (
          <span data-slot="chat-tool-name" className="text-strong">
            {toolName}
          </span>
        ) : null}
      </ChatToolTrigger>
      <ChatToolContent>
        {hasArgs ? <ChatToolArgs argsText={inputText} /> : null}
        {hasResult ? <ChatToolResult value={outputText} /> : null}
        {hasError ? <ChatToolError errorText={errorText} /> : null}
        {hasDenial ? <ChatToolDenied reason={denialReason} /> : null}
        {hasMeta ? <ChatToolMeta toolCallId={toolCallId} /> : null}
      </ChatToolContent>
      {hasApproval ? (
        <ChatToolApproval>
          <ChatToolApprovalActions>
            {onReject ? (
              <ChatToolReject onClick={onReject}>
                {rejectLabel ?? "Reject"}
              </ChatToolReject>
            ) : null}
            {onApprove ? (
              <ChatToolApprove onClick={onApprove}>
                {approveLabel ?? "Approve"}
              </ChatToolApprove>
            ) : null}
          </ChatToolApprovalActions>
        </ChatToolApproval>
      ) : null}
    </>
  ) : null

  return (
    <ChatToolContext.Provider value={context}>
      <CollapsiblePrimitive.Root
        data-slot="chat-tool"
        data-active={isActive ? "true" : "false"}
        data-expandable={expandable ? "true" : "false"}
        // `data-state` belongs to Radix (open/closed), so the lifecycle state
        // gets its own attribute
        data-tool-state={state}
        className={cn(chatToolVariants(), className)}
        {...props}
      >
        {/* Status glyphs are aria-hidden; the trigger already names the tool. */}
        <span
          role="status"
          data-slot="chat-tool-status-text"
          className="sr-only"
        >
          {state
            ? (statusLabels?.[state] ?? CHAT_TOOL_STATUS_LABELS[state])
            : ""}
        </span>
        {children ?? preset}
      </CollapsiblePrimitive.Root>
    </ChatToolContext.Provider>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatTool.Trigger
 * -----------------------------------------------------------------------------------------------*/

type ChatToolTriggerProps = Omit<
  React.ComponentProps<typeof CollapsiblePrimitive.Trigger>,
  "asChild"
>

function ChatToolTrigger({
  children,
  className,
  ...props
}: ChatToolTriggerProps) {
  const { active, isExpandable } = useChatTool()

  // The status glyph sits outside the shimmer so only the text is painted.
  const icons: React.ReactNode[] = []
  const text: React.ReactNode[] = []
  for (const child of React.Children.toArray(children)) {
    if (React.isValidElement(child) && child.type === ChatToolStatusIcon) {
      icons.push(child)
    } else {
      text.push(child)
    }
  }

  const content = (
    <span
      data-slot="chat-tool-trigger-label"
      className="flex min-w-0 items-center gap-2"
    >
      {icons}
      <TextShimmer active={active} className="block min-w-0 truncate">
        {text}
      </TextShimmer>
    </span>
  )

  if (!isExpandable) {
    return (
      <div
        data-slot="chat-tool-trigger"
        data-expandable="false"
        className={cn(chatToolTriggerVariants(), className)}
        {...(props as React.ComponentProps<"div">)}
      >
        {content}
      </div>
    )
  }

  return (
    <CollapsiblePrimitive.Trigger
      data-slot="chat-tool-trigger"
      data-expandable="true"
      className={cn(chatToolTriggerVariants(), className)}
      {...props}
    >
      {content}
      <RiArrowDownSLine
        aria-hidden="true"
        data-slot="chat-tool-indicator"
        className="text-body size-3.5 shrink-0 transition-transform duration-200 group-data-[state=open]/chat-tool-trigger:rotate-180 motion-reduce:transition-none"
      />
    </CollapsiblePrimitive.Trigger>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatTool.StatusIcon
 * -----------------------------------------------------------------------------------------------*/

type ChatToolStatusIconProps = React.ComponentProps<"span">

function ChatToolStatusIcon({
  children,
  className,
  ...props
}: ChatToolStatusIconProps) {
  const { state } = useChatTool()
  const status = state ? CHAT_TOOL_STATUS[state] : undefined
  const tone = status?.tone ?? "text-body"
  const hasCustomGlyph = React.isValidElement<{ className?: string }>(children)

  if (!state && !hasCustomGlyph) return null

  let glyph: React.ReactNode
  if (hasCustomGlyph) {
    glyph = React.cloneElement(children, {
      "aria-hidden": true,
      className: cn("size-3.5 shrink-0", tone, children.props.className),
      "data-slot": "chat-tool-status-icon",
    } as Partial<{ className?: string }> & React.Attributes)
  } else if (isInFlightState(state)) {
    glyph = (
      <Spinner
        aria-hidden
        aria-label={undefined}
        role={undefined}
        size="xs"
        variant="neutral-soft"
        className="size-3.5"
      />
    )
  } else if (status) {
    const Icon = status.icon
    glyph = (
      <Icon
        aria-hidden="true"
        data-slot="chat-tool-status-icon"
        className={cn("size-3.5 shrink-0", tone)}
      />
    )
  }

  return (
    <span
      data-slot="chat-tool-status"
      data-tool-state={state}
      className={cn(
        "inline-flex size-3.5 shrink-0 items-center justify-center",
        // reduced motion: `!` beats the Spinner's inline animation style
        "motion-reduce:[--spinner-arc-fade:75%] motion-reduce:[&_*]:animate-none!",
        className
      )}
      {...props}
    >
      {glyph}
    </span>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatTool.Content
 * -----------------------------------------------------------------------------------------------*/

type ChatToolContentProps = React.ComponentProps<
  typeof CollapsiblePrimitive.Content
>

function ChatToolContent({
  children,
  className,
  ...props
}: ChatToolContentProps) {
  const { isExpandable } = useChatTool()

  if (!isExpandable) return null

  return (
    <CollapsiblePrimitive.Content
      data-slot="chat-tool-content"
      className={cn(chatToolContentVariants(), className)}
      {...props}
    >
      <div
        data-slot="chat-tool-content-body"
        className="flex flex-col gap-3 p-3"
      >
        {children}
      </div>
    </CollapsiblePrimitive.Content>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Payload slots
 * -----------------------------------------------------------------------------------------------*/

function ChatToolSlotLabel({
  children,
  slot,
}: {
  children: React.ReactNode
  slot: string
}) {
  return (
    <div data-slot={slot} className={cn(chatToolLabelVariants())}>
      {children}
    </div>
  )
}

type ChatToolArgsProps = React.ComponentProps<"div"> & {
  argsText?: string
  input?: unknown
  label?: React.ReactNode
}

function ChatToolArgs({
  argsText,
  children,
  className,
  input,
  label,
  ...props
}: ChatToolArgsProps) {
  const text = React.useMemo(
    () => argsText ?? stringifyToolValue(input),
    [argsText, input]
  )

  if (!children && !text) return null

  return (
    <div
      data-slot="chat-tool-args"
      className={cn("text-ui-caption-xs", className)}
      {...props}
    >
      {label ? (
        <ChatToolSlotLabel slot="chat-tool-args-label">
          {label}
        </ChatToolSlotLabel>
      ) : null}
      {children ?? (
        <pre
          data-slot="chat-tool-args-code"
          tabIndex={0}
          className={cn(chatToolCodeVariants())}
        >
          {text}
        </pre>
      )}
    </div>
  )
}

type ChatToolResultProps = React.ComponentProps<"div"> & {
  label?: React.ReactNode
  value?: unknown
}

function ChatToolResult({
  children,
  className,
  label,
  value,
  ...props
}: ChatToolResultProps) {
  const { state } = useChatTool()
  const text = React.useMemo(() => stringifyToolValue(value), [value])

  if (state === "output-error" || state === "output-denied") return null
  if (!children && !text) return null

  return (
    <div
      data-slot="chat-tool-result"
      className={cn("text-ui-caption-xs", className)}
      {...props}
    >
      {label ? (
        <ChatToolSlotLabel slot="chat-tool-result-label">
          {label}
        </ChatToolSlotLabel>
      ) : null}
      {children ?? (
        <pre
          data-slot="chat-tool-result-code"
          tabIndex={0}
          className={cn(chatToolCodeVariants())}
        >
          {text}
        </pre>
      )}
    </div>
  )
}

type ChatToolErrorProps = React.ComponentProps<"div"> & {
  errorText?: string
  label?: React.ReactNode
}

function ChatToolError({
  children,
  className,
  errorText,
  label,
  ...props
}: ChatToolErrorProps) {
  if (!errorText && !children) return null

  return (
    <div
      data-slot="chat-tool-error"
      className={cn("text-ui-caption-xs text-error-base", className)}
      {...props}
    >
      {label ? (
        <ChatToolSlotLabel slot="chat-tool-error-label">
          {label}
        </ChatToolSlotLabel>
      ) : null}
      {children ?? errorText}
    </div>
  )
}

type ChatToolDeniedProps = React.ComponentProps<"div"> & {
  reason?: string
  label?: React.ReactNode
}

function ChatToolDenied({
  children,
  className,
  label,
  reason,
  ...props
}: ChatToolDeniedProps) {
  if (!reason && !children) return null

  return (
    <div
      data-slot="chat-tool-denied"
      className={cn("text-ui-caption-xs text-body", className)}
      {...props}
    >
      {label ? (
        <ChatToolSlotLabel slot="chat-tool-denied-label">
          {label}
        </ChatToolSlotLabel>
      ) : null}
      {children ?? reason}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatTool.Approval
 * -----------------------------------------------------------------------------------------------*/

type ChatToolApprovalProps = React.ComponentProps<"div">

function ChatToolApproval({
  children,
  className,
  ...props
}: ChatToolApprovalProps) {
  const { state } = useChatTool()

  if (state !== "approval-requested") return null

  return (
    <div
      data-slot="chat-tool-approval"
      className={cn("border-light flex flex-col gap-2 border-t p-3", className)}
      {...props}
    >
      {children}
    </div>
  )
}

type ChatToolApprovalActionsProps = React.ComponentProps<"div">

function ChatToolApprovalActions({
  children,
  className,
  ...props
}: ChatToolApprovalActionsProps) {
  return (
    <div
      data-slot="chat-tool-approval-actions"
      className={cn("flex items-center justify-end gap-2", className)}
      {...props}
    >
      {children}
    </div>
  )
}

type ChatToolApproveProps = React.ComponentProps<typeof Button>

function ChatToolApprove({ children, ...props }: ChatToolApproveProps) {
  return (
    <Button
      data-slot="chat-tool-approve"
      size="sm"
      variant="primary"
      {...props}
    >
      {children}
    </Button>
  )
}

type ChatToolRejectProps = React.ComponentProps<typeof Button>

function ChatToolReject({ children, ...props }: ChatToolRejectProps) {
  return (
    <Button
      data-slot="chat-tool-reject"
      size="sm"
      variant="neutral-light"
      appearance="outline"
      {...props}
    >
      {children}
    </Button>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatTool.Meta
 * -----------------------------------------------------------------------------------------------*/

type ChatToolMetaProps = React.ComponentProps<"div"> & {
  toolCallId?: string
}

function ChatToolMeta({
  children,
  className,
  toolCallId,
  ...props
}: ChatToolMetaProps) {
  if (!toolCallId && !children) return null

  return (
    <div
      data-slot="chat-tool-meta"
      className={cn(
        "border-light text-body text-ui-caption-xs font-numeric border-t pt-2 break-all",
        className
      )}
      {...props}
    >
      {children ?? toolCallId}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatToolGroup
 * -----------------------------------------------------------------------------------------------*/

type ChatToolGroupProps = React.ComponentProps<
  typeof CollapsiblePrimitive.Root
> & {
  active?: boolean
}

function ChatToolGroupRoot({
  active = false,
  children,
  className,
  ...props
}: ChatToolGroupProps) {
  const context = React.useMemo<ChatToolGroupContextValue>(
    () => ({ active }),
    [active]
  )

  return (
    <ChatToolGroupContext.Provider value={context}>
      <CollapsiblePrimitive.Root
        data-slot="chat-tool-group"
        data-active={active ? "true" : "false"}
        className={cn(chatToolGroupVariants(), className)}
        {...props}
      >
        {children}
      </CollapsiblePrimitive.Root>
    </ChatToolGroupContext.Provider>
  )
}

type ChatToolGroupTriggerProps = Omit<
  React.ComponentProps<typeof CollapsiblePrimitive.Trigger>,
  "asChild"
>

function ChatToolGroupTrigger({
  children,
  className,
  ...props
}: ChatToolGroupTriggerProps) {
  const { active } = useChatToolGroup()

  return (
    <CollapsiblePrimitive.Trigger
      data-slot="chat-tool-group-trigger"
      className={cn(chatToolTriggerVariants(), className)}
      {...props}
    >
      <span
        data-slot="chat-tool-group-trigger-label"
        className="flex min-w-0 items-center gap-2"
      >
        <TextShimmer active={active} className="block min-w-0 truncate">
          {children}
        </TextShimmer>
      </span>
      <RiArrowDownSLine
        aria-hidden="true"
        data-slot="chat-tool-group-indicator"
        className="text-body size-3.5 shrink-0 transition-transform duration-200 group-data-[state=open]/chat-tool-trigger:rotate-180 motion-reduce:transition-none"
      />
    </CollapsiblePrimitive.Trigger>
  )
}

type ChatToolGroupContentProps = React.ComponentProps<
  typeof CollapsiblePrimitive.Content
>

function ChatToolGroupContent({
  children,
  className,
  ...props
}: ChatToolGroupContentProps) {
  return (
    <CollapsiblePrimitive.Content
      data-slot="chat-tool-group-content"
      className={cn(chatToolContentVariants(), className)}
      {...props}
    >
      <div
        data-slot="chat-tool-group-content-body"
        className="flex flex-col gap-2 p-2"
      >
        {children}
      </div>
    </CollapsiblePrimitive.Content>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Namespaces
 * -----------------------------------------------------------------------------------------------*/

const ChatTool = Object.assign(ChatToolRoot, {
  Approval: ChatToolApproval,
  ApprovalActions: ChatToolApprovalActions,
  Approve: ChatToolApprove,
  Args: ChatToolArgs,
  Content: ChatToolContent,
  Denied: ChatToolDenied,
  Error: ChatToolError,
  Meta: ChatToolMeta,
  Reject: ChatToolReject,
  Result: ChatToolResult,
  Root: ChatToolRoot,
  StatusIcon: ChatToolStatusIcon,
  Trigger: ChatToolTrigger,
})

const ChatToolGroup = Object.assign(ChatToolGroupRoot, {
  Content: ChatToolGroupContent,
  Root: ChatToolGroupRoot,
  Trigger: ChatToolGroupTrigger,
})

export {
  ChatTool,
  ChatToolApproval,
  ChatToolApprovalActions,
  ChatToolApprove,
  ChatToolArgs,
  ChatToolContent,
  ChatToolDenied,
  ChatToolError,
  ChatToolGroup,
  ChatToolGroupContent,
  ChatToolGroupRoot,
  ChatToolGroupTrigger,
  ChatToolMeta,
  ChatToolReject,
  ChatToolResult,
  ChatToolRoot,
  ChatToolStatusIcon,
  ChatToolTrigger,
  chatToolCodeVariants,
  chatToolContentVariants,
  chatToolGroupVariants,
  chatToolTriggerVariants,
  chatToolVariants,
}
export type {
  ChatToolApprovalActionsProps,
  ChatToolApprovalProps,
  ChatToolApproveProps,
  ChatToolArgsProps,
  ChatToolContentProps,
  ChatToolDeniedProps,
  ChatToolErrorProps,
  ChatToolGroupContentProps,
  ChatToolGroupProps,
  ChatToolGroupTriggerProps,
  ChatToolMetaProps,
  ChatToolProps,
  ChatToolRejectProps,
  ChatToolResultProps,
  ChatToolState,
  ChatToolStatusIconProps,
  ChatToolTriggerProps,
}
