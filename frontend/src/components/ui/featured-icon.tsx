import * as React from "react"
import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"

type FeaturedIconVariant =
  | "primary"
  | "neutral"
  | "danger"
  | "success"
  | "warning"
  | "info"
  | "away"
type FeaturedIconAppearance = "solid" | "soft" | "neutral" | "outline"
type FeaturedIconType = "stylish" | "plain"
type FeaturedIconShape = "rounded" | "circle"
type FeaturedIconSize = "2xs" | "xs" | "sm" | "md" | "lg" | "xl"

const featuredIconVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center overflow-hidden",
  {
    variants: {
      variant: {
        primary:
          "text-primary-base outline-primary-weakest border-primary-weakest",
        neutral: "text-stable-base outline-stable-weak border-stable-weak",
        danger: "text-error-base outline-error-weak border-error-weak",
        success: "text-success-base outline-success-weak border-success-weak",
        warning: "text-warning-base outline-warning-weak border-warning-weak",
        info: "text-info-base outline-info-weak border-info-weak",
        away: "text-away-base outline-away-weak border-away-weak",
      },
      appearance: {
        solid: "text-static",
        soft: "",
        neutral: "",
        outline: "border bg-static",
      },
      type: {
        stylish:
          "outline-2 outline-offset-2 bg-gradient-to-b shadow-component-icon-wrapper",
        plain: "",
      },
      shape: { rounded: "", circle: "rounded-full" },
      size: {
        xl: "size-16 [&_svg]:size-9",
        lg: "size-12 [&_svg]:size-7",
        md: "size-10 [&_svg]:size-6",
        sm: "size-8 [&_svg]:size-4.5",
        xs: "size-6 [&_svg]:size-3.5",
        "2xs": "size-5 [&_svg]:size-3",
      },
    },
    compoundVariants: [
      {
        appearance: "neutral",
        type: "stylish",
        className: "from-static to-light outline-weakest",
      },
      {
        appearance: "neutral",
        type: "plain",
        className: "bg-weak",
      },

      // ── Primary ──
      {
        variant: "primary",
        appearance: "solid",
        type: "stylish",
        className: "from-primary-base to-primary-strongest",
      },
      {
        variant: "primary",
        appearance: "solid",
        type: "plain",
        className: "bg-primary-base",
      },
      {
        variant: "primary",
        appearance: "soft",
        type: "stylish",
        className: "from-primary-weakest to-primary-weak",
      },
      {
        variant: "primary",
        appearance: "soft",
        type: "plain",
        className: "bg-primary-weakest",
      },

      // ── Neutral ──
      {
        variant: "neutral",
        appearance: "solid",
        type: "stylish",
        className: "from-stable-base to-stable-strongest",
      },
      {
        variant: "neutral",
        appearance: "solid",
        type: "plain",
        className: "bg-stable-base",
      },
      {
        variant: "neutral",
        appearance: "soft",
        type: "stylish",
        className: "from-stable-weakest to-stable-weak",
      },
      {
        variant: "neutral",
        appearance: "soft",
        type: "plain",
        className: "bg-stable-weakest",
      },

      // ── Danger ──
      {
        variant: "danger",
        appearance: "solid",
        type: "stylish",
        className: "from-error-base to-error-strongest",
      },
      {
        variant: "danger",
        appearance: "solid",
        type: "plain",
        className: "bg-error-base",
      },
      {
        variant: "danger",
        appearance: "soft",
        type: "stylish",
        className: "from-error-weakest to-error-weak",
      },
      {
        variant: "danger",
        appearance: "soft",
        type: "plain",
        className: "bg-error-weakest",
      },

      // ── Success ──
      {
        variant: "success",
        appearance: "solid",
        type: "stylish",
        className: "from-success-base to-success-strongest",
      },
      {
        variant: "success",
        appearance: "solid",
        type: "plain",
        className: "bg-success-base",
      },
      {
        variant: "success",
        appearance: "soft",
        type: "stylish",
        className: "from-success-weakest to-success-weak",
      },
      {
        variant: "success",
        appearance: "soft",
        type: "plain",
        className: "bg-success-weakest",
      },

      // ── Warning ──
      {
        variant: "warning",
        appearance: "solid",
        type: "stylish",
        className: "from-warning-base to-warning-strongest",
      },
      {
        variant: "warning",
        appearance: "solid",
        type: "plain",
        className: "bg-warning-base",
      },
      {
        variant: "warning",
        appearance: "soft",
        type: "stylish",
        className: "from-warning-weakest to-warning-weak",
      },
      {
        variant: "warning",
        appearance: "soft",
        type: "plain",
        className: "bg-warning-weakest",
      },

      // ── Info ──
      {
        variant: "info",
        appearance: "solid",
        type: "stylish",
        className: "from-info-base to-info-strongest",
      },
      {
        variant: "info",
        appearance: "solid",
        type: "plain",
        className: "bg-info-base",
      },
      {
        variant: "info",
        appearance: "soft",
        type: "stylish",
        className: "from-info-weakest to-info-weak",
      },
      {
        variant: "info",
        appearance: "soft",
        type: "plain",
        className: "bg-info-weakest",
      },

      // ── Away ──
      {
        variant: "away",
        appearance: "solid",
        type: "stylish",
        className: "from-away-base to-away-strongest",
      },
      {
        variant: "away",
        appearance: "solid",
        type: "plain",
        className: "bg-away-base",
      },
      {
        variant: "away",
        appearance: "soft",
        type: "stylish",
        className: "from-away-weakest to-away-weak",
      },
      {
        variant: "away",
        appearance: "soft",
        type: "plain",
        className: "bg-away-weakest",
      },

      // ── Radius scales with size ──
      { shape: "rounded", size: "2xs", className: "rounded-sm" },
      { shape: "rounded", size: "xs", className: "rounded-sm" },
      { shape: "rounded", size: "sm", className: "rounded-md" },
      { shape: "rounded", size: "md", className: "rounded-lg" },
      { shape: "rounded", size: "lg", className: "rounded-xl" },
      { shape: "rounded", size: "xl", className: "rounded-2xl" },

      // ── Tighter stylish outline on the smallest sizes ──
      { type: "stylish", size: "2xs", className: "outline-offset-1" },
      { type: "stylish", size: "xs", className: "outline-offset-1" },
      { type: "stylish", size: "sm", className: "outline-offset-1" },
    ],
    defaultVariants: {
      variant: "primary",
      appearance: "solid",
      type: "stylish",
      shape: "rounded",
      size: "md",
    },
  }
)

type FeaturedIconProps = React.ComponentProps<"span"> & {
  variant?: FeaturedIconVariant
  appearance?: FeaturedIconAppearance
  type?: FeaturedIconType
  shape?: FeaturedIconShape
  size?: FeaturedIconSize
}

function FeaturedIcon({
  className,
  variant = "primary",
  appearance = "solid",
  type = "stylish",
  shape = "rounded",
  size = "md",
  children,
  ...props
}: FeaturedIconProps) {
  return (
    <span
      data-slot="featured-icon"
      data-variant={variant}
      data-appearance={appearance}
      data-type={type}
      data-shape={shape}
      data-size={size}
      className={cn(
        featuredIconVariants({ variant, appearance, type, shape, size }),
        className
      )}
      {...props}
    >
      {children}
    </span>
  )
}

export { FeaturedIcon, featuredIconVariants }

export type {
  FeaturedIconVariant,
  FeaturedIconAppearance,
  FeaturedIconType,
  FeaturedIconShape,
  FeaturedIconSize,
}
