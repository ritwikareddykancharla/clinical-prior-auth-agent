"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { TabMenu, TabMenuItem } from "@/components/ui/tab-menu"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect

type SidebarContextValue = {
  collapsed: boolean
  setCollapsed: (collapsed: boolean) => void
  toggle: () => void
  id: string
}

const SidebarContext = React.createContext<SidebarContextValue | null>(null)

function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) {
    throw new Error("useSidebar must be used within a <Sidebar>")
  }
  return context
}

type SidebarProps = React.ComponentProps<"aside"> & {
  collapsed?: boolean
  defaultCollapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
  keyboardShortcut?: boolean
}

function Sidebar({
  className,
  collapsed: collapsedProp,
  defaultCollapsed = false,
  onCollapsedChange,
  keyboardShortcut = true,
  id: idProp,
  children,
  ...props
}: SidebarProps) {
  const reactId = React.useId()
  const id = idProp ?? reactId
  const [uncontrolled, setUncontrolled] = React.useState(defaultCollapsed)
  const collapsed = collapsedProp ?? uncontrolled
  const [transitioning, setTransitioning] = React.useState(false)

  const setCollapsed = React.useCallback(
    (next: boolean) => {
      if (collapsedProp === undefined) {
        setUncontrolled(next)
      }
      onCollapsedChange?.(next)
    },
    [collapsedProp, onCollapsedChange]
  )

  const toggle = React.useCallback(
    () => setCollapsed(!collapsed),
    [collapsed, setCollapsed]
  )

  const prevCollapsed = React.useRef(collapsed)
  useIsomorphicLayoutEffect(() => {
    if (prevCollapsed.current === collapsed) return
    prevCollapsed.current = collapsed
    setTransitioning(true)
    const timer = window.setTimeout(() => setTransitioning(false), 300)
    return () => window.clearTimeout(timer)
  }, [collapsed])

  React.useEffect(() => {
    if (!keyboardShortcut) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "b" || !(event.metaKey || event.ctrlKey)) return
      const target = event.target as HTMLElement | null
      if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable
      ) {
        return
      }
      event.preventDefault()
      toggle()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [keyboardShortcut, toggle])

  const context = React.useMemo<SidebarContextValue>(
    () => ({ collapsed, setCollapsed, toggle, id }),
    [collapsed, setCollapsed, toggle, id]
  )

  return (
    <SidebarContext.Provider value={context}>
      <aside
        id={id}
        data-slot="sidebar"
        data-state={collapsed ? "collapsed" : "expanded"}
        data-transitioning={transitioning || undefined}
        className={cn(
          // base
          "group/sidebar bg-static border-light rounded-component-2xl h-full w-[300px] overflow-hidden border",
          // transition
          "transition-[width] duration-300 ease-out",
          // collapsed
          "data-[state=collapsed]:w-[58px]",
          className
        )}
        {...props}
      >
        <div
          data-slot="sidebar-inner"
          className="flex h-full w-[300px] shrink-0 flex-col"
        >
          {children}
        </div>
      </aside>
    </SidebarContext.Provider>
  )
}

function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-header"
      className={cn(
        // base
        "border-light gap-component-sm p-component-md relative flex min-h-12 items-center border-b",
        // transition
        "transition-[padding] duration-300 ease-out",
        // collapsed
        "group-data-[state=collapsed]/sidebar:px-component-sm",
        // collapsed + hover: the trigger fades in over the brand logo, so the logo fades out.
        // Scoped to headers that render a trigger, otherwise the header would go empty on hover.
        "group-[[data-state=collapsed]:hover]/sidebar:has-[[data-slot=sidebar-trigger]]:[&_[data-slot=sidebar-brand-logo]]:opacity-0",
        className
      )}
      {...props}
    />
  )
}

type SidebarBrandProps = React.ComponentProps<"div"> & {
  logo?: React.ReactNode
  logoClassName?: string
  title?: React.ReactNode
  subtitle?: React.ReactNode
}

function SidebarBrand({
  className,
  logo,
  logoClassName,
  title,
  subtitle,
  children,
  ...props
}: SidebarBrandProps) {
  return (
    <div
      data-slot="sidebar-brand"
      className={cn(
        "gap-component-md flex min-w-0 flex-1 items-center",
        className
      )}
      {...props}
    >
      {logo != null && (
        <div
          data-slot="sidebar-brand-logo"
          className={cn(
            "bg-info-weakest p-component-sm flex size-10 shrink-0 items-center justify-center rounded-xl group-data-[transitioning]/sidebar:!opacity-100 [&_svg]:size-6",
            logoClassName
          )}
        >
          {logo}
        </div>
      )}
      {(title != null || subtitle != null || children != null) && (
        <div
          data-slot="sidebar-brand-text"
          className="flex min-w-0 flex-1 flex-col gap-0.5 overflow-hidden transition-opacity duration-200 group-data-[state=collapsed]/sidebar:opacity-0"
        >
          {title != null && (
            <div className="text-ui-control-lg text-strongest truncate font-semibold">
              {title}
            </div>
          )}
          {subtitle != null && (
            <div className="text-ui-control-sm text-placeholder truncate font-medium">
              {subtitle}
            </div>
          )}
          {children}
        </div>
      )}
    </div>
  )
}

function SidebarTrigger({
  className,
  onClick,
  children,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { collapsed, toggle, id } = useSidebar()

  return (
    <Button
      type="button"
      iconOnly
      variant="neutral-light"
      appearance="soft"
      size="lg"
      data-slot="sidebar-trigger"
      data-state={collapsed ? "collapsed" : "expanded"}
      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      aria-expanded={!collapsed}
      aria-controls={id}
      onClick={(event) => {
        onClick?.(event)
        toggle()
      }}
      className={cn(
        // base
        "shrink-0",
        // collapsed
        "group-data-[state=collapsed]/sidebar:absolute group-data-[state=collapsed]/sidebar:top-3 group-data-[state=collapsed]/sidebar:left-2 group-data-[state=collapsed]/sidebar:opacity-0",
        // hover / focus-visible
        "group-[[data-state=collapsed]:hover]/sidebar:opacity-100 group-data-[state=collapsed]/sidebar:focus-visible:opacity-100",
        // transitioning
        "group-data-[transitioning]/sidebar:!opacity-0 group-data-[transitioning]/sidebar:transition-none",
        className
      )}
      {...props}
    >
      {children}
    </Button>
  )
}

function SidebarContent({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <ScrollArea appearance="ghost" fade className="min-h-0 flex-1">
      <div
        data-slot="sidebar-content"
        className={cn(
          // base
          "gap-component-md p-component-md flex w-full flex-col",
          // transition
          "transition-[padding] duration-300 ease-out",
          // collapsed
          "group-data-[state=collapsed]/sidebar:px-1.5",
          className
        )}
        {...props}
      >
        {children}
      </div>
    </ScrollArea>
  )
}

function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-group"
      role="group"
      className={cn("flex flex-col", className)}
      {...props}
    />
  )
}

function SidebarGroupLabel({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-group-label"
      className={cn(
        // base
        "text-ui-overline-sm text-placeholder px-section-xs flex min-h-[30px] items-center uppercase",
        // collapsed
        "group-data-[state=collapsed]/sidebar:px-component-none group-data-[state=collapsed]/sidebar:w-11 group-data-[state=collapsed]/sidebar:justify-center group-data-[state=collapsed]/sidebar:whitespace-nowrap",
        className
      )}
      {...props}
    />
  )
}

function SidebarMenu({
  className,
  ...props
}: React.ComponentProps<typeof TabMenu>) {
  return (
    <TabMenu
      {...props}
      data-slot="sidebar-menu"
      variant="vertical-button"
      className={cn(
        // base
        "w-full",
        // collapsed
        "group-data-[state=collapsed]/sidebar:[&_[data-slot=tab-menu-active-bg]]:!w-11",
        className
      )}
    />
  )
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-menu-item"
      className={cn("contents", className)}
      {...props}
    />
  )
}

type SidebarMenuButtonProps = React.ComponentProps<typeof TabMenuItem> & {
  tooltip?: React.ReactNode
}

function SidebarMenuButton({
  className,
  tooltip,
  children,
  ...props
}: SidebarMenuButtonProps) {
  const { collapsed } = useSidebar()

  const item = (
    <TabMenuItem
      className={cn(
        // collapsed
        "group-data-[state=collapsed]/sidebar:!w-11",
        // transition
        "[&_[data-slot=tab-menu-item-label]]:transition-opacity [&_[data-slot=tab-menu-item-label]]:duration-200",
        // collapsed
        "group-data-[state=collapsed]/sidebar:[&_[data-slot=tab-menu-item-label]]:opacity-0",
        "group-data-[state=collapsed]/sidebar:[&_[data-slot=tab-menu-item-icon][data-position=trailing]]:opacity-0",
        "group-data-[state=collapsed]/sidebar:[&_[data-slot=tab-menu-item-content]>:not([data-slot=tab-menu-item-label])]:opacity-0",
        className
      )}
      {...props}
    >
      {children}
    </TabMenuItem>
  )

  if (tooltip == null || !collapsed) {
    return item
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{item}</TooltipTrigger>
      <TooltipContent side="right" variant="neutral" showArrow>
        {tooltip}
      </TooltipContent>
    </Tooltip>
  )
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn(
        "border-light p-component-md flex flex-col border-t",
        className
      )}
      {...props}
    />
  )
}

export {
  Sidebar,
  SidebarHeader,
  SidebarBrand,
  SidebarTrigger,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  useSidebar,
}
export type { SidebarProps, SidebarBrandProps, SidebarMenuButtonProps }
