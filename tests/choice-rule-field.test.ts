import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent } from 'vue'

import ChoiceRuleField from '@/components/Settings/ChoiceRuleField.vue'
import type { ChoiceRule } from '@/domain/settings'

const SelectMenuStub = defineComponent({
  name: 'USelectMenu',
  props: {
    modelValue: { type: [String, Array], default: undefined },
    items: { type: Array, default: () => [] },
    multiple: Boolean,
    createItem: { type: [Boolean, String, Object], default: false },
  },
  emits: ['update:modelValue', 'create'],
  template:
    '<button type="button" data-testid="select-menu" @click="$emit(\'create\', \'硕士\')" />',
})

describe('ChoiceRuleField', () => {
  it('uses a createable multi-select and keeps configured custom values in the option list', async () => {
    const rule: ChoiceRule = {
      enabled: true,
      mode: 'include',
      values: ['本科', '自定义学历'],
    }
    const wrapper = mount(ChoiceRuleField, {
      props: {
        label: '学历',
        options: ['本科', '大专'],
        modelValue: rule,
      },
      global: {
        stubs: {
          USelectMenu: SelectMenuStub,
          USwitch: true,
        },
      },
    })

    const valueMenu = wrapper
      .findAllComponents(SelectMenuStub)
      .find((component) => component.props('multiple'))

    expect(valueMenu).toBeDefined()
    expect(valueMenu?.props('createItem')).toBe('always')
    expect(valueMenu?.props('items')).toEqual(['本科', '大专', '自定义学历'])

    await valueMenu?.trigger('click')

    expect(rule.values).toEqual(['本科', '自定义学历', '硕士'])
  })
})
