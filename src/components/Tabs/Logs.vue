<script setup lang="ts">
import { computed, ref } from 'vue'

import type { useHelper } from '@/composables/useHelper'
import type { Log } from '@/composables/useHelper/type'

type LogFilter = 'all' | Log['state']

const query = ref('')
const activeFilter = ref<LogFilter>('all')
const selectedLog = ref<Log | null>(null)
const clearConfirmationOpen = ref(false)
const props = defineProps<{
  helper: ReturnType<typeof useHelper>
}>()
const helper = props.helper
const logsLocked = computed(() =>
  ['confirming', 'countdown', 'delivering', 'reviewing'].includes(
    helper.deliveryRuntime.phase.value,
  ),
)

const filters: Array<{ value: LogFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'success', label: '成功' },
  { value: 'warning', label: '提醒' },
  { value: 'danger', label: '失败' },
  { value: 'info', label: '信息' },
]

const stateTokens: Record<Log['state'], 'pass' | 'review' | 'exclude' | 'info'> = {
  success: 'pass',
  warning: 'review',
  danger: 'exclude',
  info: 'info',
}

const filteredLogs = computed(() => {
  const normalizedQuery = query.value.trim().toLocaleLowerCase('zh-CN')
  return helper.logs.value.filter((log) => {
    if (activeFilter.value !== 'all' && log.state !== activeFilter.value) return false
    if (!normalizedQuery) return true
    return [
      log.title,
      log.state_name,
      log.message,
      log.job?.brand.name,
      log.job?.jobName,
      log.data?.err,
    ]
      .filter((value): value is string => typeof value === 'string')
      .some((value) => value.toLocaleLowerCase('zh-CN').includes(normalizedQuery))
  })
})

const detailOpen = computed({
  get: () => selectedLog.value != null,
  set: (open: boolean) => {
    if (!open) selectedLog.value = null
  },
})

function clearLogs(): void {
  if (logsLocked.value) return
  helper.logs.clear()
  clearConfirmationOpen.value = false
  selectedLog.value = null
}
</script>

<template>
  <div class="bh-stack">
    <div class="bh-toolbar">
      <div class="bh-control">
        <label class="bh-control__label" for="boss-helper-log-search">搜索日志</label>
        <input
          id="boss-helper-log-search"
          v-model="query"
          data-testid="log-search"
          type="search"
          placeholder="岗位、公司、状态或消息"
        />
      </div>
      <div class="bh-cluster">
        <div class="bh-view-filter" role="group" aria-label="日志状态">
          <button
            v-for="filter in filters"
            :key="filter.value"
            class="bh-nav__item"
            :data-active="activeFilter === filter.value"
            :data-testid="`log-filter-${filter.value}`"
            :aria-pressed="activeFilter === filter.value"
            type="button"
            @click="activeFilter = filter.value"
          >
            {{ filter.label }}
          </button>
        </div>
        <button
          class="bh-button"
          data-testid="clear-logs"
          data-variant="danger"
          type="button"
          :disabled="helper.logs.value.length === 0 || logsLocked"
          :title="logsLocked ? '暂停任务后清空日志' : undefined"
          @click="clearConfirmationOpen = true"
        >
          清空日志
        </button>
      </div>
    </div>
    <p v-if="logsLocked" class="bh-notice" data-state="review" role="status">
      当前任务正在运行；暂停任务后可清空日志，查看与搜索不受影响。
    </p>

    <div v-if="helper.logs.value.length === 0" class="bh-empty">
      <strong class="bh-empty__title">还没有运行日志</strong>
      <p class="bh-muted">运行筛选或投递后，这里会记录岗位、结果和可读的失败原因。</p>
    </div>
    <div v-else-if="filteredLogs.length === 0" class="bh-empty">
      <strong class="bh-empty__title">没有匹配的日志</strong>
      <p class="bh-muted">清空搜索词或切换状态筛选查看其他记录。</p>
    </div>
    <table v-else class="bh-log-table">
      <caption class="bh-sr-only">
        当前任务日志
      </caption>
      <thead>
        <tr>
          <th scope="col">状态</th>
          <th scope="col">岗位或事件</th>
          <th scope="col">消息</th>
          <th scope="col">操作</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(log, index) in filteredLogs"
          :key="`${log.title}:${index}`"
          data-testid="log-row"
        >
          <td>
            <span class="bh-status" :data-state="stateTokens[log.state]">
              {{ log.state_name }}
            </span>
          </td>
          <td>
            <strong>{{ log.title }}</strong>
            <p v-if="log.job?.brand.name" class="bh-muted">{{ log.job.brand.name }}</p>
          </td>
          <td>{{ log.message || '无附加消息' }}</td>
          <td>
            <button class="bh-button" type="button" @click="selectedLog = log">查看详情</button>
          </td>
        </tr>
      </tbody>
    </table>

    <UModal v-model:open="detailOpen" title="日志详情">
      <template #body>
        <div v-if="selectedLog" class="bh-stack">
          <div class="bh-rule-group bh-stack">
            <div class="bh-cluster">
              <span class="bh-status" :data-state="stateTokens[selectedLog.state]">
                {{ selectedLog.state_name }}
              </span>
              <strong>{{ selectedLog.title }}</strong>
            </div>
            <p>{{ selectedLog.message || '无附加消息' }}</p>
            <dl v-if="selectedLog.job" class="bh-rule-grid">
              <div class="bh-fact">
                <dt>公司</dt>
                <dd>
                  <strong>{{ selectedLog.job.brand.name }}</strong>
                </dd>
              </div>
              <div class="bh-fact">
                <dt>薪资</dt>
                <dd>
                  <strong>{{ selectedLog.job.salary }}</strong>
                </dd>
              </div>
              <div class="bh-fact">
                <dt>招聘者</dt>
                <dd>
                  <strong>{{ selectedLog.job.boss.name }}</strong>
                </dd>
              </div>
            </dl>
          </div>

          <details v-if="selectedLog.data?.aiFilteringQ" class="bh-rule-group">
            <summary>AI 筛选记录</summary>
            <div class="bh-stack">
              <p><strong>提示词</strong></p>
              <p class="whitespace-pre-wrap">{{ selectedLog.data.aiFilteringQ }}</p>
              <p v-if="selectedLog.data.aiFilteringR"><strong>推理记录</strong></p>
              <p v-if="selectedLog.data.aiFilteringR" class="whitespace-pre-wrap">
                {{ selectedLog.data.aiFilteringR }}
              </p>
              <p><strong>响应</strong></p>
              <p class="whitespace-pre-wrap">{{ selectedLog.data.aiFilteringAtext }}</p>
            </div>
          </details>

          <details v-if="selectedLog.data?.aiGreetingQ" class="bh-rule-group">
            <summary>AI 招呼语记录</summary>
            <div class="bh-stack">
              <p><strong>提示词</strong></p>
              <p class="whitespace-pre-wrap">{{ selectedLog.data.aiGreetingQ }}</p>
              <p v-if="selectedLog.data.aiGreetingR"><strong>推理记录</strong></p>
              <p v-if="selectedLog.data.aiGreetingR" class="whitespace-pre-wrap">
                {{ selectedLog.data.aiGreetingR }}
              </p>
              <p><strong>响应</strong></p>
              <p class="whitespace-pre-wrap">{{ selectedLog.data.aiGreetingA }}</p>
            </div>
          </details>

          <div v-if="selectedLog.data?.err" class="bh-confirmation" role="alert">
            <strong class="bh-confirmation__title">错误信息</strong>
            <p class="whitespace-pre-wrap">{{ selectedLog.data.err }}</p>
            <p v-if="selectedLog.data.message">{{ selectedLog.data.message }}</p>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="bh-row-actions">
          <button class="bh-button" type="button" @click="selectedLog = null">关闭详情</button>
        </div>
      </template>
    </UModal>

    <UModal v-model:open="clearConfirmationOpen" title="确认清空日志">
      <template #body>
        <div class="bh-confirmation">
          <strong class="bh-confirmation__title">
            清空当前任务的 {{ helper.logs.value.length }} 条日志
          </strong>
          <p>该操作不影响设置、统计、筛选快照或去重记录。</p>
        </div>
      </template>
      <template #footer>
        <div class="bh-row-actions">
          <button class="bh-button" type="button" @click="clearConfirmationOpen = false">
            取消
          </button>
          <button
            class="bh-button"
            data-testid="confirm-clear-logs"
            data-variant="danger"
            type="button"
            @click="clearLogs"
          >
            清空日志
          </button>
        </div>
      </template>
    </UModal>
  </div>
</template>
