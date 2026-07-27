<script setup lang="ts">
import type { ChoiceRule } from '@/domain/settings'

defineProps<{
  label: string
}>()

const model = defineModel<ChoiceRule>({ required: true })
const modeItems = [
  { label: '包含', value: 'include' },
  { label: '排除', value: 'exclude' },
]
</script>

<template>
  <div class="border-b border-default pb-3 flex flex-col gap-2">
    <div class="flex items-center justify-between gap-3">
      <span class="text-sm font-medium">{{ label }}</span>
      <USwitch v-model="model.enabled" :aria-label="`启用${label}`" />
    </div>
    <div v-if="model.enabled" class="grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-2">
      <USelectMenu
        v-model="model.mode"
        :items="modeItems"
        value-key="value"
        label-key="label"
        :search-input="false"
      />
      <UInputTags v-model="model.values" :placeholder="`${label}选项`" />
    </div>
  </div>
</template>
