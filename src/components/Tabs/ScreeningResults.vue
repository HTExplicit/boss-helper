<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import JobCards from '@/components/JobCards.vue'
import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

type ResultView = 'selected' | 'review' | 'other'
type OtherView = 'all' | 'deselected' | 'exclude' | 'error'

const controller = useTaskWorkspaceController()
const helper = controller.helper
const runtime = controller.runtime
const activeResult = ref<ResultView>('selected')
const activeOther = ref<OtherView>('all')
const selectionError = ref<string | null>(null)

watch(
  () => runtime.screening.value?.createdAt,
  () => {
    activeResult.value = 'selected'
    activeOther.value = 'all'
  },
)
const reviewKeys = computed(() => new Set(runtime.jobsForResult('review').map((job) => job.key)))
const selectedKeys = computed(() => new Set(runtime.selectedJobKeys.value))
const passingKeys = computed(() => new Set(runtime.jobsForResult('pass').map((job) => job.key)))
const otherJobs = computed(() =>
  helper.jobList.value.filter(
    (job) => !selectedKeys.value.has(job.key) && !reviewKeys.value.has(job.key),
  ),
)
const deselectedJobs = computed(() =>
  otherJobs.value.filter((job) => passingKeys.value.has(job.key)),
)
const excludedJobs = computed(() => runtime.jobsForResult('exclude'))
const errorJobs = computed(() => runtime.jobsForResult('error'))
const otherViews = computed(() => [
  { value: 'all' as const, label: '全部', count: otherJobs.value.length },
  { value: 'deselected' as const, label: '手动剔除', count: deselectedJobs.value.length },
  { value: 'exclude' as const, label: '规则排除', count: excludedJobs.value.length },
  { value: 'error' as const, label: '错误', count: errorJobs.value.length },
])
const resultViews = computed(() => [
  { value: 'selected' as const, label: '投递名单', count: runtime.counts.value.selected },
  { value: 'review' as const, label: '待复核', count: runtime.counts.value.review },
  { value: 'other' as const, label: '其他', count: otherJobs.value.length },
])
const visibleJobs = computed(() => {
  if (activeResult.value === 'selected') {
    return helper.jobList.value.filter((job) => selectedKeys.value.has(job.key))
  }
  if (activeResult.value === 'review') return runtime.jobsForResult('review')
  if (activeOther.value === 'deselected') return deselectedJobs.value
  if (activeOther.value === 'exclude') return excludedJobs.value
  if (activeOther.value === 'error') return errorJobs.value
  return otherJobs.value
})
const primaryReasons = computed(() =>
  [...(runtime.screening.value?.primaryReasons ?? [])].sort(
    (left, right) =>
      right.count - left.count || left.ruleName.localeCompare(right.ruleName, 'zh-CN'),
  ),
)
const passingJobKeys = computed(() => runtime.jobsForResult('pass').map((job) => job.key))

async function setAllPassingJobs(selected: boolean): Promise<void> {
  selectionError.value = null
  try {
    await runtime.setJobsSelected(passingJobKeys.value, selected)
  } catch (error) {
    selectionError.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <section class="bh-results-panel" data-task-view="results">
    <header class="bh-results-panel__header">
      <div>
        <h2>岗位名单</h2>
        <p>默认只看真正会投递的岗位；待复核岗位不会自动进入首批队列。</p>
      </div>
      <span class="bh-status" data-state="info"
        >队列 {{ runtime.counts.value.selected }}/{{ runtime.counts.value.passed }}</span
      >
    </header>

    <p v-if="runtime.screeningStale.value" class="bh-control__error" role="alert">
      设置或岗位已变化，请重新筛选后再复核或投递。
    </p>
    <div
      v-if="runtime.screening.value?.configurationErrors.length"
      class="bh-confirmation"
      role="alert"
    >
      <strong class="bh-confirmation__title">筛选配置错误</strong>
      <div v-for="error in runtime.screening.value.configurationErrors" :key="error.ruleId">
        {{ error.reason }}
      </div>
    </div>

    <div class="bh-results-toolbar">
      <div class="bh-segmented-control" role="group" aria-label="结果视图">
        <button
          v-for="item in resultViews"
          :key="item.value"
          class="bh-nav__item"
          :data-testid="`result-view-${item.value}`"
          :data-active="activeResult === item.value"
          :aria-pressed="activeResult === item.value"
          type="button"
          @click="activeResult = item.value"
        >
          {{ item.label }} {{ item.count }}
        </button>
      </div>
      <div class="bh-cluster">
        <button
          v-if="activeResult === 'other'"
          class="bh-button"
          type="button"
          :disabled="!runtime.canEditSelection.value"
          @click="setAllPassingJobs(true)"
        >
          恢复全部合格岗位
        </button>
        <button
          v-if="activeResult === 'selected'"
          class="bh-button"
          type="button"
          :disabled="!runtime.canEditSelection.value"
          @click="setAllPassingJobs(false)"
        >
          清空投递名单
        </button>
        <span class="bh-muted">当前显示 {{ visibleJobs.length }}</span>
      </div>
    </div>
    <p v-if="selectionError" class="bh-control__error" role="alert">{{ selectionError }}</p>

    <div
      v-if="activeResult === 'other'"
      class="bh-view-filter"
      role="group"
      aria-label="其他岗位筛选"
    >
      <button
        v-for="item in otherViews"
        :key="item.value"
        class="bh-nav__item"
        :data-testid="`other-view-${item.value}`"
        :data-active="activeOther === item.value"
        :aria-pressed="activeOther === item.value"
        type="button"
        @click="activeOther = item.value"
      >
        {{ item.label }} {{ item.count }}
      </button>
    </div>

    <div v-if="activeResult === 'other' && primaryReasons.length" class="bh-reason-strip">
      <strong>主要原因</strong>
      <span
        v-for="reason in primaryReasons"
        :key="`${reason.result}:${reason.ruleId}`"
        class="bh-status"
        :data-state="reason.result"
      >
        {{ reason.ruleName }} {{ reason.count }}
      </span>
    </div>

    <JobCards v-if="visibleJobs.length" :jobs="visibleJobs" />
    <div v-else class="bh-empty">
      <strong class="bh-empty__title">
        {{
          activeResult === 'review'
            ? '没有待复核岗位'
            : activeResult === 'selected'
              ? '投递名单为空'
              : '没有其他岗位'
        }}
      </strong>
      <p v-if="activeResult === 'selected'" class="bh-muted">
        可以在“其他”中恢复被手动剔除的合格岗位。
      </p>
    </div>
  </section>
</template>
