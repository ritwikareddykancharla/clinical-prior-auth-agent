"use client"

import * as React from "react"
import {
  RiArrowDownSLine,
  RiArrowUpSLine,
  RiDraggable,
} from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"
import {
  Button as AriaButton,
  Cell as AriaCell,
  CheckboxContext as AriaCheckboxContext,
  Column as AriaColumn,
  ColumnResizer as AriaColumnResizer,
  DropIndicator as AriaDropIndicator,
  ResizableTableContainer as AriaResizableTableContainer,
  Row as AriaRow,
  Table as AriaTable,
  TableBody as AriaTableBody,
  TableFooter as AriaTableFooter,
  TableHeader as AriaTableHeader,
  TableLoadMoreItem as AriaTableLoadMoreItem,
  composeRenderProps,
  TableColumnResizeStateContext,
  useSlottedContext,
  useTableOptions,
  type CellProps as AriaCellProps,
  type ColumnProps as AriaColumnProps,
  type ColumnResizerProps as AriaColumnResizerProps,
  type DropIndicatorProps as AriaDropIndicatorProps,
  type ResizableTableContainerProps as AriaResizableTableContainerProps,
  type RowProps as AriaRowProps,
  type TableBodyProps as AriaTableBodyProps,
  type TableFooterProps as AriaTableFooterProps,
  type TableHeaderProps as AriaTableHeaderProps,
  type TableLoadMoreItemProps as AriaTableLoadMoreItemProps,
  type TableProps as AriaTableProps,
  type CellRenderProps,
  type ColumnRenderProps,
  type Key,
  type Selection,
} from "react-aria-components"

import { cn } from "@/lib/utils"
import { Checkbox } from "@/components/ui/checkbox"
import { Spinner } from "@/components/ui/spinner"

type TableSize = "sm" | "md"
type TableAppearance = "filled" | "ghost"
type TableDividers = "rows" | "grid" | "none"
type TableAlign = "start" | "center" | "end"
type TableScrollbar = "thin" | "auto" | "hidden"
type TableCellVariant = "default" | "controls" | "media" | "trend"

type TableContextValue = {
  size: TableSize
  appearance: TableAppearance
  dividers: TableDividers
  stickyHeader: boolean
  resizable: boolean
}

const TABLE_DEFAULTS: TableContextValue = {
  size: "md",
  appearance: "filled",
  dividers: "rows",
  stickyHeader: true,
  resizable: true,
}

const TableContext = React.createContext<TableContextValue | null>(null)

function useTableContext(): TableContextValue {
  return React.useContext(TableContext) ?? TABLE_DEFAULTS
}

function defaultDividers(size: TableSize): TableDividers {
  return size === "sm" ? "grid" : "rows"
}

type TableProviderProps = {
  size?: TableSize
  appearance?: TableAppearance
  dividers?: TableDividers
  stickyHeader?: boolean
  resizable?: boolean
  children: React.ReactNode
}

function TableProvider({
  size,
  appearance,
  dividers,
  stickyHeader,
  resizable,
  children,
}: TableProviderProps) {
  const parent = React.useContext(TableContext)
  const resolvedSize = size ?? parent?.size ?? TABLE_DEFAULTS.size
  const resolvedDividers =
    dividers ??
    (size !== undefined
      ? defaultDividers(resolvedSize)
      : (parent?.dividers ?? defaultDividers(resolvedSize)))

  const value = React.useMemo<TableContextValue>(
    () => ({
      size: resolvedSize,
      appearance: appearance ?? parent?.appearance ?? TABLE_DEFAULTS.appearance,
      dividers: resolvedDividers,
      stickyHeader:
        stickyHeader ?? parent?.stickyHeader ?? TABLE_DEFAULTS.stickyHeader,
      resizable: resizable ?? parent?.resizable ?? TABLE_DEFAULTS.resizable,
    }),
    [
      resolvedSize,
      resolvedDividers,
      appearance,
      stickyHeader,
      resizable,
      parent,
    ]
  )

  return <TableContext.Provider value={value}>{children}</TableContext.Provider>
}

/* -------------------------------------------------------------------------------------------------
 * Size maps
 * -----------------------------------------------------------------------------------------------*/

const CELL_PAD: Record<TableCellVariant, Record<TableSize, string>> = {
  default: { sm: "p-component-sm", md: "p-component-md" },
  controls: { sm: "p-component-sm", md: "p-component-md" },
  media: { sm: "p-component-xs", md: "p-component-sm" },
  trend: {
    sm: "px-component-none py-component-sm",
    md: "px-component-none py-component-md",
  },
}

const CELL_CHILD: Partial<Record<TableCellVariant, Record<TableSize, string>>> =
  {
    media: { sm: "[&>*]:h-8", md: "[&>*]:h-12" },
    trend: { sm: "[&>*]:h-6", md: "[&>*]:h-10" },
  }

// `height` on a table row acts as a minimum, not a fixed size.
const ROW_HEIGHT: Record<TableSize, string> = {
  sm: "h-10",
  md: "h-16",
}

const CONTENT_GAP: Record<TableSize, string> = {
  sm: "gap-component-sm",
  md: "gap-component-md",
}

const CELL_GAP: Record<TableSize, string> = {
  sm: "gap-component-xs",
  md: "gap-component-sm",
}

const CONTROLS_GAP: Record<TableSize, string> = {
  sm: "gap-component-sm",
  md: "gap-component-md",
}

// Both sizes keep the same 20px handle box; only the checkbox steps down.
const CONTROL_SIZE: Record<TableSize, string> = {
  sm: "size-5",
  md: "size-5",
}

const CHECKBOX_SIZE: Record<TableSize, "xs" | "sm"> = {
  sm: "xs",
  md: "sm",
}

const SELECTION_WIDTH: Record<TableSize, number> = {
  sm: 32,
  md: 44,
}

const DRAG_EXTRA_WIDTH: Record<TableSize, number> = {
  sm: 28,
  md: 32,
}

const DIVIDERS: Record<TableDividers, string> = {
  rows: "border-b border-light",
  grid: "border-b border-r border-weak last:border-r-0",
  none: "",
}

const ALIGN: Record<TableAlign, string> = {
  start: "justify-start text-start",
  center: "justify-center text-center",
  end: "justify-end text-end",
}

// The header fill is painted as a band so an elastic overscroll shows header, not body colour.
const HEADER_BAND: Record<TableSize, string> = {
  sm: "[background-image:linear-gradient(var(--color-weak)_0_32px,var(--color-light)_32px_33px,transparent_33px)]",
  md: "[background-image:linear-gradient(var(--color-weak)_0_42px,var(--color-light)_42px_43px,transparent_43px)]",
}

const SCROLLBAR: Record<TableScrollbar, string> = {
  thin: [
    "[scrollbar-color:var(--color-medium)_transparent] [scrollbar-width:thin]",
    "[&::-webkit-scrollbar]:size-3",
    "[&::-webkit-scrollbar-track]:bg-transparent",
    "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-medium [&::-webkit-scrollbar-thumb]:bg-clip-content",
  ].join(" "),
  auto: "",
  hidden:
    "[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
}

// A sticky cell needs an opaque background of its own; the state tint layers above it as a
// `background-image`, in the arbitrary-property form so tailwind-merge cannot collapse it.
const PINNED_CELL = [
  // Above content that carries its own `z-10`, below the header's `z-20`.
  "sticky z-15 data-[pinned=end]:right-0 data-[pinned=start]:left-0",
  "bg-static",
  "group-data-[hovered]/row:[background-image:linear-gradient(var(--color-weakest),var(--color-weakest))]",
  "data-[selected]:[background-image:linear-gradient(var(--color-primary-weakest),var(--color-primary-weakest))]",
  "data-[selected]:group-data-[hovered]/row:[background-image:linear-gradient(var(--color-primary-weak),var(--color-primary-weak))]",
  // Inset shadow so the cell's `overflow-hidden` cannot clip the seam; it replaces the `grid` rule.
  "data-[pinned=start]:border-r-0 data-[pinned=start]:shadow-[inset_-1px_0_0_0_var(--color-light)]",
  "data-[pinned=end]:border-l-0 data-[pinned=end]:shadow-[inset_1px_0_0_0_var(--color-light)]",
].join(" ")

/* -------------------------------------------------------------------------------------------------
 * Container
 * -----------------------------------------------------------------------------------------------*/

const tableContainerVariants = cva(
  [
    // base
    "relative isolate w-full overflow-auto overscroll-x-contain bg-static",
    // shape
    "rounded-component-xl border border-light",
  ],
  {
    variants: {
      scrollbar: SCROLLBAR,
    },
    defaultVariants: { scrollbar: "thin" },
  }
)

type TableContainerProps = Omit<
  AriaResizableTableContainerProps,
  "className"
> & {
  className?: string
  size?: TableSize
  appearance?: TableAppearance
  dividers?: TableDividers
  // Sticky only bites when the container has a bounded height; pair it with a `max-h-*`.
  stickyHeader?: boolean
  resizable?: boolean
  scrollbar?: TableScrollbar
}

function TableContainer({
  className,
  size,
  appearance,
  dividers,
  stickyHeader = true,
  resizable = true,
  scrollbar = "thin",
  children,
  ...props
}: TableContainerProps) {
  const resolvedSize = size ?? TABLE_DEFAULTS.size
  const classes = cn(
    tableContainerVariants({ scrollbar }),
    (dividers ?? defaultDividers(resolvedSize)) === "grid" && "border-weak",
    (appearance ?? TABLE_DEFAULTS.appearance) === "filled" &&
      HEADER_BAND[resolvedSize],
    className
  )

  const body = (
    <TableProvider
      size={size}
      appearance={appearance}
      dividers={dividers}
      stickyHeader={stickyHeader}
      resizable={resizable}
    >
      {children}
    </TableProvider>
  )

  if (!resizable) {
    const { onResizeStart, onResize, onResizeEnd, ...divProps } = props
    return (
      <div
        data-slot="table-container"
        data-size={resolvedSize}
        className={classes}
        {...(divProps as React.ComponentProps<"div">)}
      >
        {body}
      </div>
    )
  }

  return (
    <AriaResizableTableContainer
      data-slot="table-container"
      data-size={resolvedSize}
      className={classes}
      {...props}
    >
      {body}
    </AriaResizableTableContainer>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Table
 * -----------------------------------------------------------------------------------------------*/

type TableProps = AriaTableProps & {
  size?: TableSize
  appearance?: TableAppearance
  dividers?: TableDividers
}

function Table({
  className,
  size,
  appearance,
  dividers,
  // React Aria's `selection` default leaves `disabledKeys` rows interactive with no `data-disabled`.
  disabledBehavior = "all",
  children,
  ...props
}: TableProps) {
  return (
    <TableProvider size={size} appearance={appearance} dividers={dividers}>
      <AriaTable
        data-slot="table"
        disabledBehavior={disabledBehavior}
        className={composeRenderProps(className, (className) =>
          cn(
            // With `border-collapse` the sticky header's bottom rule scrolls away.
            "w-full min-w-max border-separate border-spacing-0 text-start",
            "outline-none",
            className
          )
        )}
        {...props}
      >
        {children}
      </AriaTable>
    </TableProvider>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Header + Column
 * -----------------------------------------------------------------------------------------------*/

type TableHeaderProps<T extends object> = AriaTableHeaderProps<T>

function TableHeader<T extends object>({
  className,
  ...props
}: TableHeaderProps<T>) {
  const { stickyHeader } = useTableContext()
  return (
    <AriaTableHeader
      data-slot="table-header"
      className={composeRenderProps(className, (className) =>
        cn(stickyHeader && "sticky top-0 z-20", className)
      )}
      {...props}
    />
  )
}

const tableColumnVariants = cva(
  [
    // base
    "relative border-b border-light bg-clip-padding text-start align-middle select-none",
    // label
    "text-placeholder uppercase",
    // transition
    "transition-colors duration-150 ease-out",
    // hover
    "data-[hovered]:text-body",
    // sorting
    "data-[allows-sorting]:cursor-pointer",
    // resizing
    "data-[resizing]:cursor-col-resize",
    // The last handle is flushed inside: its outer half would inflate the container's scroll width.
    "last:[&_[data-slot=table-resizer]]:right-0",
    "last:[&_[data-slot=table-resizer]]:after:right-0 last:[&_[data-slot=table-resizer]]:after:left-auto last:[&_[data-slot=table-resizer]]:after:translate-x-0",
    // focus-visible
    "outline-none data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-primary-base",
  ],
  {
    variants: {
      size: {
        sm: "text-ui-overline-xs min-h-8 p-component-sm",
        md: "text-ui-overline-sm min-h-[42px] p-component-md",
      },
      appearance: {
        filled: "bg-weak data-[hovered]:bg-light",
        ghost: "bg-transparent",
      },
      sticky: {
        true: "sticky top-0 z-20",
        false: "",
      },
    },
    compoundVariants: [
      // Rows would scroll straight through a transparent sticky header.
      { appearance: "ghost", sticky: true, className: "bg-static" },
    ],
    defaultVariants: { size: "md", appearance: "filled", sticky: true },
  }
)

type TableColumnProps = Omit<AriaColumnProps, "children"> & {
  children?: React.ReactNode | ((values: ColumnRenderProps) => React.ReactNode)
  align?: TableAlign
  numeric?: boolean
  resizable?: boolean
  pinned?: "start" | "end"
}

function TableColumn({
  className,
  children,
  align,
  numeric,
  resizable,
  pinned,
  ...props
}: TableColumnProps) {
  const ctx = useTableContext()
  const resolvedAlign: TableAlign = align ?? (numeric ? "end" : "start")
  const showResizer = resizable ?? ctx.resizable

  return (
    <AriaColumn
      data-slot="table-column"
      data-size={ctx.size}
      data-align={resolvedAlign}
      data-pinned={pinned}
      data-numeric={numeric || undefined}
      className={composeRenderProps(className, (className) =>
        cn(
          tableColumnVariants({
            size: ctx.size,
            appearance: ctx.appearance,
            sticky: ctx.stickyHeader,
          }),
          pinned && [
            "z-30",
            "data-[pinned=end]:right-0 data-[pinned=start]:left-0",
            ctx.appearance === "filled" ? "bg-weak" : "bg-static",
            "data-[pinned=start]:shadow-[inset_-1px_0_0_0_var(--color-light)]",
            "data-[pinned=end]:shadow-[inset_1px_0_0_0_var(--color-light)]",
          ],
          className
        )
      )}
      {...props}
    >
      {composeRenderProps(children, (children, renderProps) => (
        <div
          data-slot="table-column-inner"
          className={cn(
            "gap-component-xs flex min-w-0 items-center",
            ALIGN[resolvedAlign],
            numeric && "font-numeric tabular-nums"
          )}
        >
          {/* `-me-px` drops the trailing letter-spacing the overline token adds after the last glyph. */}
          <span className="-me-px truncate">{children}</span>
          {renderProps.sortDirection === "ascending" ? (
            <RiArrowUpSLine
              data-slot="table-column-sort-icon"
              aria-hidden
              className="size-4 shrink-0"
            />
          ) : null}
          {renderProps.sortDirection === "descending" ? (
            <RiArrowDownSLine
              data-slot="table-column-sort-icon"
              aria-hidden
              className="size-4 shrink-0"
            />
          ) : null}
          {showResizer ? <TableResizer /> : null}
        </div>
      ))}
    </AriaColumn>
  )
}

type TableResizerProps = AriaColumnResizerProps

function TableResizer({ className, ...props }: TableResizerProps) {
  // ColumnResizer throws outside a ResizableTableContainer, and `resizable` is user-flippable.
  const layoutState = React.useContext(TableColumnResizeStateContext)
  if (!layoutState) return null

  return (
    <AriaColumnResizer
      data-slot="table-resizer"
      className={composeRenderProps(className, (className) =>
        cn(
          // base
          "absolute inset-y-0 -right-1.5 z-1 w-3 cursor-col-resize touch-none",
          // handle
          "after:absolute after:inset-y-1 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-transparent after:transition-colors after:duration-150",
          // hover
          "data-[hovered]:after:bg-medium",
          // resizing
          "data-[resizing]:after:bg-primary-base data-[resizing]:after:inset-y-0",
          // focus-visible
          "data-[focus-visible]:after:bg-primary-base outline-none data-[focus-visible]:after:inset-y-0",
          className
        )
      )}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Body + Row + Cell
 * -----------------------------------------------------------------------------------------------*/

type TableBodyProps<T extends object> = AriaTableBodyProps<T> & {
  empty?: React.ReactNode
}

function TableBody<T extends object>({
  className,
  empty,
  renderEmptyState,
  ...props
}: TableBodyProps<T>) {
  return (
    <AriaTableBody
      data-slot="table-body"
      className={composeRenderProps(className, (className) =>
        cn(
          "[&>tr:last-child>td]:border-b-0",
          "[&[data-empty]>tr>td]:p-component-none [&[data-empty]>tr>td]:border-b-0",
          className
        )
      )}
      renderEmptyState={
        renderEmptyState ?? (empty != null ? () => empty : undefined)
      }
      {...props}
    />
  )
}

type TableRowProps<T extends object> = AriaRowProps<T>

function TableRow<T extends object>({ className, ...props }: TableRowProps<T>) {
  const ctx = useTableContext()
  return (
    <AriaRow
      data-slot="table-row"
      data-size={ctx.size}
      className={composeRenderProps(className, (className) =>
        cn(
          // base
          "group/row bg-static outline-none",
          ROW_HEIGHT[ctx.size],
          // transition
          "transition-colors duration-150 ease-out",
          // hover
          "data-[hovered]:bg-weakest",
          // selected
          "data-[selected]:bg-primary-weakest",
          // selected + hover
          "data-[selected]:data-[hovered]:bg-primary-weak",
          // dragging
          "data-[allows-dragging]:cursor-grab data-[dragging]:opacity-50",
          // disabled
          "data-[disabled]:cursor-not-allowed",
          // focus-visible
          "data-[focus-visible-within]:outline-primary-base data-[focus-visible-within]:outline-2 data-[focus-visible-within]:-outline-offset-2",
          className
        )
      )}
      {...props}
    />
  )
}

type TableCellProps = Omit<AriaCellProps, "children"> & {
  children?: React.ReactNode | ((values: CellRenderProps) => React.ReactNode)
  align?: TableAlign
  numeric?: boolean
  pinned?: "start" | "end"
  variant?: TableCellVariant
}

function TableCell({
  className,
  children,
  align,
  numeric,
  pinned,
  variant = "default",
  ...props
}: TableCellProps) {
  const ctx = useTableContext()
  const resolvedAlign: TableAlign = align ?? (numeric ? "end" : "start")

  return (
    <AriaCell
      data-slot="table-cell"
      data-size={ctx.size}
      data-align={resolvedAlign}
      data-pinned={pinned}
      data-numeric={numeric || undefined}
      className={composeRenderProps(className, (className) =>
        cn(
          // base
          "text-body bg-transparent align-middle",
          "overflow-hidden",
          CELL_PAD[variant][ctx.size],
          DIVIDERS[ctx.dividers],
          // disabled cascade
          "data-[disabled]:text-disabled",
          "data-[disabled]:[&_[data-slot=table-cell-content-title]]:text-disabled",
          "data-[disabled]:[&_[data-slot=table-cell-content-description]]:text-disabled",
          "data-[disabled]:[&_[data-slot=badge]]:bg-weak data-[disabled]:[&_[data-slot=badge]]:text-disabled",
          "data-[disabled]:[&_[data-slot=avatar]]:opacity-50",
          "data-[disabled]:[&_[data-slot=progress]]:opacity-50",
          "data-[disabled]:[&_[data-slot=sparkline]]:opacity-50",
          "data-[disabled]:[&_[data-slot=progress-indicator]]:bg-heavy",
          // focus-visible
          "data-[focus-visible]:outline-primary-base outline-none data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2",
          pinned && PINNED_CELL,
          className
        )
      )}
      {...props}
    >
      {composeRenderProps(children, (children) => (
        <div
          data-slot="table-cell-inner"
          className={cn(
            // Cell text clips rather than wrapping; use `Table.CellContent` for an ellipsis.
            "flex min-w-0 items-center whitespace-nowrap",
            CELL_CHILD[variant]?.[ctx.size],
            variant === "controls"
              ? CONTROLS_GAP[ctx.size]
              : CELL_GAP[ctx.size],
            ALIGN[resolvedAlign],
            "text-body-sm",
            numeric && "font-numeric tabular-nums"
          )}
        >
          {children}
        </div>
      ))}
    </AriaCell>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Cell content
 * -----------------------------------------------------------------------------------------------*/

type TableCellContentProps = Omit<React.ComponentProps<"div">, "title"> & {
  leading?: React.ReactNode
  title?: React.ReactNode
  badge?: React.ReactNode
  description?: React.ReactNode
  trailing?: React.ReactNode
  truncate?: boolean
}

function TableCellContent({
  className,
  leading,
  title,
  badge,
  description,
  trailing,
  truncate = true,
  children,
  ...props
}: TableCellContentProps) {
  const ctx = useTableContext()
  const hasText = title != null || badge != null || description != null

  return (
    <div
      data-slot="table-cell-content"
      className={cn(
        "flex min-w-0 flex-1 items-center",
        CONTENT_GAP[ctx.size],
        className
      )}
      {...props}
    >
      {leading != null ? (
        <span
          data-slot="table-cell-content-leading"
          className="flex shrink-0 items-center [&_svg]:shrink-0"
        >
          {leading}
        </span>
      ) : null}
      {hasText ? (
        <div
          data-slot="table-cell-content-text"
          className="flex min-w-0 flex-1 flex-col gap-0.5"
        >
          <div className="gap-component-xs flex min-w-0 items-center">
            {title != null ? (
              <span
                data-slot="table-cell-content-title"
                className={cn(
                  "text-body-sm text-body min-w-0 flex-1",
                  truncate && "truncate"
                )}
              >
                {title}
              </span>
            ) : null}
            {badge != null ? (
              <span className="flex shrink-0 items-center">{badge}</span>
            ) : null}
          </div>
          {description != null ? (
            <span
              data-slot="table-cell-content-description"
              className={cn(
                "text-body-xs text-placeholder",
                truncate && "truncate"
              )}
            >
              {description}
            </span>
          ) : null}
        </div>
      ) : null}
      {children}
      {trailing != null ? (
        <span
          data-slot="table-cell-content-trailing"
          className="ml-auto flex shrink-0 items-center"
        >
          {trailing}
        </span>
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Selection + drag
 * -----------------------------------------------------------------------------------------------*/

type TableOptions = ReturnType<typeof useTableOptions>

function useTableOptionsSafe(): TableOptions | null {
  // The declared return type is non-nullable, but the underlying context defaults to null.
  return useTableOptions() as TableOptions | null
}

type TableCheckboxProps = Omit<
  React.ComponentProps<typeof Checkbox>,
  "checked" | "defaultChecked" | "onCheckedChange" | "disabled" | "size"
>

function TableCheckbox({
  className,
  onClick,
  onPointerDown,
  onKeyDown,
  ...props
}: TableCheckboxProps) {
  const ctx = useTableContext()
  const slot = useSlottedContext(AriaCheckboxContext, "selection")
  if (!slot) return null

  return (
    <Checkbox
      data-slot="table-checkbox"
      id={slot.id}
      size={CHECKBOX_SIZE[ctx.size]}
      checked={slot.isIndeterminate ? "indeterminate" : !!slot.isSelected}
      disabled={slot.isDisabled}
      aria-label={slot["aria-label"]}
      aria-labelledby={slot["aria-labelledby"]}
      onCheckedChange={() => slot.onChange?.(!slot.isSelected)}
      // The row toggles selection on press too; without this the two cancel out.
      onClick={(event) => {
        event.stopPropagation()
        onClick?.(event)
      }}
      onPointerDown={(event) => {
        event.stopPropagation()
        onPointerDown?.(event)
      }}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") event.stopPropagation()
        onKeyDown?.(event)
      }}
      className={cn("shrink-0", className)}
      {...props}
    />
  )
}

type TableDragHandleProps = Omit<
  React.ComponentProps<typeof AriaButton>,
  "slot" | "className"
> & {
  className?: string
}

function TableDragHandle({
  className,
  children,
  ...props
}: TableDragHandleProps) {
  const ctx = useTableContext()
  const options = useTableOptionsSafe()
  // RAC only publishes the `drag` slot when dragging is enabled; asking for it otherwise throws.
  if (!options?.allowsDragging) return null

  return (
    <AriaButton
      slot="drag"
      data-slot="table-drag-handle"
      className={cn(
        // base
        "rounded-component-sm text-placeholder flex shrink-0 items-center justify-center outline-none",
        CONTROL_SIZE[ctx.size],
        // transition
        "transition-colors duration-150 ease-out",
        // hover
        "hover:text-body",
        // focus-visible
        "data-[focus-visible]:outline-primary-base data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-1",
        className
      )}
      {...props}
    >
      {children ?? (
        <RiDraggable aria-hidden className={CONTROL_SIZE[ctx.size]} />
      )}
    </AriaButton>
  )
}

function TableDragSpacer() {
  const ctx = useTableContext()
  const options = useTableOptionsSafe()
  if (!options?.allowsDragging) return null
  return (
    <span
      data-slot="table-drag-spacer"
      aria-hidden
      className={cn("shrink-0", CONTROL_SIZE[ctx.size])}
    />
  )
}

function selectionWidth(size: TableSize, allowsDragging: boolean) {
  return SELECTION_WIDTH[size] + (allowsDragging ? DRAG_EXTRA_WIDTH[size] : 0)
}

type TableSelectionColumnProps = Omit<
  TableColumnProps,
  "children" | "align" | "numeric"
>

function TableSelectionColumn({
  className,
  ...props
}: TableSelectionColumnProps) {
  const ctx = useTableContext()
  const options = useTableOptionsSafe()
  const width = selectionWidth(ctx.size, !!options?.allowsDragging)

  return (
    <TableColumn
      resizable={false}
      defaultWidth={width}
      minWidth={width}
      maxWidth={width}
      className={cn(
        "[&_[data-slot=table-column-inner]]:gap-0",
        "py-component-none",
        className
      )}
      {...props}
    >
      <span
        className={cn("flex min-w-0 items-center", CONTROLS_GAP[ctx.size])}
        data-slot="table-selection-controls"
      >
        <TableDragSpacer />
        {options?.selectionBehavior === "toggle" ? <TableCheckbox /> : null}
      </span>
    </TableColumn>
  )
}

type TableSelectionCellProps = Omit<
  TableCellProps,
  "children" | "align" | "numeric" | "variant"
>

function TableSelectionCell({ className, ...props }: TableSelectionCellProps) {
  const options = useTableOptionsSafe()
  return (
    <TableCell variant="controls" className={className} {...props}>
      <TableDragHandle />
      {options?.selectionBehavior === "toggle" ? <TableCheckbox /> : null}
    </TableCell>
  )
}

type TableDropIndicatorProps = AriaDropIndicatorProps

function TableDropIndicator({ className, ...props }: TableDropIndicatorProps) {
  return (
    <AriaDropIndicator
      data-slot="table-drop-indicator"
      className={composeRenderProps(className, (className) =>
        cn(
          "relative h-0 outline-none [&>td]:border-b-0 [&>td]:p-0",
          // Above a pinned cell's `z-15`, or the line would break where it crosses a frozen column.
          "data-[drop-target]:after:bg-primary-base data-[drop-target]:after:absolute data-[drop-target]:after:inset-x-0 data-[drop-target]:after:-top-px data-[drop-target]:after:z-20 data-[drop-target]:after:h-0.5",
          className
        )
      )}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * States + footer
 * -----------------------------------------------------------------------------------------------*/

type TableEmptyProps = React.ComponentProps<"div"> & {
  icon?: React.ReactNode
  title?: React.ReactNode
  description?: React.ReactNode
}

function TableEmpty({
  className,
  icon,
  title,
  description,
  children,
  ...props
}: TableEmptyProps) {
  return (
    <div
      data-slot="table-empty"
      className={cn(
        "gap-component-sm p-layout-sm flex flex-col items-center justify-center text-center",
        className
      )}
      {...props}
    >
      {icon != null ? (
        <span className="text-placeholder [&_svg]:size-8">{icon}</span>
      ) : null}
      {title != null ? (
        <span className="text-body-md text-strongest">{title}</span>
      ) : null}
      {description != null ? (
        <span className="text-body-sm text-placeholder">{description}</span>
      ) : null}
      {children}
    </div>
  )
}

type TableLoadingProps = React.ComponentProps<"div"> & {
  label?: React.ReactNode
}

function TableLoading({
  className,
  label,
  children,
  ...props
}: TableLoadingProps) {
  const ctx = useTableContext()
  return (
    <div
      data-slot="table-loading"
      className={cn(
        "gap-component-md p-layout-sm flex items-center justify-center",
        className
      )}
      {...props}
    >
      <Spinner size={ctx.size === "sm" ? "sm" : "lg"} />
      {label != null ? (
        <span className="text-body-sm text-body">{label}</span>
      ) : null}
      {children}
    </div>
  )
}

type TableLoadMoreProps = AriaTableLoadMoreItemProps

function TableLoadMore({ className, children, ...props }: TableLoadMoreProps) {
  return (
    <AriaTableLoadMoreItem
      data-slot="table-load-more"
      className={cn("[&>td]:border-b-0 [&>td]:p-0", className)}
      {...props}
    >
      {children ?? <TableLoading />}
    </AriaTableLoadMoreItem>
  )
}

type TableFooterProps<T extends object> = AriaTableFooterProps<T> & {
  sticky?: boolean
}

function TableFooter<T extends object>({
  className,
  sticky = false,
  ...props
}: TableFooterProps<T>) {
  return (
    <AriaTableFooter
      data-slot="table-footer"
      className={cn(
        "bg-weakest [&>tr>td]:border-light [&>tr>td]:border-t [&>tr>td]:border-b-0",
        sticky && "sticky bottom-0 z-20",
        className
      )}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Selection helper
 * -----------------------------------------------------------------------------------------------*/

type UseTableSelection = {
  selectedKeys: Selection
  onSelectionChange: (keys: Selection) => void
  allSelected: boolean
  isSelected: (key: Key) => boolean
  count: (total: number) => number
  clear: () => void
}

// The state stays a `Set<string>`: React 19's `Key` includes `bigint` and will not assign.
function useTableSelection(
  defaultSelectedKeys: Iterable<string> = []
): UseTableSelection {
  const [keys, setKeys] = React.useState<Set<string>>(
    () => new Set(defaultSelectedKeys)
  )
  const [allSelected, setAllSelected] = React.useState(false)

  const onSelectionChange = React.useCallback((next: Selection) => {
    if (next === "all") {
      setAllSelected(true)
      setKeys(new Set())
      return
    }
    setAllSelected(false)
    setKeys(new Set(Array.from(next, String)))
  }, [])

  const clear = React.useCallback(() => {
    setAllSelected(false)
    setKeys(new Set())
  }, [])

  return {
    selectedKeys: allSelected ? "all" : keys,
    onSelectionChange,
    allSelected,
    isSelected: (key: Key) => allSelected || keys.has(String(key)),
    count: (total: number) => (allSelected ? total : keys.size),
    clear,
  }
}

/* -----------------------------------------------------------------------------------------------*/

const TableNamespace = Object.assign(Table, {
  Provider: TableProvider,
  Container: TableContainer,
  Header: TableHeader,
  Column: TableColumn,
  Resizer: TableResizer,
  Body: TableBody,
  Row: TableRow,
  Cell: TableCell,
  CellContent: TableCellContent,
  SelectionColumn: TableSelectionColumn,
  SelectionCell: TableSelectionCell,
  Checkbox: TableCheckbox,
  DragHandle: TableDragHandle,
  DragSpacer: TableDragSpacer,
  DropIndicator: TableDropIndicator,
  Empty: TableEmpty,
  Loading: TableLoading,
  LoadMore: TableLoadMore,
  Footer: TableFooter,
})

export {
  TableNamespace as Table,
  TableProvider,
  TableContainer,
  TableHeader,
  TableColumn,
  TableResizer,
  TableBody,
  TableRow,
  TableCell,
  TableCellContent,
  TableSelectionColumn,
  TableSelectionCell,
  TableCheckbox,
  TableDragHandle,
  TableDragSpacer,
  TableDropIndicator,
  TableEmpty,
  TableLoading,
  TableLoadMore,
  TableFooter,
  tableContainerVariants,
  tableColumnVariants,
  useTableContext,
  useTableSelection,
}
export type {
  TableSize,
  TableAppearance,
  TableDividers,
  TableAlign,
  TableScrollbar,
  TableCellVariant,
  TableContextValue,
  TableProps,
  TableContainerProps,
  TableHeaderProps,
  TableColumnProps,
  TableResizerProps,
  TableBodyProps,
  TableRowProps,
  TableCellProps,
  TableCellContentProps,
  TableSelectionColumnProps,
  TableSelectionCellProps,
  TableCheckboxProps,
  TableDragHandleProps,
  TableDropIndicatorProps,
  TableEmptyProps,
  TableLoadingProps,
  TableLoadMoreProps,
  TableFooterProps,
  UseTableSelection,
}
