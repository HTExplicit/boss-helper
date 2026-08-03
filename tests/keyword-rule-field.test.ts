import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it } from 'vitest'
import { defineComponent, nextTick, reactive } from 'vue'

import type { KeywordRule } from '@/domain/filtering'

const TextareaStub = defineComponent({
  name: 'UTextarea',
  inheritAttrs: false,
  props: { modelValue: { type: String, default: '' } },
  emits: ['update:modelValue', 'blur'],
  template:
    '<textarea data-testid="keyword-input" :value="modelValue" v-bind="$attrs" @input="$emit(\'update:modelValue\', $event.target.value)" @blur="$emit(\'blur\')" />',
})

let KeywordRuleField: (typeof import('@/components/Settings/KeywordRuleField.vue'))['default']

beforeAll(async () => {
  KeywordRuleField = (await import('@/components/Settings/KeywordRuleField.vue')).default
})

function mountField(rule: KeywordRule) {
  return mount(KeywordRuleField, {
    props: { label: '岗位名', modelValue: rule },
    global: {
      stubs: {
        UTextarea: TextareaStub,
        USwitch: true,
        USelectMenu: true,
      },
    },
  })
}

describe('KeywordRuleField', () => {
  it('synchronizes typed keywords immediately without requiring Enter', async () => {
    const rule = reactive<KeywordRule>({
      enabled: true,
      mode: 'include',
      match: 'any',
      keywords: [],
    })
    const wrapper = mountField(rule)

    await wrapper
      .get('[data-testid="keyword-input"]')
      .setValue('前端工程师，Vue\n前端工程师; TypeScript')

    expect(rule.keywords).toEqual(['前端工程师', 'Vue', 'TypeScript'])
    expect(wrapper.text()).not.toContain('岗位名已启用，但关键词为空')
  })

  it('normalizes on blur and follows restored persisted values', async () => {
    const rule = reactive<KeywordRule>({
      enabled: true,
      mode: 'include',
      match: 'any',
      keywords: ['Vue'],
    })
    const wrapper = mountField(rule)
    const input = wrapper.get('[data-testid="keyword-input"]')

    await input.setValue('Vue, TypeScript, Vue')
    await input.trigger('blur')
    expect((input.element as HTMLTextAreaElement).value).toBe('Vue\nTypeScript')

    rule.keywords = ['Java', 'Spring']
    await nextTick()
    expect((input.element as HTMLTextAreaElement).value).toBe('Java\nSpring')
  })
})
