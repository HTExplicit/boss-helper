const values = new Map<string, unknown>()

export const counter = {
  async storageGet<T>(key: string, fallback?: T): Promise<T> {
    return (values.has(key) ? values.get(key) : fallback) as T
  },
  async storageSet(key: string, value: unknown): Promise<void> {
    values.set(key, structuredClone(value))
  },
  async storageRm(key: string): Promise<void> {
    values.delete(key)
  },
  async storageKeys(): Promise<string[]> {
    return [...values.keys()]
  },
}

export const ExtStorage = {
  getItem: (key: string) => counter.storageGet(key),
  setItem: (key: string, value: unknown) => counter.storageSet(key, value),
  removeItem: (key: string) => counter.storageRm(key),
}
