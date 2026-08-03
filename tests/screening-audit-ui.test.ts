import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it } from 'vitest'
import { computed, reactive, ref } from 'vue'

import { createDefaultSettings } from '@/domain/settings'
import { TaskWorkspaceKey } from '@/features/task/useTaskWorkspace'

import { createTaskControllerMock } from './mocks/task-workspace'

let ScreeningAudit: (typeof import('@/components/Tabs/ScreeningAudit.vue'))['default']

beforeAll(async () => {
  ScreeningAudit = (await import('@/components/Tabs/ScreeningAudit.vue')).default
})

describe('ScreeningAudit', () => {
  it('summarizes queue safety and opens the single confirmation action', async () => {
    const settings = reactive(createDefaultSettings())
    const runtime = {
      screening: ref({ createdAt: 1 }),
      screeningStale: ref(false),
      selectedJobKeys: ref(['job-1']),
      canStartDelivery: computed(() => true),
      counts: computed(() => ({ selected: 1, passed: 1, review: 0, excluded: 0 })),
    }
    const helper = { jobList: ref([]), deliveryRuntime: runtime }
    const controller = createTaskControllerMock(helper, { settings })

    const wrapper = mount(ScreeningAudit, {
      global: {
        provide: { [TaskWorkspaceKey as symbol]: controller },
        stubs: {
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UIcon: true,
        },
      },
    })

    expect(wrapper.text()).toContain('投递前检查')
    expect(wrapper.text()).toContain('岗位方向未启用')
    expect(wrapper.text()).toContain('薪资未启用')
    expect(wrapper.text()).toContain('1 个岗位将进入首批投递')
    expect(wrapper.text()).toContain('后续分页会按同一规则自动筛选并继续')

    await wrapper.get('[data-testid="request-delivery"]').trigger('click')
    expect(wrapper.emitted('openDelivery')).toHaveLength(1)
  })
})
