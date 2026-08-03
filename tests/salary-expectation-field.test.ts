import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it } from 'vitest'
import { defineComponent, reactive } from 'vue'

import type { RangeRule } from '@/domain/settings'

const InputNumberStub = defineComponent({
  name: 'UInputNumber',
  inheritAttrs: false,
  props: {
    modelValue: { type: Number, default: null },
    step: { type: Number, default: undefined },
  },
  emits: ['update:modelValue'],
  template:
    '<input :value="modelValue ?? \'\'" :data-step="step" @input="$emit(\'update:modelValue\', Number($event.target.value))" />',
})

const FormFieldStub = defineComponent({
  name: 'UFormField',
  props: { label: { type: String, default: '' } },
  template: '<label>{{ label }}<slot /></label>',
})

let SalaryExpectationField: (typeof import('@/components/Settings/SalaryExpectationField.vue'))['default']

beforeAll(async () => {
  SalaryExpectationField = (await import('@/components/Settings/SalaryExpectationField.vue'))
    .default
})

describe('SalaryExpectationField', () => {
  it('edits one yuan-denominated expectation and retires the old upper setting', async () => {
    const rule = reactive<RangeRule>({ enabled: true, min: 20, max: 30 })
    const wrapper = mount(SalaryExpectationField, {
      props: { modelValue: rule },
      global: {
        stubs: {
          UFormField: FormFieldStub,
          UInputNumber: InputNumberStub,
          USwitch: true,
        },
      },
    })

    const input = wrapper.get('input')
    expect(wrapper.text()).toContain('期望起薪（元/月）')
    expect(wrapper.text()).toContain('15–25K、20–25K 会通过')
    expect((input.element as HTMLInputElement).value).toBe('20000')
    expect(input.attributes('data-step')).toBe('1000')

    await input.setValue('22000')

    expect(rule).toEqual({ enabled: true, min: 22, max: null })
  })
})
