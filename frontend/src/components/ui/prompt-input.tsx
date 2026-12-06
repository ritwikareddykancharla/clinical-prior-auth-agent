import * as React from "react"
import {
  RiArrowUpLine,
  RiErrorWarningLine,
  RiStopFill,
} from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

// ─── Types ────────────────────────────────────────────────────────────────────

type PromptInputStatus = "ready" | "submitted" | "streaming" | "error"
type PromptInputSize = "xs" | "sm" | "md"
type PromptInputVariant = "primary" | "secondary"
type PromptInputLayout = "stacked" | "compact" | "inline"

// `layout` is what the consumer asks for, `mode` what the shell renders once
// the compact/inline expansion state is folded in.
type PromptInputMode =
  | "stacked"
  | "inline"
  | "inlineExpanded"
  | "compactCollapsed"
  | "compactExpanded"

type PromptInputControlSize = "md" | "lg"

// ─── Context ──────────────────────────────────────────────────────────────────

// Kept apart from the value so parts that never read the text do not re-render
// on every keystroke.
type PromptInputContextValue = {
  setValue: (value: string) => void
  submit: () => void
  stop?: () => void
  retry?: () => void
  status: PromptInputStatus
  isRunning: boolean
  isDisabled: boolean
  effectiveDisabled: boolean
  lockInputOnRun: boolean
  allowSubmitWhileRunning: boolean
  allowEmptySubmit: boolean
  maxHeight: number | string
  size: PromptInputSize
  variant: PromptInputVariant
  layout: PromptInputLayout
  mode: PromptInputMode
  isExpanded: boolean
  setExpanded: (expanded: boolean) => void
  hasAttachments: boolean
  setHasAttachments: (hasAttachments: boolean) => void
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  // Shared with `PromptInputTokens.Input` so the shell can focus either field.
  tokenInputRef: React.RefObject<HTMLElement | null>
}

type PromptInputValueContextValue = {
  value: string
  hasContent: boolean
  canSubmit: boolean
}

const PromptInputContext = React.createContext<PromptInputContextValue | null>(
  null
)

const PromptInputValueContext =
  React.createContext<PromptInputValueContextValue | null>(null)

function usePromptInput() {
  const context = React.useContext(PromptInputContext)

  if (!context) {
    throw new Error(
      "PromptInput subcomponents must be used within <PromptInput>"
    )
  }

  return context
}

// Subscribes to the prompt text, so it re-renders on every keystroke.
function usePromptInputValue() {
  const context = React.useContext(PromptInputValueContext)

  if (!context) {
    throw new Error(
      "PromptInput subcomponents must be used within <PromptInput>"
    )
  }

  return context
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect

// Mirrors the shell's `min-h-12`.
const ROW_HEIGHT = 48

function isRunningStatus(status: PromptInputStatus) {
  return status === "submitted" || status === "streaming"
}

function resolveMode(
  layout: PromptInputLayout,
  isExpanded: boolean,
  hasAttachments: boolean
): PromptInputMode {
  const expanded = isExpanded || hasAttachments

  if (layout === "inline") return expanded ? "inlineExpanded" : "inline"
  if (layout === "compact")
    return expanded ? "compactExpanded" : "compactCollapsed"

  return "stacked"
}

function toCssLength(value: number | string) {
  return typeof value === "number" ? `${value}px` : value
}

function readPx(value: string) {
  const parsed = Number.parseFloat(value)

  return Number.isFinite(parsed) ? parsed : 0
}

function getLineHeight(el: HTMLElement) {
  const styles = getComputedStyle(el)
  const lineHeight = Number.parseFloat(styles.lineHeight)

  if (Number.isFinite(lineHeight) && lineHeight > 0) return lineHeight

  const fontSize = Number.parseFloat(styles.fontSize)

  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize * 1.2 : 20
}

function getVerticalPadding(el: HTMLElement) {
  const styles = getComputedStyle(el)

  return readPx(styles.paddingTop) + readPx(styles.paddingBottom)
}

// The height/min-height/max-height reset is required: `scrollHeight` never
// shrinks below the element's own box otherwise.
function measureNaturalHeight(el: HTMLTextAreaElement) {
  const { height, minHeight, maxHeight } = el.style

  el.style.height = "0px"
  el.style.minHeight = "0px"
  el.style.maxHeight = "none"

  const natural = el.scrollHeight

  el.style.height = height
  el.style.minHeight = minHeight
  el.style.maxHeight = maxHeight

  return natural
}

function hasWrapped(el: HTMLTextAreaElement) {
  if (el.value.includes("\n")) return true
  if (el.clientWidth === 0) return false

  const content = Math.max(0, measureNaturalHeight(el) - getVerticalPadding(el))

  return content > getLineHeight(el) * 1.5
}

function getPromptInputControlSize(
  layout: PromptInputLayout,
  size: PromptInputSize
): PromptInputControlSize {
  if (layout === "stacked" && size === "md") return "lg"

  return "md"
}

// ─── Variants ─────────────────────────────────────────────────────────────────

const SHELL_ROW = "flex min-h-12 flex-row flex-wrap items-center"
const SHELL_STACK = "flex flex-col"

const promptInputShellVariants = cva(
  [
    // base: `outline-transparent` reserves the focus ring, so focus never shifts layout
    "relative w-full overflow-hidden border border-weak outline-4 outline-transparent",
    // transition
    "transition-[background-color,border-color,border-radius,box-shadow,min-height,outline-color] duration-150 ease-out motion-reduce:transition-none",
    // dragging (set by a dropzone wrapper)
    "data-[state=dragging]:border-dotted data-[state=dragging]:border-primary-base data-[state=dragging]:bg-primary-weak",
  ],
  {
    variants: {
      variant: {
        primary: [
          // base
          "bg-static",
          // hover
          "hover:border-medium",
          // focus-within: the field is `outline-hidden`, so the shell shows the focus
          "focus-within:border-heavy focus-within:outline-light",
        ],
        secondary: [
          // base
          "bg-weakest",
          // hover
          "hover:bg-weak",
          // focus-within: see `primary`
          "focus-within:bg-weakest focus-within:border-heavy focus-within:outline-light",
        ],
      },
      mode: {
        stacked: [SHELL_STACK, "rounded-component-2xl"],
        inline: [SHELL_ROW, "rounded-component-3xl"],
        inlineExpanded: [SHELL_ROW, "rounded-component-2xl"],
        compactCollapsed: [SHELL_ROW, "rounded-component-3xl"],
        compactExpanded: [SHELL_STACK, "min-h-28 rounded-component-2xl"],
      },
      disabled: {
        true: "cursor-not-allowed",
        false: "cursor-text",
      },
    },
    defaultVariants: {
      variant: "primary",
      mode: "stacked",
      disabled: false,
    },
  }
)

const promptInputContentVariants = cva("", {
  variants: {
    mode: {
      stacked: "flex min-h-0 flex-1 flex-col gap-1",
      inline: "contents",
      inlineExpanded: "contents",
      compactCollapsed: "contents",
      compactExpanded: "flex min-h-0 flex-1 flex-col gap-1",
    },
  },
  defaultVariants: {
    mode: "stacked",
  },
})

const ATTACHMENTS_ROW = "order-1 w-full"

const promptInputAttachmentsVariants = cva(
  [
    // base
    "peer flex flex-wrap gap-2 px-3 pt-3 pb-1 empty:hidden",
  ],
  {
    variants: {
      mode: {
        stacked: "",
        inline: ATTACHMENTS_ROW,
        inlineExpanded: ATTACHMENTS_ROW,
        compactCollapsed: ATTACHMENTS_ROW,
        compactExpanded: "",
      },
    },
    defaultVariants: {
      mode: "stacked",
    },
  }
)

const FIELD_ROW = "order-3 min-w-0 flex-1 min-h-12 px-2"
// scrollbar
const FIELD_SCROLLBAR =
  "[scrollbar-color:var(--color-medium)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:size-3 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-medium [&::-webkit-scrollbar-thumb]:bg-clip-content"
const FIELD_INLINE = [FIELD_ROW, "self-start overflow-y-auto", FIELD_SCROLLBAR]
const FIELD_STACK = `overflow-y-auto px-3 pt-3 pb-0 ${FIELD_SCROLLBAR}`
const ROW_MODES: PromptInputMode[] = [
  "inline",
  "inlineExpanded",
  "compactCollapsed",
]

const promptInputTextAreaVariants = cva(
  [
    // base
    "w-full resize-none border-0 bg-transparent font-medium text-strongest outline-hidden",
    // placeholder
    "placeholder:text-placeholder",
    // disabled
    "disabled:cursor-not-allowed disabled:text-disabled",
    // tighten the gap when an attachment row sits above the field
    "peer-[:not(:empty)]:pt-1",
  ],
  {
    variants: {
      mode: {
        stacked: [FIELD_STACK, "max-h-(--prompt-input-max-height)"],
        inline: FIELD_INLINE,
        inlineExpanded: FIELD_INLINE,
        compactCollapsed: [FIELD_ROW, "self-center overflow-hidden max-h-12"],
        compactExpanded: [FIELD_STACK, "mb-12 min-h-18"],
      },
      size: {
        xs: "text-ui-control-md",
        sm: "text-ui-control-lg",
        md: "text-ui-control-xl",
      },
    },
    compoundVariants: [
      // center one line of text inside the 48px row
      { mode: ROW_MODES, size: "xs", className: "py-3.5" },
      { mode: ROW_MODES, size: ["sm", "md"], className: "py-3" },
      // only the stacked composer reserves room for the absolute toolbar
      { mode: "stacked", size: "xs", className: "mb-12 min-h-12" },
      { mode: "stacked", size: "sm", className: "mb-14 min-h-14" },
      { mode: "stacked", size: "md", className: "mb-14 min-h-18" },
    ],
    defaultVariants: {
      mode: "stacked",
      size: "sm",
    },
  }
)

const TOOLBAR_FLOATING =
  "absolute inset-x-3 bottom-3 flex cursor-default items-center justify-between gap-2"

const promptInputToolbarVariants = cva("", {
  variants: {
    mode: {
      stacked: TOOLBAR_FLOATING,
      inline: "contents",
      inlineExpanded: "contents",
      compactCollapsed: "contents",
      compactExpanded: TOOLBAR_FLOATING,
    },
  },
  defaultVariants: {
    mode: "stacked",
  },
})

const promptInputToolbarStartVariants = cva(
  [
    // base
    "flex shrink-0 items-center gap-2",
  ],
  {
    variants: {
      mode: {
        stacked: "",
        inline: "order-2 mt-2 h-8 self-start ps-2",
        inlineExpanded: "order-2 mt-2 h-8 self-start ps-2",
        compactCollapsed: "order-2 h-8 self-center ps-2",
        compactExpanded: "",
      },
    },
    defaultVariants: {
      mode: "stacked",
    },
  }
)

const promptInputToolbarEndVariants = cva(
  [
    // base
    "flex shrink-0 items-center gap-2",
  ],
  {
    variants: {
      mode: {
        stacked: "ms-auto",
        inline: "order-4 mt-2 h-8 self-start pe-2",
        inlineExpanded: "order-4 mt-2 h-8 self-start pe-2",
        compactCollapsed: "order-4 h-8 self-center pe-2",
        compactExpanded: "ms-auto",
      },
    },
    defaultVariants: {
      mode: "stacked",
    },
  }
)

// ─── Root ─────────────────────────────────────────────────────────────────────

const DEFAULT_STATUS_LABELS: Record<PromptInputStatus, string> = {
  ready: "",
  submitted: "Sending message",
  streaming: "Generating response",
  error: "Response failed",
}

type PromptInputProps = Omit<
  React.ComponentProps<"div">,
  "onSubmit" | "defaultValue"
> & {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  onSubmit?: () => void
  onStop?: () => void
  onRetry?: () => void
  status?: PromptInputStatus
  statusLabels?: Partial<Record<PromptInputStatus, string>>
  isDisabled?: boolean
  lockInputOnRun?: boolean
  allowSubmitWhileRunning?: boolean
  allowEmptySubmit?: boolean
  maxHeight?: number | string
  size?: PromptInputSize
  variant?: PromptInputVariant
  layout?: PromptInputLayout
}

function PromptInputRoot({
  className,
  style,
  children,
  value,
  defaultValue = "",
  onValueChange,
  onSubmit,
  onStop,
  onRetry,
  status = "ready",
  statusLabels,
  isDisabled = false,
  lockInputOnRun = true,
  allowSubmitWhileRunning = false,
  allowEmptySubmit = false,
  maxHeight = 240,
  size = "sm",
  variant = "primary",
  layout = "stacked",
  ...props
}: PromptInputProps) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue)
  const [isExpanded, setIsExpanded] = React.useState(false)
  const [hasAttachments, setHasAttachmentsState] = React.useState(false)

  const textareaRef = React.useRef<HTMLTextAreaElement>(null)
  const tokenInputRef = React.useRef<HTMLElement>(null)

  const resolvedValue = value ?? uncontrolledValue
  const isRunning = isRunningStatus(status)
  const effectiveDisabled = isDisabled || (lockInputOnRun && isRunning)
  const mode = resolveMode(layout, isExpanded, hasAttachments)
  const hasContent =
    allowEmptySubmit || resolvedValue.trim().length > 0 || hasAttachments
  const canSubmit =
    !isDisabled && hasContent && (!isRunning || allowSubmitWhileRunning)
  const statusLabel = { ...DEFAULT_STATUS_LABELS, ...statusLabels }[status]

  // Handlers read the latest props through a ref, so they keep one identity
  // even when the consumer passes inline arrows.
  const latest = React.useRef({
    isControlled: value !== undefined,
    onValueChange,
    onSubmit,
    onStop,
    onRetry,
    canSubmit,
  })

  useIsomorphicLayoutEffect(() => {
    latest.current = {
      isControlled: value !== undefined,
      onValueChange,
      onSubmit,
      onStop,
      onRetry,
      canSubmit,
    }
  })

  const setValue = React.useCallback((next: string) => {
    if (!latest.current.isControlled) setUncontrolledValue(next)
    latest.current.onValueChange?.(next)
  }, [])

  const submit = React.useCallback(() => {
    if (latest.current.canSubmit) latest.current.onSubmit?.()
  }, [])

  const stopHandler = React.useCallback(() => {
    latest.current.onStop?.()
  }, [])

  const stop = onStop ? stopHandler : undefined

  const retryHandler = React.useCallback(() => {
    latest.current.onRetry?.()
  }, [])

  const retry = onRetry ? retryHandler : undefined

  const setExpanded = React.useCallback((next: boolean) => {
    setIsExpanded((current) => (current === next ? current : next))
  }, [])

  const setHasAttachments = React.useCallback((next: boolean) => {
    setHasAttachmentsState((current) => (current === next ? current : next))
  }, [])

  const context = React.useMemo<PromptInputContextValue>(
    () => ({
      setValue,
      submit,
      stop,
      retry,
      status,
      isRunning,
      isDisabled,
      effectiveDisabled,
      lockInputOnRun,
      allowSubmitWhileRunning,
      allowEmptySubmit,
      maxHeight,
      size,
      variant,
      layout,
      mode,
      isExpanded,
      setExpanded,
      hasAttachments,
      setHasAttachments,
      textareaRef,
      tokenInputRef,
    }),
    [
      setValue,
      submit,
      stop,
      retry,
      status,
      isRunning,
      isDisabled,
      effectiveDisabled,
      lockInputOnRun,
      allowSubmitWhileRunning,
      allowEmptySubmit,
      maxHeight,
      size,
      variant,
      layout,
      mode,
      isExpanded,
      setExpanded,
      hasAttachments,
      setHasAttachments,
    ]
  )

  const valueContext = React.useMemo<PromptInputValueContextValue>(
    () => ({ value: resolvedValue, hasContent, canSubmit }),
    [resolvedValue, hasContent, canSubmit]
  )

  return (
    <PromptInputContext.Provider value={context}>
      <PromptInputValueContext.Provider value={valueContext}>
        <div
          data-slot="prompt-input"
          data-layout={layout}
          data-size={size}
          data-variant={variant}
          data-status={status}
          data-disabled={isDisabled || undefined}
          data-expanded={(layout !== "stacked" && isExpanded) || undefined}
          className={cn("relative w-full", className)}
          style={
            {
              "--prompt-input-max-height": toCssLength(maxHeight),
              ...style,
            } as React.CSSProperties
          }
          {...props}
        >
          {children}
          <span
            data-slot="prompt-input-status"
            role="status"
            className="sr-only"
          >
            {statusLabel}
          </span>
        </div>
      </PromptInputValueContext.Provider>
    </PromptInputContext.Provider>
  )
}

// ─── Shell ────────────────────────────────────────────────────────────────────

// Clicking dead space inside the shell focuses the prompt field.
const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, [contenteditable], [role="button"], [data-slot="prompt-input-toolbar"], [data-slot="prompt-input-queue"], [data-slot="chat-attachment-remove"]'

type PromptInputShellProps = React.ComponentProps<"div">

function PromptInputShell({
  className,
  onClick,
  ...props
}: PromptInputShellProps) {
  const { isDisabled, variant, mode, textareaRef, tokenInputRef } =
    usePromptInput()

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    onClick?.(event)

    if (isDisabled) return
    if ((event.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) return
    ;(textareaRef.current ?? tokenInputRef.current)?.focus()
  }

  return (
    <div
      data-slot="prompt-input-shell"
      data-mode={mode}
      className={cn(
        promptInputShellVariants({ variant, mode, disabled: isDisabled }),
        className
      )}
      onClick={handleClick}
      {...props}
    />
  )
}

// ─── Content ──────────────────────────────────────────────────────────────────

type PromptInputContentProps = React.ComponentProps<"div">

function PromptInputContent({ className, ...props }: PromptInputContentProps) {
  const { mode } = usePromptInput()

  return (
    <div
      data-slot="prompt-input-content"
      className={cn(promptInputContentVariants({ mode }), className)}
      {...props}
    />
  )
}

// ─── Attachments ──────────────────────────────────────────────────────────────

type PromptInputAttachmentsProps = React.ComponentProps<"div">

function PromptInputAttachments({
  className,
  ...props
}: PromptInputAttachmentsProps) {
  const { mode, setHasAttachments } = usePromptInput()
  const ref = React.useRef<HTMLDivElement>(null)

  // Runs on every render on purpose: previews come from the consumer, so the
  // only reliable signal is what actually landed in the DOM.
  useIsomorphicLayoutEffect(() => {
    setHasAttachments((ref.current?.childElementCount ?? 0) > 0)
  })

  useIsomorphicLayoutEffect(() => {
    return () => setHasAttachments(false)
  }, [setHasAttachments])

  return (
    <div
      ref={ref}
      data-slot="prompt-input-attachments"
      className={cn(promptInputAttachmentsVariants({ mode }), className)}
      {...props}
    />
  )
}

// ─── TextArea ─────────────────────────────────────────────────────────────────

type PromptInputTextAreaProps = React.ComponentProps<"textarea"> & {
  disableAutosize?: boolean
}

function PromptInputTextArea({
  className,
  disableAutosize = false,
  onKeyDown,
  onChange,
  ...props
}: PromptInputTextAreaProps) {
  const {
    setValue,
    submit,
    effectiveDisabled,
    maxHeight,
    size,
    layout,
    mode,
    isExpanded,
    setExpanded,
    hasAttachments,
    textareaRef,
  } = usePromptInput()
  const { value } = usePromptInputValue()

  const autosize = React.useCallback(
    (el: HTMLTextAreaElement | null) => {
      if (!el || disableAutosize) return

      if (layout !== "stacked") {
        const hasText = el.value.length > 0

        if (!isExpanded && (hasAttachments || (hasText && hasWrapped(el)))) {
          setExpanded(true)
          return
        }

        if (isExpanded && !hasText && !hasAttachments) {
          setExpanded(false)
          return
        }

        if (!isExpanded && !hasAttachments) {
          el.style.height = `${Math.max(
            ROW_HEIGHT,
            getLineHeight(el) + getVerticalPadding(el)
          )}px`
          return
        }
      }

      el.style.height = "auto"
      el.style.height =
        typeof maxHeight === "number"
          ? `${Math.min(el.scrollHeight, maxHeight)}px`
          : `min(${el.scrollHeight}px, ${maxHeight})`
    },
    [
      disableAutosize,
      layout,
      isExpanded,
      hasAttachments,
      setExpanded,
      maxHeight,
    ]
  )

  useIsomorphicLayoutEffect(() => {
    autosize(textareaRef.current)
  }, [autosize, textareaRef, value, size])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    onKeyDown?.(event)

    if (event.defaultPrevented) return
    if (event.key !== "Enter" || event.shiftKey) return
    // Enter that confirms an IME composition must not send the message.
    // Safari reports it with `isComposing` false but keyCode 229.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return

    event.preventDefault()
    submit()
  }

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    setValue(event.target.value)
    autosize(event.target)
    onChange?.(event)
  }

  return (
    <textarea
      ref={textareaRef}
      data-slot="prompt-input-textarea"
      aria-label="Message"
      placeholder="What do you want to know?"
      rows={1}
      className={cn(promptInputTextAreaVariants({ mode, size }), className)}
      disabled={effectiveDisabled}
      value={value}
      onKeyDown={handleKeyDown}
      onChange={handleChange}
      {...props}
    />
  )
}

// ─── Toolbar ──────────────────────────────────────────────────────────────────

type PromptInputToolbarProps = React.ComponentProps<"div">

function PromptInputToolbar({ className, ...props }: PromptInputToolbarProps) {
  const { mode } = usePromptInput()

  return (
    <div
      data-slot="prompt-input-toolbar"
      className={cn(promptInputToolbarVariants({ mode }), className)}
      {...props}
    />
  )
}

type PromptInputToolbarStartProps = React.ComponentProps<"div">

function PromptInputToolbarStart({
  className,
  ...props
}: PromptInputToolbarStartProps) {
  const { mode } = usePromptInput()

  return (
    <div
      data-slot="prompt-input-toolbar-start"
      className={cn(promptInputToolbarStartVariants({ mode }), className)}
      {...props}
    />
  )
}

type PromptInputToolbarEndProps = React.ComponentProps<"div">

function PromptInputToolbarEnd({
  className,
  ...props
}: PromptInputToolbarEndProps) {
  const { mode } = usePromptInput()

  return (
    <div
      data-slot="prompt-input-toolbar-end"
      className={cn(promptInputToolbarEndVariants({ mode }), className)}
      {...props}
    />
  )
}

// ─── Action ───────────────────────────────────────────────────────────────────

type PromptInputActionProps = React.ComponentProps<typeof Button> & {
  tooltip?: React.ReactNode
}

function PromptInputAction({
  tooltip,
  variant = "neutral-light",
  appearance = "ghost",
  size,
  disabled,
  ...props
}: PromptInputActionProps) {
  const { effectiveDisabled, layout, size: composerSize } = usePromptInput()

  const button = (
    <Button
      data-slot="prompt-input-action"
      iconOnly
      variant={variant}
      appearance={appearance}
      size={size ?? getPromptInputControlSize(layout, composerSize)}
      disabled={disabled || effectiveDisabled}
      {...props}
    />
  )

  if (!tooltip) return button

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  )
}

// ─── Send ─────────────────────────────────────────────────────────────────────

function PromptInputSendIcon({
  status,
  size,
}: {
  status: PromptInputStatus
  size: React.ComponentProps<typeof Button>["size"]
}) {
  // Button's `loading` sets `pointer-events-none`, which would swallow the stop click.
  if (status === "submitted") {
    return (
      <Spinner variant="inverse-static" size={size === "sm" ? "sm" : "md"} />
    )
  }

  if (status === "streaming") return <RiStopFill aria-hidden />
  if (status === "error") return <RiErrorWarningLine aria-hidden />

  return <RiArrowUpLine aria-hidden />
}

type PromptInputSendProps = React.ComponentProps<typeof Button> & {
  status?: PromptInputStatus
  onStop?: () => void
  onRetry?: () => void
  sendLabel?: string
  stopLabel?: string
  retryLabel?: string
}

function PromptInputSend({
  className,
  children,
  status: statusProp,
  onStop: onStopProp,
  onRetry: onRetryProp,
  sendLabel = "Send message",
  stopLabel = "Stop generating",
  retryLabel = "Retry",
  variant,
  size,
  disabled,
  onClick,
  ...props
}: PromptInputSendProps) {
  const {
    submit,
    stop,
    retry,
    status: contextStatus,
    isDisabled,
    allowSubmitWhileRunning,
    layout,
    size: composerSize,
  } = usePromptInput()
  const { hasContent } = usePromptInputValue()

  const status = statusProp ?? contextStatus
  const controlSize = size ?? getPromptInputControlSize(layout, composerSize)
  const stopHandler = onStopProp ?? stop
  const retryHandler = onRetryProp ?? retry
  const running = isRunningStatus(status)

  const submitsWhileRunning = running && allowSubmitWhileRunning && hasContent
  const isStopAction = running && !!stopHandler && !submitsWhileRunning
  const isRetryAction = !running && status === "error" && !!retryHandler
  const canSend = hasContent && (!running || allowSubmitWhileRunning)
  const isButtonDisabled =
    !!disabled || isDisabled || !(isStopAction || isRetryAction || canSend)

  const label = isStopAction
    ? stopLabel
    : status === "error"
      ? retryLabel
      : sendLabel

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event)

    if (event.defaultPrevented) return
    if (isStopAction) stopHandler?.()
    else if (isRetryAction) retryHandler?.()
    else submit()
  }

  return (
    <Button
      data-slot="prompt-input-send"
      data-status={status}
      iconOnly
      aria-label={label}
      variant={variant ?? (status === "error" ? "danger" : "primary")}
      size={controlSize}
      className={cn("shrink-0", className)}
      disabled={isButtonDisabled}
      onClick={handleClick}
      {...props}
    >
      {children ?? (
        <PromptInputSendIcon
          status={submitsWhileRunning ? "ready" : status}
          size={controlSize}
        />
      )}
    </Button>
  )
}

// ─── Footer ───────────────────────────────────────────────────────────────────

type PromptInputFooterProps = React.ComponentProps<"p">

function PromptInputFooter({ className, ...props }: PromptInputFooterProps) {
  return (
    <p
      data-slot="prompt-input-footer"
      className={cn("text-paragraph-xs text-body mt-1 text-center", className)}
      {...props}
    />
  )
}

// ─── Namespace ────────────────────────────────────────────────────────────────

const PromptInput = Object.assign(PromptInputRoot, {
  Action: PromptInputAction,
  Attachments: PromptInputAttachments,
  Content: PromptInputContent,
  Footer: PromptInputFooter,
  Send: PromptInputSend,
  Shell: PromptInputShell,
  TextArea: PromptInputTextArea,
  Toolbar: PromptInputToolbar,
  ToolbarEnd: PromptInputToolbarEnd,
  ToolbarStart: PromptInputToolbarStart,
})

export {
  getPromptInputControlSize,
  PromptInput,
  PromptInputAction,
  PromptInputAttachments,
  promptInputAttachmentsVariants,
  PromptInputContent,
  promptInputContentVariants,
  PromptInputFooter,
  PromptInputRoot,
  PromptInputSend,
  PromptInputShell,
  promptInputShellVariants,
  PromptInputTextArea,
  promptInputTextAreaVariants,
  PromptInputToolbar,
  PromptInputToolbarEnd,
  promptInputToolbarEndVariants,
  PromptInputToolbarStart,
  promptInputToolbarStartVariants,
  promptInputToolbarVariants,
  usePromptInput,
  usePromptInputValue,
}

export type {
  PromptInputActionProps,
  PromptInputAttachmentsProps,
  PromptInputContentProps,
  PromptInputContextValue,
  PromptInputControlSize,
  PromptInputFooterProps,
  PromptInputLayout,
  PromptInputMode,
  PromptInputProps,
  PromptInputSendProps,
  PromptInputShellProps,
  PromptInputSize,
  PromptInputStatus,
  PromptInputTextAreaProps,
  PromptInputToolbarEndProps,
  PromptInputToolbarProps,
  PromptInputToolbarStartProps,
  PromptInputValueContextValue,
  PromptInputVariant,
}
