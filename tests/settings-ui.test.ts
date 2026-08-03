import { flushPromises, mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive, ref } from 'vue'

import { createDefaultSettings } from '@/domain/settings'
import type { SettingsV2 } from '@/domain/settings'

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
let settings: SettingsV2
let importSettingsMock: ReturnType<typeof vi.fn>
let clearDataMock: ReturnType<typeof vi.fn>
let clearCachedStateMock: ReturnType<typeof vi.fn>

beforeAll(async () => {
  settings = reactive(createDefaultSettings())
  importSettingsMock = vi.fn()
  clearDataMock = vi.fn().mockResolvedValue(['key-1'])
  clearCachedStateMock = vi.fn().mockResolvedValue(undefined)
  state.settingsStore = {
    settings,
    saveState: reactive({
      status: 'saving',
      revision: 2,
      persistedRevision: 1,
      error: null,
    }),
    legacyMigrationReport: ref({
      version: 1,
      status: 'review-required',
      sourceKey: 'local:web-geek-job-FormData',
      sourceKeys: ['local:web-geek-job-FormData'],
      migratedFields: ['filter.jobTitle', 'filter.jobDescription'],
      reviewItems: [
        { field: 'filter.salary', label: '旧薪资区间', reason: '需要确认新的期望起薪' },
      ],
      migratedAt: 1,
    }),
    validationErrors: ref([]),
    operationalValidationErrors: ref([]),
    deliveryValidationErrors: ref([
      {
        scope: 'delivery',
        field: 'delivery.limit',
        message: '每日投递上限必须在 1 到 150 之间',
      },
    ]),
    exportSettings: vi.fn().mockReturnValue(createDefaultSettings()),
    importSettings: importSettingsMock,
    resetSettings: vi.fn(),
    clearData: clearDataMock,
  }
  state.statistics = { getStatistics: vi.fn().mockResolvedValue('{"t":{},"s":[]}') }
  state.helper = {
    deliveryRuntime: { phase: ref('idle'), clearCachedState: clearCachedStateMock },
  }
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
        UIcon: true,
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

    expect(wrapper.findAll('[data-settings-category]').map((item) => item.text())).toEqual([
      '投递与安全',
      '招呼语',
      '集成服务',
      '隐私与界面',
      '数据',
    ])
    expect(wrapper.get('[data-testid="settings-nav"]').attributes('aria-label')).toBe('设置分类')
    expect(wrapper.text()).toContain('保存中')
    expect(wrapper.text()).toContain('每日投递上限必须在 1 到 150 之间')
    expect(wrapper.text()).not.toContain('岗位名已启用，但关键词为空')
    expect(wrapper.find('[data-testid="export-settings"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="clear-screening"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="legacy-migration-report"]').text()).toContain(
      '已迁移 2 项兼容配置',
    )
    expect(wrapper.get('[data-testid="legacy-migration-report"]').text()).toContain('旧薪资区间')
  })

  it('wires configuration/statistics transfer and confirmed category clearing', async () => {
    const wrapper = mountSettings()

    await wrapper.get('[data-testid="export-settings"]').trigger('click')
    await wrapper.get('[data-testid="export-statistics"]').trigger('click')
    await wrapper.get('[data-testid="import-settings"]').trigger('click')
    await flushPromises()

    expect(state.exportJson).toHaveBeenCalledTimes(2)
    expect(importSettingsMock).toHaveBeenCalledOnce()

    await wrapper.get('[data-testid="clear-screening"]').trigger('click')
    await wrapper.get('[data-testid="confirm-data-action"]').trigger('click')
    await flushPromises()

    expect(clearDataMock).toHaveBeenCalledWith('screening')
    expect(clearCachedStateMock).toHaveBeenCalledOnce()
  })

  it('explains the impact before deleting an AI model that is currently selected', async () => {
    settings.ai.models.push({
      id: 'active-model',
      name: '当前模型',
      baseUrl: 'https://example.test/v1',
      model: 'demo-model',
      apiKey: '',
    })
    settings.ai.filteringModel = 'active-model'
    const wrapper = mountSettings()

    await wrapper.get('[data-testid="remove-model-active-model"]').trigger('click')

    expect(settings.ai.models).toHaveLength(1)
    expect(wrapper.text()).toContain('AI 筛选将停止使用此模型')

    await wrapper.get('[data-testid="confirm-data-action"]').trigger('click')
    expect(settings.ai.models).toHaveLength(0)
    expect(settings.ai.filteringModel).toBe('')
  })

  it('locks task-critical settings and destructive data actions while running', async () => {
    ;(state.helper as any).deliveryRuntime.phase.value = 'delivering'
    const wrapper = mountSettings()

    expect(wrapper.text()).toContain('先回到任务页暂停后再修改')
    expect(wrapper.get('[data-setting-section="delivery"] fieldset').attributes()).toHaveProperty(
      'disabled',
    )
    expect(wrapper.get('[data-testid="import-settings"]').attributes()).toHaveProperty('disabled')
    expect(wrapper.get('[data-testid="clear-screening"]').attributes()).toHaveProperty('disabled')

    ;(state.helper as any).deliveryRuntime.phase.value = 'idle'
  })
})
