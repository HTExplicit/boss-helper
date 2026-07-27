<script setup lang="ts">
import type { RangeRule } from '@/domain/settings'

defineProps<{
  label: string
  unit?: string
}>()

const model = defineModel<RangeRule>({ required: true })
</script>

<template>
  <div class="border-b border-default pb-3 flex flex-col gap-2">
    <div class="flex items-center justify-between gap-3">
      <span class="text-sm font-medium">{{ label }}</span>
      <USwitch v-model="model.enabled" :aria-label="`启用${label}`" />
    </div>
    <div v-if="model.enabled" class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <UFormField :label="`最低${label}${unit ? ` (${unit})` : ''}`">
        <UInputNumber v-model="model.min" :min="0" class="w-full" />
      </UFormField>
      <UFormField :label="`最高${label}${unit ? ` (${unit})` : ''}`">
        <UInputNumber v-model="model.max" :min="0" class="w-full" />
      </UFormField>
    </div>
  </div>
</template>
