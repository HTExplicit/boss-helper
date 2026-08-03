import { describe, expect, it, vi } from 'vitest'
import { computed, nextTick, reactive, ref } from 'vue'

import { DeliveryRuntime } from '@/composables/useDeliveryRuntime'
import type { JobData } from '@/composables/useHelper'
import type { useSettings } from '@/composables/useSettings'
import { DeliverySession } from '@/domain/delivery'
import {
  screenAdvancedJobs,
  screenBasicJobs,
  ScreeningSourceBlockedError,
  type ScreeningJob,
} from '@/domain/filtering'
import { createDefaultSettings, type SettingsStorage } from '@/domain/settings'

class MemoryStorage implements SettingsStorage {
  readonly data = new Map<string, unknown>()

  async get<T>(key: string): Promise<T | null> {
    return (this.data.get(key) as T | undefined) ?? null
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, JSON.parse(JSON.stringify(value)) as T)
  }

  async remove(key: string): Promise<void> {
    this.data.delete(key)
  }
}

const SCREENING_KEY = 'local:boss-helper:screening:v4:user-1'
const SESSION_KEY = 'local:boss-helper:delivery-session:v4:user-1'

class ReorderingStorage extends MemoryStorage {
  private blockedKey: string | null = null
  private releaseFirst: (() => void) | null = null
  startedWrites = 0
  finishedWrites = 0

  beginReordering(key: string): void {
    this.blockedKey = key
    this.startedWrites = 0
    this.finishedWrites = 0
  }

  releaseFirstWrite(): void {
    this.releaseFirst?.()
    this.releaseFirst = null
  }

  async set<T>(key: string, value: T): Promise<void> {
    if (key !== this.blockedKey) {
      await super.set(key, value)
      return
    }

    this.startedWrites += 1
    if (this.startedWrites === 1) {
      await new Promise<void>((resolve) => {
        this.releaseFirst = resolve
      })
    }
    await super.set(key, value)
    this.finishedWrites += 1
  }
}

class FailingDedupeStorage extends MemoryStorage {
  failDedupeReads = false

  async get<T>(key: string): Promise<T | null> {
    if (this.failDedupeReads && key.startsWith('local:boss-helper:dedupe:')) {
      throw new Error('缓存读取失败')
    }
    return super.get<T>(key)
  }
}

function deferred<T>(): {
  promise: Promise<T>
  resolve: (value: T) => void
} {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function jobDetails() {
  return {
    jobDescription: '负责 Vue 开发',
    fullAddress: '上海市浦东新区',
    recruiterTitle: '技术负责人',
    isGoldHr: false,
  }
}

function job(key: string): JobData {
  const id = key.replace('boss::', '')
  return {
    key,
    jobId: id,
    brandId: `brand-${id}`,
    bossId: `boss-${id}`,
    contact: false,
    jobName: 'Vue 前端工程师',
    positionName: '前端工程师',
    jobDescription: '负责 Vue 开发',
    experienceName: '3-5年',
    degreeName: '本科',
    salary: '15-25K',
    address: '上海市浦东新区',
    showSkills: ['Vue'],
    jobLabels: ['3-5年', '本科'],
    skills: ['Vue', 'TypeScript'],
    welfareList: ['双休'],
    boss: {
      name: '王经理',
      title: '技术负责人',
      avatar: '',
      certificated: true,
      isHeadhunter: false,
      isOnline: true,
    },
    brand: {
      name: '示例科技',
      logo: '',
      scale: '100-499人',
      industry: '互联网',
      stageName: 'B轮',
      introduce: '',
      labels: [],
    },
  }
}

function screeningJob(value: JobData): ScreeningJob {
  return {
    key: value.key,
    jobId: value.jobId,
    brandId: value.brandId,
    bossId: value.bossId,
    contact: value.contact,
    jobName: value.jobName,
    companyName: value.brand.name,
    salary: value.salary,
    companySize: value.brand.scale,
    experience: value.experienceName,
    education: value.degreeName,
    industry: value.brand.industry,
    financingStage: value.brand.stageName ?? '',
    skills: value.skills,
    benefits: value.welfareList ?? [],
    recruiterOnline: value.boss.isOnline ?? false,
    recruiterTitle: value.boss.title,
    isHeadhunter: value.boss.isHeadhunter ?? false,
  }
}

describe('DeliveryRuntime restoration', () => {
  it('restores the advanced snapshot and a resumable paused session without overwriting them', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const storage = new MemoryStorage()
    const jobs = ref([job('boss::job-1'), job('boss::job-2')])
    const screeningJobs = jobs.value.map(screeningJob)
    const basic = screenBasicJobs('user-1', settings, screeningJobs)
    const advanced = await screenAdvancedJobs(basic, settings, screeningJobs, {
      loadDetails: async () => ({
        jobDescription: '负责 Vue 开发',
        fullAddress: '上海市浦东新区',
        recruiterTitle: '技术负责人',
        isGoldHr: false,
      }),
    })
    const session = DeliverySession.create(advanced, 3)
    session.requestConfirmation()
    session.confirm(0)
    session.recordSuccess()
    storage.data.set(SCREENING_KEY, structuredClone(advanced))
    storage.data.set(SESSION_KEY, structuredClone(session.snapshot))

    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()

    expect(runtime.screening.value?.stage).toBe('advanced')
    expect(runtime.sessionSnapshot.value).toMatchObject({
      phase: 'paused',
      currentJobKey: 'boss::job-2',
    })

    runtime.resume()
    expect(runtime.phase.value).toBe('delivering')
  })

  it('isolates in-memory state and V4 caches when the active account changes', async () => {
    const settings = reactive(createDefaultSettings())
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const storage = new MemoryStorage()
    const jobs = ref([job('boss::job-1')])
    let activeAccount = 'user-1'
    const runtime = new DeliveryRuntime({
      accountId: () => activeAccount,
      jobs,
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    const userOneSnapshot = structuredClone(storage.data.get(SCREENING_KEY))

    jobs.value = [job('boss::job-2')]
    const userTwoJobs = jobs.value.map(screeningJob)
    const userTwoBasic = screenBasicJobs('user-2', settings, userTwoJobs)
    const userTwoAdvanced = await screenAdvancedJobs(userTwoBasic, settings, userTwoJobs, {
      loadDetails: async () => jobDetails(),
    })
    storage.data.set('local:boss-helper:screening:v4:user-2', structuredClone(userTwoAdvanced))

    activeAccount = 'user-2'
    await runtime.handleJobsChanged()

    expect(runtime.screening.value).toMatchObject({
      accountId: 'user-2',
      results: { 'boss::job-2': 'pass' },
    })
    expect(runtime.phase.value).toBe('ready')
    expect(storage.data.get(SCREENING_KEY)).toEqual(userOneSnapshot)
    expect(storage.data.get('local:boss-helper:screening:v4:user-2')).toEqual(userTwoAdvanced)
  })

  it('finishes an in-flight request under its original account without running cross-account callbacks', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const storage = new MemoryStorage()
    const pendingPost = deferred<{ code: number }>()
    const postDelivery = vi.fn(() => pendingPost.promise)
    const onSuccess = vi.fn()
    let activeAccount = 'user-1'
    const runtime = new DeliveryRuntime({
      accountId: () => activeAccount,
      jobs: ref([job('boss::job-1')]),
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery,
      classifyError: () => 'ordinary',
      onSuccess,
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()
    await vi.waitFor(() => expect(postDelivery).toHaveBeenCalledOnce())

    activeAccount = 'user-2'
    await runtime.handleJobsChanged()
    pendingPost.resolve({ code: 0 })

    await vi.waitFor(() => expect(runtime.phase.value).toBe('idle'))
    expect(onSuccess).not.toHaveBeenCalled()
    expect(storage.data.get('local:boss-helper:dedupe:company:v2')).toEqual({
      'user-1': ['brand-job-1'],
    })
    expect(storage.data.get('local:boss-helper:dedupe:hr:v2')).toEqual({
      'user-1': ['boss-job-1'],
    })
    expect(storage.data.has('local:boss-helper:delivery-session:v4:user-2')).toBe(false)
  })

  it('discards V2/V3 task caches and creates V4 state only after explicit screening', async () => {
    const settings = reactive(createDefaultSettings())
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const storage = new MemoryStorage()
    storage.data.set('local:boss-helper:screening:v2:user-1', { legacy: true })
    storage.data.set('local:boss-helper:delivery-session:v2:user-1', { legacy: true })
    storage.data.set('local:boss-helper:screening:v3:user-1', { legacy: true })
    storage.data.set('local:boss-helper:delivery-session:v3:user-1', { legacy: true })
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()

    expect(storage.data.has('local:boss-helper:screening:v2:user-1')).toBe(false)
    expect(storage.data.has('local:boss-helper:delivery-session:v2:user-1')).toBe(false)
    expect(storage.data.has('local:boss-helper:screening:v3:user-1')).toBe(false)
    expect(storage.data.has('local:boss-helper:delivery-session:v3:user-1')).toBe(false)
    expect(runtime.screening.value).toBeNull()
    expect(storage.data.has(SCREENING_KEY)).toBe(false)

    await runtime.preScreen()
    expect(storage.data.has(SCREENING_KEY)).toBe(true)
  })

  it('caps a new session to the remaining daily delivery allowance', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.limit = 2
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const storage = new MemoryStorage()
    const jobs = ref([job('boss::job-1'), job('boss::job-2')])
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      deliveredToday: () => 1,
      jobs,
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()

    expect(runtime.sessionSnapshot.value?.jobKeys).toEqual(['boss::job-1'])
  })

  it('persists user queue exclusions and creates a session from selected jobs only', async () => {
    const settings = reactive(createDefaultSettings())
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const storage = new MemoryStorage()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1'), job('boss::job-2')]),
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    expect(runtime.counts.value).toMatchObject({ passed: 2, selected: 2 })

    await runtime.setJobSelected('boss::job-2', false)

    expect(runtime.counts.value.selected).toBe(1)
    expect(storage.data.get(SCREENING_KEY) as { deliverySelections: unknown }).toMatchObject({
      deliverySelections: { 'boss::job-2': false },
    })
    runtime.requestDelivery()
    expect(runtime.sessionSnapshot.value?.jobKeys).toEqual(['boss::job-1'])
  })

  it('hides every non-passing job unless excluded jobs are explicitly shown', async () => {
    const settings = reactive(createDefaultSettings())
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const jobs = ref([job('boss::job-pass'), job('boss::job-exclude'), job('boss::job-error')])
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.screening.value = {
      ...runtime.screening.value!,
      stage: 'advanced',
      results: {
        'boss::job-pass': 'pass',
        'boss::job-exclude': 'exclude',
        'boss::job-error': 'error',
      },
      statistics: { pass: 1, exclude: 1, review: 0, error: 1 },
    }

    expect(runtime.visibleJobs.value.map((item) => item.key)).toEqual(['boss::job-pass'])

    settings.filter.showExcluded = true
    expect(runtime.visibleJobs.value.map((item) => item.key)).toEqual([
      'boss::job-pass',
      'boss::job-exclude',
      'boss::job-error',
    ])
  })

  it('keeps the applied result visible but marks it stale after settings change', async () => {
    const settings = reactive(createDefaultSettings())
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    const applied = runtime.screening.value

    settings.filter.excludeHeadhunter = true
    settings.revision += 1
    await nextTick()

    expect(runtime.screening.value).toBe(applied)
    expect(runtime.screeningStale.value).toBe(true)
    expect(runtime.phase.value).toBe('ready')
    expect(runtime.canStartDelivery.value).toBe(false)
  })

  it('resolves review jobs for the current batch and filters jobs by effective result', async () => {
    const settings = reactive(createDefaultSettings())
    settings.filter.salary = { enabled: true, min: 10, max: 20 }
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const pass = job('boss::job-pass')
    pass.salary = '15-20K'
    const review = job('boss::job-review')
    review.salary = '面议'
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([pass, review]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()

    expect(runtime.counts.value).toMatchObject({ passed: 1, review: 1 })
    expect(runtime.jobsForResult('review').map((item) => item.key)).toEqual(['boss::job-review'])

    await runtime.resolveReview('boss::job-review', 'pass')

    expect(runtime.counts.value).toMatchObject({ passed: 2, review: 0 })
    expect(runtime.jobsForResult('pass').map((item) => item.key)).toEqual([
      'boss::job-pass',
      'boss::job-review',
    ])
  })

  it('clears current-batch review decisions when filter settings change', async () => {
    const settings = reactive(createDefaultSettings())
    settings.filter.salary = { enabled: true, min: 10, max: 20 }
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const review = job('boss::job-review')
    review.salary = '面议'
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([review]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    await runtime.resolveReview('boss::job-review', 'pass')
    const applied = runtime.screening.value

    settings.filter.excludeHeadhunter = true
    settings.revision += 1
    await nextTick()

    expect(runtime.screening.value).toBe(applied)
    expect(runtime.screeningStale.value).toBe(true)
    expect(runtime.screening.value?.reviewOverrides).toEqual({})
    expect(runtime.counts.value).toMatchObject({ passed: 0, review: 1 })
  })

  it('delivers passing jobs before pausing for review and continues the same task afterward', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    settings.filter.salary = { enabled: true, min: 10, max: 20 }
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const pass = job('boss::job-pass')
    pass.salary = '15-20K'
    const review = job('boss::job-review')
    review.salary = '面议'
    const jobs = ref([pass, review])
    const posted: string[] = []
    const loadNextPage = vi.fn().mockResolvedValue(false)
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      loadNextPage,
      postDelivery: vi.fn(async (value) => {
        posted.push(value.key)
        return { code: 0 }
      }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()

    await vi.waitFor(() => expect(runtime.phase.value).toBe('reviewing'))
    expect(posted).toEqual(['boss::job-pass'])
    expect(loadNextPage).not.toHaveBeenCalled()

    await runtime.resolveReview('boss::job-review', 'pass')
    await runtime.continueAfterReview()

    await vi.waitFor(() => expect(runtime.phase.value).toBe('completed'))
    expect(posted).toEqual(['boss::job-pass', 'boss::job-review'])
    expect(loadNextPage).toHaveBeenCalledOnce()
  })

  it('settles an in-flight POST once and pauses before starting the next job', async () => {
    let resolvePost!: (value: { code: number }) => void
    const post = vi.fn(
      () =>
        new Promise<{ code: number }>((resolve) => {
          resolvePost = resolve
        }),
    )
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1'), job('boss::job-2')]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: post,
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()
    await vi.waitFor(() => expect(post).toHaveBeenCalledOnce())

    runtime.pause()
    resolvePost({ code: 0 })

    await vi.waitFor(() => expect(runtime.phase.value).toBe('paused'))
    expect(runtime.sessionSnapshot.value).toMatchObject({
      successCount: 1,
      failureCount: 0,
      currentJobKey: 'boss::job-2',
      pauseReason: '用户暂停',
    })
    expect(post).toHaveBeenCalledOnce()
  })

  it('does not resume a paused session after its screening configuration changes', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 10
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()
    settings.revision += 1
    await nextTick()
    await vi.waitFor(() => expect(runtime.phase.value).toBe('paused'))

    expect(() => runtime.resume()).toThrow('筛选结果已失效')
    expect(runtime.phase.value).toBe('paused')
  })

  it('does not confirm a session after its screening configuration changes', async () => {
    const settings = reactive(createDefaultSettings())
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const postDelivery = vi.fn().mockResolvedValue({ code: 0 })
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery,
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    settings.revision += 1
    await nextTick()

    expect(() => runtime.confirmDelivery()).toThrow('筛选结果已失效')
    expect(runtime.phase.value).toBe('confirming')
    expect(runtime.confirmationOpen.value).toBe(true)
    expect(postDelivery).not.toHaveBeenCalled()
  })

  it('continues across pages with the configured wait under one confirmed session', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    settings.delivery.pageWaitSeconds = 7
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const jobs = ref([job('boss::job-1')])
    let page = 1
    const loadNextPage = vi.fn(async () => {
      if (page === 1) {
        page = 2
        jobs.value = [job('boss::job-2')]
        return true
      }
      return false
    })
    const posted: string[] = []
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      loadNextPage,
      postDelivery: vi.fn(async (value) => {
        posted.push(value.key)
        return { code: 0 }
      }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    const sessionId = runtime.sessionSnapshot.value?.sessionId
    runtime.confirmDelivery()

    await vi.waitFor(() => expect(runtime.phase.value).toBe('completed'))
    expect(posted).toEqual(['boss::job-1', 'boss::job-2'])
    expect(loadNextPage).toHaveBeenCalledTimes(2)
    expect(loadNextPage).toHaveBeenNthCalledWith(1, 7)
    expect(loadNextPage).toHaveBeenNthCalledWith(2, 7)
    expect(runtime.sessionSnapshot.value).toMatchObject({
      sessionId,
      jobKeys: ['boss::job-1', 'boss::job-2'],
      successCount: 2,
      progress: 100,
    })
  })

  it('pauses a terminal quota failure before loading the next page', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const loadNextPage = vi.fn().mockResolvedValue(false)
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      loadNextPage,
      postDelivery: vi.fn().mockRejectedValue(new Error('今日配额已用完')),
      classifyError: () => 'quota',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()

    await vi.waitFor(() => expect(runtime.phase.value).toBe('paused'))
    expect(runtime.sessionSnapshot.value).toMatchObject({
      currentIndex: 1,
      currentJobKey: null,
      failureCount: 1,
    })
    expect(loadNextPage).not.toHaveBeenCalled()
  })

  it.each([
    { caseName: '岗位在投递前消失', removeBeforeConfirm: true, failOnStart: false },
    { caseName: '投递开始钩子失败', removeBeforeConfirm: false, failOnStart: true },
  ])('$caseName时只在所有分页结束后通知一次完成', async ({ removeBeforeConfirm, failOnStart }) => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const jobs = ref(
      removeBeforeConfirm ? [job('boss::job-1'), job('boss::job-missing')] : [job('boss::job-1')],
    )
    let page = 1
    const loadNextPage = vi.fn(async () => {
      if (page === 1) {
        page = 2
        jobs.value = [job(removeBeforeConfirm ? 'boss::job-3' : 'boss::job-2')]
        return true
      }
      return false
    })
    const firstPost = deferred<{ code: number }>()
    const phaseChanged = vi.fn()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      loadNextPage,
      postDelivery: removeBeforeConfirm
        ? vi
            .fn()
            .mockImplementationOnce(() => firstPost.promise)
            .mockResolvedValue({ code: 0 })
        : vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
      onStart: failOnStart
        ? async (value) => {
            if (value.key === 'boss::job-1') throw new Error('投递准备失败')
          }
        : undefined,
      onPhaseChange: phaseChanged,
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()
    if (removeBeforeConfirm) {
      await vi.waitFor(() =>
        expect(runtime.sessionSnapshot.value?.currentJobKey).toBe('boss::job-1'),
      )
      jobs.value = [job('boss::job-1')]
      firstPost.resolve({ code: 0 })
    }

    await vi.waitFor(() => expect(runtime.phase.value).toBe('completed'))
    const completionCalls = phaseChanged.mock.calls.filter(([phase]) => phase === 'completed')
    expect(completionCalls).toHaveLength(1)
    expect(completionCalls[0]?.[1]).toMatchObject({
      processedCount: removeBeforeConfirm ? 3 : 2,
      successCount: removeBeforeConfirm ? 2 : 1,
      failureCount: 1,
    })
  })

  it('removes an in-flight stale screening write before screening the newer page', async () => {
    const settings = reactive(createDefaultSettings())
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const jobs = ref([job('boss::job-initial')])
    const storage = new ReorderingStorage()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    storage.beginReordering(SCREENING_KEY)
    const oldScreening = runtime.preScreen()
    await vi.waitFor(() => expect(storage.startedWrites).toBe(1))

    jobs.value = [job('boss::job-new')]
    await runtime.handleJobsChanged()
    storage.releaseFirstWrite()
    await oldScreening

    expect(runtime.screening.value).toBeNull()
    expect(storage.data.has(SCREENING_KEY)).toBe(false)

    await runtime.preScreen()

    expect(storage.finishedWrites).toBe(2)
    expect(
      Object.keys(
        (storage.data.get(SCREENING_KEY) as { results: Record<string, unknown> }).results,
      ),
    ).toEqual(['boss::job-new'])
  })

  it('serializes session writes so an older phase cannot overwrite a newer phase', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 30
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const storage = new ReorderingStorage()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    storage.beginReordering(SESSION_KEY)
    runtime.requestDelivery()
    runtime.confirmDelivery()
    await vi.waitFor(() => expect(storage.startedWrites).toBeGreaterThanOrEqual(1))
    storage.releaseFirstWrite()

    await vi.waitFor(() => expect(storage.finishedWrites).toBe(2))
    expect(storage.data.get(SESSION_KEY)).toMatchObject({ phase: 'countdown' })
    runtime.cancelCountdown()
  })

  it('does not repopulate screening state when cache is cleared during manual pre-screening', async () => {
    const settings = reactive(createDefaultSettings())
    settings.filter.jobDescription.enabled = true
    settings.filter.jobDescription.keywords = ['Python']
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const details = deferred<ReturnType<typeof jobDetails>>()
    const loadDetails = vi.fn(() => details.promise)
    const storage = new MemoryStorage()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage,
      settingsStore,
      loadDetails,
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    const screening = runtime.preScreen()
    await vi.waitFor(() => expect(loadDetails).toHaveBeenCalledOnce())
    await runtime.clearCachedState()
    details.resolve(jobDetails())
    await screening

    expect(runtime.phase.value).toBe('idle')
    expect(runtime.screening.value).toBeNull()
    expect(storage.data.has(SCREENING_KEY)).toBe(false)
    expect(storage.data.has(SESSION_KEY)).toBe(false)
  })

  it('invalidates cross-page screening when configuration changes before details return', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    settings.filter.jobDescription.enabled = true
    settings.filter.jobDescription.keywords = ['Python']
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const jobs = ref([job('boss::job-1')])
    const secondPageDetails = deferred<ReturnType<typeof jobDetails>>()
    const loadDetails = vi.fn((value: JobData) =>
      value.key === 'boss::job-2' ? secondPageDetails.promise : Promise.resolve(jobDetails()),
    )
    let page = 1
    const loadNextPage = vi.fn(async () => {
      if (page === 1) {
        page = 2
        jobs.value = [job('boss::job-2')]
        return true
      }
      return false
    })
    const postDelivery = vi.fn().mockResolvedValue({ code: 0 })
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails,
      loadNextPage,
      postDelivery,
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()
    await vi.waitFor(() =>
      expect(loadDetails).toHaveBeenCalledWith(expect.objectContaining({ key: 'boss::job-2' })),
    )

    settings.revision += 1
    await nextTick()
    secondPageDetails.resolve(jobDetails())

    await vi.waitFor(() => expect(runtime.phase.value).toBe('error'))
    expect(runtime.error.value).toContain('配置已变化')
    expect(postDelivery).toHaveBeenCalledOnce()
  })

  it('invalidates cross-page screening when configuration changes while the next page loads', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const jobs = ref([job('boss::job-1')])
    const nextPage = deferred<boolean>()
    const loadNextPage = vi.fn(async () => {
      jobs.value = [job('boss::job-2')]
      return nextPage.promise
    })
    const postDelivery = vi.fn().mockResolvedValue({ code: 0 })
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      loadNextPage,
      postDelivery,
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()
    await vi.waitFor(() => expect(loadNextPage).toHaveBeenCalledOnce())

    settings.revision += 1
    await nextTick()
    nextPage.resolve(true)

    await vi.waitFor(() => expect(runtime.phase.value).toBe('error'))
    expect(runtime.error.value).toContain('配置已变化')
    expect(postDelivery).toHaveBeenCalledOnce()
  })

  it('invalidates pagination when configuration changes during the last in-flight POST', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const jobs = ref([job('boss::job-1')])
    let resolvePost!: (value: { code: number }) => void
    const postDelivery = vi.fn(
      () =>
        new Promise<{ code: number }>((resolve) => {
          resolvePost = resolve
        }),
    )
    const loadNextPage = vi.fn(async () => {
      jobs.value = [job('boss::job-2')]
      return true
    })
    const phaseChanged = vi.fn()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      loadNextPage,
      postDelivery,
      classifyError: () => 'ordinary',
      onPhaseChange: phaseChanged,
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()
    await vi.waitFor(() => expect(postDelivery).toHaveBeenCalledOnce())

    settings.revision += 1
    await nextTick()
    resolvePost({ code: 0 })

    await vi.waitFor(() => expect(runtime.phase.value).toBe('error'))
    expect(runtime.error.value).toContain('配置已变化')
    expect(loadNextPage).not.toHaveBeenCalled()
    expect(postDelivery).toHaveBeenCalledOnce()
    expect(phaseChanged.mock.calls.some(([phase]) => phase === 'completed')).toBe(false)
  })

  it('surfaces next-page screening failures as a stable error phase', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const jobs = ref([job('boss::job-1')])
    const storage = new FailingDedupeStorage()
    const loadNextPage = vi.fn(async () => {
      jobs.value = [job('boss::job-2')]
      storage.failDedupeReads = true
      return true
    })
    const postDelivery = vi.fn().mockResolvedValue({ code: 0 })
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs,
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      loadNextPage,
      postDelivery,
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()

    await vi.waitFor(() => expect(runtime.phase.value).toBe('error'))
    expect(runtime.error.value).toContain('下一页预筛选失败')
    expect(runtime.error.value).toContain('缓存读取失败')
    expect(postDelivery).toHaveBeenCalledOnce()
  })

  it('clears an active task after its in-flight POST settles without resurrecting cache', async () => {
    let resolvePost!: (value: { code: number }) => void
    const post = vi.fn(
      () =>
        new Promise<{ code: number }>((resolve) => {
          resolvePost = resolve
        }),
    )
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const storage = new MemoryStorage()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1'), job('boss::job-2')]),
      storage,
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: post,
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()
    await vi.waitFor(() => expect(post).toHaveBeenCalledOnce())

    await runtime.clearCachedState()
    resolvePost({ code: 0 })

    await vi.waitFor(() => expect(runtime.phase.value).toBe('idle'))
    expect(runtime.screening.value).toBeNull()
    expect(runtime.sessionSnapshot.value).toBeNull()
    expect(storage.data.has(SCREENING_KEY)).toBe(false)
    expect(storage.data.has(SESSION_KEY)).toBe(false)
    expect(post).toHaveBeenCalledOnce()
  })

  it('publishes start and success hooks while delivering a job', async () => {
    const settings = reactive(createDefaultSettings())
    settings.delivery.countdownSeconds = 0
    settings.delivery.intervalSeconds = 0
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const started = vi.fn()
    const succeeded = vi.fn()
    const phaseChanged = vi.fn()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
      onStart: started,
      onSuccess: succeeded,
      onPhaseChange: phaseChanged,
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()
    runtime.requestDelivery()
    runtime.confirmDelivery()

    await vi.waitFor(() => expect(runtime.phase.value).toBe('completed'))
    expect(started).toHaveBeenCalledOnce()
    expect(succeeded).toHaveBeenCalledOnce()
    expect(phaseChanged).toHaveBeenCalledWith('completed', expect.any(Object))
    expect(runtime.sessionSnapshot.value).toMatchObject({ successCount: 1, failureCount: 0 })
  })

  it('flushes pending settings before validating and creating a screening snapshot', async () => {
    const settings = reactive(createDefaultSettings())
    settings.filter.jobTitle.enabled = true
    const flush = vi.fn(async () => {
      settings.filter.jobTitle.keywords = ['Vue']
    })
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => settings.filter.jobTitle.keywords.length > 0),
      init: async () => {},
      flush,
    } as unknown as ReturnType<typeof useSettings>
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1')]),
      storage: new MemoryStorage(),
      settingsStore,
      loadDetails: vi.fn(),
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()

    expect(flush).toHaveBeenCalledOnce()
    expect(runtime.screening.value?.configurationErrors).toEqual([])
    expect(runtime.counts.value.passed).toBe(1)
  })

  it('cancels remaining detail checks without publishing a partial passing snapshot', async () => {
    const settings = reactive(createDefaultSettings())
    settings.filter.jobDescription.enabled = true
    settings.filter.jobDescription.mode = 'include'
    settings.filter.jobDescription.keywords = ['Vue']
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const firstDetails = deferred<ReturnType<typeof jobDetails>>()
    const loadDetails = vi.fn(() => firstDetails.promise)
    const storage = new MemoryStorage()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1'), job('boss::job-2')]),
      storage,
      settingsStore,
      loadDetails,
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    const screening = runtime.preScreen()
    await vi.waitFor(() => expect(loadDetails).toHaveBeenCalledOnce())
    expect(runtime.screeningProgress.value).toMatchObject({
      stage: 'details',
      total: 2,
      completed: 0,
      currentJobName: 'Vue 前端工程师',
      cancelling: false,
    })

    runtime.cancelScreening()
    expect(runtime.screeningProgress.value?.cancelling).toBe(true)
    firstDetails.resolve(jobDetails())
    await screening

    expect(loadDetails).toHaveBeenCalledOnce()
    expect(runtime.phase.value).toBe('idle')
    expect(runtime.screening.value).toBeNull()
    expect(runtime.screeningProgress.value).toBeNull()
    expect(storage.data.has(SCREENING_KEY)).toBe(false)
  })

  it('enters a stable error stage and stops after a detail risk-control response', async () => {
    const settings = reactive(createDefaultSettings())
    settings.filter.jobDescription.enabled = true
    settings.filter.jobDescription.mode = 'include'
    settings.filter.jobDescription.keywords = ['Vue']
    const settingsStore = {
      settings,
      initialized: ref(true),
      canScreen: computed(() => true),
      init: async () => {},
    } as unknown as ReturnType<typeof useSettings>
    const loadDetails = vi.fn(async () => {
      throw new ScreeningSourceBlockedError('BOSS 暂时限制了岗位详情读取')
    })
    const storage = new MemoryStorage()
    const runtime = new DeliveryRuntime({
      accountId: () => 'user-1',
      jobs: ref([job('boss::job-1'), job('boss::job-2')]),
      storage,
      settingsStore,
      loadDetails,
      postDelivery: vi.fn().mockResolvedValue({ code: 0 }),
      classifyError: () => 'ordinary',
    })

    await runtime.handleJobsChanged()
    await runtime.preScreen()

    expect(loadDetails).toHaveBeenCalledOnce()
    expect(runtime.phase.value).toBe('error')
    expect(runtime.error.value).toBe('BOSS 暂时限制了岗位详情读取')
    expect(runtime.screening.value).toBeNull()
    expect(storage.data.has(SCREENING_KEY)).toBe(false)
  })
})
