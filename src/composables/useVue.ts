import type { Ref } from 'vue'
import { ref, toValue } from 'vue'

const rootVue = ref<unknown>()

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('操作已取消', 'AbortError')
}

function waitForValue<T>(
  read: () => T | null | undefined,
  errorMessage: string,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) return Promise.reject(abortError(signal))
  const immediate = read()
  if (immediate != null) return Promise.resolve(immediate)

  return new Promise<T>((resolve, reject) => {
    let settled = false
    const finish = (value: T | Error): void => {
      if (settled) return
      settled = true
      clearInterval(interval)
      clearTimeout(timeout)
      signal?.removeEventListener('abort', onAbort)
      if (value instanceof Error) reject(value)
      else resolve(value)
    }
    const onAbort = (): void => finish(abortError(signal!))
    const interval = setInterval(() => {
      const value = read()
      if (value != null) finish(value)
    }, 100)
    const timeout = setTimeout(() => finish(new Error(errorMessage)), 20_000)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export async function getRootVue(signal?: AbortSignal): Promise<any> {
  if (rootVue.value !== undefined) return rootVue.value
  rootVue.value = await waitForValue(
    () => document.querySelector<HTMLElement & { __vue__?: unknown }>('#wrap')?.__vue__,
    '未找到 Vue 根组件',
    signal,
  )
  return rootVue.value
}

function findPropertyDescriptor(
  target: object,
  key: PropertyKey,
): { owner: object; descriptor: PropertyDescriptor } | null {
  let owner: object | null = target
  while (owner) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, key)
    if (descriptor) return { owner, descriptor }
    owner = Object.getPrototypeOf(owner) as object | null
  }
  return null
}

export function useHookVueData<T = unknown>(
  selectors: string,
  key: string,
  data: Ref<T>,
  update?: (value: T) => void,
) {
  return async (signal?: AbortSignal): Promise<() => void> => {
    const jobVue = await waitForValue<any>(
      () => document.querySelector<HTMLElement & { __vue__?: unknown }>(selectors)?.__vue__,
      `未找到页面数据源：${key}`,
      signal,
    )
    if (signal?.aborted) throw abortError(signal)
    const found = findPropertyDescriptor(jobVue, key)
    const originalOwnDescriptor = Object.getOwnPropertyDescriptor(jobVue, key)
    const descriptor = found?.descriptor
    let localValue = jobVue[key] as T
    let dataPropertyWritten = false

    const read = function (this: unknown): T {
      if (descriptor?.get) return descriptor.get.call(this) as T
      return localValue
    }
    const write = function (this: unknown, value: T): void {
      if (descriptor?.set) descriptor.set.call(this, value)
      else if (!descriptor || descriptor.writable !== false) {
        localValue = value
        dataPropertyWritten = true
      }
      const current = descriptor?.get ? (descriptor.get.call(this) as T) : localValue
      data.value = current
      update?.(toValue(current))
    }

    Object.defineProperty(jobVue, key, {
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
      get: read,
      set: write,
    })
    data.value = localValue
    update?.(toValue(localValue))

    let disposed = false
    const cleanup = (): void => {
      if (disposed) return
      disposed = true
      signal?.removeEventListener('abort', cleanup)
      const current = Object.getOwnPropertyDescriptor(jobVue, key)
      if (current?.get !== read || current?.set !== write) return
      if (originalOwnDescriptor) {
        const restored =
          'value' in originalOwnDescriptor
            ? { ...originalOwnDescriptor, value: read.call(jobVue) }
            : originalOwnDescriptor
        Object.defineProperty(jobVue, key, restored)
      } else if (dataPropertyWritten) {
        Object.defineProperty(jobVue, key, {
          configurable: true,
          enumerable: true,
          writable: true,
          value: localValue,
        })
      } else {
        delete jobVue[key]
      }
    }
    signal?.addEventListener('abort', cleanup, { once: true })
    return cleanup
  }
}

export function useHookVueFn(selectors: string, key: string | string[]) {
  return async (signal?: AbortSignal): Promise<(...args: any[]) => any> => {
    const jobVue = await waitForValue<any>(
      () => document.querySelector<HTMLElement & { __vue__?: unknown }>(selectors)?.__vue__,
      `未找到页面操作：${Array.isArray(key) ? key.join('/') : key}`,
      signal,
    )
    if (signal?.aborted) throw abortError(signal)
    const keys = Array.isArray(key) ? key : [key]
    for (const candidate of keys) {
      if (typeof jobVue[candidate] === 'function') return jobVue[candidate].bind(jobVue)
    }
    throw new Error(`页面操作不可用：${keys.join('/')}`)
  }
}
