<script setup lang="ts">
import { computed } from 'vue'

import { useHelper } from '@/composables/useHelper'

import Logs from './Logs.vue'

const helper = useHelper()
const today = helper.statistics.todayData
const failed = computed(() => Math.max(0, today.total - today.success))
const successRate = computed(() =>
  today.total === 0 ? 0 : Math.round((today.success / today.total) * 100),
)
</script>

<template>
  <div class="bh-task-view" data-task-view="activity">
    <header class="bh-task-header">
      <div>
        <h2 class="bh-task-title">运行记录</h2>
        <p class="bh-muted">今日统计与当前页面运行日志。</p>
      </div>
      <span class="bh-status" data-state="info"
        >历史 {{ helper.statistics.statisticsData.value.length }} 天</span
      >
    </header>
    <div class="bh-metric-grid">
      <div class="bh-metric">
        <span>今日处理</span><strong>{{ today.total }}</strong>
      </div>
      <div class="bh-metric">
        <span>投递成功</span><strong>{{ today.success }}</strong>
      </div>
      <div class="bh-metric">
        <span>未成功</span><strong>{{ failed }}</strong>
      </div>
      <div class="bh-metric">
        <span>成功率</span><strong>{{ successRate }}%</strong>
      </div>
      <div class="bh-metric">
        <span>重复岗位</span><strong>{{ today.repeat }}</strong>
      </div>
    </div>
    <Logs :helper="helper" />
  </div>
</template>
