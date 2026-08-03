import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, reactive, ref } from 'vue'

import JobCard from '@/components/JobCard.vue'
import JobCards from '@/components/JobCards.vue'
import DeliveryTask from '@/components/Tabs/DeliveryTask.vue'
import type { JobData } from '@/composables/useHelper/type'
import { createDefaultSettings } from '@/domain/settings'
import { TaskWorkspaceKey } from '@/features/task/useTaskWorkspace'

import { createTaskControllerMock } from './mocks/task-workspace'

let settingsStore: Record<string, any>

beforeEach(() => {
  settingsStore = { settings: reactive(createDefaultSettings()) }
})

function cardJob(key = 'job-1'): JobData {
  return {
    key,
    link: '#',
    jobName: '前端工程师',
    positionName: '前端工程师',
    jobDescription: '负责 Vue 与 TypeScript 工程化。',
    jobId: key,
    brandId: 'brand-1',
    bossId: 'boss-1',
    contact: false,
    experienceName: '3-5年',
    degreeName: '本科',
    salary: '15-25K',
    address: '上海',
    showSkills: ['Vue'],
    jobLabels: ['本科'],
    skills: ['Vue'],
    welfareList: [],
    boss: { name: '招聘者', title: '技术负责人', avatar: '', certificated: true },
    brand: {
      name: '示例科技',
      logo: '',
      scale: '100-499人',
      industry: '互联网',
      introduce: '',
      labels: [],
    },
  }
}

function provideFor(helper: Record<string, any>) {
  return {
    [TaskWorkspaceKey as symbol]: createTaskControllerMock(helper, settingsStore),
  }
}

const commonStubs = {
  UIcon: true,
  USkeleton: true,
  UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
  UProgress: true,
}

describe('JobCards', () => {
  it('renders the runtime visible jobs unless the parent supplies an explicit list', () => {
    const jobs = [cardJob('job-1'), cardJob('job-2')]
    const helper = {
      jobList: ref(jobs),
      deliveryRuntime: { visibleJobs: computed(() => [jobs[1]]) },
    }
    const defaultList = mount(JobCards, {
      global: {
        provide: provideFor(helper),
        stubs: {
          JobCard: {
            props: ['job'],
            template: '<article data-testid="job-card">{{ job.key }}</article>',
          },
        },
      },
    })
    expect(defaultList.findAll('[data-testid="job-card"]').map((item) => item.text())).toEqual([
      'job-2',
    ])

    const explicitList = mount(JobCards, {
      props: { jobs: [jobs[0]] },
      global: {
        provide: provideFor(helper),
        stubs: {
          JobCard: {
            props: ['job'],
            template: '<article data-testid="job-card">{{ job.key }}</article>',
          },
        },
      },
    })
    expect(explicitList.get('[data-testid="job-card"]').text()).toBe('job-1')
  })
})

describe('JobCard screening result', () => {
  it('shows the decisive rule and loads full details only on demand', async () => {
    const onJobCardClick = vi.fn().mockResolvedValue(undefined)
    const decision = {
      jobKey: 'job-1',
      ruleId: 'company',
      ruleName: '公司名',
      result: 'exclude',
      reason: '公司名命中排除条件',
      decidedAt: Date.now(),
    }
    const helper = {
      jobResultMaps: new Map(),
      deliveryRuntime: {
        screening: ref({ results: { 'job-1': 'exclude' }, reviewOverrides: {} }),
        screeningStale: ref(false),
        decisionFor: () => decision,
        decisionsFor: () => [decision],
      },
      onJobCardClick,
    }
    const wrapper = mount(JobCard, {
      props: { job: cardJob() },
      global: { provide: provideFor(helper), stubs: commonStubs },
    })

    expect(wrapper.get('[data-testid="filter-decision"]').text()).toContain('公司名命中排除条件')
    await wrapper.get('[data-testid="job-detail-toggle"]').trigger('click')
    await flushPromises()
    expect(onJobCardClick).toHaveBeenCalledWith('job-1')
    expect(wrapper.get('[data-testid="job-detail-toggle"]').attributes('aria-expanded')).toBe(
      'true',
    )
  })

  it('lets users remove a passing job without changing its audit result', async () => {
    settingsStore.settings.filter.direction.enabled = true
    settingsStore.settings.filter.direction.targetKeywords = ['前端']
    const decision = {
      jobKey: 'job-pass',
      ruleId: 'job-direction',
      ruleName: '岗位方向',
      result: 'pass',
      reason: '岗位方向通过，标题命中“前端”',
      decidedAt: Date.now(),
    }
    const setJobSelected = vi.fn().mockResolvedValue(undefined)
    const helper = {
      jobResultMaps: new Map(),
      deliveryRuntime: {
        screening: ref({ results: { 'job-pass': 'pass' }, reviewOverrides: {} }),
        screeningStale: ref(false),
        canEditSelection: ref(true),
        decisionFor: () => decision,
        decisionsFor: () => [decision],
        isJobSelected: () => true,
        setJobSelected,
      },
      onJobCardClick: vi.fn(),
    }
    const wrapper = mount(JobCard, {
      props: { job: cardJob('job-pass') },
      global: { provide: provideFor(helper), stubs: commonStubs },
    })

    await wrapper.get('input[type="checkbox"]').setValue(false)
    await flushPromises()
    expect(setJobSelected).toHaveBeenCalledWith('job-pass', false)
    expect(wrapper.get('[data-testid="filter-result-status"]').text()).toContain('合格')
  })

  it('keeps unresolved jobs out of the queue until an explicit review decision', async () => {
    const screening = ref({
      results: { 'job-review': 'review' },
      reviewOverrides: {} as Record<string, 'pass' | 'exclude'>,
    })
    const resolveReview = vi.fn(async (key: string, result: 'pass' | 'exclude') => {
      screening.value.reviewOverrides[key] = result
    })
    const clearReview = vi.fn(async (key: string) => {
      delete screening.value.reviewOverrides[key]
    })
    const helper = {
      jobResultMaps: new Map(),
      deliveryRuntime: {
        screening,
        screeningStale: ref(false),
        decisionFor: () => ({
          jobKey: 'job-review',
          ruleId: 'salary',
          ruleName: '薪资',
          result: 'review',
          reason: '薪资最高值未知',
          decidedAt: Date.now(),
        }),
        decisionsFor: () => [],
        resolveReview,
        clearReview,
      },
      onJobCardClick: vi.fn(),
    }
    const wrapper = mount(JobCard, {
      props: { job: cardJob('job-review') },
      global: { provide: provideFor(helper), stubs: commonStubs },
    })

    expect(wrapper.attributes('data-filter-result')).toBe('review')
    await wrapper.get('[data-testid="review-pass"]').trigger('click')
    await flushPromises()
    expect(resolveReview).toHaveBeenCalledWith('job-review', 'pass')
    expect(wrapper.attributes('data-filter-result')).toBe('pass')

    await wrapper.get('[data-testid="review-undo"]').trigger('click')
    await flushPromises()
    expect(clearReview).toHaveBeenCalledWith('job-review')
  })
})

describe('DeliveryTask', () => {
  it('shows the running monitor, latest events and safe pause controls', async () => {
    const phase = ref('delivering')
    const pause = vi.fn(() => {
      phase.value = 'paused'
    })
    const helper = {
      jobList: ref([cardJob('job-pass')]),
      logs: ref([
        { title: '前端工程师', state: 'success', state_name: '投递成功', message: '已确认' },
      ]),
      deliveryRuntime: {
        phase,
        screening: ref(null),
        screeningStale: ref(false),
        selectedJobKeys: ref([]),
        counts: computed(() => ({ selected: 2, review: 0, succeeded: 1, failed: 0 })),
        remainingDeliveryAllowance: computed(() => 117),
        sessionSnapshot: ref({
          currentJobKey: 'job-pass',
          jobKeys: ['job-pass', 'job-next'],
          processedCount: 1,
          progress: 50,
          countdownRemaining: 0,
          pauseReason: null,
        }),
        error: ref(null),
        pause,
        resume: vi.fn(),
        terminate: vi.fn(),
      },
    }
    const wrapper = mount(DeliveryTask, {
      global: {
        provide: provideFor(helper),
        stubs: { ...commonStubs, ScreeningResults: true },
      },
    })

    expect(wrapper.text()).toContain('正在投递')
    expect(wrapper.text()).toContain('前端工程师')
    expect(wrapper.text()).toContain('最近事件')
    expect(wrapper.text()).toContain('剩余配额')
    await wrapper.get('[data-testid="pause-task"]').trigger('click')
    expect(pause).toHaveBeenCalledOnce()
  })

  it('blocks continuation until every review item is resolved', async () => {
    const unresolved = ref(1)
    const continueAfterReview = vi.fn().mockResolvedValue(undefined)
    const helper = {
      jobList: ref([]),
      logs: ref([]),
      deliveryRuntime: {
        phase: ref('reviewing'),
        screening: ref(null),
        screeningStale: ref(false),
        selectedJobKeys: ref([]),
        counts: computed(() => ({ review: unresolved.value, succeeded: 1, failed: 0 })),
        remainingDeliveryAllowance: computed(() => 118),
        sessionSnapshot: ref(null),
        error: ref(null),
        continueAfterReview,
        terminate: vi.fn(),
      },
    }
    const wrapper = mount(DeliveryTask, {
      global: {
        provide: provideFor(helper),
        stubs: {
          ...commonStubs,
          ScreeningResults: { template: '<div data-testid="review-results" />' },
        },
      },
    })

    const continueButton = wrapper.get('[data-testid="continue-review"]')
    expect(continueButton.attributes()).toHaveProperty('disabled')
    expect(continueButton.text()).toContain('还有 1 个待复核')

    unresolved.value = 0
    await nextTick()
    await continueButton.trigger('click')
    await flushPromises()
    expect(continueAfterReview).toHaveBeenCalledOnce()
  })
})
