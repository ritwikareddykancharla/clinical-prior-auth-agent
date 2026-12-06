import * as React from "react"
import {
  RiBracesFill,
  RiCodeFill,
  RiCss3Fill,
  RiDatabase2Fill,
  RiFolderVideoFill,
  RiHtml5Fill,
  RiInboxUnarchiveFill,
  RiLandscapeFill,
  RiLayoutGridFill,
  RiMenu2Line,
  RiMusicFill,
  RiPenNibFill,
  RiPlayLargeFill,
  RiSettings3Fill,
  RiSlideshow4Fill,
} from "@create-ui/assets/icons"

import { cn } from "@/lib/utils"

// --- SVG geometry -----------------------------------------------------------

const VIEW_BOX = "0 0 48 48"
const ART_OFFSET_X = 3

const PAGE_PATH =
  "M8 1H29.5859L41 12.4141V40C41 43.866 37.866 47 34 47H8C4.13401 47 1 43.866 1 40V8C1 4.13401 4.13401 1 8 1Z"
const EARMARK_PATH = "M33 13H42V12L30 0H29V9C29 11.2091 30.7909 13 33 13Z"
const LINE_SHORT_PATH =
  "M6 16.5C6 15.6716 6.67157 15 7.5 15H16.5C17.3284 15 18 15.6716 18 16.5C18 17.3284 17.3284 18 16.5 18H7.5C6.67157 18 6 17.3284 6 16.5Z"
const LINE_WIDE_PATH =
  "M6 22.5C6 21.6716 6.67157 21 7.5 21H27.5C28.3284 21 29 21.6716 29 22.5C29 23.3284 28.3284 24 27.5 24H7.5C6.67157 24 6 23.3284 6 22.5Z"

const GLYPH = { x: 5, y: 5, size: 14 } as const
const LABEL = { x: 21, y: 39.9 } as const
const LABEL_BOX = { x: 1, y: 26, width: 40, height: 21 } as const

// --- Public variant types ---------------------------------------------------

type FileFormatAppearance = "filled" | "outline"
type FileFormatVariant =
  | "colorful-solid"
  | "colorful-soft"
  | "neutral-solid"
  | "neutral-soft"

type FileFormatFamily = "colorful" | "neutral"
type FileFormatTone = "solid" | "soft"

type IconComponent = typeof RiCss3Fill

// --- Format → icon / brand lookups ------------------------------------------

const FORMAT_ICONS: Record<string, IconComponent> = {
  XLSX: RiLayoutGridFill,
  CSV: RiLayoutGridFill,
  PPTX: RiSlideshow4Fill,
  SQL: RiDatabase2Fill,
  CSS: RiCss3Fill,
  XML: RiCodeFill,
  JS: RiCodeFill,
  TSX: RiCodeFill,
  JSX: RiCodeFill,
  HTML: RiHtml5Fill,
  JSON: RiBracesFill,
  YAML: RiMenu2Line,
  PNG: RiLandscapeFill,
  JPG: RiLandscapeFill,
  SVG: RiLandscapeFill,
  GIF: RiLandscapeFill,
  WEBP: RiLandscapeFill,
  AVIF: RiLandscapeFill,
  HEIC: RiLandscapeFill,
  MP4: RiPlayLargeFill,
  MOV: RiPlayLargeFill,
  WEBM: RiPlayLargeFill,
  MP3: RiMusicFill,
  WAV: RiMusicFill,
  FIG: RiPenNibFill,
  AI: RiPenNibFill,
  PSD: RiPenNibFill,
  CDR: RiPenNibFill,
  AEP: RiFolderVideoFill,
  ZIP: RiInboxUnarchiveFill,
  RAR: RiInboxUnarchiveFill,
  "7Z": RiInboxUnarchiveFill,
  DMG: RiInboxUnarchiveFill,
}

type BrandPalette = {
  strong: string
  light: string
}

type FileFormatColor = string | { strong: string; light?: string }

function normalizeColor(color?: FileFormatColor): BrandPalette | undefined {
  if (!color) return undefined
  if (typeof color === "string") return { strong: color, light: color }
  return { strong: color.strong, light: color.light ?? color.strong }
}

const FORMAT_PALETTES: Record<string, BrandPalette> = {
  PDF: { strong: "var(--color-red-600)", light: "var(--color-red-500)" },
  DOC: { strong: "var(--color-blue-500)", light: "var(--color-blue-400)" },
  TXT: { strong: "var(--color-slate-500)", light: "var(--color-slate-400)" },
  RTF: { strong: "var(--color-stone-500)", light: "var(--color-stone-400)" },
  MD: { strong: "var(--color-gray-500)", light: "var(--color-gray-400)" },
  MDX: { strong: "var(--color-amber-500)", light: "var(--color-amber-400)" },
  XLSX: {
    strong: "var(--color-emerald-500)",
    light: "var(--color-emerald-400)",
  },
  CSV: {
    strong: "var(--color-emerald-600)",
    light: "var(--color-emerald-500)",
  },
  PPTX: { strong: "var(--color-orange-600)", light: "var(--color-orange-500)" },
  SQL: { strong: "var(--color-sky-600)", light: "var(--color-sky-500)" },
  CSS: { strong: "var(--color-amber-600)", light: "var(--color-amber-500)" },
  XML: { strong: "var(--color-orange-500)", light: "var(--color-orange-400)" },
  JS: { strong: "var(--color-yellow-600)", light: "var(--color-yellow-500)" },
  TSX: { strong: "var(--color-blue-500)", light: "var(--color-blue-400)" },
  JSX: { strong: "var(--color-cyan-500)", light: "var(--color-cyan-400)" },
  HTML: { strong: "var(--color-orange-600)", light: "var(--color-orange-500)" },
  JSON: { strong: "var(--color-amber-600)", light: "var(--color-amber-500)" },
  YAML: { strong: "var(--color-red-500)", light: "var(--color-red-400)" },
  PNG: { strong: "var(--color-violet-500)", light: "var(--color-violet-400)" },
  JPG: { strong: "var(--color-cyan-500)", light: "var(--color-cyan-400)" },
  SVG: { strong: "var(--color-amber-500)", light: "var(--color-amber-400)" },
  GIF: { strong: "var(--color-pink-500)", light: "var(--color-pink-400)" },
  WEBP: { strong: "var(--color-teal-500)", light: "var(--color-teal-400)" },
  AVIF: { strong: "var(--color-sky-500)", light: "var(--color-sky-400)" },
  HEIC: { strong: "var(--color-blue-500)", light: "var(--color-blue-400)" },
  MP4: { strong: "var(--color-purple-600)", light: "var(--color-purple-500)" },
  MOV: {
    strong: "var(--color-fuchsia-600)",
    light: "var(--color-fuchsia-500)",
  },
  WEBM: { strong: "var(--color-teal-500)", light: "var(--color-teal-400)" },
  MP3: { strong: "var(--color-rose-500)", light: "var(--color-rose-400)" },
  WAV: { strong: "var(--color-pink-500)", light: "var(--color-pink-400)" },
  FIG: { strong: "var(--color-red-500)", light: "var(--color-red-400)" },
  AI: { strong: "var(--color-yellow-600)", light: "var(--color-yellow-500)" },
  PSD: { strong: "var(--color-sky-600)", light: "var(--color-sky-500)" },
  CDR: { strong: "var(--color-teal-600)", light: "var(--color-teal-500)" },
  AEP: { strong: "var(--color-blue-500)", light: "var(--color-blue-400)" },
  ZIP: { strong: "var(--color-amber-500)", light: "var(--color-amber-400)" },
  RAR: { strong: "var(--color-violet-500)", light: "var(--color-violet-400)" },
  "7Z": { strong: "var(--color-slate-600)", light: "var(--color-slate-500)" },
  DMG: { strong: "var(--color-slate-500)", light: "var(--color-slate-400)" },
}

// --- Semantic theme tokens --------------------------------------------------

const STATIC = "var(--color-static)"
const WHITE = "var(--color-white)"
const WEAK = "var(--color-weak)"
const MEDIUM = "var(--color-medium)"
const MUTED = "var(--color-placeholder)"
const NEUTRAL_BRAND: BrandPalette = {
  strong: "var(--color-strongest)",
  light: "var(--color-heavy)",
}

type FileFormatColors = {
  page: string
  stroke: string
  earmark: string
  line: string
  label: string
}

type ColorContext = { brand: BrandPalette; softLabel: string; onSolid: string }

const COLOR_RECIPES: Record<
  `${FileFormatTone}-${FileFormatAppearance}`,
  (ctx: ColorContext) => FileFormatColors
> = {
  "solid-filled": ({ brand, onSolid }) => ({
    page: brand.strong,
    stroke: brand.strong,
    earmark: brand.light,
    line: onSolid,
    label: onSolid,
  }),
  "solid-outline": ({ brand }) => ({
    page: STATIC,
    stroke: brand.strong,
    earmark: brand.strong,
    line: brand.strong,
    label: brand.strong,
  }),
  "soft-filled": ({ softLabel }) => ({
    page: WEAK,
    stroke: WEAK,
    earmark: MEDIUM,
    line: MEDIUM,
    label: softLabel,
  }),
  "soft-outline": ({ softLabel }) => ({
    page: STATIC,
    stroke: MEDIUM,
    earmark: MEDIUM,
    line: MEDIUM,
    label: softLabel,
  }),
}

function resolveColors(
  formatKey: string,
  appearance: FileFormatAppearance,
  variant: FileFormatVariant,
  colorOverride?: BrandPalette
): FileFormatColors {
  const [family, tone] = variant.split("-") as [
    FileFormatFamily,
    FileFormatTone,
  ]
  const colorful = family === "colorful"

  const known = FORMAT_PALETTES[formatKey]
  const isBranded = colorful && Boolean(colorOverride || known)
  const brand = colorful
    ? (colorOverride ?? known ?? NEUTRAL_BRAND)
    : NEUTRAL_BRAND

  return COLOR_RECIPES[`${tone}-${appearance}`]({
    brand,
    softLabel: isBranded ? brand.strong : MUTED,
    onSolid: isBranded ? WHITE : STATIC,
  })
}

function FileFormat({
  format,
  label,
  appearance = "filled",
  variant = "colorful-solid",
  color,
  icon,
  showIcon = true,
  showLabel = true,
  className,
  style,
  ...props
}: Omit<React.ComponentProps<"svg">, "children" | "color"> & {
  format: string
  label?: string
  appearance?: FileFormatAppearance
  variant?: FileFormatVariant
  color?: FileFormatColor
  icon?: React.ReactElement
  showIcon?: boolean
  showLabel?: boolean
}) {
  const formatKey = format.toUpperCase()
  const colors = resolveColors(
    formatKey,
    appearance,
    variant,
    normalizeColor(color)
  )

  const text = (label ?? format).toUpperCase()

  const Glyph = FORMAT_ICONS[formatKey]
  const glyph = icon ?? (Glyph ? <Glyph /> : null)
  const glyphProps = {
    x: GLYPH.x,
    y: GLYPH.y,
    width: GLYPH.size,
    height: GLYPH.size,
    color: "var(--ff-line)",
  }

  return (
    <svg
      data-slot="file-format"
      role="img"
      aria-label={`${format} file`}
      viewBox={VIEW_BOX}
      preserveAspectRatio="xMidYMid meet"
      className={cn("inline-block size-12 shrink-0", className)}
      style={
        {
          "--ff-page": colors.page,
          "--ff-stroke": colors.stroke,
          "--ff-earmark": colors.earmark,
          "--ff-line": colors.line,
          "--ff-label": colors.label,
          ...style,
        } as React.CSSProperties
      }
      {...props}
    >
      <g transform={`translate(${ART_OFFSET_X} 0)`}>
        <path
          d={PAGE_PATH}
          fill="var(--ff-page)"
          stroke="var(--ff-stroke)"
          strokeWidth={2}
        />
        <path d={EARMARK_PATH} fill="var(--ff-earmark)" />
        {showIcon &&
          (glyph ? (
            React.cloneElement(glyph, glyphProps)
          ) : (
            <>
              <path d={LINE_SHORT_PATH} fill="var(--ff-line)" />
              <path d={LINE_WIDE_PATH} fill="var(--ff-line)" />
            </>
          ))}
        {showLabel && (
          <svg
            x={LABEL_BOX.x}
            y={LABEL_BOX.y}
            width={LABEL_BOX.width}
            height={LABEL_BOX.height}
            overflow="hidden"
          >
            <text
              x={LABEL.x - LABEL_BOX.x}
              y={LABEL.y - LABEL_BOX.y}
              textAnchor="middle"
              className="text-ui-control-xs font-bold"
              fill="var(--ff-label)"
            >
              {text}
            </text>
          </svg>
        )}
      </g>
    </svg>
  )
}

export { FileFormat }
export type { FileFormatAppearance, FileFormatColor, FileFormatVariant }
