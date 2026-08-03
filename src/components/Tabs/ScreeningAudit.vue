<script setup lang="ts">
import { computed } from 'vue'

import { enabledFilterRuleIds, FILTER_RULES } from '@/domain/filtering'
import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

const emit = defineEmits<{
  openDelivery: []
}>()

const controller = useTaskWorkspaceController()
const runtime = controller.runtime
const settings = controller.settingsStore.settings

function ruleSummary(ruleId: keyof typeof FILTER_RULES): string {
  if (ruleId === 'job-direction') {
    const targets = settings.filter.direction.targetKeywords
      .map((item) => item.trim())
      .filter(Boolean)
    return targets.length > 0 ? `岗位方向：${targets.join('、')}` : '岗位方向'
  }
  if (ruleId === 'salary' && settings.filter.salary.min != null) {
    return `期望起薪：${(settings.filter.salary.min * 1000).toLocaleString('zh-CN')} 元`
  }
  return FILTER_RULES[ruleId].label
}

const activeRules = computed(() =>
  enabledFilterRuleIds(settings).map((ruleId) => ({
    ruleId,
    label: ruleSummary(ruleId),
  })),
)
const safetyNotes = computed(() => {
  const notes: Array<{ state: 'review' | 'exclude' | 'info'; text: string }> = []
  const hasDirectionGate =
    settings.filter.direction.enabled ||
    (settings.filter.jobTitle.enabled && settings.filter.jobTitle.mode === 'include')
  if (!hasDirectionGate) {
    notes.push({ state: 'review', text: '岗位方向未启用：系统不会判断职位方向是否匹配。' })
  }
  if (!settings.filter.salary.enabled) {
    notes.push({
      state: 'review',
      text: '薪资未启用：任意可解析或不可解析薪资都不会因薪资被排除。',
    })
  }
  if (runtime.screeningStale.value) {
    notes.push({ state: 'exclude', text: '设置或岗位已变化，当前队列不可投递。' })
  }
  if (runtime.counts.value.review > 0) {
    notes.push({ state: 'review', text: `${runtime.counts.value.review} 个岗位仍需人工复核。` })
  }
  if (runtime.screening.value && runtime.counts.value.selected === 0) {
    notes.push({ state: 'exclude', text: '投递队列为空，请至少保留一个明确合格岗位。' })
  }
  if (notes.length === 0) {
    notes.push({ state: 'info', text: '当前筛选快照、规则与岗位来源一致。' })
  }
  return notes
})
</script>

<template>
  <section
    class="bh-preflight bh-preflight--compact"
    data-testid="screening-audit"
    aria-label="投递前检查"
  >
    <header class="bh-preflight__header">
      <div>
        <h2 class="bh-section__title">投递前检查</h2>
        <p class="bh-muted">先看名单数量和风险提示，再逐项检查下方岗位。</p>
      </div>
      <span class="bh-status" :data-state="runtime.canStartDelivery.value ? 'pass' : 'review'">
        {{ runtime.canStartDelivery.value ? '可以投递' : '尚未就绪' }}
      </span>
    </header>

    <div class="bh-preflight__metrics">
      <div>
        <span>已选队列</span><strong>{{ runtime.counts.value.selected }}</strong>
      </div>
      <div>
        <span>明确合格</span><strong>{{ runtime.counts.value.passed }}</strong>
      </div>
      <div>
        <span>待复核</span><strong>{{ runtime.counts.value.review }}</strong>
      </div>
      <div>
        <span>已排除</span><strong>{{ runtime.counts.value.excluded }}</strong>
      </div>
    </div>

    <section class="bh-preflight__section bh-preflight__section--notes">
      <h3>安全提示</h3>
      <ul class="bh-preflight__notes">
        <li v-for="note in safetyNotes" :key="note.text">
          <span class="bh-status" :data-state="note.state">{{
            note.state === 'info' ? '就绪' : '注意'
          }}</span>
          <span>{{ note.text }}</span>
        </li>
      </ul>
    </section>

    <details class="bh-rule-disclosure">
      <summary>查看本次启用的 {{ activeRules.length }} 项硬条件</summary>
      <div v-if="activeRules.length" class="bh-cluster">
        <span v-for="rule in activeRules" :key="rule.ruleId" class="bh-status">
          {{ rule.label }}
        </span>
      </div>
      <p v-else class="bh-muted">未启用字段规则，仅保留默认安全去重。</p>
    </details>

    <div class="bh-preflight__actions">
      <div>
        <strong>{{ runtime.counts.value.selected }} 个岗位将进入首批投递</strong>
        <p class="bh-muted">首次确认后，后续分页会按同一规则自动筛选并继续。</p>
      </div>
      <UButton
        data-testid="request-delivery"
        icon="i-lucide-arrow-right"
        color="primary"
        :disabled="!runtime.canStartDelivery.value"
        @click="emit('openDelivery')"
      >
        {{ runtime.canStartDelivery.value ? '确认投递名单' : '请先完成名单检查' }}
      </UButton>
    </div>
  </section>
</template>
