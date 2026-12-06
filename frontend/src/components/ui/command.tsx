"use client"

import * as React from "react"
import { RiArrowRightSLine, RiSearchLine } from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"
import { Command as CommandPrimitive } from "cmdk"
import { Dialog as DialogPrimitive, Slot } from "radix-ui"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { TextLink } from "@/components/ui/text-link"

type CommandSize = "md" | "lg"
type CommandBackdrop = "opaque" | "blur" | "transparent"

const CommandContext = React.createContext<{
  size: CommandSize
  backdrop: CommandBackdrop
}>({
  size: "lg",
  backdrop: "blur",
})
function useCommandContext() {
  return React.useContext(CommandContext)
}

function useCommandSize() {
  return React.useContext(CommandContext).size
}

type CommandProps = React.ComponentProps<typeof DialogPrimitive.Root> & {
  size?: CommandSize
  backdrop?: CommandBackdrop
}

function Command({ size = "lg", backdrop = "blur", ...props }: CommandProps) {
  const value = React.useMemo(() => ({ size, backdrop }), [size, backdrop])
  return (
    <CommandContext.Provider value={value}>
      <DialogPrimitive.Root {...props} />
    </CommandContext.Provider>
  )
}

function CommandTrigger(
  props: React.ComponentProps<typeof DialogPrimitive.Trigger>
) {
  return <DialogPrimitive.Trigger data-slot="command-trigger" {...props} />
}

function CommandClose(
  props: React.ComponentProps<typeof DialogPrimitive.Close>
) {
  return <DialogPrimitive.Close data-slot="command-close" {...props} />
}

const commandBackdropVariants = cva(
  [
    // base
    "fixed inset-0 z-50",
    // data-state
    "data-[state=open]:animate-in data-[state=closed]:animate-out",
    "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
  ],
  {
    variants: {
      backdrop: {
        opaque: "bg-static-black/48",
        blur: "bg-static-black/24 backdrop-blur-sm",
        transparent: "bg-transparent",
      },
    },
    defaultVariants: { backdrop: "blur" },
  }
)

type CommandContentProps = React.ComponentProps<
  typeof DialogPrimitive.Content
> &
  Pick<
    React.ComponentProps<typeof CommandPrimitive>,
    "filter" | "shouldFilter" | "value" | "onValueChange"
  > & {
    title?: string
    description?: string
    loop?: boolean
  }

function CommandContent({
  className,
  children,
  title = "Command Menu",
  description,
  filter,
  shouldFilter,
  value,
  onValueChange,
  loop = true,
  ...props
}: CommandContentProps) {
  const { size, backdrop } = useCommandContext()
  return (
    <DialogPrimitive.Portal data-slot="command-portal">
      <DialogPrimitive.Overlay
        data-slot="command-overlay"
        data-backdrop={backdrop}
        className={commandBackdropVariants({ backdrop })}
      />
      <div
        data-slot="command-container"
        className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
      >
        <DialogPrimitive.Content
          data-slot="command-content"
          data-size={size}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            // base
            "bg-weak border-weak shadow-neutral-md pointer-events-auto relative flex max-h-[min(600px,80vh)] w-full flex-col overflow-hidden border outline-none",
            size === "md"
              ? "rounded-component-3xl max-w-150"
              : "rounded-component-4xl max-w-180",
            // data-state
            "data-[state=open]:animate-in data-[state=closed]:animate-out",
            "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            "data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2",
            "duration-200",
            className
          )}
          {...props}
        >
          <DialogPrimitive.Title className="sr-only">
            {title}
          </DialogPrimitive.Title>
          {description && (
            <DialogPrimitive.Description className="sr-only">
              {description}
            </DialogPrimitive.Description>
          )}
          <CommandPrimitive
            data-slot="command-root"
            filter={filter}
            shouldFilter={shouldFilter}
            value={value}
            onValueChange={onValueChange}
            loop={loop}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            {children}
          </CommandPrimitive>
        </DialogPrimitive.Content>
      </div>
    </DialogPrimitive.Portal>
  )
}

function CommandMain({ className, ...props }: React.ComponentProps<"div">) {
  const { size } = useCommandContext()
  return (
    <div
      data-slot="command-main"
      data-size={size}
      className={cn(
        "bg-static flex min-h-0 flex-1 flex-col overflow-hidden",
        size === "md" ? "rounded-b-component-3xl" : "rounded-b-component-4xl",
        className
      )}
      {...props}
    />
  )
}

type CommandInputProps = React.ComponentProps<typeof CommandPrimitive.Input> & {
  showEscHint?: boolean
}

function CommandInput({
  className,
  showEscHint = true,
  ...props
}: CommandInputProps) {
  const { size } = useCommandContext()
  return (
    <div
      data-slot="command-input"
      data-size={size}
      className={cn(
        "group/command-input flex shrink-0 items-center gap-3 border-b transition-colors",
        // resting / hover (only when not focused) / typing
        "bg-static border-light",
        "[&:not(:focus-within):hover]:bg-weakest",
        size === "md" ? "px-section-xs h-11" : "px-section-sm h-14"
      )}
    >
      <RiSearchLine
        className={cn(
          "text-placeholder group-focus-within/command-input:text-strongest shrink-0 transition-colors",
          size === "md" ? "size-5" : "size-6"
        )}
      />
      <CommandPrimitive.Input
        className={cn(
          "text-strongest placeholder:text-placeholder caret-primary-base w-full flex-1 bg-transparent font-medium outline-none disabled:cursor-not-allowed disabled:opacity-50",
          size === "md" ? "text-ui-control-md" : "text-ui-control-xl",
          className
        )}
        {...props}
      />
      {showEscHint && (
        <CommandKbd
          shape="pill"
          size="md"
          className="hidden shrink-0 group-focus-within/command-input:inline-flex"
        >
          ESC
        </CommandKbd>
      )}
    </div>
  )
}

function CommandList({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  const { size } = useCommandContext()
  return (
    <ScrollArea
      className="flex min-h-0 flex-1 flex-col [&_[data-slot=scroll-area-viewport]]:flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!"
      appearance="ghost"
      fade={true}
      size={size === "md" ? "sm" : "md"}
    >
      <CommandPrimitive.List
        data-slot="command-list"
        data-size={size}
        className={cn(
          "[&_[data-slot=command-separator]:last-child]:hidden",
          size === "md" ? "py-component-lg" : "py-component-xl",
          className
        )}
        {...props}
      >
        {children}
      </CommandPrimitive.List>
    </ScrollArea>
  )
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn(
        "text-placeholder text-paragraph-sm py-6 text-center",
        className
      )}
      {...props}
    />
  )
}

type CommandGroupProps = React.ComponentProps<typeof CommandPrimitive.Group> & {
  action?: React.ReactNode
}

function CommandGroup({
  className,
  heading,
  action,
  ...props
}: CommandGroupProps) {
  const { size } = useCommandContext()
  return (
    <>
      <CommandPrimitive.Group
        data-slot="command-group"
        data-size={size}
        heading={
          heading != null ? (
            <span className="flex w-full items-center justify-between gap-2">
              <span className="text-ui-overline-sm text-placeholder truncate uppercase">
                {heading}
              </span>
              {action}
            </span>
          ) : undefined
        }
        className={cn(
          "gap-component-xs flex flex-col",
          "[&_[cmdk-group-items]]:gap-component-xs [&_[cmdk-group-items]]:flex [&_[cmdk-group-items]]:flex-col",
          "[&_[cmdk-group-heading]]:flex [&_[cmdk-group-heading]]:min-h-[30px] [&_[cmdk-group-heading]]:items-center",
          size === "md"
            ? "px-component-sm gap-component-xs [&_[cmdk-group-heading]]:px-component-sm"
            : "px-component-md gap-component-sm [&_[cmdk-group-heading]]:px-component-md",
          className
        )}
        {...props}
      />
      <CommandSeparator />
    </>
  )
}

type CommandItemProps = React.ComponentProps<typeof CommandPrimitive.Item> & {
  featured?: boolean
  large?: boolean
  href?: string
  asChild?: boolean
  target?: React.HTMLAttributeAnchorTarget
  rel?: string
}

const commandItemVariants = cva(
  [
    // base
    "group/command-item gap-component-sm text-body rounded-component-xl relative flex w-full cursor-pointer items-center text-left outline-none select-none",
    // data-disabled
    "data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
  ],
  {
    variants: {
      size: { md: "", lg: "" },
      featured: {
        true: "bg-weakest data-[selected=true]:bg-weak active:bg-weak active:opacity-50",
        false: "data-[selected=true]:bg-weakest active:bg-weak",
      },
      large: {
        true: "[&_[data-slot=command-item-title]]:text-strongest",
        false: "",
      },
    },
    compoundVariants: [
      { large: true, size: "md", class: "p-component-sm" },
      { large: true, size: "lg", class: "p-component-md" },
      { large: false, size: "md", class: "px-component-md py-component-sm" },
      { large: false, size: "lg", class: "px-component-lg py-component-md" },
    ],
    defaultVariants: { size: "lg", featured: false, large: false },
  }
)

function CommandItem({
  className,
  featured = false,
  large = false,
  href,
  asChild = false,
  target,
  rel,
  children,
  ...props
}: CommandItemProps) {
  const { size } = useCommandContext()
  const Comp: React.ElementType = asChild ? Slot.Root : href ? "a" : "button"

  const itemRef = React.useCallback((node: HTMLElement | null) => {
    if (!node) return
    const activate = () => node.click()
    node.addEventListener("cmdk-item-select", activate)
    return () => node.removeEventListener("cmdk-item-select", activate)
  }, [])

  const resolvedTarget = href ? (target ?? "_blank") : undefined
  const linkProps = asChild
    ? {}
    : href
      ? {
          href,
          target: resolvedTarget,
          rel:
            resolvedTarget === "_blank" ? (rel ?? "noopener noreferrer") : rel,
        }
      : { type: "button" as const }

  return (
    <CommandPrimitive.Item asChild {...props}>
      <Comp
        ref={itemRef}
        data-slot="command-item"
        data-featured={featured || undefined}
        data-large={large || undefined}
        data-size={size}
        className={cn(
          commandItemVariants({ size, featured, large }),
          className
        )}
        {...linkProps}
      >
        {children}
      </Comp>
    </CommandPrimitive.Item>
  )
}

function CommandItemIcon({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-item-icon"
      className={cn(
        "text-body flex shrink-0 items-center justify-center [&_svg]:size-5",
        className
      )}
      {...props}
    />
  )
}

type CommandItemContentProps = React.ComponentProps<"div"> & {
  inline?: boolean
}

function CommandItemContent({
  className,
  inline = false,
  ...props
}: CommandItemContentProps) {
  return (
    <div
      data-slot="command-item-content"
      className={cn(
        "flex min-w-0 flex-1",
        inline
          ? "gap-component-sm items-center"
          : "has-[[data-slot=command-item-meta]]:gap-component-xs flex-col justify-center",
        className
      )}
      {...props}
    />
  )
}

function CommandDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-slot="command-dot"
      className={cn(
        "bg-placeholder mx-component-sm size-1 shrink-0 rounded-full",
        className
      )}
    />
  )
}

function CommandItemTitle({
  className,
  children,
  ...props
}: React.ComponentProps<"span">) {
  const { size } = useCommandContext()
  const sizeText = size === "md" ? "text-ui-control-md" : "text-ui-control-lg"
  const segments = React.Children.toArray(children).filter(Boolean)
  const multi = segments.length > 1

  return (
    <span
      data-slot="command-item-title"
      className={cn(
        "text-body min-w-0 font-medium",
        multi ? "flex items-center" : "truncate",
        sizeText,
        className
      )}
      {...props}
    >
      {multi
        ? segments.map((segment, index) => (
            <React.Fragment key={index}>
              {index > 0 && <CommandDot />}
              {segment}
            </React.Fragment>
          ))
        : children}
    </span>
  )
}

function CommandItemSecondary({
  className,
  ...props
}: React.ComponentProps<"span">) {
  const { size } = useCommandContext()
  return (
    <span
      data-slot="command-item-secondary"
      className={cn(
        "text-placeholder shrink-0 truncate font-medium",
        size === "md" ? "text-ui-control-md" : "text-ui-control-lg",
        className
      )}
      {...props}
    />
  )
}

function CommandItemDescription({
  className,
  ...props
}: React.ComponentProps<"span">) {
  const { size } = useCommandContext()
  return (
    <span
      data-slot="command-item-description"
      className={cn(
        "text-body w-full truncate font-normal",
        size === "md" ? "text-paragraph-xs" : "text-paragraph-sm",
        className
      )}
      {...props}
    />
  )
}

function CommandItemMeta({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  const { size } = useCommandContext()
  const segments = React.Children.toArray(children).filter(Boolean)
  return (
    <div
      data-slot="command-item-meta"
      className={cn(
        "text-placeholder text-paragraph-xs flex min-w-0 items-center font-medium",
        className
      )}
      {...props}
    >
      {segments.map((segment, index) => (
        <React.Fragment key={index}>
          {index > 0 && (
            <CommandDot
              className={size === "md" ? "mx-component-sm" : "mx-component-md"}
            />
          )}
          {segment}
        </React.Fragment>
      ))}
    </div>
  )
}

function CommandItemLink({
  className,
  variant = "neutral",
  ...props
}: React.ComponentProps<typeof TextLink>) {
  const { size } = useCommandContext()
  return (
    <TextLink
      data-slot="command-item-link"
      variant={variant}
      size={size === "md" ? "xs" : "sm"}
      className={cn("shrink-0", className)}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof Separator>) {
  const { size } = useCommandContext()
  return (
    <CommandPrimitive.Separator asChild>
      <Separator
        data-slot="command-separator"
        className={cn(
          size === "md" ? "my-section-xs" : "my-section-sm",
          className
        )}
        {...props}
      />
    </CommandPrimitive.Separator>
  )
}

function CommandItemChevron({
  className,
  ...props
}: React.ComponentProps<typeof RiArrowRightSLine>) {
  const { size } = useCommandContext()
  return (
    <RiArrowRightSLine
      className={cn(
        "text-placeholder ml-auto shrink-0",
        size === "md" ? "size-5" : "size-6",
        className
      )}
      {...props}
    />
  )
}

function CommandShortcut({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="command-shortcut"
      className={cn("gap-component-xs ml-auto flex items-center", className)}
      {...props}
    />
  )
}

type CommandKbdProps = Omit<
  React.ComponentProps<typeof Badge>,
  "variant" | "appearance" | "iconOnly"
>

function CommandKbd({
  className,
  shape = "rounded",
  size = "sm",
  children,
  ...props
}: CommandKbdProps) {
  const iconOnly = typeof children !== "string" && typeof children !== "number"
  return (
    <Badge
      data-slot="command-kbd"
      variant="neutral"
      appearance="soft"
      size={size}
      shape={shape}
      iconOnly={iconOnly}
      className={className}
      {...props}
    >
      {children}
    </Badge>
  )
}

function CommandFooter({ className, ...props }: React.ComponentProps<"div">) {
  const { size } = useCommandContext()
  return (
    <div
      data-slot="command-footer"
      data-size={size}
      className={cn(
        "bg-weak gap-component-lg flex items-center",
        size === "md"
          ? "px-component-lg py-component-md"
          : "px-component-xl py-component-lg",
        className
      )}
      {...props}
    />
  )
}

type CommandFooterItemProps = React.ComponentProps<"div"> & {
  label?: React.ReactNode
}

function CommandFooterItem({
  className,
  label,
  children,
  ...props
}: CommandFooterItemProps) {
  return (
    <div
      data-slot="command-footer-item"
      className={cn("gap-component-sm flex items-center", className)}
      {...props}
    >
      {label != null && (
        <span className="text-body text-paragraph-xs font-medium whitespace-nowrap">
          {label}
        </span>
      )}
      {children != null && (
        <span className="gap-component-xs flex items-center">{children}</span>
      )}
    </div>
  )
}

export {
  Command,
  useCommandSize,
  CommandTrigger,
  CommandClose,
  CommandContent,
  CommandMain,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandItemIcon,
  CommandItemContent,
  CommandItemTitle,
  CommandItemSecondary,
  CommandItemDescription,
  CommandItemMeta,
  CommandItemChevron,
  CommandItemLink,
  CommandSeparator,
  CommandShortcut,
  CommandKbd,
  CommandFooter,
  CommandFooterItem,
  commandBackdropVariants,
  commandItemVariants,
}

export type { CommandSize, CommandBackdrop }
