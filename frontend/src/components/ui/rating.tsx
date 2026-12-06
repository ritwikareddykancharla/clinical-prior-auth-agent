import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { TextLink } from "@/components/ui/text-link"

type RatingType = "star" | "heart" | "emoji" | "number"
type RatingVariant = "colorful" | "primary" | "neutral"
type RatingAppearance = "filled" | "outline"
type RatingGlyphShape = "sharp" | "rounded"
type RatingContainer = "none" | "rounded" | "circle"
type RatingSize = "xs" | "md"
type RatingPrecision = "full" | "half"
type RatingAnimation = "fade" | "sweep"

const DEFAULT_EMOJIS = ["😞", "😕", "😐", "🙂", "😄"]

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n))
}

function fillColorClass(type: RatingType, variant: RatingVariant) {
  if (type === "number") return "text-success-base"
  if (variant === "primary") return "text-primary-base"
  if (variant === "neutral") return "text-heavy"
  return type === "heart" ? "text-rose-500" : "text-amber-500"
}

function boxStateClass(
  container: RatingContainer,
  type: RatingType,
  active: boolean
) {
  if (container === "none") return ""
  if (!active) return "border-weak bg-weakest border"
  if (type === "number") return "border-success-weak bg-success-weakest border"
  return "border-weak bg-static border"
}

function formatCount(n?: number) {
  if (n === undefined) return ""
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
}

function itemAriaLabel(type: RatingType, i: number) {
  if (type === "number") return String(i)
  if (type === "emoji") return `Rating ${i}`
  return `${i} ${type}${i === 1 ? "" : "s"}`
}

const GLYPH_PATHS = {
  "star-sharp-fill":
    "M12 1L15.5267 8.1459L23.4127 9.2918L17.7063 14.8541L19.0534 22.7082L12 19L4.94658 22.7082L6.29366 14.8541L0.587322 9.2918L8.47329 8.1459L12 1Z",
  "star-sharp-outline":
    "M14.6299 8.58887L14.8623 9.05957L15.3828 9.13574L21.2637 9.98926L17.0088 14.1377L16.6318 14.5049L16.7207 15.0234L17.7246 20.8799L12.4658 18.1152L12 17.8701L11.5342 18.1152L6.27441 20.8799L7.2793 15.0234L7.36816 14.5049L6.99121 14.1377L2.73535 9.98926L8.61719 9.13574L9.1377 9.05957L9.37012 8.58887L12 3.25879L14.6299 8.58887Z",
  "star-rounded-fill":
    "M10.6549 3.72548C11.2051 2.61061 12.7949 2.61061 13.3451 3.72548L15.1777 7.43873C15.3962 7.88145 15.8185 8.1883 16.3071 8.2593L20.4049 8.85474C21.6353 9.03352 22.1265 10.5455 21.2363 11.4133L18.271 14.3037C17.9175 14.6483 17.7562 15.1448 17.8396 15.6313L18.5396 19.7126C18.7498 20.938 17.4637 21.8724 16.3632 21.2939L12.698 19.367C12.261 19.1372 11.739 19.1372 11.302 19.367L7.63679 21.2939C6.53635 21.8724 5.2502 20.938 5.46036 19.7126L6.16035 15.6313C6.24381 15.1448 6.08249 14.6483 5.72896 14.3037L2.76375 11.4133C1.87347 10.5455 2.36474 9.03352 3.59507 8.85474L7.69289 8.2593C8.18145 8.1883 8.6038 7.88145 8.82229 7.43873L10.6549 3.72548Z",
  "star-rounded-outline":
    "M11.5518 4.16797C11.7352 3.79649 12.2648 3.7965 12.4482 4.16797L14.2812 7.88086C14.6454 8.61866 15.3489 9.13065 16.1631 9.24902L20.2607 9.84473C20.6709 9.90432 20.8348 10.408 20.5381 10.6973L17.5732 13.5879C16.9841 14.1622 16.7154 14.9898 16.8545 15.8008L17.5537 19.8818C17.6237 20.2902 17.1949 20.602 16.8281 20.4092L13.1631 18.4814C12.435 18.0988 11.565 18.0988 10.8369 18.4814L7.17188 20.4092C6.80509 20.602 6.37634 20.2902 6.44629 19.8818L7.14551 15.8008C7.2846 14.9898 7.01594 14.1622 6.42676 13.5879L3.46191 10.6973C3.16515 10.408 3.32915 9.90432 3.73926 9.84473L7.83691 9.24902C8.6511 9.13065 9.35463 8.61866 9.71875 7.88086L11.5518 4.16797Z",
  "heart-sharp-fill":
    "M12.001 4.52853C14.35 2.42 17.98 2.49 20.2426 4.75736C22.5053 7.02472 22.583 10.637 20.4786 12.993L11.9999 21.485L3.52138 12.993C1.41705 10.637 1.49571 7.01901 3.75736 4.75736C6.02157 2.49315 9.64519 2.41687 12.001 4.52853Z",
  "heart-sharp-outline":
    "M12.6689 5.27246C14.6254 3.51639 17.6512 3.57594 19.5352 5.46387C21.4158 7.34867 21.4841 10.345 19.748 12.3076L12 20.0684L4.25098 12.3076C2.51511 10.3445 2.58638 7.34331 4.46484 5.46484C6.35145 3.57823 9.37146 3.5143 11.334 5.27344L12.002 5.87207L12.6689 5.27246Z",
  "heart-rounded-fill":
    "M10.507 3.54706C11.4345 3.97334 12.5672 3.97297 13.4948 3.54684C15.7081 2.53003 18.4193 2.93025 20.2426 4.75736C22.5053 7.02472 22.583 10.637 20.4786 12.993L13.4152 20.0674C12.6339 20.85 11.3659 20.85 10.5846 20.0674L3.52138 12.993C1.41705 10.637 1.49571 7.01901 3.75736 4.75736C5.5826 2.93212 8.29125 2.52868 10.507 3.54706Z",
  "heart-rounded-outline":
    "M13.9121 4.45508C15.7587 3.60678 18.0182 3.94369 19.5352 5.46387C21.4158 7.34867 21.4841 10.345 19.748 12.3076L12.708 19.3613C12.3174 19.7526 11.6826 19.7525 11.292 19.3613L4.25098 12.3076C2.51511 10.3445 2.58638 7.34331 4.46484 5.46484C5.98477 3.94492 8.2419 3.60673 10.0898 4.45605C11.2826 5.00405 12.72 5.00275 13.9121 4.45508Z",
} as const

function ShapeIcon({
  type,
  shape,
  appearance,
  className,
}: {
  type: "star" | "heart"
  shape: RatingGlyphShape
  appearance: RatingAppearance
  className?: string
}) {
  const outline = appearance === "outline"
  const key =
    `${type}-${shape}-${outline ? "outline" : "fill"}` as keyof typeof GLYPH_PATHS
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
      className={className}
    >
      <path
        d={GLYPH_PATHS[key]}
        fill={outline ? "none" : "currentColor"}
        stroke={outline ? "currentColor" : "none"}
        strokeWidth={outline ? 2 : undefined}
      />
    </svg>
  )
}

function RatingGlyph({
  type,
  variant,
  appearance,
  shape,
  size = "md",
  animation = "fade",
  fill = 0,
  active = false,
  emoji,
  number,
  transitionDelay,
}: {
  type: RatingType
  variant: RatingVariant
  appearance: RatingAppearance
  shape: RatingGlyphShape
  size?: RatingSize
  animation?: RatingAnimation
  fill?: number
  active?: boolean
  emoji?: string
  number?: number
  transitionDelay?: number
}) {
  const delayStyle = transitionDelay
    ? { transitionDelay: `${transitionDelay}ms` }
    : undefined
  if (type === "star" || type === "heart") {
    const ratio = clamp(fill, 0, 1)
    if (animation === "fade") {
      const dly = transitionDelay ?? 0
      return (
        <span
          data-slot="rating-glyph"
          className="relative inline-flex shrink-0 items-center justify-center"
        >
          <ShapeIcon
            type={type}
            shape={shape}
            appearance={appearance}
            className="text-light"
          />
          <span
            aria-hidden
            className="absolute inset-0"
            style={{
              opacity: ratio > 0 ? 1 : 0,
              scale: ratio > 0 ? "1" : "0.4",
              transition: `opacity 140ms ease-out ${dly}ms, scale 300ms cubic-bezier(0.34, 1.56, 0.64, 1) ${dly}ms`,
            }}
          >
            <span
              className="absolute inset-y-0 start-0 overflow-hidden transition-[width] duration-100 ease-out"
              style={{ width: `${ratio * 100}%` }}
            >
              <ShapeIcon
                type={type}
                shape={shape}
                appearance={appearance}
                className={cn(
                  "block max-w-none shrink-0",
                  fillColorClass(type, variant)
                )}
              />
            </span>
          </span>
        </span>
      )
    }
    return (
      <span
        data-slot="rating-glyph"
        className="relative inline-flex shrink-0 items-center justify-center"
      >
        <ShapeIcon
          type={type}
          shape={shape}
          appearance={appearance}
          className="text-light"
        />
        <span
          aria-hidden
          className="absolute inset-y-0 start-0 overflow-hidden transition-[width] duration-100 ease-out"
          style={{ width: `${ratio * 100}%`, ...delayStyle }}
        >
          <ShapeIcon
            type={type}
            shape={shape}
            appearance={appearance}
            className={cn(
              "block max-w-none shrink-0",
              fillColorClass(type, variant)
            )}
          />
        </span>
      </span>
    )
  }

  if (type === "emoji") {
    return (
      <span
        data-slot="rating-glyph"
        className={cn(
          "inline-flex items-center justify-center leading-none transition duration-150",
          size === "xs"
            ? "text-[16px] leading-[16px]"
            : "text-[24px] leading-[24px]",
          active
            ? "opacity-100 mix-blend-normal"
            : "opacity-50 mix-blend-luminosity"
        )}
        style={delayStyle}
      >
        {emoji}
      </span>
    )
  }

  return (
    <span
      data-slot="rating-glyph"
      className={cn(
        "inline-flex items-center justify-center font-semibold tracking-tight tabular-nums transition-colors",
        size === "xs" ? "text-ui-control-md" : "text-ui-control-xl",
        active ? fillColorClass("number", variant) : "text-disabled"
      )}
      style={delayStyle}
    >
      {number}
    </span>
  )
}

const ratingVariants = cva("inline-flex w-fit items-center", {
  variants: {
    size: { xs: "gap-0.5", md: "gap-component-xs" },
  },
  defaultVariants: { size: "md" },
})

const ratingItemVariants = cva(
  "relative inline-flex shrink-0 select-none items-center justify-center",
  {
    variants: {
      size: {
        xs: "[&_svg]:size-4",
        md: "[&_svg]:size-6",
      },
      container: {
        none: "",
        rounded: "",
        circle: "rounded-full",
      },
    },
    compoundVariants: [
      { container: ["rounded", "circle"], size: "xs", className: "size-8" },
      { container: ["rounded", "circle"], size: "md", className: "size-10" },
      { container: "rounded", size: "xs", className: "rounded-component-lg" },
      { container: "rounded", size: "md", className: "rounded-component-xl" },
    ],
    defaultVariants: { size: "md", container: "none" },
  }
)

const TINTED_VARIANTS = [
  "primary",
  "neutral-soft",
  "neutral-outline",
  "yellow",
] as const

const ratingSummaryVariants = cva("flex w-fit", {
  variants: {
    tint: {
      none: "",
      primary: "bg-primary-weakest",
      "neutral-soft": "bg-weak",
      "neutral-outline": "bg-static border-light border",
      yellow: "bg-away-weakest",
    },
    layout: {
      row: "flex-row items-center",
      stacked: "flex-col items-start gap-component-sm",
    },
    shape: { rounded: "", pill: "" },
    size: { xs: "", md: "" },
  },
  compoundVariants: [
    { layout: "row", size: "xs", className: "gap-component-xs" },
    { layout: "row", size: "md", className: "gap-component-sm" },
    {
      tint: [...TINTED_VARIANTS],
      size: "md",
      className: "px-component-lg py-component-md",
    },
    {
      tint: [...TINTED_VARIANTS],
      size: "xs",
      className: "px-component-sm py-component-xs",
    },
    {
      tint: [...TINTED_VARIANTS],
      shape: "rounded",
      size: "md",
      className: "rounded-component-xl",
    },
    {
      tint: [...TINTED_VARIANTS],
      shape: "rounded",
      size: "xs",
      className: "rounded-component-lg",
    },
    { tint: [...TINTED_VARIANTS], shape: "pill", className: "rounded-full" },
  ],
  defaultVariants: {
    tint: "none",
    layout: "row",
    shape: "rounded",
    size: "md",
  },
})

type RatingSummaryTint = NonNullable<
  VariantProps<typeof ratingSummaryVariants>["tint"]
>

const RatingSummaryContext = React.createContext<{
  size: RatingSize
  tint: RatingSummaryTint
}>({ size: "md", tint: "none" })

type RatingProps = Omit<
  React.ComponentProps<"div">,
  "onChange" | "defaultValue" | "dir"
> &
  VariantProps<typeof ratingVariants> & {
    value?: number
    defaultValue?: number
    onValueChange?: (value: number) => void
    max?: number
    type?: RatingType
    variant?: RatingVariant
    appearance?: RatingAppearance
    shape?: RatingGlyphShape
    container?: RatingContainer
    precision?: RatingPrecision
    animation?: RatingAnimation
    readOnly?: boolean
    disabled?: boolean
    emojis?: string[]
    name?: string
  }

function Rating({
  className,
  value,
  defaultValue,
  onValueChange,
  max = 5,
  type = "star",
  variant = "colorful",
  appearance = "filled",
  shape = "sharp",
  container = "none",
  size: sizeProp,
  precision = "full",
  animation = "fade",
  readOnly = false,
  disabled = false,
  emojis,
  name,
  "aria-label": ariaLabel,
  ...props
}: RatingProps) {
  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = React.useState(defaultValue ?? 0)
  const committed = isControlled ? (value as number) : internalValue
  const [hover, setHover] = React.useState<number | null>(null)
  const [stagger, setStagger] = React.useState<{ from: number; up: boolean }>({
    from: 0,
    up: true,
  })
  const { size: ctxSize } = React.useContext(RatingSummaryContext)
  const size = sizeProp ?? ctxSize

  const interactive = !readOnly && !disabled
  const highlight: "cumulative" | "single" =
    type === "emoji" ? "single" : "cumulative"

  const displayRaw = hover ?? committed
  const displayValue =
    precision === "half" && !interactive
      ? Math.round(displayRaw * 2) / 2
      : displayRaw

  const emojiSet = emojis ?? DEFAULT_EMOJIS

  const STAGGER_MS = 35
  const markChange = (next: number) => {
    const current = hover ?? committed
    setStagger({ from: current, up: next >= current })
  }
  const setHoverValue = (v: number | null) => {
    markChange(v ?? committed)
    setHover(v)
  }
  const commit = (next: number) => {
    markChange(next)
    if (!isControlled) setInternalValue(next)
    onValueChange?.(next)
  }

  const goingUp = stagger.up
  const fromIndex = Math.round(stagger.from)

  const items = Array.from({ length: max }, (_, idx) => {
    const i = idx + 1
    const fill =
      highlight === "single"
        ? Math.round(displayValue) === i
          ? 1
          : 0
        : clamp(displayValue - (i - 1), 0, 1)
    const delay =
      highlight === "cumulative"
        ? Math.max(0, goingUp ? i - fromIndex - 1 : fromIndex - i) * STAGGER_MS
        : 0
    return { i, fill, active: fill > 0, delay }
  })

  const sharedGlyph = (item: (typeof items)[number]) => (
    <RatingGlyph
      type={type}
      variant={variant}
      appearance={appearance}
      shape={shape}
      size={size ?? "md"}
      animation={animation}
      fill={item.fill}
      active={item.active}
      emoji={emojiSet[item.i - 1]}
      number={item.i}
      transitionDelay={item.delay}
    />
  )

  const itemBoxStyle = (delay: number): React.CSSProperties => ({
    transitionProperty: "background-color, border-color, scale",
    transitionDuration: "100ms",
    transitionTimingFunction: "ease-out",
    transitionDelay: `${delay}ms, ${delay}ms, 0ms`,
  })

  if (!interactive) {
    return (
      <div
        data-slot="rating"
        data-type={type}
        data-variant={variant}
        data-appearance={appearance}
        data-shape={shape}
        data-container={container}
        data-size={size}
        role="img"
        aria-label={ariaLabel ?? `Rated ${displayValue} out of ${max}`}
        className={cn(
          ratingVariants({ size }),
          disabled && "opacity-50",
          className
        )}
        {...props}
      >
        {items.map((item) => (
          <span
            key={item.i}
            data-slot="rating-item"
            aria-hidden
            className={cn(
              ratingItemVariants({ size, container }),
              boxStateClass(container, type, item.active)
            )}
            style={container !== "none" ? itemBoxStyle(item.delay) : undefined}
          >
            {sharedGlyph(item)}
          </span>
        ))}
      </div>
    )
  }

  return (
    <RadioGroupPrimitive.Root
      data-slot="rating"
      data-type={type}
      data-variant={variant}
      data-appearance={appearance}
      data-shape={shape}
      data-container={container}
      data-size={size}
      aria-label={ariaLabel ?? "Rating"}
      name={name}
      orientation="horizontal"
      className={cn(ratingVariants({ size }), className)}
      onMouseLeave={() => setHoverValue(null)}
      {...(isControlled
        ? { value: committed > 0 ? String(committed) : "" }
        : {
            defaultValue:
              defaultValue && defaultValue > 0
                ? String(defaultValue)
                : undefined,
          })}
      onValueChange={(v) => commit(Number(v))}
      {...props}
    >
      {items.map((item) => (
        <RadioGroupPrimitive.Item
          key={item.i}
          value={String(item.i)}
          data-slot="rating-item"
          aria-label={itemAriaLabel(type, item.i)}
          onMouseEnter={() => setHoverValue(item.i)}
          className={cn(
            ratingItemVariants({ size, container }),
            boxStateClass(container, type, item.active),
            // base
            "cursor-pointer transition duration-100 ease-out outline-none active:scale-[0.95]",
            // focus-visible
            "focus-visible:outline-primary-base focus-visible:outline-2 focus-visible:outline-offset-2"
          )}
          style={container !== "none" ? itemBoxStyle(item.delay) : undefined}
        >
          {sharedGlyph(item)}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}

type RatingItemProps = Omit<React.ComponentProps<"span">, "color"> & {
  type?: RatingType
  variant?: RatingVariant
  appearance?: RatingAppearance
  shape?: RatingGlyphShape
  container?: RatingContainer
  size?: RatingSize
  fill?: number
  active?: boolean
  emoji?: string
  number?: number
}

function RatingItem({
  className,
  type = "star",
  variant = "colorful",
  appearance = "filled",
  shape = "sharp",
  container = "none",
  size = "md",
  fill,
  active,
  emoji,
  number,
  ...props
}: RatingItemProps) {
  const resolvedActive = active ?? (fill !== undefined ? fill > 0 : false)
  const resolvedFill = fill ?? (resolvedActive ? 1 : 0)
  return (
    <span
      data-slot="rating-item"
      className={cn(
        ratingItemVariants({ size, container }),
        boxStateClass(container, type, resolvedActive),
        className
      )}
      {...props}
    >
      <RatingGlyph
        type={type}
        variant={variant}
        appearance={appearance}
        shape={shape}
        size={size}
        fill={resolvedFill}
        active={resolvedActive}
        emoji={emoji}
        number={number}
      />
    </span>
  )
}

type RatingSummaryProps = React.ComponentProps<"div"> &
  VariantProps<typeof ratingSummaryVariants>

function RatingSummary({
  className,
  tint = "none",
  layout = "row",
  shape = "rounded",
  size = "md",
  ...props
}: RatingSummaryProps) {
  return (
    <RatingSummaryContext.Provider
      value={{ size: size ?? "md", tint: tint ?? "none" }}
    >
      <div
        data-slot="rating-summary"
        data-size={size}
        className={cn(
          ratingSummaryVariants({ tint, layout, shape, size }),
          className
        )}
        {...props}
      />
    </RatingSummaryContext.Provider>
  )
}

function RatingSummaryScore({
  className,
  value,
  max = 5,
  size: sizeProp,
  ...props
}: React.ComponentProps<"span"> & {
  value: number
  max?: number
  size?: RatingSize
}) {
  const { size: ctxSize } = React.useContext(RatingSummaryContext)
  const size = sizeProp ?? ctxSize
  return (
    <span
      data-slot="rating-summary-score"
      className={cn(
        "inline-flex items-baseline font-medium",
        size === "xs" ? "gap-0.5" : "gap-component-xs",
        size === "xs" ? "text-paragraph-xs" : "text-paragraph-md",
        className
      )}
      {...props}
    >
      <span className="text-body whitespace-nowrap">{value.toFixed(1)}</span>
      <span className="text-placeholder whitespace-nowrap">
        / {max.toFixed(1)}
      </span>
    </span>
  )
}

function RatingSummaryReviews({
  className,
  count,
  href,
  size: sizeProp,
  children,
}: Omit<React.ComponentProps<"span">, "children"> & {
  count?: number
  href?: string
  size?: RatingSize
  children?: React.ReactNode
}) {
  const { size: ctxSize, tint } = React.useContext(RatingSummaryContext)
  const size = sizeProp ?? ctxSize
  const label = children ?? `${formatCount(count)} reviews`
  const linkSize = size === "xs" ? "xs" : "md"
  const linkVariant = tint !== "none" ? "neutral" : "primary"
  return href ? (
    <TextLink
      href={href}
      size={linkSize}
      variant={linkVariant}
      underline={tint === "none"}
      data-slot="rating-summary-reviews"
      className={className}
    >
      {label}
    </TextLink>
  ) : (
    <TextLink
      asChild
      size={linkSize}
      variant={linkVariant}
      underline={tint === "none"}
      data-slot="rating-summary-reviews"
      className={className}
    >
      <span>{label}</span>
    </TextLink>
  )
}

function RatingSummaryDot({
  className,
  size: sizeProp,
  ...props
}: React.ComponentProps<"span"> & {
  size?: RatingSize
}) {
  const { size: ctxSize } = React.useContext(RatingSummaryContext)
  const size = sizeProp ?? ctxSize
  return (
    <span
      aria-hidden
      data-slot="rating-summary-dot"
      className={cn(
        "text-placeholder font-normal",
        size === "xs" ? "text-paragraph-xs" : "text-paragraph-md",
        className
      )}
      {...props}
    >
      •
    </span>
  )
}

export {
  Rating,
  RatingItem,
  RatingSummary,
  RatingSummaryScore,
  RatingSummaryReviews,
  RatingSummaryDot,
  ratingVariants,
  ratingItemVariants,
  ratingSummaryVariants,
}
export type {
  RatingProps,
  RatingItemProps,
  RatingSummaryProps,
  RatingType,
  RatingVariant,
  RatingAppearance,
  RatingGlyphShape,
  RatingContainer,
  RatingSize,
  RatingPrecision,
  RatingAnimation,
}
