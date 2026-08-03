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

let RangeRuleField: (typeof import('@/components/Settings/RangeRuleField.vue'))['default']

beforeAll(async () => {
  RangeRuleField = (await import('@/components/Settings/RangeRuleField.vue')).default
})

describe('RangeRuleField display conversion', () => {
  it('applies an optional display multiplier without changing the stored unit', async () => {
    const rule = reactive<RangeRule>({ enabled: true, min: 7, max: 14 })
    const wrapper = mount(RangeRuleField, {
      props: {
        label: '预算区间',
        fieldLabel: '预算',
        unit: '元',
        step: 1000,
        displayMultiplier: 1000,
        modelValue: rule,
      },
      global: {
        stubs: {
          UFormField: FormFieldStub,
          UInputNumber: InputNumberStub,
          USwitch: true,
        },
      },
    })
    const inputs = wrapper.findAll('input')
    const minInput = inputs[0]!
    const maxInput = inputs[1]!

    expect(wrapper.text()).toContain('最低预算 (元)')
    expect((minInput.element as HTMLInputElement).value).toBe('7000')
    expect((maxInput.element as HTMLInputElement).value).toBe('14000')
    expect(minInput.attributes('data-step')).toBe('1000')

    await minInput.setValue('8000')
    await maxInput.setValue('15000')

    expect(rule).toEqual({ enabled: true, min: 8, max: 15 })
  })
})
