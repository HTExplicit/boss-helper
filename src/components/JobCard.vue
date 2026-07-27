<script setup lang="ts">
import { computed, ref } from 'vue'

import { JobStatus } from '@/composables/useApplying/type'
import { JobData, useHelper } from '@/composables/useHelper'
import type { FilterResult, ReviewResolution } from '@/domain/filtering'

const helper = useHelper()

const props = defineProps<{
  job: JobData
  hover?: boolean
}>()

const jobResult = computed(() => {
  return helper.jobResultMaps.get(props.job.key)
})

const filterDecision = computed(() => helper.deliveryRuntime?.decisionFor(props.job.key) ?? null)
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
const resultColors: Record<FilterResult, 'success' | 'error' | 'warning' | 'neutral'> = {
  pass: 'success',
  exclude: 'error',
  review: 'warning',
  error: 'error',
}
const resultLabel = computed(() => {
  if (originalFilterResult.value === 'review' && reviewResolution.value === 'pass')
    return '人工放行'
  if (originalFilterResult.value === 'review' && reviewResolution.value === 'exclude')
    return '人工排除'
  return effectiveFilterResult.value ? resultLabels[effectiveFilterResult.value] : null
})
const reviewAction = ref<ReviewResolution | 'clear' | null>(null)
const reviewActionError = ref<string | null>(null)
const reviewDisabled = computed(
  () => helper.deliveryRuntime?.screeningStale?.value === true || reviewAction.value != null,
)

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

const stateMaps: Record<JobStatus, string> = {
  pending: '#CECECE',
  wait: '#CECECE',
  error: '#e74c3c',
  warn: '#f39c12',
  success: '#2ecc71',
  running: '#98F5F9',
  request: '#3498db',
  ai: '#9b59b6',
}

const jobStatus = computed(() => {
  const status = jobResult.value?.status ?? 'pending'
  const data = stateMaps[status]
  return {
    status,
    color: data,
    show: jobResult.value?.status !== 'pending' ? 'flex' : 'none',
  }
})

const showDescription = ref(false)
const showDescriptionLoading = ref(false)
const showDescriptionMessage = ref<string | null>(null)

async function showDescriptionHandler() {
  showDescription.value = true
  showDescriptionLoading.value = true
  showDescriptionMessage.value = null
  try {
    await helper.onJobCardClick(props.job.key)
  } catch (e) {
    console.error('showDescriptionHandler error', e)
    showDescriptionMessage.value = e instanceof Error ? e.message : String(e)
  } finally {
    showDescriptionLoading.value = false
  }
}

function getActiveTimeType(job: JobData): 'success' | 'warning' | 'error' {
  const activeTime = job.activeTime
  if (!activeTime) return 'error'

  const now = Date.now()
  const diffDays = (now - activeTime) / (1000 * 60 * 60 * 24)

  if (diffDays <= 2) return 'success'
  if (diffDays <= 7) return 'warning'
  return 'error'
}
</script>

<template>
  <div
    class="job-card"
    :class="{ 'job-card-hover': hover }"
    :data-filter-result="effectiveFilterResult ?? undefined"
    :style="{
      '--state-color': jobStatus.color,
      '--state-show': jobStatus.show,
    }"
    v-if="job"
  >
    <div class="card-tag">{{ job.brand.industry }},{{ job.degreeName }},{{ job.brand.scale }}</div>
    <!-- `https://www.zhipin.com/job_detail/${job.encryptJobId}.html`" -->
    <a :href="job.link" target="_blank" class="card-title">
      {{ job.jobName }}
    </a>
    <h3 class="card-salary">
      {{ job.salary }}
    </h3>
    <div
      v-if="filterDecision"
      data-testid="filter-decision"
      class="border-y border-default py-2 text-xs break-words flex flex-col gap-1.5"
    >
      <div class="flex items-center gap-2">
        <UBadge
          v-if="effectiveFilterResult && resultLabel"
          :color="resultColors[effectiveFilterResult]"
          variant="subtle"
          size="sm"
        >
          {{ resultLabel }}
        </UBadge>
        <strong>{{ filterDecision.ruleName }}</strong>
      </div>
      <span>{{ filterDecision.reason }}</span>
      <dl
        v-if="filterDecision.actualValue || filterDecision.expectedValue"
        class="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-2 gap-y-1"
      >
        <dt class="text-muted">实际：</dt>
        <dd class="min-w-0 break-words">{{ filterDecision.actualValue ?? '未提供' }}</dd>
        <dt class="text-muted">规则：</dt>
        <dd class="min-w-0 break-words">{{ filterDecision.expectedValue ?? '以筛选原因为准' }}</dd>
      </dl>
      <div
        v-if="originalFilterResult === 'review'"
        class="flex flex-wrap items-center gap-1.5 pt-1"
      >
        <template v-if="!reviewResolution">
          <UButton
            data-testid="review-pass"
            icon="i-lucide-check"
            size="xs"
            color="success"
            variant="subtle"
            :disabled="reviewDisabled"
            :loading="reviewAction === 'pass'"
            @click="decideReview('pass')"
          >
            {{ helper.deliveryRuntime?.screeningStale?.value ? '请重新筛选' : '本次放行' }}
          </UButton>
          <UButton
            data-testid="review-exclude"
            icon="i-lucide-x"
            size="xs"
            color="error"
            variant="subtle"
            :disabled="reviewDisabled"
            :loading="reviewAction === 'exclude'"
            @click="decideReview('exclude')"
          >
            {{ helper.deliveryRuntime?.screeningStale?.value ? '请重新筛选' : '本次排除' }}
          </UButton>
        </template>
        <UButton
          v-else
          data-testid="review-undo"
          icon="i-lucide-rotate-ccw"
          size="xs"
          color="neutral"
          variant="subtle"
          :disabled="reviewDisabled"
          :loading="reviewAction === 'clear'"
          @click="undoReview"
        >
          {{ helper.deliveryRuntime?.screeningStale?.value ? '请重新筛选' : '撤销人工决定' }}
        </UButton>
      </div>
      <span v-if="helper.deliveryRuntime?.screeningStale?.value" class="text-warning">
        结果待更新，复核已禁用
      </span>
      <span v-if="reviewActionError" class="text-error">{{ reviewActionError }}</span>
    </div>
    <div
      v-show="showDescription"
      class="card-content"
      :title="job.jobDescription"
      @click="showDescription = false"
    >
      <template v-if="showDescriptionLoading">
        加载中...
        <USkeleton class="h-4 w-full" />
        <USkeleton class="h-4 w-4/5" />
      </template>
      <template v-else-if="showDescriptionMessage">
        {{ showDescriptionMessage }}
      </template>
      <template v-else>
        {{ job.jobDescription }}
      </template>
    </div>
    <div v-show="!showDescription" class="card-content" @click="showDescriptionHandler">
      <div>
        <div class="flex flex-wrap gap-1">
          <UBadge v-for="tag in job.skills" :key="tag" size="sm" variant="subtle" color="warning">
            {{ tag }}
          </UBadge>
          <UBadge
            v-for="tag in job.jobLabels"
            :key="tag"
            size="sm"
            variant="subtle"
            color="success"
          >
            {{ tag }}
          </UBadge>
        </div>
      </div>
      <div class="card-footer" v-if="job.welfareList && job.welfareList.length > 0">
        {{ job.welfareList.join(',') }}
      </div>
    </div>

    <div v-if="job.activeTime || job.activeTimeStr" class="active-time-tag">
      <UBadge :color="getActiveTimeType(job)" variant="subtle">
        活跃时间：{{
          job.activeTime
            ? `${new Date(job.activeTime).toLocaleString('zh')}${job.activeTimeStr ? ` (${job.activeTimeStr})` : ''}`
            : job.activeTimeStr
        }}
      </UBadge>
    </div>

    <div class="author-row">
      <img alt="" class="avatar" height="80" :src="job.brand.logo" width="80" />
      <div>
        <span class="company-name">{{ job.brand.name }}</span>
        <!-- <h4>{{ job.cityName }}/{{ job.areaDistrict }}/{{ job.businessDistrict }}</h4> -->
        <h4>{{ job.address }}</h4>
      </div>
    </div>
    <div
      class="card-status flex-row gap-2 justify-center items-center"
      v-if="jobResult"
      :title="jobResult?.reason || jobResult?.msg"
    >
      <UIcon v-if="jobStatus.status === 'running'" name="i-line-md-loading-twotone-loop" />
      <UIcon v-else-if="jobStatus.status === 'request'" name="i-svg-spinners-wifi-fade" />
      <UIcon v-else-if="jobStatus.status === 'ai'" name="i-line-md-hazard-lights-loop" />
      {{ jobResult?.msg || jobResult?.reason || '无内容' }}
    </div>
  </div>
</template>
