<script setup lang="ts">
import { computed, ref } from 'vue'

import type { JobStatus } from '@/composables/useApplying/type'
import type { JobData } from '@/composables/useHelper/type'
import { enabledFilterRuleIds, type FilterResult, type ReviewResolution } from '@/domain/filtering'
import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

const props = defineProps<{
  job: JobData
}>()

const controller = useTaskWorkspaceController()
const helper = controller.helper
const settings = controller.settingsStore.settings
const jobResult = computed(() => helper.jobResultMaps.get(props.job.key))
const filterDecision = computed(() => helper.deliveryRuntime?.decisionFor(props.job.key) ?? null)
const filterDecisions = computed(() => helper.deliveryRuntime?.decisionsFor?.(props.job.key) ?? [])
const activeRuleIds = computed(() => new Set(enabledFilterRuleIds(settings)))
const auditDecisions = computed(() =>
  filterDecisions.value.filter(
    (item) => item.result !== 'pass' || activeRuleIds.value.has(item.ruleId),
  ),
)
const screeningSnapshot = computed(() => helper.deliveryRuntime?.screening?.value ?? null)
const originalFilterResult = computed(
  () => screeningSnapshot.value?.results[props.job.key] ?? filterDecision.value?.result ?? null,
)
const reviewResolution = computed(
  () => screeningSnapshot.value?.reviewOverrides[props.job.key] ?? null,
)
const effectiveFilterResult = computed<FilterResult | null>(() => {
  if (originalFilterResult.value !== 'review') return originalFilterResult.value
  return reviewResolution.value ?? 'review'
})

const resultLabels: Record<FilterResult, string> = {
  pass: '合格',
  exclude: '排除',
  review: '待复核',
  error: '配置错误',
}
const resultLabel = computed(() => {
  if (originalFilterResult.value === 'review' && reviewResolution.value === 'pass') {
    return '人工放行'
  }
  if (originalFilterResult.value === 'review' && reviewResolution.value === 'exclude') {
    return '人工排除'
  }
  return effectiveFilterResult.value ? resultLabels[effectiveFilterResult.value] : '未筛选'
})

const reviewAction = ref<ReviewResolution | 'clear' | null>(null)
const reviewActionError = ref<string | null>(null)
const reviewDisabled = computed(
  () => helper.deliveryRuntime?.screeningStale?.value === true || reviewAction.value != null,
)

const selectionAction = ref(false)
const selectionActionError = ref<string | null>(null)
const selectedForDelivery = computed(
  () => helper.deliveryRuntime?.isJobSelected?.(props.job.key) ?? false,
)
const selectionEditable = computed(
  () =>
    effectiveFilterResult.value === 'pass' &&
    helper.deliveryRuntime?.canEditSelection?.value === true &&
    !selectionAction.value,
)
const showDecisionMatrix = ref(false)

async function changeDeliverySelection(event: Event): Promise<void> {
  const input = event.currentTarget as HTMLInputElement
  selectionAction.value = true
  selectionActionError.value = null
  try {
    await helper.deliveryRuntime.setJobSelected(props.job.key, input.checked)
  } catch (error) {
    selectionActionError.value = error instanceof Error ? error.message : String(error)
    input.checked = selectedForDelivery.value
  } finally {
    selectionAction.value = false
  }
}

async function decideReview(resolution: ReviewResolution): Promise<void> {
  reviewAction.value = resolution
  reviewActionError.value = null
  try {
    await helper.deliveryRuntime.resolveReview(props.job.key, resolution)
  } catch (error) {
    reviewActionError.value = error instanceof Error ? error.message : String(error)
  } finally {
    reviewAction.value = null
  }
}

async function undoReview(): Promise<void> {
  reviewAction.value = 'clear'
  reviewActionError.value = null
  try {
    await helper.deliveryRuntime.clearReview(props.job.key)
  } catch (error) {
    reviewActionError.value = error instanceof Error ? error.message : String(error)
  } finally {
    reviewAction.value = null
  }
}

const operationStates: Record<JobStatus, 'pass' | 'review' | 'exclude' | 'info'> = {
  pending: 'info',
  wait: 'info',
  error: 'exclude',
  warn: 'review',
  success: 'pass',
  running: 'info',
  request: 'info',
  ai: 'info',
}
const operationState = computed(() => operationStates[jobResult.value?.status ?? 'pending'])
const showOperationState = computed(
  () => jobResult.value != null && jobResult.value.status !== 'pending',
)

const showDescription = ref(false)
const descriptionRequested = ref(false)
const showDescriptionLoading = ref(false)
const showDescriptionMessage = ref<string | null>(null)
const detailId = computed(() => `job-detail-${props.job.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`)

async function toggleDescription(): Promise<void> {
  if (showDescription.value) {
    showDescription.value = false
    return
  }

  showDescription.value = true
  if (descriptionRequested.value) return

  descriptionRequested.value = true
  showDescriptionLoading.value = true
  showDescriptionMessage.value = null
  try {
    await helper.onJobCardClick(props.job.key)
  } catch (error) {
    descriptionRequested.value = false
    showDescriptionMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    showDescriptionLoading.value = false
  }
}

function activeTimeState(job: JobData): 'pass' | 'review' | 'exclude' {
  if (!job.activeTime) return 'exclude'
  const diffDays = (Date.now() - job.activeTime) / (1000 * 60 * 60 * 24)
  if (diffDays <= 2) return 'pass'
  if (diffDays <= 7) return 'review'
  return 'exclude'
}

function activeTimeLabel(job: JobData): string {
  if (!job.activeTime) return job.activeTimeStr ?? '未提供'
  const timestamp = new Date(job.activeTime).toLocaleString('zh-CN')
  return job.activeTimeStr ? `${timestamp}（${job.activeTimeStr}）` : timestamp
}
</script>

<template>
  <article
    class="bh-job-row"
    :data-filter-result="effectiveFilterResult ?? undefined"
    :data-result="effectiveFilterResult ?? undefined"
  >
    <div class="bh-job-row__identity">
      <div class="bh-cluster">
        <span
          class="bh-status"
          :data-state="effectiveFilterResult ?? undefined"
          data-testid="filter-result-status"
        >
          {{ resultLabel }}
        </span>
        <span v-if="job.contact" class="bh-status">已沟通</span>
        <label v-if="effectiveFilterResult === 'pass'" class="bh-job-select">
          <input
            type="checkbox"
            :checked="selectedForDelivery"
            :disabled="!selectionEditable"
            @change="changeDeliverySelection"
          />
          <span>{{ selectedForDelivery ? '已加入队列' : '已从队列剔除' }}</span>
        </label>
      </div>
      <h3 class="bh-job-row__title">
        <a v-if="job.link" :href="job.link" target="_blank" rel="noopener noreferrer">
          {{ job.jobName }}
        </a>
        <span v-else>{{ job.jobName }}</span>
      </h3>
      <div class="bh-job-row__meta">
        <strong>{{ job.brand.name }}</strong>
        <span>{{ job.address ?? job.city ?? '地址未提供' }}</span>
        <span>{{ job.boss.name }} · {{ job.boss.title }}</span>
      </div>
    </div>

    <div class="bh-job-row__facts">
      <strong class="bh-job-row__salary">{{ job.salary }}</strong>
      <span>{{ job.experienceName }}</span>
      <span>{{ job.degreeName }}</span>
      <span>{{ job.brand.scale }}</span>
      <span>{{ job.brand.industry }}</span>
      <span v-if="job.brand.stageName">{{ job.brand.stageName }}</span>
      <span
        v-if="job.activeTime || job.activeTimeStr"
        class="bh-status"
        :data-state="activeTimeState(job)"
      >
        活跃 {{ activeTimeLabel(job) }}
      </span>
    </div>

    <div
      v-if="filterDecision || effectiveFilterResult === 'pass'"
      class="bh-job-row__comparison"
      data-testid="filter-decision"
    >
      <strong>{{ filterDecision?.ruleName ?? '已通过筛选' }}</strong>
      <p class="bh-job-row__reason">
        {{ filterDecision?.reason ?? '所有已启用硬条件均明确通过。' }}
      </p>
      <dl v-if="filterDecision?.actualValue || filterDecision?.expectedValue">
        <div class="bh-fact">
          <dt>实际：</dt>
          <dd>
            <strong>{{ filterDecision?.actualValue ?? '未提供' }}</strong>
          </dd>
        </div>
        <div class="bh-fact">
          <dt>规则：</dt>
          <dd>
            <strong>{{ filterDecision?.expectedValue ?? '以筛选原因为准' }}</strong>
          </dd>
        </div>
      </dl>
      <span v-if="helper.deliveryRuntime?.screeningStale?.value" class="bh-control__error">
        结果待更新，复核已禁用
      </span>
      <span v-if="reviewActionError" class="bh-control__error" role="alert">
        {{ reviewActionError }}
      </span>
      <span v-if="selectionActionError" class="bh-control__error" role="alert">
        {{ selectionActionError }}
      </span>
      <button
        v-if="auditDecisions.length > 1"
        class="bh-audit-toggle"
        type="button"
        :aria-expanded="showDecisionMatrix"
        @click="showDecisionMatrix = !showDecisionMatrix"
      >
        {{ showDecisionMatrix ? '收起判定矩阵' : `查看 ${auditDecisions.length} 项判定` }}
      </button>
      <div v-if="showDecisionMatrix" class="bh-decision-matrix" data-testid="decision-matrix">
        <div
          v-for="item in auditDecisions"
          :key="`${item.ruleId}:${item.decidedAt}`"
          class="bh-decision-matrix__row"
        >
          <span class="bh-status" :data-state="item.result">{{ item.ruleName }}</span>
          <strong>{{ item.reason }}</strong>
          <span v-if="item.actualValue" class="bh-muted">实际：{{ item.actualValue }}</span>
          <span v-if="item.expectedValue" class="bh-muted">规则：{{ item.expectedValue }}</span>
        </div>
      </div>
    </div>
    <div v-else class="bh-job-row__comparison">
      <strong>等待严格筛选</strong>
      <p class="bh-job-row__reason">运行筛选后将在此显示实际值、规则期望和首要原因。</p>
    </div>

    <div class="bh-row-actions">
      <template v-if="originalFilterResult === 'review'">
        <template v-if="!reviewResolution">
          <button
            class="bh-button"
            data-testid="review-pass"
            type="button"
            :disabled="reviewDisabled"
            @click="decideReview('pass')"
          >
            {{ helper.deliveryRuntime?.screeningStale?.value ? '请重新筛选' : '本次放行' }}
          </button>
          <button
            class="bh-button"
            data-testid="review-exclude"
            data-variant="danger"
            type="button"
            :disabled="reviewDisabled"
            @click="decideReview('exclude')"
          >
            {{ helper.deliveryRuntime?.screeningStale?.value ? '请重新筛选' : '本次排除' }}
          </button>
        </template>
        <button
          v-else
          class="bh-button"
          data-testid="review-undo"
          type="button"
          :disabled="reviewDisabled"
          @click="undoReview"
        >
          {{ helper.deliveryRuntime?.screeningStale?.value ? '请重新筛选' : '撤销决定' }}
        </button>
      </template>
      <button
        class="bh-button"
        data-testid="job-detail-toggle"
        type="button"
        :aria-controls="detailId"
        :aria-expanded="showDescription"
        @click="toggleDescription"
      >
        {{ showDescription ? '收起详情' : '查看详情' }}
      </button>
    </div>

    <div v-if="showOperationState" class="bh-job-detail">
      <span class="bh-status" :data-state="operationState">
        {{ jobResult?.msg || jobResult?.reason || '处理中' }}
      </span>
    </div>

    <div v-if="showDescription" :id="detailId" class="bh-job-detail">
      <div v-if="showDescriptionLoading" class="bh-stack" aria-live="polite">
        <strong>正在加载岗位详情</strong>
        <USkeleton class="h-4 w-full" />
        <USkeleton class="h-4 w-4/5" />
      </div>
      <p v-else-if="showDescriptionMessage" class="bh-control__error" role="alert">
        {{ showDescriptionMessage }}
      </p>
      <div v-else class="bh-stack">
        <p>{{ job.jobDescription || '暂无岗位详情' }}</p>
        <div v-if="job.skills.length || job.jobLabels.length" class="bh-cluster">
          <span v-for="tag in job.skills" :key="`skill:${tag}`" class="bh-status">
            {{ tag }}
          </span>
          <span v-for="tag in job.jobLabels" :key="`label:${tag}`" class="bh-status">
            {{ tag }}
          </span>
        </div>
        <p v-if="job.welfareList?.length" class="bh-muted">
          福利：{{ job.welfareList.join('、') }}
        </p>
      </div>
    </div>
  </article>
</template>
