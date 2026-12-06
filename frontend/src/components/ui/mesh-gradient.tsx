import * as React from "react"
import {
  MeshGradient as MeshGradientPrimitive,
  type MeshGradientParams,
  type MeshGradientProps as MeshGradientPrimitiveProps,
} from "@paper-design/shaders-react"
import { animate, AnimatePresence, motion } from "motion/react"

import { cn } from "@/lib/utils"

type MeshGradientStep = Required<
  Pick<
    MeshGradientParams,
    | "distortion"
    | "swirl"
    | "grainMixer"
    | "grainOverlay"
    | "speed"
    | "scale"
    | "rotation"
    | "offsetX"
    | "offsetY"
  >
>

const DEFAULT_COLORS = ["#fafafa", "#18181b", "#fafafa", "#18181b"]

const DEFAULT_STEPS: MeshGradientStep[] = [
  {
    distortion: 0.3,
    swirl: 0.1,
    grainMixer: 0.16,
    grainOverlay: 0.15,
    speed: 0.45,
    scale: 1.0,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
  },
  {
    distortion: 0.5,
    swirl: 0.3,
    grainMixer: 0.1,
    grainOverlay: 0.1,
    speed: 0.55,
    scale: 1.2,
    rotation: 15,
    offsetX: 0.1,
    offsetY: -0.05,
  },
  {
    distortion: 0.4,
    swirl: 0.8,
    grainMixer: 0.2,
    grainOverlay: 0.1,
    speed: 0.38,
    scale: 0.9,
    rotation: -10,
    offsetX: -0.15,
    offsetY: 0.1,
  },
  {
    distortion: 0.9,
    swirl: 0.5,
    grainMixer: 0.12,
    grainOverlay: 0.2,
    speed: 0.65,
    scale: 1.4,
    rotation: 25,
    offsetX: 0.05,
    offsetY: -0.1,
  },
  {
    distortion: 0.25,
    swirl: 0.2,
    grainMixer: 0.6,
    grainOverlay: 0.5,
    speed: 0.5,
    scale: 1.1,
    rotation: -5,
    offsetX: -0.05,
    offsetY: 0.05,
  },
  {
    distortion: 0.6,
    swirl: 0.9,
    grainMixer: 0.08,
    grainOverlay: 0.05,
    speed: 0.3,
    scale: 0.8,
    rotation: 35,
    offsetX: 0.12,
    offsetY: 0.08,
  },
  {
    distortion: 0.15,
    swirl: 0.05,
    grainMixer: 0.5,
    grainOverlay: 0.4,
    speed: 0.6,
    scale: 1.3,
    rotation: -20,
    offsetX: -0.1,
    offsetY: -0.08,
  },
]

const MeshGradientContext = React.createContext<{ messageIndex: number }>({
  messageIndex: 0,
})

function useMeshGradientCycler(
  steps: MeshGradientStep[] = DEFAULT_STEPS,
  interval: number = 4000
) {
  const [stepIndex, setStepIndex] = React.useState(0)
  const [config, setConfig] = React.useState<MeshGradientStep>(steps[0])
  const animationRef = React.useRef<ReturnType<typeof animate> | null>(null)
  const [messageIndex, setMessageIndex] = React.useState(0)

  const goToStep = React.useCallback(
    (n: number) => {
      if (n === stepIndex) return
      animationRef.current?.stop()

      const from = { ...config }
      const to = steps[n]

      animationRef.current = animate(from, to, {
        duration: 0.6,
        ease: "easeOut",
        onUpdate: () => setConfig({ ...from }),
      })

      setStepIndex(n)
      setMessageIndex((i) => i + 1)
    },
    [stepIndex, config, steps]
  )

  React.useEffect(() => {
    const id = setTimeout(() => {
      goToStep((stepIndex + 1) % steps.length)
    }, interval)
    return () => clearTimeout(id)
  }, [stepIndex, goToStep, steps.length, interval])

  React.useEffect(() => () => animationRef.current?.stop(), [])

  return { config, stepIndex, messageIndex, goToStep }
}

function MeshGradientRoot({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="mesh-gradient"
      className={cn(
        "rounded-component-4xl relative overflow-hidden",
        className
      )}
      {...props}
    />
  )
}

type MeshGradientProps = Partial<
  Omit<MeshGradientPrimitiveProps, "width" | "height">
> & {
  steps?: MeshGradientStep[]
  interval?: number
  children?: React.ReactNode
}

function MeshGradient({
  className,
  children,
  colors = DEFAULT_COLORS,
  steps = DEFAULT_STEPS,
  interval = 4000,
  ...shaderProps
}: MeshGradientProps) {
  const { config, messageIndex } = useMeshGradientCycler(steps, interval)

  return (
    <MeshGradientContext.Provider value={{ messageIndex }}>
      <MeshGradientRoot className={className}>
        <MeshGradientPrimitive
          width="100%"
          height="100%"
          colors={colors}
          {...config}
          {...shaderProps}
        />
        {children}
      </MeshGradientRoot>
    </MeshGradientContext.Provider>
  )
}

function MeshGradientMessages({
  children,
  className,
}: {
  children?: React.ReactNode
  className?: string
}) {
  const { messageIndex } = React.useContext(MeshGradientContext)
  const items = React.Children.toArray(children)
  if (items.length === 0) return null
  const active = items[messageIndex % items.length]

  return (
    <span data-slot="mesh-gradient-messages" className={className}>
      <AnimatePresence mode="wait">
        {React.isValidElement(active)
          ? React.cloneElement(active, {
              key: messageIndex,
            } as React.Attributes)
          : active}
      </AnimatePresence>
    </span>
  )
}

function MeshGradientMessage({
  children,
  className,
}: {
  children?: React.ReactNode
  className?: string
}) {
  return (
    <motion.span
      data-slot="mesh-gradient-message"
      initial={{ opacity: 0, filter: "blur(8px)" }}
      animate={{ opacity: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, filter: "blur(8px)" }}
      transition={{ duration: 0.45, ease: "easeInOut" }}
      style={{
        textShadow: "0 1px 4px rgba(0,0,0,0.3), 0 4px 12px rgba(0,0,0,0.2)",
      }}
      className={cn(
        "text-paragraph-lg absolute right-5 bottom-4 pb-1 font-medium text-white select-none",
        className
      )}
    >
      {children}
    </motion.span>
  )
}

export {
  MeshGradient,
  MeshGradientMessage,
  MeshGradientMessages,
  MeshGradientRoot,
  useMeshGradientCycler,
}

export type { MeshGradientStep, MeshGradientProps }
