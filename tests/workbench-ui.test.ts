import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'

const state = vi.hoisted(() => ({ helper: null as unknown }))

vi.mock('@/composables/useHelper', () => ({ useHelper: () => state.helper }))
vi.mock('@/components/Tabs/Filter.vue', () => ({
  default: { name: 'Filter', template: '<div data-testid="source-step" />' },
}))
vi.mock('@/components/Tabs/ScreeningRules.vue', () => ({
  default: { name: 'ScreeningRules', template: '<div data-testid="rules-step" />' },
}))
vi.mock('@/components/Tabs/DeliveryTask.vue', () => ({
  default: { name: 'DeliveryTask', template: '<div data-testid="results-step" />' },
}))

const TabsStub = defineComponent({
  name: 'UTabs',
  props: { items: { type: Array, default: () => [] } },
  template: '<div><slot name="source" /><slot name="rules" /><slot name="results" /></div>',
})

let Workbench: (typeof import('@/components/Tabs/Workbench.vue'))['default']

beforeAll(async () => {
  state.helper = { jobList: { value: [{ key: 'job-1' }, { key: 'job-2' }] } }
  Workbench = (await import('@/components/Tabs/Workbench.vue')).default
})

describe('Workbench', () => {
  it('organizes the primary workflow into three ordered steps', () => {
    const wrapper = mount(Workbench, {
      global: {
        stubs: {
          UTabs: TabsStub,
          UBadge: { template: '<span><slot /></span>' },
          UButton: { template: '<button><slot /></button>' },
        },
      },
    })

    const labels = (wrapper.getComponent(TabsStub).props('items') as Array<{ label: string }>).map(
      (item) => item.label,
    )
    expect(labels).toEqual(['1 岗位来源', '2 严格筛选', '3 结果与投递'])
    expect(wrapper.find('[data-testid="source-step"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="rules-step"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="results-step"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('当前岗位 2')
  })
})
