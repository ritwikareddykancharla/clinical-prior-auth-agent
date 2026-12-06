"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Tooltip as TooltipPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function InfoTooltipProvider({
  children,
  delayDuration,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="info-tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    >
      {children}
    </TooltipPrimitive.Provider>
  )
}

function InfoTooltipBase({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return (
    <TooltipPrimitive.Provider delayDuration={delayDuration}>
      <TooltipPrimitive.Root
        data-slot="info-tooltip"
        delayDuration={delayDuration}
        {...props}
      />
    </TooltipPrimitive.Provider>
  )
}

const triggerIconColorByVariant = {
  primary: [
    // base
    "text-primary-alpha-48",
    // group-hover
    "group-hover:text-primary-500",
    // group-data-[state=open]
    "group-data-[state=open]:text-primary-500",
  ],
  neutral: [
    // base
    "text-placeholder",
    // group-hover
    "group-hover:text-disabled",
    // group-data-[state=open]
    "group-data-[state=open]:text-disabled",
  ],
  inverse: [
    // base
    "text-disabled",
    // group-hover
    "group-hover:text-placeholder",
    // group-data-[state=open]
    "group-data-[state=open]:text-placeholder",
  ],
  danger: [
    // base
    "text-red-alpha-48",
    // group-hover
    "group-hover:text-red-600",
    // group-data-[state=open]
    "group-data-[state=open]:text-red-600",
  ],
  info: [
    // base
    "text-blue-alpha-48",
    // group-hover
    "group-hover:text-blue-600",
    // group-data-[state=open]
    "group-data-[state=open]:text-blue-600",
  ],
}

const triggerIconSizeBySize = {
  sm: "size-3",
  md: "size-3.5",
  lg: "size-4",
} as const

function InfoTooltipTrigger({
  children,
  asChild,
  variant,
  size,
  className,
  ...props
}: {
  children?: React.ReactNode
  asChild?: boolean
  variant?: keyof typeof triggerIconColorByVariant
  size?: keyof typeof triggerIconSizeBySize
  className?: string
} & React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  const hasCustomContent = children != null

  return (
    <TooltipPrimitive.Trigger
      data-slot="info-tooltip-trigger"
      asChild={asChild}
      aria-label={hasCustomContent ? undefined : "More information"}
      className={cn(!asChild && "inline-flex", "group", className)}
      {...props}
    >
      {hasCustomContent ? (
        children
      ) : (
        <span className="inline-flex">
          <svg
            data-slot="info-tooltip-trigger-icon"
            aria-hidden="true"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className={cn(
              "transition-colors",
              triggerIconColorByVariant[variant ?? "primary"],
              triggerIconSizeBySize[size ?? "sm"]
            )}
          >
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
          </svg>
        </span>
      )}
    </TooltipPrimitive.Trigger>
  )
}

const infoTooltipContentVariants = cva(
  "w-max max-w-[300px] p-component-md font-medium text-white flex flex-col",
  {
    variants: {
      variant: {
        primary: "bg-primary-500",
        neutral: "bg-strong text-static",
        inverse: "bg-weak text-body",
        danger: "bg-red-600",
        info: "bg-blue-600",
      },
      size: {
        sm: "text-ui-control-sm rounded-lg gap-component-xs",
        md: "text-ui-control-md rounded-xl gap-component-sm",
        lg: "text-ui-control-lg rounded-2xl gap-component-lg",
      },
    },
    compoundVariants: [
      { variant: "inverse", size: "sm", className: "shadow-neutral-2xs" },
      { variant: "inverse", size: "md", className: "shadow-neutral-xs" },
      { variant: "inverse", size: "lg", className: "shadow-neutral-sm" },
    ],
    defaultVariants: {
      variant: "primary",
      size: "sm",
    },
  }
)

const arrowFillByVariant = {
  primary: "fill-primary-500",
  neutral: "fill-strong",
  inverse: "fill-weak",
  danger: "fill-red-600",
  info: "fill-blue-600",
} as const

function InfoTooltipArrow({
  variant = "primary",
}: {
  variant?: keyof typeof arrowFillByVariant
}) {
  return (
    <TooltipPrimitive.Arrow
      data-slot="info-tooltip-arrow"
      width={34}
      height={8}
      asChild
    >
      <span className="inline-flex -translate-y-px">
        <svg
          width="34"
          height="8"
          viewBox="-3 0 34 8"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={cn("shrink-0", arrowFillByVariant[variant])}
        >
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M8.95195 1.25622C8.86083 1.09837 8.69241 1.00113 8.51015 1.00113L8.5 1.00113C8.22386 1.00113 8 0.77728 8 0.50113C8 0.22499 8.22386 0.00113 8.5 0.00113L19.5 0.00113C19.7761 0.00113 20 0.22499 20 0.50113C20 0.77728 19.7761 1.00113 19.5 1.00113L19.4899 1.00113C19.3076 1.00113 19.1392 1.09837 19.048 1.25622L15.7321 6.99996C14.9623 8.333347 13.0377 8.333345 12.2679 6.99996L8.95195 1.25622Z"
          />
        </svg>
      </span>
    </TooltipPrimitive.Arrow>
  )
}

const alignOffsetBySize: Record<"sm" | "md" | "lg", number> = {
  sm: 12,
  md: 12,
  lg: 16,
}

type InfoTooltipContentProps = VariantProps<
  typeof infoTooltipContentVariants
> & {
  children: React.ReactNode
  className?: string
  showArrow?: boolean
  side?: "top" | "bottom" | "left" | "right"
  align?: "start" | "center" | "end"
  sideOffset?: number
  alignOffset?: number
} & Omit<
    React.ComponentProps<typeof TooltipPrimitive.Content>,
    "children" | "className" | "side" | "align" | "sideOffset" | "alignOffset"
  >

function InfoTooltipContent({
  className,
  variant = "primary",
  size = "sm",
  showArrow = true,
  side = "bottom",
  align = "center",
  sideOffset = 2.5,
  alignOffset,
  children,
  ...props
}: InfoTooltipContentProps) {
  const resolvedAlignOffset =
    alignOffset ??
    (align === "start" || align === "end"
      ? -alignOffsetBySize[size ?? "sm"]
      : 0)

  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="info-tooltip-content"
        side={side}
        align={align}
        sideOffset={showArrow ? sideOffset : sideOffset + 7}
        alignOffset={resolvedAlignOffset}
        className={cn(
          // base
          "animate-in fade-in-0 zoom-in-95 relative z-50",
          // data-side
          "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
          infoTooltipContentVariants({ variant, size }),
          className
        )}
        {...props}
      >
        {children}
        {showArrow && <InfoTooltipArrow variant={variant ?? "primary"} />}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

type InfoTooltipSimplifiedProps = React.ComponentProps<
  typeof TooltipPrimitive.Root
> & {
  variant?: "primary" | "neutral" | "inverse" | "danger" | "info"
  size?: "sm" | "md" | "lg"
  side?: "top" | "bottom" | "left" | "right"
  align?: "start" | "center" | "end"
  showArrow?: boolean
  className?: string
}

function InfoTooltip(props: InfoTooltipSimplifiedProps) {
  const isSimplified = props.variant !== undefined || props.size !== undefined

  if (isSimplified) {
    const {
      children,
      variant,
      size,
      side,
      align,
      showArrow,
      className,
      ...rootProps
    } = props

    return (
      <InfoTooltipBase {...rootProps}>
        <InfoTooltipTrigger variant={variant} size={size} />
        <InfoTooltipContent
          variant={variant}
          size={size}
          side={side}
          align={align}
          showArrow={showArrow}
          className={className}
        >
          {children}
        </InfoTooltipContent>
      </InfoTooltipBase>
    )
  }

  return <InfoTooltipBase {...props} />
}

export {
  InfoTooltip,
  InfoTooltipContent,
  InfoTooltipProvider,
  InfoTooltipTrigger,
  infoTooltipContentVariants,
}
