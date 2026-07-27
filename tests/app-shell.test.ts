import { shallowMount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, reactive, ref } from 'vue'

const state = vi.hoisted(() => ({
  appearanceConf: null as unknown,
  conf: null as unknown,
  helper: null as unknown,
  model: null as unknown,
  settingsStore: null as unknown,
  statistics: null as unknown,
}))

vi.mock('@/composables/conf', () => ({
  appearanceConf: state.appearanceConf,
  useConf: () => state.conf,
}))
vi.mock('@/composables/useHelper', () => ({
  VITE_VERSION: '0.6.0',
  useHelper: () => state.helper,
}))
vi.mock('@/composables/useModel', () => ({
  useModel: () => state.model,
}))
vi.mock('@/composables/useSettings', () => ({
  useSettings: () => state.settingsStore,
}))
vi.mock('@/composables/useStatistics', () => ({
  useStatistics: () => state.statistics,
}))
vi.mock('@/components/Menu/Version.vue', () => ({
  default: { template: '<div />' },
}))
vi.mock('@/components/ChatBox.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/JobCards.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/Tabs/About.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/Tabs/AI.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/Tabs/Config.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/Tabs/Filter.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/Tabs/Logs.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/Tabs/Statistics.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/DeliveryStatus.vue', () => ({
  default: { name: 'DeliveryStatus', template: '<div />' },
}))
vi.mock('@/components/Tabs/DeliveryTask.vue', () => ({
  default: { name: 'DeliveryTask', template: '<div />' },
}))
vi.mock('@/components/Tabs/Settings.vue', () => ({
  default: { name: 'Settings', template: '<div />' },
}))

const TabsStub = defineComponent({
  name: 'UTabs',
  props: {
    items: { type: Array, default: () => [] },
  },
  template:
    '<div data-testid="tabs"><slot name="task" /><slot name="native-filter" /><slot name="settings" /><slot name="logs" /><slot name="about" /></div>',
})

let App: (typeof import('@/App.vue'))['default']

beforeAll(async () => {
  state.appearanceConf = ref({
    hideHeader: false,
    contentOffset: 25,
    leftChat: false,
    defaultShowChatBox: false,
  })
  state.conf = {
    confInit: vi.fn().mockResolvedValue(undefined),
    formData: { deliveryLimit: { value: 120 } },
  }
  state.model = { initModel: vi.fn().mockResolvedValue(undefined) }
  state.settingsStore = {
    settings: reactive({
      appearance: (state.appearanceConf as { value: Record<string, unknown> }).value,
    }),
    init: vi.fn().mockResolvedValue(undefined),
  }
  state.statistics = { todayData: reactive({ total: 0, success: 0 }) }
  state.helper = {
    netConf: ref(null),
    workflow: null,
    deliveryRuntime: {},
    statistics: state.statistics,
  }
  vi.stubGlobal('useOverlay', () => ({
    create: () => ({ open: vi.fn() }),
  }))
  App = (await import('@/App.vue')).default
})

describe('App task shell', () => {
  it('uses the 0.6 task navigation and keeps delivery status visible outside the tabs', () => {
    const wrapper = shallowMount(App, {
      global: {
        stubs: {
          UApp: { template: '<div><slot /></div>' },
          UTabs: TabsStub,
          UTooltip: true,
          UButton: true,
          UChip: { template: '<span><slot /></span>' },
          UCheckbox: true,
          Alert: true,
          ChatBox: true,
          JobCards: true,
          DeliveryStatus: { template: '<div data-testid="delivery-status-stub" />' },
          DeliveryTask: { template: '<div data-testid="delivery-task-stub" />' },
          Filter: true,
          Settings: { template: '<div data-testid="settings-stub" />' },
          Logs: true,
          About: true,
        },
      },
    })

    const labels = (wrapper.getComponent(TabsStub).props('items') as Array<{ label: string }>).map(
      (item) => item.label,
    )
    expect(labels).toEqual(['任务', 'BOSS筛选', '设置', '日志', '关于'])
    expect(wrapper.find('[data-testid="delivery-status-stub"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="delivery-task-stub"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="settings-stub"]').exists()).toBe(true)
  })

  it('reacts when importing settings replaces the appearance object', async () => {
    const wrapper = shallowMount(App, {
      global: {
        stubs: {
          UApp: { template: '<div><slot /></div>' },
          UTabs: TabsStub,
          UTooltip: true,
          UButton: true,
          UChip: { template: '<span><slot /></span>' },
          UCheckbox: true,
          Alert: true,
          ChatBox: true,
          JobCards: true,
          DeliveryStatus: true,
          DeliveryTask: true,
          Filter: true,
          Settings: true,
          Logs: true,
          About: true,
        },
      },
    })
    const settings = (state.settingsStore as { settings: Record<string, any> }).settings

    settings.appearance = {
      ...settings.appearance,
      contentOffset: 10,
      leftChat: true,
    }
    await nextTick()

    expect(wrapper.get('.shadow-wrapper').attributes('style') ?? '').toContain('margin-right: 10%')
  })
})
