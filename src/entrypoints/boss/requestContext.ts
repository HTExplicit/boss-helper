const TRACE_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

export const BOSS_JOB_DETAIL_PATH = '/wapi/zpgeek/job/detail.json'
export const BOSS_REQUEST_BOOTSTRAP_TIMEOUT_MS = 8_000
export const BOSS_REQUEST_BOOTSTRAP_POLL_MS = 100

// Keep this byte-compatible with the BOSS SPA request interceptor.
function mixHash(value: number, firstMultiplier: number, secondMultiplier: number): number {
  let mixed = Math.abs(value)
  mixed = (firstMultiplier * mixed) >>> 0
  mixed = (mixed ^ (mixed >>> 16)) >>> 0
  mixed = (secondMultiplier * mixed) >>> 0
  return (mixed ^ (mixed >>> 13)) >>> 0
}

function traceChecksum(value: string): string {
  let forward = 0
  let reverse = 0
  let centered = 0
  const center = Math.floor(value.length / 2)

  for (let index = 0; index < value.length; index += 1) {
    forward = (forward << 5) - forward + value.charCodeAt(index)
    forward |= 0
  }
  for (let index = value.length - 1; index >= 0; index -= 1) {
    reverse = (reverse << 7) - reverse + value.charCodeAt(index) * (index + 1)
    reverse |= 0
  }
  for (let index = 0; index < value.length; index += 1) {
    centered = (centered << 3) - centered + value.charCodeAt(index) * (Math.abs(index - center) + 1)
    centered |= 0
  }

  const indexes = [
    mixHash(forward ^ reverse, 0x9e3779b1, 0x85ebca6b),
    mixHash(reverse ^ centered, 0xc2b2ae35, 0x9e3779b1),
    mixHash(centered ^ forward, 0x27d4eb2d, 0x85ebca6b),
  ]
  return indexes.map((index) => TRACE_ALPHABET[index % TRACE_ALPHABET.length]).join('')
}

export function createBossTraceId(now = Date.now(), random: () => number = Math.random): string {
  const timestamp = now.toString(16).toLowerCase().padStart(13, '0').slice(-13)
  let randomPart = ''
  for (let index = 0; index < 6; index += 1) {
    randomPart += TRACE_ALPHABET[Math.floor(random() * TRACE_ALPHABET.length)]
  }
  const value = timestamp + randomPart
  return `F-${value}${traceChecksum(value)}`
}

export function createBossRequestHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain, */*',
    'X-Requested-With': 'XMLHttpRequest',
    traceId: createBossTraceId(),
  }
  const pageToken = window._PAGE?.token?.split('|')[0]
  const zpToken = window.Cookie?.get('bst')
  if (pageToken) headers.token = pageToken
  if (zpToken) headers.zp_token = zpToken
  return headers
}

type BossPerformanceEntry = {
  name: string
  responseEnd: number
}

type BossPerformanceSource = {
  timeOrigin: number
  getEntriesByType: (type: string) => ArrayLike<BossPerformanceEntry>
}

type BossBootstrapDependencies = {
  isBossPage?: () => boolean
  latestCompletionAt?: () => number | null
  now?: () => number
  sleep?: (milliseconds: number) => Promise<void>
  timeoutMs?: number
  pollIntervalMs?: number
}

function currentPerformanceSource(): BossPerformanceSource | null {
  if (typeof performance === 'undefined') return null
  return performance as unknown as BossPerformanceSource
}

function isBossJobDetailResource(name: string): boolean {
  try {
    const url = new URL(name, 'https://www.zhipin.com')
    return url.hostname === 'www.zhipin.com' && url.pathname === BOSS_JOB_DETAIL_PATH
  } catch {
    return false
  }
}

export function getLatestBossJobDetailCompletionAt(
  source: BossPerformanceSource | null = currentPerformanceSource(),
): number | null {
  if (!source) return null

  let latest: number | null = null
  for (const entry of Array.from(source.getEntriesByType('resource'))) {
    if (!isBossJobDetailResource(entry.name) || entry.responseEnd <= 0) continue
    const completedAt = source.timeOrigin + entry.responseEnd
    latest = latest == null ? completedAt : Math.max(latest, completedAt)
  }
  return latest
}

export async function waitForBossRequestBootstrap(
  dependencies: BossBootstrapDependencies = {},
): Promise<number | null> {
  const isBossPage =
    dependencies.isBossPage ??
    (() =>
      typeof location !== 'undefined' &&
      location.hostname === 'www.zhipin.com' &&
      location.pathname.startsWith('/web/geek/job'))
  if (!isBossPage()) return null

  const latestCompletionAt =
    dependencies.latestCompletionAt ?? (() => getLatestBossJobDetailCompletionAt())
  const now = dependencies.now ?? Date.now
  const sleep =
    dependencies.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, milliseconds)
      }))
  const timeoutMs = Math.max(0, dependencies.timeoutMs ?? BOSS_REQUEST_BOOTSTRAP_TIMEOUT_MS)
  const pollIntervalMs = Math.max(1, dependencies.pollIntervalMs ?? BOSS_REQUEST_BOOTSTRAP_POLL_MS)
  const deadline = now() + timeoutMs

  while (true) {
    const completedAt = latestCompletionAt()
    if (completedAt != null) return completedAt

    const remaining = deadline - now()
    if (remaining <= 0) return null
    await sleep(Math.min(pollIntervalMs, remaining))
  }
}
