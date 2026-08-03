import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createLazyObject } from '@/composables/useApplying/type'

const getJobDetailMock = vi.hoisted(() => vi.fn())

vi.mock('#imports', () => ({ defineUnlistedScript: (setup: unknown) => setup }))
vi.mock('@/composables/useHelper', () => ({ HelperContext: class {} }))
vi.mock('@/composables/useSettings', () => ({ useSettings: vi.fn() }))
vi.mock('@/entrypoints/boss/chat', () => ({ GeekChatClientManager: class {} }))
vi.mock('@/entrypoints/boss/requests', () => ({
  getBossData: vi.fn(),
  getJobDetail: getJobDetailMock,
  sendPublishReq: vi.fn(),
  uploadImage: vi.fn(),
}))
vi.mock('@/index', () => ({ run: vi.fn() }))
vi.mock('@/message', () => ({ counter: {} }))
vi.mock('@/services/advancedScreening', () => ({
  evaluateAiScreening: vi.fn(),
  evaluateMapScreening: vi.fn(),
  generateAiGreeting: vi.fn(),
}))

let BossHelperCtx: (typeof import('@/entrypoints/boss'))['BossHelperCtx']

beforeAll(async () => {
  BossHelperCtx = (await import('@/entrypoints/boss')).BossHelperCtx
})

beforeEach(() => {
  getJobDetailMock.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

function createJob(key = 'boss::job-1', lid = 'lid-1') {
  const rawData = {
    jobitem: { lid, securityId: `security-${lid}` },
    detail: createLazyObject<Record<string, unknown>>('detail'),
    boss: createLazyObject<Record<string, unknown>>('boss'),
  }
  const jobData = {
    key,
    activeTime: null,
    jobDescription: '',
    address: '',
    addressCoords: undefined,
    boss: { title: '招聘者' },
    brand: { name: '示例公司' },
  }
  return { rawData, jobData, workflow: { jobData, rawData, state: {} } }
}

function createContext() {
  const ctx = Object.create(BossHelperCtx.prototype) as any
  const job = createJob()
  ctx.sourceGeneration = 1
  ctx.sourceCleanups = []
  ctx.sourceController = new AbortController()
  ctx.detailLoads = new Map()
  ctx.detailRequestQueue = Promise.resolve()
  ctx.lastDetailRequestStartedAt = 0
  ctx.jobMaps = new Map([['boss::job-1', job.workflow]])
  return { ctx, jobData: job.jobData }
}

function jobDetail(lid = 'lid-1') {
  return {
    lid,
    brandComInfo: {
      activeTime: 123,
      labels: ['双休'],
      introduce: '公司介绍',
      stageName: 'B轮',
    },
    bossInfo: {
      activeTimeDesc: '刚刚活跃',
      bossOnline: true,
      certificated: true,
      avatarStickerUrl: '',
    },
    jobInfo: {
      postDescription: '岗位详情',
      locationName: '上海',
      address: '张江',
      longitude: 121.5,
      latitude: 31.2,
    },
  }
}

describe('Boss job detail lifecycle', () => {
  it('reads details through the background API and reuses one in-flight request', async () => {
    const { ctx, jobData } = createContext()
    getJobDetailMock.mockResolvedValue(jobDetail())

    const first = ctx.onJobCardClick('boss::job-1')
    const second = ctx.onJobCardClick('boss::job-1')
    await Promise.all([first, second])

    expect(getJobDetailMock).toHaveBeenCalledOnce()
    expect(getJobDetailMock).toHaveBeenCalledWith(
      { securityId: 'security-lid-1', lid: 'lid-1' },
      expect.any(AbortSignal),
    )
    expect(ctx.detailLoads.size).toBe(0)
    expect(jobData).toMatchObject({
      jobDescription: '岗位详情',
      address: '张江',
      addressCoords: [121.5, 31.2],
    })
  })

  it('normalizes missing response strings instead of leaking undefined into screening data', async () => {
    const { ctx, jobData } = createContext()
    const detail = jobDetail() as any
    detail.jobInfo.postDescription = undefined
    detail.jobInfo.locationName = undefined
    detail.jobInfo.address = undefined
    detail.jobInfo.longitude = undefined
    detail.jobInfo.latitude = undefined
    detail.bossInfo.avatarStickerUrl = undefined
    getJobDetailMock.mockResolvedValue(detail)

    await ctx.onJobCardClick('boss::job-1')

    expect(jobData).toMatchObject({ jobDescription: '', address: '' })
    expect(jobData.addressCoords).toBeUndefined()
  })

  it('serializes different detail requests and keeps at least a 2.5 second start interval', async () => {
    vi.useFakeTimers()
    const { ctx } = createContext()
    const second = createJob('boss::job-2', 'lid-2')
    ctx.jobMaps.set('boss::job-2', second.workflow)
    getJobDetailMock.mockImplementation(({ lid }: { lid: string }) =>
      Promise.resolve(jobDetail(lid)),
    )

    const firstRequest = ctx.onJobCardClick('boss::job-1')
    const secondRequest = ctx.onJobCardClick('boss::job-2')
    await vi.advanceTimersByTimeAsync(0)
    expect(getJobDetailMock).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(2499)
    expect(getJobDetailMock).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1)
    await Promise.all([firstRequest, secondRequest])
    expect(getJobDetailMock).toHaveBeenCalledTimes(2)
  })

  it('aborts a pending background detail request when the source route changes', async () => {
    const { ctx } = createContext()
    getJobDetailMock.mockImplementation(
      (_params: unknown, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        }),
    )
    const pending = ctx.onJobCardClick('boss::job-1')
    const rejected = expect(pending).rejects.toThrow('岗位来源已切换')

    ctx.sourceController.abort(new DOMException('岗位来源已切换', 'AbortError'))
    ctx.releaseSourceBindings('岗位来源已切换')

    await rejected
    expect(ctx.detailLoads.size).toBe(0)
  })
})

describe('Boss route observation', () => {
  it('ignores repeated router notifications for the same source page', async () => {
    const ctx = Object.create(BossHelperCtx.prototype) as any
    ctx.routeHookInstalled = false
    ctx.activeSourcePath = '/web/geek/jobs'
    ctx.rootVue = { $router: { afterHooks: [] } }
    ctx.onMount = vi.fn().mockResolvedValue(undefined)

    await ctx.observeRoutes()
    const routeHook = ctx.rootVue.$router.afterHooks[0]
    routeHook({ path: '/web/geek/jobs' })
    expect(ctx.onMount).not.toHaveBeenCalled()

    routeHook({ path: '/web/geek/job-recommend' })
    expect(ctx.onMount).toHaveBeenCalledOnce()
    expect(ctx.onMount).toHaveBeenCalledWith('/web/geek/job-recommend')
  })

  it('rebinds the source when the account changes on the same route', () => {
    const ctx = Object.create(BossHelperCtx.prototype) as any
    ctx.activeAccountId = 'user-1'
    ctx.onMount = vi.fn().mockResolvedValue(undefined)

    expect(ctx.handleObservedAccount('user-1', '/web/geek/jobs')).toBe(false)
    expect(ctx.handleObservedAccount('user-2', '/web/geek/jobs')).toBe(true)
    expect(ctx.onMount).toHaveBeenCalledOnce()
    expect(ctx.onMount).toHaveBeenCalledWith('/web/geek/jobs')
  })
})
