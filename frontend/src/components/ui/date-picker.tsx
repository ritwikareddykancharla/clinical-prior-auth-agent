import * as React from "react"
import { RiCalendar2Line } from "@create-ui/assets/icons"
import { Popover as PopoverPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import {
  InputProvider,
  InputShell,
  inputVariants,
  type InputSize,
} from "@/components/ui/input"

type DatePickerContextValue = {
  size: InputSize
  invalid: boolean
  disabled: boolean
  loading: boolean
}

const DATE_PICKER_DEFAULTS: DatePickerContextValue = {
  size: "sm",
  invalid: false,
  disabled: false,
  loading: false,
}

const DatePickerContext =
  React.createContext<DatePickerContextValue>(DATE_PICKER_DEFAULTS)

function useDatePickerContext() {
  return React.useContext(DatePickerContext)
}

// ─── Root ─────────────────────────────────────────────────────────────────────

type DatePickerProps = React.ComponentProps<typeof PopoverPrimitive.Root> & {
  size?: InputSize
  invalid?: boolean
  disabled?: boolean
  loading?: boolean
}

function DatePicker({
  size = "sm",
  invalid = false,
  disabled = false,
  loading = false,
  children,
  ...props
}: DatePickerProps) {
  const context = React.useMemo<DatePickerContextValue>(
    () => ({ size, invalid, disabled, loading }),
    [size, invalid, disabled, loading]
  )

  return (
    <DatePickerContext.Provider value={context}>
      <PopoverPrimitive.Root data-slot="date-picker" {...props}>
        {children}
      </PopoverPrimitive.Root>
    </DatePickerContext.Provider>
  )
}

// ─── Trigger ──────────────────────────────────────────────────────────────────

const DATE_PICKER_ICON_SIZE: Record<InputSize, string> = {
  xs: "[&_svg]:size-5",
  sm: "[&_svg]:size-5.5",
  md: "[&_svg]:size-6",
}

type DatePickerTriggerProps = Omit<
  React.ComponentProps<typeof PopoverPrimitive.Trigger>,
  "asChild"
> & {
  size?: InputSize
  invalid?: boolean
  disabled?: boolean
  leading?: React.ReactNode
  placeholder?: React.ReactNode
}

function DatePickerTrigger({
  size: sizeProp,
  invalid: invalidProp,
  disabled: disabledProp,
  leading = <RiCalendar2Line />,
  placeholder = "Select date",
  className,
  children,
  ...props
}: DatePickerTriggerProps) {
  const ctx = useDatePickerContext()
  const size = sizeProp ?? ctx.size
  const invalid = invalidProp ?? ctx.invalid
  const disabled = disabledProp ?? ctx.disabled

  return (
    <InputProvider
      size={size}
      invalid={invalid}
      disabled={disabled}
      loading={ctx.loading}
    >
      <InputShell data-slot="date-picker-trigger">
        <PopoverPrimitive.Trigger asChild disabled={disabled} {...props}>
          <button
            type="button"
            disabled={disabled}
            data-slot="date-picker-trigger-button"
            className={cn(
              inputVariants({ size }),
              DATE_PICKER_ICON_SIZE[size],
              "cursor-pointer text-left disabled:cursor-not-allowed [&_svg]:shrink-0",
              invalid
                ? "text-error-base [&_svg]:text-error-base"
                : "[&_svg]:text-placeholder",
              className
            )}
          >
            {leading}
            {children ?? (
              <span className="text-placeholder">{placeholder}</span>
            )}
          </button>
        </PopoverPrimitive.Trigger>
      </InputShell>
    </InputProvider>
  )
}

// ─── Content ──────────────────────────────────────────────────────────────────

function DatePickerContent({
  className,
  align = "start",
  sideOffset = 8,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="date-picker-content"
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "z-50 outline-hidden",
          // open / close animation
          "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
          // slide-in by side
          "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
          // transform origin
          "origin-(--radix-popover-content-transform-origin)",
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

// ─── Close ────────────────────────────────────────────────────────────────────

function DatePickerClose(
  props: React.ComponentProps<typeof PopoverPrimitive.Close>
) {
  return <PopoverPrimitive.Close data-slot="date-picker-close" {...props} />
}

// ─── Namespace ────────────────────────────────────────────────────────────────

const DatePickerNamespace = Object.assign(DatePicker, {
  Trigger: DatePickerTrigger,
  Content: DatePickerContent,
  Close: DatePickerClose,
})

export {
  DatePickerNamespace as DatePicker,
  DatePickerClose,
  DatePickerContent,
  DatePickerTrigger,
  useDatePickerContext,
}
export type { DatePickerContextValue, DatePickerProps }
