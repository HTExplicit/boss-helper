import { flushPromises, mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive, ref } from 'vue'

import { createDefaultSettings } from '@/domain/settings'

const state = vi.hoisted(() => ({
  exportJson: vi.fn(),
  importJson: vi.fn(),
  settingsStore: null as unknown,
  statistics: null as unknown,
  helper: null as unknown,
}))

vi.mock('@/composables/useSettings', () => ({ useSettings: () => state.settingsStore }))
vi.mock('@/composables/useStatistics', () => ({ useStatistics: () => state.statistics }))
vi.mock('@/composables/useHelper', () => ({ useHelper: () => state.helper }))
vi.mock('@/utils/jsonImportExport', () => ({
  exportJson: state.exportJson,
  importJson: state.importJson,
}))
vi.mock('@/components/Tabs/AI.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/Tabs/Config.vue', () => ({ default: { template: '<div />' } }))

const AccordionStub = defineComponent({
  name: 'UAccordion',
  props: { items: { type: Array, default: () => [] } },
  setup(props, { slots }) {
    return () =>
      h(
        'div',
        props.items.map((item) => slots.body?.({ item })),
      )
  },
})

let Settings: (typeof import('@/components/Tabs/Settings.vue'))['default']

beforeAll(async () => {
  state.settingsStore = {
    settings: reactive(createDefaultSettings()),
    saveState: reactive({
      status: 'saving',
      revision: 2,
      persistedRevision: 1,
      error: null,
    }),
    validationErrors: ref(['岗位名已启用，但关键词为空']),
    operationalValidationErrors: ref(['每日投递上限必须在 1 到 150 之间']),
    exportSettings: vi.fn().mockReturnValue(createDefaultSettings()),
    importSettings: vi.fn(),
    resetSettings: vi.fn(),
    clearData: vi.fn().mockResolvedValue(['key-1']),
  }
  state.statistics = { getStatistics: vi.fn().mockResolvedValue('{"t":{},"s":[]}') }
  state.helper = { deliveryRuntime: { clearCachedState: vi.fn().mockResolvedValue(undefined) } }
  state.importJson.mockResolvedValue(createDefaultSettings())
  vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
  Settings = (await import('@/components/Tabs/Settings.vue')).default
})

function mountSettings() {
  return mount(Settings, {
    global: {
      stubs: {
        UAccordion: AccordionStub,
        UBadge: { template: '<span><slot /></span>' },
        UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
        UFormField: { template: '<label><slot /></label>' },
        USwitch: true,
        UInput: true,
        UInputNumber: true,
        UInputTags: true,
        USelectMenu: true,
        UTextarea: true,
        USeparator: true,
        UModal: {
          props: ['open'],
          template: '<div v-if="open"><slot name="body" /><slot name="footer" /></div>',
        },
        KeywordRuleField: { props: ['label'], template: '<div>{{ label }}</div>' },
        ChoiceRuleField: { props: ['label'], template: '<div>{{ label }}</div>' },
        RangeRuleField: { props: ['label'], template: '<div>{{ label }}</div>' },
        Appearance: true,
      },
    },
  })
}

describe('Settings V2 center', () => {
  it('shows all settings groups, save state and validation errors', () => {
    const wrapper = mountSettings()

    const labels = (
      wrapper.getComponent(AccordionStub).props('items') as Array<{ label: string }>
    ).map((item) => item.label)
    expect(labels).toEqual(['投递', '消息', 'AI', '外观', '数据'])
    expect(wrapper.text()).toContain('保存中')
    expect(wrapper.text()).toContain('每日投递上限必须在 1 到 150 之间')
    expect(wrapper.text()).not.toContain('岗位名已启用，但关键词为空')
    expect(wrapper.find('[data-testid="export-settings"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="clear-screening"]').exists()).toBe(true)
  })

  it('wires configuration/statistics transfer and confirmed category clearing', async () => {
    const wrapper = mountSettings()

    await wrapper.get('[data-testid="export-settings"]').trigger('click')
    await wrapper.get('[data-testid="export-statistics"]').trigger('click')
    await wrapper.get('[data-testid="import-settings"]').trigger('click')
    await flushPromises()

    expect(state.exportJson).toHaveBeenCalledTimes(2)
    expect((state.settingsStore as any).importSettings).toHaveBeenCalledOnce()

    await wrapper.get('[data-testid="clear-screening"]').trigger('click')
    await wrapper.get('[data-testid="confirm-data-action"]').trigger('click')
    await flushPromises()

    expect((state.settingsStore as any).clearData).toHaveBeenCalledWith('screening')
    expect((state.helper as any).deliveryRuntime.clearCachedState).toHaveBeenCalledOnce()
  })
})
