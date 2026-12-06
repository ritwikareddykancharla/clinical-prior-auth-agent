import * as React from "react"
import {
  RiCheckLine,
  RiErrorWarningLine,
  RiFileCopyLine,
} from "@create-ui/assets/icons"
import {
  Block,
  defaultRehypePlugins,
  Streamdown,
  useIsCodeFenceIncomplete,
  type AnimateOptions,
  type BlockProps,
  type Components,
  type LinkSafetyConfig,
  type StreamdownProps,
} from "streamdown"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { TextLink } from "@/components/ui/text-link"

// Streamdown's animate plugin stamps `[data-sd-animate]` and reads the `sd-*`
// keyframes by name, so they ship here instead of via `streamdown/styles.css`.
const MARKDOWN_CARET_HOST = `[data-slot="markdown"][data-streaming] [data-slot="markdown-block"]:last-child`
const MARKDOWN_LEAF_ITEM = `li:last-child:not(:has(> :is(p, ul, ol, div, pre, blockquote, table)))`

const MARKDOWN_CSS = `
@keyframes sd-fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes sd-markerIn {
  from { color: transparent; }
}
[data-slot="markdown"] [data-sd-animate] {
  animation: var(--sd-animation, sd-fadeIn) var(--sd-duration, 150ms) var(--sd-easing, ease) var(--sd-delay, 0ms) both;
}
[data-slot="markdown"] [data-sd-animate-marker]::marker {
  animation: sd-markerIn var(--sd-marker-duration, 150ms) var(--sd-marker-easing, ease) var(--sd-marker-delay, 0ms) both;
}
${MARKDOWN_CARET_HOST} > :is(p, h1, h2, h3, h4, h5, h6):last-child::after,
${MARKDOWN_CARET_HOST} > blockquote:last-child > p:last-child::after,
${MARKDOWN_CARET_HOST} > :is(ul, ol):last-child > ${MARKDOWN_LEAF_ITEM}::after,
${MARKDOWN_CARET_HOST} > :is(ul, ol):last-child > li:last-child > p:last-child::after,
${MARKDOWN_CARET_HOST} > :is(ul, ol):last-child > li:last-child > :is(ul, ol):last-child > ${MARKDOWN_LEAF_ITEM}::after,
[data-slot="markdown"][data-streaming]:not(:has([data-slot="markdown-block"]))::after {
  content: "\\258B";
  content: "\\258B" / "";
  margin-inline-start: 0.125em;
}
@media (prefers-reduced-motion: reduce) {
  [data-slot="markdown"] [data-sd-animate],
  [data-slot="markdown"] [data-sd-animate-marker]::marker {
    animation: none;
  }
}
`

// Module scope: a new object each render rebuilds Streamdown's timeline.
const MARKDOWN_ANIMATION: AnimateOptions = { animation: "fadeIn" }

// Links are rendered by `MarkdownLink`, which runs its own protocol check.
const MARKDOWN_LINK_SAFETY: LinkSafetyConfig = { enabled: false }

type MarkdownRehypePlugins = NonNullable<StreamdownProps["rehypePlugins"]>

// Streamdown's default pipeline with one change: a link or image that fails the
// harden check becomes plain text instead of its " [blocked]" stock markup.
const [hardenPlugin, hardenOptions] = defaultRehypePlugins.harden as [
  MarkdownRehypePlugins[number],
  object,
]

const [sanitizePlugin, sanitizeSchema] = defaultRehypePlugins.sanitize as [
  MarkdownRehypePlugins[number],
  { protocols?: Record<string, readonly string[]> },
]

// `src` is allowed on `img` alone, which never runs script.
const MARKDOWN_SANITIZE_SCHEMA = {
  ...sanitizeSchema,
  protocols: {
    ...sanitizeSchema.protocols,
    src: [...(sanitizeSchema.protocols?.src ?? []), "data"],
  },
}

const MARKDOWN_REHYPE_PLUGINS = [
  defaultRehypePlugins.raw,
  [sanitizePlugin, MARKDOWN_SANITIZE_SCHEMA],
  [
    hardenPlugin,
    {
      ...hardenOptions,
      linkBlockPolicy: "text-only",
      imageBlockPolicy: "text-only",
    },
  ],
] as MarkdownRehypePlugins

const COPY_FEEDBACK_DURATION = 2000

type MarkdownElementProps<T extends keyof React.JSX.IntrinsicElements> =
  React.ComponentProps<T> & {
    // hast node handed down by the markdown renderer, never forwarded to the DOM
    node?: unknown
  }

const MARKDOWN_HEADING = "mt-4 mb-2 text-strongest"

function MarkdownH1({ className, node, ...props }: MarkdownElementProps<"h1">) {
  return (
    <h1
      data-slot="markdown-h1"
      className={cn(MARKDOWN_HEADING, "text-heading-h5", className)}
      {...props}
    />
  )
}

function MarkdownH2({ className, node, ...props }: MarkdownElementProps<"h2">) {
  return (
    <h2
      data-slot="markdown-h2"
      className={cn(MARKDOWN_HEADING, "text-heading-h6", className)}
      {...props}
    />
  )
}

function MarkdownH3({ className, node, ...props }: MarkdownElementProps<"h3">) {
  return (
    <h3
      data-slot="markdown-h3"
      className={cn(MARKDOWN_HEADING, "text-body-lg", className)}
      {...props}
    />
  )
}

function MarkdownH4({ className, node, ...props }: MarkdownElementProps<"h4">) {
  return (
    <h4
      data-slot="markdown-h4"
      className={cn(MARKDOWN_HEADING, "text-body-md", className)}
      {...props}
    />
  )
}

function MarkdownH5({ className, node, ...props }: MarkdownElementProps<"h5">) {
  return (
    <h5
      data-slot="markdown-h5"
      className={cn(MARKDOWN_HEADING, "text-body-md font-semibold", className)}
      {...props}
    />
  )
}

function MarkdownH6({ className, node, ...props }: MarkdownElementProps<"h6">) {
  return (
    <h6
      data-slot="markdown-h6"
      className={cn(MARKDOWN_HEADING, "text-body-sm font-semibold", className)}
      {...props}
    />
  )
}

function MarkdownParagraph({
  className,
  node,
  children,
  ...props
}: MarkdownElementProps<"p">) {
  // A fenced code block renders a `<div>`, so it has to be unwrapped from `<p>`.
  const items = (Array.isArray(children) ? children : [children]).filter(
    (child) => child != null && child !== ""
  )

  if (items.length === 1 && React.isValidElement(items[0])) {
    const childProps = items[0].props as { node?: { tagName?: string } }

    if (childProps.node?.tagName === "code" && "data-block" in childProps) {
      return <>{children}</>
    }
  }

  return (
    <p
      data-slot="markdown-paragraph"
      className={cn("mb-3", className)}
      {...props}
    >
      {children}
    </p>
  )
}

const MARKDOWN_LIST = [
  // base
  "mb-3 list-outside space-y-1 ps-5 marker:text-placeholder",
  // nested lists
  "[li>&]:mt-1 [li>&]:mb-0",
  // GFM task lists draw a checkbox instead of a marker
  "[&.contains-task-list]:list-none [&.contains-task-list]:ps-0",
]

function MarkdownUl({ className, node, ...props }: MarkdownElementProps<"ul">) {
  return (
    <ul
      data-slot="markdown-ul"
      className={cn(MARKDOWN_LIST, "list-disc", className)}
      {...props}
    />
  )
}

function MarkdownOl({ className, node, ...props }: MarkdownElementProps<"ol">) {
  return (
    <ol
      data-slot="markdown-ol"
      className={cn(MARKDOWN_LIST, "list-decimal", className)}
      {...props}
    />
  )
}

function MarkdownLi({ className, node, ...props }: MarkdownElementProps<"li">) {
  return (
    <li
      data-slot="markdown-li"
      className={cn(
        // loose lists wrap items in paragraphs; keep them tight inside an item
        "ps-0.5 [&>p]:mb-1 [&>p:last-child]:mb-0",
        // task list checkbox
        "[&>input]:me-2 [&>input]:align-middle",
        className
      )}
      {...props}
    />
  )
}

function MarkdownStrong({
  className,
  node,
  ...props
}: MarkdownElementProps<"strong">) {
  return (
    <strong
      data-slot="markdown-strong"
      className={cn("text-strongest font-semibold", className)}
      {...props}
    />
  )
}

function MarkdownInlineCode({
  className,
  node,
  ...props
}: MarkdownElementProps<"code">) {
  return (
    <code
      data-slot="markdown-inline-code"
      className={cn(
        // em-based so inline code scales with whatever size the prose inherits
        "bg-weak text-strong rounded-component-sm font-numeric px-1 py-0.5 text-[0.875em]",
        className
      )}
      {...props}
    />
  )
}

const INCOMPLETE_LINK_HREF = "streamdown:incomplete-link"
const SCHEME_PATTERN = /^([a-z][a-z\d+.-]*):/i
const EXTERNAL_PROTOCOLS = new Set(["http", "https"])
const INTERNAL_PROTOCOLS = new Set(["mailto", "tel"])

type MarkdownLinkKind = "incomplete" | "blocked" | "external" | "internal"

// Model output is untrusted: only http(s), mailto, tel and relative URLs become
// links, everything else (`javascript:`, `data:`, ...) renders as plain text.
function getLinkKind(href: string | undefined): MarkdownLinkKind {
  if (href === INCOMPLETE_LINK_HREF) return "incomplete"

  const value = href?.trim()
  if (!value) return "blocked"
  if (value.startsWith("//")) return "external"

  const scheme = SCHEME_PATTERN.exec(value)?.[1]?.toLowerCase()
  if (!scheme) return "internal"
  if (EXTERNAL_PROTOCOLS.has(scheme)) return "external"
  if (INTERNAL_PROTOCOLS.has(scheme)) return "internal"
  return "blocked"
}

function MarkdownLink({
  className,
  href,
  ref,
  node,
  // the harden step stamps target and rel on every link; both are recomputed
  target: _target,
  rel: _rel,
  children,
  ...props
}: MarkdownElementProps<"a">) {
  const kind = getLinkKind(href)

  if (kind === "blocked") {
    return (
      <span data-slot="markdown-link" data-blocked="" className={className}>
        {children}
      </span>
    )
  }

  const external = kind === "external"

  return (
    <TextLink
      data-slot="markdown-link"
      data-incomplete={kind === "incomplete" || undefined}
      data-external={external || undefined}
      href={kind === "incomplete" ? undefined : href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className={cn(
        // base: follow the surrounding text size instead of TextLink's size scale
        "inline text-[length:inherit] leading-[inherit] tracking-[inherit]",
        // content: wrap inline with the prose, no side padding
        "[&>[data-slot=text-link-content]]:inline [&>[data-slot=text-link-content]]:px-0 [&>[data-slot=text-link-content]]:wrap-anywhere [&>[data-slot=text-link-content]]:whitespace-normal",
        // underline: a text decoration, so it follows the text across line breaks
        "decoration-primary-weak underline underline-offset-2",
        // hover: TextLink drops the underline on hover, prose links keep it
        "hover:decoration-primary-strong hover:underline",
        className
      )}
      {...props}
    >
      {children}
    </TextLink>
  )
}

function MarkdownBlockquote({
  className,
  node,
  ...props
}: MarkdownElementProps<"blockquote">) {
  return (
    <blockquote
      data-slot="markdown-blockquote"
      className={cn(
        "border-light text-body my-3 border-s-2 ps-4 italic",
        className
      )}
      {...props}
    />
  )
}

function MarkdownHr({
  className,
  ref,
  node,
  ...props
}: MarkdownElementProps<"hr">) {
  return (
    <Separator
      data-slot="markdown-hr"
      className={cn("my-4", className)}
      {...props}
    />
  )
}

function MarkdownImage({
  className,
  node,
  alt,
  ...props
}: MarkdownElementProps<"img">) {
  return (
    <img
      data-slot="markdown-image"
      alt={alt ?? ""}
      loading="lazy"
      decoding="async"
      // model output is untrusted: never hand a third-party host the reader's IP and referrer
      referrerPolicy="no-referrer"
      className={cn(
        "rounded-component-lg inline-block h-auto max-h-96 max-w-full align-middle",
        className
      )}
      {...props}
    />
  )
}

function MarkdownSup({
  className,
  node,
  ...props
}: MarkdownElementProps<"sup">) {
  return <sup data-slot="markdown-sup" className={className} {...props} />
}

function MarkdownSub({
  className,
  node,
  ...props
}: MarkdownElementProps<"sub">) {
  return <sub data-slot="markdown-sub" className={className} {...props} />
}

// Both scroll regions are focusable so a keyboard can reach them, and they take
// the same thin scrollbar `Table` uses instead of the raw OS one.
const MARKDOWN_SCROLL_REGION = [
  "focus-visible:outline-primary-base outline-2 -outline-offset-2 outline-transparent",
  "[scrollbar-color:var(--color-medium)_transparent] [scrollbar-width:thin]",
  "[&::-webkit-scrollbar]:size-3 [&::-webkit-scrollbar-track]:bg-transparent",
  "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-medium [&::-webkit-scrollbar-thumb]:bg-clip-content",
]

function MarkdownTable({
  className,
  node,
  children,
  ...props
}: MarkdownElementProps<"table">) {
  return (
    <div
      data-slot="markdown-table-wrapper"
      tabIndex={0}
      className={cn("mb-3 w-full overflow-x-auto", MARKDOWN_SCROLL_REGION)}
    >
      <table
        data-slot="markdown-table"
        className={cn("w-full border-collapse", className)}
        {...props}
      >
        {children}
      </table>
    </div>
  )
}

function MarkdownThead({
  className,
  node,
  ...props
}: MarkdownElementProps<"thead">) {
  return <thead data-slot="markdown-thead" className={className} {...props} />
}

function MarkdownTbody({
  className,
  node,
  ...props
}: MarkdownElementProps<"tbody">) {
  return <tbody data-slot="markdown-tbody" className={className} {...props} />
}

function MarkdownTr({ className, node, ...props }: MarkdownElementProps<"tr">) {
  return <tr data-slot="markdown-tr" className={className} {...props} />
}

const MARKDOWN_CELL = "border-light border px-3 py-2 text-start align-top"

function MarkdownTh({ className, node, ...props }: MarkdownElementProps<"th">) {
  return (
    <th
      data-slot="markdown-th"
      className={cn(
        MARKDOWN_CELL,
        "bg-weak text-strongest font-medium",
        className
      )}
      {...props}
    />
  )
}

function MarkdownTd({ className, node, ...props }: MarkdownElementProps<"td">) {
  return (
    <td
      data-slot="markdown-td"
      className={cn(MARKDOWN_CELL, className)}
      {...props}
    />
  )
}

type MarkdownCodeBlockProps = Omit<React.ComponentProps<"div">, "children"> & {
  code: string
  language?: string
  copyLabel?: string
  copiedLabel?: string
  copyErrorLabel?: string
}

function MarkdownCodeBlock({
  code,
  language,
  copyLabel = "Copy code",
  copiedLabel = "Copied",
  copyErrorLabel = "Copy failed",
  className,
  ...props
}: MarkdownCodeBlockProps) {
  const incomplete = useIsCodeFenceIncomplete()
  const [copyState, setCopyState] = React.useState<"idle" | "copied" | "error">(
    "idle"
  )
  const timeoutRef = React.useRef<number | null>(null)
  const copied = copyState === "copied"
  const failed = copyState === "error"

  React.useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  async function handleCopy() {
    // a denied permission or a non-secure context rejects; that has to be visible
    let next: "copied" | "error" = "copied"

    try {
      await navigator.clipboard.writeText(code)
    } catch {
      next = "error"
    }

    setCopyState(next)
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
    }
    timeoutRef.current = window.setTimeout(() => {
      setCopyState("idle")
      timeoutRef.current = null
    }, COPY_FEEDBACK_DURATION)
  }

  return (
    <div
      data-slot="markdown-code-block"
      data-language={language || undefined}
      data-incomplete={incomplete || undefined}
      className={cn(
        "border-light bg-weakest rounded-component-lg my-3 overflow-hidden border",
        className
      )}
      {...props}
    >
      <div
        data-slot="markdown-code-block-header"
        className="border-light flex items-center justify-between gap-2 border-b py-1 ps-3 pe-1"
      >
        <span
          data-slot="markdown-code-block-language"
          className="text-placeholder text-code-xs font-numeric lowercase"
        >
          {language || "text"}
        </span>
        <Button
          data-slot="markdown-code-block-copy"
          data-copied={copied || undefined}
          data-copy-error={failed || undefined}
          type="button"
          variant="neutral-light"
          appearance="ghost"
          size="sm"
          iconOnly
          aria-label={
            failed ? copyErrorLabel : copied ? copiedLabel : copyLabel
          }
          disabled={incomplete}
          onClick={handleCopy}
        >
          {copied ? (
            <RiCheckLine aria-hidden />
          ) : failed ? (
            <RiErrorWarningLine className="text-error-base" aria-hidden />
          ) : (
            <RiFileCopyLine aria-hidden />
          )}
        </Button>
        <span role="status" className="sr-only">
          {copied ? copiedLabel : failed ? copyErrorLabel : ""}
        </span>
      </div>
      <pre
        data-slot="markdown-code-block-body"
        dir="ltr"
        tabIndex={0}
        className={cn(
          "text-strong text-code-xs font-numeric max-h-96 overflow-auto p-3",
          MARKDOWN_SCROLL_REGION
        )}
      >
        <code>{code}</code>
      </pre>
    </div>
  )
}

function getTextContent(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(getTextContent).join("")
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return getTextContent(node.props.children)
  }
  return ""
}

const LANGUAGE_PATTERN = /(?:^|\s)language-(\S+)/

function MarkdownCode({
  className,
  node,
  children,
  ...props
}: MarkdownElementProps<"code">) {
  // Streamdown marks fenced code with `data-block`; anything else is inline.
  if (!("data-block" in props)) {
    return (
      <MarkdownInlineCode className={className} {...props}>
        {children}
      </MarkdownInlineCode>
    )
  }

  const language = LANGUAGE_PATTERN.exec(className ?? "")?.[1]
  const code = getTextContent(children).replace(/\n$/, "")

  return <MarkdownCodeBlock code={code} language={language} />
}

// Covers every element Streamdown can emit: anything left out falls back to its
// own markup, styled with class names Create UI does not define.
const markdownComponents: Components = {
  a: MarkdownLink,
  blockquote: MarkdownBlockquote,
  code: MarkdownCode,
  h1: MarkdownH1,
  h2: MarkdownH2,
  h3: MarkdownH3,
  h4: MarkdownH4,
  h5: MarkdownH5,
  h6: MarkdownH6,
  hr: MarkdownHr,
  img: MarkdownImage,
  inlineCode: MarkdownInlineCode,
  li: MarkdownLi,
  ol: MarkdownOl,
  p: MarkdownParagraph,
  strong: MarkdownStrong,
  sub: MarkdownSub,
  sup: MarkdownSup,
  table: MarkdownTable,
  tbody: MarkdownTbody,
  td: MarkdownTd,
  th: MarkdownTh,
  thead: MarkdownThead,
  tr: MarkdownTr,
  ul: MarkdownUl,
}

// `contents` keeps this wrapper out of the box tree, so block margins still
// collapse as they would without it.
const MarkdownBlock = React.memo(function MarkdownBlock(props: BlockProps) {
  // Streamdown emits whitespace-only blocks between paragraphs; skipping them
  // keeps `:first-child` / `:last-child` on real content.
  if (!props.content.trim()) return null

  return (
    <div data-slot="markdown-block" className="contents">
      <Block {...props} />
    </div>
  )
})

type MarkdownProps = Omit<React.ComponentProps<"div">, "children"> & {
  children: string
  components?: Components
  isStreaming?: boolean
}

function Markdown({
  children,
  className,
  components,
  isStreaming = false,
  ...props
}: MarkdownProps) {
  // Streamdown compares `components` by key identity, so the merged object has
  // to stay stable across renders.
  const mergedComponents = React.useMemo(
    () => ({ ...markdownComponents, ...components }),
    [components]
  )

  return (
    <div
      data-slot="markdown"
      data-streaming={isStreaming || undefined}
      className={cn(
        // base: size and color inherit from the container
        "w-full min-w-0 whitespace-normal",
        // the first and last block lose their outer margins
        "[&_[data-slot=markdown-block]:first-child>:first-child]:mt-0 [&_[data-slot=markdown-block]:last-child>:last-child]:mb-0",
        className
      )}
      {...props}
    >
      {/* `href` lets React 19 hoist and dedupe this tag into a single element */}
      <style href="createui-markdown" precedence="default">
        {MARKDOWN_CSS}
      </style>
      <Streamdown
        // Always streaming mode: switching modes when a turn settles would
        // remount the whole message.
        mode="streaming"
        BlockComponent={MarkdownBlock}
        animated={MARKDOWN_ANIMATION}
        components={mergedComponents}
        controls={false}
        isAnimating={isStreaming}
        linkSafety={MARKDOWN_LINK_SAFETY}
        parseIncompleteMarkdown={isStreaming}
        rehypePlugins={MARKDOWN_REHYPE_PLUGINS}
      >
        {children}
      </Streamdown>
    </div>
  )
}

export { Markdown, MarkdownCodeBlock, markdownComponents }
export type { Components, MarkdownCodeBlockProps, MarkdownProps }
