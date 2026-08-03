<script setup lang="ts">
import { computed, ref } from 'vue'

import type { DeliveryPhase } from '@/domain/delivery'
import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

import ScreeningResults from './ScreeningResults.vue'

const emit = defineEmits<{
  startNew: []
  openActivity: []
  editConfiguration: []
}>()

const controller = useTaskWorkspaceController()
const helper = controller.helper
const runtime = controller.runtime
const actionError = ref<string | null>(null)

const phaseLabels: Record<DeliveryPhase, string> = {
  idle: '等待筛选',
  screening: '筛选中',
  ready: '可投递',
  confirming: '等待确认',
  countdown: '启动倒计时',
  delivering: '正在投递',
  paused: '已暂停',
  reviewing: '等待人工复核',
  completed: '任务已完成',
  error: '任务错误',
}
const phaseStates: Record<DeliveryPhase, 'pass' | 'review' | 'exclude' | 'info' | undefined> = {
  idle: undefined,
  screening: 'info',
  ready: 'pass',
  confirming: 'review',
  countdown: 'review',
  delivering: 'info',
  paused: 'review',
  reviewing: 'review',
  completed: 'pass',
  error: 'exclude',
}
const snapshot = computed(() => runtime.sessionSnapshot.value)
const currentJob = computed(() => {
  const key = snapshot.value?.currentJobKey
  return key ? (helper.jobList.value.find((job) => job.key === key) ?? null) : null
})
const queueRemaining = computed(() => {
  if (!snapshot.value) return runtime.counts.value.selected
  return Math.max(0, snapshot.value.jobKeys.length - snapshot.value.processedCount)
})
const recentLogs = computed(() => [...helper.logs.value].slice(-5).reverse())
const statusMessage = computed(() => runtime.error.value ?? snapshot.value?.pauseReason ?? null)
const reviewContinueDisabled = computed(
  () => runtime.counts.value.review > 0 || runtime.screeningStale.value,
)
const reviewContinueLabel = computed(() => {
  if (runtime.screeningStale.value) return '结果已失效'
  if (runtime.counts.value.review > 0) return `还有 ${runtime.counts.value.review} 个待复核`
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
  <section class="bh-delivery-monitor" data-task-view="delivery">
    <template v-if="runtime.phase.value === 'completed'">
      <div class="bh-completion-hero">
        <div class="bh-completion-hero__icon">
          <UIcon name="i-lucide-check" aria-hidden="true" />
        </div>
        <span class="bh-eyebrow">任务完成</span>
        <h2>本次投递已结束</h2>
        <p>只有明确成功的岗位才已写入公司与 HR 去重记录。</p>
      </div>
      <div class="bh-metric-grid bh-metric-grid--three">
        <div class="bh-metric">
          <span>投递成功</span><strong>{{ runtime.counts.value.succeeded }}</strong>
        </div>
        <div class="bh-metric">
          <span>未成功</span><strong>{{ runtime.counts.value.failed }}</strong>
        </div>
        <div class="bh-metric">
          <span>今日剩余</span><strong>{{ runtime.remainingDeliveryAllowance.value }}</strong>
        </div>
      </div>
      <div class="bh-completion-actions">
        <UButton color="primary" icon="i-lucide-rotate-ccw" @click="emit('startNew')"
          >开始新任务</UButton
        >
        <UButton
          color="neutral"
          variant="subtle"
          icon="i-lucide-activity"
          @click="emit('openActivity')"
          >查看运行记录</UButton
        >
      </div>
    </template>

    <template v-else-if="runtime.phase.value === 'reviewing'">
      <div class="bh-section-heading">
        <div>
          <span class="bh-eyebrow">需要人工决定</span>
          <h2>明确合格岗位已处理，请完成待复核项</h2>
          <p>字段缺失、无法解析或单岗位外部检查失败不会自动放行。</p>
        </div>
        <span class="bh-status" data-state="review">待复核 {{ runtime.counts.value.review }}</span>
      </div>
      <ScreeningResults />
      <footer class="bh-primary-action-bar">
        <div>
          <strong>处理完全部复核项后可继续</strong><span>人工放行的岗位仍可取消勾选。</span>
        </div>
        <div class="bh-cluster">
          <UButton
            color="error"
            variant="subtle"
            icon="i-lucide-square"
            @click="run(() => runtime.terminate())"
            >终止任务</UButton
          >
          <UButton
            data-testid="continue-review"
            color="primary"
            icon="i-lucide-play"
            :disabled="reviewContinueDisabled"
            @click="run(() => runtime.continueAfterReview())"
            >{{ reviewContinueLabel }}</UButton
          >
        </div>
      </footer>
    </template>

    <template v-else>
      <header class="bh-section-heading">
        <div>
          <span class="bh-eyebrow">自动投递</span>
          <h2>{{ phaseLabels[runtime.phase.value] }}</h2>
          <p>后续分页会沿用已确认的条件；异常或待复核时会自动暂停。</p>
        </div>
        <span class="bh-status" :data-state="phaseStates[runtime.phase.value]">{{
          phaseLabels[runtime.phase.value]
        }}</span>
      </header>

      <div class="bh-delivery-overview">
        <div class="bh-delivery-progress-card">
          <div class="bh-progress-block__label">
            <span>本页队列进度</span><strong>{{ snapshot?.progress || 0 }}%</strong>
          </div>
          <UProgress :model-value="snapshot?.progress || 0" />
          <div v-if="currentJob" class="bh-current-job">
            <span>当前岗位</span>
            <strong>{{ currentJob.jobName }}</strong>
            <small>{{ currentJob.brand.name }} · {{ currentJob.salary }}</small>
          </div>
          <div v-else-if="runtime.phase.value === 'countdown'" class="bh-countdown">
            <strong>{{ snapshot?.countdownRemaining || 0 }}</strong
            ><span>秒后开始</span>
          </div>
          <p v-if="statusMessage" class="bh-notice" data-state="review" role="status">
            {{ statusMessage }}
          </p>
          <p v-if="actionError" class="bh-notice" data-state="exclude" role="alert">
            {{ actionError }}
          </p>
        </div>

        <div class="bh-metric-grid bh-metric-grid--two">
          <div class="bh-metric">
            <span>待处理</span><strong>{{ queueRemaining }}</strong>
          </div>
          <div class="bh-metric">
            <span>成功</span><strong>{{ runtime.counts.value.succeeded }}</strong>
          </div>
          <div class="bh-metric">
            <span>失败</span><strong>{{ runtime.counts.value.failed }}</strong>
          </div>
          <div class="bh-metric">
            <span>剩余配额</span><strong>{{ runtime.remainingDeliveryAllowance.value }}</strong>
          </div>
        </div>
      </div>

      <section class="bh-recent-events">
        <div class="bh-panel-heading">
          <div>
            <h3>最近事件</h3>
            <p>完整信息可在运行记录中查看。</p>
          </div>
          <UButton color="neutral" variant="ghost" @click="emit('openActivity')">全部记录</UButton>
        </div>
        <ul v-if="recentLogs.length" class="bh-event-list">
          <li v-for="(log, index) in recentLogs" :key="`${log.title}:${index}`">
            <span
              class="bh-status"
              :data-state="
                log.state === 'success' ? 'pass' : log.state === 'info' ? 'info' : 'exclude'
              "
              >{{ log.state_name }}</span
            >
            <div>
              <strong>{{ log.title }}</strong
              ><small>{{ log.message || '已记录' }}</small>
            </div>
          </li>
        </ul>
        <div v-else class="bh-empty bh-empty--compact"><strong>还没有运行事件</strong></div>
      </section>

      <footer class="bh-primary-action-bar">
        <div>
          <strong>{{
            runtime.phase.value === 'paused' ? '任务已安全暂停' : '请保持当前 BOSS 页面可用'
          }}</strong
          ><span>{{
            runtime.phase.value === 'paused'
              ? '可以继续，或修改条件开始新筛选。'
              : '正在进行的请求落定后才会响应暂停或终止。'
          }}</span>
        </div>
        <div class="bh-cluster">
          <UButton
            v-if="runtime.phase.value === 'countdown'"
            color="neutral"
            variant="subtle"
            icon="i-lucide-x"
            @click="run(() => runtime.cancelCountdown())"
            >取消倒计时</UButton
          >
          <UButton
            v-else-if="runtime.phase.value === 'delivering'"
            data-testid="pause-task"
            color="primary"
            icon="i-lucide-pause"
            @click="run(() => runtime.pause())"
            >暂停任务</UButton
          >
          <template v-else-if="runtime.phase.value === 'paused'">
            <UButton
              color="neutral"
              variant="subtle"
              icon="i-lucide-pencil-line"
              @click="emit('editConfiguration')"
              >修改条件</UButton
            >
            <UButton color="primary" icon="i-lucide-play" @click="run(() => runtime.resume())"
              >继续投递</UButton
            >
          </template>
          <UButton
            v-if="['paused', 'countdown', 'delivering'].includes(runtime.phase.value)"
            color="error"
            variant="subtle"
            icon="i-lucide-square"
            @click="run(() => runtime.terminate())"
            >终止</UButton
          >
        </div>
      </footer>
    </template>
  </section>
</template>
