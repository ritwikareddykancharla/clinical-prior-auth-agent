"use client"

import * as React from "react"
import { RiCheckFill, RiCloseFill } from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"

type StrengthLevel = 0 | 1 | 2 | 3 | 4 | 5
type PasswordStrengthSize = "xs" | "sm" | "md"

type PasswordStrengthRule = {
  label: string
  met: boolean
}

const strengthConfig: Record<
  StrengthLevel,
  { label: string; color: string; textColor: string }
> = {
  0: { label: "", color: "bg-medium", textColor: "text-placeholder" },
  1: { label: "Too Weak", color: "bg-red-500", textColor: "text-red-500" },
  2: { label: "Weak", color: "bg-orange-500", textColor: "text-orange-500" },
  3: { label: "Fair", color: "bg-yellow-500", textColor: "text-yellow-500" },
  4: { label: "Strong", color: "bg-lime-500", textColor: "text-lime-500" },
  5: {
    label: "Very Strong",
    color: "bg-green-600",
    textColor: "text-green-600",
  },
}

const passwordStrengthVariants = cva(
  "bg-weak flex w-[350px] max-w-full flex-col gap-0",
  {
    variants: {
      size: {
        xs: "rounded-lg",
        sm: "rounded-xl",
        md: "rounded-2xl",
      },
    },
    defaultVariants: {
      size: "md",
    },
  }
)

const passwordStrengthRulesSectionVariants = cva("flex w-full flex-col", {
  variants: {
    size: {
      xs: "gap-3 p-3",
      sm: "gap-4 p-4",
      md: "gap-5 p-5",
    },
  },
  defaultVariants: {
    size: "md",
  },
})

const passwordStrengthMeterSectionVariants = cva("flex w-full flex-col gap-3", {
  variants: {
    size: {
      xs: "p-3",
      sm: "p-4",
      md: "p-5",
    },
  },
  defaultVariants: {
    size: "md",
  },
})

const passwordStrengthTextVariants = cva("", {
  variants: {
    size: {
      xs: "text-ui-control-sm",
      sm: "text-ui-control-md",
      md: "text-ui-control-lg",
    },
  },
  defaultVariants: {
    size: "md",
  },
})

const passwordStrengthRuleItemVariants = cva("flex w-full items-center", {
  variants: {
    size: {
      xs: "gap-1",
      sm: "gap-1",
      md: "gap-2",
    },
  },
  defaultVariants: {
    size: "md",
  },
})

const passwordStrengthRuleIconVariants = cva(
  "flex shrink-0 items-center justify-center [&_svg]:size-full",
  {
    variants: {
      size: {
        xs: "size-4",
        sm: "size-5",
        md: "size-5.5",
      },
    },
    defaultVariants: {
      size: "md",
    },
  }
)

function PasswordStrength({
  className,
  size = "md",
  strength = 0,
  rules,
  ...props
}: React.ComponentProps<"div"> & {
  size?: PasswordStrengthSize
  strength?: StrengthLevel
  rules?: PasswordStrengthRule[]
}) {
  const config = strengthConfig[strength]

  return (
    <div
      data-slot="password-strength"
      data-size={size}
      className={cn(passwordStrengthVariants({ size }), className)}
      {...props}
    >
      {rules && rules.length > 0 && (
        <>
          <div className={passwordStrengthRulesSectionVariants({ size })}>
            <p
              className={cn(
                passwordStrengthTextVariants({ size }),
                "text-body w-full font-semibold"
              )}
            >
              Your password must include:
            </p>
            <div className="flex w-full flex-col gap-2">
              {rules.map((rule, index) => (
                <div
                  key={index}
                  className={passwordStrengthRuleItemVariants({ size })}
                  data-met={rule.met || undefined}
                >
                  <span
                    className={cn(
                      passwordStrengthRuleIconVariants({ size }),
                      rule.met
                        ? "text-body [&>svg]:text-primary-base"
                        : "text-placeholder"
                    )}
                  >
                    {rule.met ? <RiCheckFill /> : <RiCloseFill />}
                  </span>
                  <p
                    className={cn(
                      passwordStrengthTextVariants({ size }),
                      "min-h-px min-w-px flex-1 font-medium",
                      rule.met
                        ? "text-body [&>svg]:text-primary-base"
                        : "text-placeholder"
                    )}
                  >
                    {rule.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-light h-px w-full rounded-full" />
        </>
      )}

      <div className={passwordStrengthMeterSectionVariants({ size })}>
        <div
          className={cn(
            passwordStrengthTextVariants({ size }),
            "flex w-full items-center justify-between font-semibold whitespace-nowrap"
          )}
        >
          <span className="text-body">Password Strength</span>
          {strength > 0 && (
            <span className={config.textColor}>{config.label}</span>
          )}
        </div>
        <div className="flex w-full items-center gap-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className={cn(
                "h-0.5 min-h-px min-w-px flex-1 rounded-full",
                i < strength ? config.color : "bg-medium"
              )}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export {
  PasswordStrength,
  type StrengthLevel,
  type PasswordStrengthRule,
  type PasswordStrengthSize,
}
