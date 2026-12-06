import * as React from "react"
import { Popover as PopoverPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { CloseButton } from "@/components/ui/close-button"

type PopoverSize = "sm" | "md" | "lg"

const PopoverSizeContext = React.createContext<PopoverSize>("sm")

function usePopoverSize() {
  return React.useContext(PopoverSizeContext)
}

function Popover({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

function PopoverAnchor({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />
}

function PopoverArrow() {
  return (
    <PopoverPrimitive.Arrow
      data-slot="popover-arrow"
      width={30}
      height={8}
      asChild
    >
      <span className="px-component-sm inline-flex">
        <svg
          width="14"
          height="8"
          viewBox="0 1 14 8"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="fill-weak"
        >
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M14 0.500044C14 0.223901 13.7761 4.3869e-05 13.5 4.3869e-05H0.5C0.223857 4.3869e-05 0 0.223901 0 0.500044C0 0.776186 0.223858 1.00004 0.5 1.00004H1.14351C1.55205 1.00004 1.92955 1.21799 2.13382 1.57179L5.26796 7.00014C6.03777 8.33345 7.96223 8.33345 8.73204 7.00014L11.8662 1.57179C12.0705 1.21799 12.448 1.00004 12.8565 1.00004H13.5C13.7761 1.00004 14 0.776186 14 0.500044Z"
          />
        </svg>
      </span>
    </PopoverPrimitive.Arrow>
  )
}

const closeSizeMap = {
  sm: "xs",
  md: "sm",
  lg: "sm",
} as const

function PopoverClose({
  className,
  children,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Close>) {
  const size = usePopoverSize()

  if (children) {
    return (
      <PopoverPrimitive.Close
        data-slot="popover-close"
        className={className}
        {...props}
      >
        {children}
      </PopoverPrimitive.Close>
    )
  }

  return (
    <span
      className={cn(
        "bg-static dark:bg-weak absolute top-2 right-2 z-10 inline-flex rounded-full",
        className
      )}
    >
      <PopoverPrimitive.Close data-slot="popover-close" asChild {...props}>
        <CloseButton
          variant="neutral"
          appearance="soft"
          size={closeSizeMap[size]}
          shape="pill"
        />
      </PopoverPrimitive.Close>
    </span>
  )
}

const contentSizeStyles = {
  sm: "w-50 rounded-lg shadow-neutral-xs",
  md: "w-58 rounded-xl shadow-neutral-sm",
  lg: "w-62 rounded-2xl shadow-neutral-md",
} as const

const alignOffsetBySize: Record<PopoverSize, number> = {
  sm: 12,
  md: 12,
  lg: 15,
}

type PopoverContentProps = {
  children: React.ReactNode
  className?: string
  size?: PopoverSize
  showArrow?: boolean
  showClose?: boolean
  side?: "top" | "bottom" | "left" | "right"
  align?: "start" | "center" | "end"
  sideOffset?: number
  alignOffset?: number
} & Omit<
  React.ComponentProps<typeof PopoverPrimitive.Content>,
  "children" | "className" | "side" | "align" | "sideOffset" | "alignOffset"
>

function PopoverContent({
  className,
  size = "sm",
  showArrow = true,
  showClose = false,
  side = "bottom",
  align = "center",
  sideOffset = 2.5,
  alignOffset,
  children,
  ...props
}: PopoverContentProps) {
  const resolvedAlignOffset =
    alignOffset ??
    (align === "start" || align === "end" ? -alignOffsetBySize[size] : 0)

  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        side={side}
        align={align}
        sideOffset={showArrow ? sideOffset : sideOffset + 7}
        alignOffset={resolvedAlignOffset}
        className={cn(
          // base
          "bg-weak p-component-xs relative z-50 max-w-[300px] outline-hidden",
          contentSizeStyles[size],
          // open / close animation
          "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
          // slide-in by side
          "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
          // transform origin
          "origin-(--radix-popover-content-transform-origin)",
          className
        )}
        {...props}
      >
        <PopoverSizeContext.Provider value={size}>
          {children}
          {showArrow && <PopoverArrow />}
          {showClose && <PopoverClose />}
        </PopoverSizeContext.Provider>
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}

const imageSizeStyles = {
  sm: "rounded-sm",
  md: "rounded-lg",
  lg: "rounded-xl",
} as const

function PopoverImage({ className, ...props }: React.ComponentProps<"div">) {
  const size = usePopoverSize()

  return (
    <div
      data-slot="popover-image"
      className={cn(
        "overflow-hidden [&>img]:aspect-video [&>img]:w-full [&>img]:object-cover",
        imageSizeStyles[size],
        className
      )}
      {...props}
    />
  )
}

const bodySizeStyles = {
  sm: "py-component-sm px-2 gap-2.5",
  md: "py-component-sm px-2 gap-component-md",
  lg: "py-component-md px-3 gap-component-lg",
} as const

function PopoverBody({ className, ...props }: React.ComponentProps<"div">) {
  const size = usePopoverSize()

  return (
    <div
      data-slot="popover-body"
      className={cn("flex flex-col", bodySizeStyles[size], className)}
      {...props}
    />
  )
}

const headerSizeStyles = {
  sm: "gap-1",
  md: "gap-2",
  lg: "gap-2",
} as const

function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
  const size = usePopoverSize()

  return (
    <div
      data-slot="popover-header"
      className={cn("flex flex-col", headerSizeStyles[size], className)}
      {...props}
    />
  )
}

const titleSizeStyles = {
  sm: "text-ui-control-sm [&_svg]:size-4",
  md: "text-ui-control-md [&_svg]:size-5",
  lg: "text-ui-control-lg [&_svg]:size-5.5",
} as const

function PopoverTitle({ className, ...props }: React.ComponentProps<"div">) {
  const size = usePopoverSize()

  return (
    <div
      data-slot="popover-title"
      className={cn(
        "text-body flex items-center gap-1 font-semibold",
        titleSizeStyles[size],
        className
      )}
      {...props}
    />
  )
}

const descriptionSizeStyles = {
  sm: "text-ui-control-sm",
  md: "text-ui-control-md",
  lg: "text-ui-control-lg",
} as const

function PopoverDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  const size = usePopoverSize()

  return (
    <p
      data-slot="popover-description"
      className={cn(
        "text-body font-medium",
        descriptionSizeStyles[size],
        className
      )}
      {...props}
    />
  )
}

function PopoverFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="popover-footer"
      className={cn("flex items-center gap-2.5", className)}
      {...props}
    />
  )
}

function PopoverActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="popover-actions"
      className={cn("flex items-center gap-0.5", className)}
      {...props}
    />
  )
}

const actionTextSizeStyles = {
  sm: "text-ui-control-sm",
  md: "text-ui-control-md",
  lg: "text-ui-control-lg",
} as const

function PopoverActionText({ className, ...props }: React.ComponentProps<"p">) {
  const size = usePopoverSize()

  return (
    <p
      data-slot="popover-action-text"
      className={cn(
        "text-placeholder flex-1 text-right font-medium",
        actionTextSizeStyles[size],
        className
      )}
      {...props}
    />
  )
}

export {
  Popover,
  PopoverActions,
  PopoverActionText,
  PopoverAnchor,
  PopoverArrow,
  PopoverBody,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverFooter,
  PopoverHeader,
  PopoverImage,
  PopoverTitle,
  PopoverTrigger,
}
