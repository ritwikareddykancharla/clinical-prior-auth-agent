import * as React from "react"

/** Generic preview-only signal, for a block that wants to demo more than one
 *  look (e.g. guest vs. signed-in) without a real prop for it. Reads
 *  `?<key>=` once on mount, then listens for
 *  `{ type: "createui:set-preview-state", key, value }` — origin-checked,
 *  and only while actually embedded in an iframe. Outside a preview iframe
 *  (a real app) this never fires, so the block just stays on `defaultValue`.
 *
 *  `key` scopes the message to this call: a page can hold more than one
 *  `usePreviewState` (or more than one previewable block) without them
 *  answering each other's messages. */
export function usePreviewState<T extends string>(
  key: string,
  defaultValue: T
): T {
  const [value, setValue] = React.useState<T>(defaultValue)

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const initial = params.get(key)
    if (initial) setValue(initial as T)
  }, [key])

  React.useEffect(() => {
    if (window.parent === window) return
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.type !== "createui:set-preview-state") return
      if (event.data.key !== key) return
      setValue(event.data.value as T)
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [key])

  return value
}
