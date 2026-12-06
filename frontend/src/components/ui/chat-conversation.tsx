"use client"

import * as React from "react"
import { RiArrowDownSLine } from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

// `black` is mask alpha, not a design color; layers 2 and 3 cover the scrollbar gutters.
const CHAT_CONVERSATION_CSS = `
@property --chat-conversation-fade-top {
  syntax: "<length>";
  inherits: false;
  initial-value: 0px;
}
@property --chat-conversation-fade-bottom {
  syntax: "<length>";
  inherits: false;
  initial-value: 0px;
}
[data-slot="chat-conversation"][data-fade] {
  --chat-conversation-fade-top: var(--chat-conversation-fade-size, 32px);
  --chat-conversation-fade-bottom: var(--chat-conversation-fade-size, 32px);
  -webkit-mask-image:
    linear-gradient(
      to bottom,
      transparent,
      black var(--chat-conversation-fade-top),
      black calc(100% - var(--chat-conversation-fade-bottom)),
      transparent
    ),
    linear-gradient(black, black),
    linear-gradient(black, black);
  mask-image:
    linear-gradient(
      to bottom,
      transparent,
      black var(--chat-conversation-fade-top),
      black calc(100% - var(--chat-conversation-fade-bottom)),
      transparent
    ),
    linear-gradient(black, black),
    linear-gradient(black, black);
  -webkit-mask-position: var(--chat-conversation-scrollbar-left, 0px) 0, 0 0, 100% 0;
  mask-position: var(--chat-conversation-scrollbar-left, 0px) 0, 0 0, 100% 0;
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
  -webkit-mask-size:
    calc(100% - var(--chat-conversation-scrollbar-left, 0px) - var(--chat-conversation-scrollbar-right, 0px)) 100%,
    var(--chat-conversation-scrollbar-left, 0px) 100%,
    var(--chat-conversation-scrollbar-right, 0px) 100%;
  mask-size:
    calc(100% - var(--chat-conversation-scrollbar-left, 0px) - var(--chat-conversation-scrollbar-right, 0px)) 100%,
    var(--chat-conversation-scrollbar-left, 0px) 100%,
    var(--chat-conversation-scrollbar-right, 0px) 100%;
  transition:
    --chat-conversation-fade-top 150ms ease-out,
    --chat-conversation-fade-bottom 150ms ease-out;
}
[data-slot="chat-conversation"][data-fade][data-at-top] {
  --chat-conversation-fade-top: 0px;
}
[data-slot="chat-conversation"][data-fade][data-state="at-bottom"] {
  --chat-conversation-fade-bottom: 0px;
}
[data-slot="chat-conversation"][data-fade]:focus-visible {
  -webkit-mask-image: none;
  mask-image: none;
}
@media (prefers-reduced-motion: reduce) {
  [data-slot="chat-conversation"][data-fade] {
    transition: none;
  }
}
`

const chatConversationVariants = cva([
  // base: min-h-0 lets the viewport shrink inside a flex parent
  "relative flex min-h-0 flex-1 flex-col overflow-y-auto",
  // focus-visible
  "outline-2 -outline-offset-2 outline-transparent focus-visible:outline-primary-base",
  // scrollbar
  "[scrollbar-color:var(--color-medium)_transparent] [scrollbar-width:thin]",
  "[&::-webkit-scrollbar]:size-3 [&::-webkit-scrollbar-track]:bg-transparent",
  "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-medium [&::-webkit-scrollbar-thumb]:bg-clip-content",
])

const chatConversationContentVariants = cva([
  // base
  "mx-auto flex w-full flex-col gap-8",
])

const chatConversationScrollButtonContainerVariants = cva([
  // base: a zero-height sticky line, so the button takes no space in the flow
  "sticky bottom-8 z-10 flex h-0 items-end justify-center",
  // hidden: stays mounted so it can reappear without layout shift
  "data-[state=hidden]:invisible",
])

const chatConversationScrollButtonVariants = cva([
  // base
  "bg-static border-light shadow-neutral-md",
])

type ChatConversationScrollBehavior = "smooth" | "instant"

type ChatConversationScrollState = {
  hasOverflow: boolean
  isAtBottom: boolean
  isAtTop: boolean
}

type ChatConversationContextValue = ChatConversationScrollState & {
  isStreaming: boolean
  scrollToBottom: (behavior?: ChatConversationScrollBehavior) => void
  stopScroll: () => void
  viewportRef: React.RefObject<HTMLDivElement | null>
}

const ChatConversationContext =
  React.createContext<ChatConversationContextValue | null>(null)

const ChatConversationRegistryContext = React.createContext<
  ((node: HTMLElement) => () => void) | null
>(null)

function useChatConversationContext() {
  return React.useContext(ChatConversationContext)
}

// Sub-pixel layout rounding and zoom levels make an exact edge comparison flap.
const SCROLL_EPSILON = 4

const SCROLL_UP_EPSILON = 1

const INITIAL_SCROLL_STATE: ChatConversationScrollState = {
  hasOverflow: false,
  isAtBottom: true,
  isAtTop: true,
}

function prefersReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function hasOverflow(viewport: HTMLElement) {
  return viewport.scrollHeight - viewport.clientHeight > SCROLL_EPSILON
}

function readScrollState(viewport: HTMLElement): ChatConversationScrollState {
  const overflow = hasOverflow(viewport)

  return {
    hasOverflow: overflow,
    isAtBottom:
      !overflow ||
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <=
        SCROLL_EPSILON,
    isAtTop: !overflow || viewport.scrollTop <= SCROLL_EPSILON,
  }
}

// Overlay scrollbars measure 0; `clientLeft` catches the left-side scrollbar of an RTL layout.
function syncScrollbarGutters(viewport: HTMLElement) {
  const left = Math.max(0, viewport.clientLeft)
  const right = Math.max(0, viewport.offsetWidth - viewport.clientWidth - left)
  const { style } = viewport

  if (
    style.getPropertyValue("--chat-conversation-scrollbar-left") !== `${left}px`
  ) {
    style.setProperty("--chat-conversation-scrollbar-left", `${left}px`)
  }
  if (
    style.getPropertyValue("--chat-conversation-scrollbar-right") !==
    `${right}px`
  ) {
    style.setProperty("--chat-conversation-scrollbar-right", `${right}px`)
  }
}

function nestedScrollerCanScrollUp(
  target: EventTarget | null,
  viewport: HTMLElement
) {
  let node = target instanceof Element ? target : null

  while (node && node !== viewport) {
    if (
      node instanceof HTMLElement &&
      node.scrollTop > 0 &&
      node.scrollHeight > node.clientHeight
    ) {
      const { overflowY } = window.getComputedStyle(node)
      if (overflowY === "auto" || overflowY === "scroll") return true
    }
    node = node.parentElement
  }

  return false
}

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") {
    ref(node)
  } else if (ref != null) {
    ;(ref as React.RefObject<T | null>).current = node
  }
}

type ChatConversationProps = React.ComponentProps<"div"> & {
  fade?: boolean
  initial?: ChatConversationScrollBehavior
  isStreaming?: boolean
  resize?: ChatConversationScrollBehavior
}

function ChatConversation({
  className,
  children,
  fade = true,
  initial = "instant",
  isStreaming = false,
  resize = "smooth",
  onScroll,
  ref,
  ...props
}: ChatConversationProps) {
  const viewportRef = React.useRef<HTMLDivElement>(null)
  const frameRef = React.useRef<number | null>(null)
  const observerRef = React.useRef<ResizeObserver | null>(null)
  const contentNodesRef = React.useRef(new Set<HTMLElement>())
  // Mirrors `scrollState` so listeners read the latest value without re-subscribing.
  const stateRef =
    React.useRef<ChatConversationScrollState>(INITIAL_SCROLL_STATE)
  const stickRef = React.useRef(true)
  // A scroll we started is in flight; its scroll events are not the reader.
  const programmaticRef = React.useRef(false)
  const lastScrollTopRef = React.useRef(0)
  const initialRef = React.useRef(initial)
  const resizeRef = React.useRef(resize)

  const [scrollState, setScrollStateInternal] =
    React.useState<ChatConversationScrollState>(INITIAL_SCROLL_STATE)

  React.useEffect(() => {
    resizeRef.current = resize
  }, [resize])

  const setViewportRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      viewportRef.current = node
      assignRef(ref, node)
    },
    [ref]
  )

  const setScrollState = React.useCallback(
    (next: ChatConversationScrollState) => {
      stateRef.current = next
      setScrollStateInternal((prev) =>
        prev.hasOverflow === next.hasOverflow &&
        prev.isAtBottom === next.isAtBottom &&
        prev.isAtTop === next.isAtTop
          ? prev
          : next
      )
    },
    []
  )

  const measure = React.useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    syncScrollbarGutters(viewport)
    const next = readScrollState(viewport)

    setScrollState({
      ...next,
      // Content can grow a frame before the viewport follows, so hold "at bottom".
      isAtBottom:
        next.isAtBottom || (stickRef.current && stateRef.current.isAtBottom),
    })
  }, [setScrollState])

  const cancelFrame = React.useCallback(() => {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
  }, [])

  const follow = React.useCallback(
    (behavior: ChatConversationScrollBehavior) => {
      const viewport = viewportRef.current
      if (!viewport || !stickRef.current) return

      cancelFrame()
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = null
        if (!stickRef.current) return

        const target = viewport.scrollHeight - viewport.clientHeight
        if (Math.abs(target - viewport.scrollTop) < 1) {
          programmaticRef.current = false
          return
        }

        programmaticRef.current = true
        viewport.scrollTo({
          // Browsers don't downgrade an explicit `behavior: "smooth"` for reduced motion.
          behavior:
            behavior === "smooth" && !prefersReducedMotion()
              ? "smooth"
              : "auto",
          top: viewport.scrollHeight,
        })
      })
    },
    [cancelFrame]
  )

  const scrollToBottom = React.useCallback(
    (behavior: ChatConversationScrollBehavior = "smooth") => {
      const viewport = viewportRef.current
      if (!viewport) return

      stickRef.current = true
      setScrollState({ ...readScrollState(viewport), isAtBottom: true })
      follow(behavior)
    },
    [follow, setScrollState]
  )

  const stopScroll = React.useCallback(() => {
    const viewport = viewportRef.current

    cancelFrame()
    stickRef.current = false
    if (!viewport) return

    // Freezes an in-flight smooth scroll where the reader caught it.
    if (programmaticRef.current) {
      viewport.scrollTo({ behavior: "auto", top: viewport.scrollTop })
    }
    programmaticRef.current = false
    lastScrollTopRef.current = viewport.scrollTop
    setScrollState(readScrollState(viewport))
  }, [cancelFrame, setScrollState])

  React.useEffect(() => cancelFrame, [cancelFrame])

  React.useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const behavior = initialRef.current
    if (behavior === "instant" || prefersReducedMotion()) {
      viewport.scrollTop = viewport.scrollHeight
    }
    lastScrollTopRef.current = viewport.scrollTop
    measure()
    if (behavior === "smooth") follow("smooth")
  }, [follow, measure])

  React.useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport || typeof ResizeObserver === "undefined") return

    const observer = new ResizeObserver(() => {
      measure()
      follow(resizeRef.current)
    })

    observer.observe(viewport)
    contentNodesRef.current.forEach((node) => observer.observe(node))
    observerRef.current = observer

    return () => {
      observer.disconnect()
      observerRef.current = null
    }
  }, [follow, measure])

  const registerContent = React.useCallback((node: HTMLElement) => {
    const nodes = contentNodesRef.current
    nodes.add(node)
    observerRef.current?.observe(node)

    return () => {
      nodes.delete(node)
      observerRef.current?.unobserve(node)
    }
  }, [])

  // A scroll event can't tell the reader from our own smooth scroll; only a person wheels or swipes.
  React.useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const release = (target: EventTarget | null) => {
      if (!stickRef.current) return
      if (!hasOverflow(viewport) || viewport.scrollTop <= 0) return
      if (nestedScrollerCanScrollUp(target, viewport)) return
      stopScroll()
    }

    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) release(event.target)
    }

    let touchX: number | null = null
    let touchY: number | null = null

    const handleTouchStart = (event: TouchEvent) => {
      touchX = event.touches[0]?.clientX ?? null
      touchY = event.touches[0]?.clientY ?? null
    }

    const handleTouchMove = (event: TouchEvent) => {
      const x = event.touches[0]?.clientX ?? null
      const y = event.touches[0]?.clientY ?? null

      if (touchX !== null && touchY !== null && x !== null && y !== null) {
        const dy = y - touchY
        if (dy > 0 && dy > Math.abs(x - touchX)) release(event.target)
      }

      touchX = x
      touchY = y
    }

    viewport.addEventListener("touchmove", handleTouchMove, { passive: true })
    viewport.addEventListener("touchstart", handleTouchStart, { passive: true })
    viewport.addEventListener("wheel", handleWheel, { passive: true })

    return () => {
      viewport.removeEventListener("touchmove", handleTouchMove)
      viewport.removeEventListener("touchstart", handleTouchStart)
      viewport.removeEventListener("wheel", handleWheel)
    }
  }, [stopScroll])

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    onScroll?.(event)

    const viewport = event.currentTarget
    const scrolledUp =
      viewport.scrollTop < lastScrollTopRef.current - SCROLL_UP_EPSILON
    const next = readScrollState(viewport)

    lastScrollTopRef.current = viewport.scrollTop

    if (!stickRef.current) {
      stickRef.current = next.isAtBottom
      setScrollState(next)
      return
    }

    if (scrolledUp && !next.isAtBottom) {
      cancelFrame()
      programmaticRef.current = false
      stickRef.current = false
      setScrollState(next)
      return
    }

    if (next.isAtBottom) {
      programmaticRef.current = false
    } else if (!programmaticRef.current) {
      follow(resizeRef.current)
    }

    setScrollState({
      ...next,
      isAtBottom: next.isAtBottom || stateRef.current.isAtBottom,
    })
  }

  const context = React.useMemo<ChatConversationContextValue>(
    () => ({
      hasOverflow: scrollState.hasOverflow,
      isAtBottom: scrollState.isAtBottom,
      isAtTop: scrollState.isAtTop,
      isStreaming,
      scrollToBottom,
      stopScroll,
      viewportRef,
    }),
    [
      isStreaming,
      scrollState.hasOverflow,
      scrollState.isAtBottom,
      scrollState.isAtTop,
      scrollToBottom,
      stopScroll,
    ]
  )

  return (
    <ChatConversationContext.Provider value={context}>
      <ChatConversationRegistryContext.Provider value={registerContent}>
        {/* `href` is what lets React 19 dedupe this tag across instances. */}
        <style href="createui-chat-conversation" precedence="default">
          {CHAT_CONVERSATION_CSS}
        </style>
        <div
          ref={setViewportRef}
          role="log"
          aria-label="Conversation"
          aria-busy={isStreaming || undefined}
          tabIndex={0}
          data-slot="chat-conversation"
          data-state={scrollState.isAtBottom ? "at-bottom" : "scrolled"}
          data-at-top={scrollState.isAtTop ? "" : undefined}
          data-fade={fade ? "" : undefined}
          data-streaming={isStreaming ? "" : undefined}
          className={cn(chatConversationVariants(), className)}
          onScroll={handleScroll}
          {...props}
        >
          {children}
        </div>
      </ChatConversationRegistryContext.Provider>
    </ChatConversationContext.Provider>
  )
}

type ChatConversationContentProps = React.ComponentProps<"div">

function ChatConversationContent({
  className,
  children,
  ref,
  ...props
}: ChatConversationContentProps) {
  const registerContent = React.useContext(ChatConversationRegistryContext)
  const contentRef = React.useRef<HTMLDivElement>(null)

  const setContentRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      contentRef.current = node
      assignRef(ref, node)
    },
    [ref]
  )

  React.useEffect(() => {
    const node = contentRef.current
    if (!node || !registerContent) return
    return registerContent(node)
  }, [registerContent])

  return (
    <div
      ref={setContentRef}
      data-slot="chat-conversation-content"
      className={cn(chatConversationContentVariants(), className)}
      {...props}
    >
      {children}
    </div>
  )
}

type ChatConversationScrollButtonProps = React.ComponentProps<typeof Button> & {
  tooltip?: React.ReactNode
}

function ChatConversationScrollButton({
  "aria-label": ariaLabel = "Scroll to latest message",
  className,
  disabled,
  onClick,
  tooltip,
  ...props
}: ChatConversationScrollButtonProps) {
  const context = useChatConversationContext()

  if (!context) return null

  const visible = context.hasOverflow && !context.isAtBottom

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event)
    if (event.defaultPrevented) return

    // The button hides once pressed, so focus moves to the log instead of being lost.
    const hadFocus = document.activeElement === event.currentTarget
    context.scrollToBottom("smooth")
    if (hadFocus) context.viewportRef.current?.focus({ preventScroll: true })
  }

  const button = (
    <Button
      iconOnly
      aria-label={ariaLabel}
      variant="neutral-light"
      appearance="outline"
      size="md"
      shape="pill"
      disabled={!visible || disabled}
      data-slot="chat-conversation-scroll-button"
      className={cn(chatConversationScrollButtonVariants(), className)}
      onClick={handleClick}
      {...props}
    >
      <RiArrowDownSLine aria-hidden />
    </Button>
  )

  return (
    <div
      aria-hidden={!visible || undefined}
      data-slot="chat-conversation-scroll-button-container"
      data-state={visible ? "visible" : "hidden"}
      className={chatConversationScrollButtonContainerVariants()}
    >
      {tooltip ? (
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent side="top">{tooltip}</TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
    </div>
  )
}

const ChatConversationNamespace = Object.assign(ChatConversation, {
  Content: ChatConversationContent,
  ScrollButton: ChatConversationScrollButton,
})

export {
  ChatConversationNamespace as ChatConversation,
  ChatConversationContent,
  ChatConversationScrollButton,
  chatConversationContentVariants,
  chatConversationScrollButtonContainerVariants,
  chatConversationScrollButtonVariants,
  chatConversationVariants,
  useChatConversationContext,
}
export type {
  ChatConversationContentProps,
  ChatConversationContextValue,
  ChatConversationProps,
  ChatConversationScrollBehavior,
  ChatConversationScrollButtonProps,
  ChatConversationScrollState,
}
