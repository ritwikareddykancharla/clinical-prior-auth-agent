import * as React from "react"

import { cn } from "@/lib/utils"

const TEXT_SHIMMER_CSS = `
@keyframes createui-text-shimmer {
  from { background-position: 100% 0; }
  to { background-position: 0% 0; }
}

[data-slot="text-shimmer"][data-active="true"] {
  /* Outside the band the text keeps 80% of its color so it still clears 4.5:1. */
  background-image: linear-gradient(
    90deg,
    color-mix(in oklab, currentColor 80%, transparent) calc(50% - var(--spread)),
    currentColor 50%,
    color-mix(in oklab, currentColor 80%, transparent) calc(50% + var(--spread))
  );
  /* Twice the box plus one band, so the loop never jumps. */
  background-size: calc(200% + 2 * var(--spread)) 100%;
  background-repeat: no-repeat;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: createui-text-shimmer var(--duration) ease-in-out infinite;
}

@media (prefers-reduced-motion: reduce), (forced-colors: active) {
  [data-slot="text-shimmer"][data-active="true"] {
    animation: none;
    background-image: none;
    -webkit-background-clip: border-box;
    background-clip: border-box;
    -webkit-text-fill-color: currentColor;
  }
}
`

function TextShimmer({
  active = true,
  className,
  children,
  ...props
}: TextShimmerProps) {
  return (
    <span
      data-slot="text-shimmer"
      data-active={active ? "true" : "false"}
      className={cn(
        // `--spread` is the half-width of the highlight band, `--duration` one sweep
        "[--duration:2.5s] [--spread:4ch]",
        "inline-block",
        className
      )}
      {...props}
    >
      <style href="createui-text-shimmer" precedence="default">
        {TEXT_SHIMMER_CSS}
      </style>
      {children}
    </span>
  )
}

type TextShimmerProps = React.ComponentProps<"span"> & {
  active?: boolean
}

export { TextShimmer }
export type { TextShimmerProps }
