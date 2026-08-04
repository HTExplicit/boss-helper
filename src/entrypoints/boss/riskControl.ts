import { RiskControlError } from '@/composables/useApplying/deliverError'

import { refreshBossGatewayToken, shouldRefreshBossGatewayToken } from './gatewayToken'
import { getLatestBossJobDetailCompletionAt, waitForBossRequestBootstrap } from './requestContext'
export {
  getEffectiveDeliveryLimit,
  MAX_SAFE_DAILY_DELIVERIES,
} from '@/composables/useApplying/safety'

export const MINIMUM_BOSS_REQUEST_INTERVAL_MS = 3_000

const RISK_CONTROL_TEXT = [
  '操作过于频繁',
  '访问过于频繁',
  '请求过于频繁',
  '账号异常',
  '访问异常',
  '操作异常',
  '环境异常',
  '环境存在异常',
  '网络环境存在风险',
  '安全验证',
  '请完成验证',
  '行为验证',
  '风控',
  '稍后再试',
]

const RISK_CONTROL_URL = ['captcha', 'verify', 'security-check', 'safe-check', 'zpantispam']

type GateDependencies = {
  now: () => number
  sleep: (milliseconds: number) => Promise<void>
  bootstrap?: () => Promise<unknown>
  lastExternalActivityAt?: () => number | null
}

const defaultGateDependencies: GateDependencies = {
  now: Date.now,
  sleep: (milliseconds) =>
    new Promise((resolve) => {
      setTimeout(resolve, milliseconds)
    }),
  bootstrap: waitForBossRequestBootstrap,
  lastExternalActivityAt: getLatestBossJobDetailCompletionAt,
}

export class BossRequestGate {
  private queue: Promise<void> = Promise.resolve()
  private bootstrapPromise: Promise<void> | null = null
  private lastSettledAt: number | null = null
  private blocked: RiskControlError | null = null

  constructor(
    private minimumIntervalMs = MINIMUM_BOSS_REQUEST_INTERVAL_MS,
    private readonly dependencies: GateDependencies = defaultGateDependencies,
  ) {}

  private async ensureBootstrap(): Promise<void> {
    if (!this.dependencies.bootstrap) return
    this.bootstrapPromise ??= Promise.resolve(this.dependencies.bootstrap()).then(() => undefined)
    await this.bootstrapPromise
  }

  async run<T>(request: () => Promise<T>): Promise<T> {
    const execute = async () => {
      if (this.blocked) throw this.blocked
      await this.ensureBootstrap()
      if (this.blocked) throw this.blocked

      const lastActivityAt = Math.max(
        this.lastSettledAt ?? 0,
        this.dependencies.lastExternalActivityAt?.() ?? 0,
      )
      if (lastActivityAt > 0) {
        const remaining = lastActivityAt + this.minimumIntervalMs - this.dependencies.now()
        if (remaining > 0) await this.dependencies.sleep(remaining)
      }

      if (this.blocked) throw this.blocked
      try {
        return await request()
      } finally {
        this.lastSettledAt = this.dependencies.now()
      }
    }

    const result = this.queue.then(execute, execute)
    this.queue = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  trip(error: RiskControlError): void {
    this.blocked ??= error
  }

  reset(minimumIntervalMs = MINIMUM_BOSS_REQUEST_INTERVAL_MS): void {
    this.minimumIntervalMs = Math.max(0, minimumIntervalMs)
    this.bootstrapPromise = null
    this.lastSettledAt = null
    this.blocked = null
    this.queue = Promise.resolve()
  }
}

export const bossRequestGate = new BossRequestGate()

function containsRiskControlSignal(value: unknown): boolean {
  const text =
    typeof value === 'string' ? value : value == null ? '' : (JSON.stringify(value) ?? '')
  return RISK_CONTROL_TEXT.some((signal) => text.includes(signal))
}

function riskControlError(message: string, options?: ErrorOptions): RiskControlError {
  return new RiskControlError(`${message}，已停止本页后续自动请求`, options)
}

async function parseResponseBody(response: Response): Promise<unknown> {
  if (typeof response.text === 'function') {
    const text = await response.text()
    if (containsRiskControlSignal(text)) throw riskControlError('检测到平台风控提示')
    try {
      return JSON.parse(text)
    } catch (error) {
      throw riskControlError('BOSS 接口返回了非 JSON 内容', { cause: error })
    }
  }
  return response.json()
}

export async function requestBossJson<T>(request: () => Promise<Response>): Promise<T> {
  return bossRequestGate.run(async () => {
    try {
      await refreshBossGatewayToken()
      const response = await request()
      const status = Number(response.status ?? 200)
      const responseUrl = String(response.url ?? '').toLowerCase()
      if (status === 403 || status === 429) {
        throw riskControlError(`BOSS 接口返回 HTTP ${status}`)
      }
      if (responseUrl && RISK_CONTROL_URL.some((signal) => responseUrl.includes(signal))) {
        throw riskControlError('BOSS 请求被转到验证页面')
      }
      if (response.ok === false) {
        throw riskControlError(`BOSS 接口返回 HTTP ${status}`)
      }

      const data = await parseResponseBody(response)
      const message = (data as { message?: unknown } | null)?.message
      if (containsRiskControlSignal(message)) {
        throw riskControlError(`BOSS 接口提示：${String(message)}`)
      }
      const code = (data as { code?: unknown } | null)?.code
      if (shouldRefreshBossGatewayToken(code)) {
        await refreshBossGatewayToken()
      }
      return data as T
    } catch (error) {
      if (error instanceof RiskControlError) bossRequestGate.trip(error)
      throw error
    }
  })
}
