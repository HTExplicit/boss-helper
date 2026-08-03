<script setup lang="ts">
import { computed } from 'vue'

import type { RangeRule } from '@/domain/settings'

defineProps<{
  error?: string
}>()

const model = defineModel<RangeRule>({ required: true })

const displayedExpectation = computed<number | null>({
  get: () => (model.value.min == null ? null : model.value.min * 1000),
  set: (value) => {
    model.value.min = value == null ? null : value / 1000
    // `max` belonged to the retired salary-range UI. Keep the V2 shape while
    // ensuring a newly edited expectation has one unambiguous threshold.
    model.value.max = null
  },
})
</script>

<template>
  <div class="bh-control bh-salary-expectation" :data-invalid="Boolean(error)">
    <div class="bh-cluster justify-between">
      <div>
        <span class="bh-control__label">期望起薪</span>
        <p class="bh-control__hint">只要岗位最高薪资达到你的期望起薪，就视为薪资合格。</p>
      </div>
      <USwitch v-model="model.enabled" aria-label="启用期望起薪" />
    </div>
    <UFormField v-if="model.enabled" label="期望起薪（元/月）" :error="error">
      <UInputNumber
        v-model="displayedExpectation"
        class="w-full"
        :min="0"
        :step="1000"
        placeholder="例如 20000"
        :aria-invalid="Boolean(error)"
      />
    </UFormField>
    <p v-if="model.enabled" class="bh-salary-expectation__example">
      例如设置 20,000 元：15–25K、20–25K 会通过，10–19K 会排除。
    </p>
    <p v-if="error" class="bh-control__error" role="alert">{{ error }}</p>
  </div>
</template>
