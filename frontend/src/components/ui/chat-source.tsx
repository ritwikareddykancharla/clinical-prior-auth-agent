import * as React from "react"
import { RiArrowDownSLine, RiFileTextLine } from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"
import { Collapsible as CollapsiblePrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import {
  Popover,
  PopoverAnchor,
  PopoverBody,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover"

/* -------------------------------------------------------------------------------------------------
 * Context
 * -----------------------------------------------------------------------------------------------*/

type ChatSourceType = "url" | "document"

type ChatSourceContextValue = {
  description?: string
  domain?: string
  enablePreview: boolean
  failedFavicons: readonly string[]
  faviconUrl?: string
  href?: string
  label: string
  onFaviconError?: (src: string) => void
  openPreview?: () => void
  closePreview?: () => void
  keepPreviewOpen?: () => void
  previewOpen: boolean
  sourceType: ChatSourceType
  title?: string
}

const ChatSourceContext = React.createContext<ChatSourceContextValue>({
  enablePreview: false,
  failedFavicons: [],
  label: "Source",
  previewOpen: false,
  sourceType: "url",
})

const useChatSource = () => React.useContext(ChatSourceContext)

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"])

// drops `javascript:`/`data:` hrefs, so a model-generated citation cannot run
function getSafeHref(href?: string) {
  if (!href?.trim()) return undefined

  try {
    const url = new URL(href, "https://relative.invalid")
    return SAFE_PROTOCOLS.has(url.protocol) ? href : undefined
  } catch {
    return undefined
  }
}

function getDomainFromHref(href: string) {
  try {
    const url = new URL(href)
    if (url.protocol === "mailto:") return url.pathname || undefined
    return url.hostname.replace(/^www\./, "") || undefined
  } catch {
    // a relative href has no domain, so nothing is inferred from its path
    return undefined
  }
}

function composeHandlers<E extends { defaultPrevented: boolean }>(
  consumer: ((event: E) => void) | undefined,
  internal: (event: E) => void
) {
  return (event: E) => {
    consumer?.(event)
    if (!event.defaultPrevented) internal(event)
  }
}

/* -------------------------------------------------------------------------------------------------
 * Variants
 * -----------------------------------------------------------------------------------------------*/

const chatSourceVariants = cva("inline-flex max-w-full align-middle")

const chatSourceTriggerVariants = cva([
  // base
  "relative inline-flex h-5 max-w-32 min-w-0 items-center gap-1 rounded-full px-1.5 py-0 no-underline",
  // hit area: stretches the target to 24px without resizing the pill
  "after:absolute after:inset-x-0 after:-inset-y-0.5",
  // typography
  "text-body-xs text-heavy",
  // surface
  "bg-weak",
  // transition
  "transition-colors duration-150 motion-reduce:transition-none",
  // hover (links only)
  "[a&]:hover:bg-hover [a&]:hover:text-strongest",
  // focus
  "outline-2 outline-offset-2 outline-transparent focus-visible:outline-primary-base",
])

const chatSourceIconVariants = cva(
  "size-3.5 shrink-0 rounded-full object-cover"
)

const chatSourceIconFallbackVariants = cva([
  // base
  "inline-flex size-3.5 shrink-0 items-center justify-center overflow-hidden rounded-full",
  // surface + typography
  "bg-medium text-strong text-ui-caption-xs font-medium",
])

const chatSourceTitleVariants = cva("min-w-0 truncate text-start font-normal")

const chatSourcesVariants = cva("flex flex-col")

const chatSourcesTriggerVariants = cva([
  // base
  "group/chat-sources-trigger inline-flex h-auto min-h-8 w-fit cursor-pointer items-center gap-2 rounded-full bg-transparent px-0 py-1",
  // typography
  "text-body-xs text-heavy",
  // transition
  "transition-colors duration-150 motion-reduce:transition-none",
  // hover
  "hover:text-strongest",
  // focus
  "outline-2 outline-offset-2 outline-transparent focus-visible:outline-primary-base",
])

const chatSourcesContentVariants = cva([
  "overflow-hidden",
  // keyframes come from `tw-animate-css`
  "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down duration-200",
  "motion-reduce:animate-none",
])

const chatSourcesListVariants = cva("flex flex-wrap items-center gap-1.5")

/* -------------------------------------------------------------------------------------------------
 * ChatSource
 * -----------------------------------------------------------------------------------------------*/

type ChatSourceProps = Omit<React.ComponentProps<"span">, "title"> & {
  href?: string
  title?: string
  description?: string
  // defaults to `true` when `title` or `description` is set, never without `href`
  enablePreview?: boolean
  faviconUrl?: string
  sourceType?: ChatSourceType
  openDelay?: number
  closeDelay?: number
  children?: React.ReactNode
}

function ChatSourceRoot({
  children,
  className,
  closeDelay = 200,
  description,
  enablePreview,
  faviconUrl,
  href,
  openDelay = 200,
  sourceType,
  title,
  ...props
}: ChatSourceProps) {
  const resolvedSourceType = sourceType ?? (href ? "url" : "document")
  const safeHref = getSafeHref(href)
  const domain = safeHref ? getDomainFromHref(safeHref) : undefined
  const label =
    title?.trim() ||
    domain ||
    (resolvedSourceType === "document" ? "Document" : "Source")

  const previewEnabled =
    !!safeHref && (enablePreview ?? !!(description || title))

  // shared, so the preview skips a favicon the trigger already failed to load
  const [failedFavicons, setFailedFavicons] = React.useState<string[]>([])
  const onFaviconError = React.useCallback((src: string) => {
    setFailedFavicons((current) =>
      current.includes(src) ? current : [...current, src]
    )
  }, [])

  // Popover opens on click, so hover and focus drive it through one timer
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const previewTimerRef = React.useRef<number | undefined>(undefined)

  const keepPreviewOpen = React.useCallback(() => {
    window.clearTimeout(previewTimerRef.current)
  }, [])

  const openPreview = React.useCallback(() => {
    window.clearTimeout(previewTimerRef.current)
    previewTimerRef.current = window.setTimeout(
      () => setPreviewOpen(true),
      openDelay
    )
  }, [openDelay])

  const closePreview = React.useCallback(() => {
    window.clearTimeout(previewTimerRef.current)
    previewTimerRef.current = window.setTimeout(
      () => setPreviewOpen(false),
      closeDelay
    )
  }, [closeDelay])

  const handlePreviewOpenChange = React.useCallback((open: boolean) => {
    window.clearTimeout(previewTimerRef.current)
    setPreviewOpen(open)
  }, [])

  React.useEffect(() => () => window.clearTimeout(previewTimerRef.current), [])

  const context = React.useMemo<ChatSourceContextValue>(
    () => ({
      closePreview,
      description,
      domain,
      enablePreview: previewEnabled,
      failedFavicons,
      faviconUrl,
      href: safeHref,
      keepPreviewOpen,
      label,
      onFaviconError,
      openPreview,
      previewOpen,
      sourceType: resolvedSourceType,
      title,
    }),
    [
      closePreview,
      description,
      domain,
      previewEnabled,
      failedFavicons,
      faviconUrl,
      safeHref,
      keepPreviewOpen,
      label,
      onFaviconError,
      openPreview,
      previewOpen,
      resolvedSourceType,
      title,
    ]
  )

  const root = (
    <span
      data-slot="chat-source"
      data-source-type={resolvedSourceType}
      className={cn(chatSourceVariants(), className)}
      {...props}
    >
      {children ?? (
        <>
          <ChatSourceTrigger />
          {previewEnabled ? <ChatSourcePreview /> : null}
        </>
      )}
    </span>
  )

  return (
    <ChatSourceContext.Provider value={context}>
      {previewEnabled ? (
        <Popover open={previewOpen} onOpenChange={handlePreviewOpenChange}>
          {root}
        </Popover>
      ) : (
        root
      )}
    </ChatSourceContext.Provider>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSource.Trigger
 * -----------------------------------------------------------------------------------------------*/

type ChatSourceTriggerProps = React.HTMLAttributes<HTMLElement> &
  Pick<
    React.AnchorHTMLAttributes<HTMLAnchorElement>,
    "download" | "referrerPolicy" | "rel" | "target"
  > & {
    label?: React.ReactNode
  }

function ChatSourceTrigger({
  children,
  className,
  download,
  label,
  onBlur,
  onFocus,
  onPointerEnter,
  onPointerLeave,
  referrerPolicy,
  rel = "noopener noreferrer",
  target = "_blank",
  ...props
}: ChatSourceTriggerProps) {
  const {
    closePreview,
    description,
    enablePreview,
    href,
    label: contextLabel,
    openPreview,
    previewOpen,
    sourceType,
  } = useChatSource()
  const describedById = React.useId()

  const content = children ?? label ?? (
    <>
      {sourceType === "document" ? (
        <ChatSourceDocumentIcon />
      ) : (
        <ChatSourceIcon />
      )}
      <ChatSourceTitle>{contextLabel}</ChatSourceTitle>
    </>
  )

  const described = description ? { "aria-describedby": describedById } : null
  const descriptionNode = description ? (
    <span className="sr-only" id={describedById}>
      {description}
    </span>
  ) : null

  const classes = cn(chatSourceTriggerVariants(), className)

  // touch pointers skip hover, so a tap follows the link instead
  const handlers = enablePreview
    ? {
        // PopoverAnchor sets no state, mirror it for `data-[state=open]` styling
        "data-state": previewOpen ? "open" : "closed",
        onBlur: composeHandlers(onBlur, () => closePreview?.()),
        onFocus: composeHandlers(onFocus, () => openPreview?.()),
        onPointerEnter: composeHandlers(onPointerEnter, (event) => {
          if (event.pointerType !== "touch") openPreview?.()
        }),
        onPointerLeave: composeHandlers(onPointerLeave, (event) => {
          if (event.pointerType !== "touch") closePreview?.()
        }),
      }
    : { onBlur, onFocus, onPointerEnter, onPointerLeave }

  if (!href) {
    return (
      <>
        <span
          data-slot="chat-source-trigger"
          className={classes}
          {...described}
          {...props}
          {...handlers}
        >
          {content}
        </span>
        {descriptionNode}
      </>
    )
  }

  const link = (
    <a
      data-slot="chat-source-trigger"
      className={classes}
      download={download}
      href={href}
      referrerPolicy={referrerPolicy}
      rel={rel}
      target={target}
      {...described}
      {...props}
      {...handlers}
    >
      {content}
    </a>
  )

  // an anchor rather than a PopoverTrigger, so a click still follows the link
  return (
    <>
      {enablePreview ? <PopoverAnchor asChild>{link}</PopoverAnchor> : link}
      {descriptionNode}
    </>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSource.Icon
 * -----------------------------------------------------------------------------------------------*/

type ChatSourceIconProps = Omit<
  React.HTMLAttributes<HTMLElement>,
  "children"
> & {
  faviconUrl?: string
  children?: React.ReactNode
}

function ChatSourceIcon({
  children,
  className,
  faviconUrl,
  onError,
  ...props
}: ChatSourceIconProps) {
  const {
    failedFavicons,
    faviconUrl: contextFaviconUrl,
    label,
    onFaviconError,
  } = useChatSource()

  // tracking the src, not a boolean, resets the fallback when the favicon changes
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)

  const resolvedFaviconUrl = faviconUrl ?? contextFaviconUrl

  if (React.isValidElement<{ className?: string }>(children)) {
    return React.cloneElement(children, {
      "aria-hidden": true,
      "data-slot": "chat-source-icon",
      ...props,
      className: cn(
        chatSourceIconVariants(),
        className,
        children.props.className
      ),
    } as React.HTMLAttributes<HTMLElement>)
  }

  if (children != null && children !== false && children !== "") {
    return (
      <span
        data-slot="chat-source-icon"
        aria-hidden="true"
        className={cn(chatSourceIconFallbackVariants(), className)}
        {...props}
      >
        {children}
      </span>
    )
  }

  const hasFailed =
    !!resolvedFaviconUrl &&
    (failedSrc === resolvedFaviconUrl ||
      failedFavicons.includes(resolvedFaviconUrl))

  if (resolvedFaviconUrl && !hasFailed) {
    return (
      <img
        data-slot="chat-source-icon"
        alt=""
        className={cn(chatSourceIconVariants(), className)}
        decoding="async"
        height={14}
        loading="lazy"
        referrerPolicy="no-referrer"
        src={resolvedFaviconUrl}
        width={14}
        {...props}
        onError={(event) => {
          onError?.(event)
          setFailedSrc(resolvedFaviconUrl)
          onFaviconError?.(resolvedFaviconUrl)
        }}
      />
    )
  }

  return (
    <span
      data-slot="chat-source-icon-fallback"
      aria-hidden="true"
      className={cn(chatSourceIconFallbackVariants(), className)}
      {...props}
    >
      {label.trim().charAt(0).toUpperCase() || "?"}
    </span>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSource.DocumentIcon
 * -----------------------------------------------------------------------------------------------*/

function ChatSourceDocumentIcon({
  className,
  ...props
}: React.ComponentProps<typeof RiFileTextLine>) {
  return (
    <RiFileTextLine
      data-slot="chat-source-document-icon"
      aria-hidden="true"
      className={cn(chatSourceIconVariants(), className)}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSource.Title
 * -----------------------------------------------------------------------------------------------*/

function ChatSourceTitle({
  children,
  className,
  ...props
}: React.ComponentProps<"span">) {
  const { label } = useChatSource()

  return (
    <span
      data-slot="chat-source-title"
      className={cn(chatSourceTitleVariants(), className)}
      {...props}
    >
      {children ?? label}
    </span>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSource.Preview
 * -----------------------------------------------------------------------------------------------*/

type ChatSourcePreviewProps = Omit<
  React.ComponentProps<typeof PopoverContent>,
  "children" | "title"
> & {
  title?: string
  description?: string
  children?: React.ReactNode
}

function ChatSourcePreview({
  children,
  className,
  description,
  onCloseAutoFocus,
  onOpenAutoFocus,
  onPointerEnter,
  onPointerLeave,
  side = "top",
  size = "md",
  title,
  ...props
}: ChatSourcePreviewProps) {
  const {
    closePreview,
    description: contextDescription,
    domain,
    enablePreview,
    href,
    keepPreviewOpen,
    sourceType,
    title: contextTitle,
  } = useChatSource()

  if (!href || !enablePreview) return null

  const resolvedTitle = title ?? contextTitle
  const resolvedDescription = description ?? contextDescription

  return (
    <PopoverContent
      data-slot="chat-source-preview"
      side={side}
      size={size}
      className={cn("motion-reduce:animate-none", className)}
      // a hover preview must not pull focus away from the text being read
      onOpenAutoFocus={composeHandlers(onOpenAutoFocus, (event) =>
        event.preventDefault()
      )}
      onCloseAutoFocus={composeHandlers(onCloseAutoFocus, (event) =>
        event.preventDefault()
      )}
      onPointerEnter={composeHandlers(onPointerEnter, () =>
        keepPreviewOpen?.()
      )}
      onPointerLeave={composeHandlers(onPointerLeave, (event) => {
        if (event.pointerType !== "touch") closePreview?.()
      })}
      {...props}
    >
      {children != null ? (
        <PopoverBody>{children}</PopoverBody>
      ) : (
        // the trigger is already a tab stop for this URL
        <a
          data-slot="chat-source-preview-link"
          className="block no-underline"
          href={href}
          rel="noopener noreferrer"
          tabIndex={-1}
          target="_blank"
        >
          <PopoverBody>
            {domain ? (
              <span
                data-slot="chat-source-preview-header"
                className="text-placeholder text-ui-control-sm flex min-w-0 items-center gap-1.5 font-medium"
              >
                {sourceType === "document" ? (
                  <ChatSourceDocumentIcon />
                ) : (
                  <ChatSourceIcon />
                )}
                <span className="truncate">{domain}</span>
              </span>
            ) : null}
            {resolvedTitle || resolvedDescription ? (
              <PopoverHeader>
                {resolvedTitle ? (
                  <PopoverTitle
                    data-slot="chat-source-preview-title"
                    className="line-clamp-2"
                  >
                    {resolvedTitle}
                  </PopoverTitle>
                ) : null}
                {resolvedDescription ? (
                  <PopoverDescription
                    data-slot="chat-source-preview-description"
                    className="line-clamp-2"
                  >
                    {resolvedDescription}
                  </PopoverDescription>
                ) : null}
              </PopoverHeader>
            ) : null}
          </PopoverBody>
        </a>
      )}
    </PopoverContent>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSources
 * -----------------------------------------------------------------------------------------------*/

type ChatSourcesProps = React.ComponentProps<typeof CollapsiblePrimitive.Root>

function ChatSourcesRoot({ className, ...props }: ChatSourcesProps) {
  return (
    <CollapsiblePrimitive.Root
      data-slot="chat-sources"
      className={cn(chatSourcesVariants(), className)}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSources.Trigger
 * -----------------------------------------------------------------------------------------------*/

function ChatSourcesTrigger({
  children,
  className,
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Trigger>) {
  return (
    <CollapsiblePrimitive.Trigger
      data-slot="chat-sources-trigger"
      className={cn(chatSourcesTriggerVariants(), className)}
      {...props}
    >
      <span
        data-slot="chat-sources-trigger-label"
        className="inline-flex min-w-0 items-center gap-1.5"
      >
        {children}
      </span>
      <RiArrowDownSLine
        aria-hidden="true"
        data-slot="chat-sources-indicator"
        className="text-heavy size-3.5 shrink-0 transition-transform duration-200 group-data-[state=open]/chat-sources-trigger:rotate-180 motion-reduce:transition-none"
      />
    </CollapsiblePrimitive.Trigger>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSources.Content
 * -----------------------------------------------------------------------------------------------*/

function ChatSourcesContent({
  children,
  className,
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Content>) {
  return (
    <CollapsiblePrimitive.Content
      data-slot="chat-sources-content"
      className={cn(chatSourcesContentVariants(), className)}
      {...props}
    >
      <div data-slot="chat-sources-content-body" className="pt-1.5">
        {children}
      </div>
    </CollapsiblePrimitive.Content>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ChatSources.List
 * -----------------------------------------------------------------------------------------------*/

function ChatSourcesList({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chat-sources-list"
      className={cn(chatSourcesListVariants(), className)}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Namespaces
 * -----------------------------------------------------------------------------------------------*/

const ChatSource = Object.assign(ChatSourceRoot, {
  DocumentIcon: ChatSourceDocumentIcon,
  Icon: ChatSourceIcon,
  Preview: ChatSourcePreview,
  Root: ChatSourceRoot,
  Title: ChatSourceTitle,
  Trigger: ChatSourceTrigger,
})

const ChatSources = Object.assign(ChatSourcesRoot, {
  Content: ChatSourcesContent,
  List: ChatSourcesList,
  Root: ChatSourcesRoot,
  Trigger: ChatSourcesTrigger,
})

export {
  ChatSource,
  ChatSourceDocumentIcon,
  ChatSourceIcon,
  ChatSourcePreview,
  ChatSourceRoot,
  ChatSources,
  ChatSourcesContent,
  ChatSourcesList,
  ChatSourcesRoot,
  ChatSourcesTrigger,
  ChatSourceTitle,
  ChatSourceTrigger,
  chatSourceIconFallbackVariants,
  chatSourceIconVariants,
  chatSourcesContentVariants,
  chatSourcesListVariants,
  chatSourcesTriggerVariants,
  chatSourcesVariants,
  chatSourceTitleVariants,
  chatSourceTriggerVariants,
  chatSourceVariants,
}
export type {
  ChatSourceIconProps,
  ChatSourcePreviewProps,
  ChatSourceProps,
  ChatSourcesProps,
  ChatSourceTriggerProps,
  ChatSourceType,
}
