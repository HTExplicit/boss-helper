import { RiskControlError } from '@/composables/useApplying/deliverError'

const GATEWAY_COOKIE_NAMES = {
  seed: '__zp_sseed__',
  scriptName: '__zp_sname__',
  timestamp: '__zp_sts__',
  token: '__zp_stoken__',
} as const

const GATEWAY_TOKEN_EXPIRES = 3_840
const GATEWAY_SCRIPT_TIMEOUT_MS = 5_000
const NON_REFRESHABLE_RESPONSE_CODES = new Set([31, 32, 35, 36, 37, 5002, 5003, 5004])

type GatewayStrategy = new () => {
  z: (seed: string, timestamp: number) => string
}

type GatewayCookieApi = {
  get: (key: string) => string | undefined
  set: (key: string, value: string, expires: number, domain: string, path: string) => void
  clearcookie: (key: string, path: string, domain: string) => void
}

export type GatewayTokenDependencies = {
  cookies: GatewayCookieApi
  domain: string
  loadStrategy: (scriptName: string) => Promise<GatewayStrategy>
  timezoneOffset: () => number
}

function loadGatewayStrategy(scriptName: string): Promise<GatewayStrategy> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.name = 'zhipinFrame'
    frame.src = 'about:blank'
    frame.style.cssText =
      'height:0;width:0;margin:0;padding:0;border:0;position:fixed;z-index:-100;display:none'
    ;(document.body || document.documentElement).appendChild(frame)

    const frameDocument = frame.contentDocument
    if (!frameDocument) {
      frame.remove()
      reject(new Error('无法创建 BOSS 安全脚本上下文'))
      return
    }

    const script = frameDocument.createElement('script')
    const timeout = setTimeout(() => {
      frame.remove()
      reject(new Error('BOSS 安全脚本加载超时'))
    }, GATEWAY_SCRIPT_TIMEOUT_MS)
    const finish = () => {
      clearTimeout(timeout)
      script.onload = null
      script.onerror = null
    }

    script.charset = 'UTF-8'
    script.src = `${location.origin}/web/common/security-js/${scriptName}.js`
    script.onload = () => {
      const strategy = frame.contentWindow?.ABC as GatewayStrategy | undefined
      finish()
      frame.remove()
      if (typeof strategy !== 'function') {
        reject(new Error('BOSS 安全脚本未导出 ABC'))
        return
      }
      resolve(strategy)
    }
    script.onerror = () => {
      finish()
      frame.remove()
      reject(new Error('BOSS 安全脚本加载失败'))
    }
    ;(frameDocument.body || frameDocument.documentElement).appendChild(script)
  })
}

function defaultDependencies(): GatewayTokenDependencies {
  const hostname = typeof location === 'undefined' ? 'www.zhipin.com' : location.hostname
  return {
    cookies: window.Cookie,
    domain: `.${hostname.split('.').slice(-2).join('.')}`,
    loadStrategy: loadGatewayStrategy,
    timezoneOffset: () => new Date().getTimezoneOffset(),
  }
}

function gatewayError(message: string, options?: ErrorOptions): RiskControlError {
  return new RiskControlError(`${message}，已停止本页后续自动请求`, options)
}

async function refreshWithDependencies(dependencies: GatewayTokenDependencies): Promise<boolean> {
  const seed = dependencies.cookies.get(GATEWAY_COOKIE_NAMES.seed)
  const scriptName = dependencies.cookies.get(GATEWAY_COOKIE_NAMES.scriptName)
  const timestamp = dependencies.cookies.get(GATEWAY_COOKIE_NAMES.timestamp)
  const values = [seed, scriptName, timestamp]
  const presentCount = values.filter(Boolean).length

  if (presentCount === 0) return false
  if (presentCount !== values.length) {
    throw gatewayError('BOSS 安全令牌参数不完整')
  }
  if (!/^[0-9A-Za-z._-]+$/.test(scriptName!)) {
    throw gatewayError('BOSS 安全脚本名称无效')
  }

  try {
    const strategy = await dependencies.loadStrategy(scriptName!)
    const adjustedTimestamp =
      Number.parseInt(timestamp!, 10) + (480 + dependencies.timezoneOffset()) * 60_000
    if (!Number.isFinite(adjustedTimestamp)) {
      throw new Error('BOSS 安全令牌时间戳无效')
    }
    const token = new strategy().z(seed!, adjustedTimestamp)
    if (!token) throw new Error('BOSS 安全脚本未生成令牌')
    dependencies.cookies.set(
      GATEWAY_COOKIE_NAMES.token,
      token,
      GATEWAY_TOKEN_EXPIRES,
      dependencies.domain,
      '/',
    )
    return true
  } catch (error) {
    if (error instanceof RiskControlError) throw error
    throw gatewayError('BOSS 安全令牌刷新失败', { cause: error })
  } finally {
    dependencies.cookies.clearcookie(GATEWAY_COOKIE_NAMES.seed, '/', dependencies.domain)
    dependencies.cookies.clearcookie(GATEWAY_COOKIE_NAMES.scriptName, '/', dependencies.domain)
    dependencies.cookies.clearcookie(GATEWAY_COOKIE_NAMES.timestamp, '/', dependencies.domain)
  }
}

let refreshPromise: Promise<boolean> | null = null

export function refreshBossGatewayToken(dependencies?: GatewayTokenDependencies): Promise<boolean> {
  if (dependencies) return refreshWithDependencies(dependencies)
  refreshPromise ??= refreshWithDependencies(defaultDependencies()).finally(() => {
    refreshPromise = null
  })
  return refreshPromise
}

export function shouldRefreshBossGatewayToken(responseCode: unknown): boolean {
  return !NON_REFRESHABLE_RESPONSE_CODES.has(Number(responseCode))
}
