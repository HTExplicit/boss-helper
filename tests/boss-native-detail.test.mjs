import { beforeEach, describe, expect, test } from 'bun:test'

Object.assign(globalThis, {
  document: {
    createElement: () => ({ contentWindow: { console }, style: {} }),
    head: { appendChild: () => undefined },
  },
  useToast: () => ({ add: () => undefined }),
  window: {
    Cookie: {
      get: () => '',
      set: () => undefined,
      clearcookie: () => undefined,
    },
  },
})

const { loadBossJobDetailThroughNativeView } = await import('../src/entrypoints/boss/nativeDetail')
const { bossRequestGate } = await import('../src/entrypoints/boss/riskControl')
const { RiskControlError } = await import('../src/composables/useApplying/deliverError')

beforeEach(() => {
  bossRequestGate.reset(0)
})

describe('BOSS native job detail bridge', () => {
  test('uses the page component request and validates its bound response', async () => {
    const job = { encryptJobId: 'job-1', lid: 'lid-1' }
    let loads = 0
    const view = {
      currentJob: {},
      jobDetail: {},
      seenJobIds: [],
      loadJobDetail: async () => {
        loads += 1
        view.jobDetail = { lid: 'lid-1', jobInfo: { encryptId: 'job-1' } }
      },
    }

    const detail = await loadBossJobDetailThroughNativeView(view, job)

    expect(loads).toBe(1)
    expect(view.currentJob).toBe(job)
    expect(view.seenJobIds).toEqual(['job-1'])
    expect(detail.jobInfo.encryptId).toBe('job-1')
  })

  test('latches an empty or mismatched native response', async () => {
    let loads = 0
    const createView = () => ({
      currentJob: {},
      jobDetail: {},
      seenJobIds: [],
      loadJobDetail: async () => {
        loads += 1
      },
    })

    await expect(
      loadBossJobDetailThroughNativeView(createView(), {
        encryptJobId: 'job-1',
        lid: 'lid-1',
      }),
    ).rejects.toBeInstanceOf(RiskControlError)
    await expect(
      loadBossJobDetailThroughNativeView(createView(), {
        encryptJobId: 'job-2',
        lid: 'lid-2',
      }),
    ).rejects.toBeInstanceOf(RiskControlError)
    expect(loads).toBe(1)
  })
})
