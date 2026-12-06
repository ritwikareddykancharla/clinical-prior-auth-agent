"use client"

import * as React from "react"
import { RiArrowDownSLine } from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"
import { Collapsible as CollapsiblePrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { TextShimmer } from "@/components/ui/text-shimmer"

type ChainOfThoughtStepStatus = "pending" | "active" | "complete" | "error"

const ChainOfThoughtContext = React.createContext<{ isStreaming: boolean }>({
  isStreaming: false,
})

const useChainOfThought = () => React.useContext(ChainOfThoughtContext)

const chainOfThoughtVariants = cva([
  // base
  "w-full min-w-0 text-paragraph-xs",
])

const chainOfThoughtTriggerVariants = cva(
  [
    // base
    "group/chain-of-thought-trigger flex max-w-full min-h-8 min-w-0 items-center gap-2 text-start cursor-pointer",
    // focus
    "rounded-component-sm outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-strong",
    // transition
    "transition-colors duration-200 motion-reduce:transition-none",
    // disabled
    "disabled:cursor-not-allowed disabled:text-disabled",
  ],
  {
    variants: {
      status: {
        complete: "text-body hover:text-strongest",
        streaming: "text-strongest",
      },
    },
    defaultVariants: { status: "complete" },
  }
)

const chainOfThoughtStepIndicatorVariants = cva(
  [
    // base
    "flex h-5.5 w-4 shrink-0 items-center justify-center [&_svg]:size-4",
  ],
  {
    variants: {
      status: {
        pending: "text-placeholder",
        active: "text-strongest",
        complete: "text-placeholder",
        error: "text-error-base",
      },
    },
    defaultVariants: { status: "complete" },
  }
)

type ChainOfThoughtProps = React.ComponentProps<
  typeof CollapsiblePrimitive.Root
> & {
  isStreaming?: boolean
}

function ChainOfThoughtRoot({
  className,
  isStreaming = false,
  ...props
}: ChainOfThoughtProps) {
  const context = React.useMemo(() => ({ isStreaming }), [isStreaming])

  return (
    <ChainOfThoughtContext.Provider value={context}>
      <CollapsiblePrimitive.Root
        data-slot="chain-of-thought"
        data-status={isStreaming ? "streaming" : "complete"}
        aria-busy={isStreaming || undefined}
        className={cn(chainOfThoughtVariants(), className)}
        {...props}
      />
    </ChainOfThoughtContext.Provider>
  )
}

type ChainOfThoughtTriggerProps = React.ComponentProps<
  typeof CollapsiblePrimitive.Trigger
> & {
  icon?: React.ReactNode
}

function ChainOfThoughtTrigger({
  className,
  children,
  icon,
  ...props
}: ChainOfThoughtTriggerProps) {
  const { isStreaming } = useChainOfThought()

  return (
    <CollapsiblePrimitive.Trigger
      data-slot="chain-of-thought-trigger"
      className={cn(
        chainOfThoughtTriggerVariants({
          status: isStreaming ? "streaming" : "complete",
        }),
        className
      )}
      {...props}
    >
      {icon ? (
        <span
          aria-hidden="true"
          data-slot="chain-of-thought-trigger-icon"
          className="flex shrink-0 [&_svg]:size-4"
        >
          {icon}
        </span>
      ) : null}
      <span data-slot="chain-of-thought-trigger-label" className="min-w-0">
        <TextShimmer active={isStreaming} className="block truncate">
          {children}
        </TextShimmer>
      </span>
      <RiArrowDownSLine
        aria-hidden="true"
        data-slot="chain-of-thought-trigger-indicator"
        className="text-placeholder size-4 shrink-0 transition-transform duration-200 group-data-[state=open]/chain-of-thought-trigger:rotate-180 motion-reduce:transition-none"
      />
    </CollapsiblePrimitive.Trigger>
  )
}

type ChainOfThoughtContentProps = React.ComponentProps<
  typeof CollapsiblePrimitive.Content
>

function ChainOfThoughtContent({
  className,
  children,
  ...props
}: ChainOfThoughtContentProps) {
  return (
    <CollapsiblePrimitive.Content
      data-slot="chain-of-thought-content"
      className={cn(
        // base
        "overflow-hidden",
        // transition
        "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down duration-200",
        // motion-reduce
        "motion-reduce:animate-none",
        className
      )}
      {...props}
    >
      <div data-slot="chain-of-thought-content-body" className="pt-2">
        {children}
      </div>
    </CollapsiblePrimitive.Content>
  )
}

type ChainOfThoughtStepsProps = React.ComponentProps<"ol">

function ChainOfThoughtSteps({
  className,
  ...props
}: ChainOfThoughtStepsProps) {
  return (
    <ol
      data-slot="chain-of-thought-steps"
      // WebKit drops the implicit list role from a flex ol
      role="list"
      className={cn("flex min-w-0 flex-col", className)}
      {...props}
    />
  )
}

type ChainOfThoughtStepProps = React.ComponentProps<"li"> & {
  label?: React.ReactNode
  status?: ChainOfThoughtStepStatus
  icon?: React.ReactNode
}

function ChainOfThoughtStep({
  className,
  children,
  label,
  status = "complete",
  icon,
  ...props
}: ChainOfThoughtStepProps) {
  return (
    <li
      data-slot="chain-of-thought-step"
      data-status={status}
      aria-current={status === "active" ? "step" : undefined}
      className={cn(
        "flex min-w-0 gap-2",
        // direct-child selectors, so a timeline nested in the last step keeps its own rail
        "last:[&>[data-slot=chain-of-thought-step-body]]:pb-0",
        "last:[&>*>[data-slot=chain-of-thought-step-connector]]:hidden",
        className
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        data-slot="chain-of-thought-step-rail"
        className="flex shrink-0 flex-col items-center"
      >
        <span
          data-slot="chain-of-thought-step-indicator"
          className={chainOfThoughtStepIndicatorVariants({ status })}
        >
          {icon ?? (
            <span
              data-slot="chain-of-thought-step-dot"
              className={cn(
                "size-1.5 rounded-full",
                status === "pending" ? "border border-current" : "bg-current",
                status === "active" && "motion-safe:animate-pulse"
              )}
            />
          )}
        </span>
        <span
          data-slot="chain-of-thought-step-connector"
          className="bg-light w-px flex-1"
        />
      </span>
      <div
        data-slot="chain-of-thought-step-body"
        className="flex min-w-0 flex-1 flex-col gap-1 pb-[var(--chain-of-thought-step-gap,0.75rem)]"
      >
        {label ? (
          <div
            data-slot="chain-of-thought-step-label"
            className={cn(
              "min-w-0",
              status === "error" ? "text-error-base" : "text-body"
            )}
          >
            <TextShimmer active={status === "active"}>{label}</TextShimmer>
          </div>
        ) : null}
        {children ? (
          <div
            data-slot="chain-of-thought-step-content"
            className={cn(
              "min-w-0",
              status === "pending" ? "text-body" : "text-strongest"
            )}
          >
            {children}
          </div>
        ) : null}
      </div>
    </li>
  )
}

const ChainOfThought = Object.assign(ChainOfThoughtRoot, {
  Trigger: ChainOfThoughtTrigger,
  Content: ChainOfThoughtContent,
  Steps: ChainOfThoughtSteps,
  Step: ChainOfThoughtStep,
})

export {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtStep,
  ChainOfThoughtSteps,
  ChainOfThoughtTrigger,
  chainOfThoughtStepIndicatorVariants,
  chainOfThoughtTriggerVariants,
  chainOfThoughtVariants,
}
export type {
  ChainOfThoughtContentProps,
  ChainOfThoughtProps,
  ChainOfThoughtStepProps,
  ChainOfThoughtStepStatus,
  ChainOfThoughtStepsProps,
  ChainOfThoughtTriggerProps,
}
