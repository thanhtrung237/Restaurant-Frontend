export function readPersistedState<T>(key: string): { state: Partial<T>; version: number } | null {
  try {
    const snapshot = JSON.parse(localStorage.getItem(key) ?? "null")
    return snapshot?.state && typeof snapshot.state === "object" ? snapshot : null
  } catch {
    return null
  }
}

export function writePersistedState<T>(key: string, version: number, state: T) {
  try {
    localStorage.setItem(key, JSON.stringify({ state, version }))
  } catch {
    // The current session can still be used when browser storage is unavailable.
  }
}
