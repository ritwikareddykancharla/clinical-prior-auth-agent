"use client"

import * as React from "react"
import {
  RiArrowRightLine,
  RiErrorWarningFill,
  RiErrorWarningLine,
} from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"
import { Slot } from "radix-ui"

import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"

type StepperOrientation = "horizontal" | "vertical"
type StepperSize = "sm" | "md"
type StepperStatus = "active" | "completed" | "error" | "locked"
type StepperLayout = "default" | "compact" | "badge"
type StepperTextTone = "default" | "accent" | "inherit"

function layoutTextTone(layout: StepperLayout): StepperTextTone {
  if (layout === "compact") return "accent"
  if (layout === "badge") return "inherit"
  return "default"
}

type StepperIconVariant =
  | "primary"
  | "info"
  | "success"
  | "error"
  | "neutral-light"
  | "neutral-solid"
type StepperIconAppearance = "soft" | "outline" | "solid"
type StepperIconShape = "rounded" | "pill"
type StepperIconSize = "sm" | "md"
type StepperIconStep = "main" | "sub"

type StepperDotVariant = "neutral" | "primary" | "inverse"
type StepperDotAppearance = "solid" | "outline"
type StepperDotShape = "circle" | "pill" | "bar"
type StepperDotSize = "xs" | "sm" | "md"

type StepperContextValue = {
  orientation: StepperOrientation
  size: StepperSize
  layout: StepperLayout
}

const StepperContext = React.createContext<StepperContextValue | null>(null)

function useStepperContext(): StepperContextValue {
  return (
    React.useContext(StepperContext) ?? {
      orientation: "vertical",
      size: "sm",
      layout: "default",
    }
  )
}

type StepperItemContextValue = {
  status: StepperStatus
  disabled: boolean
  variant?: StepperIconVariant
}

const StepperItemContext = React.createContext<StepperItemContextValue | null>(
  null
)

function useStepperItemContext(): StepperItemContextValue {
  return (
    React.useContext(StepperItemContext) ?? {
      status: "locked",
      disabled: false,
    }
  )
}

const stepperVariants = cva(
  "flex [&>li:last-child_[data-slot=stepper-line]]:hidden w-full",
  {
    variants: {
      orientation: {
        vertical: "flex-col",
        horizontal: "flex-row items-start",
      },
      size: { sm: "", md: "" },
      layout: { default: "", compact: "", badge: "" },
    },
    compoundVariants: [
      { orientation: "vertical", size: "sm", className: "gap-component-sm" },
      { orientation: "vertical", size: "md", className: "gap-component-lg" },
      { orientation: "horizontal", size: "sm", className: "gap-component-lg" },
      { orientation: "horizontal", size: "md", className: "gap-section-lg" },
      { layout: "compact", className: "gap-component-lg" },
      { layout: "badge", className: "gap-2.5" },
      // Vertical compact (mobile): tighten the row gap so the per-item
      // connector reads as continuous between steps.
      {
        orientation: "vertical",
        layout: "compact",
        className: "gap-component-sm",
      },
    ],
    defaultVariants: {
      orientation: "vertical",
      size: "sm",
      layout: "default",
    },
  }
)

const stepperItemVariants = cva("group/stepper-item relative flex", {
  variants: {
    orientation: {
      vertical: "flex-row items-start gap-component-lg",
      horizontal: "min-w-0 flex-1 flex-col gap-component-lg",
    },
    layout: {
      default: "",
      compact: "",
      badge: "",
    },
    size: { sm: "", md: "" },
  },
  defaultVariants: {
    orientation: "vertical",
    layout: "default",
    size: "sm",
  },
})

const stepperTriggerVariants = cva(
  [
    // base
    "group/stepper-trigger inline-flex gap-2 text-left outline-none",
    // disabled
    "aria-disabled:pointer-events-none disabled:pointer-events-none",
    // focus-visible
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-base",
    // svg
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      orientation: {
        vertical: "flex-row",
        horizontal: "flex-col",
      },
    },
    defaultVariants: { orientation: "vertical" },
  }
)

const stepperIconVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "text-primary-strong",
        info: "text-info-strong",
        success: "text-success-strong",
        error: "text-error-strong",
        "neutral-light": "text-body",
        "neutral-solid": "text-strongest",
      },
      appearance: {
        soft: "",
        outline: "border bg-static",
        solid:
          "text-static bg-gradient-to-b outline-2 outline-offset-2 outline-weak shadow-component-icon-wrapper",
      },
    },
    compoundVariants: [
      // ── Soft ──
      {
        variant: "primary",
        appearance: "soft",
        className: "bg-primary-weakest",
      },
      { variant: "info", appearance: "soft", className: "bg-info-weak" },
      { variant: "success", appearance: "soft", className: "bg-success-weak" },
      { variant: "error", appearance: "soft", className: "bg-error-weak" },
      { variant: "neutral-light", appearance: "soft", className: "bg-weak" },
      {
        variant: "neutral-solid",
        appearance: "soft",
        className: "bg-weak text-strongest",
      },
      // ── Outline: white fill, colored border ──
      {
        variant: "primary",
        appearance: "outline",
        className: "border-primary-strong",
      },
      {
        variant: "info",
        appearance: "outline",
        className: "border-info-strong",
      },
      {
        variant: "success",
        appearance: "outline",
        className: "border-success-strong",
      },
      {
        variant: "error",
        appearance: "outline",
        className: "border-error-strong",
      },
      {
        variant: "neutral-light",
        appearance: "outline",
        className: "border-light",
      },
      {
        variant: "neutral-solid",
        appearance: "outline",
        className: "border-stable-base",
      },
      // ── Solid  ──
      {
        variant: "primary",
        appearance: "solid",
        className: "from-primary-base to-primary-strongest",
      },
      {
        variant: "info",
        appearance: "solid",
        className: "from-info-base to-info-strongest",
      },
      {
        variant: "success",
        appearance: "solid",
        className: "from-success-base to-success-strongest",
      },
      {
        variant: "error",
        appearance: "solid",
        className: "from-error-base to-error-strongest",
      },
      {
        variant: "neutral-solid",
        appearance: "solid",
        className: "from-stable-base to-stable-strongest",
      },
      {
        variant: "neutral-light",
        appearance: "solid",
        className: "from-weakest to-medium text-body",
      },
    ],
    defaultVariants: {
      variant: "neutral-light",
      appearance: "solid",
    },
  }
)

function stepperIconMainBox(
  size: StepperIconSize,
  shape: StepperIconShape
): string {
  const pill = shape === "pill"
  return size === "md"
    ? cn(
        "size-9 text-ui-control-lg [&_svg]:size-4",
        pill ? "rounded-full" : "rounded-xl"
      )
    : cn(
        "size-6 text-ui-control-md [&_svg]:size-3",
        pill ? "rounded-full" : "rounded-lg"
      )
}

function stepperIconSubOuter(size: StepperIconSize): string {
  return size === "md" ? "size-9" : "size-6"
}
function stepperIconSubInner(
  size: StepperIconSize,
  shape: StepperIconShape
): string {
  const pill = shape === "pill"
  return size === "md"
    ? cn("size-5", pill ? "rounded-full" : "rounded-md")
    : cn("size-3", pill ? "rounded-full" : "rounded-sm")
}

function stepStatusToIconVariant(status: StepperStatus): StepperIconVariant {
  switch (status) {
    case "active":
      return "info"
    case "completed":
      return "success"
    case "error":
      return "error"
    default:
      return "neutral-light"
  }
}

const stepperDotVariants = cva(
  "inline-block shrink-0 rounded-full outline-transparent outline-offset-0",
  {
    variants: {
      variant: { neutral: "", primary: "", inverse: "" },
      appearance: { solid: "", outline: "" },
      active: { true: "", false: "" },
      highlighted: { true: "", false: "" },
      shape: { circle: "", pill: "", bar: "" },
      size: { xs: "outline-1", sm: "outline-1", md: "outline-2" },
    },
    compoundVariants: [
      { appearance: "outline", size: "xs", className: "border-1" },
      { appearance: "outline", size: "md", className: "border-2" },
      { appearance: "outline", size: "sm", className: "border-1" },
      {
        shape: "bar",
        appearance: "outline",
        size: "md",
        className: "border-1",
      },
      {
        shape: "bar",
        appearance: "outline",
        size: "sm",
        className: "border-1",
      },
      {
        shape: "bar",
        appearance: "outline",
        size: "xs",
        className: "border-1",
      },
      {
        appearance: "solid",
        active: false,
        className: "bg-light group-hover/dot:bg-medium",
      },
      {
        appearance: "outline",
        active: false,
        className: "border-light group-hover/dot:border-medium",
      },
      // ── solid ──
      {
        variant: "neutral",
        appearance: "solid",
        active: true,
        className: "bg-primary-base",
      },
      {
        variant: "primary",
        appearance: "solid",
        active: true,
        className: "bg-heavy",
      },
      {
        variant: "inverse",
        appearance: "solid",
        active: true,
        className: "bg-weak",
      },
      {
        variant: "inverse",
        appearance: "solid",
        active: false,
        className: "bg-heavy group-hover/dot:bg-strong",
      },
      // ── outline ──
      {
        variant: "neutral",
        appearance: "outline",
        active: true,
        className: "border-heavy bg-heavy",
      },
      {
        variant: "primary",
        appearance: "outline",
        active: true,
        className: "border-primary-base bg-primary-base",
      },
      {
        variant: "inverse",
        appearance: "outline",
        active: true,
        className: "bg-weak border-weak",
      },
      {
        variant: "inverse",
        appearance: "outline",
        active: false,
        className: "border-heavy group-hover/dot:border-strong",
      },
      // ── Highlighted ──
      {
        variant: "neutral",
        active: true,
        highlighted: true,
        className: "outline-weakest",
      },
      {
        variant: "primary",
        active: true,
        highlighted: true,
        className: "outline-light",
      },
      {
        variant: "inverse",
        active: true,
        highlighted: true,
        className: "outline-heavy",
      },

      // ── Dimensions: shape × size  ──
      { shape: "circle", size: "xs", className: "size-1.5" },
      { shape: "circle", size: "sm", className: "size-2" },
      { shape: "circle", size: "md", className: "size-3" },
      { shape: "pill", size: "xs", className: "h-1.5 w-3" },
      { shape: "pill", size: "sm", className: "h-2 w-4" },
      { shape: "pill", size: "md", className: "h-3 w-6" },
      { shape: "bar", size: "xs", className: "h-0.5 w-2" },
      { shape: "bar", size: "sm", className: "h-1 w-4" },
      { shape: "bar", size: "md", className: "h-1.5 w-6" },
    ],
    defaultVariants: {
      variant: "neutral",
      appearance: "solid",
      active: false,
      highlighted: false,
      shape: "circle",
      size: "sm",
    },
  }
)

type StepperLineVariant =
  | "neutral-light"
  | "neutral-solid"
  | "primary"
  | "info"
  | "success"
  | "error"
type StepperLineAppearance = "solid" | "soft"

const stepperLineVariants = cva("block shrink-0 overflow-hidden rounded-full", {
  variants: {
    orientation: {
      vertical: "w-px min-h-8 lg:min-h-4 flex-1",
      horizontal: "h-px min-w-4 flex-1",
    },
    variant: {
      "neutral-light": "",
      "neutral-solid": "",
      primary: "",
      info: "",
      success: "",
      error: "",
    },
    appearance: { solid: "", soft: "" },
    size: { sm: "", md: "" },
  },
  compoundVariants: [
    { variant: "neutral-light", appearance: "solid", className: "bg-medium" },
    { variant: "neutral-light", appearance: "soft", className: "bg-light" },
    { variant: "neutral-solid", appearance: "solid", className: "bg-heavy" },
    { variant: "neutral-solid", appearance: "soft", className: "bg-medium" },
    { variant: "primary", appearance: "solid", className: "bg-primary-base" },
    { variant: "primary", appearance: "soft", className: "bg-primary-weak" },
    { variant: "info", appearance: "solid", className: "bg-info-base" },
    { variant: "info", appearance: "soft", className: "bg-info-weak" },
    { variant: "success", appearance: "solid", className: "bg-success-base" },
    { variant: "success", appearance: "soft", className: "bg-success-weak" },
    { variant: "error", appearance: "solid", className: "bg-error-base" },
    { variant: "error", appearance: "soft", className: "bg-error-weak" },
  ],
  defaultVariants: {
    orientation: "vertical",
    variant: "neutral-light",
    appearance: "soft",
    size: "sm",
  },
})

function stepStatusToLine(status: StepperStatus): {
  variant: StepperLineVariant
  appearance: StepperLineAppearance
} {
  switch (status) {
    case "active":
      return { variant: "info", appearance: "solid" }
    case "completed":
    case "error":
      return { variant: "neutral-light", appearance: "solid" }
    default:
      return { variant: "neutral-light", appearance: "soft" }
  }
}

const stepperContentVariants = cva("flex min-w-0 flex-col", {
  variants: { size: { sm: "gap-component-md", md: "gap-component-lg" } },
  defaultVariants: { size: "sm" },
})

const stepperContentHeadVariants = cva(
  "flex w-full min-w-0 flex-col gap-component-sm"
)

const stepperHeadingVariants = cva(
  "flex w-full [&>[data-slot=stepper-title]]:min-w-0 [&>[data-slot=stepper-title]]:flex-1",
  {
    variants: {
      size: {
        sm: "gap-component-xs items-start",
        md: "py-1 gap-component-sm items-center",
      },
    },
    defaultVariants: { size: "sm" },
  }
)

const stepperTitleVariants = cva("font-semibold", {
  variants: {
    status: {
      active: "text-body",
      completed: "text-placeholder",
      error: "text-body",
      locked: "text-placeholder",
    },
    size: { sm: "", md: "" },
    tone: {
      default: "",
      accent: "whitespace-nowrap",
      inherit: "text-current whitespace-nowrap",
    },
  },
  compoundVariants: [
    { tone: "default", size: "sm", className: "text-body-md" },
    { tone: "default", size: "md", className: "text-body-xl" },
    { tone: "accent", status: "active", className: "text-info-strong" },
    { tone: "accent", status: "completed", className: "text-success-strong" },
    { tone: "accent", status: "error", className: "text-error-strong" },
    { tone: "accent", status: "locked", className: "text-body" },
    { tone: "accent", size: "sm", className: "text-body-sm" },
    { tone: "accent", size: "md", className: "text-body-md" },
  ],
  defaultVariants: { status: "locked", size: "sm", tone: "default" },
})

const stepperDescriptionVariants = cva("w-full font-medium", {
  variants: {
    status: {
      active: "text-body",
      completed: "text-placeholder",
      error: "text-body",
      locked: "text-placeholder",
    },
    size: { sm: "", md: "" },
    tone: {
      default: "",
      accent: "w-auto whitespace-nowrap text-body",
      inherit: "w-auto text-current",
    },
  },
  compoundVariants: [
    { tone: "default", size: "sm", className: "text-body-sm" },
    { tone: "default", size: "md", className: "text-body-md" },
    { tone: "accent", size: "sm", className: "text-body-xs" },
    { tone: "accent", size: "md", className: "text-body-sm" },
  ],
  defaultVariants: { status: "locked", size: "sm", tone: "default" },
})

const stepperActionsVariants = cva("flex items-center gap-2")

type StepperProps = React.ComponentProps<"ol"> & {
  orientation?: StepperOrientation
  size?: StepperSize
  layout?: StepperLayout
  responsive?: boolean
}

function Stepper({
  className,
  orientation = "vertical",
  size = "sm",
  layout = "default",
  responsive = true,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  ...props
}: StepperProps) {
  const isMobile = useIsMobile()
  // A horizontal default/compact stepper can't fit its row of steps on mobile,
  // so stack it vertically below the `md` breakpoint (reuses the vertical mode).
  const effectiveOrientation: StepperOrientation =
    responsive &&
    (layout === "default" || layout === "compact") &&
    orientation === "horizontal" &&
    isMobile
      ? "vertical"
      : orientation
  const value = React.useMemo<StepperContextValue>(
    () => ({ orientation: effectiveOrientation, size, layout }),
    [effectiveOrientation, size, layout]
  )
  return (
    <StepperContext.Provider value={value}>
      <ol
        data-slot="stepper"
        data-orientation={effectiveOrientation}
        data-size={size}
        data-layout={layout}
        aria-label={ariaLabelledby ? undefined : (ariaLabel ?? "Progress")}
        aria-labelledby={ariaLabelledby}
        className={cn(
          stepperVariants({ orientation: effectiveOrientation, size, layout }),
          className
        )}
        {...props}
      />
    </StepperContext.Provider>
  )
}

type StepperItemProps = React.ComponentProps<"li"> & {
  status?: StepperStatus
  disabled?: boolean
  layout?: StepperLayout
  variant?: StepperIconVariant
}

function StepperItem({
  className,
  status: statusProp,
  disabled: disabledProp,
  layout: layoutProp,
  variant,
  children,
  ...props
}: StepperItemProps) {
  const ctx = useStepperContext()
  const layout = layoutProp ?? ctx.layout
  const status: StepperStatus = statusProp ?? "locked"
  const disabled = status === "active" ? false : !!disabledProp
  const value = React.useMemo<StepperItemContextValue>(
    () => ({ status, disabled, variant }),
    [status, disabled, variant]
  )
  return (
    <StepperItemContext.Provider value={value}>
      <li
        data-slot="stepper-item"
        data-status={status}
        data-orientation={ctx.orientation}
        data-size={ctx.size}
        data-layout={layout}
        data-disabled={disabled || undefined}
        aria-current={status === "active" ? "step" : undefined}
        className={cn(
          stepperItemVariants({
            orientation: ctx.orientation,
            layout,
            size: ctx.size,
          }),
          className
        )}
        {...props}
      >
        {children}
      </li>
    </StepperItemContext.Provider>
  )
}

type StepperTriggerProps = React.ComponentProps<"button"> & {
  asChild?: boolean
}

function StepperTrigger({
  className,
  asChild = false,
  type,
  children,
  ...props
}: StepperTriggerProps) {
  const ctx = useStepperContext()
  const { status, disabled } = useStepperItemContext()
  const isDisabled = disabled
  const Comp = asChild ? Slot.Root : "button"
  const statusLabel =
    status === "completed"
      ? "Completed"
      : status === "error"
        ? "Error"
        : undefined
  return (
    <Comp
      data-slot="stepper-trigger"
      data-status={status}
      data-disabled={isDisabled || undefined}
      aria-current={status === "active" ? "step" : undefined}
      aria-disabled={isDisabled || undefined}
      tabIndex={isDisabled ? -1 : undefined}
      type={asChild ? undefined : (type ?? "button")}
      disabled={asChild ? undefined : isDisabled || undefined}
      className={cn(
        stepperTriggerVariants({ orientation: ctx.orientation }),
        className
      )}
      {...props}
    >
      {children}
      {!asChild && statusLabel && (
        <span className="sr-only">{statusLabel}</span>
      )}
    </Comp>
  )
}

type StepperIndicatorProps = React.ComponentProps<"div"> & {
  line?: React.ReactNode
}

function StepperIndicator({
  className,
  children,
  line,
  ...props
}: StepperIndicatorProps) {
  const { orientation, size } = useStepperContext()
  return (
    <div
      data-slot="stepper-indicator"
      data-orientation={orientation}
      data-size={size}
      className={cn(
        "flex items-center",
        orientation === "vertical"
          ? cn(
              "flex-col self-stretch",
              size === "sm" ? "gap-component-sm" : "gap-component-lg"
            )
          : "gap-component-lg w-full flex-row",
        className
      )}
      {...props}
    >
      {children}
      {line ?? <StepperLine />}
    </div>
  )
}

const STEPPER_CHECK_KEYFRAMES =
  "@keyframes stepper-check-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}"

function StepperCheck({
  className,
  strokeWidth = 3,
  ...props
}: React.ComponentProps<"svg">) {
  return (
    <>
      <style href="createui-stepper-check-draw" precedence="medium">
        {STEPPER_CHECK_KEYFRAMES}
      </style>
      <svg
        {...props}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        className={className}
      >
        <path
          d="M5 12.5 10 17 20 6.5"
          pathLength={1}
          className="[animation:stepper-check-draw_0.42s_ease-out_0.09s_backwards] [stroke-dasharray:1] [stroke-dashoffset:0] motion-reduce:[animation:none]"
        />
      </svg>
    </>
  )
}

type StepperIconProps = React.ComponentProps<"span"> & {
  variant?: StepperIconVariant
  appearance?: StepperIconAppearance
  shape?: StepperIconShape
  size?: StepperIconSize
  step?: StepperIconStep
}

function StepperIcon({
  className,
  variant: variantProp,
  appearance = "solid",
  shape: shapeProp,
  size: sizeProp,
  step = "main",
  children,
  ...props
}: StepperIconProps) {
  const ctx = useStepperContext()
  const { status, disabled, variant: itemVariant } = useStepperItemContext()
  const insideItem = React.useContext(StepperItemContext) != null
  const shape: StepperIconShape = shapeProp ?? (insideItem ? "pill" : "rounded")
  const variant = variantProp ?? itemVariant ?? stepStatusToIconVariant(status)
  const size: StepperIconSize = sizeProp ?? ctx.size

  const dataAttrs = {
    "data-slot": "stepper-icon",
    "data-variant": variant,
    "data-appearance": appearance,
    "data-shape": shape,
    "data-size": size,
    "data-step": step,
  } as const

  const popKey = insideItem ? variant : undefined
  const pop = insideItem
    ? "animate-in fade-in-0 [--tw-enter-scale:0.7] duration-300 ease-out motion-reduce:animate-none"
    : undefined

  if (step === "sub") {
    return (
      <span
        key={popKey}
        {...dataAttrs}
        data-disabled={disabled || undefined}
        className={cn(
          "inline-flex shrink-0 items-center justify-center",
          stepperIconSubOuter(size),
          pop,
          className
        )}
        {...props}
      >
        <span
          className={cn(
            stepperIconVariants({ variant, appearance }),
            stepperIconSubInner(size, shape)
          )}
        />
      </span>
    )
  }

  let content = children
  let statusLabel: string | undefined
  if (content == null) {
    if (variant === "success") {
      content = <StepperCheck />
      statusLabel = "Completed"
    } else if (variant === "error") {
      content = <RiErrorWarningFill />
      statusLabel = "Error"
    }
  }

  return (
    <span
      key={popKey}
      {...dataAttrs}
      data-disabled={disabled || undefined}
      className={cn(
        stepperIconVariants({ variant, appearance }),
        stepperIconMainBox(size, shape),
        pop,
        disabled && "opacity-50",
        className
      )}
      {...props}
    >
      {content}
      {statusLabel && <span className="sr-only">{statusLabel}</span>}
    </span>
  )
}

type StepperDotProps = React.ComponentProps<"span"> & {
  variant?: StepperDotVariant
  appearance?: StepperDotAppearance
  shape?: StepperDotShape
  size?: StepperDotSize
  active?: boolean
  highlighted?: boolean
}

function StepperDot({
  className,
  variant: variantProp,
  appearance = "solid",
  shape = "circle",
  size: sizeProp,
  active: activeProp,
  highlighted = false,
  ...props
}: StepperDotProps) {
  const ctx = useStepperContext()
  const { status } = useStepperItemContext()
  const active = activeProp ?? (status === "active" || status === "completed")
  const variant: StepperDotVariant =
    variantProp ?? (active ? "primary" : "neutral")
  const size: StepperDotSize = sizeProp ?? (ctx.size === "sm" ? "sm" : "md")
  return (
    <span
      data-slot="stepper-dot"
      data-variant={variant}
      data-appearance={appearance}
      data-shape={shape}
      data-size={size}
      data-active={active || undefined}
      data-highlighted={highlighted || undefined}
      className={cn(
        stepperDotVariants({
          variant,
          appearance,
          active,
          highlighted,
          shape,
          size,
        }),
        "transition-all duration-300 ease-out motion-reduce:transition-none",
        className
      )}
      {...props}
    />
  )
}

function stepperDotsGap(size: StepperDotSize): string {
  return size === "xs" ? "gap-0.5" : size === "sm" ? "gap-1" : "gap-1.5"
}

type StepperDotsProps = React.ComponentProps<"div"> & {
  count: number
  activeIndex?: number
  defaultActiveIndex?: number
  onActiveIndexChange?: (index: number) => void
  interactive?: boolean
  shape?: StepperDotShape
  variant?: StepperDotVariant
  appearance?: StepperDotAppearance
  highlighted?: boolean
  size?: StepperDotSize
  label?: string
}

function StepperDots({
  className,
  count,
  activeIndex: activeIndexProp,
  defaultActiveIndex = 0,
  onActiveIndexChange,
  interactive = true,
  shape = "circle",
  variant = "primary",
  appearance = "solid",
  highlighted = false,
  size: sizeProp,
  label = "Progress",
  ...props
}: StepperDotsProps) {
  const ctx = useStepperContext()
  const size: StepperDotSize = sizeProp ?? (ctx.size === "sm" ? "sm" : "md")
  const [internal, setInternal] = React.useState(defaultActiveIndex)
  const activeIndex = activeIndexProp ?? internal
  const setActive = (i: number) => {
    if (activeIndexProp == null) setInternal(i)
    onActiveIndexChange?.(i)
  }

  const current = Math.min(count, Math.max(1, activeIndex + 1))
  return (
    <div
      data-slot="stepper-dots"
      data-shape={shape}
      role={interactive ? "group" : "progressbar"}
      aria-label={label}
      aria-valuemin={interactive ? undefined : 1}
      aria-valuemax={interactive ? undefined : count}
      aria-valuenow={interactive ? undefined : current}
      aria-valuetext={interactive ? undefined : `Step ${current} of ${count}`}
      className={cn("flex items-center", stepperDotsGap(size), className)}
      {...props}
    >
      {Array.from({ length: count }).map((_, i) => {
        const isActive = i === activeIndex
        const dotShape: StepperDotShape =
          shape === "pill" ? (isActive ? "pill" : "circle") : shape
        const node = (
          <StepperDot
            variant={variant}
            appearance={appearance}
            size={size}
            active={isActive}
            highlighted={isActive && highlighted}
            shape={dotShape}
          />
        )
        if (!interactive) return <React.Fragment key={i}>{node}</React.Fragment>
        return (
          <button
            key={i}
            type="button"
            onClick={() => setActive(i)}
            aria-label={`Step ${i + 1} of ${count}`}
            aria-current={isActive ? "step" : undefined}
            className="group/dot focus-visible:outline-primary-base inline-flex cursor-pointer rounded-full outline-offset-2 outline-none focus-visible:outline-2"
          >
            {node}
          </button>
        )
      })}
    </div>
  )
}

function useReducedMotion() {
  const [reduced, setReduced] = React.useState(false)
  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReduced(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])
  return reduced
}

function stepperLineFillBg(variant: StepperLineVariant): string {
  switch (variant) {
    case "primary":
      return "bg-primary-base"
    case "info":
      return "bg-info-base"
    case "success":
      return "bg-success-base"
    case "error":
      return "bg-error-base"
    case "neutral-solid":
      return "bg-heavy"
    default:
      return "bg-medium"
  }
}

type StepperLineProps = React.ComponentProps<"span"> & {
  orientation?: StepperOrientation
  variant?: StepperLineVariant
  appearance?: StepperLineAppearance
  size?: StepperSize
  fill?: boolean
  fillVariant?: StepperLineVariant
  duration?: number
  onFillEnd?: () => void
}

function StepperLine({
  className,
  orientation: orientationProp,
  variant: variantProp,
  appearance: appearanceProp,
  size: sizeProp,
  fill,
  fillVariant,
  duration = 700,
  onFillEnd,
  ...props
}: StepperLineProps) {
  const ctx = useStepperContext()
  const { status, variant: itemVariant } = useStepperItemContext()
  const orientation = orientationProp ?? ctx.orientation
  const derived = stepStatusToLine(status)
  const variant = variantProp ?? itemVariant ?? derived.variant
  const appearance = appearanceProp ?? derived.appearance
  const size = sizeProp ?? ctx.size
  const animated = fill !== undefined
  const vertical = orientation === "vertical"
  const reduced = useReducedMotion()
  const effectiveDuration = reduced ? 0 : duration

  const prevFill = React.useRef(fill)
  React.useEffect(() => {
    if (!animated) return
    const changed = prevFill.current !== fill
    prevFill.current = fill
    if (!changed || !onFillEnd || effectiveDuration !== 0) return
    const id = requestAnimationFrame(() => onFillEnd())
    return () => cancelAnimationFrame(id)
  }, [animated, fill, onFillEnd, effectiveDuration])

  return (
    <span
      data-slot="stepper-line"
      role="presentation"
      aria-hidden="true"
      data-orientation={orientation}
      data-variant={variant}
      data-appearance={appearance}
      className={cn(
        stepperLineVariants({ orientation, variant, appearance, size }),
        animated && "relative",
        className
      )}
      {...props}
    >
      {animated && (
        <span
          data-slot="stepper-line-fill"
          aria-hidden="true"
          data-filled={fill || undefined}
          className={cn(
            "absolute rounded-full transition-transform ease-linear",
            vertical
              ? "inset-x-0 top-0 h-full origin-top"
              : "inset-y-0 left-0 w-full origin-left",
            stepperLineFillBg(fillVariant ?? "info")
          )}
          style={{
            transitionDuration: `${effectiveDuration}ms`,
            transform: vertical
              ? `scaleY(${fill ? 1 : 0})`
              : `scaleX(${fill ? 1 : 0})`,
          }}
          onTransitionEnd={
            onFillEnd && effectiveDuration !== 0
              ? (e) => {
                  if (e.propertyName === "transform") onFillEnd()
                }
              : undefined
          }
        />
      )}
    </span>
  )
}

function StepperContent({ className, ...props }: React.ComponentProps<"div">) {
  const ctx = useStepperContext()
  return (
    <div
      data-slot="stepper-content"
      data-size={ctx.size}
      data-orientation={ctx.orientation}
      className={cn(
        stepperContentVariants({ size: ctx.size }),
        ctx.orientation === "vertical"
          ? cn(
              "flex-1",
              ctx.size === "sm" ? "pb-component-lg" : "pb-component-xl"
            )
          : "w-full",
        className
      )}
      {...props}
    />
  )
}

function StepperContentHead({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stepper-content-head"
      className={cn(stepperContentHeadVariants(), className)}
      {...props}
    />
  )
}

function StepperHeading({ className, ...props }: React.ComponentProps<"div">) {
  const ctx = useStepperContext()
  return (
    <div
      data-slot="stepper-heading"
      data-size={ctx.size}
      className={cn(stepperHeadingVariants({ size: ctx.size }), className)}
      {...props}
    />
  )
}

type StepperTitleProps = React.ComponentProps<"span"> & {
  status?: StepperStatus
  size?: StepperSize
  tone?: StepperTextTone
}

function StepperTitle({
  className,
  status: statusProp,
  size: sizeProp,
  tone: toneProp,
  ...props
}: StepperTitleProps) {
  const ctx = useStepperContext()
  const { status: itemStatus, disabled } = useStepperItemContext()
  const status = statusProp ?? itemStatus
  const size = sizeProp ?? ctx.size
  const tone = toneProp ?? layoutTextTone(ctx.layout)
  return (
    <span
      data-slot="stepper-title"
      data-status={status}
      data-size={size}
      className={cn(
        stepperTitleVariants({ status, size, tone }),
        disabled && "text-disabled",
        className
      )}
      {...props}
    />
  )
}

type StepperDescriptionProps = React.ComponentProps<"p"> & {
  status?: StepperStatus
  size?: StepperSize
  tone?: StepperTextTone
}

function StepperDescription({
  className,
  status: statusProp,
  size: sizeProp,
  tone: toneProp,
  ...props
}: StepperDescriptionProps) {
  const ctx = useStepperContext()
  const { status: itemStatus, disabled } = useStepperItemContext()
  const status = statusProp ?? itemStatus
  const size = sizeProp ?? ctx.size
  const tone = toneProp ?? layoutTextTone(ctx.layout)
  return (
    <p
      data-slot="stepper-description"
      data-status={status}
      data-size={size}
      className={cn(
        stepperDescriptionVariants({ status, size, tone }),
        disabled && "text-disabled",
        className
      )}
      {...props}
    />
  )
}

function StepperActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stepper-actions"
      className={cn(stepperActionsVariants(), className)}
      {...props}
    />
  )
}

type StepperCompactAlignment = "top" | "left" | "right"

type StepperCompactItemProps = Omit<React.ComponentProps<"li">, "onClick"> & {
  status?: StepperStatus
  alignment?: StepperCompactAlignment
  size?: StepperSize
  indicator?: React.ReactNode
  step?: React.ReactNode
  title?: React.ReactNode
  disabled?: boolean
  showLine?: boolean
  line?: React.ReactNode
  onClick?: React.MouseEventHandler<HTMLButtonElement>
}

function StepperCompactItem({
  className,
  status: statusProp,
  alignment = "top",
  size: sizeProp,
  indicator,
  step,
  title,
  disabled: disabledProp,
  showLine = true,
  line: lineProp,
  onClick,
  ...props
}: StepperCompactItemProps) {
  const ctx = useStepperContext()
  const status = statusProp ?? "locked"
  const size = sizeProp ?? ctx.size
  const md = size === "md"
  // On mobile the root flips to vertical (see Stepper); stack each compact step
  // as an icon + label row and drop the horizontal connector.
  const vertical = ctx.orientation === "vertical"
  const disabled = status === "active" ? false : !!disabledProp
  const interactive = !disabled && onClick != null
  const value = React.useMemo<StepperItemContextValue>(
    () => ({ status, disabled }),
    [status, disabled]
  )

  const icon = (
    <StepperIcon appearance="soft" size={size}>
      {indicator}
    </StepperIcon>
  )
  const line = showLine
    ? (lineProp ?? (
        <span
          data-slot="stepper-line"
          role="presentation"
          aria-hidden="true"
          className="bg-light h-px min-w-4 flex-1 rounded-full"
        />
      ))
    : null

  const titleEl =
    title != null ? (
      <StepperTitle tone="accent" size={size}>
        {title}
      </StepperTitle>
    ) : null

  const stepNode =
    alignment === "top" ? (
      <StepperContent className="gap-component-sm w-auto shrink-0 items-center">
        {icon}
        <StepperContentHead className="gap-component-none w-auto items-center text-center">
          {step != null && (
            <StepperTitle tone="accent" size={size}>
              {step}
            </StepperTitle>
          )}
          {title != null && (
            <StepperDescription tone="accent" size={size}>
              {title}
            </StepperDescription>
          )}
        </StepperContentHead>
      </StepperContent>
    ) : (
      <>
        {alignment === "right" && titleEl}
        {icon}
        {alignment === "left" && titleEl}
      </>
    )

  // Vertical (mobile): default-style indicator column (icon + vertical connector)
  // beside the labels, so steps stay connected even with multi-line labels.
  const verticalInner = (
    <>
      <div className="gap-component-sm flex flex-col items-center self-stretch">
        {icon}
        {showLine && <StepperLine variant="neutral-light" appearance="soft" />}
      </div>
      <div className="pb-component-lg flex min-w-0 flex-1 flex-col">
        {step != null && (
          <StepperTitle tone="accent" size={size}>
            {step}
          </StepperTitle>
        )}
        {title != null &&
          (step != null ? (
            <StepperDescription tone="accent" size={size}>
              {title}
            </StepperDescription>
          ) : (
            <StepperTitle tone="accent" size={size}>
              {title}
            </StepperTitle>
          ))}
      </div>
    </>
  )

  const stepEl = vertical ? (
    interactive ? (
      <StepperTrigger
        onClick={onClick}
        className="gap-component-lg rounded-component-md w-full cursor-pointer flex-row items-start text-left"
      >
        {verticalInner}
      </StepperTrigger>
    ) : (
      <div className="gap-component-lg flex w-full flex-row items-start">
        {verticalInner}
      </div>
    )
  ) : interactive ? (
    <StepperTrigger
      onClick={onClick}
      className={cn(
        "rounded-component-md cursor-pointer",
        alignment === "top"
          ? "w-auto shrink-0"
          : "gap-component-sm flex-row items-center"
      )}
    >
      {stepNode}
    </StepperTrigger>
  ) : (
    stepNode
  )

  return (
    <StepperItemContext.Provider value={value}>
      <li
        data-slot="stepper-item"
        data-status={status}
        data-layout="compact"
        data-alignment={alignment}
        data-size={size}
        data-disabled={disabled || undefined}
        aria-current={status === "active" ? "step" : undefined}
        className={cn(
          "group/stepper-item relative flex min-w-0",
          vertical
            ? "w-full"
            : cn(
                "gap-component-sm flex-1",
                alignment === "top" ? "items-start gap-3" : "items-center"
              ),
          className
        )}
        {...props}
      >
        {stepEl}
        {line &&
          !vertical &&
          (alignment === "top" ? (
            <div
              className={cn(
                "flex flex-1 items-center justify-center",
                md ? "h-9" : "h-6"
              )}
            >
              {line}
            </div>
          ) : (
            line
          ))}
      </li>
    </StepperItemContext.Provider>
  )
}

const stepperBadgeItemVariants = cva(
  "group/stepper-item relative flex items-center gap-2.5 transition-colors duration-300 ease-out motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      status: {
        active: "bg-info-weakest text-info-strong",
        completed: "bg-success-weakest text-success-strong",
        error: "bg-error-weakest text-error-strong",
        locked: "bg-weak text-body",
      },
      size: {
        sm: "rounded-component-lg px-component-md py-component-sm text-ui-control-md [&_svg]:size-4",
        md: "rounded-component-xl px-component-lg py-component-md text-ui-control-lg [&_svg]:size-5",
      },
    },
    defaultVariants: { status: "locked", size: "sm" },
  }
)

function badgeStatusIcon(status: StepperStatus): React.ReactNode {
  switch (status) {
    case "active":
      return <RiArrowRightLine />
    case "completed":
      return <StepperCheck />
    case "error":
      return <RiErrorWarningLine />
    default:
      return null
  }
}

type StepperBadgeItemProps = Omit<React.ComponentProps<"li">, "onClick"> & {
  status?: StepperStatus
  size?: StepperSize
  leadIcon?: React.ReactNode
  number?: React.ReactNode
  title?: React.ReactNode
  statusIcon?: React.ReactNode
  showStatusIcon?: boolean
  disabled?: boolean
  onClick?: React.MouseEventHandler<HTMLButtonElement>
}

function StepperBadgeItem({
  className,
  status: statusProp,
  size: sizeProp,
  leadIcon,
  number,
  title,
  statusIcon: statusIconProp,
  showStatusIcon = true,
  disabled: disabledProp,
  onClick,
  ...props
}: StepperBadgeItemProps) {
  const ctx = useStepperContext()
  const status = statusProp ?? "locked"
  const size = sizeProp ?? ctx.size
  const disabled = status === "active" ? false : !!disabledProp
  const interactive = !disabled && onClick != null
  const statusIcon = showStatusIcon
    ? (statusIconProp ?? badgeStatusIcon(status))
    : null
  const autoStatusLabel =
    showStatusIcon && statusIconProp == null
      ? status === "completed"
        ? "Completed"
        : status === "error"
          ? "Error"
          : undefined
      : undefined
  const value = React.useMemo<StepperItemContextValue>(
    () => ({ status, disabled }),
    [status, disabled]
  )

  const heading = (
    <StepperHeading className="items-center gap-2.5 py-0">
      {leadIcon != null && <span className="shrink-0">{leadIcon}</span>}
      {number != null && (
        <span className="shrink-0 font-semibold whitespace-nowrap">
          {number}
        </span>
      )}
      {title != null && (
        <StepperTitle tone="inherit" size={size} className="truncate">
          {title}
        </StepperTitle>
      )}
      {statusIcon != null && <span className="shrink-0">{statusIcon}</span>}
      {autoStatusLabel && <span className="sr-only">{autoStatusLabel}</span>}
    </StepperHeading>
  )

  const barClass = cn(
    stepperBadgeItemVariants({ status, size }),
    disabled && "bg-weakest text-disabled",
    className
  )
  const liSemantics = {
    "data-slot": "stepper-item",
    "data-status": status,
    "data-layout": "badge",
    "data-size": size,
    "data-disabled": disabled || undefined,
    "aria-current": (status === "active" ? "step" : undefined) as
      | "step"
      | undefined,
  }

  return (
    <StepperItemContext.Provider value={value}>
      {interactive ? (
        <li {...liSemantics} {...props}>
          <StepperTrigger
            onClick={onClick}
            className={cn(barClass, "w-full cursor-pointer flex-row")}
          >
            {heading}
          </StepperTrigger>
        </li>
      ) : (
        <li {...liSemantics} className={barClass} {...props}>
          {heading}
        </li>
      )}
    </StepperItemContext.Provider>
  )
}

export {
  Stepper,
  StepperItem,
  StepperTrigger,
  StepperIndicator,
  StepperIcon,
  StepperDot,
  StepperDots,
  StepperLine,
  StepperContent,
  StepperContentHead,
  StepperHeading,
  StepperTitle,
  StepperDescription,
  StepperActions,
  StepperCompactItem,
  StepperBadgeItem,
  useStepperContext,
  useStepperItemContext,
  stepperVariants,
  stepperItemVariants,
  stepperTriggerVariants,
  stepperIconVariants,
  stepperDotVariants,
  stepperLineVariants,
  stepperContentVariants,
  stepperContentHeadVariants,
  stepperHeadingVariants,
  stepperTitleVariants,
  stepperDescriptionVariants,
  stepperActionsVariants,
  stepperBadgeItemVariants,
}

export type {
  StepperProps,
  StepperItemProps,
  StepperTriggerProps,
  StepperIndicatorProps,
  StepperIconProps,
  StepperDotProps,
  StepperDotsProps,
  StepperLineProps,
  StepperTitleProps,
  StepperDescriptionProps,
  StepperCompactItemProps,
  StepperCompactAlignment,
  StepperBadgeItemProps,
  StepperOrientation,
  StepperSize,
  StepperStatus,
  StepperLayout,
  StepperTextTone,
  StepperIconVariant,
  StepperIconAppearance,
  StepperIconShape,
  StepperIconSize,
  StepperIconStep,
  StepperLineVariant,
  StepperLineAppearance,
  StepperDotVariant,
  StepperDotAppearance,
  StepperDotShape,
  StepperDotSize,
  StepperContextValue,
  StepperItemContextValue,
}
