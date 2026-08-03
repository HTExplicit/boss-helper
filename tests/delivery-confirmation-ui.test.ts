import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref } from 'vue'

import DeliveryConfirmation from '@/components/Tabs/DeliveryConfirmation.vue'
import { createDefaultSettings } from '@/domain/settings'
import { TaskWorkspaceKey } from '@/features/task/useTaskWorkspace'

import { createTaskControllerMock } from './mocks/task-workspace'

describe('DeliveryConfirmation', () => {
  it('shows only the decisive queue facts and confirms once for subsequent pages', async () => {
    const settings = reactive(createDefaultSettings())
    settings.filter.direction.enabled = true
    settings.filter.direction.targetKeywords = ['前端']
    settings.filter.salary.enabled = true
    settings.filter.salary.min = 20
    settings.filter.company.enabled = true
    settings.filter.company.mode = 'exclude'
    settings.filter.company.keywords = ['外包']
    settings.delivery.intervalSeconds = 8
    const jobs = [
      { key: 'job-1', jobName: '前端工程师', salary: '15-25K', brand: { name: '示例科技' } },
      { key: 'job-2', jobName: '平台工程师', salary: '20-30K', brand: { name: '云帆智能' } },
    ]
    const confirmationOpen = ref(true)
    const cancelConfirmation = vi.fn(() => {
      confirmationOpen.value = false
    })
    const confirmDelivery = vi.fn()
    const runtime = {
      confirmationOpen,
      sessionSnapshot: ref({ jobKeys: ['job-1', 'job-2'] }),
      remainingDeliveryAllowance: computed(() => 15),
      counts: computed(() => ({ review: 1 })),
      cancelConfirmation,
      confirmDelivery,
    }
    const helper = { jobList: ref(jobs), deliveryRuntime: runtime }
    const controller = createTaskControllerMock(helper, { settings })
    const wrapper = mount(DeliveryConfirmation, {
      global: {
        provide: { [TaskWorkspaceKey as symbol]: controller },
        stubs: {
          UIcon: true,
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UModal: {
            props: ['open', 'title', 'description'],
            template:
              '<section v-if="open"><h2>{{ title }}</h2><p>{{ description }}</p><slot name="body" /><slot name="footer" /></section>',
          },
        },
      },
    })

    expect(wrapper.text()).toContain('首批队列2个岗位')
    expect(wrapper.text()).toContain('今日剩余配额15个')
    expect(wrapper.text()).toContain('间隔 8 秒')
    expect(wrapper.text()).toContain('后续分页自动继续')
    expect(wrapper.text()).toContain('期望起薪：20,000 元')
    expect(wrapper.text()).toContain('1 个待复核岗位不进入首批队列')
    expect(wrapper.text()).toContain('前端工程师 · 示例科技')

    await wrapper.get('[data-testid="confirm-delivery"]').trigger('click')
    expect(confirmDelivery).toHaveBeenCalledOnce()

    await wrapper.get('button').trigger('click')
    expect(cancelConfirmation).toHaveBeenCalledOnce()
  })
})
