import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, reactive, ref } from 'vue'

import { createDefaultSettings } from '@/domain/settings'

const state = vi.hoisted(() => ({
  helper: null as unknown,
  settingsStore: null as unknown,
}))

vi.mock('@/composables/useHelper', () => ({ useHelper: () => state.helper }))
vi.mock('@/composables/useSettings', () => ({ useSettings: () => state.settingsStore }))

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

const ChoiceRuleFieldStub = defineComponent({
  name: 'ChoiceRuleField',
  props: ['label', 'options'],
  template: '<div :data-label="label">{{ label }}</div>',
})

let ScreeningRules: (typeof import('@/components/Tabs/ScreeningRules.vue'))['default']

beforeAll(async () => {
  const settings = reactive(createDefaultSettings())
  settings.filter.company.enabled = true
  settings.filter.education.values = ['0-旧配置学历']
  state.settingsStore = {
    settings,
    saveState: reactive({ status: 'saved', error: null }),
    filterValidationErrors: ref([]),
  }
  state.helper = {
    jobList: ref([
      { experienceName: '3-5年', degreeName: '本科', brand: { stageName: 'B轮' } },
      { experienceName: '1-3年', degreeName: '大专', brand: { stageName: '未融资' } },
    ]),
    deliveryRuntime: {
      phase: ref('idle'),
      canStartScreening: computed(() => true),
      screeningStale: computed(() => false),
      screening: ref(null),
      preScreen: vi.fn().mockResolvedValue(undefined),
    },
  }
  ScreeningRules = (await import('@/components/Tabs/ScreeningRules.vue')).default
})

describe('ScreeningRules', () => {
  it('shows common hard rules and derives exact choice options from current jobs', async () => {
    const wrapper = mount(ScreeningRules, {
      global: {
        stubs: {
          UAccordion: AccordionStub,
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UBadge: { template: '<span><slot /></span>' },
          USeparator: true,
          USwitch: true,
          UInput: true,
          UInputNumber: true,
          UFormField: true,
          KeywordRuleField: { props: ['label'], template: '<div>{{ label }}</div>' },
          RangeRuleField: { props: ['label'], template: '<div>{{ label }}</div>' },
          ChoiceRuleField: ChoiceRuleFieldStub,
        },
      },
    })

    expect(wrapper.text()).toContain('岗位名')
    expect(wrapper.text()).toContain('薪资')
    expect(wrapper.text()).toContain('经验')
    expect(wrapper.text()).toContain('学历')
    expect(wrapper.text()).toContain('高级规则')
    expect(wrapper.text()).toContain('已启用 3')

    const choiceFields = wrapper.findAllComponents(ChoiceRuleFieldStub)
    expect(choiceFields[0]?.props('options')).toEqual(['3-5年', '1-3年'])
    expect(choiceFields[1]?.props('options')).toEqual(['本科', '大专', '0-旧配置学历'])
    const financingOptions = choiceFields
      .find((field) => field.props('label') === '融资阶段')
      ?.props('options')
    expect(financingOptions).toEqual(['B轮', '未融资'])

    await wrapper.get('[data-testid="run-screening"]').trigger('click')
    expect((state.helper as any).deliveryRuntime.preScreen).toHaveBeenCalledOnce()
  })

  it('shows the blocking reason directly on a disabled screening button', () => {
    const store = state.settingsStore as any
    const runtime = (state.helper as any).deliveryRuntime
    store.filterValidationErrors.value = [{ reason: '公司名已启用，但关键词为空' }]
    runtime.canStartScreening = computed(() => false)

    const wrapper = mount(ScreeningRules, {
      global: {
        stubs: {
          UAccordion: AccordionStub,
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UBadge: { template: '<span><slot /></span>' },
          USeparator: true,
          USwitch: true,
          UInput: true,
          UInputNumber: true,
          UFormField: true,
          KeywordRuleField: { props: ['label'], template: '<div>{{ label }}</div>' },
          RangeRuleField: { props: ['label'], template: '<div>{{ label }}</div>' },
          ChoiceRuleField: ChoiceRuleFieldStub,
        },
      },
    })

    const button = wrapper.get('[data-testid="run-screening"]')
    expect(button.attributes()).toHaveProperty('disabled')
    expect(button.text()).toContain('修正筛选配置')

    store.filterValidationErrors.value = []
    runtime.canStartScreening = computed(() => true)
  })
})
