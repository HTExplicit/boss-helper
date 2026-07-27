import { describe, expect, it, vi } from 'vitest'

import {
  COMPANY_DEDUPE_V2_KEY,
  HR_DEDUPE_V2_KEY,
  DeliverySession,
  deliverJobOnce,
  restoreDeliverySession,
  type DeliverySessionSnapshot,
} from '@/domain/delivery'
import type { ScreeningSnapshot } from '@/domain/filtering'
import type { SettingsStorage } from '@/domain/settings'

function screening(jobKeys: string[]): ScreeningSnapshot {
  return {
    accountId: 'user-1',
    configRevision: 4,
    configFingerprint: 'config',
    jobFingerprint: 'jobs',
    stage: 'advanced',
    createdAt: 1,
    decisions: Object.fromEntries(jobKeys.map((key) => [key, []])),
    results: Object.fromEntries(jobKeys.map((key) => [key, 'pass'])),
    statistics: { pass: jobKeys.length, exclude: 0, error: 0 },
    configurationErrors: [],
  }
}

class MemoryStorage implements SettingsStorage {
  readonly data = new Map<string, unknown>()

  async get<T>(key: string): Promise<T | null> {
    return (this.data.get(key) as T | undefined) ?? null
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, structuredClone(value))
  }

  async remove(key: string): Promise<void> {
    this.data.delete(key)
  }
}

describe('DeliverySession', () => {
  it('requires confirmation and supports cancelling the countdown', () => {
    const session = DeliverySession.create(screening(['job-1']), 3)

    expect(session.snapshot.phase).toBe('ready')
    session.requestConfirmation()
    expect(session.snapshot.phase).toBe('confirming')
    session.confirm(2)
    expect(session.snapshot).toMatchObject({ phase: 'countdown', countdownRemaining: 2 })

    session.cancelCountdown()
    expect(session.snapshot.phase).toBe('ready')

    session.requestConfirmation()
    session.confirm(0)
    expect(session.snapshot.phase).toBe('delivering')
  })

  it('pauses after three consecutive ordinary failures and can continue', () => {
    const session = DeliverySession.create(screening(['job-1', 'job-2', 'job-3', 'job-4']), 3)
    session.requestConfirmation()
    session.confirm(0)

    session.recordFailure('ordinary', '网络错误 1')
    session.recordFailure('ordinary', '网络错误 2')
    session.recordFailure('ordinary', '网络错误 3')

    expect(session.snapshot).toMatchObject({
      phase: 'paused',
      currentIndex: 3,
      failureCount: 3,
      consecutiveFailures: 3,
    })
    expect(session.snapshot.currentJobKey).toBe('job-4')

    session.resume()
    expect(session.snapshot.phase).toBe('delivering')
  })

  it.each(['quota', 'rate-limit', 'unknown'] as const)('pauses immediately on %s', (kind) => {
    const session = DeliverySession.create(screening(['job-1', 'job-2']), 3)
    session.requestConfirmation()
    session.confirm(0)

    session.recordFailure(kind, `failure: ${kind}`)

    expect(session.snapshot).toMatchObject({ phase: 'paused', failureCount: 1 })
    expect(session.snapshot.pauseReason).toContain(kind)
  })

  it('completes with exact progress and a safe zero total ratio', () => {
    const empty = DeliverySession.create(screening([]), 3)
    expect(empty.snapshot).toMatchObject({ phase: 'completed', processedCount: 0, progress: 0 })

    const session = DeliverySession.create(screening(['job-1', 'job-2']), 3)
    session.requestConfirmation()
    session.confirm(0)
    session.recordSuccess()
    expect(session.snapshot).toMatchObject({ currentIndex: 1, processedCount: 1, progress: 50 })
    session.recordSuccess()
    expect(session.snapshot).toMatchObject({ phase: 'completed', processedCount: 2, progress: 100 })
  })

  it('caps the session to the remaining delivery allowance', () => {
    const session = DeliverySession.create(screening(['job-1', 'job-2', 'job-3']), 3, 2)

    expect(session.snapshot.jobKeys).toEqual(['job-1', 'job-2'])
    expect(session.snapshot.currentJobKey).toBe('job-1')
  })
})

describe('restoreDeliverySession', () => {
  it('always restores an unfinished session paused without automatic delivery', () => {
    const stored: DeliverySessionSnapshot = {
      sessionId: 'session-1',
      screeningFingerprint: 'config:jobs',
      phase: 'delivering',
      jobKeys: ['job-1', 'job-2'],
      currentIndex: 1,
      currentJobKey: 'job-2',
      successCount: 1,
      failureCount: 0,
      consecutiveFailures: 0,
      processedCount: 1,
      progress: 50,
      countdownRemaining: 0,
      pauseReason: null,
      error: null,
      createdAt: 1,
      updatedAt: 2,
    }

    const restored = restoreDeliverySession(stored)

    expect(restored.phase).toBe('paused')
    expect(restored.pauseReason).toBe('页面刷新后已暂停，请确认后继续')
    expect(restored.currentJobKey).toBe('job-2')

    const session = DeliverySession.restore(stored, 3)
    session.resume()
    expect(session.snapshot.phase).toBe('delivering')
  })
})

describe('deliverJobOnce', () => {
  it('writes brand and HR dedupe records only after explicit delivery success', async () => {
    const storage = new MemoryStorage()
    const post = vi.fn().mockResolvedValue({ code: 0 })

    await deliverJobOnce(
      { jobId: 'job-1', brandId: 'brand-1', bossId: 'boss-1' },
      'user-1',
      storage,
      post,
    )

    expect(post).toHaveBeenCalledTimes(1)
    expect(storage.data.get(COMPANY_DEDUPE_V2_KEY)).toEqual({ 'user-1': ['brand-1'] })
    expect(storage.data.get(HR_DEDUPE_V2_KEY)).toEqual({ 'user-1': ['boss-1'] })
  })

  it('does not retry or write dedupe records when the POST result is unknown', async () => {
    const storage = new MemoryStorage()
    const post = vi.fn().mockRejectedValue(new Error('response lost'))

    await expect(
      deliverJobOnce(
        { jobId: 'job-1', brandId: 'brand-1', bossId: 'boss-1' },
        'user-1',
        storage,
        post,
      ),
    ).rejects.toThrow('response lost')

    expect(post).toHaveBeenCalledTimes(1)
    expect(storage.data.has(COMPANY_DEDUPE_V2_KEY)).toBe(false)
    expect(storage.data.has(HR_DEDUPE_V2_KEY)).toBe(false)
  })
})
