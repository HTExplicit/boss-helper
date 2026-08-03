import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref } from 'vue'

import { createDefaultSettings } from '@/domain/settings'
import { TaskWorkspaceKey } from '@/features/task/useTaskWorkspace'

import { createTaskControllerMock } from './mocks/task-workspace'

let ScreeningResults: (typeof import('@/components/Tabs/ScreeningResults.vue'))['default']

beforeAll(async () => {
  ScreeningResults = (await import('@/components/Tabs/ScreeningResults.vue')).default
})

describe('ScreeningResults', () => {
  it('exposes exactly delivery, review and other result views', async () => {
    const settings = reactive(createDefaultSettings())
    const jobs = [
      { key: 'job-pass' },
      { key: 'job-deselected' },
      { key: 'job-review' },
      { key: 'job-exclude' },
    ]
    const selectedJobKeys = ref(['job-pass'])
    const setJobsSelected = vi.fn().mockResolvedValue(undefined)
    const runtime = {
      screening: ref({
        createdAt: 1,
        configurationErrors: [],
        primaryReasons: [{ ruleId: 'company', ruleName: '公司名', result: 'exclude', count: 1 }],
      }),
      screeningStale: ref(false),
      counts: computed(() => ({ selected: 1, passed: 2, review: 1, excluded: 1 })),
      canEditSelection: ref(true),
      selectedJobKeys,
      setJobsSelected,
      jobsForResult: (result: string) => {
        if (result === 'pass') return jobs.slice(0, 2)
        if (result === 'review') return [jobs[2]]
        if (result === 'exclude') return [jobs[3]]
        return []
      },
    }
    const helper = { jobList: ref(jobs), deliveryRuntime: runtime }
    const controller = createTaskControllerMock(helper, { settings })

    const wrapper = mount(ScreeningResults, {
      global: {
        provide: { [TaskWorkspaceKey as symbol]: controller },
        stubs: {
          JobCards: {
            props: ['jobs'],
            template:
              '<div data-testid="rendered-jobs">{{ jobs.map((job) => job.key).join(",") }}</div>',
          },
        },
      },
    })

    expect(wrapper.findAll('[data-testid^="result-view-"]').map((item) => item.text())).toEqual([
      '投递名单 1',
      '待复核 1',
      '其他 2',
    ])
    expect(wrapper.get('[data-testid="rendered-jobs"]').text()).toBe('job-pass')

    await wrapper.get('[data-testid="result-view-review"]').trigger('click')
    expect(wrapper.get('[data-testid="rendered-jobs"]').text()).toBe('job-review')

    await wrapper.get('[data-testid="result-view-other"]').trigger('click')
    expect(wrapper.get('[data-testid="rendered-jobs"]').text()).toBe('job-deselected,job-exclude')
    expect(wrapper.findAll('[data-testid^="other-view-"]').map((item) => item.text())).toEqual([
      '全部 2',
      '手动剔除 1',
      '规则排除 1',
      '错误 0',
    ])
    await wrapper.get('[data-testid="other-view-exclude"]').trigger('click')
    expect(wrapper.get('[data-testid="rendered-jobs"]').text()).toBe('job-exclude')
    expect(wrapper.text()).toContain('主要原因')
    expect(wrapper.find('[data-testid="result-view-exclude"]').exists()).toBe(false)

    await wrapper.get('button.bh-button').trigger('click')
    expect(setJobsSelected).toHaveBeenCalledWith(['job-pass', 'job-deselected'], true)
  })
})
