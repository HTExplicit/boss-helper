import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'

import DeliveryStatus from '@/components/DeliveryStatus.vue'
import JobCard from '@/components/JobCard.vue'
import JobCards from '@/components/JobCards.vue'
import DeliveryTask from '@/components/Tabs/DeliveryTask.vue'
import type { JobData } from '@/composables/useHelper/type'

const state = vi.hoisted(() => ({ helper: null as unknown }))

vi.mock('@/composables/useHelper', () => ({
  useHelper: () => state.helper,
}))

function stubJob(key: string): JobData {
  return { key } as JobData
}

function cardJob(key = 'job-1'): JobData {
  return {
    key,
    link: '#',
    jobName: '前端工程师',
    positionName: '前端工程师',
    jobDescription: '',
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
    boss: {
      name: '招聘者',
      title: '技术负责人',
      avatar: '',
      certificated: true,
    },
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

describe('JobCards', () => {
  it('renders the delivery runtime visible jobs instead of the unfiltered source list', () => {
    const jobs = ref([stubJob('job-1'), stubJob('job-2')])
    const helper = {
      currentJob: ref<string | null>(null),
      jobList: jobs,
      deliveryRuntime: {
        visibleJobs: computed(() => [jobs.value[1]]),
      },
    }
    state.helper = helper
    const wrapper = mount(JobCards, {
      global: {
        stubs: {
          JobCard: {
            props: ['job'],
            template: '<article data-testid="job-card">{{ job.key }}</article>',
          },
          UButton: true,
        },
      },
    })

    expect(wrapper.findAll('[data-testid="job-card"]').map((item) => item.text())).toEqual([
      'job-2',
    ])
  })

  it('uses an explicit result list when the parent provides one', () => {
    const jobs = [stubJob('job-1'), stubJob('job-2')]
    state.helper = {
      currentJob: ref<string | null>(null),
      jobList: ref(jobs),
      deliveryRuntime: { visibleJobs: computed(() => [jobs[1]]) },
    }

    const wrapper = mount(JobCards, {
      props: { jobs: [jobs[0]] },
      global: {
        stubs: {
          JobCard: {
            props: ['job'],
            template: '<article data-testid="job-card">{{ job.key }}</article>',
          },
          UButton: true,
        },
      },
    })

    expect(wrapper.findAll('[data-testid="job-card"]').map((item) => item.text())).toEqual([
      'job-1',
    ])
  })
})

describe('JobCard screening result', () => {
  it('shows the decisive exclusion rule and reason when excluded jobs are visible', () => {
    const decision = {
      jobKey: 'job-1',
      ruleId: 'company',
      ruleName: '公司名',
      result: 'exclude',
      reason: '公司名命中排除条件',
      decidedAt: Date.now(),
    }
    state.helper = {
      jobResultMaps: new Map(),
      deliveryRuntime: { decisionFor: vi.fn().mockReturnValue(decision) },
      onJobCardClick: vi.fn(),
    }
    const wrapper = mount(JobCard, {
      props: {
        job: {
          key: 'job-1',
          link: '#',
          jobName: '前端工程师',
          positionName: '前端工程师',
          jobDescription: '',
          jobId: 'job-1',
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
          boss: {
            name: '招聘者',
            title: '技术负责人',
            avatar: '',
            certificated: true,
          },
          brand: {
            name: '示例科技',
            logo: '',
            scale: '100-499人',
            industry: '互联网',
            introduce: '',
            labels: [],
          },
        },
      },
      global: {
        stubs: {
          UBadge: { template: '<span><slot /></span>' },
          UIcon: true,
          USkeleton: true,
        },
      },
    })

    expect(wrapper.get('[data-testid="filter-decision"]').text()).toContain('公司名')
    expect(wrapper.get('[data-testid="filter-decision"]').text()).toContain('公司名命中排除条件')
  })

  it('allows a review result to be approved, rejected and reset for the current screening', async () => {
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
    state.helper = {
      jobResultMaps: new Map(),
      deliveryRuntime: {
        screening,
        screeningStale: ref(false),
        decisionFor: vi.fn().mockReturnValue({
          jobKey: 'job-review',
          ruleId: 'salary',
          ruleName: '薪资',
          result: 'review',
          reason: '薪资无法解析: 面议',
          actualValue: '面议',
          expectedValue: '15K - 25K',
          decidedAt: Date.now(),
        }),
        resolveReview,
        clearReview,
      },
      onJobCardClick: vi.fn(),
    }

    const wrapper = mount(JobCard, {
      props: { job: cardJob('job-review') },
      global: {
        stubs: {
          UBadge: { template: '<span><slot /></span>' },
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UIcon: true,
          USkeleton: true,
        },
      },
    })

    expect(wrapper.attributes('data-filter-result')).toBe('review')
    expect(wrapper.get('[data-testid="filter-decision"]').text()).toContain('实际：面议')
    expect(wrapper.get('[data-testid="filter-decision"]').text()).toContain('规则：15K - 25K')

    await wrapper.get('[data-testid="review-pass"]').trigger('click')
    await flushPromises()

    expect(resolveReview).toHaveBeenCalledWith('job-review', 'pass')
    expect(wrapper.attributes('data-filter-result')).toBe('pass')
    expect(wrapper.find('[data-testid="review-undo"]').exists()).toBe(true)

    await wrapper.get('[data-testid="review-undo"]').trigger('click')
    await flushPromises()
    expect(clearReview).toHaveBeenCalledWith('job-review')

    await wrapper.get('[data-testid="review-exclude"]').trigger('click')
    await flushPromises()
    expect(resolveReview).toHaveBeenCalledWith('job-review', 'exclude')
  })
})

describe('DeliveryStatus', () => {
  it('shows the phase, screening counts, delivery counts, current position and pause reason', () => {
    state.helper = {
      deliveryRuntime: {
        phase: ref('paused'),
        counts: computed(() => ({
          passed: 4,
          excluded: 5,
          screeningErrors: 1,
          succeeded: 2,
          failed: 1,
        })),
        sessionSnapshot: ref({
          currentIndex: 2,
          jobKeys: ['job-1', 'job-2', 'job-3', 'job-4'],
          progress: 50,
          pauseReason: '连续失败 3 次',
          countdownRemaining: 0,
        }),
        error: ref(null),
      },
    }

    const wrapper = mount(DeliveryStatus, {
      global: {
        stubs: {
          UBadge: { template: '<span><slot /></span>' },
          UProgress: true,
        },
      },
    })

    expect(wrapper.text()).toContain('已暂停')
    expect(wrapper.text()).toContain('当前 3/4')
    expect(wrapper.text()).toContain('通过 4')
    expect(wrapper.text()).toContain('排除 5')
    expect(wrapper.text()).toContain('成功 2')
    expect(wrapper.text()).toContain('失败 1')
    expect(wrapper.text()).toContain('连续失败 3 次')
  })

  it('labels the review pause phase', () => {
    state.helper = {
      deliveryRuntime: {
        phase: ref('reviewing'),
        counts: computed(() => ({
          passed: 1,
          excluded: 0,
          review: 2,
          screeningErrors: 0,
          succeeded: 1,
          failed: 0,
        })),
        sessionSnapshot: ref(null),
        error: ref(null),
      },
    }

    const wrapper = mount(DeliveryStatus, {
      global: {
        stubs: {
          UBadge: { template: '<span><slot /></span>' },
          UProgress: true,
        },
      },
    })

    expect(wrapper.text()).toContain('等待人工复核')
    expect(wrapper.text()).toContain('待复核 2')
  })
})

describe('DeliveryTask', () => {
  it('shows segmented results, primary reasons and delivery confirmation controls', async () => {
    const requestDelivery = vi.fn()
    const confirmDelivery = vi.fn()
    const jobs = [stubJob('job-pass'), stubJob('job-review'), stubJob('job-exclude')]
    const jobsForResult = vi.fn((result: string) => {
      if (result === 'all') return jobs
      return jobs.filter((job) => job.key === `job-${result}`)
    })
    state.helper = {
      jobList: ref(jobs),
      deliveryRuntime: {
        phase: ref('ready'),
        canStartDelivery: computed(() => true),
        screeningStale: computed(() => false),
        remainingDeliveryAllowance: computed(() => 8),
        counts: computed(() => ({
          passed: 1,
          excluded: 1,
          review: 1,
          screeningErrors: 0,
          succeeded: 0,
          failed: 0,
        })),
        screening: ref({
          createdAt: 1,
          statistics: { pass: 1, exclude: 1, review: 1, error: 0 },
          configurationErrors: [],
          primaryReasons: [
            { ruleId: 'salary', ruleName: '薪资', result: 'review', count: 1 },
            { ruleId: 'company', ruleName: '公司名', result: 'exclude', count: 1 },
          ],
        }),
        sessionSnapshot: ref(null),
        confirmationOpen: ref(true),
        error: ref(null),
        jobsForResult,
        requestDelivery,
        cancelConfirmation: vi.fn(),
        confirmDelivery,
        cancelCountdown: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        terminate: vi.fn(),
      },
    }

    const wrapper = mount(DeliveryTask, {
      global: {
        stubs: {
          UButton: {
            template: '<button v-bind="$attrs"><slot /></button>',
          },
          UButtonGroup: { template: '<div><slot /></div>' },
          UModal: {
            props: ['open'],
            template: '<div v-if="open"><slot name="body" /><slot name="footer" /></div>',
          },
          UProgress: true,
          UBadge: { template: '<span><slot /></span>' },
          JobCards: {
            props: ['jobs'],
            template:
              '<div data-testid="rendered-jobs">{{ jobs.map((job) => job.key).join(\',\') }}</div>',
          },
        },
      },
    })

    expect(wrapper.text()).toContain('原因排行')
    expect(wrapper.text()).toContain('薪资')
    expect(wrapper.get('[data-testid="rendered-jobs"]').text()).toBe('job-pass')

    await wrapper.get('[data-testid="result-view-review"]').trigger('click')
    expect(wrapper.get('[data-testid="rendered-jobs"]').text()).toBe('job-review')

    await wrapper.get('[data-testid="request-delivery"]').trigger('click')
    await wrapper.get('[data-testid="confirm-delivery"]').trigger('click')

    expect(requestDelivery).toHaveBeenCalledOnce()
    expect(confirmDelivery).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('合格 1')
    expect(wrapper.text()).toContain('待复核 1')
    expect(wrapper.text()).toContain('排除 1')
  })

  it('shows the unresolved-review reason on the continue control and resumes when cleared', async () => {
    const unresolved = ref(1)
    const continueAfterReview = vi.fn().mockResolvedValue(undefined)
    state.helper = {
      jobList: ref([stubJob('job-review')]),
      deliveryRuntime: {
        phase: ref('reviewing'),
        canStartDelivery: computed(() => false),
        screeningStale: computed(() => false),
        remainingDeliveryAllowance: computed(() => 8),
        counts: computed(() => ({
          passed: 0,
          excluded: 0,
          review: unresolved.value,
          screeningErrors: 0,
          succeeded: 1,
          failed: 0,
        })),
        screening: ref({
          createdAt: 1,
          configurationErrors: [],
          primaryReasons: [],
        }),
        sessionSnapshot: ref({
          currentIndex: 1,
          jobKeys: ['job-pass'],
          progress: 100,
          pauseReason: '当前页面存在待复核岗位',
          countdownRemaining: 0,
        }),
        confirmationOpen: ref(false),
        error: ref(null),
        jobsForResult: vi.fn(() => []),
        continueAfterReview,
        terminate: vi.fn(),
      },
    }

    const wrapper = mount(DeliveryTask, {
      global: {
        stubs: {
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UButtonGroup: { template: '<div><slot /></div>' },
          UModal: true,
          UProgress: true,
          UBadge: { template: '<span><slot /></span>' },
          JobCards: true,
        },
      },
    })

    const continueButton = wrapper.get('[data-testid="continue-review"]')
    expect(continueButton.attributes()).toHaveProperty('disabled')
    expect(continueButton.text()).toContain('待处理 1 项')

    unresolved.value = 0
    await nextTick()
    await continueButton.trigger('click')
    await flushPromises()

    expect(continueAfterReview).toHaveBeenCalledOnce()
  })
})
