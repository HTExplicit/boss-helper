import type { AlertProps } from '@nuxt/ui'
import type { Toast } from '@nuxt/ui/runtime/composables/useToast.js'

import bundledNetConf from '../../net-conf.json'

export interface NetConf {
  version: string
  version_description?: string
  notification: (NotificationAlert | NotificationNotification)[]
  store?: Record<string, [string, string, string]>
  price_info?: {
    signedKey: number
    account: number
    update_time: string
  }
  feedback: string
}

export interface NotificationAlert {
  key: string
  type: 'alert'
  data: AlertProps
}

export interface NotificationNotification {
  key: string
  type: 'notification'
  data: Partial<Toast> & {
    url?: string
    duration?: number
  }
}

export type NetConfFetch = (
  url: string,
  init: { signal: AbortSignal },
) => Promise<{ ok: boolean; status?: number; json(): Promise<unknown> }>

export const NET_CONF_URL =
  'https://testingcf.jsdelivr.net/gh/z1990700333/boss-helper@main/net-conf.json'
export const LOCAL_NET_CONF = bundledNetConf as unknown as NetConf

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function isNetConf(value: unknown): value is NetConf {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<NetConf>
  return (
    typeof candidate.version === 'string' &&
    Array.isArray(candidate.notification) &&
    typeof candidate.feedback === 'string'
  )
}

const defaultFetch: NetConfFetch = (url, init) => fetch(url, init)

export async function loadNetConf(
  request: NetConfFetch = defaultFetch,
  timeoutMs = 5_000,
): Promise<NetConf> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await request(NET_CONF_URL, { signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status ?? 'error'}`)
    const data = await response.json()
    if (!isNetConf(data)) throw new Error('远程配置格式无效')
    return clone(data)
  } catch {
    return clone(LOCAL_NET_CONF)
  } finally {
    clearTimeout(timer)
  }
}
