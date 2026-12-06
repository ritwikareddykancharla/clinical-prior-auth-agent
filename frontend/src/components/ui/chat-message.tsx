import * as React from "react"
import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"
import {
  Avatar,
  AvatarImage,
  AvatarText,
  type AvatarSize,
} from "@/components/ui/avatar"

// ─── Context ──────────────────────────────────────────────────────────────────

type ChatMessageRole = "assistant" | "user"

type ChatMessageContextValue = {
  role: ChatMessageRole
}

const ChatMessageContext = React.createContext<ChatMessageContextValue | null>(
  null
)

function useChatMessageContext() {
  return React.useContext(ChatMessageContext)
}

const ROLE_CONTEXT: Record<ChatMessageRole, ChatMessageContextValue> = {
  assistant: { role: "assistant" },
  user: { role: "user" },
}

const DEFAULT_LABEL: Record<ChatMessageRole, string> = {
  assistant: "Assistant message",
  user: "Your message",
}

// ─── Variants ─────────────────────────────────────────────────────────────────

const chatMessageVariants = cva(
  [
    // base: `group/chat-message` is the marker ChatMessageActions reveals on
    "group/chat-message flex w-full",
  ],
  {
    variants: {
      from: {
        assistant: "flex-row items-start gap-3",
        user: "flex-col items-end gap-2",
      },
    },
    defaultVariants: {
      from: "assistant",
    },
  }
)

const chatMessageContentVariants = cva([
  // base
  "text-paragraph-sm text-strongest min-w-0",
  "wrap-break-word",
])

// mirrors the avatar footprint so the body column stays aligned when hidden
const AVATAR_SPACER_SIZE: Record<AvatarSize, string> = {
  "2xs": "size-5",
  xs: "size-6",
  sm: "size-8",
  md: "size-10",
  lg: "size-12",
  xl: "size-14",
  "2xl": "size-16",
}

// ─── Roots ────────────────────────────────────────────────────────────────────

type ChatMessageProps = React.ComponentProps<"div"> & {
  from?: ChatMessageRole
}

function ChatMessageRoot({
  className,
  from = "assistant",
  role = "article",
  "aria-label": ariaLabel = DEFAULT_LABEL[from],
  ...props
}: ChatMessageProps) {
  return (
    <ChatMessageContext.Provider value={ROLE_CONTEXT[from]}>
      <div
        data-slot="chat-message"
        data-role={from}
        role={role}
        aria-label={ariaLabel}
        className={cn(chatMessageVariants({ from }), className)}
        {...props}
      />
    </ChatMessageContext.Provider>
  )
}

type ChatMessageAssistantProps = Omit<ChatMessageProps, "from">

function ChatMessageAssistant(props: ChatMessageAssistantProps) {
  return <ChatMessageRoot {...props} from="assistant" />
}

type ChatMessageUserProps = Omit<ChatMessageProps, "from">

function ChatMessageUser(props: ChatMessageUserProps) {
  return <ChatMessageRoot {...props} from="user" />
}

// ─── Avatar ───────────────────────────────────────────────────────────────────

type ChatMessageAvatarProps = Omit<
  React.ComponentProps<typeof Avatar>,
  "children"
> & {
  // without `alt` the avatar is hidden from assistive tech
  alt?: string
  fallback?: React.ReactNode
  show?: boolean
  src?: string
  children?: React.ReactNode
}

function ChatMessageAvatar({
  alt,
  background,
  children,
  className,
  fallback,
  shape,
  show = true,
  size = "sm",
  src,
  stroke,
  variant,
  ...props
}: ChatMessageAvatarProps) {
  // VariantProps allows null, normalize for the spacer size lookup
  const avatarSize: AvatarSize = size ?? "sm"

  if (!show) {
    return (
      <div
        aria-hidden
        data-slot="chat-message-avatar-spacer"
        className={cn(
          // base
          "shrink-0 self-start",
          AVATAR_SPACER_SIZE[avatarSize],
          className
        )}
        {...props}
      />
    )
  }

  return (
    <Avatar
      size={avatarSize}
      shape={shape}
      variant={variant}
      background={background}
      stroke={stroke}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className={cn("shrink-0 self-start", className)}
      {...props}
    >
      {children ?? (
        <>
          {src ? <AvatarImage src={src} /> : null}
          {fallback ? <AvatarText>{fallback}</AvatarText> : null}
        </>
      )}
    </Avatar>
  )
}

// ─── Slots ────────────────────────────────────────────────────────────────────

type ChatMessageBodyProps = React.ComponentProps<"div">

function ChatMessageBody({ className, ...props }: ChatMessageBodyProps) {
  return (
    <div
      data-slot="chat-message-body"
      className={cn("flex min-w-0 flex-1 flex-col gap-2", className)}
      {...props}
    />
  )
}

type ChatMessageBubbleProps = React.ComponentProps<"div">

function ChatMessageBubble({ className, ...props }: ChatMessageBubbleProps) {
  const context = useChatMessageContext()

  return (
    <div
      data-slot="chat-message-bubble"
      data-role={context?.role}
      className={cn(
        // base
        "rounded-component-2xl max-w-4/5 min-w-0 px-4 py-2 wrap-break-word",
        // surface
        "bg-weak",
        className
      )}
      {...props}
    />
  )
}

type ChatMessageContentProps = React.ComponentProps<"div">

function ChatMessageContent({ className, ...props }: ChatMessageContentProps) {
  const context = useChatMessageContext()

  return (
    <div
      data-slot="chat-message-content"
      data-role={context?.role}
      className={cn(chatMessageContentVariants(), className)}
      {...props}
    />
  )
}

type ChatMessageMediaProps = React.ComponentProps<"div">

function ChatMessageMedia({ className, ...props }: ChatMessageMediaProps) {
  return (
    <div
      data-slot="chat-message-media"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

// ─── Namespace ────────────────────────────────────────────────────────────────

const ChatMessage = Object.assign(ChatMessageRoot, {
  Root: ChatMessageRoot,
  Assistant: ChatMessageAssistant,
  User: ChatMessageUser,
  Avatar: ChatMessageAvatar,
  Body: ChatMessageBody,
  Bubble: ChatMessageBubble,
  Content: ChatMessageContent,
  Media: ChatMessageMedia,
})

export {
  ChatMessage,
  ChatMessageAssistant,
  ChatMessageAvatar,
  ChatMessageBody,
  ChatMessageBubble,
  ChatMessageContent,
  chatMessageContentVariants,
  ChatMessageMedia,
  ChatMessageRoot,
  ChatMessageUser,
  chatMessageVariants,
  useChatMessageContext,
}

export type {
  ChatMessageAssistantProps,
  ChatMessageAvatarProps,
  ChatMessageBodyProps,
  ChatMessageBubbleProps,
  ChatMessageContentProps,
  ChatMessageContextValue,
  ChatMessageMediaProps,
  ChatMessageProps,
  ChatMessageRole,
  ChatMessageUserProps,
}
