import { selectedDeliveryJobKeys, type ScreeningSnapshot } from './filtering'
import type { SettingsStorage } from './settings'

export type DeliveryPhase =
  | 'idle'
  | 'screening'
  | 'ready'
  | 'confirming'
  | 'countdown'
  | 'delivering'
  | 'paused'
  | 'reviewing'
  | 'completed'
  | 'error'

export type DeliveryFailureKind = 'ordinary' | 'quota' | 'rate-limit' | 'unknown'

export interface DeliverySessionSnapshot {
  sessionId: string
  /** Optional for compatibility with V4 snapshots created before account binding was added. */
  accountId?: string
  screeningFingerprint: string
  phase: DeliveryPhase
  jobKeys: string[]
  currentIndex: number
  currentJobKey: string | null
  successCount: number
  failureCount: number
  consecutiveFailures: number
  processedCount: number
  progress: number
  countdownRemaining: number
  pauseReason: string | null
  error: string | null
  createdAt: number
  updatedAt: number
}

export const COMPANY_DEDUPE_V2_KEY = 'local:boss-helper:dedupe:company:v2'
export const HR_DEDUPE_V2_KEY = 'local:boss-helper:dedupe:hr:v2'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function id(): string {
  return `delivery-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function progress(processed: number, total: number): number {
  return total === 0 ? 0 : Number(((processed / total) * 100).toFixed(1))
}

export class DeliverySession {
  private constructor(
    public readonly snapshot: DeliverySessionSnapshot,
    private readonly maxConsecutiveFailures: number,
  ) {}

  static create(
    screening: ScreeningSnapshot,
    maxConsecutiveFailures: number,
    maxJobs = Number.POSITIVE_INFINITY,
  ): DeliverySession {
    const now = Date.now()
    const passingJobKeys = selectedDeliveryJobKeys(screening)
    const jobKeys = Number.isFinite(maxJobs)
      ? passingJobKeys.slice(0, Math.max(0, Math.trunc(maxJobs)))
      : passingJobKeys
    const invalid = screening.stage !== 'advanced' || screening.configurationErrors.length > 0
    const phase: DeliveryPhase = invalid ? 'error' : jobKeys.length === 0 ? 'completed' : 'ready'
    const snapshot: DeliverySessionSnapshot = {
      sessionId: id(),
      accountId: screening.accountId,
      screeningFingerprint: `${screening.configFingerprint}:${screening.jobFingerprint}`,
      phase,
      jobKeys,
      currentIndex: 0,
      currentJobKey: jobKeys[0] ?? null,
      successCount: 0,
      failureCount: 0,
      consecutiveFailures: 0,
      processedCount: 0,
      progress: 0,
      countdownRemaining: 0,
      pauseReason: null,
      error: invalid ? '筛选结果未完成或配置无效' : null,
      createdAt: now,
      updatedAt: now,
    }
    return new DeliverySession(snapshot, Math.max(1, maxConsecutiveFailures))
  }

  static restore(stored: DeliverySessionSnapshot, maxConsecutiveFailures: number): DeliverySession {
    return new DeliverySession(restoreDeliverySession(stored), Math.max(1, maxConsecutiveFailures))
  }

  continueWith(screening: ScreeningSnapshot, maxJobs = Number.POSITIVE_INFINITY): number {
    this.assertPhaseOneOf('completed', 'reviewing')
    if (this.snapshot.accountId && this.snapshot.accountId !== screening.accountId) {
      throw new Error('投递会话与筛选结果不属于同一账号')
    }
    this.snapshot.accountId = screening.accountId
    if (screening.stage !== 'advanced' || screening.configurationErrors.length > 0) {
      throw new Error('筛选结果未完成或配置无效')
    }

    const existing = new Set(this.snapshot.jobKeys)
    const passingJobKeys = selectedDeliveryJobKeys(screening).filter(
      (jobKey) => !existing.has(jobKey),
    )
    const additions = Number.isFinite(maxJobs)
      ? passingJobKeys.slice(0, Math.max(0, Math.trunc(maxJobs)))
      : passingJobKeys
    this.snapshot.jobKeys.push(...additions)
    this.update({
      screeningFingerprint: `${screening.configFingerprint}:${screening.jobFingerprint}`,
      phase: additions.length > 0 ? 'delivering' : 'completed',
      currentJobKey: this.snapshot.jobKeys[this.snapshot.currentIndex] ?? null,
      progress: progress(this.snapshot.processedCount, this.snapshot.jobKeys.length),
      error: null,
      pauseReason: null,
    })
    return additions.length
  }

  waitForReview(reason = '当前页面存在待复核岗位'): void {
    this.assertPhase('completed')
    this.update({ phase: 'reviewing', currentJobKey: null, pauseReason: reason, error: null })
  }

  requestConfirmation(): void {
    this.assertPhase('ready')
    this.update({ phase: 'confirming', error: null, pauseReason: null })
  }

  cancelConfirmation(): void {
    this.assertPhase('confirming')
    this.update({ phase: 'ready' })
  }

  confirm(countdownSeconds: number): void {
    this.assertPhase('confirming')
    const countdownRemaining = Math.max(0, Math.trunc(countdownSeconds))
    this.update({
      phase: countdownRemaining > 0 ? 'countdown' : 'delivering',
      countdownRemaining,
    })
  }

  tickCountdown(): void {
    this.assertPhase('countdown')
    const countdownRemaining = Math.max(0, this.snapshot.countdownRemaining - 1)
    this.update({
      countdownRemaining,
      phase: countdownRemaining === 0 ? 'delivering' : 'countdown',
    })
  }

  cancelCountdown(): void {
    this.assertPhase('countdown')
    this.update({ phase: 'ready', countdownRemaining: 0 })
  }

  pause(reason = '用户暂停'): void {
    if (this.snapshot.phase !== 'delivering' && this.snapshot.phase !== 'countdown') {
      throw new Error(`无法从 ${this.snapshot.phase} 暂停投递`)
    }
    this.update({ phase: 'paused', countdownRemaining: 0, pauseReason: reason })
  }

  resume(): void {
    this.assertPhase('paused')
    if (this.snapshot.currentIndex >= this.snapshot.jobKeys.length) {
      this.update({ phase: 'completed', currentJobKey: null })
      return
    }
    this.update({ phase: 'delivering', pauseReason: null, error: null })
  }

  recordSuccess(): void {
    this.assertPhase('delivering')
    this.snapshot.successCount += 1
    this.snapshot.consecutiveFailures = 0
    this.advance()
  }

  recordFailure(kind: DeliveryFailureKind, reason: string): void {
    this.assertPhase('delivering')
    this.snapshot.failureCount += 1
    this.snapshot.consecutiveFailures += 1
    this.advance(false)

    const shouldPause =
      kind !== 'ordinary' || this.snapshot.consecutiveFailures >= this.maxConsecutiveFailures
    if (shouldPause) {
      this.update({
        phase: 'paused',
        pauseReason: `${kind}: ${reason}`,
        error: kind === 'ordinary' ? null : reason,
      })
    }
  }

  terminate(reason = '用户终止'): void {
    this.update({ phase: 'completed', currentJobKey: null, pauseReason: reason })
  }

  private advance(markCompleted = true): void {
    this.snapshot.currentIndex += 1
    this.snapshot.processedCount = this.snapshot.successCount + this.snapshot.failureCount
    this.snapshot.progress = progress(this.snapshot.processedCount, this.snapshot.jobKeys.length)
    this.snapshot.currentJobKey = this.snapshot.jobKeys[this.snapshot.currentIndex] ?? null
    if (this.snapshot.currentIndex >= this.snapshot.jobKeys.length && markCompleted) {
      this.snapshot.phase = 'completed'
    } else if (this.snapshot.currentIndex >= this.snapshot.jobKeys.length) {
      this.snapshot.phase = 'completed'
    }
    this.snapshot.updatedAt = Date.now()
  }

  private assertPhase(expected: DeliveryPhase): void {
    if (this.snapshot.phase !== expected) {
      throw new Error(`投递阶段应为 ${expected}，当前为 ${this.snapshot.phase}`)
    }
  }

  private assertPhaseOneOf(...expected: DeliveryPhase[]): void {
    if (!expected.includes(this.snapshot.phase)) {
      throw new Error(`投递阶段应为 ${expected.join(' 或 ')}，当前为 ${this.snapshot.phase}`)
    }
  }

  private update(values: Partial<DeliverySessionSnapshot>): void {
    Object.assign(this.snapshot, values, { updatedAt: Date.now() })
  }
}

export function restoreDeliverySession(stored: DeliverySessionSnapshot): DeliverySessionSnapshot {
  const snapshot = clone(stored)
  snapshot.updatedAt = Date.now()
  snapshot.countdownRemaining = 0
  if (snapshot.phase === 'reviewing') {
    snapshot.currentJobKey = null
    return snapshot
  }
  if (snapshot.currentIndex < snapshot.jobKeys.length) {
    snapshot.phase = 'paused'
    snapshot.pauseReason = '页面刷新后已暂停，请确认后继续'
    snapshot.currentJobKey = snapshot.jobKeys[snapshot.currentIndex] ?? null
  } else {
    snapshot.phase = 'completed'
    snapshot.currentJobKey = null
  }
  return snapshot
}

export interface DeliverableJob {
  jobId: string
  brandId: string
  bossId: string
}

export class DeliveryResultUnknownError extends Error {}

async function appendDedupe(
  storage: SettingsStorage,
  key: string,
  accountId: string,
  value: string,
): Promise<void> {
  const records = (await storage.get<Record<string, string[]>>(key)) ?? {}
  const values = new Set(records[accountId] ?? [])
  values.add(value)
  await storage.set(key, { ...records, [accountId]: [...values] })
}

export async function deliverJobOnce<T extends { code?: number }>(
  job: DeliverableJob,
  accountId: string,
  storage: SettingsStorage,
  post: () => Promise<T>,
): Promise<T> {
  const response = await post()
  if (response?.code !== 0) {
    throw new DeliveryResultUnknownError('投递结果未明确成功，已暂停且不会自动重试')
  }

  await Promise.all([
    appendDedupe(storage, COMPANY_DEDUPE_V2_KEY, accountId, job.brandId),
    appendDedupe(storage, HR_DEDUPE_V2_KEY, accountId, job.bossId),
  ])
  return response
}
