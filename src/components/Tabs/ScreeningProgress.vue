<script setup lang="ts">
import { computed } from 'vue'

import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

const controller = useTaskWorkspaceController()
const progress = computed(() => controller.runtime.screeningProgress.value)
const percent = computed(() => {
  if (!progress.value || progress.value.total <= 0) return 0
  return Math.min(100, Math.round((progress.value.completed / progress.value.total) * 100))
})
const stageLabel = computed(() =>
  progress.value?.stage === 'details' ? '正在检查岗位详情与高级条件' : '正在应用基础硬条件',
)
</script>

<template>
  <section class="bh-screening-progress" aria-live="polite">
    <div class="bh-screening-progress__visual" aria-hidden="true">
      <UIcon name="i-lucide-list-checks" />
    </div>
    <span class="bh-eyebrow">步骤 1 · 应用条件</span>
    <h2>{{ progress?.cancelling ? '正在停止剩余筛选' : stageLabel }}</h2>
    <p v-if="progress?.currentJobName">当前：{{ progress.currentJobName }}</p>
    <p v-else>
      已完成 {{ progress?.completed || 0 }} /
      {{ progress?.total || controller.helper.jobList.value.length }}
    </p>
    <p v-if="progress?.stage === 'details'" class="bh-muted">
      岗位详情在后台单通道读取，并保持请求间隔；不会切换或刷新 BOSS 岗位页面。
    </p>
    <div class="bh-progress-block">
      <div class="bh-progress-block__label">
        <span>处理进度</span><strong>{{ percent }}%</strong>
      </div>
      <UProgress :model-value="percent" />
    </div>
    <div class="bh-state-page__actions">
      <UButton
        color="neutral"
        variant="subtle"
        icon="i-lucide-square"
        :disabled="progress?.cancelling"
        @click="controller.cancelScreening"
      >
        {{ progress?.cancelling ? '正在停止' : '停止剩余筛选' }}
      </UButton>
    </div>
    <p class="bh-muted">停止后不会保留未完成的部分结果；已发出的请求落定后不再继续。</p>
  </section>
</template>
