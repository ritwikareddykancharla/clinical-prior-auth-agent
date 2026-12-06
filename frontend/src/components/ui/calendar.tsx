"use client"

import * as React from "react"
import {
  RiArrowDownSLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiArrowUpSLine,
} from "@create-ui/assets/icons"
import {
  endOfMonth,
  getDayOfWeek,
  getLocalTimeZone,
  startOfMonth,
  startOfYear,
  toCalendar,
  toCalendarDate,
  today,
  type CalendarDate,
} from "@internationalized/date"
import { cva, type VariantProps } from "class-variance-authority"
import {
  Button as AriaButton,
  Calendar as AriaCalendar,
  CalendarCell as AriaCalendarCell,
  CalendarGrid as AriaCalendarGrid,
  CalendarGridBody as AriaCalendarGridBody,
  CalendarGridHeader as AriaCalendarGridHeader,
  CalendarHeaderCell as AriaCalendarHeaderCell,
  CalendarHeading as AriaCalendarHeading,
  RangeCalendar as AriaRangeCalendar,
  CalendarStateContext,
  RangeCalendarStateContext,
  useLocale,
  type CalendarProps as AriaCalendarProps,
  type RangeCalendarProps as AriaRangeCalendarProps,
  type CalendarCellRenderProps,
  type CalendarState,
  type DateValue,
  type RangeCalendarState,
  type RangeValue,
} from "react-aria-components"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { TextLink } from "@/components/ui/text-link"

type CalendarSize = "lg" | "md"
type CalendarAppearance = "primary" | "neutral"
type CalendarShape = "rounded" | "pill" | "square"
type CalendarMode = "single" | "multiple" | "range"
type CalendarHeaderVariant = "single" | "multiple" | "plain"
type CalendarOutsideMonth = "muted" | "hidden"
type CalendarDayOfWeek = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat"

type AnyCalendarState =
  | CalendarState<"single" | "multiple">
  | RangeCalendarState

type CalendarPicker = { offset: number; scope: CalendarPickerScope } | null
type CalendarPickerScope = "month" | "year"

type CalendarContextValue = {
  size: CalendarSize
  appearance: CalendarAppearance
  shape: CalendarShape
  mode: CalendarMode
  headerVariant: CalendarHeaderVariant
  visibleMonths: number
  visibleYears: number
  outsideMonth: CalendarOutsideMonth
  showTodayIndicator: boolean
  isDateIndicated?: (date: DateValue) => boolean
  firstDayOfWeek?: CalendarDayOfWeek
  picker: CalendarPicker
  setPicker: (picker: CalendarPicker) => void
}

const CALENDAR_DEFAULTS: CalendarContextValue = {
  size: "lg",
  appearance: "primary",
  shape: "rounded",
  mode: "single",
  headerVariant: "single",
  visibleMonths: 1,
  visibleYears: 12,
  outsideMonth: "muted",
  showTodayIndicator: false,
  picker: null,
  setPicker: () => {},
}

const CalendarContext = React.createContext<CalendarContextValue | null>(null)

function useCalendarContext() {
  return React.useContext(CalendarContext) ?? CALENDAR_DEFAULTS
}

function useCalendarState(): AnyCalendarState | null {
  const single = React.useContext(CalendarStateContext)
  const range = React.useContext(RangeCalendarStateContext)
  return (range ?? single) as AnyCalendarState | null
}

const SURFACE_RADIUS: Record<CalendarShape, Record<CalendarSize, string>> = {
  rounded: { lg: "rounded-component-xl", md: "rounded-component-lg" },
  pill: { lg: "rounded-component-full", md: "rounded-component-full" },
  square: { lg: "rounded-none", md: "rounded-none" },
}
const SURFACE_RADIUS_LEFT: Record<
  CalendarShape,
  Record<CalendarSize, string>
> = {
  rounded: { lg: "rounded-l-component-xl", md: "rounded-l-component-lg" },
  pill: { lg: "rounded-l-component-full", md: "rounded-l-component-full" },
  square: { lg: "rounded-l-none", md: "rounded-l-none" },
}
const SURFACE_RADIUS_RIGHT: Record<
  CalendarShape,
  Record<CalendarSize, string>
> = {
  rounded: { lg: "rounded-r-component-xl", md: "rounded-r-component-lg" },
  pill: { lg: "rounded-r-component-full", md: "rounded-r-component-full" },
  square: { lg: "rounded-r-none", md: "rounded-r-none" },
}

// ─── Root ─────────────────────────────────────────────────────────────────────

type CalendarStyleProps = {
  size?: CalendarSize
  appearance?: CalendarAppearance
  shape?: CalendarShape
  headerVariant?: CalendarHeaderVariant
  visibleMonths?: number
  visibleYears?: number
  fixedWeeks?: boolean
  outsideMonth?: CalendarOutsideMonth
  showTodayIndicator?: boolean
  isDateIndicated?: (date: DateValue) => boolean
  className?: string
  children?: React.ReactNode
}

type CalendarOwnProps =
  | "className"
  | "children"
  | "visibleDuration"
  | "weeksInMonth"

type CalendarRootProps<T extends DateValue> = CalendarStyleProps &
  (
    | ({ mode?: "single" } & Omit<
        AriaCalendarProps<T, "single">,
        CalendarOwnProps
      >)
    | ({ mode: "multiple" } & Omit<
        AriaCalendarProps<T, "multiple">,
        CalendarOwnProps
      >)
    | ({ mode: "range" } & Omit<AriaRangeCalendarProps<T>, CalendarOwnProps>)
  )

function Calendar<T extends DateValue>(props: CalendarRootProps<T>) {
  const {
    mode = "single",
    size = "lg",
    appearance = "primary",
    shape = "rounded",
    headerVariant = "single",
    visibleMonths = 1,
    visibleYears = 12,
    fixedWeeks = true,
    outsideMonth = "muted",
    showTodayIndicator = false,
    isDateIndicated,
    firstDayOfWeek,
    pageBehavior = "single",
    className,
    children,
    ...rest
  } = props as CalendarStyleProps & { mode?: CalendarMode } & Omit<
      AriaRangeCalendarProps<T>,
      CalendarOwnProps
    >

  const [picker, setPicker] = React.useState<CalendarPicker>(null)

  const context = React.useMemo<CalendarContextValue>(
    () => ({
      size,
      appearance,
      shape,
      mode,
      headerVariant,
      visibleMonths,
      visibleYears,
      outsideMonth,
      showTodayIndicator,
      isDateIndicated,
      firstDayOfWeek,
      picker,
      setPicker,
    }),
    [
      size,
      appearance,
      shape,
      mode,
      headerVariant,
      visibleMonths,
      visibleYears,
      outsideMonth,
      showTodayIndicator,
      isDateIndicated,
      firstDayOfWeek,
      picker,
    ]
  )

  const shared = {
    "data-slot": "calendar",
    "data-size": size,
    "data-appearance": appearance,
    "data-mode": mode,
    firstDayOfWeek,
    pageBehavior,
    visibleDuration: { months: visibleMonths },
    weeksInMonth: fixedWeeks ? 6 : undefined,
    className: cn("flex w-fit flex-col", className),
  }

  const content = children ?? <CalendarMonths />

  return (
    <CalendarContext.Provider value={context}>
      {mode === "range" ? (
        <AriaRangeCalendar {...(rest as AriaRangeCalendarProps<T>)} {...shared}>
          {content}
        </AriaRangeCalendar>
      ) : (
        <AriaCalendar
          {...({
            ...rest,
            selectionMode: mode,
          } as unknown as AriaCalendarProps<T, "single">)}
          {...shared}
        >
          {content}
        </AriaCalendar>
      )}
    </CalendarContext.Provider>
  )
}

// ─── Panel shell ──────────────────────────────────────────────────────────────

const PANEL_RADIUS: Record<CalendarSize, string> = {
  lg: "rounded-component-3xl",
  md: "rounded-component-2xl",
}

const MONTHS_RADIUS: Record<CalendarSize, string> = {
  lg: "rounded-b-component-3xl",
  md: "rounded-b-component-2xl",
}

function CalendarPanel({ className, ...props }: React.ComponentProps<"div">) {
  const { size } = useCalendarContext()

  return (
    <div
      data-slot="calendar-panel"
      className={cn(
        "border-weak bg-weak shadow-neutral-sm flex items-start overflow-clip border",
        PANEL_RADIUS[size],
        className
      )}
      {...props}
    />
  )
}

function CalendarBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="calendar-body"
      className={cn(
        "group/calendar-body border-light bg-weak flex min-w-0 flex-col items-center overflow-clip border-l first:border-l-0",
        className
      )}
      {...props}
    />
  )
}

function CalendarMonths({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  const { size, visibleMonths } = useCalendarContext()

  return (
    <div
      data-slot="calendar-months"
      className={cn(
        "bg-static flex overflow-clip",
        MONTHS_RADIUS[size],
        "group-not-first/calendar-body:rounded-bl-none group-not-last/calendar-body:rounded-br-none",
        className
      )}
      {...props}
    >
      {children ??
        Array.from({ length: visibleMonths }, (_, index) => (
          <CalendarMonth key={index} offset={index} />
        ))}
    </div>
  )
}

function CalendarMonth({
  offset = 0,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { offset?: number }) {
  const { size } = useCalendarContext()
  const view = useCalendarMonthView(offset)

  return (
    <div
      data-slot="calendar-month"
      data-offset={offset}
      data-view={view.kind}
      className={cn(
        "border-weak p-component-lg flex flex-col border-r last:border-r-0",
        size === "lg" ? "gap-component-lg" : "gap-component-md",
        className
      )}
      {...props}
    >
      {children ?? (
        <>
          <CalendarHeader offset={offset} />
          {view.kind === "days" ? (
            <CalendarGrid offset={offset} />
          ) : (
            <CalendarPickerGrid scope={view.kind} offset={view.anchor} />
          )}
        </>
      )}
    </div>
  )
}

type CalendarMonthView = {
  kind: "days" | CalendarPickerScope
  anchor: number
}

function useCalendarMonthView(offset: number): CalendarMonthView {
  const { picker, headerVariant, visibleMonths } = useCalendarContext()

  if (!picker || headerVariant === "plain")
    return { kind: "days", anchor: offset }

  if (headerVariant === "multiple") {
    return picker.offset === offset
      ? { kind: picker.scope, anchor: offset }
      : { kind: "days", anchor: offset }
  }

  if (visibleMonths < 2) return { kind: picker.scope, anchor: 0 }
  if (offset === 0) return { kind: "month", anchor: 0 }
  if (offset === 1) return { kind: "year", anchor: 0 }
  return { kind: "days", anchor: offset }
}

// ─── Header ───────────────────────────────────────────────────────────────────

const NAV_SIZE: Record<CalendarSize, string> = {
  lg: "size-8",
  md: "size-6",
}

const HEADER_CLASSES: Record<CalendarSize, string> = {
  lg: "h-10 w-[292px]",
  md: "h-8 w-[236px]",
}

function CalendarHeader({
  offset = 0,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { offset?: number }) {
  const { size, visibleMonths } = useCalendarContext()
  const showPrevious = offset === 0
  const showNext = offset === visibleMonths - 1

  return (
    <div
      data-slot="calendar-header"
      className={cn(
        "flex items-center justify-between",
        HEADER_CLASSES[size],
        className
      )}
      {...props}
    >
      {children ?? (
        <>
          {showPrevious ? (
            <CalendarNavButton slot="previous" />
          ) : (
            <span aria-hidden className={cn("shrink-0", NAV_SIZE[size])} />
          )}
          <CalendarMonthYear offset={offset} />
          {showNext ? (
            <CalendarNavButton slot="next" />
          ) : (
            <span aria-hidden className={cn("shrink-0", NAV_SIZE[size])} />
          )}
        </>
      )}
    </div>
  )
}

function CalendarNavButton({
  slot,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof AriaButton>, "className" | "slot"> & {
  slot: "previous" | "next"
  className?: string
}) {
  const { size, picker, visibleYears } = useCalendarContext()
  const state = useCalendarState()

  const shared = {
    "data-slot": `calendar-nav-${slot}`,
    className: cn(
      buttonVariants({
        variant: "neutral-light",
        appearance: "ghost",
        size: size === "lg" ? "md" : "sm",
        iconOnly: true,
      }),
      className
    ),
    children:
      children ??
      (slot === "previous" ? <RiArrowLeftSLine /> : <RiArrowRightSLine />),
  }

  if (!picker || !state) {
    return <AriaButton slot={slot} {...shared} {...props} />
  }

  const step = { years: picker.scope === "year" ? visibleYears : 1 }
  const target =
    slot === "previous"
      ? state.focusedDate.subtract(step)
      : state.focusedDate.add(step)
  const limit = slot === "previous" ? state.minValue : state.maxValue
  const isDisabled =
    !!limit &&
    (slot === "previous"
      ? endOfMonth(target).compare(limit) < 0
      : startOfMonth(target).compare(limit) > 0)

  return (
    <AriaButton
      slot={null}
      isDisabled={isDisabled}
      onPress={() => state.setFocusedDate(target)}
      {...shared}
      {...props}
    />
  )
}

const MONTH_YEAR_TRIGGER_CLASSES: Record<CalendarSize, string> = {
  lg: "h-8 gap-0.5 rounded-lg px-3 py-1.5 text-ui-control-md",
  md: "h-6 gap-0.5 rounded-md px-2 py-1 text-ui-control-sm",
}
const MONTH_YEAR_CHEVRON_CLASSES: Record<CalendarSize, string> = {
  lg: "size-5",
  md: "size-4",
}
const MONTH_YEAR_LABEL_CLASSES: Record<CalendarSize, string> = {
  lg: "px-component-xs",
  md: "px-0.5",
}

const MONTH_YEAR_OPEN_CLASSES: Record<CalendarAppearance, string> = {
  primary: "bg-primary-weakest text-primary-base",
  neutral: "bg-light text-strongest",
}

function CalendarMonthYear({
  offset = 0,
  className,
  ...props
}: React.ComponentProps<"div"> & { offset?: number }) {
  const { headerVariant } = useCalendarContext()

  if (headerVariant === "plain") {
    return <CalendarHeading offset={offset} className={className} />
  }

  if (headerVariant === "multiple") {
    return (
      <div
        data-slot="calendar-month-year"
        className={cn("gap-component-xs flex items-center", className)}
        {...props}
      >
        <CalendarMonthYearTrigger offset={offset} scope="month" />
        <CalendarMonthYearTrigger offset={offset} scope="year" />
      </div>
    )
  }

  return (
    <CalendarMonthYearTrigger
      offset={offset}
      scope="both"
      className={className}
    />
  )
}

function CalendarHeading({
  offset = 0,
  className,
  ...props
}: Omit<React.ComponentProps<typeof AriaCalendarHeading>, "offset"> & {
  offset?: number
}) {
  const { size } = useCalendarContext()

  return (
    <AriaCalendarHeading
      data-slot="calendar-heading"
      offset={offset ? { months: offset } : undefined}
      format={{ month: "long", year: "numeric" }}
      className={cn(
        "text-body font-semibold",
        size === "lg" ? "text-ui-control-md" : "text-ui-control-sm",
        className
      )}
      {...props}
    />
  )
}

function CalendarMonthYearTrigger({
  offset = 0,
  scope = "both",
  className,
}: {
  offset?: number
  scope?: "month" | "year" | "both"
  className?: string
}) {
  const { size, appearance, picker, setPicker, visibleMonths } =
    useCalendarContext()

  const isOpen =
    scope === "both"
      ? picker !== null
      : picker?.offset === offset && picker.scope === scope

  const labelOffset = scope === "both" && isOpen ? 0 : offset
  const { monthLabel, yearLabel } = useCalendarMonthYear(labelOffset)

  const label =
    scope === "month"
      ? monthLabel
      : scope === "year"
        ? yearLabel
        : `${monthLabel} ${yearLabel}`

  return (
    <AriaButton
      slot={null}
      data-slot="calendar-month-year-trigger"
      data-scope={scope}
      data-state={isOpen ? "open" : "closed"}
      onPress={() =>
        setPicker(
          isOpen
            ? null
            : {
                offset: scope === "both" ? 0 : offset,
                scope:
                  scope === "year" || (scope === "both" && visibleMonths < 2)
                    ? "year"
                    : "month",
              }
        )
      }
      className={cn(
        "flex cursor-pointer items-center justify-center overflow-clip font-semibold outline-2 outline-transparent transition-colors",
        // focus-visible
        "focus-visible:outline-strong focus-visible:outline-offset-2",
        // data-disabled
        "data-disabled:text-disabled data-disabled:pointer-events-none",
        isOpen
          ? MONTH_YEAR_OPEN_CLASSES[appearance]
          : "text-body bg-weak hover:bg-light",
        MONTH_YEAR_TRIGGER_CLASSES[size],
        className
      )}
    >
      <span className={cn("whitespace-nowrap", MONTH_YEAR_LABEL_CLASSES[size])}>
        {label}
      </span>
      {isOpen ? (
        <RiArrowUpSLine className={MONTH_YEAR_CHEVRON_CLASSES[size]} />
      ) : (
        <RiArrowDownSLine className={MONTH_YEAR_CHEVRON_CLASSES[size]} />
      )}
    </AriaButton>
  )
}

type CalendarMonthYearItem = {
  key: string
  date: CalendarDate
  formatted: string
  isSelected: boolean
  isDisabled: boolean
  select: () => void
}

function CalendarPickerGrid({
  scope,
  offset = 0,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  scope: CalendarPickerScope
  offset?: number
}) {
  const { size, setPicker, headerVariant, visibleMonths } = useCalendarContext()
  const { months, years } = useCalendarMonthYear(offset)
  const items = scope === "year" ? years : months

  const handleSelect = () => {
    if (headerVariant !== "single" || scope !== "year") {
      setPicker(null)
      return
    }
    if (visibleMonths < 2) setPicker({ offset, scope: "month" })
  }

  return (
    <div
      data-slot={`calendar-${scope}-grid`}
      className={cn(
        "grid w-full min-w-0 flex-1 grid-cols-3 content-start overflow-clip",
        size === "lg" ? "gap-component-sm" : "gap-component-xs",
        className
      )}
      {...props}
    >
      {items.map((item) => (
        <CalendarMonthYearItem
          key={item.key}
          item={item}
          onSelect={handleSelect}
        />
      ))}
    </div>
  )
}

const calendarMonthYearItemVariants = cva(
  [
    // base
    "relative flex w-full min-w-0 cursor-pointer items-center justify-center outline-2 outline-transparent transition-colors select-none",
    // focus-visible
    "focus-visible:outline-strong focus-visible:outline-offset-2",
    // data-disabled
    "data-disabled:text-disabled data-disabled:pointer-events-none data-disabled:bg-transparent data-disabled:shadow-none",
  ],
  {
    variants: {
      size: {
        lg: "h-10 text-body-sm",
        md: "h-8 text-body-xs",
      },
      shape: {
        rounded: "",
        pill: "rounded-component-full",
        square: "rounded-none",
      },
      appearance: {
        primary: "",
        neutral: "",
      },
      selected: {
        true: "",
        false: "bg-weakest text-body hover:bg-weak",
      },
    },
    compoundVariants: [
      { shape: "rounded", size: "lg", className: "rounded-component-xl" },
      { shape: "rounded", size: "md", className: "rounded-component-lg" },
      {
        selected: true,
        appearance: "primary",
        className: [
          // base
          "bg-primary-500 shadow-component-primary-default text-white",
          // hover
          "hover:bg-primary-600 hover:shadow-component-primary-hover",
        ],
      },
      {
        selected: true,
        appearance: "neutral",
        className: [
          // base
          "bg-strong text-static shadow-component-neutral-default",
          // hover
          "hover:bg-strongest hover:shadow-component-neutral-hover",
        ],
      },
    ],
    defaultVariants: {
      size: "lg",
      shape: "rounded",
      appearance: "primary",
      selected: false,
    },
  }
)

function CalendarMonthYearItem({
  item,
  onSelect,
}: {
  item: CalendarMonthYearItem
  onSelect?: () => void
}) {
  const { size, shape, appearance } = useCalendarContext()

  return (
    <AriaButton
      slot={null}
      data-slot="calendar-month-year-item"
      data-selected={item.isSelected || undefined}
      isDisabled={item.isDisabled}
      onPress={() => {
        item.select()
        onSelect?.()
      }}
      className={cn(
        calendarMonthYearItemVariants({
          size,
          shape,
          appearance,
          selected: item.isSelected,
        })
      )}
    >
      {item.formatted}
    </AriaButton>
  )
}

function useCalendarMonthYear(offset: number) {
  const state = useCalendarState()
  const { visibleYears } = useCalendarContext()
  const { locale } = useLocale()

  const timeZone = state?.timeZone ?? getLocalTimeZone()
  const anchor = state
    ? offset
      ? state.visibleRange.start.add({ months: offset })
      : state.visibleRange.start
    : null

  const monthFormatter = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "short", timeZone }),
    [locale, timeZone]
  )
  const monthLongFormatter = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "long", timeZone }),
    [locale, timeZone]
  )
  const yearFormatter = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { year: "numeric", timeZone }),
    [locale, timeZone]
  )

  const focusMonth = React.useCallback(
    (date: CalendarDate) => {
      if (!state) return
      state.setFocusedDate(offset ? date.subtract({ months: offset }) : date)
    },
    [state, offset]
  )

  const isMonthDisabled = React.useCallback(
    (date: CalendarDate) => {
      const min = state?.minValue
      const max = state?.maxValue
      if (min && endOfMonth(date).compare(min) < 0) return true
      if (max && startOfMonth(date).compare(max) > 0) return true
      return false
    },
    [state?.minValue, state?.maxValue]
  )

  const months = React.useMemo<CalendarMonthYearItem[]>(() => {
    if (!anchor) return []
    const start = startOfYear(anchor)
    return Array.from({ length: 12 }, (_, index) => {
      const date = start.add({ months: index })
      return {
        key: `month-${index}`,
        date,
        formatted: monthFormatter.format(date.toDate(timeZone)),
        isSelected: date.month === anchor.month,
        isDisabled: isMonthDisabled(date),
        select: () => focusMonth(date),
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    anchor?.era,
    anchor?.year,
    anchor?.month,
    monthFormatter,
    timeZone,
    isMonthDisabled,
    focusMonth,
  ])

  const years = React.useMemo<CalendarMonthYearItem[]>(() => {
    if (!anchor) return []
    const half = Math.floor(visibleYears / 2)
    return Array.from({ length: visibleYears }, (_, index) => {
      const date = anchor.set({ year: anchor.year - half + index })
      return {
        key: `year-${date.year}`,
        date,
        formatted: yearFormatter.format(date.toDate(timeZone)),
        isSelected: date.year === anchor.year,
        isDisabled: isMonthDisabled(date),
        select: () => focusMonth(date),
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    anchor?.era,
    anchor?.year,
    anchor?.month,
    visibleYears,
    yearFormatter,
    timeZone,
    isMonthDisabled,
    focusMonth,
  ])

  return {
    months,
    years,
    monthLabel: anchor
      ? monthLongFormatter.format(anchor.toDate(timeZone))
      : "",
    yearLabel: anchor ? yearFormatter.format(anchor.toDate(timeZone)) : "",
  }
}

// ─── Grid ─────────────────────────────────────────────────────────────────────

const WEEKDAY_CLASSES: Record<CalendarSize, string> = {
  lg: "h-6 w-10 text-ui-overline-sm font-semibold",
  md: "h-5 w-8 text-ui-overline-xs",
}

function CalendarGrid({
  offset = 0,
  weekdayStyle = "short",
  weekdayLength = 2,
  className,
  ...props
}: Omit<
  React.ComponentProps<typeof AriaCalendarGrid>,
  "offset" | "children"
> & {
  offset?: number
  weekdayLength?: number
}) {
  const { size } = useCalendarContext()

  return (
    <AriaCalendarGrid
      data-slot="calendar-grid"
      offset={offset ? { months: offset } : undefined}
      weekdayStyle={weekdayStyle}
      className={cn(
        "-mx-0.5 -my-1 border-separate border-spacing-x-0.5 border-spacing-y-1 [&_td]:p-0 [&_th]:p-0",
        className
      )}
      {...props}
    >
      <AriaCalendarGridHeader>
        {(day) => (
          <AriaCalendarHeaderCell
            data-slot="calendar-weekday"
            className={cn(
              "text-placeholder text-center uppercase",
              WEEKDAY_CLASSES[size]
            )}
          >
            {day.slice(0, weekdayLength)}
          </AriaCalendarHeaderCell>
        )}
      </AriaCalendarGridHeader>
      <AriaCalendarGridBody>
        {(date) => <CalendarDay date={date} />}
      </AriaCalendarGridBody>
    </AriaCalendarGrid>
  )
}

// ─── Day ──────────────────────────────────────────────────────────────────────

const calendarDayVariants = cva(
  [
    // base
    "group/day relative flex cursor-pointer items-center justify-center outline-2 outline-transparent select-none",
    // transition
    "transition-colors",
    // focus-visible
    "data-focus-visible:outline-primary-base data-focus-visible:z-20 data-focus-visible:outline-offset-2",
    // data-disabled
    "data-disabled:cursor-not-allowed",
  ],
  {
    variants: {
      size: {
        lg: "size-10 text-body-sm",
        md: "size-8 text-body-xs",
      },
      shape: {
        rounded: "",
        pill: "rounded-component-full",
        square: "rounded-none",
      },
    },
    compoundVariants: [
      { shape: "rounded", size: "lg", className: "rounded-component-xl" },
      { shape: "rounded", size: "md", className: "rounded-component-lg" },
    ],
    defaultVariants: { size: "lg", shape: "rounded" },
  }
)

const DAY_INDICATOR_CLASSES: Record<CalendarSize, string> = {
  lg: "bottom-2 h-0.5",
  md: "bottom-[5px] h-px",
}

type DayTone =
  | "default"
  | "range"
  | "selected"
  | "disabled"
  | "unavailable"
  | "today"

const DAY_TEXT: Record<CalendarAppearance, Record<DayTone, string>> = {
  primary: {
    default: "text-body",
    today: "text-primary-base",
    range: "text-primary-base",
    selected: "text-white",
    disabled: "text-disabled",
    unavailable: "text-error-base",
  },
  neutral: {
    default: "text-body",
    today: "text-strongest",
    range: "text-strongest",
    selected: "text-static",
    disabled: "text-disabled",
    unavailable: "text-error-base",
  },
}

const DAY_INDICATOR_BG: Record<CalendarAppearance, Record<DayTone, string>> = {
  primary: {
    default: "bg-body",
    today: "bg-primary-base",
    range: "bg-primary-base",
    selected: "bg-white",
    disabled: "bg-disabled",
    unavailable: "bg-error-base",
  },
  neutral: {
    default: "bg-body",
    today: "bg-strongest",
    range: "bg-strongest",
    selected: "bg-static",
    disabled: "bg-disabled",
    unavailable: "bg-error-base",
  },
}

type DayVisual = {
  tone: DayTone
  hidden: boolean
  muted: boolean
  isSolid: boolean
  isBand: boolean
  isBandStart: boolean
  isBandEnd: boolean
  isTodayOutline: boolean
}

type DayRangeEdges = { isStart: boolean; isEnd: boolean }

function getRangeEdges(
  state: AnyCalendarState | null,
  date: CalendarDate
): DayRangeEdges | null {
  if (!state || !("highlightedRange" in state)) return null
  const range = state.highlightedRange
  if (!range) return null
  if (date.compare(range.start) < 0 || date.compare(range.end) > 0) return null
  return {
    isStart: date.compare(range.start) === 0,
    isEnd: date.compare(range.end) === 0,
  }
}

function resolveDayVisual(
  renderProps: CalendarCellRenderProps,
  {
    mode,
    outsideMonth,
    outsideRange,
    isRowStart,
    isRowEnd,
  }: {
    mode: CalendarMode
    outsideMonth: CalendarOutsideMonth
    outsideRange: DayRangeEdges | null
    isRowStart: boolean
    isRowEnd: boolean
  }
): DayVisual {
  const isRange = mode === "range"
  const outside = renderProps.isOutsideMonth
  const muted = outside && outsideMonth === "muted"
  const disabled = renderProps.isDisabled || muted

  const inRange = isRange && (renderProps.isSelected || outsideRange !== null)
  const isCap =
    inRange && (renderProps.isSelectionStart || renderProps.isSelectionEnd)
  const isSolid = renderProps.isSelected && (!isRange || isCap) && !disabled

  const isBandStart = renderProps.isSelectionStart || !!outsideRange?.isStart
  const isBandEnd = renderProps.isSelectionEnd || !!outsideRange?.isEnd

  const reachesLeft = !isBandStart && !isRowStart
  const reachesRight = !isBandEnd && !isRowEnd

  const tone: DayTone = disabled
    ? "disabled"
    : isSolid
      ? "selected"
      : renderProps.isUnavailable
        ? "unavailable"
        : inRange
          ? "range"
          : renderProps.isToday
            ? "today"
            : "default"

  return {
    tone,
    hidden: outside && outsideMonth === "hidden",
    muted,
    isSolid,
    isBand: inRange && !(isCap && disabled) && (reachesLeft || reachesRight),
    isBandStart,
    isBandEnd,
    isTodayOutline: renderProps.isToday && !isSolid && !disabled,
  }
}

function CalendarDay({
  date,
  className,
  ...props
}: React.ComponentProps<typeof AriaCalendarCell>) {
  const {
    size,
    shape,
    appearance,
    mode,
    outsideMonth,
    showTodayIndicator,
    isDateIndicated,
    firstDayOfWeek,
  } = useCalendarContext()
  const state = useCalendarState()
  const { locale } = useLocale()
  const isIndicated = isDateIndicated?.(date) ?? false

  const radius = SURFACE_RADIUS[shape][size]
  const radiusLeft = SURFACE_RADIUS_LEFT[shape][size]
  const radiusRight = SURFACE_RADIUS_RIGHT[shape][size]
  const outsideRange = getRangeEdges(state, date)

  const column = getDayOfWeek(date, locale, firstDayOfWeek)
  const visualOptions = {
    mode,
    outsideMonth,
    outsideRange,
    isRowStart: column === 0,
    isRowEnd: column === 6,
  }

  return (
    <AriaCalendarCell
      date={date}
      data-slot="calendar-day"
      className={(renderProps) => {
        const visual = resolveDayVisual(renderProps, visualOptions)
        return cn(
          calendarDayVariants({ size, shape }),
          DAY_TEXT[appearance][visual.tone],
          visual.muted && "pointer-events-none",
          visual.hidden && "invisible",
          typeof className === "function" ? className(renderProps) : className
        )
      }}
      {...props}
    >
      {(renderProps) => {
        const visual = resolveDayVisual(renderProps, visualOptions)

        return (
          <>
            {visual.isBand ? (
              <span
                aria-hidden
                data-slot="calendar-day-range"
                className={cn(
                  "pointer-events-none absolute inset-y-0 border-y",
                  visual.isBandStart
                    ? cn("left-0", radiusLeft)
                    : visualOptions.isRowStart
                      ? "left-0"
                      : "-left-px",
                  visual.isBandEnd
                    ? cn("right-0", radiusRight)
                    : visualOptions.isRowEnd
                      ? "right-0"
                      : "-right-px",
                  visual.tone === "disabled"
                    ? "bg-weakest border-weak"
                    : appearance === "primary"
                      ? "bg-primary-weakest border-primary-weak"
                      : "bg-weak border-medium"
                )}
              />
            ) : null}
            <span
              aria-hidden
              data-slot="calendar-day-surface"
              className={cn(
                "pointer-events-none absolute inset-0",
                radius,
                visual.isSolid &&
                  (appearance === "primary"
                    ? "bg-primary-500 shadow-component-primary-default group-data-[hovered]/day:bg-primary-600 group-data-[hovered]/day:shadow-component-primary-hover"
                    : "bg-strong shadow-component-neutral-default group-data-[hovered]/day:bg-strongest group-data-[hovered]/day:shadow-component-neutral-hover"),
                visual.isTodayOutline &&
                  (appearance === "primary"
                    ? "border-primary-weak border"
                    : "border-light border"),
                !visual.isSolid &&
                  !visual.muted &&
                  !renderProps.isDisabled &&
                  (visual.tone === "range"
                    ? appearance === "primary"
                      ? "group-data-[hovered]/day:bg-primary-weak"
                      : "group-data-[hovered]/day:bg-light"
                    : "group-data-[hovered]/day:bg-weakest")
              )}
            />
            <span data-slot="calendar-day-label" className="relative z-10">
              {renderProps.formattedDate}
            </span>
            {isIndicated || (showTodayIndicator && renderProps.isToday) ? (
              <span
                aria-hidden
                data-slot="calendar-day-indicator"
                className={cn(
                  "pointer-events-none absolute left-1/2 z-10 w-1.5 -translate-x-1/2 rounded-full",
                  DAY_INDICATOR_CLASSES[size],
                  DAY_INDICATOR_BG[appearance][visual.tone]
                )}
              />
            ) : null}
          </>
        )
      }}
    </AriaCalendarCell>
  )
}

// ─── Presets ──────────────────────────────────────────────────────────────────

const PRESETS_LABEL_CLASSES: Record<CalendarSize, string> = {
  lg: "h-10 text-ui-overline-sm",
  md: "h-8 text-ui-overline-xs",
}

const PRESETS_WIDTH: Record<CalendarSize, string> = {
  lg: "w-[150px]",
  md: "w-[120px]",
}

function CalendarPresets({
  label,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { label?: React.ReactNode }) {
  const { size } = useCalendarContext()

  return (
    <div
      data-slot="calendar-presets"
      className={cn(
        "group/presets border-light relative flex shrink-0 self-stretch border-l first:border-l-0",
        PRESETS_WIDTH[size],
        className
      )}
      {...props}
    >
      <div
        data-slot="calendar-presets-inner"
        className="gap-component-sm px-component-sm py-component-lg absolute inset-0 flex flex-col"
      >
        {label ? (
          <div
            data-slot="calendar-presets-label"
            className={cn(
              "text-placeholder px-section-xs flex w-full items-center uppercase",
              PRESETS_LABEL_CLASSES[size]
            )}
          >
            {label}
          </div>
        ) : null}
        <ScrollArea
          size="sm"
          appearance="ghost"
          className="-mr-component-sm pr-component-sm group-first/presets:-ml-component-sm group-first/presets:pl-component-sm -ml-0.5 min-h-0 flex-1 pl-0.5 group-first/presets:-mr-0.5 group-first/presets:pr-0.5"
        >
          <div
            data-slot="calendar-presets-list"
            className="flex w-full flex-col gap-0.5"
          >
            {children}
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}

const calendarPresetVariants = cva(
  [
    // base
    "px-component-lg flex w-full cursor-pointer items-center text-left whitespace-nowrap outline-2 outline-transparent transition-colors select-none",
    // focus-visible
    "focus-visible:outline-strong focus-visible:outline-offset-2",
    // data-disabled
    "data-disabled:text-disabled data-disabled:pointer-events-none data-disabled:bg-transparent",
  ],
  {
    variants: {
      size: {
        lg: "h-10 text-body-sm",
        md: "h-8 text-body-xs",
      },
      shape: {
        rounded: "",
        pill: "rounded-component-full",
        square: "rounded-none",
      },
      selected: {
        true: "bg-light text-strongest",
        false: "text-body hover:bg-weak",
      },
    },
    compoundVariants: [
      { shape: "rounded", size: "lg", className: "rounded-component-xl" },
      { shape: "rounded", size: "md", className: "rounded-component-lg" },
    ],
    defaultVariants: { size: "lg", shape: "rounded", selected: false },
  }
)

type CalendarPresetValue = DateValue | RangeValue<DateValue>

function isRangeValue(
  value: CalendarPresetValue
): value is RangeValue<DateValue> {
  return "start" in value && "end" in value
}

function presetMatchesState(
  state: AnyCalendarState,
  value: CalendarPresetValue
) {
  if (isRangeValue(value)) {
    const current = (state as RangeCalendarState).value
    if (!current?.start || !current?.end) return false
    return (
      current.start.compare(value.start) === 0 &&
      current.end.compare(value.end) === 0
    )
  }

  const current = (state as CalendarState<"single" | "multiple">).value
  if (current == null) return false
  if (Array.isArray(current)) {
    return current.length === 1 && current[0].compare(value) === 0
  }
  return (current as CalendarDate).compare(value) === 0
}

function CalendarPreset({
  value,
  isSelected,
  className,
  onPress,
  slot = null,
  ...props
}: Omit<React.ComponentProps<typeof AriaButton>, "className" | "value"> & {
  value?: CalendarPresetValue
  isSelected?: boolean
  className?: string
}) {
  const { size, shape } = useCalendarContext()
  const state = useCalendarState()

  const selected =
    isSelected ?? (value && state ? presetMatchesState(state, value) : false)

  return (
    <AriaButton
      slot={slot}
      data-slot="calendar-preset"
      data-selected={selected || undefined}
      onPress={(event) => {
        onPress?.(event)
        if (!value || !state) return

        const writable = state as unknown as {
          setValue: (next: unknown) => void
        }

        if (isRangeValue(value)) {
          writable.setValue({ start: value.start, end: value.end })
          state.setFocusedDate(toCalendarDate(value.start))
        } else {
          const day = toCalendarDate(value)
          writable.setValue(
            (state as CalendarState<"single" | "multiple">).selectionMode ===
              "multiple"
              ? [day]
              : day
          )
          state.setFocusedDate(day)
        }
      }}
      className={cn(
        calendarPresetVariants({ size, shape, selected }),
        className
      )}
      {...props}
    />
  )
}

// ─── Footer ───────────────────────────────────────────────────────────────────

// Height fits the padding plus the action button: lg button at lg, md at md.
const FOOTER_CLASSES: Record<CalendarSize, string> = {
  lg: "h-18 px-component-xl py-component-lg",
  md: "h-14 px-component-lg py-component-md",
}

function CalendarFooter({ className, ...props }: React.ComponentProps<"div">) {
  const { size } = useCalendarContext()

  return (
    <div
      data-slot="calendar-footer"
      className={cn(
        "gap-component-xl flex w-full items-center",
        FOOTER_CLASSES[size],
        className
      )}
      {...props}
    />
  )
}

function CalendarActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="calendar-actions"
      className={cn(
        "gap-component-sm flex flex-1 items-center justify-end",
        className
      )}
      {...props}
    />
  )
}

function CalendarTodayLink({
  children = "Today",
  onClick,
  ...props
}: Omit<React.ComponentProps<typeof TextLink>, "asChild" | "onClick"> & {
  onClick?: React.MouseEventHandler<HTMLButtonElement>
}) {
  const { appearance } = useCalendarContext()
  const state = useCalendarState()

  return (
    <TextLink asChild variant={appearance} underline {...props}>
      <button
        type="button"
        data-slot="calendar-today-link"
        onClick={(event) => {
          onClick?.(event)
          if (!state) return
          const now = today(getLocalTimeZone())
          state.setFocusedDate(toCalendar(now, state.focusedDate.calendar))
        }}
      >
        {children}
      </button>
    </TextLink>
  )
}

// ─── Namespace ────────────────────────────────────────────────────────────────

const CalendarNamespace = Object.assign(Calendar, {
  Panel: CalendarPanel,
  Body: CalendarBody,
  Months: CalendarMonths,
  Month: CalendarMonth,
  Header: CalendarHeader,
  Heading: CalendarHeading,
  NavButton: CalendarNavButton,
  MonthYear: CalendarMonthYear,
  MonthYearTrigger: CalendarMonthYearTrigger,
  PickerGrid: CalendarPickerGrid,
  Grid: CalendarGrid,
  Day: CalendarDay,
  Presets: CalendarPresets,
  Preset: CalendarPreset,
  Footer: CalendarFooter,
  Actions: CalendarActions,
  TodayLink: CalendarTodayLink,
})

export {
  CalendarNamespace as Calendar,
  CalendarActions,
  CalendarBody,
  CalendarDay,
  CalendarFooter,
  CalendarGrid,
  CalendarHeader,
  CalendarHeading,
  CalendarMonth,
  CalendarMonths,
  CalendarMonthYear,
  CalendarMonthYearTrigger,
  CalendarNavButton,
  CalendarPanel,
  CalendarPickerGrid,
  CalendarPreset,
  CalendarPresets,
  CalendarTodayLink,
  calendarDayVariants,
  calendarMonthYearItemVariants,
  calendarPresetVariants,
  useCalendarContext,
  useCalendarState,
}
export type {
  AnyCalendarState,
  CalendarAppearance,
  CalendarHeaderVariant,
  CalendarMode,
  CalendarOutsideMonth,
  CalendarPicker,
  CalendarPickerScope,
  CalendarPresetValue,
  CalendarRootProps,
  CalendarShape,
  CalendarSize,
}
export type CalendarVariantProps = VariantProps<typeof calendarDayVariants>
