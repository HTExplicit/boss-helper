import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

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
})

describe('DeliveryTask', () => {
  it('wires pre-screening, delivery confirmation and confirmation actions', async () => {
    const preScreen = vi.fn().mockResolvedValue(undefined)
    const requestDelivery = vi.fn()
    const confirmDelivery = vi.fn()
    state.helper = {
      jobList: ref([]),
      deliveryRuntime: {
        phase: ref('ready'),
        canStartScreening: computed(() => true),
        canStartDelivery: computed(() => true),
        remainingDeliveryAllowance: computed(() => 8),
        counts: computed(() => ({
          passed: 3,
          excluded: 2,
          screeningErrors: 0,
          succeeded: 0,
          failed: 0,
        })),
        screening: ref({ statistics: { pass: 3, exclude: 2, error: 0 } }),
        sessionSnapshot: ref(null),
        confirmationOpen: ref(true),
        error: ref(null),
        preScreen,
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
          UModal: {
            props: ['open'],
            template: '<div v-if="open"><slot name="body" /><slot name="footer" /></div>',
          },
          UProgress: true,
          UBadge: { template: '<span><slot /></span>' },
        },
      },
    })

    await wrapper.get('[data-testid="pre-screen"]').trigger('click')
    await wrapper.get('[data-testid="request-delivery"]').trigger('click')
    await wrapper.get('[data-testid="confirm-delivery"]').trigger('click')

    expect(preScreen).toHaveBeenCalledOnce()
    expect(requestDelivery).toHaveBeenCalledOnce()
    expect(confirmDelivery).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('通过 3')
    expect(wrapper.text()).toContain('排除 2')
  })
})
