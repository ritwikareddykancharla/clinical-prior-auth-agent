import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Dialog as DialogPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { FeaturedIcon } from "@/components/ui/featured-icon"
import { CloseButton } from "@/components/ui/close-button"
import { ScrollArea } from "@/components/ui/scroll-area"

type ModalSize = "md" | "lg" | "cover"
type ModalVariant =
  | "primary"
  | "neutral"
  | "danger"
  | "success"
  | "warning"
  | "info"
  | "away"
type ModalPlacement = "auto" | "top" | "center" | "bottom"
type ModalBackdrop = "opaque" | "blur" | "transparent"

type ModalContextValue = {
  size: ModalSize
  variant: ModalVariant
  placement: ModalPlacement
  backdrop: ModalBackdrop
}

const ModalContext = React.createContext<ModalContextValue | null>(null)
function useModalContext() {
  return React.useContext(ModalContext)
}

type ModalProps = React.ComponentProps<typeof DialogPrimitive.Root> & {
  size?: ModalSize
  variant?: ModalVariant
  placement?: ModalPlacement
  backdrop?: ModalBackdrop
}

function Modal({
  size = "md",
  variant = "primary",
  placement = "auto",
  backdrop = "opaque",
  children,
  ...props
}: ModalProps) {
  return (
    <ModalContext.Provider value={{ size, variant, placement, backdrop }}>
      <DialogPrimitive.Root {...props}>{children}</DialogPrimitive.Root>
    </ModalContext.Provider>
  )
}

function ModalTrigger(
  props: React.ComponentProps<typeof DialogPrimitive.Trigger>
) {
  return <DialogPrimitive.Trigger data-slot="modal-trigger" {...props} />
}

function ModalPortal(
  props: React.ComponentProps<typeof DialogPrimitive.Portal>
) {
  return <DialogPrimitive.Portal data-slot="modal-portal" {...props} />
}

function ModalClose(props: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="modal-close" {...props} />
}

const modalBackdropVariants = cva(
  "fixed inset-0 z-50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
  {
    variants: {
      backdrop: {
        opaque: "bg-static-black/48",
        blur: "bg-static-black/24 backdrop-blur-sm",
        transparent: "bg-transparent",
      },
    },
    defaultVariants: { backdrop: "opaque" },
  }
)

type ModalBackdropProps = React.ComponentProps<
  typeof DialogPrimitive.Overlay
> & {
  backdrop?: ModalBackdrop
}

function ModalBackdrop({ className, backdrop, ...props }: ModalBackdropProps) {
  const ctx = useModalContext()
  const resolved = backdrop ?? ctx?.backdrop ?? "opaque"
  return (
    <DialogPrimitive.Overlay
      data-slot="modal-backdrop"
      data-backdrop={resolved}
      className={cn(modalBackdropVariants({ backdrop: resolved }), className)}
      {...props}
    />
  )
}

const modalContainerVariants = cva(
  "pointer-events-none fixed inset-0 z-50 flex justify-center p-layout-sm",
  {
    variants: {
      placement: {
        auto: "items-center",
        top: "items-start",
        center: "items-center",
        bottom: "items-end",
      },
    },
    defaultVariants: { placement: "auto" },
  }
)

const modalContentVariants = cva(
  [
    // base
    "bg-weak border-light pointer-events-auto relative flex max-h-full flex-col overflow-hidden border shadow-neutral-md outline-none duration-200",
    // data-state
    "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
  ],
  {
    variants: {
      size: {
        md: "w-full max-w-107.5 rounded-component-3xl",
        lg: "w-full max-w-120 rounded-component-4xl",
        cover: "size-full max-w-none rounded-component-4xl",
      },
    },
    defaultVariants: { size: "md" },
  }
)

function ModalContent({
  className,
  children,
  showCloseButton = true,
  backdropClassName,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  // The backdrop renders in here, past the caller's reach, so a one-off tint is passed by name.
  backdropClassName?: string
}) {
  const ctx = useModalContext()
  const size = ctx?.size ?? "md"
  const placement = ctx?.placement ?? "auto"
  // The close button's inset is the header's own padding, so it lines up with the title.
  const closeSize: ModalHeaderSize = size === "md" ? "md" : "lg"
  return (
    <ModalPortal>
      <ModalBackdrop className={backdropClassName} />
      <div
        data-slot="modal-container"
        data-size={size}
        data-placement={placement}
        className={modalContainerVariants({ placement })}
      >
        <DialogPrimitive.Content
          data-slot="modal-content"
          data-size={size}
          data-placement={placement}
          data-variant={ctx?.variant}
          tabIndex={-1}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            ;(event.currentTarget as HTMLElement | null)?.focus()
          }}
          className={cn(modalContentVariants({ size }), className)}
          {...props}
        >
          {children}
          {showCloseButton && (
            <DialogPrimitive.Close asChild>
              <CloseButton
                variant="neutral"
                appearance="ghost"
                shape="rounded"
                size={closeSize}
                className={cn(
                  "absolute z-10",
                  closeSize === "md"
                    ? "top-component-lg right-component-lg"
                    : "top-component-xl right-component-xl"
                )}
              />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </div>
    </ModalPortal>
  )
}

type ModalHeaderAlign = "horizontal" | "vertical-left" | "vertical-center"
type ModalHeaderSize = "md" | "lg"

type ModalHeaderContextValue = {
  align: ModalHeaderAlign
  size: ModalHeaderSize
}
const ModalHeaderContext = React.createContext<ModalHeaderContextValue | null>(
  null
)
function useModalHeaderContext() {
  return React.useContext(ModalHeaderContext)
}

const modalHeaderVariants = cva(
  "bg-static relative flex w-full border-b border-weak",
  {
    variants: {
      size: {
        lg: "gap-component-lg p-component-xl",
        md: "gap-component-md p-component-lg",
      },
      align: {
        horizontal:
          "flex-row items-center has-[[data-slot=modal-description]]:items-start",
        "vertical-left": "flex-col items-start",
        "vertical-center": "flex-col items-center text-center",
      },
    },
    defaultVariants: { size: "md", align: "horizontal" },
  }
)

type ModalHeaderProps = React.ComponentProps<"div"> & {
  align?: ModalHeaderAlign
}

function ModalHeader({
  className,
  align = "horizontal",
  children,
  ...props
}: ModalHeaderProps) {
  const ctx = useModalContext()
  const size: ModalHeaderSize = ctx?.size === "md" ? "md" : "lg"
  return (
    <ModalHeaderContext.Provider value={{ align, size }}>
      <div
        data-slot="modal-header"
        data-align={align}
        data-size={size}
        className={cn(modalHeaderVariants({ align, size }), className)}
        {...props}
      >
        {children}
      </div>
    </ModalHeaderContext.Provider>
  )
}

const modalHeaderContentVariants = cva("flex min-w-0 flex-col", {
  variants: {
    size: { lg: "gap-1", md: "gap-0.5" },
    align: {
      horizontal: "flex-1",
      "vertical-left": "w-full items-start",
      "vertical-center": "w-full items-center",
    },
  },
  defaultVariants: { size: "md", align: "horizontal" },
})

function ModalHeaderContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const ctx = useModalHeaderContext()
  const align = ctx?.align ?? "horizontal"
  const size = ctx?.size ?? "md"
  return (
    <div
      data-slot="modal-header-content"
      className={cn(modalHeaderContentVariants({ align, size }), className)}
      {...props}
    />
  )
}

type ModalIconAppearance = "solid" | "soft" | "neutral" | "outline"
type ModalIconType = "stylish" | "plain"
type ModalIconShape = "rounded" | "circle"
type ModalIconSize = "2xs" | "xs" | "sm" | "md" | "lg" | "xl"

type ModalIconProps = React.ComponentProps<"span"> & {
  variant?: ModalVariant
  size?: ModalIconSize
  appearance?: ModalIconAppearance
  type?: ModalIconType
  shape?: ModalIconShape
}

const modalIconSizeMap: Record<ModalSize, ModalIconSize> = {
  md: "md",
  lg: "lg",
  cover: "lg",
}

function ModalIcon({
  variant: variantProp,
  size: sizeProp,
  ...props
}: ModalIconProps) {
  const ctx = useModalContext()
  const variant = variantProp ?? ctx?.variant ?? "primary"
  const size = sizeProp ?? modalIconSizeMap[ctx?.size ?? "md"]
  return (
    <FeaturedIcon
      data-slot="modal-icon"
      variant={variant}
      size={size}
      {...props}
    />
  )
}

function ModalTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  const ctx = useModalHeaderContext()
  const align = ctx?.align ?? "horizontal"
  const size = ctx?.size ?? "md"
  return (
    <DialogPrimitive.Title
      data-slot="modal-title"
      className={cn(
        "text-strongest w-full font-semibold",
        size === "lg" ? "text-ui-control-xl" : "text-ui-control-lg",
        align !== "vertical-center" &&
          (size === "lg" ? "pr-component-xl" : "pr-component-lg"),
        className
      )}
      {...props}
    />
  )
}

function ModalDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  const ctx = useModalHeaderContext()
  const size = ctx?.size ?? "md"
  return (
    <DialogPrimitive.Description
      data-slot="modal-description"
      className={cn(
        "text-body w-full",
        size === "md" ? "text-paragraph-xs" : "text-paragraph-sm",
        className
      )}
      {...props}
    />
  )
}

function ModalMain({ className, ...props }: React.ComponentProps<"div">) {
  const ctx = useModalContext()
  const size = ctx?.size === "md" ? "md" : "lg"
  return (
    <div
      data-slot="modal-main"
      data-size={size}
      className={cn(
        // `overflow-hidden` makes the bottom radius visible: a child's square `bg-static` paints over a rounded parent corner unless clipped.
        "bg-static flex min-h-0 flex-1 flex-col overflow-hidden",
        size === "md" ? "rounded-b-component-3xl" : "rounded-b-component-4xl",
        className
      )}
      {...props}
    />
  )
}

function ModalBody({
  className,
  viewportClassName,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  viewportClassName?: string
}) {
  const ctx = useModalContext()
  const size = ctx?.size === "md" ? "md" : "lg"
  const isCover = ctx?.size === "cover"
  // The height cap sits on the viewport, not the padded content: a capped padded box lets content overflow past its own bottom padding.
  return (
    <div
      data-slot="modal-body"
      data-size={size}
      className={cn("flex min-h-0 flex-1 flex-col")}
    >
      <ScrollArea
        className="min-h-0 flex-1"
        appearance="ghost"
        viewportClassName={cn(!isCover && "max-h-100", viewportClassName)}
      >
        <div
          className={cn(
            size === "md" ? "p-component-lg" : "p-component-xl",
            className
          )}
          {...props}
        >
          {children}
        </div>
      </ScrollArea>
    </div>
  )
}

const modalFooterVariants = cva("flex bg-weak", {
  variants: {
    orientation: {
      horizontal: "flex-row items-center",
      vertical: "flex-col",
    },
    align: {
      end: "justify-end gap-component-sm",
      between: "justify-between gap-component-xl",
    },
    size: {
      lg: "px-component-xl py-component-lg",
      md: "px-component-lg py-component-md",
    },
  },
  defaultVariants: {
    orientation: "horizontal",
    align: "end",
    size: "md",
  },
})

type ModalFooterProps = React.ComponentProps<"div"> &
  Omit<VariantProps<typeof modalFooterVariants>, "size">

function ModalFooter({
  className,
  orientation = "horizontal",
  align = "end",
  ...props
}: ModalFooterProps) {
  const ctx = useModalContext()
  const size: ModalHeaderSize = ctx?.size === "md" ? "md" : "lg"
  return (
    <div
      data-slot="modal-footer"
      data-orientation={orientation}
      data-align={align}
      data-size={size}
      className={cn(
        modalFooterVariants({ orientation, align, size }),
        className
      )}
      {...props}
    />
  )
}

export {
  Modal,
  ModalTrigger,
  ModalPortal,
  ModalBackdrop,
  ModalContent,
  ModalClose,
  ModalHeader,
  ModalHeaderContent,
  ModalIcon,
  ModalTitle,
  ModalDescription,
  ModalMain,
  ModalBody,
  ModalFooter,
  modalBackdropVariants,
  modalContainerVariants,
  modalContentVariants,
  modalFooterVariants,
  modalHeaderVariants,
}

export type {
  ModalSize,
  ModalVariant,
  ModalPlacement,
  ModalBackdrop as ModalBackdropVariant,
  ModalHeaderAlign,
  ModalIconAppearance,
  ModalIconType,
  ModalIconShape,
  ModalIconSize,
}
