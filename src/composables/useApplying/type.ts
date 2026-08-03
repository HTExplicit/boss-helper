import type { JobData } from '@/composables/useHelper'

export const jobStatusList = [
  'pending',
  'wait',
  'running',
  'request',
  'ai',
  'success',
  'warn',
  'error',
] as const

export type JobStatus = (typeof jobStatusList)[number]

export interface WorkflowData<T, S> {
  jobData: JobData
  rawData: T
  state: Partial<S>
}

export interface TaskResult {
  isSkip?: boolean
  reason?: string
  status?: JobStatus
  msg?: string
  isCache?: boolean
}

class LazyValueNotInitializedError extends Error {
  constructor(taskId: string) {
    super(`${taskId}尚未初始化`)
  }
}

export function createLazyObject<T extends object>(taskId: string): T {
  let data: T | undefined
  let initialized = false

  return new Proxy({} as T, {
    get(_target, property, receiver) {
      if (property === '__isProxy') return true
      if (property === '__initialized') return initialized
      if (typeof property === 'symbol' || property.startsWith('__v_')) return undefined
      if (!initialized) throw new LazyValueNotInitializedError(taskId)
      return Reflect.get(data!, property, receiver)
    },
    set(_target, property, value) {
      data ??= {} as T
      data[property as keyof T] = value
      initialized = true
      return true
    },
    getOwnPropertyDescriptor(_target, property) {
      if (
        property === '__isProxy' ||
        property === '__initialized' ||
        (typeof property === 'string' && property.startsWith('__v_'))
      ) {
        return {
          configurable: true,
          enumerable: false,
          writable: false,
          value:
            property === '__isProxy'
              ? true
              : property === '__initialized'
                ? initialized
                : undefined,
        }
      }
      return initialized ? Reflect.getOwnPropertyDescriptor(data!, property) : undefined
    },
    ownKeys() {
      return initialized ? Reflect.ownKeys(data!) : []
    },
  })
}

export function isInitialized(value: unknown): boolean {
  if (value && typeof value === 'object' && Reflect.get(value, '__isProxy')) {
    return Boolean(Reflect.get(value, '__initialized'))
  }
  return true
}
