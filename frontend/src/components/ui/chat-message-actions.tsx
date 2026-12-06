import * as React from "react"
import {
  RiCheckLine,
  RiFileCopyLine,
  RiLoopLeftLine,
  RiMoreLine,
  RiThumbDownFill,
  RiThumbDownLine,
  RiThumbUpFill,
  RiThumbUpLine,
} from "@create-ui/assets/icons"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

const COPY_FEEDBACK_DURATION = 2000

const chatMessageActionsVariants = cva(
  [
    // base
    "flex items-start",
    // transition
    "transition-opacity duration-200 motion-reduce:transition-none",
  ],
  {
    variants: {
      reveal: {
        // Tailwind v4 gates `hover:` behind `@media (hover: hover)`, so touch
        // devices keep the dimmed row visible and reveal it on focus
        hover: [
          "opacity-75",
          // hover
          "hover:opacity-100 group-hover/chat-message:opacity-100",
          // focus-within
          "focus-within:opacity-100 group-focus-within/chat-message:opacity-100",
          // open menu
          "has-[[aria-expanded=true]]:opacity-100",
        ],
        always: "opacity-100",
      },
    },
    defaultVariants: {
      reveal: "hover",
    },
  }
)

type ChatMessageActionsProps = React.ComponentProps<"div"> &
  VariantProps<typeof chatMessageActionsVariants>

function ChatMessageActionsRoot({
  className,
  reveal = "hover",
  role = "group",
  "aria-label": ariaLabel = "Message actions",
  ...props
}: ChatMessageActionsProps) {
  return (
    <div
      role={role}
      aria-label={ariaLabel}
      data-slot="chat-message-actions"
      data-reveal={reveal}
      className={cn(chatMessageActionsVariants({ reveal }), className)}
      {...props}
    />
  )
}

type ChatMessageActionSize = "sm" | "md" | "lg"

type ChatMessageActionProps = Omit<
  React.ComponentProps<typeof Button>,
  "aria-label" | "iconOnly" | "size"
> & {
  "aria-label": string
  size?: ChatMessageActionSize
  tooltip?: React.ReactNode
}

function ChatMessageAction({
  className,
  variant = "neutral-light",
  appearance = "ghost",
  size = "sm",
  tooltip,
  children,
  ...props
}: ChatMessageActionProps) {
  const button = (
    <Button
      data-slot="chat-message-action"
      iconOnly
      variant={variant}
      appearance={appearance}
      size={size}
      className={className}
      {...props}
    >
      {children}
    </Button>
  )

  if (!tooltip) {
    return button
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  )
}

type ChatMessageActionPresetProps = Omit<
  ChatMessageActionProps,
  "aria-label"
> & {
  "aria-label"?: string
}

function resolveIcon(icon: React.ReactNode, fallback: React.ReactNode) {
  return icon === null || icon === undefined || typeof icon === "boolean"
    ? fallback
    : icon
}

function ActionIconSwap({
  active,
  idle,
  activeIcon,
  state,
}: {
  active: boolean
  idle: React.ReactNode
  activeIcon: React.ReactNode
  state: string
}) {
  const layer =
    "col-start-1 row-start-1 inline-flex items-center justify-center motion-safe:transition-[opacity,scale,filter] motion-safe:duration-200 motion-safe:ease-out motion-reduce:transition-opacity motion-reduce:duration-100"
  const hidden = "opacity-0 motion-safe:scale-25 motion-safe:blur-xs"

  return (
    <span
      aria-hidden
      data-slot="chat-message-action-icon"
      data-state={state}
      className="inline-grid place-items-center"
    >
      <span className={cn(layer, active && hidden)}>{idle}</span>
      <span className={cn(layer, !active && hidden)}>{activeIcon}</span>
    </span>
  )
}

// ─── Copy ─────────────────────────────────────────────────────────────────────

type ChatMessageActionsCopyProps = Omit<
  ChatMessageActionPresetProps,
  "value" | "onCopy"
> & {
  value?: string | (() => string)
  copied?: boolean
  onCopy?: (text: string) => void
  onCopyError?: (error: unknown) => void
  copiedIcon?: React.ReactNode
  copiedLabel?: string
}

function ChatMessageActionsCopy({
  value,
  copied: copiedProp,
  onCopy,
  onCopyError,
  copiedIcon,
  copiedLabel = "Copied",
  "aria-label": ariaLabel = "Copy message",
  tooltip,
  onClick,
  children,
  ...props
}: ChatMessageActionsCopyProps) {
  const [internalCopied, setInternalCopied] = React.useState(false)
  const timeoutRef = React.useRef<number | null>(null)
  const mountedRef = React.useRef(true)

  const isControlled = copiedProp !== undefined
  const copied = copiedProp ?? internalCopied

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  async function copy() {
    let text: string
    try {
      text = typeof value === "function" ? value() : (value ?? "")
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API is not available")
      }
      await navigator.clipboard.writeText(text)
    } catch (error) {
      onCopyError?.(error)
      return
    }

    onCopy?.(text)

    if (isControlled || !mountedRef.current) return

    setInternalCopied(true)
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
    }
    timeoutRef.current = window.setTimeout(() => {
      setInternalCopied(false)
      timeoutRef.current = null
    }, COPY_FEEDBACK_DURATION)
  }

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    onClick?.(event)
    if (event.defaultPrevented || value === undefined) return
    void copy()
  }

  return (
    <>
      <ChatMessageAction
        data-action="copy"
        data-copied={copied || undefined}
        // Stable name; the status region below announces the copy instead.
        aria-label={ariaLabel}
        tooltip={tooltip && copied ? copiedLabel : tooltip}
        onClick={handleClick}
        {...props}
      >
        <ActionIconSwap
          active={copied}
          state={copied ? "copied" : "idle"}
          idle={resolveIcon(children, <RiFileCopyLine />)}
          activeIcon={resolveIcon(copiedIcon, <RiCheckLine />)}
        />
      </ChatMessageAction>
      <span
        role="status"
        data-slot="chat-message-action-status"
        className="sr-only"
      >
        {copied ? copiedLabel : ""}
      </span>
    </>
  )
}

// ─── Regenerate / Menu ────────────────────────────────────────────────────────

function ChatMessageActionsRegenerate({
  children,
  "aria-label": ariaLabel = "Regenerate response",
  ...props
}: ChatMessageActionPresetProps) {
  return (
    <ChatMessageAction
      data-action="regenerate"
      aria-label={ariaLabel}
      {...props}
    >
      {resolveIcon(children, <RiLoopLeftLine aria-hidden />)}
    </ChatMessageAction>
  )
}

function ChatMessageActionsMenu({
  children,
  "aria-label": ariaLabel = "More actions",
  ...props
}: ChatMessageActionPresetProps) {
  return (
    <ChatMessageAction data-action="menu" aria-label={ariaLabel} {...props}>
      {resolveIcon(children, <RiMoreLine aria-hidden />)}
    </ChatMessageAction>
  )
}

// ─── Feedback ─────────────────────────────────────────────────────────────────

type ChatMessageFeedbackValue = "up" | "down" | null

type ChatMessageActionsFeedbackContextValue = {
  value: ChatMessageFeedbackValue
  setValue: (value: ChatMessageFeedbackValue) => void
}

const ChatMessageActionsFeedbackContext =
  React.createContext<ChatMessageActionsFeedbackContextValue | null>(null)

type ChatMessageActionsFeedbackProps = Omit<
  React.ComponentProps<"div">,
  "defaultValue" | "onChange"
> & {
  value?: ChatMessageFeedbackValue
  defaultValue?: ChatMessageFeedbackValue
  onValueChange?: (value: ChatMessageFeedbackValue) => void
}

function ChatMessageActionsFeedback({
  value: valueProp,
  defaultValue = null,
  onValueChange,
  className,
  "aria-label": ariaLabel = "Rate this response",
  ...props
}: ChatMessageActionsFeedbackProps) {
  const [internalValue, setInternalValue] =
    React.useState<ChatMessageFeedbackValue>(defaultValue)
  const isControlled = valueProp !== undefined
  const value = isControlled ? valueProp : internalValue

  const context = React.useMemo<ChatMessageActionsFeedbackContextValue>(
    () => ({
      value,
      setValue: (next) => {
        if (!isControlled) setInternalValue(next)
        onValueChange?.(next)
      },
    }),
    [value, isControlled, onValueChange]
  )

  return (
    <ChatMessageActionsFeedbackContext.Provider value={context}>
      <div
        role="group"
        aria-label={ariaLabel}
        data-slot="chat-message-actions-feedback"
        data-value={value ?? "none"}
        className={cn("flex items-start", className)}
        {...props}
      />
    </ChatMessageActionsFeedbackContext.Provider>
  )
}

type ChatMessageActionsThumbProps = ChatMessageActionPresetProps & {
  // `pressed` is ignored inside `ChatMessageActions.Feedback`, which owns it
  pressed?: boolean
  defaultPressed?: boolean
  onPressedChange?: (pressed: boolean) => void
  pressedIcon?: React.ReactNode
}

function FeedbackToggle({
  direction,
  defaultLabel,
  idleIcon,
  filledIcon,
  pressed: pressedProp,
  defaultPressed = false,
  onPressedChange,
  pressedIcon,
  "aria-label": ariaLabel = defaultLabel,
  className,
  onClick,
  children,
  ...props
}: ChatMessageActionsThumbProps & {
  direction: "up" | "down"
  defaultLabel: string
  idleIcon: React.ReactNode
  filledIcon: React.ReactNode
}) {
  const group = React.useContext(ChatMessageActionsFeedbackContext)
  const [internalPressed, setInternalPressed] = React.useState(defaultPressed)
  const pressed = group
    ? group.value === direction
    : (pressedProp ?? internalPressed)

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    onClick?.(event)
    if (event.defaultPrevented) return
    const next = !pressed
    if (group) {
      group.setValue(next ? direction : null)
    } else if (pressedProp === undefined) {
      setInternalPressed(next)
    }
    onPressedChange?.(next)
  }

  return (
    <ChatMessageAction
      data-action={`thumbs-${direction}`}
      data-pressed={pressed || undefined}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      className={cn("aria-pressed:text-strongest", className)}
      onClick={handleClick}
      {...props}
    >
      <ActionIconSwap
        active={pressed}
        state={pressed ? "on" : "off"}
        idle={resolveIcon(children, idleIcon)}
        activeIcon={resolveIcon(pressedIcon, filledIcon)}
      />
    </ChatMessageAction>
  )
}

function ChatMessageActionsThumbsUp(props: ChatMessageActionsThumbProps) {
  return (
    <FeedbackToggle
      direction="up"
      defaultLabel="Good response"
      idleIcon={<RiThumbUpLine />}
      filledIcon={<RiThumbUpFill />}
      {...props}
    />
  )
}

function ChatMessageActionsThumbsDown(props: ChatMessageActionsThumbProps) {
  return (
    <FeedbackToggle
      direction="down"
      defaultLabel="Bad response"
      idleIcon={<RiThumbDownLine />}
      filledIcon={<RiThumbDownFill />}
      {...props}
    />
  )
}

// ─── Namespace ────────────────────────────────────────────────────────────────

const ChatMessageActions = Object.assign(ChatMessageActionsRoot, {
  Root: ChatMessageActionsRoot,
  Action: ChatMessageAction,
  Copy: ChatMessageActionsCopy,
  Regenerate: ChatMessageActionsRegenerate,
  Feedback: ChatMessageActionsFeedback,
  ThumbsUp: ChatMessageActionsThumbsUp,
  ThumbsDown: ChatMessageActionsThumbsDown,
  Menu: ChatMessageActionsMenu,
})

export {
  ChatMessageAction,
  ChatMessageActions,
  ChatMessageActionsCopy,
  ChatMessageActionsFeedback,
  ChatMessageActionsMenu,
  ChatMessageActionsRegenerate,
  ChatMessageActionsRoot,
  ChatMessageActionsThumbsDown,
  ChatMessageActionsThumbsUp,
  chatMessageActionsVariants,
}
export type {
  ChatMessageActionPresetProps,
  ChatMessageActionProps,
  ChatMessageActionSize,
  ChatMessageActionsCopyProps,
  ChatMessageActionsFeedbackProps,
  ChatMessageActionsProps,
  ChatMessageActionsThumbProps,
  ChatMessageFeedbackValue,
}
