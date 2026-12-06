import * as React from "react"
import { RiArrowDownSLine } from "@create-ui/assets/icons"
import { cva, type VariantProps } from "class-variance-authority"
import { createPortal } from "react-dom"

import { cn } from "@/lib/utils"
import { Separator } from "@/components/ui/separator"
import { Button, ButtonLabel } from "@/components/ui/button"

function splitChildren(
  children: React.ReactNode,
  match: (child: React.ReactElement) => boolean
) {
  const matched: React.ReactNode[] = []
  const rest: React.ReactNode[] = []

  React.Children.forEach(children, (child, index) => {
    if (!React.isValidElement(child)) {
      rest.push(child)
      return
    }
    const keyed =
      child.key == null
        ? React.cloneElement(child, { key: `navbar-child-${index}` })
        : child
    ;(match(child) ? matched : rest).push(keyed)
  })

  return [matched, rest] as const
}

function composeRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") {
        ref(node)
      } else if (ref != null) {
        ;(ref as React.RefObject<T | null>).current = node
      }
    }
  }
}

const navbarVariants = cva(
  [
    // base
    "bg-static relative",
    "p-component-lg",
    // the bar, its scrim and the drawer share one stacking context
    "data-[state=open]:z-50",
  ],
  {
    variants: {
      bordered: {
        true: "border-light border-b",
        false: "",
      },
      position: {
        static: "w-full",
        sticky: "sticky top-0 z-40 w-full",
      },
    },
    defaultVariants: {
      bordered: false,
      position: "static",
    },
  }
)

type NavbarContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  toggle: () => void
  menuId: string
  triggerRef: React.RefObject<HTMLButtonElement | null>
  barRef: React.RefObject<HTMLElement | null>
}

const NavbarContext = React.createContext<NavbarContextValue | null>(null)

function useNavbar() {
  const context = React.useContext(NavbarContext)
  if (!context) {
    throw new Error("useNavbar must be used within a <Navbar>")
  }
  return context
}

type NavbarProps = React.ComponentProps<"header"> &
  VariantProps<typeof navbarVariants> & {
    open?: boolean
    defaultOpen?: boolean
    onOpenChange?: (open: boolean) => void
  }

function Navbar({
  ref,
  className,
  bordered = false,
  position = "static",
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  children,
  ...props
}: NavbarProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen)
  const open = openProp ?? uncontrolledOpen
  const menuId = React.useId()
  const rootRef = React.useRef<HTMLElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) {
        setUncontrolledOpen(next)
      }
      onOpenChange?.(next)
    },
    [openProp, onOpenChange]
  )

  const toggle = React.useCallback(() => setOpen(!open), [open, setOpen])
  const setRootRef = React.useMemo(() => composeRefs(rootRef, ref), [ref])

  React.useEffect(() => {
    if (!open) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [open, setOpen])

  const context = React.useMemo<NavbarContextValue>(
    () => ({ open, setOpen, toggle, menuId, triggerRef, barRef: rootRef }),
    [open, setOpen, toggle, menuId]
  )

  // The menu is viewport-fixed chrome, so it renders as a sibling of the row.
  const [menuChildren, barChildren] = splitChildren(
    children,
    (child) => child.type === NavbarMenu
  )

  return (
    <NavbarContext.Provider value={context}>
      <header
        ref={setRootRef}
        data-slot="navbar"
        data-bordered={bordered || undefined}
        data-position={position}
        data-state={open ? "open" : "closed"}
        className={cn(navbarVariants({ bordered, position }), className)}
        {...props}
      >
        <div
          data-slot="navbar-inner"
          className="gap-component-lg relative mx-auto flex w-full items-center"
        >
          {barChildren}
        </div>
        {menuChildren}
      </header>
    </NavbarContext.Provider>
  )
}

function NavbarBrand({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="navbar-brand"
      className={cn(
        "gap-component-sm pr-component-md flex items-center [&_svg]:shrink-0",
        className
      )}
      {...props}
    />
  )
}

function NavbarSeparator({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <Separator
      data-slot="navbar-separator"
      direction="vertical"
      className={cn("self-stretch", className)}
      {...props}
    />
  )
}

function NavbarContent({ className, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav
      aria-label="Main"
      data-slot="navbar-content"
      className={cn("gap-component-sm flex items-center", className)}
      {...props}
    />
  )
}

type NavbarLinkProps = React.ComponentProps<"a"> & {
  asChild?: boolean
  active?: boolean
  leading?: React.ReactNode
  trailing?: React.ReactNode
}

function NavbarLink({
  className,
  active = false,
  asChild = false,
  leading,
  trailing,
  children,
  ...props
}: NavbarLinkProps) {
  const slot =
    asChild && React.isValidElement<React.ComponentProps<"a">>(children)
      ? children
      : null
  const labelContent = slot ? slot.props.children : children

  const label = <ButtonLabel>{labelContent}</ButtonLabel>

  const inner = slot ? (
    React.cloneElement(
      slot,
      { "aria-current": active ? "page" : undefined },
      leading,
      label,
      trailing
    )
  ) : (
    <a aria-current={active ? "page" : undefined} {...props}>
      {leading}
      {label}
      {trailing}
    </a>
  )

  return (
    <Button
      asChild
      data-slot="navbar-link"
      data-active={active || undefined}
      variant="neutral-light"
      appearance={active ? "soft" : "ghost"}
      size="md"
      className={cn("border-1 border-transparent px-2", className)}
    >
      {inner}
    </Button>
  )
}

function NavbarActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="navbar-actions"
      className={cn("gap-component-sm ml-auto flex items-center", className)}
      {...props}
    />
  )
}

function NavbarMenuToggle({
  ref,
  className,
  onClick,
  children,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { open, toggle, menuId, triggerRef } = useNavbar()

  return (
    <Button
      ref={ref}
      type="button"
      iconOnly
      variant="neutral-light"
      appearance="ghost"
      size="md"
      data-slot="navbar-menu-toggle"
      data-state={open ? "open" : "closed"}
      aria-expanded={open}
      aria-controls={menuId}
      aria-label={open ? "Close menu" : "Open menu"}
      onClick={(event) => {
        // A responsive bar hides all but one toggle, so the clicked one owns the Escape focus return.
        triggerRef.current = event.currentTarget
        onClick?.(event)
        toggle()
      }}
      className={cn(
        // stays above the scrim, so the ✕ always closes on the first tap
        "group/navbar-toggle data-[state=open]:relative data-[state=open]:z-70",
        className
      )}
      {...props}
    >
      {children ?? (
        <span
          aria-hidden="true"
          className="relative flex size-5 items-center justify-center"
        >
          <span className="bg-heavy absolute h-0.5 w-4 -translate-y-[5px] rounded-full transition-transform duration-200 group-data-[state=open]/navbar-toggle:translate-y-0 group-data-[state=open]/navbar-toggle:rotate-45 motion-reduce:transition-none" />
          <span className="bg-heavy absolute h-0.5 w-5 rounded-full transition-opacity duration-200 group-data-[state=open]/navbar-toggle:opacity-0 motion-reduce:transition-none" />
          <span className="bg-heavy absolute h-0.5 w-4 translate-y-[5px] rounded-full transition-transform duration-200 group-data-[state=open]/navbar-toggle:translate-y-0 group-data-[state=open]/navbar-toggle:-rotate-45 motion-reduce:transition-none" />
        </span>
      )}
    </Button>
  )
}

const navbarMenuHideFrom = {
  sm: "sm:hidden",
  md: "md:hidden",
  lg: "lg:hidden",
  xl: "xl:hidden",
} as const

const FOCUSABLE_SELECTOR =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

const NAVBAR_MENU_DURATION = 200

type NavbarMenuProps = React.ComponentProps<"nav"> & {
  hideFrom?: keyof typeof navbarMenuHideFrom
  modal?: boolean
  anchor?: "screen" | "bar"
}

function NavbarMenu({
  className,
  hideFrom = "md",
  modal = true,
  anchor = "screen",
  children,
  ...props
}: NavbarMenuProps) {
  const { open, setOpen, menuId, triggerRef, barRef } = useNavbar()
  const panelRef = React.useRef<HTMLElement>(null)
  const backdropRef = React.useRef<HTMLDivElement>(null)

  // The footer sits outside the scrolling list.
  const [footer, body] = splitChildren(
    children,
    (child) => child.type === NavbarMenuFooter
  )

  // `present` keeps the panel mounted for its exit, `active` is its open position.
  const [present, setPresent] = React.useState(open)
  const [active, setActive] = React.useState(false)
  const [visible, setVisible] = React.useState(false)

  if (open && !present) {
    setPresent(true)
  }

  React.useEffect(() => {
    if (!open) {
      setActive(false)
      const timer = window.setTimeout(
        () => setPresent(false),
        NAVBAR_MENU_DURATION
      )
      return () => window.clearTimeout(timer)
    }
    const frame = requestAnimationFrame(() => setActive(true))
    return () => cancelAnimationFrame(frame)
  }, [open])

  // The anchor edge (the bar, or a `data-navbar-menu-anchor` ancestor) moves without
  // resizing, as the page scrolls or a banner collapses, so it is read every frame.
  React.useLayoutEffect(() => {
    const panel = panelRef.current
    if (!present || !panel) return
    let anchorElement: HTMLElement | null = null
    let frame = 0
    let last = ""

    const resolveAnchor = () => {
      if (anchorElement?.isConnected) return anchorElement
      const bar = barRef.current
      anchorElement =
        bar?.closest<HTMLElement>("[data-navbar-menu-anchor]") ?? bar
      return anchorElement
    }

    const sync = () => {
      frame = requestAnimationFrame(sync)
      const viewport = window.visualViewport
      const rect = resolveAnchor()?.getBoundingClientRect()
      const top = rect
        ? Math.max(0, rect.bottom - (viewport?.offsetTop ?? 0))
        : 0
      // `window.innerHeight` is the layout viewport, which on phones reaches behind the browser toolbar.
      const height = viewport?.height ?? window.innerHeight
      const next = `${top}|${height}|${rect?.left ?? 0}|${rect?.width ?? 0}`
      if (next === last) return
      last = next

      for (const element of [panel, backdropRef.current]) {
        if (!element) continue
        element.style.setProperty("--navbar-menu-top", `${top}px`)
        element.style.setProperty("--navbar-menu-h", `${height}px`)
        if (rect) {
          element.style.setProperty("--navbar-menu-left", `${rect.left}px`)
          element.style.setProperty("--navbar-menu-w", `${rect.width}px`)
        }
      }
    }

    sync()
    return () => cancelAnimationFrame(frame)
  }, [present, barRef])

  // `hideFrom` decides visibility in CSS, so computed display gates the scroll lock and focus trap.
  React.useLayoutEffect(() => {
    const panel = panelRef.current
    if (!open || !panel) {
      setVisible(false)
      return
    }
    const shown = window.getComputedStyle(panel).display !== "none"
    setVisible(shown)
    if (!shown) {
      setOpen(false)
    }
  }, [open, present, setOpen])

  const isModal = modal && open && visible

  React.useEffect(() => {
    if (!open || modal) return

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        panelRef.current?.contains(target) ||
        barRef.current?.contains(target)
      ) {
        return
      }
      setOpen(false)
    }

    document.addEventListener("pointerdown", onPointerDown, true)
    return () =>
      document.removeEventListener("pointerdown", onPointerDown, true)
  }, [open, modal, setOpen, barRef])

  React.useEffect(() => {
    if (!isModal) return
    const { body } = document
    const previous = body.style.overflow
    body.style.overflow = "hidden"
    return () => {
      body.style.overflow = previous
    }
  }, [isModal])

  React.useEffect(() => {
    if (!isModal) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return
      const panel = panelRef.current
      if (!panel) return

      // The toggle precedes the panel in the DOM, so trigger-then-items is the natural tab order.
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((element) => !element.closest("[inert]"))
      const stops = [triggerRef.current, ...items].filter(
        Boolean
      ) as HTMLElement[]
      if (stops.length === 0) return

      const first = stops[0]
      const last = stops[stops.length - 1]
      const active = document.activeElement

      if (event.shiftKey ? active === first : active === last) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [isModal, triggerRef])

  if (!present) return null

  const attached = anchor === "bar"

  const content = (
    <>
      {modal && (
        <div
          ref={backdropRef}
          aria-hidden="true"
          data-slot="navbar-menu-backdrop"
          data-state={open ? "open" : "closed"}
          onPointerDown={() => setOpen(false)}
          className={cn(
            "bg-static-black/48 fixed",
            attached
              ? // behind the floating bar, which keeps its own stacking order
                "inset-0 z-30"
              : "top-[var(--navbar-menu-top,4rem)] right-0 bottom-0 left-0 z-50",
            navbarMenuHideFrom[hideFrom],
            // motion
            "transition-opacity duration-200 ease-out motion-reduce:transition-none",
            active ? "opacity-100" : "pointer-events-none opacity-0"
          )}
        />
      )}
      <nav
        ref={panelRef}
        id={menuId}
        aria-label="Menu"
        data-slot="navbar-menu"
        data-state={open ? "open" : "closed"}
        inert={!open || undefined}
        className={cn(
          // base
          "bg-static border-light fixed flex flex-col overflow-hidden",
          attached
            ? [
                // a panel dropping under the bar, matching its width
                "rounded-component-xl shadow-neutral-xl z-50 border",
                "top-[calc(var(--navbar-menu-top,4rem)_+_0.5rem)] left-[var(--navbar-menu-left,0px)] w-[var(--navbar-menu-w,100%)]",
                "max-h-[calc(var(--navbar-menu-h,100svh)_-_var(--navbar-menu-top,4rem)_-_1.5rem)]",
                // motion
                "origin-top transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
                active
                  ? "translate-y-0 opacity-100"
                  : "pointer-events-none opacity-0",
                // it drops in from above, and on the way out only fades
                !active && open && "-translate-y-2",
              ]
            : [
                // a right-hung drawer filling the rest of the viewport height
                "shadow-neutral-lg top-[var(--navbar-menu-top,4rem)] right-0 z-60 w-full max-w-[300px] border-l",
                "h-[calc(var(--navbar-menu-h,100svh)_-_var(--navbar-menu-top,4rem))]",
                // motion
                "transition-transform duration-200 ease-out motion-reduce:transition-none",
                active ? "translate-x-0" : "translate-x-full",
              ],
          navbarMenuHideFrom[hideFrom],
          className
        )}
        {...props}
      >
        <div
          data-slot="navbar-menu-body"
          className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain py-2 [scrollbar-gutter:stable]"
        >
          {body}
        </div>
        {footer}
      </nav>
    </>
  )

  // Portaled so an attached panel clears the stacking context of the card the bar floats in.
  return attached && typeof document !== "undefined"
    ? createPortal(content, document.body)
    : content
}

// True inside a group's sub-list, where rows drop their inset to line up under the parent label.
const NavbarMenuNestedContext = React.createContext(false)

function navbarMenuRowClasses(nested: boolean, className?: string) {
  return cn(
    "h-auto min-h-11 justify-start gap-2 border-1 border-transparent px-3 py-2 text-left",
    nested ? "mx-0" : "mx-2",
    className
  )
}

function navbarMenuAffixClasses(stacked: boolean, className?: string) {
  return cn(
    "flex shrink-0 items-center",
    stacked ? "self-start pt-0.5" : "self-center",
    className
  )
}

function NavbarMenuLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="navbar-menu-label"
      className={cn(
        "text-placeholder text-ui-overline-sm mx-2 px-3 pt-3 pb-1 uppercase",
        className
      )}
      {...props}
    />
  )
}

function NavbarMenuSeparator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <Separator
      data-slot="navbar-menu-separator"
      className={cn("my-2", className)}
      {...props}
    />
  )
}

function NavbarMenuFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="navbar-menu-footer"
      className={cn(
        // base
        "bg-static border-light flex shrink-0 flex-col gap-2 border-t p-2",
        "pb-[max(0.5rem,env(safe-area-inset-bottom))]",
        className
      )}
      {...props}
    />
  )
}

type NavbarMenuItemProps = React.ComponentProps<"a"> & {
  asChild?: boolean
  active?: boolean
  description?: React.ReactNode
  leading?: React.ReactNode
  trailing?: React.ReactNode
}

function NavbarMenuItem({
  className,
  active = false,
  asChild = false,
  description,
  leading,
  trailing,
  onClick,
  children,
  ...props
}: NavbarMenuItemProps) {
  const { setOpen } = useNavbar()
  const nested = React.useContext(NavbarMenuNestedContext)

  const slot =
    asChild && React.isValidElement<React.ComponentProps<"a">>(children)
      ? children
      : null
  const labelContent = slot ? slot.props.children : children

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    slot?.props.onClick?.(event)
    onClick?.(event)
    setOpen(false)
  }

  const leadingNode =
    leading != null ? (
      <span
        aria-hidden="true"
        className={navbarMenuAffixClasses(description != null, "text-body")}
      >
        {leading}
      </span>
    ) : null

  // ButtonLabel must stay a direct child: Button looks for it to detect laid-out children.
  const label = (
    <ButtonLabel className="flex min-w-0 flex-1 flex-col items-start gap-0.5 px-0">
      <span className="text-ui-control-lg w-full truncate">{labelContent}</span>
      {description != null ? (
        <span className="text-placeholder text-ui-control-md w-full truncate font-normal">
          {description}
        </span>
      ) : null}
    </ButtonLabel>
  )

  const trailingNode =
    trailing != null ? (
      <span
        className={navbarMenuAffixClasses(description != null, "ml-auto pl-2")}
      >
        {trailing}
      </span>
    ) : null

  const inner = slot ? (
    React.cloneElement(
      slot,
      { "aria-current": active ? "page" : undefined, onClick: handleClick },
      leadingNode,
      label,
      trailingNode
    )
  ) : (
    <a
      aria-current={active ? "page" : undefined}
      onClick={handleClick}
      {...props}
    >
      {leadingNode}
      {label}
      {trailingNode}
    </a>
  )

  return (
    <Button
      asChild
      data-slot="navbar-menu-item"
      data-active={active || undefined}
      variant="neutral-light"
      appearance={active ? "soft" : "ghost"}
      size="lg"
      className={navbarMenuRowClasses(nested, className)}
    >
      {inner}
    </Button>
  )
}

type NavbarMenuGroupProps = Omit<
  React.ComponentProps<"div">,
  "onChange" | "title"
> & {
  label: React.ReactNode
  description?: React.ReactNode
  leading?: React.ReactNode
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}

function NavbarMenuGroup({
  className,
  label,
  description,
  leading,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  children,
  ...props
}: NavbarMenuGroupProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen)
  const open = openProp ?? uncontrolledOpen
  const contentId = React.useId()
  const nested = React.useContext(NavbarMenuNestedContext)

  const toggle = () => {
    if (openProp === undefined) {
      setUncontrolledOpen(!open)
    }
    onOpenChange?.(!open)
  }

  return (
    <div
      data-slot="navbar-menu-group"
      data-state={open ? "open" : "closed"}
      className={cn("flex flex-col", className)}
      {...props}
    >
      <Button
        type="button"
        variant="neutral-light"
        appearance="ghost"
        size="lg"
        data-slot="navbar-menu-group-trigger"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={toggle}
        className={navbarMenuRowClasses(nested)}
      >
        {leading != null ? (
          <span
            aria-hidden="true"
            className={navbarMenuAffixClasses(description != null, "text-body")}
          >
            {leading}
          </span>
        ) : null}
        <ButtonLabel className="flex min-w-0 flex-1 flex-col items-start gap-0.5 px-0">
          <span className="text-ui-control-lg w-full truncate">{label}</span>
          {description != null ? (
            <span className="text-placeholder text-ui-control-md w-full truncate font-normal">
              {description}
            </span>
          ) : null}
        </ButtonLabel>
        <RiArrowDownSLine
          aria-hidden="true"
          className={cn(
            "text-body ml-auto shrink-0 transition-transform duration-200 motion-reduce:transition-none",
            description != null ? "mt-1 self-start" : "self-center",
            open && "rotate-180"
          )}
        />
      </Button>
      {/* 0fr -> 1fr is the height-agnostic way to animate a disclosure open. */}
      <div
        id={contentId}
        inert={!open || undefined}
        data-state={open ? "open" : "closed"}
        className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-out data-[state=open]:grid-rows-[1fr] motion-reduce:transition-none"
      >
        <div className="overflow-hidden">
          <NavbarMenuNestedContext.Provider value={true}>
            <div className="before:bg-light relative mt-0.5 ml-5 flex flex-col gap-0.5 pl-4 before:absolute before:inset-y-0 before:left-0 before:w-px before:content-['']">
              {children}
            </div>
          </NavbarMenuNestedContext.Provider>
        </div>
      </div>
    </div>
  )
}

export {
  Navbar,
  NavbarBrand,
  NavbarSeparator,
  NavbarContent,
  NavbarLink,
  NavbarActions,
  NavbarMenuToggle,
  NavbarMenu,
  NavbarMenuLabel,
  NavbarMenuSeparator,
  NavbarMenuGroup,
  NavbarMenuItem,
  NavbarMenuFooter,
  useNavbar,
  navbarVariants,
}
export type {
  NavbarProps,
  NavbarLinkProps,
  NavbarMenuProps,
  NavbarMenuItemProps,
  NavbarMenuGroupProps,
}
