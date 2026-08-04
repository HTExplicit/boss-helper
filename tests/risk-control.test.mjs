import { describe, expect, test } from 'bun:test'

Object.assign(globalThis, {
  document: {
    createElement: () => ({ contentWindow: { console }, style: {} }),
    head: { appendChild: () => undefined },
  },
  useToast: () => ({ add: () => undefined }),
  window: {},
})

const { BossRequestGate, getEffectiveDeliveryLimit } =
  await import('../src/entrypoints/boss/riskControl')
const { recordConfirmedDelivery } = await import('../src/composables/useApplying/safety')

describe('BOSS request safety gate', () => {
  test('serializes requests with a minimum interval after the prior response settles', async () => {
    let now = 1_000
    const sleeps = []
    const starts = []
    const gate = new BossRequestGate(3_000, {
      now: () => now,
      sleep: async (milliseconds) => {
        sleeps.push(milliseconds)
        now += milliseconds
      },
    })

    await gate.run(async () => {
      starts.push(now)
      now += 500
    })
    await gate.run(async () => void starts.push(now))

    expect(starts).toEqual([1_000, 4_500])
    expect(sleeps).toEqual([3_000])
  })

  test('waits after the latest native page detail request', async () => {
    let now = 10_000
    const sleeps = []
    const gate = new BossRequestGate(3_000, {
      now: () => now,
      sleep: async (milliseconds) => {
        sleeps.push(milliseconds)
        now += milliseconds
      },
      lastExternalActivityAt: () => 9_000,
    })

    const startedAt = await gate.run(async () => now)

    expect(startedAt).toBe(12_000)
    expect(sleeps).toEqual([2_000])
  })

  test('runs the native page bootstrap only once', async () => {
    let bootstraps = 0
    const gate = new BossRequestGate(0, {
      now: () => 1_000,
      sleep: async () => undefined,
      bootstrap: async () => {
        bootstraps += 1
      },
    })

    await gate.run(async () => undefined)
    await gate.run(async () => undefined)

    expect(bootstraps).toBe(1)
  })

  test('uses the lower configured limit and a hard safety ceiling', () => {
    expect(getEffectiveDeliveryLimit(20)).toBe(20)
    expect(getEffectiveDeliveryLimit(120)).toBe(120)
    expect(getEffectiveDeliveryLimit(150)).toBe(150)
    expect(getEffectiveDeliveryLimit(155)).toBe(150)
    expect(getEffectiveDeliveryLimit(Number.NaN)).toBe(150)
  })

  test('records a delivery immediately after the platform confirms it', () => {
    const statistics = { success: 4 }
    recordConfirmedDelivery(statistics)
    expect(statistics.success).toBe(5)
  })
})
