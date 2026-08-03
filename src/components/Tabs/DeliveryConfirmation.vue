<script setup lang="ts">
import { computed, ref } from 'vue'

import { enabledFilterRuleIds, FILTER_RULES } from '@/domain/filtering'
import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

const controller = useTaskWorkspaceController()
const helper = controller.helper
const runtime = controller.runtime
const settings = controller.settingsStore.settings
const actionError = ref<string | null>(null)

const confirmationOpen = computed({
  get: () => runtime.confirmationOpen.value,
  set: (open: boolean) => {
    if (!open && runtime.confirmationOpen.value) runtime.cancelConfirmation()
  },
})
const confirmationJobs = computed(() => {
  const keys = new Set(runtime.sessionSnapshot.value?.jobKeys ?? [])
  return helper.jobList.value.filter((job) => keys.has(job.key))
})
const visibleJobs = computed(() => confirmationJobs.value.slice(0, 8))
const remainingJobs = computed(() => Math.max(0, confirmationJobs.value.length - 8))
const activeRules = computed(() =>
  enabledFilterRuleIds(settings).map((ruleId) => {
    if (ruleId === 'job-direction') {
      const targets = settings.filter.direction.targetKeywords
        .map((item) => item.trim())
        .filter(Boolean)
      return targets.length ? `方向：${targets.join('、')}` : '岗位方向'
    }
    if (ruleId === 'salary' && settings.filter.salary.min != null) {
      return `期望起薪：${(settings.filter.salary.min * 1000).toLocaleString('zh-CN')} 元`
    }
    return FILTER_RULES[ruleId].label
  }),
)
const coreRules = computed(() => activeRules.value.slice(0, 4))
const advancedRules = computed(() => activeRules.value.slice(4))
const warnings = computed(() => {
  const result: string[] = []
  if (!settings.filter.direction.enabled) result.push('岗位方向未启用')
  if (!settings.filter.salary.enabled) result.push('期望起薪未启用')
  if (runtime.counts.value.review > 0)
    result.push(`${runtime.counts.value.review} 个待复核岗位不进入首批队列`)
  return result
})

async function confirm(): Promise<void> {
  actionError.value = null
  try {
    runtime.confirmDelivery()
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <UModal
    v-model:open="confirmationOpen"
    title="确认本次自动投递"
    description="确认一次后，后续分页将沿用同一组规则。"
    :ui="{ content: 'z-230 bh-confirmation-modal' }"
  >
    <template #body>
      <div class="bh-confirmation-summary">
        <div class="bh-confirmation-summary__hero">
          <div>
            <span>首批队列</span><strong>{{ confirmationJobs.length }}</strong
            ><small>个岗位</small>
          </div>
          <div>
            <span>今日剩余配额</span><strong>{{ runtime.remainingDeliveryAllowance.value }}</strong
            ><small>个</small>
          </div>
        </div>
        <div class="bh-confirmation-summary__facts">
          <span
            ><UIcon name="i-lucide-timer" />间隔 {{ settings.delivery.intervalSeconds }} 秒</span
          >
          <span><UIcon name="i-lucide-files" />后续分页自动继续</span>
          <span><UIcon name="i-lucide-shield-check" />未知结果会暂停</span>
        </div>
        <section>
          <h3>核心条件</h3>
          <div class="bh-cluster">
            <span v-for="rule in coreRules" :key="rule" class="bh-status" data-state="info">{{
              rule
            }}</span>
          </div>
        </section>
        <div v-if="warnings.length" class="bh-notice" data-state="review">
          <UIcon name="i-lucide-triangle-alert" />
          <ul>
            <li v-for="warning in warnings" :key="warning">{{ warning }}</li>
          </ul>
        </div>
        <details v-if="advancedRules.length" class="bh-rule-disclosure">
          <summary>查看其余 {{ advancedRules.length }} 项硬条件</summary>
          <div class="bh-cluster">
            <span v-for="rule in advancedRules" :key="rule" class="bh-status">{{ rule }}</span>
          </div>
        </details>
        <section>
          <h3>首批投递名单</h3>
          <ol class="bh-confirmation__queue">
            <li v-for="job in visibleJobs" :key="job.key">
              <span>{{ job.jobName }} · {{ job.brand.name }}</span
              ><strong>{{ job.salary }}</strong>
            </li>
          </ol>
          <p v-if="remainingJobs" class="bh-muted">另有 {{ remainingJobs }} 个岗位未展开。</p>
        </section>
        <p v-if="actionError" class="bh-notice" data-state="exclude" role="alert">
          {{ actionError }}
        </p>
      </div>
    </template>
    <template #footer>
      <UButton color="neutral" variant="subtle" @click="runtime.cancelConfirmation()"
        >返回名单</UButton
      >
      <UButton data-testid="confirm-delivery" color="primary" icon="i-lucide-send" @click="confirm"
        >确认并开始投递 {{ confirmationJobs.length }} 个岗位</UButton
      >
    </template>
  </UModal>
</template>
