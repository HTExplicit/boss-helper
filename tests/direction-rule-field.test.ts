import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it } from 'vitest'
import { defineComponent, reactive } from 'vue'

import type { DirectionRuleSettings } from '@/domain/settings'

const TextareaStub = defineComponent({
  name: 'UTextarea',
  inheritAttrs: false,
  props: { modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  template:
    '<textarea v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
})

const FormFieldStub = defineComponent({
  name: 'UFormField',
  props: { label: { type: String, default: '' } },
  template: '<label><span>{{ label }}</span><slot /></label>',
})

let DirectionRuleField: (typeof import('@/components/Settings/DirectionRuleField.vue'))['default']

beforeAll(async () => {
  DirectionRuleField = (await import('@/components/Settings/DirectionRuleField.vue')).default
})

describe('DirectionRuleField', () => {
  it('edits target and exclusion words while keeping the default three exclusion scopes visible', async () => {
    const rule = reactive<DirectionRuleSettings>({
      enabled: true,
      targetKeywords: ['前端', 'Vue'],
      excludeKeywords: ['销售'],
      excludeScopes: ['job-title', 'skills', 'job-description'],
    })
    const wrapper = mount(DirectionRuleField, {
      props: { modelValue: rule },
      global: {
        stubs: {
          UFormField: FormFieldStub,
          UTextarea: TextareaStub,
          USwitch: true,
        },
      },
    })

    const targetTextarea = wrapper.get('textarea[aria-label="岗位方向目标词"]')
    const excludeTextarea = wrapper.get('textarea[aria-label="岗位方向排除词"]')
    const checkboxes = wrapper.findAll('input[type="checkbox"]')
    expect((targetTextarea.element as HTMLTextAreaElement).value).toBe('前端\nVue')
    expect((excludeTextarea.element as HTMLTextAreaElement).value).toBe('销售')
    expect(checkboxes).toHaveLength(3)
    const detailScope = checkboxes[2]
    if (!detailScope) throw new Error('岗位详情范围复选框缺失')

    await targetTextarea.setValue('前端，React\n前端')
    await excludeTextarea.setValue('销售；主播')
    await detailScope.setValue(false)

    expect(rule.targetKeywords).toEqual(['前端', 'React'])
    expect(rule.excludeKeywords).toEqual(['销售', '主播'])
    expect(rule.excludeScopes).toEqual(['job-title', 'skills'])
  })
})
