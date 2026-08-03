<script setup lang="ts">
import { computed } from 'vue'

import type { RangeRule } from '@/domain/settings'

const props = withDefaults(
  defineProps<{
    label: string
    fieldLabel?: string
    hint?: string
    unit?: string
    step?: number
    displayMultiplier?: number
    error?: string
  }>(),
  {
    displayMultiplier: 1,
  },
)

const model = defineModel<RangeRule>({ required: true })

function displayedBoundary(boundary: 'min' | 'max') {
  return computed<number | null>({
    get: () => {
      const value = model.value[boundary]
      return value == null ? null : value * props.displayMultiplier
    },
    set: (value) => {
      model.value[boundary] = value == null ? null : value / props.displayMultiplier
    },
  })
}

const displayedMin = displayedBoundary('min')
const displayedMax = displayedBoundary('max')
</script>

<template>
  <div class="bh-control" :data-invalid="Boolean(error)">
    <div class="bh-cluster justify-between">
      <span class="bh-control__label">{{ label }}</span>
      <USwitch v-model="model.enabled" :aria-label="`启用${label}`" />
    </div>
    <p v-if="model.enabled && hint" class="bh-control__hint">{{ hint }}</p>
    <div v-if="model.enabled" class="bh-rule-grid">
      <UFormField :label="`最低${fieldLabel ?? label}${unit ? ` (${unit})` : ''}`">
        <UInputNumber
          v-model="displayedMin"
          :min="0"
          :step="step"
          :aria-invalid="Boolean(error)"
          class="w-full"
        />
      </UFormField>
      <UFormField :label="`最高${fieldLabel ?? label}${unit ? ` (${unit})` : ''}`">
        <UInputNumber
          v-model="displayedMax"
          :min="0"
          :step="step"
          :aria-invalid="Boolean(error)"
          class="w-full"
        />
      </UFormField>
    </div>
    <p v-if="error" class="bh-control__error" role="alert">{{ error }}</p>
  </div>
</template>
