const TRACE_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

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
    'X-Requested-With': 'XMLHttpRequest',
    traceId: createBossTraceId(),
  }
  const pageToken = window._PAGE?.token?.split('|')[0]
  const zpToken = window.Cookie?.get('bst')
  if (pageToken) headers.token = pageToken
  if (zpToken) headers.zp_token = zpToken
  return headers
}
