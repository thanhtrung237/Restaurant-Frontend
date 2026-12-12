import { useSyncExternalStore } from "react"

const desktopQuery = "(min-width: 1024px)"

function subscribe(callback: () => void) {
  const media = window.matchMedia(desktopQuery)
  media.addEventListener("change", callback)
  return () => media.removeEventListener("change", callback)
}

export function useFloorWorkspace() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  )
}
