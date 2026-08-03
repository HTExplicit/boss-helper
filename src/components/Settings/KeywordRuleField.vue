<script setup lang="ts">
import { ref, watch } from 'vue'

import type { KeywordRule } from '@/domain/filtering'

const props = defineProps<{
  label: string
  hint?: string
  error?: string
}>()

const model = defineModel<KeywordRule>({ required: true })
const draft = ref(model.value.keywords.join('\n'))

function parseKeywords(value: string): string[] {
  const seen = new Set<string>()
  const keywords: string[] = []
  for (const part of value.split(/[\n,，;；]+/u)) {
    const keyword = part.trim()
    if (!keyword || seen.has(keyword)) continue
    seen.add(keyword)
    keywords.push(keyword)
  }
  return keywords
}

function sameKeywords(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function updateDraft(value: string): void {
  draft.value = value
  const keywords = parseKeywords(value)
  if (!sameKeywords(model.value.keywords, keywords)) model.value.keywords = keywords
}

function normalizeDraft(): void {
  draft.value = model.value.keywords.join('\n')
}

watch(
  () => model.value.keywords,
  (keywords) => {
    if (!sameKeywords(parseKeywords(draft.value), keywords)) draft.value = keywords.join('\n')
  },
  { deep: true },
)

const fieldError = () =>
  props.error ??
  (model.value.enabled && model.value.keywords.length === 0
    ? `${props.label}已启用，但关键词为空`
    : undefined)
const modeItems = [
  { label: '包含', value: 'include' },
  { label: '排除', value: 'exclude' },
]
const matchItems = [
  { label: '任意命中', value: 'any' },
  { label: '全部命中', value: 'all' },
]
</script>

<template>
  <div class="bh-control" :data-invalid="Boolean(fieldError())">
    <div class="bh-cluster justify-between">
      <span class="bh-control__label">{{ label }}</span>
      <USwitch v-model="model.enabled" :aria-label="`启用${label}`" />
    </div>
    <p v-if="hint" class="bh-control__hint">{{ hint }}</p>
    <div v-if="model.enabled" class="bh-rule-grid">
      <USelectMenu
        v-model="model.mode"
        :items="modeItems"
        value-key="value"
        label-key="label"
        :search-input="false"
      />
      <USelectMenu
        v-model="model.match"
        :items="matchItems"
        value-key="value"
        label-key="label"
        :search-input="false"
      />
      <UTextarea
        :model-value="draft"
        :rows="3"
        :placeholder="`${label}关键词，每行一个`"
        :aria-label="`${label}关键词`"
        :aria-invalid="Boolean(fieldError())"
        @update:model-value="updateDraft"
        @blur="normalizeDraft"
      />
    </div>
    <p v-if="fieldError()" class="bh-control__error" role="alert">{{ fieldError() }}</p>
  </div>
</template>
