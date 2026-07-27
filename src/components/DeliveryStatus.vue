<script setup lang="ts">
import { computed } from 'vue'

import { useHelper } from '@/composables/useHelper'
import type { DeliveryPhase } from '@/domain/delivery'

const helper = useHelper()
const runtime = helper.deliveryRuntime

const phaseLabels: Record<DeliveryPhase, string> = {
  idle: '空闲',
  screening: '预筛选中',
  ready: '可投递',
  confirming: '待确认',
  countdown: '倒计时',
  delivering: '投递中',
  paused: '已暂停',
  reviewing: '等待人工复核',
  completed: '已完成',
  error: '错误',
}

const phaseLabel = computed(() => phaseLabels[runtime.phase.value])
const currentPosition = computed(() => {
  const snapshot = runtime.sessionSnapshot.value
  if (!snapshot || snapshot.jobKeys.length === 0) return null
  return `${Math.min(snapshot.currentIndex + 1, snapshot.jobKeys.length)}/${snapshot.jobKeys.length}`
})
const statusMessage = computed(
  () => runtime.error.value ?? runtime.sessionSnapshot.value?.pauseReason ?? null,
)
</script>

<template>
  <section
    data-testid="delivery-status"
    class="mt-3 border-y border-default py-2 flex flex-col gap-2"
  >
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <UBadge color="neutral" variant="subtle">{{ phaseLabel }}</UBadge>
      <span v-if="currentPosition">当前 {{ currentPosition }}</span>
      <span>通过 {{ runtime.counts.value.passed }}</span>
      <span>待复核 {{ runtime.counts.value.review }}</span>
      <span>排除 {{ runtime.counts.value.excluded }}</span>
      <span v-if="runtime.counts.value.screeningErrors > 0">
        筛选错误 {{ runtime.counts.value.screeningErrors }}
      </span>
      <span>成功 {{ runtime.counts.value.succeeded }}</span>
      <span>失败 {{ runtime.counts.value.failed }}</span>
      <span v-if="runtime.sessionSnapshot.value?.countdownRemaining">
        {{ runtime.sessionSnapshot.value.countdownRemaining }} 秒
      </span>
    </div>
    <UProgress
      v-if="runtime.sessionSnapshot.value"
      :value="runtime.sessionSnapshot.value.progress"
      size="xs"
    />
    <p v-if="statusMessage" class="text-sm text-error break-words">
      {{ statusMessage }}
    </p>
  </section>
</template>
