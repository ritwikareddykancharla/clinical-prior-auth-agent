"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

type SparklineTrend = "up" | "down" | "neutral"
type SparklineType = "line" | "bar"
type SparklineValue = number | null

const LINE: Record<SparklineTrend, string> = {
  up: "stroke-success-base",
  down: "stroke-error-base",
  neutral: "stroke-medium",
}

// Sets `color`: the area gradient's stops resolve `currentColor` off the `<svg>`.
const AREA: Record<SparklineTrend, string> = {
  up: "text-success-weak",
  down: "text-error-weak",
  neutral: "text-weak",
}

const BAR: Record<SparklineTrend, string> = {
  up: "fill-success-base",
  down: "fill-error-base",
  neutral: "fill-medium",
}

// Share of each slot the bar takes; the rest is the gap between bars.
const BAR_RATIO = 0.6
// A zero reading still shows as a tick, so it reads apart from a gap.
const BAR_MIN = 1

// A fixed plot box stretched to the rendered size, so geometry never depends on width.
// The inset keeps the highest and lowest points off the edges.
const VIEW_WIDTH = 100
const VIEW_HEIGHT = 32
const VIEW_INSET = 3

type Point = { x: number; y: number }

function clamp(value: number, low: number, high: number) {
  return Math.min(Math.max(value, low), high)
}

function isReading(value: SparklineValue): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

// Bars are read against zero, so their length means something; a line only has
// to show the shape, so it uses the series' own range.
function toDomain(
  readings: number[],
  type: SparklineType,
  min?: number,
  max?: number
) {
  const floor =
    type === "bar" ? Math.min(0, ...readings) : Math.min(...readings)
  const ceiling =
    type === "bar" ? Math.max(0, ...readings) : Math.max(...readings)
  return { low: min ?? floor, high: max ?? ceiling }
}

// Oldest value on the left. A gap stays a gap: it never plots as a zero.
function toPoints(
  data: SparklineValue[],
  low: number,
  high: number
): (Point | null)[] {
  // A flat series would divide by zero, so it falls back to a 1-unit span and draws down the middle.
  const span = high - low || 1
  const step = VIEW_WIDTH / (data.length - 1)
  const plot = VIEW_HEIGHT - VIEW_INSET * 2

  return data.map((value, index) =>
    isReading(value)
      ? {
          x: index * step,
          y: VIEW_HEIGHT - VIEW_INSET - ((value - low) / span) * plot,
        }
      : null
  )
}

type Bar = {
  x: number
  y: number
  width: number
  height: number
  negative: boolean
}

// One slot per reading, so bars keep even gaps however many there are.
function toBars(data: SparklineValue[], low: number, high: number): Bar[] {
  const span = high - low || 1
  const plot = VIEW_HEIGHT - VIEW_INSET * 2
  const slot = VIEW_WIDTH / data.length
  const width = slot * BAR_RATIO
  const yOf = (value: number) =>
    VIEW_HEIGHT - VIEW_INSET - ((value - low) / span) * plot
  const zero = clamp(yOf(0), VIEW_INSET, VIEW_HEIGHT - VIEW_INSET)

  const bars: Bar[] = []
  data.forEach((value, index) => {
    if (!isReading(value)) return
    const y = yOf(value)
    bars.push({
      x: index * slot + (slot - width) / 2,
      y: Math.min(y, zero),
      width,
      height: Math.max(Math.abs(y - zero), BAR_MIN),
      negative: value < 0,
    })
  })

  return bars
}

// Runs of consecutive readings, so the line breaks where the data does.
function toSegments(points: (Point | null)[]): Point[][] {
  const segments: Point[][] = []
  let run: Point[] = []

  for (const point of points) {
    if (point) {
      run.push(point)
      continue
    }
    if (run.length > 0) segments.push(run)
    run = []
  }
  if (run.length > 0) segments.push(run)

  return segments
}

// Catmull-Rom as cubic beziers; control points are clamped to their segment's y-range,
// so the curve never overshoots above a peak the way a plain spline does.
function toPath(points: Point[], smoothing: number) {
  const [first, ...rest] = points
  const start = `M${first.x},${first.y}`

  // A lone reading between two gaps: a zero-length line, drawn as a round cap.
  if (points.length === 1) return `${start}L${first.x},${first.y}`

  let d = start

  if (smoothing <= 0) {
    for (const point of rest) d += `L${point.x},${point.y}`
    return d
  }

  for (let index = 0; index < points.length - 1; index++) {
    const previous = points[index - 1] ?? points[index]
    const from = points[index]
    const to = points[index + 1]
    const next = points[index + 2] ?? to
    const low = Math.min(from.y, to.y)
    const high = Math.max(from.y, to.y)

    const c1x = from.x + ((to.x - previous.x) / 6) * smoothing
    const c1y = clamp(from.y + ((to.y - previous.y) / 6) * smoothing, low, high)
    const c2x = to.x - ((next.x - from.x) / 6) * smoothing
    const c2y = clamp(to.y - ((next.y - from.y) / 6) * smoothing, low, high)

    d += `C${c1x},${c1y} ${c2x},${c2y} ${to.x},${to.y}`
  }

  return d
}

type SparklineProps = Omit<React.ComponentProps<"svg">, "children" | "type"> & {
  // A gap is `null`, never 0. Fewer than two readings renders nothing.
  data: SparklineValue[]
  // `bar` reads against zero and ignores area, smoothing and marker.
  type?: SparklineType
  trend?: SparklineTrend | "auto"
  // Named `area`, not `fill`, which is the SVG attribute.
  area?: boolean
  fade?: boolean
  // A dot on the last reading, drawn outside the fade so the end stays readable.
  marker?: boolean
  smoothing?: number
  // Constant however wide the sparkline gets.
  strokeWidth?: number
  // Default to the series' own min and max.
  min?: number
  max?: number
}

// Has no intrinsic size: it fills its box, so size it from the parent or a `className`.
function Sparkline({
  className,
  data,
  type = "line",
  trend = "auto",
  area = true,
  fade = true,
  marker = false,
  smoothing = 1,
  strokeWidth = 3,
  min,
  max,
  ...props
}: SparklineProps) {
  const id = React.useId()

  const readings = data.filter(isReading)
  if (readings.length < 2) return null

  const first = readings[0]
  const last = readings[readings.length - 1]
  const direction: SparklineTrend =
    trend !== "auto"
      ? trend
      : last > first
        ? "up"
        : last < first
          ? "down"
          : "neutral"

  const { low, high } = toDomain(readings, type, min, max)
  // A series that crosses zero is read bar by bar, so a bar below the axis
  // cannot take the colour of an overall rise.
  const signed =
    type === "bar" && trend === "auto" && readings.some((v) => v < 0)
  const bars = type === "bar" ? toBars(data, low, high) : []
  const segments = type === "bar" ? [] : toSegments(toPoints(data, low, high))
  const eased = clamp(smoothing, 0, 1)
  const lines = segments.map((segment) => toPath(segment, eased))
  const areas = segments.map((segment, index) => {
    const from = segment[0]
    const to = segment[segment.length - 1]
    return `${lines[index]}L${to.x},${VIEW_HEIGHT}L${from.x},${VIEW_HEIGHT}Z`
  })
  const tip = segments[segments.length - 1]?.at(-1)

  return (
    <svg
      data-slot="sparkline"
      data-trend={direction}
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      preserveAspectRatio="none"
      fill="none"
      // Decorative unless the caller names it, in which case it becomes an image with that label.
      role={props["aria-label"] ? "img" : undefined}
      aria-hidden={props["aria-label"] ? undefined : true}
      className={cn("size-full min-w-0", AREA[direction], className)}
      {...props}
    >
      <defs>
        {/* An alpha-0 `currentColor` end stop survives a theme flip. */}
        <linearGradient id={`${id}-area`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="white" stopOpacity="0" />
          <stop offset="0.25" stopColor="white" />
          <stop offset="0.75" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id={`${id}-mask`}>
          <rect
            width={VIEW_WIDTH}
            height={VIEW_HEIGHT}
            fill={`url(#${id}-fade)`}
          />
        </mask>
      </defs>
      <g mask={fade ? `url(#${id}-mask)` : undefined}>
        {bars.map((bar, index) => (
          <rect
            key={index}
            data-slot="sparkline-bar"
            x={bar.x}
            y={bar.y}
            width={bar.width}
            height={bar.height}
            rx={Math.min(bar.width / 2, 1.5)}
            className={BAR[signed ? (bar.negative ? "down" : "up") : direction]}
          />
        ))}
        {area
          ? areas.map((d, index) => (
              <path key={index} d={d} fill={`url(#${id}-area)`} />
            ))
          : null}
        {lines.map((d, index) => (
          <path
            key={index}
            d={d}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className={LINE[direction]}
          />
        ))}
      </g>
      {marker && tip ? (
        <path
          data-slot="sparkline-marker"
          d={`M${tip.x},${tip.y}L${tip.x},${tip.y}`}
          strokeWidth={strokeWidth * 2}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className={LINE[direction]}
        />
      ) : null}
    </svg>
  )
}

export { Sparkline }
export type { SparklineProps, SparklineTrend, SparklineType, SparklineValue }
