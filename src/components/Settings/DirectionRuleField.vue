<script setup lang="ts">
import { ref, watch } from 'vue'

import type { DirectionRuleSettings, DirectionScope } from '@/domain/settings'

const props = defineProps<{
  error?: string
}>()

const model = defineModel<DirectionRuleSettings>({ required: true })
const targetDraft = ref(model.value.targetKeywords.join('\n'))
const excludeDraft = ref(model.value.excludeKeywords.join('\n'))

const scopeOptions: Array<{ value: DirectionScope; label: string }> = [
  { value: 'job-title', label: '岗位标题' },
  { value: 'skills', label: '技能标签' },
  { value: 'job-description', label: '岗位详情' },
]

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

function updateKeywords(kind: 'target' | 'exclude', value: string): void {
  const keywords = parseKeywords(value)
  if (kind === 'target') {
    targetDraft.value = value
    if (!sameKeywords(model.value.targetKeywords, keywords)) model.value.targetKeywords = keywords
    return
  }
  excludeDraft.value = value
  if (!sameKeywords(model.value.excludeKeywords, keywords)) model.value.excludeKeywords = keywords
}

function normalizeDraft(kind: 'target' | 'exclude'): void {
  if (kind === 'target') targetDraft.value = model.value.targetKeywords.join('\n')
  else excludeDraft.value = model.value.excludeKeywords.join('\n')
}

function changeScope(scope: DirectionScope, event: Event): void {
  const checked = (event.currentTarget as HTMLInputElement).checked
  const scopes = new Set(model.value.excludeScopes)
  if (checked) scopes.add(scope)
  else scopes.delete(scope)
  model.value.excludeScopes = scopeOptions
    .map((item) => item.value)
    .filter((item) => scopes.has(item))
}

watch(
  () => model.value.targetKeywords,
  (keywords) => {
    if (!sameKeywords(parseKeywords(targetDraft.value), keywords)) {
      targetDraft.value = keywords.join('\n')
    }
  },
  { deep: true },
)
watch(
  () => model.value.excludeKeywords,
  (keywords) => {
    if (!sameKeywords(parseKeywords(excludeDraft.value), keywords)) {
      excludeDraft.value = keywords.join('\n')
    }
  },
  { deep: true },
)

function fieldError(): string | undefined {
  if (props.error) return props.error
  if (model.value.enabled && model.value.targetKeywords.length === 0) {
    return '岗位方向已启用，但目标词为空'
  }
  if (
    model.value.enabled &&
    model.value.excludeKeywords.length > 0 &&
    model.value.excludeScopes.length === 0
  ) {
    return '已配置排除词，请至少选择一个检查范围'
  }
  return undefined
}
</script>

<template>
  <div class="bh-control bh-direction-rule" :data-invalid="Boolean(fieldError())">
    <div class="bh-cluster justify-between">
      <div>
        <span class="bh-control__label">统一岗位方向</span>
        <p class="bh-control__hint">标题必须命中目标词；排除词默认检查标题、技能与岗位详情。</p>
      </div>
      <USwitch v-model="model.enabled" aria-label="启用统一岗位方向" />
    </div>

    <div v-if="model.enabled" class="bh-direction-rule__fields">
      <UFormField label="目标词（岗位标题至少命中一个）">
        <UTextarea
          :model-value="targetDraft"
          :rows="4"
          placeholder="例如：前端工程师、Vue、Web 前端"
          aria-label="岗位方向目标词"
          :aria-invalid="Boolean(fieldError())"
          @update:model-value="updateKeywords('target', $event)"
          @blur="normalizeDraft('target')"
        />
      </UFormField>
      <UFormField label="排除词（任意命中即排除，可留空）">
        <UTextarea
          :model-value="excludeDraft"
          :rows="4"
          placeholder="例如：销售、主播、外包驻场"
          aria-label="岗位方向排除词"
          :aria-invalid="Boolean(fieldError())"
          @update:model-value="updateKeywords('exclude', $event)"
          @blur="normalizeDraft('exclude')"
        />
      </UFormField>
      <fieldset class="bh-scope-options">
        <legend class="bh-control__label">排除词检查范围</legend>
        <label v-for="item in scopeOptions" :key="item.value" class="bh-check-option">
          <input
            type="checkbox"
            :checked="model.excludeScopes.includes(item.value)"
            @change="changeScope(item.value, $event)"
          />
          <span>{{ item.label }}</span>
        </label>
      </fieldset>
    </div>
    <p v-if="fieldError()" class="bh-control__error" role="alert">{{ fieldError() }}</p>
  </div>
</template>
