import { describe, expect, it, vi } from 'vitest'

const storage = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
}))

vi.mock('@/message', () => ({
  counter: {
    storageGet: storage.get,
    storageSet: storage.set,
  },
}))

vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn() },
}))

describe('useStatistics', () => {
  it('shares one store and restores persisted daily delivery counts', async () => {
    storage.get.mockImplementation(async (key: string, fallback: unknown) => {
      if (key === 'local:web-geek-job-Today') {
        return {
          date: new Date().toISOString().slice(0, 10),
          success: 17,
          total: 20,
          repeat: 0,
          activityFilter: 0,
          tasks: {},
        }
      }
      return fallback
    })
    const { useStatistics } = await import('@/composables/useStatistics')
    const first = useStatistics()
    const second = useStatistics()

    expect(second).toBe(first)
    await first.updateStatistics()
    expect(second.todayData.success).toBe(17)
    expect(second.todayData.total).toBe(20)
  })
})
