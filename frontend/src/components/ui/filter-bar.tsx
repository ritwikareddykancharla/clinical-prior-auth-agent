"use client"

import * as React from "react"
import { RiSearch2Line } from "@create-ui/assets/icons"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { ButtonGroup, ButtonGroupItem } from "@/components/ui/button-group"
import { Separator } from "@/components/ui/separator"
import { TabMenu, TabMenuItem } from "@/components/ui/tab-menu"
import { Badge } from "@/components/ui/badge"
import { Button, ButtonLabel } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Chip } from "@/components/ui/chip"
import {
  InputGroup,
  InputGroupControl,
  InputGroupSlot,
} from "@/components/ui/input-group"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control"
import { Select } from "@/components/ui/select"

type FilterBarSize = "sm" | "md"
type FilterBarVariant = "segmented" | "tabs" | "search" | "selected"

// Form controls scale xs/sm/md and buttons xs…xl, so one row height needs a different name per primitive.
const SIZES = {
  md: {
    switcher: "md",
    control: "sm",
    badge: "sm",
    chip: "md",
    checkbox: "sm",
    lead: "lg:w-75",
    select: "lg:w-[150px]",
    separator: "h-8",
    // the design draws the select's leading glyph at the chevron's size
    leadingIcon: "[&>svg:first-child]:size-5.5!",
  },
  sm: {
    switcher: "sm",
    control: "xs",
    badge: "xs",
    chip: "sm",
    checkbox: "xs",
    lead: "lg:w-50",
    select: "lg:w-34",
    separator: "h-6",
    leadingIcon: "",
  },
} as const

// `selected` draws its own 4px padding, so its controls step down one size to land on the same row height.
const ACTION_SIZE = {
  md: { default: "lg", selected: "md" },
  sm: { default: "md", selected: "sm" },
} as const

type FilterBarContextValue = {
  size: FilterBarSize
  variant: FilterBarVariant
}

const FilterBarContext = React.createContext<FilterBarContextValue>({
  size: "md",
  variant: "segmented",
})

function useFilterBar() {
  return React.useContext(FilterBarContext)
}

const FilterBarResultContext = React.createContext<{
  appearance: "filled" | "ghost"
} | null>(null)

const filterBarVariants = cva(
  // base
  "flex w-full flex-col lg:flex-row lg:flex-wrap lg:content-center lg:items-center",
  {
    variants: {
      variant: {
        segmented:
          "gap-component-lg lg:gap-x-component-lg lg:justify-between lg:gap-y-6",
        tabs: "gap-component-sm lg:gap-x-component-lg lg:justify-between lg:gap-y-6 lg:min-h-11",
        // no split: the search field flexes, the actions trail it
        search: "",
        // outline, not border: a border would eat 2px and make the children overflow the row
        selected:
          "outline-primary-weak bg-primary-weakest py-component-xs flex-row items-center justify-between outline-1 -outline-offset-1 lg:gap-y-6",
      },
      size: {
        md: "",
        sm: "",
      },
    },
    compoundVariants: [
      { variant: "search", size: "md", className: "gap-component-md" },
      { variant: "search", size: "sm", className: "gap-component-sm" },
      {
        variant: "selected",
        size: "md",
        className: "pl-component-md pr-component-xs rounded-component-xl h-10",
      },
      {
        variant: "selected",
        size: "sm",
        className: "px-component-sm rounded-component-lg h-8",
      },
    ],
    defaultVariants: {
      variant: "segmented",
      size: "md",
    },
  }
)

type FilterBarProps = React.ComponentProps<"div"> &
  VariantProps<typeof filterBarVariants>

function FilterBar({
  className,
  variant = "segmented",
  size = "md",
  children,
  ...props
}: FilterBarProps) {
  const context = React.useMemo<FilterBarContextValue>(
    () => ({ size: size ?? "md", variant: variant ?? "segmented" }),
    [size, variant]
  )

  // The result row renders below the bar, but it has to stay under this provider to inherit `size`.
  const children_ = React.Children.toArray(children)
  const result = children_.filter(isResult)
  const row = children_.filter((child) => !isResult(child))

  const bar = row.length ? (
    <div
      data-slot="filter-bar"
      data-variant={variant}
      data-size={size}
      className={cn(filterBarVariants({ variant, size }), className)}
      {...props}
    >
      {row}
    </div>
  ) : null

  return (
    <FilterBarContext.Provider value={context}>
      {result.length && bar ? (
        <div
          data-slot="filter-bar-stack"
          className="gap-component-lg flex w-full flex-col"
        >
          {bar}
          {result}
        </div>
      ) : (
        (bar ?? result)
      )}
    </FilterBarContext.Provider>
  )
}

function isResult(child: React.ReactNode) {
  return React.isValidElement(child) && child.type === FilterBarResult
}

function FilterBarActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="filter-bar-actions"
      className={cn(
        "gap-component-sm flex w-full flex-col justify-center",
        "lg:w-auto lg:shrink-0 lg:flex-row lg:flex-wrap lg:content-center lg:items-center",
        className
      )}
      {...props}
    />
  )
}

function FilterBarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="filter-bar-group"
      className={cn(
        "gap-component-sm flex w-full items-center lg:w-auto lg:shrink-0",
        className
      )}
      {...props}
    />
  )
}

type FilterBarSegmentedProps = Omit<
  React.ComponentProps<typeof SegmentedControl>,
  "size" | "appearance"
> & { size?: FilterBarSize }

function FilterBarSegmented({
  className,
  variant = "neutral",
  size,
  ...props
}: FilterBarSegmentedProps) {
  const ctx = useFilterBar()
  const resolved = SIZES[size ?? ctx.size]

  return (
    <SegmentedControl
      data-slot="filter-bar-segmented"
      appearance="grouped"
      variant={variant}
      size={resolved.switcher}
      className={cn("w-full shrink-0", resolved.lead, className)}
      {...props}
    />
  )
}

function FilterBarSegment({
  className,
  ...props
}: Omit<React.ComponentProps<typeof SegmentedControlItem>, "size">) {
  return (
    <SegmentedControlItem
      className={cn("min-w-0 flex-1", className)}
      {...props}
    />
  )
}

type FilterBarTabsProps = Omit<
  React.ComponentProps<typeof TabMenu>,
  "size" | "variant" | "indicator"
> & { size?: FilterBarSize }

function FilterBarTabs({ className, size, ...props }: FilterBarTabsProps) {
  const ctx = useFilterBar()

  return (
    <TabMenu
      data-slot="filter-bar-tabs"
      variant="horizontal-line"
      indicator="bottom"
      size={SIZES[size ?? ctx.size].switcher}
      className={cn("w-full lg:w-auto", className)}
      {...props}
    />
  )
}

type FilterBarTabProps = React.ComponentProps<typeof TabMenuItem> & {
  count?: number
}

function FilterBarTab({ count, trailing, ...props }: FilterBarTabProps) {
  return (
    <TabMenuItem
      trailing={
        trailing ??
        (count != null ? (
          <Badge variant="neutral" appearance="soft" size="xs">
            {count}
          </Badge>
        ) : undefined)
      }
      {...props}
    />
  )
}

type FilterBarSearchProps = Omit<
  React.ComponentProps<typeof InputGroupControl>,
  "size" | "className"
> & {
  size?: FilterBarSize
  className?: string
  inputClassName?: string
  icon?: React.ReactNode
}

function FilterBarSearch({
  className,
  inputClassName,
  icon,
  size,
  type = "search",
  ...props
}: FilterBarSearchProps) {
  const ctx = useFilterBar()
  const resolved = SIZES[size ?? ctx.size]

  return (
    <InputGroup
      data-slot="filter-bar-search"
      size={resolved.control}
      className={cn(
        "w-full",
        ctx.variant === "search" ? "min-w-0 lg:flex-1" : resolved.lead,
        className
      )}
    >
      <InputGroupSlot>
        {icon ?? <RiSearch2Line />}
        <InputGroupControl type={type} className={inputClassName} {...props} />
      </InputGroupSlot>
    </InputGroup>
  )
}

type FilterBarSelectProps<
  T extends object = object,
  M extends "single" | "multiple" = "single",
> = Omit<React.ComponentProps<typeof Select<T, M>>, "size" | "className"> & {
  size?: FilterBarSize
  className?: string
  triggerClassName?: string
  icon?: React.ReactNode
  label?: React.ReactNode
  placeholder?: React.ReactNode
  count?: number
}

function FilterBarSelect<
  T extends object = object,
  M extends "single" | "multiple" = "single",
>({
  className,
  triggerClassName,
  icon,
  label,
  placeholder,
  count,
  size,
  children,
  ...props
}: FilterBarSelectProps<T, M>) {
  const ctx = useFilterBar()
  const resolved = SIZES[size ?? ctx.size]

  return (
    <Select
      data-slot="filter-bar-select"
      size={resolved.control}
      className={cn(
        "min-w-0 flex-1 lg:flex-none",
        count == null ? "lg:w-30" : resolved.select,
        className
      )}
      {...props}
    >
      <Select.Trigger
        className={cn(
          resolved.leadingIcon,
          // a static label is chrome, not a value - keep it in body color
          label !== undefined && "data-[placeholder]:text-body",
          triggerClassName
        )}
      >
        {icon}
        {label !== undefined ? (
          <span
            data-slot="filter-bar-select-label"
            className="min-w-0 flex-1 truncate text-left"
          >
            {label}
          </span>
        ) : (
          <Select.Value placeholder={placeholder} />
        )}
        {count ? (
          <Badge
            data-slot="filter-bar-select-count"
            variant="primary"
            appearance="soft"
            size={resolved.badge}
            numberOnly
          >
            {count}
          </Badge>
        ) : null}
      </Select.Trigger>
      <Select.Popover>
        <Select.Group>{children}</Select.Group>
      </Select.Popover>
    </Select>
  )
}

type FilterBarButtonsProps = Omit<
  React.ComponentProps<typeof ButtonGroup>,
  "size"
> & { size?: FilterBarSize }

function FilterBarButtons({
  className,
  variant = "soft",
  size,
  ...props
}: FilterBarButtonsProps) {
  const ctx = useFilterBar()

  return (
    <ButtonGroup
      data-slot="filter-bar-buttons"
      variant={variant}
      size={ACTION_SIZE[size ?? ctx.size].default}
      className={cn("shrink-0", className)}
      {...props}
    />
  )
}

function FilterBarButton(
  props: Omit<React.ComponentProps<typeof ButtonGroupItem>, "size">
) {
  return <ButtonGroupItem data-slot="filter-bar-button" {...props} />
}

type FilterBarActionProps = Omit<
  React.ComponentProps<typeof Button>,
  "size"
> & {
  size?: FilterBarSize
  leading?: React.ReactNode
}

function FilterBarAction({
  className,
  variant,
  appearance,
  size,
  leading,
  children,
  "aria-label": ariaLabel,
  ...props
}: FilterBarActionProps) {
  const ctx = useFilterBar()
  const step = ACTION_SIZE[size ?? ctx.size]
  const inSelected = ctx.variant === "selected"

  return (
    <Button
      data-slot="filter-bar-action"
      variant={variant ?? (inSelected ? "neutral-light" : "primary")}
      appearance={appearance ?? (inSelected ? "ghost" : "solid")}
      size={inSelected ? step.selected : step.default}
      aria-label={
        ariaLabel ?? (typeof children === "string" ? children : undefined)
      }
      className={cn(inSelected && "px-1.5 lg:px-3", className)}
      {...props}
    >
      {leading}
      {children != null && (
        <ButtonLabel className={cn(inSelected && "hidden lg:inline")}>
          {children}
        </ButtonLabel>
      )}
    </Button>
  )
}

type FilterBarClearProps = Omit<React.ComponentProps<typeof Button>, "size"> & {
  size?: FilterBarSize
}

function FilterBarClear({
  className,
  variant = "primary",
  appearance = "ghost",
  size,
  children,
  ...props
}: FilterBarClearProps) {
  const ctx = useFilterBar()
  const result = React.useContext(FilterBarResultContext)

  return (
    <Button
      data-slot="filter-bar-clear"
      variant={variant}
      appearance={appearance}
      size={result ? "sm" : ACTION_SIZE[size ?? ctx.size].selected}
      className={className}
      {...props}
    >
      <ButtonLabel>{children}</ButtonLabel>
    </Button>
  )
}

type FilterBarCheckboxProps = Omit<
  React.ComponentProps<typeof Checkbox>,
  "size"
> & { size?: FilterBarSize }

function FilterBarCheckbox({ size, ...props }: FilterBarCheckboxProps) {
  const ctx = useFilterBar()

  return (
    <Checkbox
      data-slot="filter-bar-checkbox"
      size={SIZES[size ?? ctx.size].checkbox}
      {...props}
    />
  )
}

type FilterBarSeparatorProps = Omit<
  React.ComponentProps<typeof Separator>,
  "direction"
> & { size?: FilterBarSize }

function FilterBarSeparator({
  className,
  size,
  ...props
}: FilterBarSeparatorProps) {
  const ctx = useFilterBar()

  return (
    <Separator
      data-slot="filter-bar-separator"
      direction="vertical"
      className={cn(SIZES[size ?? ctx.size].separator, className)}
      {...props}
    />
  )
}

const filterBarResultVariants = cva(
  "gap-component-sm rounded-component-xl flex w-full flex-wrap content-center items-center",
  {
    variants: {
      appearance: {
        filled: "bg-weak",
        ghost: "",
      },
      size: {
        md: "px-component-md py-component-sm",
        sm: "px-component-sm py-component-xs",
      },
    },
    defaultVariants: {
      appearance: "filled",
      size: "md",
    },
  }
)

type FilterBarResultProps = Omit<React.ComponentProps<"div">, "size"> &
  Omit<VariantProps<typeof filterBarResultVariants>, "size"> & {
    open?: boolean
  }

function FilterBarResult({
  className,
  appearance = "filled",
  open,
  children,
  ...props
}: FilterBarResultProps) {
  const ctx = useFilterBar()
  const animated = open !== undefined
  const [mounted, setMounted] = React.useState(open ?? true)
  const [expanded, setExpanded] = React.useState(open ?? true)

  // Closing usually clears the data the chips are built from, so the last open content is held
  // to keep the row intact while it collapses instead of blinking out first.
  const lastOpenChildren = React.useRef(children)
  if (open !== false) {
    // eslint-disable-next-line react-hooks/refs
    lastOpenChildren.current = children
  }

  React.useEffect(() => {
    if (!animated) return
    if (!open) {
      setExpanded(false)
      return
    }
    // Mount collapsed, then expand on the next frame so the browser has a starting value to transition from.
    setMounted(true)
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setExpanded(true))
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [animated, open])

  const handleTransitionEnd = React.useCallback(
    (event: React.TransitionEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return
      if (event.propertyName !== "grid-template-rows") return
      // Read `open`, not `expanded`: a collapse finishing inside the two-frame reopen gap
      // would unmount a row on its way back in, with nothing left to remount it.
      if (open === false) setMounted(false)
    },
    [open]
  )

  const result = React.useMemo(
    () => ({ appearance: appearance ?? "filled" }),
    [appearance]
  )

  if (!mounted) return null

  return (
    <FilterBarResultContext.Provider value={result}>
      <div
        data-slot="filter-bar-result-wrapper"
        data-state={expanded ? "open" : "closed"}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-400 ease-out",
          expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
        onTransitionEnd={handleTransitionEnd}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            data-slot="filter-bar-result"
            data-appearance={appearance}
            className={cn(
              filterBarResultVariants({ appearance, size: ctx.size }),
              className
            )}
            {...props}
          >
            {/* eslint-disable-next-line react-hooks/refs */}
            {open === false ? lastOpenChildren.current : children}
          </div>
        </div>
      </div>
    </FilterBarResultContext.Provider>
  )
}

function FilterBarResultLabel({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="filter-bar-result-label"
      className={cn("text-body-xs text-placeholder", className)}
      {...props}
    />
  )
}

type FilterBarChipProps = Omit<React.ComponentProps<typeof Chip>, "size"> & {
  size?: FilterBarSize
}

function FilterBarChip({ size, appearance, ...props }: FilterBarChipProps) {
  const ctx = useFilterBar()
  const result = React.useContext(FilterBarResultContext)

  return (
    <Chip
      data-slot="filter-bar-chip"
      size={SIZES[size ?? ctx.size].chip}
      appearance={
        appearance ?? (result?.appearance === "ghost" ? "soft" : "outline")
      }
      {...props}
    />
  )
}

export {
  FilterBar,
  FilterBarAction,
  FilterBarActions,
  FilterBarButton,
  FilterBarButtons,
  FilterBarCheckbox,
  FilterBarChip,
  FilterBarClear,
  FilterBarGroup,
  FilterBarResult,
  FilterBarResultLabel,
  FilterBarSearch,
  FilterBarSegment,
  FilterBarSegmented,
  FilterBarSelect,
  FilterBarSeparator,
  FilterBarTab,
  FilterBarTabs,
  filterBarResultVariants,
  filterBarVariants,
  useFilterBar,
}
export type {
  FilterBarProps,
  FilterBarResultProps,
  FilterBarSize,
  FilterBarVariant,
}
