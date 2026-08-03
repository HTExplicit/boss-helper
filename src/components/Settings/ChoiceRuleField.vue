<script setup lang="ts">
import { computed } from 'vue'

import type { ChoiceRule } from '@/domain/settings'

const props = defineProps<{
  label: string
  options?: string[]
  error?: string
}>()

const model = defineModel<ChoiceRule>({ required: true })
const modeItems = [
  { label: '包含', value: 'include' },
  { label: '排除', value: 'exclude' },
]

const optionItems = computed(() => [
  ...new Set(
    [...(props.options ?? []), ...model.value.values].map((value) => value.trim()).filter(Boolean),
  ),
])

function createValue(value: string): void {
  const normalized = value.trim()
  if (!normalized || model.value.values.includes(normalized)) return
  model.value.values = [...model.value.values, normalized]
}
</script>

<template>
  <div class="bh-control" :data-invalid="Boolean(error)">
    <div class="bh-cluster justify-between">
      <span class="bh-control__label">{{ label }}</span>
      <USwitch v-model="model.enabled" :aria-label="`启用${label}`" />
    </div>
    <div v-if="model.enabled" class="bh-rule-grid">
      <USelectMenu
        v-model="model.mode"
        :items="modeItems"
        value-key="value"
        label-key="label"
        :search-input="false"
      />
      <USelectMenu
        v-model="model.values"
        data-testid="choice-values"
        :items="optionItems"
        multiple
        create-item="always"
        :placeholder="`${label}选项`"
        :aria-label="`${label}选项`"
        :aria-invalid="Boolean(error)"
        @create="createValue"
      />
    </div>
    <p v-if="error" class="bh-control__error" role="alert">{{ error }}</p>
  </div>
</template>
