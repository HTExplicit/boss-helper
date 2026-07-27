<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import JobCards from '@/components/JobCards.vue'
import { useHelper } from '@/composables/useHelper'
import { useSettings } from '@/composables/useSettings'
import type { DeliveryPhase } from '@/domain/delivery'

type ResultView = 'all' | 'pass' | 'review' | 'exclude'

const helper = useHelper()
const runtime = helper.deliveryRuntime
const settings = useSettings().settings
const confirmationOpen = runtime.confirmationOpen
const actionError = ref<string | null>(null)

const phaseLabels: Record<DeliveryPhase, string> = {
  idle: '等待筛选',
  screening: '筛选中',
  ready: '可投递',
  confirming: '等待确认',
  countdown: '倒计时',
  delivering: '投递中',
  paused: '已暂停',
  reviewing: '等待人工复核',
  completed: '已完成',
  error: '任务错误',
}

function defaultResultView(): ResultView {
  if (!runtime.screening.value) return 'all'
  return settings.filter.showExcluded ? 'all' : 'pass'
}

const activeResult = ref<ResultView>(defaultResultView())
watch(
  () => runtime.screening.value?.createdAt,
  () => {
    activeResult.value = defaultResultView()
  },
)

const resultViews = computed(() => [
  { value: 'all' as const, label: '全部', count: helper.jobList.value.length },
  { value: 'pass' as const, label: '合格', count: runtime.counts.value.passed },
  { value: 'review' as const, label: '待复核', count: runtime.counts.value.review },
  { value: 'exclude' as const, label: '排除', count: runtime.counts.value.excluded },
])
const visibleJobs = computed(() => runtime.jobsForResult(activeResult.value))
const primaryReasons = computed(() =>
  [...(runtime.screening.value?.primaryReasons ?? [])].sort(
    (left, right) =>
      right.count - left.count || left.ruleName.localeCompare(right.ruleName, 'zh-CN'),
  ),
)
const currentPosition = computed(() => {
  const snapshot = runtime.sessionSnapshot.value
  if (!snapshot || snapshot.jobKeys.length === 0) return null
  return `${Math.min(snapshot.currentIndex + 1, snapshot.jobKeys.length)}/${snapshot.jobKeys.length}`
})
const statusMessage = computed(
  () => runtime.error.value ?? runtime.sessionSnapshot.value?.pauseReason ?? null,
)
const deliveryDisabledReason = computed(() => {
  const snapshot = runtime.screening.value
  if (!snapshot) return '请先运行筛选'
  if (runtime.screeningStale.value) return '请重新筛选'
  if (snapshot.configurationErrors.length > 0) return '修正筛选配置'
  if (runtime.remainingDeliveryAllowance.value <= 0) return '投递配额已用完'
  if (runtime.phase.value === 'completed') return '任务已完成'
  if (runtime.counts.value.passed <= 0) return '无合格岗位'
  return '当前不可投递'
})
const reviewContinueDisabled = computed(
  () => runtime.counts.value.review > 0 || runtime.screeningStale.value,
)
const reviewContinueLabel = computed(() => {
  if (runtime.screeningStale.value) return '请重新筛选'
  if (runtime.counts.value.review > 0) return `待处理 ${runtime.counts.value.review} 项`
  return '继续投递'
})

async function run(action: () => Promise<void> | void): Promise<void> {
  actionError.value = null
  try {
    await action()
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <section class="flex flex-col gap-4 py-2" aria-label="筛选结果与投递任务">
    <div
      v-if="runtime.screeningStale.value"
      class="border-l-2 border-warning pl-3 text-sm text-warning"
    >
      筛选结果待更新，投递和人工复核已禁用
    </div>
    <div
      v-if="runtime.screening.value?.configurationErrors.length"
      class="border-l-2 border-error pl-3 text-sm text-error"
    >
      <div v-for="error in runtime.screening.value.configurationErrors" :key="error.ruleId">
        {{ error.reason }}
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-3 border-y border-default py-3">
      <strong class="text-sm">筛选结果</strong>
      <UButtonGroup aria-label="结果视图" size="sm">
        <UButton
          v-for="item in resultViews"
          :key="item.value"
          :data-testid="`result-view-${item.value}`"
          :color="activeResult === item.value ? 'primary' : 'neutral'"
          :variant="activeResult === item.value ? 'solid' : 'outline'"
          @click="activeResult = item.value"
        >
          {{ item.label }} {{ item.count }}
        </UButton>
      </UButtonGroup>
      <span class="ml-auto text-xs text-muted">当前显示 {{ visibleJobs.length }}</span>
    </div>

    <div v-if="primaryReasons.length" class="border-b border-default pb-3 flex flex-col gap-2">
      <strong class="text-sm">原因排行</strong>
      <div class="flex flex-wrap gap-2">
        <UBadge
          v-for="reason in primaryReasons"
          :key="`${reason.result}:${reason.ruleId}`"
          :color="reason.result === 'review' ? 'warning' : 'error'"
          variant="subtle"
        >
          {{ reason.ruleName }} {{ reason.count }}
        </UBadge>
      </div>
    </div>

    <JobCards v-if="visibleJobs.length" :jobs="visibleJobs" />
    <p v-else class="py-8 text-center text-sm text-muted">当前视图没有岗位</p>

    <section class="border-y border-default py-3 flex flex-col gap-3" aria-label="投递任务控制">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <UBadge color="neutral" variant="subtle">{{ phaseLabels[runtime.phase.value] }}</UBadge>
        <span v-if="currentPosition">当前 {{ currentPosition }}</span>
        <span>成功 {{ runtime.counts.value.succeeded }}</span>
        <span>失败 {{ runtime.counts.value.failed }}</span>
        <span>剩余配额 {{ runtime.remainingDeliveryAllowance.value }}</span>
        <span v-if="runtime.sessionSnapshot.value?.countdownRemaining">
          {{ runtime.sessionSnapshot.value.countdownRemaining }} 秒
        </span>
      </div>

      <UProgress
        v-if="runtime.sessionSnapshot.value"
        :value="runtime.sessionSnapshot.value.progress"
        size="xs"
      />
      <p v-if="statusMessage" class="text-sm break-words text-warning">{{ statusMessage }}</p>
      <p v-if="actionError" class="text-sm text-error break-words">{{ actionError }}</p>

      <div class="flex flex-wrap items-center gap-2">
        <UButton
          v-if="['idle', 'ready', 'completed', 'error'].includes(runtime.phase.value)"
          data-testid="request-delivery"
          icon="i-lucide-send"
          :color="runtime.canStartDelivery.value ? 'success' : 'neutral'"
          :disabled="!runtime.canStartDelivery.value"
          @click="run(() => runtime.requestDelivery())"
        >
          {{ runtime.canStartDelivery.value ? '开始投递' : deliveryDisabledReason }}
        </UButton>
        <UButton
          v-else-if="runtime.phase.value === 'screening'"
          icon="i-lucide-loader-circle"
          color="neutral"
          disabled
          loading
        >
          筛选中
        </UButton>
        <UButton
          v-else-if="runtime.phase.value === 'confirming'"
          icon="i-lucide-circle-help"
          color="neutral"
          disabled
        >
          等待确认
        </UButton>
        <UButton
          v-else-if="runtime.phase.value === 'countdown'"
          icon="i-lucide-x"
          color="warning"
          @click="run(() => runtime.cancelCountdown())"
        >
          取消倒计时
        </UButton>
        <UButton
          v-else-if="runtime.phase.value === 'delivering'"
          icon="i-lucide-pause"
          color="warning"
          @click="run(() => runtime.pause())"
        >
          暂停
        </UButton>
        <UButton
          v-else-if="runtime.phase.value === 'paused'"
          icon="i-lucide-play"
          color="primary"
          @click="run(() => runtime.resume())"
        >
          继续
        </UButton>
        <UButton
          v-else-if="runtime.phase.value === 'reviewing'"
          data-testid="continue-review"
          icon="i-lucide-list-checks"
          color="primary"
          :disabled="reviewContinueDisabled"
          @click="run(() => runtime.continueAfterReview())"
        >
          {{ reviewContinueLabel }}
        </UButton>
        <UButton
          v-if="['paused', 'countdown', 'delivering', 'reviewing'].includes(runtime.phase.value)"
          icon="i-lucide-square"
          color="error"
          variant="subtle"
          @click="run(() => runtime.terminate())"
        >
          终止
        </UButton>
      </div>
    </section>

    <UModal v-model:open="confirmationOpen" title="确认投递">
      <template #body>
        <div class="grid grid-cols-2 gap-3 text-sm">
          <span>合格 {{ runtime.counts.value.passed }}</span>
          <span>待复核 {{ runtime.counts.value.review }}</span>
          <span>排除 {{ runtime.counts.value.excluded }}</span>
          <span>配置错误 {{ runtime.counts.value.screeningErrors }}</span>
          <span>剩余配额 {{ runtime.remainingDeliveryAllowance.value }}</span>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="subtle"
            @click="run(() => runtime.cancelConfirmation())"
          >
            取消
          </UButton>
          <UButton
            data-testid="confirm-delivery"
            icon="i-lucide-check"
            color="success"
            @click="run(() => runtime.confirmDelivery())"
          >
            确认投递
          </UButton>
        </div>
      </template>
    </UModal>
  </section>
</template>
