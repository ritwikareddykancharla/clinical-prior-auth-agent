import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Tabs as TabsPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

type TabsVariant =
  | "vertical-button"
  | "vertical-line"
  | "horizontal-line"
  | "horizontal-button"
type TabsSize = "sm" | "md" | "lg"
type TabsIndicator = "left" | "top" | "bottom"

type TabsContextValue = {
  variant: TabsVariant
  size: TabsSize
  indicator: TabsIndicator | undefined
}

const TabsContext = React.createContext<TabsContextValue>({
  variant: "vertical-button",
  size: "md",
  indicator: undefined,
})

function useTabsContext() {
  return React.useContext(TabsContext)
}

type TabsListContextValue = {
  indicatorReady: boolean
}

const TabsListContext = React.createContext<TabsListContextValue>({
  indicatorReady: false,
})

function useTabsListContext() {
  return React.useContext(TabsListContext)
}

const BG_VARIANTS = new Set<TabsVariant>([
  "vertical-button",
  "horizontal-button",
])

const tabsListVariants = cva("relative flex w-full", {
  variants: {
    variant: {
      "vertical-button": "flex-col",
      "vertical-line": "flex-row",
      "horizontal-line": "flex-row",
      "horizontal-button": "flex-row items-center gap-component-sm",
    },
    size: {
      sm: "",
      md: "",
      lg: "",
    },
    indicator: {
      left: "",
      top: "",
      bottom: "",
    },
  },
  compoundVariants: [
    {
      variant: "vertical-button",
      indicator: "left",
      className: [
        "items-start justify-center px-component-md",
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-l has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-light",
      ],
    },
    {
      variant: "vertical-line",
      indicator: "top",
      className:
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-t " +
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-light",
    },
    {
      variant: "vertical-line",
      indicator: "bottom",
      className:
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-b " +
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-light",
    },
    {
      variant: "horizontal-line",
      indicator: "top",
      className:
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-t " +
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-light",
    },
    {
      variant: "horizontal-line",
      indicator: "bottom",
      className:
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-b " +
        "has-[[data-slot=tabs-trigger]~[data-slot=tabs-trigger]]:border-light",
    },
  ],
  defaultVariants: {
    variant: "vertical-button",
    size: "md",
  },
})

const tabsTriggerVariants = cva(
  [
    // base
    "relative flex shrink-0 outline-none cursor-pointer [&_[data-slot=tabs-trigger-icon]]:shrink-0",
    // transition
    "transition-colors duration-200",
    // before
    "before:absolute before:opacity-0 before:transition-opacity before:duration-200",
    // disabled
    "disabled:cursor-not-allowed disabled:bg-transparent! disabled:text-disabled! disabled:before:opacity-0!",
    // focus-visible
    "focus-visible:outline-2 focus-visible:outline-strong focus-visible:outline-offset-2",
    // data-[state=inactive]
    "data-[state=inactive]:text-body",
    // data-[state=inactive]:hover
    "data-[state=inactive]:hover:text-strongest",
  ],
  {
    variants: {
      variant: {
        "vertical-button": [
          // base
          "w-full items-center my-0.5 [&_[data-slot=tabs-trigger-content]]:contents [&_[data-slot=tabs-trigger-label]]:min-w-0 [&_[data-slot=tabs-trigger-label]]:flex-1 [&_[data-slot=tabs-trigger-label]]:truncate [&_[data-slot=tabs-trigger-label]]:text-left",
          // data-[state=active]
          "data-[state=active]:[&_[data-slot=tabs-trigger-icon][data-position=leading]]:text-primary-base",
        ],
        "vertical-line": [
          // base
          "flex-col items-center justify-center [&_[data-slot=tabs-trigger-content]]:flex [&_[data-slot=tabs-trigger-content]]:items-center [&_[data-slot=tabs-trigger-content]]:gap-component-sm [&_[data-slot=tabs-trigger-label]]:px-1",
          // data-[state=active]
          "data-[state=active]:[&_[data-slot=tabs-trigger-icon]]:text-primary-base",
        ],
        "horizontal-line": [
          // base
          "items-center [&_[data-slot=tabs-trigger-content]]:contents [&_[data-slot=tabs-trigger-label]]:px-1",
          // data-[state=active]
          "data-[state=active]:[&_[data-slot=tabs-trigger-icon]]:text-primary-base",
        ],
        "horizontal-button": [
          // base
          "items-center [&_[data-slot=tabs-trigger-content]]:contents [&_[data-slot=tabs-trigger-label]]:px-component-xs",
          // data-[state=active]
          "data-[state=active]:[&_[data-slot=tabs-trigger-icon]]:text-primary-base",
        ],
      },
      size: {
        sm: "gap-component-xs p-component-sm rounded-lg text-ui-control-sm font-semibold [&_[data-slot=tabs-trigger-icon]>svg]:size-4",
        md: "gap-component-sm p-component-md rounded-xl text-ui-control-md font-semibold [&_[data-slot=tabs-trigger-icon]>svg]:size-5",
        lg: "gap-component-sm p-component-lg rounded-2xl text-ui-control-xl font-semibold [&_[data-slot=tabs-trigger-icon]>svg]:size-6",
      },
      indicator: {
        left: "before:absolute before:-inset-y-0.5 before:left-[calc(-1px-var(--spacing-component-md))] before:w-px before:bg-strongest",
        top: "before:absolute before:left-0 before:right-0 before:-top-0.25 before:h-px before:bg-strongest",
        bottom:
          "before:absolute before:left-0 before:right-0 before:-bottom-0.25 before:h-px before:bg-strongest",
      },
    },
    compoundVariants: [
      {
        variant: [
          "vertical-button",
          "vertical-line",
          "horizontal-line",
          "horizontal-button",
        ],
        className: "data-[state=active]:text-strongest",
      },
      {
        variant: "vertical-line",
        size: "md",
        className: "gap-component-xs",
      },
      {
        variant: "vertical-line",
        size: "sm",
        className: "[&_[data-slot=tabs-trigger-content]]:gap-component-xs",
      },
      {
        variant: "horizontal-line",
        size: "md",
        className: "gap-component-xs [&_[data-slot=tabs-trigger-label]]:px-0.5",
      },
      {
        variant: "horizontal-line",
        size: "sm",
        className: "[&_[data-slot=tabs-trigger-label]]:px-0.5",
      },
      {
        variant: "horizontal-button",
        size: "md",
        className: "gap-component-xs",
      },
    ],
    defaultVariants: {
      variant: "vertical-button",
      size: "md",
    },
  }
)

const tabsContentVariants = cva([
  // base
  "outline-none",
  // focus-visible
  "focus-visible:outline-2 focus-visible:outline-strong focus-visible:outline-offset-2 focus-visible:rounded-lg",
])

const ROUNDED_BY_SIZE: Record<TabsSize, string> = {
  sm: "rounded-lg",
  md: "rounded-xl",
  lg: "rounded-2xl",
}

const TAB_SCROLL =
  "-my-1 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex shrink-0"

type TabsProps = React.ComponentProps<typeof TabsPrimitive.Root> & {
  variant?: TabsVariant
  size?: TabsSize
  indicator?: TabsIndicator
}

function Tabs({
  className,
  variant = "vertical-button",
  size = "md",
  indicator,
  ...props
}: TabsProps) {
  const orientation = variant === "vertical-button" ? "vertical" : "horizontal"
  return (
    <TabsContext.Provider value={{ variant, size, indicator }}>
      <TabsPrimitive.Root
        data-slot="tabs"
        data-variant={variant}
        data-size={size}
        className={cn(
          "flex",
          variant === "vertical-button"
            ? "gap-component-lg flex-row"
            : "flex-col",
          className
        )}
        {...props}
        orientation={orientation}
      />
    </TabsContext.Provider>
  )
}

function TabsList({
  className,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  const { variant, size, indicator } = useTabsContext()

  const containerRef = React.useRef<HTMLDivElement>(null)
  const [indicatorRect, setIndicatorRect] = React.useState({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  })
  const [indicatorReady, setIndicatorReady] = React.useState(false)
  const indicatorReadyRef = React.useRef(false)

  React.useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    const update = () => {
      const active = container.querySelector<HTMLElement>(
        '[data-slot="tabs-trigger"][data-state="active"]'
      )
      if (!active) {
        if (indicatorReadyRef.current) {
          indicatorReadyRef.current = false
          setIndicatorReady(false)
        }
        return
      }
      const containerRect = container.getBoundingClientRect()
      const activeRect = active.getBoundingClientRect()
      setIndicatorRect({
        left: activeRect.left - containerRect.left + container.scrollLeft,
        top: activeRect.top - containerRect.top,
        width: activeRect.width,
        height: activeRect.height,
      })
      if (!indicatorReadyRef.current) {
        indicatorReadyRef.current = true
        setIndicatorReady(true)
      }
    }

    update()

    const ro = new ResizeObserver(update)
    ro.observe(container)
    container
      .querySelectorAll<HTMLElement>('[data-slot="tabs-trigger"]')
      .forEach((el) => ro.observe(el))

    const mo = new MutationObserver(update)
    mo.observe(container, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state"],
      childList: true,
    })

    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [variant, size, indicator])

  const hasBg = BG_VARIANTS.has(variant)
  const hasLeftLine = indicator === "left"
  const hasTopLine = indicator === "top"
  const hasBottomLine = indicator === "bottom"

  const list = (
    <TabsPrimitive.List
      ref={containerRef}
      data-slot="tabs-list"
      className={cn(tabsListVariants({ variant, size, indicator }), className)}
      {...props}
    >
      {hasBg && indicatorReady && (
        <span
          data-slot="tabs-active-bg"
          aria-hidden="true"
          className={cn(
            "bg-weak pointer-events-none absolute transition-all duration-300 ease-out",
            ROUNDED_BY_SIZE[size]
          )}
          style={{
            left: indicatorRect.left,
            top: indicatorRect.top,
            width: indicatorRect.width,
            height: indicatorRect.height,
          }}
        />
      )}
      {hasLeftLine && indicatorReady && (
        <span
          data-slot="tabs-active-line"
          aria-hidden="true"
          className="bg-primary-base pointer-events-none absolute w-px transition-all duration-300 ease-out"
          style={{
            left: -1,
            top: indicatorRect.top - 2,
            height: indicatorRect.height + 4,
          }}
        />
      )}
      {(hasTopLine || hasBottomLine) && indicatorReady && (
        <span
          data-slot="tabs-active-line"
          aria-hidden="true"
          className="bg-primary-base pointer-events-none absolute h-px transition-all duration-300 ease-out"
          style={{
            left: indicatorRect.left,
            top: hasTopLine
              ? indicatorRect.top - 2
              : indicatorRect.top + indicatorRect.height,
            width: indicatorRect.width,
          }}
        />
      )}
      {children}
    </TabsPrimitive.List>
  )

  return (
    <TabsListContext.Provider value={{ indicatorReady }}>
      {variant === "vertical-button" ? (
        list
      ) : (
        <div data-slot="tabs-list-scroll" className={TAB_SCROLL}>
          {list}
        </div>
      )}
    </TabsListContext.Provider>
  )
}

type TabsTriggerProps = React.ComponentProps<typeof TabsPrimitive.Trigger> & {
  leading?: React.ReactNode
  trailing?: React.ReactNode
}

function TabsTrigger({
  className,
  leading,
  trailing,
  children,
  ...props
}: TabsTriggerProps) {
  const { variant, size, indicator } = useTabsContext()
  const { indicatorReady } = useTabsListContext()

  const fallbackBg =
    !indicatorReady && BG_VARIANTS.has(variant)
      ? "data-[state=active]:bg-weak"
      : undefined
  const fallbackLine =
    !indicatorReady && !BG_VARIANTS.has(variant) && indicator
      ? "data-[state=active]:before:opacity-100 data-[state=active]:before:bg-primary-base"
      : undefined

  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      data-variant={variant}
      data-size={size}
      className={cn(
        tabsTriggerVariants({ variant, size, indicator }),
        fallbackBg,
        fallbackLine,
        className
      )}
      {...props}
    >
      {leading && (
        <span data-slot="tabs-trigger-icon" data-position="leading">
          {leading}
        </span>
      )}
      {children != null && (
        <span data-slot="tabs-trigger-content">
          <span data-slot="tabs-trigger-label">{children}</span>
        </span>
      )}
      {trailing && (
        <span data-slot="tabs-trigger-icon" data-position="trailing">
          {trailing}
        </span>
      )}
    </TabsPrimitive.Trigger>
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  const { variant } = useTabsContext()
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        tabsContentVariants(),
        variant === "vertical-button" ? "flex-1" : "mt-component-lg",
        className
      )}
      {...props}
    />
  )
}

export {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  tabsListVariants,
  tabsTriggerVariants,
  tabsContentVariants,
}
export type { TabsSize, TabsVariant, TabsIndicator }
