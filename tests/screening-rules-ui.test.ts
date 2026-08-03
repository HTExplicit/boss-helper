import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, nextTick, reactive, ref } from 'vue'

import { createDefaultSettings } from '@/domain/settings'
import type { ValidationIssue } from '@/domain/validation'
import { TaskWorkspaceKey } from '@/features/task/useTaskWorkspace'

import { createTaskControllerMock } from './mocks/task-workspace'

const FieldStub = defineComponent({
  inheritAttrs: true,
  props: ['label', 'modelValue', 'options', 'error'],
  template:
    '<label><span>{{ label || "核心条件" }}</span><input :aria-label="label || \'核心条件\'" /><small v-if="error">{{ error }}</small></label>',
})
const DirectionStub = defineComponent({
  inheritAttrs: true,
  props: ['modelValue', 'error'],
  template: '<label><span>岗位方向</span><input aria-label="岗位方向目标词" /></label>',
})
const SalaryStub = defineComponent({
  inheritAttrs: true,
  props: ['modelValue', 'error'],
  template: '<label><span>期望起薪</span><input aria-label="期望起薪（元/月）" /></label>',
})

let ScreeningRules: (typeof import('@/components/Tabs/ScreeningRules.vue'))['default']

beforeAll(async () => {
  ScreeningRules = (await import('@/components/Tabs/ScreeningRules.vue')).default
})

function mountRules(options?: { issues?: ValidationIssue[]; source?: string; locked?: boolean }) {
  const settings = reactive(createDefaultSettings())
  settings.filter.education.values = ['旧配置学历']
  const helper = {
    sourceState: ref(options?.source ?? 'ready'),
    jobList: ref([
      { experienceName: '3-5年', degreeName: '本科', brand: { stageName: 'B轮' } },
      { experienceName: '1-3年', degreeName: '大专', brand: { stageName: '未融资' } },
    ]),
    deliveryRuntime: {
      phase: ref('idle'),
      screening: ref(null),
      screeningStale: ref(false),
    },
  }
  const requestApplyAndScreen = vi.fn().mockResolvedValue(undefined)
  const controller = createTaskControllerMock(
    helper,
    { settings },
    {
      taskLocked: computed(() => options?.locked ?? false),
      draftDirty: computed(() => true),
      draftIssues: computed(() => options?.issues ?? []),
      requestApplyAndScreen,
    },
  )
  if (options?.issues?.length) {
    requestApplyAndScreen.mockImplementation(async () => {
      controller.applyError.value = options.issues![0]!.message
    })
  }

  const wrapper = mount(ScreeningRules, {
    global: {
      provide: { [TaskWorkspaceKey as symbol]: controller },
      stubs: {
        UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
        UIcon: true,
        USwitch: { template: '<button type="button"><slot /></button>' },
        UInput: { template: '<input />' },
        UInputNumber: { template: '<input />' },
        UFormField: { template: '<label v-bind="$attrs"><slot /></label>' },
        USelectMenu: true,
        UTextarea: { template: '<textarea />' },
        USlideover: {
          props: ['open'],
          template: '<div v-if="open" data-testid="advanced-drawer"><slot name="body" /></div>',
        },
        UModal: {
          props: ['open'],
          template: '<div v-if="open"><slot name="body" /><slot name="footer" /></div>',
        },
        KeywordRuleField: FieldStub,
        DirectionRuleField: DirectionStub,
        RangeRuleField: FieldStub,
        SalaryExpectationField: SalaryStub,
        ChoiceRuleField: FieldStub,
      },
    },
  })
  return { wrapper, controller, requestApplyAndScreen }
}

describe('ScreeningRules', () => {
  it('leads with direction, highest-salary expectation and staged advanced filters', async () => {
    const { wrapper, controller, requestApplyAndScreen } = mountRules()

    expect(wrapper.text()).toContain('设置真正愿意投递的岗位')
    expect(wrapper.text()).toContain('岗位方向')
    expect(wrapper.text()).toContain('期望起薪')
    expect(wrapper.text()).toContain('排除已沟通')
    expect(wrapper.text()).toContain('排除历史 HR')
    expect(wrapper.text()).toContain('条件只在点击主按钮后一次保存并生效')

    await wrapper.get('.bh-more-rules').trigger('click')
    await nextTick()
    expect(controller.advancedOpen.value).toBe(true)
    expect(wrapper.get('[data-testid="advanced-drawer"]').text()).toContain('岗位名精细规则')

    await wrapper.get('[data-testid="run-screening"]').trigger('click')
    expect(requestApplyAndScreen).toHaveBeenCalledOnce()
  })

  it('opens the owning advanced group and focuses an invalid field', async () => {
    const issue: ValidationIssue = {
      scope: 'screening',
      field: 'filter.company',
      ruleId: 'company',
      message: '公司名已启用，但关键词为空',
    }
    const { wrapper, controller } = mountRules({ issues: [issue] })

    await wrapper.get('[data-testid="run-screening"]').trigger('click')
    await nextTick()

    expect(controller.advancedOpen.value).toBe(true)
    expect(wrapper.get('[data-rule-panel="company"]').text()).toContain('公司名')
    expect(wrapper.get('[role="alert"]').text()).toContain(issue.message)
  })

  it('disables the primary action only when the source or active task blocks it', () => {
    expect(
      mountRules({ source: 'loading' }).wrapper.get('[data-testid="run-screening"]').attributes(),
    ).toHaveProperty('disabled')
    expect(
      mountRules({ locked: true }).wrapper.get('[data-testid="run-screening"]').attributes(),
    ).toHaveProperty('disabled')
    expect(
      mountRules().wrapper.get('[data-testid="run-screening"]').attributes(),
    ).not.toHaveProperty('disabled')
  })
})
