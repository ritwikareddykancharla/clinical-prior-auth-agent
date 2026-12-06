import * as React from "react"
import {
  RiCheckboxCircleFill,
  RiCloseLine,
  RiDeleteBinLine,
  RiDownload2Line,
  RiErrorWarningFill,
  RiLoopRightFill,
  RiPauseMiniLine,
  RiPlayMiniFill,
} from "@create-ui/assets/icons"
import { cva, type VariantProps } from "class-variance-authority"

import {
  clampPercentage,
  formatBytes,
  useFileUpload,
  type FileUploadStatus,
  type UploadFile,
  type UseFileUploadOptions,
} from "@/hooks/use-file-upload"
import { cn } from "@/lib/utils"
import { FileFormat } from "@/components/ui/file-format"
import { Button } from "@/components/ui/button"
import { DropzoneContext } from "@/components/ui/dropzone"
import { Progress, type ProgressVariant } from "@/components/ui/progress"

type FileUploadItemSize = "sm" | "lg"

const STATUS_LABEL: Record<FileUploadStatus, string> = {
  queued: "Queued",
  uploading: "Uploading",
  paused: "Paused",
  completed: "Completed",
  error: "Error",
}

const STATUS_TEXT: Record<FileUploadStatus, string> = {
  queued: "text-away-base",
  uploading: "text-primary-base",
  paused: "text-placeholder",
  completed: "text-body",
  error: "text-body",
}

const STATUS_PROGRESS: Record<FileUploadStatus, ProgressVariant> = {
  queued: "away",
  uploading: "primary",
  paused: "neutral-soft",
  completed: "success",
  error: "danger",
}

const ITEM_ICON_SIZE: Record<FileUploadItemSize, string> = {
  sm: "size-5",
  lg: "size-10",
}

const ITEM_CONTENT_PAD: Record<FileUploadItemSize, string> = {
  sm: "p-component-md gap-component-sm",
  lg: "p-component-lg gap-component-md",
}

const ITEM_PAD_VAR: Record<FileUploadItemSize, string> = {
  sm: "var(--spacing-component-md)",
  lg: "var(--spacing-component-lg)",
}

function downloadFile(file: UploadFile) {
  const objectUrl =
    !file.url && file.file ? URL.createObjectURL(file.file) : null
  const url = file.url ?? objectUrl
  if (!url) return
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = file.name
  anchor.rel = "noopener"
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000)
}

function focusAfterRemove(button: HTMLElement) {
  const root = button.closest<HTMLElement>("[data-slot=file-upload]")
  const row = button.closest<HTMLElement>("[data-slot=file-upload-item]")
  if (!root || !row) return
  const rows = Array.from(
    root.querySelectorAll<HTMLElement>("[data-slot=file-upload-item]")
  )
  const index = rows.indexOf(row)
  const neighbour = rows[index + 1] ?? rows[index - 1] ?? null
  requestAnimationFrame(() => {
    const target =
      neighbour?.querySelector<HTMLElement>(
        "[data-slot=file-upload-item-actions] button"
      ) ?? root.querySelector<HTMLElement>("[data-slot=dropzone-trigger]")
    target?.focus()
  })
}

const MORPH_EASE_IN = "cubic-bezier(0.4, 0, 1, 1)"
const MORPH_EASE_OUT = "cubic-bezier(0, 0, 0.2, 1)"

const MORPH_ANIM: Record<
  | "slide-enter"
  | "slide-exit"
  | "fade-enter"
  | "fade-exit"
  | "fade-in"
  | "fade-out",
  { keyframes: Keyframe[]; timing: KeyframeAnimationOptions }
> = {
  "slide-enter": {
    keyframes: [
      { transform: "translateY(-100%)" },
      { transform: "translateY(0)" },
    ],
    timing: {
      duration: 220,
      delay: 200,
      easing: MORPH_EASE_OUT,
      fill: "backwards",
    },
  },
  "slide-exit": {
    keyframes: [
      { transform: "translateY(0)" },
      { transform: "translateY(100%)" },
    ],
    timing: { duration: 180, easing: MORPH_EASE_IN, fill: "forwards" },
  },
  "fade-enter": {
    keyframes: [
      { opacity: 0, transform: "translateY(-0.5rem)" },
      { opacity: 1, transform: "translateY(0)" },
    ],
    timing: {
      duration: 220,
      delay: 200,
      easing: MORPH_EASE_OUT,
      fill: "backwards",
    },
  },
  "fade-exit": {
    keyframes: [
      { opacity: 1, transform: "translateY(0)" },
      { opacity: 0, transform: "translateY(0.5rem)" },
    ],
    timing: { duration: 180, easing: MORPH_EASE_IN, fill: "forwards" },
  },
  "fade-in": {
    keyframes: [{ opacity: 0 }, { opacity: 1 }],
    timing: {
      duration: 200,
      delay: 80,
      easing: MORPH_EASE_OUT,
      fill: "backwards",
    },
  },
  "fade-out": {
    keyframes: [{ opacity: 1 }, { opacity: 0 }],
    timing: { duration: 160, easing: MORPH_EASE_IN, fill: "forwards" },
  },
}

type MorphKind = keyof typeof MORPH_ANIM

function MorphPart({
  kind,
  className,
  ...props
}: React.ComponentProps<"div"> & { kind: MorphKind | null }) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el || !kind) return
    const { keyframes, timing } = MORPH_ANIM[kind]
    const animation = el.animate(keyframes, timing)
    return () => animation.cancel()
  }, [kind])
  return <div ref={ref} className={className} {...props} />
}

function useReducedMotion() {
  const [reduced, setReduced] = React.useState(false)
  React.useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReduced(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])
  return reduced
}

function useFlipX<T extends HTMLElement>(disabled: boolean) {
  const ref = React.useRef<T>(null)
  const prevLeftRef = React.useRef<number | null>(null)
  React.useLayoutEffect(() => {
    const el = ref.current
    const previous = prevLeftRef.current
    const left = el ? el.offsetLeft : null
    prevLeftRef.current = left
    if (disabled || el == null || left == null || previous == null) return
    const dx = previous - left
    if (Math.abs(dx) < 10) return
    el.animate(
      [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }],
      { duration: 280, easing: "ease-out" }
    )
  })
  return ref
}

function useCompletionSlide() {
  const { status, value } = useFileUploadItemContext()
  const { reducedMotion } = useFileUploadContext()
  const [sliding, setSliding] = React.useState(false)
  const atFull = status === "uploading" && clampPercentage(value) >= 100
  React.useEffect(() => {
    if (!atFull || reducedMotion) {
      setSliding(false)
      return
    }
    const timer = setTimeout(() => setSliding(true), 450)
    return () => clearTimeout(timer)
  }, [atFull, reducedMotion])
  return sliding
}

type Announcement = { text: string; assertive: boolean }

function useStatusAnnouncements(files: UploadFile[]) {
  const previousRef = React.useRef(
    new Map<string, { status: FileUploadStatus; name: string }>()
  )
  const [message, setMessage] = React.useState<Announcement | null>(null)
  React.useEffect(() => {
    const previous = previousRef.current
    const next = new Map<string, { status: FileUploadStatus; name: string }>()
    let polite: string | null = null
    let assertive: string | null = null
    for (const file of files) {
      next.set(file.id, { status: file.status, name: file.name })
      if (previous.get(file.id)?.status !== file.status) {
        if (file.status === "completed") {
          polite = `${file.name} uploaded`
        } else if (file.status === "error") {
          assertive = `${file.name} failed to upload${file.error ? `: ${file.error}` : ""}`
        }
      }
    }
    for (const [id, info] of previous) {
      if (!next.has(id)) polite = `${info.name} removed`
    }
    previousRef.current = next
    if (assertive) setMessage({ text: assertive, assertive: true })
    else if (polite) setMessage({ text: polite, assertive: false })
  }, [files])
  return message
}

function FileUploadAnnouncer({ message }: { message: Announcement | null }) {
  return (
    <>
      <span
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {message && !message.assertive ? message.text : ""}
      </span>
      <span
        className="sr-only"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
      >
        {message && message.assertive ? message.text : ""}
      </span>
    </>
  )
}

type FileUploadContextValue = ReturnType<typeof useFileUpload> & {
  reducedMotion: boolean
  size: FileUploadItemSize
  completedActions?: boolean
  onReplace?: (file: UploadFile) => void
  onDownload?: (file: UploadFile) => void
}

const FileUploadContext = React.createContext<FileUploadContextValue | null>(
  null
)

function useFileUploadContext() {
  const context = React.useContext(FileUploadContext)
  if (!context) {
    throw new Error("FileUpload parts must be used within <FileUpload>.")
  }
  return context
}

type FileUploadItemContextValue = {
  file?: UploadFile
  status: FileUploadStatus
  value: number
  size: FileUploadItemSize
  transitionFrom: FileUploadStatus | null
}

const FileUploadItemContext =
  React.createContext<FileUploadItemContextValue | null>(null)

function useFileUploadItemContext() {
  const context = React.useContext(FileUploadItemContext)
  if (!context) {
    throw new Error(
      "FileUploadItem parts must be used within <FileUploadItem>."
    )
  }
  return context
}

type FileUploadProps = Omit<
  React.ComponentProps<"div">,
  keyof UseFileUploadOptions | "onChange"
> &
  UseFileUploadOptions & {
    size?: FileUploadItemSize
    completedActions?: boolean
    onReplace?: (file: UploadFile) => void
    onDownload?: (file: UploadFile) => void
  }

function FileUpload({
  className,
  size = "lg",
  completedActions,
  defaultFiles,
  files,
  onFilesChange,
  multiple,
  accept,
  maxSize,
  maxFiles,
  disabled,
  onFileAccept,
  onFileReject,
  onRemove,
  onPause,
  onResume,
  onUpload,
  onReplace,
  onDownload,
  children,
  ...props
}: FileUploadProps) {
  const api = useFileUpload({
    defaultFiles,
    files,
    onFilesChange,
    multiple,
    accept,
    maxSize,
    maxFiles,
    disabled,
    onFileAccept,
    onFileReject,
    onRemove,
    onPause,
    onResume,
    onUpload,
  })
  const reducedMotion = useReducedMotion()
  const announcement = useStatusAnnouncements(api.files)

  return (
    <DropzoneContext.Provider
      value={{
        accept,
        maxSize,
        multiple,
        disabled,
        error: api.rejectionMessage != null,
        errorMessage: api.rejectionMessage,
        onFilesAccepted: api.onFilesAccepted,
        onFileReject,
      }}
    >
      <FileUploadContext.Provider
        value={{
          ...api,
          size,
          completedActions,
          onReplace,
          onDownload,
          reducedMotion,
        }}
      >
        <div
          data-slot="file-upload"
          className={cn(
            "gap-section-sm flex w-full flex-col items-start",
            className
          )}
          {...props}
        >
          {children}
          <FileUploadAnnouncer message={announcement} />
        </div>
      </FileUploadContext.Provider>
    </DropzoneContext.Provider>
  )
}

type FileUploadListProps = Omit<React.ComponentProps<"div">, "children"> & {
  children?: React.ReactNode | ((file: UploadFile) => React.ReactNode)
}

function FileUploadList({
  className,
  children,
  ...props
}: FileUploadListProps) {
  const { files } = useFileUploadContext()
  const isManaged = children == null || typeof children === "function"

  if (isManaged && files.length === 0) return null

  let content: React.ReactNode
  if (typeof children === "function") {
    content = files.map((file) => children(file))
  } else if (children != null) {
    content = children
  } else {
    content = files.map((file) => <FileUploadItem key={file.id} file={file} />)
  }

  return (
    <div
      data-slot="file-upload-list"
      className={cn("gap-section-sm flex w-full flex-col", className)}
      {...props}
    >
      {content}
    </div>
  )
}

const fileUploadItemVariants = cva([
  // base
  "relative w-full overflow-hidden rounded-xl border bg-static shadow-neutral-xs",
  // idle
  "border-weak",
  // error
  "data-[status=error]:border-error-base data-[status=error]:bg-error-weakest",
])

type FileUploadItemProps = Omit<React.ComponentProps<"div">, "children"> & {
  file?: UploadFile
  status?: FileUploadStatus
  value?: number
  size?: FileUploadItemSize
  children?: React.ReactNode
}

function FileUploadItem({
  className,
  file,
  status,
  value,
  size,
  children,
  ...props
}: FileUploadItemProps) {
  const {
    size: contextSize,
    completedActions,
    onReplace,
    onDownload,
    reducedMotion,
  } = useFileUploadContext()
  const resolvedStatus = file?.status ?? status ?? "queued"
  const resolvedValue = file?.progress ?? value ?? 0
  const resolvedSize = size ?? contextSize ?? "lg"
  const hasActionBar =
    resolvedSize !== "sm" &&
    resolvedStatus === "completed" &&
    !children &&
    Boolean(completedActions || onReplace || onDownload)

  const [barOpen, setBarOpen] = React.useState(hasActionBar)
  const [barSlid, setBarSlid] = React.useState(hasActionBar)
  const hadActionBar = React.useRef(hasActionBar)
  React.useEffect(() => {
    const was = hadActionBar.current
    hadActionBar.current = hasActionBar
    if (hasActionBar && !was) {
      if (reducedMotion) {
        setBarOpen(true)
        setBarSlid(true)
        return
      }
      setBarOpen(false)
      setBarSlid(false)
      const timer = setTimeout(() => {
        setBarOpen(true)
        requestAnimationFrame(() => setBarSlid(true))
      }, 700)
      return () => clearTimeout(timer)
    }
    if (!hasActionBar) {
      setBarOpen(false)
      setBarSlid(false)
    }
  }, [hasActionBar, reducedMotion])

  const shellRef = React.useRef<HTMLDivElement>(null)
  const [statusFrom, setStatusFrom] = React.useState<{
    current: FileUploadStatus
    from: FileUploadStatus | null
  }>({ current: resolvedStatus, from: null })
  if (statusFrom.current !== resolvedStatus) {
    setStatusFrom({ current: resolvedStatus, from: statusFrom.current })
  }
  React.useEffect(() => {
    if (statusFrom.from == null) return
    const timer = setTimeout(
      () => setStatusFrom((prev) => ({ ...prev, from: null })),
      460
    )
    return () => clearTimeout(timer)
  }, [statusFrom.from])

  const contentRef = React.useRef<HTMLDivElement>(null)
  const [height, setHeight] = React.useState<number>()
  React.useEffect(() => {
    const el = contentRef.current
    const shell = shellRef.current
    if (!el || !shell) return
    const measure = () =>
      setHeight(el.offsetHeight + (shell.offsetHeight - shell.clientHeight))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <FileUploadItemContext.Provider
      value={{
        file,
        status: resolvedStatus,
        value: resolvedValue,
        size: resolvedSize,
        transitionFrom: statusFrom.from,
      }}
    >
      <div
        ref={shellRef}
        data-slot="file-upload-item"
        data-status={resolvedStatus}
        data-size={resolvedSize}
        style={height != null ? { height } : undefined}
        className={cn(
          fileUploadItemVariants(),
          "transition-[height] duration-300 ease-out motion-reduce:transition-none",
          barOpen && "bg-weak",
          className
        )}
        {...props}
      >
        <div
          ref={contentRef}
          className={cn(
            "flex w-full flex-col",
            !hasActionBar && cn("relative", ITEM_CONTENT_PAD[resolvedSize])
          )}
        >
          {children ??
            (hasActionBar ? (
              <FileUploadItemCompleted open={barOpen} slid={barSlid} />
            ) : (
              <FileUploadItemDefault />
            ))}
        </div>
      </div>
    </FileUploadItemContext.Provider>
  )
}

function FileUploadItemCompleted({
  open,
  slid,
}: {
  open: boolean
  slid: boolean
}) {
  const { file } = useFileUploadItemContext()
  const { completedActions, onReplace, onDownload, replaceFile } =
    useFileUploadContext()
  const showChange = Boolean(completedActions || onReplace)
  const showDownload = Boolean(completedActions || onDownload)

  return (
    <>
      <div className="bg-static p-component-lg relative z-10 flex w-full flex-col rounded-xl">
        <FileUploadItemMain>
          <FileUploadItemIcon />
          <FileUploadItemContent>
            <FileUploadItemHeader>
              <FileUploadItemName />
              <FileUploadItemDefaultActions />
            </FileUploadItemHeader>
            <FileUploadItemFooter>
              <FileUploadItemStatus />
              <FileUploadItemMeta />
            </FileUploadItemFooter>
          </FileUploadItemContent>
        </FileUploadItemMain>
      </div>
      {open && (
        <div className="overflow-hidden">
          <div
            className={cn(
              "p-component-sm flex w-full items-center gap-2 transition-transform duration-300 ease-out motion-reduce:transition-none",
              slid ? "translate-y-0" : "-translate-y-full"
            )}
          >
            {showChange && file && (
              <Button
                variant="neutral-solid"
                appearance="soft"
                size="md"
                className="flex-1"
                onClick={() =>
                  onReplace ? onReplace(file) : replaceFile(file.id)
                }
              >
                Change
              </Button>
            )}
            {showDownload && file && (
              <Button
                variant="neutral-solid"
                size="md"
                className="flex-1"
                onClick={() =>
                  onDownload ? onDownload(file) : downloadFile(file)
                }
              >
                Download
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  )
}

function FileUploadItemDefault() {
  const { size } = useFileUploadItemContext()
  return size === "sm" ? (
    <FileUploadItemDefaultSm />
  ) : (
    <FileUploadItemDefaultLg />
  )
}

function FileUploadItemStatusSm() {
  const { status, value, transitionFrom } = useFileUploadItemContext()
  const { reducedMotion } = useFileUploadContext()
  const entering = transitionFrom != null && !reducedMotion

  const isMeter = (s: FileUploadStatus) => s === "uploading" || s === "paused"
  const hasInline = (s: FileUploadStatus) => isMeter(s) || s === "queued"

  const renderInline = (s: FileUploadStatus) => {
    if (isMeter(s)) {
      return (
        <>
          <Progress
            type="circle"
            variant={STATUS_PROGRESS[s]}
            size="md"
            value={value}
            className="shrink-0 transition-colors motion-reduce:transition-none"
          />
          <span
            className={cn(
              "shrink-0 transition-colors motion-reduce:transition-none",
              STATUS_TEXT[s]
            )}
          >
            {Math.round(value)}%
          </span>
        </>
      )
    }
    if (s === "queued") {
      return <span className={cn("shrink-0", STATUS_TEXT[s])}>Queued</span>
    }
    return null
  }

  const slotClass =
    "gap-component-xs text-ui-control-md flex min-h-5 items-center font-medium tabular-nums"

  const bothMeter =
    entering &&
    isMeter(status) &&
    transitionFrom != null &&
    isMeter(transitionFrom)
  if (isMeter(status) && (bothMeter || !entering)) {
    return (
      <div className={cn(slotClass, "shrink-0")}>{renderInline(status)}</div>
    )
  }

  const morphing = entering && (hasInline(status) || hasInline(transitionFrom!))
  if (!hasInline(status) && !morphing) return null

  return (
    <div className="relative grid shrink-0 overflow-hidden">
      <MorphPart
        key={`sm-status-${status}`}
        kind={morphing ? "slide-enter" : null}
        className={cn(slotClass, "[grid-area:1/1]")}
      >
        {renderInline(status)}
      </MorphPart>
      {morphing && transitionFrom != null && (
        <MorphPart
          key={`sm-status-from-${transitionFrom}`}
          kind="slide-exit"
          aria-hidden
          className={cn(slotClass, "[grid-area:1/1]")}
        >
          {renderInline(transitionFrom)}
        </MorphPart>
      )}
    </div>
  )
}

function FileUploadItemDefaultSm() {
  const { file, status, transitionFrom } = useFileUploadItemContext()
  const { reducedMotion } = useFileUploadContext()
  const active = status === "uploading" || status === "paused"
  const sliding = useCompletionSlide()

  return (
    <>
      {active && <FileUploadItemBackground sliding={sliding} />}
      <div className="gap-component-sm relative flex w-full items-center">
        <div className="gap-component-xs flex min-w-0 flex-1 items-center">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <FileUploadItemIcon />
            <FileUploadItemName className="flex-initial" />
            {status === "completed" && (
              <MorphPart
                key="sm-check"
                kind={
                  transitionFrom != null && !reducedMotion ? "fade-enter" : null
                }
                className="flex shrink-0"
              >
                <RiCheckboxCircleFill className="text-success-base size-4" />
              </MorphPart>
            )}
          </div>
          <FileUploadItemStatusSm />
        </div>
        <FileUploadItemDefaultActions />
      </div>
      {status === "error" && (
        <div className="gap-component-xs flex w-full items-center">
          <RiErrorWarningFill className="text-error-base size-4 shrink-0" />
          <p className="text-paragraph-xs text-body min-w-0 flex-1">
            {file?.error ?? "Error"}
          </p>
        </div>
      )}
    </>
  )
}

function FileUploadItemDefaultLg() {
  const { status } = useFileUploadItemContext()
  const active = status === "uploading" || status === "paused"
  const sliding = useCompletionSlide()

  return (
    <>
      {active && <FileUploadItemBackground sliding={sliding} />}
      <FileUploadItemMain>
        <FileUploadItemIcon />
        <FileUploadItemContent>
          <FileUploadItemHeader>
            <FileUploadItemName />
            <FileUploadItemDefaultActions />
          </FileUploadItemHeader>
          <FileUploadItemFooter>
            <FileUploadItemStatus />
            <FileUploadItemMeta />
          </FileUploadItemFooter>
        </FileUploadItemContent>
      </FileUploadItemMain>
      {active && <FileUploadItemProgress sliding={sliding} />}
    </>
  )
}

function FileUploadItemDefaultActions() {
  const { file, status, transitionFrom, size } = useFileUploadItemContext()
  const {
    removeFile,
    retryFile,
    pauseFile,
    resumeFile,
    reducedMotion,
    completedActions,
    onReplace,
    onDownload,
    replaceFile,
  } = useFileUploadContext()

  if (!file) return null

  const actionsFor = (target: FileUploadStatus) => {
    if (target === "completed") {
      if (size === "sm") {
        const showChange = Boolean(completedActions || onReplace)
        const showDownload = Boolean(completedActions || onDownload)
        return (
          <>
            {showChange && (
              <FileUploadActionButton
                appearance="soft"
                aria-label="Change"
                onClick={() =>
                  onReplace ? onReplace(file) : replaceFile(file.id)
                }
              >
                <RiLoopRightFill />
              </FileUploadActionButton>
            )}
            {showDownload && (
              <FileUploadActionButton
                appearance="soft"
                aria-label="Download"
                onClick={() =>
                  onDownload ? onDownload(file) : downloadFile(file)
                }
              >
                <RiDownload2Line />
              </FileUploadActionButton>
            )}
            <FileUploadActionButton
              variant="danger"
              appearance="soft"
              aria-label="Remove"
              onClick={(event) => {
                focusAfterRemove(event.currentTarget)
                removeFile(file.id)
              }}
            >
              <RiDeleteBinLine />
            </FileUploadActionButton>
          </>
        )
      }
      return (
        <FileUploadActionButton
          variant="danger"
          appearance="soft"
          aria-label="Remove"
          onClick={(event) => {
            focusAfterRemove(event.currentTarget)
            removeFile(file.id)
          }}
        >
          <RiDeleteBinLine />
        </FileUploadActionButton>
      )
    }
    return (
      <>
        {target === "error" ? (
          <Button
            variant="danger"
            appearance="soft"
            size="xs"
            shape="pill"
            onClick={() => retryFile(file.id)}
          >
            Retry
          </Button>
        ) : (
          <FileUploadActionButton
            appearance="soft"
            aria-label={
              target === "uploading"
                ? "Pause"
                : target === "paused"
                  ? "Resume"
                  : "Start"
            }
            onClick={() =>
              target === "uploading" ? pauseFile(file.id) : resumeFile(file.id)
            }
          >
            {target === "uploading" ? <RiPauseMiniLine /> : <RiPlayMiniFill />}
          </FileUploadActionButton>
        )}
        <FileUploadActionButton
          appearance="ghost"
          aria-label="Remove"
          onClick={(event) => {
            focusAfterRemove(event.currentTarget)
            removeFile(file.id)
          }}
        >
          <RiCloseLine />
        </FileUploadActionButton>
      </>
    )
  }

  const isCompleted = status === "completed"
  const morph =
    transitionFrom != null &&
    !reducedMotion &&
    isCompleted !== (transitionFrom === "completed")

  if (!morph) {
    return (
      <div className="flex shrink-0 items-center justify-end">
        <FileUploadItemActions>{actionsFor(status)}</FileUploadItemActions>
      </div>
    )
  }

  return (
    <div className="relative flex shrink-0 items-center justify-end">
      <MorphPart
        key={`from-${transitionFrom}`}
        kind="fade-out"
        aria-hidden
        className="pointer-events-none flex"
      >
        <FileUploadItemActions>
          {actionsFor(transitionFrom!)}
        </FileUploadItemActions>
      </MorphPart>
      <MorphPart
        key={isCompleted ? "completed" : "active"}
        kind="fade-in"
        className="absolute top-0 right-0 flex"
      >
        <FileUploadItemActions>{actionsFor(status)}</FileUploadItemActions>
      </MorphPart>
    </div>
  )
}

function FileUploadActionButton({
  variant = "neutral-solid",
  appearance = "ghost",
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      iconOnly
      variant={variant}
      appearance={appearance}
      size="xs"
      shape="pill"
      {...props}
    />
  )
}

function FileUploadItemBackground({
  className,
  sliding = false,
  ...props
}: React.ComponentProps<"div"> & { sliding?: boolean }) {
  const { status, value, size } = useFileUploadItemContext()
  const uploading = status === "uploading"
  const padVar = ITEM_PAD_VAR[size]
  const pct = clampPercentage(value)
  const width =
    pct >= 100
      ? "100%"
      : `calc(${padVar} + ${pct / 100} * (100% - 2 * ${padVar}))`
  return (
    <div
      data-slot="file-upload-item-background"
      aria-hidden
      className={cn(
        "border-weak pointer-events-none absolute inset-y-0 left-0 border-r border-dashed transition-[width,transform] duration-[400ms] motion-reduce:transition-none",
        uploading
          ? "from-weakest to-primary-weakest bg-gradient-to-r from-25%"
          : "bg-weakest",
        className
      )}
      style={{
        width,
        transitionTimingFunction:
          "cubic-bezier(0, 0, 0.2, 1), cubic-bezier(0.4, 0, 1, 1)",
        ...(sliding && { transform: "translateX(100%)" }),
      }}
      {...props}
    >
      {uploading && size !== "sm" && (
        <span className="from-primary-alpha-0 via-primary-alpha-24 to-primary-alpha-0 absolute -right-px bottom-0 h-[38px] w-px bg-gradient-to-b" />
      )}
    </div>
  )
}

function FileUploadItemMain({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="file-upload-item-main"
      className={cn(
        "gap-component-md relative flex w-full items-center",
        className
      )}
      {...props}
    />
  )
}

function FileUploadItemIcon({
  className,
  format,
  ...props
}: Omit<React.ComponentProps<typeof FileFormat>, "format"> & {
  format?: string
}) {
  const { file, size } = useFileUploadItemContext()
  return (
    <FileFormat
      data-slot="file-upload-item-icon"
      format={format ?? file?.format ?? "FILE"}
      className={cn("shrink-0", ITEM_ICON_SIZE[size], className)}
      {...props}
    />
  )
}

function FileUploadItemContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="file-upload-item-content"
      className={cn("gap-component-xs flex min-w-0 flex-1 flex-col", className)}
      {...props}
    />
  )
}

function FileUploadItemHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="file-upload-item-header"
      className={cn("gap-component-sm flex items-start", className)}
      {...props}
    />
  )
}

function FileUploadItemName({
  className,
  children,
  ...props
}: React.ComponentProps<"p">) {
  const { file } = useFileUploadItemContext()
  return (
    <p
      data-slot="file-upload-item-name"
      className={cn(
        "text-ui-control-md text-strongest min-w-0 flex-1 truncate font-semibold",
        className
      )}
      {...props}
    >
      {children ?? file?.name}
    </p>
  )
}

function FileUploadItemActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="file-upload-item-actions"
      className={cn("gap-component-xs flex shrink-0 items-center", className)}
      {...props}
    />
  )
}

function FileUploadItemFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="file-upload-item-footer"
      className={cn("gap-component-sm flex min-w-0 items-center", className)}
      {...props}
    />
  )
}

function FileUploadItemStatus({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  const { file, status, value, transitionFrom } = useFileUploadItemContext()
  const { reducedMotion } = useFileUploadContext()
  const entering = transitionFrom != null && !reducedMotion

  const isMeter = (s: FileUploadStatus) => s === "uploading" || s === "paused"
  const partial =
    entering &&
    isMeter(status) &&
    transitionFrom != null &&
    isMeter(transitionFrom)
  const useMeter = isMeter(status) && (partial || !entering)

  const meterRef = useFlipX<HTMLDivElement>(reducedMotion)

  const renderLine = (s: FileUploadStatus) => {
    const flag = s === "completed" ? "check" : s === "error" ? "error" : null
    const spinner = s === "uploading" || s === "paused"
    const text = s === "error" && file?.error ? file.error : STATUS_LABEL[s]
    return (
      <>
        {flag === "check" && (
          <RiCheckboxCircleFill className="text-success-base size-4 shrink-0" />
        )}
        {flag === "error" && (
          <RiErrorWarningFill className="text-error-base size-4 shrink-0" />
        )}
        <span className="min-w-0 truncate">{text}</span>
        {spinner && (
          <Progress
            type="circle"
            variant={STATUS_PROGRESS[s]}
            size="md"
            value={value}
            className="shrink-0"
          />
        )}
        {spinner && <span className="shrink-0">{Math.round(value)}%</span>}
      </>
    )
  }

  const lineClass =
    "gap-component-xs flex min-h-5 min-w-0 items-center [grid-area:1/1]"

  const renderWholeLine = (morphing: boolean) => (
    <div className="relative grid min-w-0 overflow-hidden">
      <MorphPart
        key={`line-${status}`}
        kind={morphing ? "slide-enter" : null}
        className={cn(lineClass, STATUS_TEXT[status])}
      >
        {renderLine(status)}
      </MorphPart>
      {morphing && transitionFrom != null && (
        <MorphPart
          key={`line-from-${transitionFrom}`}
          kind="slide-exit"
          aria-hidden
          className={cn(lineClass, STATUS_TEXT[transitionFrom])}
        >
          {renderLine(transitionFrom)}
        </MorphPart>
      )}
    </div>
  )

  const renderMeterLine = (morphing: boolean) => (
    <div className="gap-component-xs flex min-h-5 min-w-0 items-center">
      <div className="relative grid min-w-0 overflow-hidden">
        <MorphPart
          key={`label-${status}`}
          kind={morphing ? "slide-enter" : null}
          className={cn("truncate [grid-area:1/1]", STATUS_TEXT[status])}
        >
          {STATUS_LABEL[status]}
        </MorphPart>
        {morphing && transitionFrom != null && (
          <MorphPart
            key={`label-from-${transitionFrom}`}
            kind="slide-exit"
            aria-hidden
            className={cn(
              "truncate [grid-area:1/1]",
              STATUS_TEXT[transitionFrom]
            )}
          >
            {STATUS_LABEL[transitionFrom]}
          </MorphPart>
        )}
      </div>
      <div
        ref={meterRef}
        className="gap-component-xs flex shrink-0 items-center"
      >
        <Progress
          type="circle"
          variant={STATUS_PROGRESS[status]}
          size="md"
          value={value}
          className="shrink-0 transition-colors motion-reduce:transition-none"
        />
        <span
          className={cn(
            "shrink-0 transition-colors motion-reduce:transition-none",
            STATUS_TEXT[status]
          )}
        >
          {Math.round(value)}%
        </span>
      </div>
    </div>
  )

  return (
    <div
      data-slot="file-upload-item-status"
      className={cn(
        "text-paragraph-xs min-w-0 tabular-nums",
        STATUS_TEXT[status],
        className
      )}
      {...props}
    >
      {children ??
        (useMeter ? renderMeterLine(partial) : renderWholeLine(entering))}
    </div>
  )
}

function FileUploadItemMeta({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  const { file, status, value } = useFileUploadItemContext()
  const { reducedMotion } = useFileUploadContext()

  let text: React.ReactNode = children
  if (text == null && file) {
    const showLoaded =
      status === "queued" || status === "uploading" || status === "paused"
    text = showLoaded
      ? `${formatBytes((file.size * clampPercentage(value)) / 100)} of ${formatBytes(file.size)}`
      : formatBytes(file.size)
  }

  const metaRef = useFlipX<HTMLDivElement>(reducedMotion)

  if (text == null) return null

  return (
    <div
      ref={metaRef}
      data-slot="file-upload-item-meta"
      className={cn(
        "text-paragraph-xs text-placeholder gap-component-sm flex max-w-[55%] shrink-0 items-center tabular-nums",
        className
      )}
      {...props}
    >
      <span aria-hidden className="shrink-0">
        •
      </span>
      <span className="min-w-0 truncate">{text}</span>
    </div>
  )
}

function FileUploadItemProgress({
  className,
  sliding = false,
  style,
  ...props
}: Omit<React.ComponentProps<typeof Progress>, "type" | "value"> & {
  sliding?: boolean
}) {
  const { status, value, size } = useFileUploadItemContext()
  const padVar = ITEM_PAD_VAR[size]
  return (
    <Progress
      data-slot="file-upload-item-progress"
      type="line"
      appearance={status === "paused" ? "solid" : "gradient"}
      variant={STATUS_PROGRESS[status]}
      size="md"
      shape="round"
      value={value}
      duration={400}
      className={cn(
        "transition-transform duration-[400ms] ease-in motion-reduce:transition-none",
        className
      )}
      style={{
        ...style,
        ...(sliding && {
          transform: `translateX(calc(100% + 2 * ${padVar}))`,
        }),
      }}
      {...props}
    />
  )
}

export {
  FileUpload,
  FileUploadList,
  FileUploadItem,
  FileUploadItemBackground,
  FileUploadItemMain,
  FileUploadItemIcon,
  FileUploadItemContent,
  FileUploadItemHeader,
  FileUploadItemName,
  FileUploadItemActions,
  FileUploadItemFooter,
  FileUploadItemStatus,
  FileUploadItemMeta,
  FileUploadItemProgress,
  fileUploadItemVariants,
  useFileUpload,
}

export type {
  FileUploadProps,
  FileUploadListProps,
  FileUploadItemProps,
  FileUploadItemSize,
  FileUploadStatus,
  UploadFile,
}
