<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

import type { SourceState } from '@/composables/useDeliveryRuntime'
import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

const helper = useTaskWorkspaceController().helper
const locateError = ref<string | null>(null)
const sourceLabels: Record<SourceState, string> = {
  unsupported: '当前页面不提供岗位列表',
  loading: '正在连接岗位来源',
  ready: '岗位来源已连接',
  empty: '当前岗位列表为空',
  error: '岗位来源连接失败',
}
const sourceLabel = computed(() => sourceLabels[helper.sourceState.value])
const sourceDetail = computed(() => {
  if (helper.sourceError.value) return helper.sourceError.value
  if (location.pathname.includes('/web/geek/job-recommend')) return '推荐岗位'
  if (location.pathname.includes('/web/geek/jobs')) return '搜索岗位'
  return '请先进入 BOSS 推荐或搜索岗位页面'
})

const selectors = [
  '.job-recommend-search',
  '.page-jobs-main .expect-and-search',
  '.page-jobs-main .filter-condition',
  '.job-search-wrapper .job-search-box',
  '.job-search-wrapper .search-condition-wrapper',
]

async function locateNativeSearch(): Promise<void> {
  locateError.value = null
  helper.closeWorkspace()
  await nextTick()
  const target = selectors
    .map((selector) => document.querySelector<HTMLElement>(selector))
    .find((element) => element != null)
  if (!target) {
    locateError.value = '当前页面没有找到 BOSS 原生筛选区'
    helper.openWorkspace()
    return
  }
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })
  target.querySelector<HTMLElement>('input, button, [tabindex]')?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="bh-source-summary">
    <div>
      <strong>{{ sourceLabel }}</strong>
      <span>{{ sourceDetail }}</span>
    </div>
    <span class="bh-number">{{ helper.jobList.value.length }} 个岗位</span>
    <button
      v-if="helper.sourceState.value === 'ready' || helper.sourceState.value === 'empty'"
      class="bh-button"
      type="button"
      data-testid="locate-native-search"
      @click="locateNativeSearch"
    >
      <UIcon name="i-lucide-locate-fixed" aria-hidden="true" />
      定位 BOSS 筛选
    </button>
    <p v-if="locateError" class="bh-control__error" role="status">{{ locateError }}</p>
  </div>
</template>
