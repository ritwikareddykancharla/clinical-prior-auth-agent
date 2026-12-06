"use client"

import * as React from "react"
import { RiArrowRightSLine } from "@create-ui/assets/icons"
import { cva } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button, ButtonLabel } from "@/components/ui/button"

type PromptSuggestionLayout = "pill" | "card"

const PromptSuggestionContext = React.createContext<{
  layout: PromptSuggestionLayout
}>({
  layout: "pill",
})

const usePromptSuggestion = () => React.useContext(PromptSuggestionContext)

const promptSuggestionItemsVariants = cva(
  [
    // base
    "grid w-full auto-rows-auto",
  ],
  {
    variants: {
      layout: {
        pill: "grid-cols-1 gap-2 sm:grid-cols-2",
        card: "grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:h-full",
      },
    },
    defaultVariants: { layout: "pill" },
  }
)

const promptSuggestionItemVariants = cva(
  [
    // base
    "group/prompt-suggestion-item rounded-component-xl h-auto min-h-0 w-full text-start whitespace-normal",
    // svg
    "[&_svg:not([data-slot=badge]_svg)]:size-4",
    // reduced motion
    "motion-reduce:transition-none",
  ],
  {
    variants: {
      layout: {
        pill: "items-start justify-between gap-3 px-4 py-3",
        card: "bg-static flex-col items-stretch justify-start p-4",
      },
    },
    defaultVariants: { layout: "pill" },
  }
)

type PromptSuggestionProps = React.ComponentProps<"div"> & {
  layout?: PromptSuggestionLayout
}

function PromptSuggestionRoot({
  className,
  layout = "pill",
  children,
  ...props
}: PromptSuggestionProps) {
  const contextValue = React.useMemo(() => ({ layout }), [layout])

  return (
    <PromptSuggestionContext.Provider value={contextValue}>
      <div
        data-slot="prompt-suggestion"
        data-layout={layout}
        className={cn("flex w-full flex-col gap-8", className)}
        {...props}
      >
        {children}
      </div>
    </PromptSuggestionContext.Provider>
  )
}

type PromptSuggestionHeaderProps = React.ComponentProps<"div">

function PromptSuggestionHeader({
  className,
  ...props
}: PromptSuggestionHeaderProps) {
  return (
    <div
      data-slot="prompt-suggestion-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

type PromptSuggestionTitleProps = React.ComponentProps<"h2"> & {
  asChild?: boolean
}

function PromptSuggestionTitle({
  className,
  asChild = false,
  ...props
}: PromptSuggestionTitleProps) {
  const Comp = asChild ? Slot.Root : "h2"

  return (
    <Comp
      data-slot="prompt-suggestion-title"
      className={cn("text-heading-h5 text-strongest", className)}
      {...props}
    />
  )
}

type PromptSuggestionDescriptionProps = React.ComponentProps<"p">

function PromptSuggestionDescription({
  className,
  ...props
}: PromptSuggestionDescriptionProps) {
  return (
    <p
      data-slot="prompt-suggestion-description"
      // 640px reading measure
      className={cn("text-paragraph-sm text-body max-w-160", className)}
      {...props}
    />
  )
}

type PromptSuggestionHeadingLevel = 2 | 3 | 4 | 5 | 6

type PromptSuggestionGroupProps = React.ComponentProps<"section"> & {
  label?: React.ReactNode
  description?: React.ReactNode
  headingLevel?: PromptSuggestionHeadingLevel
}

function PromptSuggestionGroup({
  className,
  label,
  description,
  headingLevel = 3,
  children,
  ...props
}: PromptSuggestionGroupProps) {
  const hasHeading = Boolean(label || description)
  const Heading = `h${headingLevel}` as const
  const labelId = React.useId()

  return (
    <section
      data-slot="prompt-suggestion-group"
      aria-labelledby={label ? labelId : undefined}
      className={cn("flex flex-col gap-3", className)}
      {...props}
    >
      {hasHeading ? (
        <div
          data-slot="prompt-suggestion-group-header"
          className="flex flex-col gap-1"
        >
          {label ? (
            <Heading
              data-slot="prompt-suggestion-group-label"
              id={labelId}
              className="text-body-lg text-strongest"
            >
              {label}
            </Heading>
          ) : null}
          {description ? (
            <p
              data-slot="prompt-suggestion-group-description"
              className="text-paragraph-sm text-body"
            >
              {description}
            </p>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

type PromptSuggestionItemsProps = React.ComponentProps<"div">

function PromptSuggestionItems({
  className,
  ...props
}: PromptSuggestionItemsProps) {
  const { layout } = usePromptSuggestion()

  return (
    <div
      data-slot="prompt-suggestion-items"
      data-layout={layout}
      className={cn(promptSuggestionItemsVariants({ layout }), className)}
      {...props}
    />
  )
}

type PromptSuggestionItemProps = Omit<
  React.ComponentProps<typeof Button>,
  "size" | "shape" | "iconOnly"
> & {
  // Pill layout only: the card layout carries its own footer instead.
  showEndIcon?: boolean
}

function PromptSuggestionItem({
  className,
  children,
  showEndIcon = true,
  asChild = false,
  variant = "neutral-light",
  appearance = "outline",
  ...props
}: PromptSuggestionItemProps) {
  const { layout } = usePromptSuggestion()
  const isCard = layout === "card"

  const slotChild =
    asChild && React.isValidElement<{ children?: React.ReactNode }>(children)
      ? children
      : null
  const content = slotChild ? slotChild.props.children : children

  // An array, not a Fragment, so Button does not wrap this in a second label.
  const inner: React.ReactNode[] = [
    <ButtonLabel
      key="label"
      className={cn(
        "px-component-none min-w-0 flex-1 text-start whitespace-normal",
        isCard
          ? "flex flex-col items-stretch gap-3"
          : "text-body-sm text-strong flex items-center gap-2 text-pretty"
      )}
    >
      {content}
    </ButtonLabel>,
  ]

  if (!isCard && showEndIcon) {
    inner.push(
      <RiArrowRightSLine
        key="end-icon"
        data-slot="prompt-suggestion-item-end-icon"
        aria-hidden="true"
        className={cn(
          // base
          "text-body mt-0.5 size-4 shrink-0 opacity-0",
          // transition
          "transition-opacity",
          // hover / focus reveal
          "group-hover/prompt-suggestion-item:opacity-100 group-focus-visible/prompt-suggestion-item:opacity-100",
          "pointer-coarse:opacity-100",
          // rtl
          "rtl:-scale-x-100",
          // reduced motion
          "motion-reduce:transition-none"
        )}
      />
    )
  }

  return (
    <Button
      data-slot="prompt-suggestion-item"
      // `data-variant` already belongs to Button's color variant.
      data-layout={layout}
      // Only slot when there is a single element to slot into: `asChild` with a
      // bare string child would hand Button's Slot an array and throw.
      asChild={!!slotChild}
      variant={variant}
      appearance={appearance}
      size="lg"
      className={cn(promptSuggestionItemVariants({ layout }), className)}
      {...props}
    >
      {slotChild ? React.cloneElement(slotChild, undefined, inner) : inner}
    </Button>
  )
}

type PromptSuggestionItemTitleProps = React.ComponentProps<"span">

function PromptSuggestionItemTitle({
  className,
  ...props
}: PromptSuggestionItemTitleProps) {
  return (
    <span
      data-slot="prompt-suggestion-item-title"
      className={cn("text-body-md text-strongest block", className)}
      {...props}
    />
  )
}

type PromptSuggestionItemDescriptionProps = React.ComponentProps<"span">

function PromptSuggestionItemDescription({
  className,
  ...props
}: PromptSuggestionItemDescriptionProps) {
  return (
    <span
      data-slot="prompt-suggestion-item-description"
      className={cn("text-paragraph-sm text-body block", className)}
      {...props}
    />
  )
}

type PromptSuggestionItemMetaProps = React.ComponentProps<"span">

function PromptSuggestionItemMeta({
  className,
  ...props
}: PromptSuggestionItemMetaProps) {
  return (
    <span
      data-slot="prompt-suggestion-item-meta"
      className={cn("text-paragraph-xs text-body", className)}
      {...props}
    />
  )
}

function flattenTagChildren(
  children: React.ReactNode,
  path = ""
): React.ReactNode[] {
  const result: React.ReactNode[] = []

  React.Children.toArray(children).forEach((child, index) => {
    const key = `${path}${index}`

    if (
      React.isValidElement<{ children?: React.ReactNode }>(child) &&
      child.type === React.Fragment
    ) {
      result.push(...flattenTagChildren(child.props.children, `${key}.`))
      return
    }

    if (typeof child === "string" || typeof child === "number") {
      const text = String(child).trim()
      if (!text) return
      result.push(
        <Badge key={key} variant="neutral" appearance="soft" size="sm">
          {text}
        </Badge>
      )
      return
    }

    result.push(
      React.isValidElement(child) ? React.cloneElement(child, { key }) : child
    )
  })

  return result
}

type PromptSuggestionItemTagsProps = React.ComponentProps<"span">

function PromptSuggestionItemTags({
  className,
  children,
  ...props
}: PromptSuggestionItemTagsProps) {
  return (
    <span
      data-slot="prompt-suggestion-item-tags"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
      {...props}
    >
      {flattenTagChildren(children)}
    </span>
  )
}

type PromptSuggestionItemFooterProps = React.ComponentProps<"span">

function PromptSuggestionItemFooter({
  className,
  ...props
}: PromptSuggestionItemFooterProps) {
  return (
    <span
      data-slot="prompt-suggestion-item-footer"
      className={cn(
        "mt-auto flex w-full items-center justify-between gap-3",
        className
      )}
      {...props}
    />
  )
}

const PromptSuggestion = Object.assign(PromptSuggestionRoot, {
  Root: PromptSuggestionRoot,
  Header: PromptSuggestionHeader,
  Title: PromptSuggestionTitle,
  Description: PromptSuggestionDescription,
  Group: PromptSuggestionGroup,
  Items: PromptSuggestionItems,
  Item: PromptSuggestionItem,
  ItemTitle: PromptSuggestionItemTitle,
  ItemDescription: PromptSuggestionItemDescription,
  ItemMeta: PromptSuggestionItemMeta,
  ItemTags: PromptSuggestionItemTags,
  ItemFooter: PromptSuggestionItemFooter,
})

export {
  PromptSuggestion,
  PromptSuggestionRoot,
  PromptSuggestionHeader,
  PromptSuggestionTitle,
  PromptSuggestionDescription,
  PromptSuggestionGroup,
  PromptSuggestionItems,
  PromptSuggestionItem,
  PromptSuggestionItemTitle,
  PromptSuggestionItemDescription,
  PromptSuggestionItemMeta,
  PromptSuggestionItemTags,
  PromptSuggestionItemFooter,
  promptSuggestionItemsVariants,
  promptSuggestionItemVariants,
}
export type {
  PromptSuggestionProps,
  PromptSuggestionLayout,
  PromptSuggestionHeadingLevel,
  PromptSuggestionHeaderProps,
  PromptSuggestionTitleProps,
  PromptSuggestionDescriptionProps,
  PromptSuggestionGroupProps,
  PromptSuggestionItemsProps,
  PromptSuggestionItemProps,
  PromptSuggestionItemTitleProps,
  PromptSuggestionItemDescriptionProps,
  PromptSuggestionItemMetaProps,
  PromptSuggestionItemTagsProps,
  PromptSuggestionItemFooterProps,
}
