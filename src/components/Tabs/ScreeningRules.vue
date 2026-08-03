<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import ChoiceRuleField from '@/components/Settings/ChoiceRuleField.vue'
import DirectionRuleField from '@/components/Settings/DirectionRuleField.vue'
import KeywordRuleField from '@/components/Settings/KeywordRuleField.vue'
import RangeRuleField from '@/components/Settings/RangeRuleField.vue'
import SalaryExpectationField from '@/components/Settings/SalaryExpectationField.vue'
import { FILTER_RULES, type FilterRuleId } from '@/domain/filtering'
import type { ValidationIssue } from '@/domain/validation'
import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

const emit = defineEmits<{
  openIntegrations: []
}>()

const controller = useTaskWorkspaceController()
const helper = controller.helper
const runtime = controller.runtime
const settingsStore = controller.settingsStore
const draft = controller.draft
const rulesRoot = ref<HTMLElement>()

const categories = [
  {
    value: 'job',
    label: '岗位',
    icon: 'i-lucide-briefcase-business',
    keywords: '岗位 经验 学历 技能 福利 职位',
  },
  {
    value: 'company',
    label: '公司',
    icon: 'i-lucide-building-2',
    keywords: '公司 规模 行业 融资',
  },
  {
    value: 'recruiter',
    label: '招聘者',
    icon: 'i-lucide-user-round-search',
    keywords: '招聘者 hr 在线 猎头 活跃 金牌',
  },
  {
    value: 'details',
    label: '岗位详情',
    icon: 'i-lucide-file-search-2',
    keywords: '岗位详情 描述 地址',
  },
  {
    value: 'services',
    label: '地图与 AI',
    icon: 'i-lucide-route',
    keywords: '地图 距离 驾车 步行 ai 模型 提示词 分数',
  },
] as const
type RuleCategory = (typeof categories)[number]['value']
const activeCategory = ref<RuleCategory>('job')

const normalizedSearch = computed(() => controller.advancedSearch.value.trim().toLowerCase())
const visibleCategories = computed(() => {
  const query = normalizedSearch.value
  if (!query) return categories
  return categories.filter((category) =>
    `${category.label} ${category.keywords}`.toLowerCase().includes(query),
  )
})

watch(visibleCategories, (visible) => {
  if (!visible.some((category) => category.value === activeCategory.value) && visible[0]) {
    activeCategory.value = visible[0].value
  }
})

function uniqueOptions(current: string[], observed: Array<string | undefined>): string[] {
  const unique = (values: Array<string | undefined>): string[] => {
    const result: string[] = []
    const seen = new Set<string>()
    for (const value of values) {
      const normalized = value?.trim()
      if (!normalized || seen.has(normalized)) continue
      seen.add(normalized)
      result.push(normalized)
    }
    return result
  }
  const observedOptions = unique(observed)
  const observedSet = new Set(observedOptions)
  return [...observedOptions, ...unique(current).filter((value) => !observedSet.has(value))]
}

const experienceOptions = computed(() =>
  uniqueOptions(
    draft.value.filter.experience.values,
    helper.jobList.value.map((job) => job.experienceName),
  ),
)
const educationOptions = computed(() =>
  uniqueOptions(
    draft.value.filter.education.values,
    helper.jobList.value.map((job) => job.degreeName),
  ),
)
const financingOptions = computed(() =>
  uniqueOptions(
    draft.value.filter.financingStage.values,
    helper.jobList.value.map((job) => job.brand.stageName),
  ),
)
const modelOptions = computed(() =>
  settingsStore.settings.ai.models.map((model) => ({
    label: model.name || model.model || model.id,
    value: model.id,
  })),
)

const enabledCount = computed(
  () =>
    [
      draft.value.filter.direction.enabled,
      draft.value.filter.jobTitle.enabled,
      draft.value.filter.salary.enabled,
      draft.value.filter.experience.enabled,
      draft.value.filter.education.enabled,
      draft.value.filter.excludeContacted,
      draft.value.filter.sameHr,
      draft.value.filter.company.enabled,
      draft.value.filter.companySize.enabled,
      draft.value.filter.industry.enabled,
      draft.value.filter.financingStage.enabled,
      draft.value.filter.skills.enabled,
      draft.value.filter.benefits.enabled,
      draft.value.filter.recruiterOnlineOnly,
      draft.value.filter.excludeHeadhunter,
      draft.value.filter.sameCompany,
      draft.value.filter.jobDescription.enabled,
      draft.value.filter.fullAddress.enabled,
      draft.value.filter.recruiterTitle.enabled,
      draft.value.filter.maxInactiveDays != null,
      draft.value.filter.excludeGoldHr,
      draft.value.filter.mapEnabled,
      draft.value.filter.aiEnabled,
    ].filter(Boolean).length,
)
const advancedCount = computed(() => Math.max(0, enabledCount.value - 4))
const canCancelToSnapshot = computed(
  () =>
    runtime.screening.value?.stage === 'advanced' &&
    runtime.screening.value.configurationErrors.length === 0 &&
    !runtime.screeningStale.value,
)
const resetImpact = computed(() => {
  const snapshot = runtime.screening.value
  if (!snapshot) return { reviews: 0, selections: 0 }
  return {
    reviews: Object.keys(snapshot.reviewOverrides).length,
    selections: Object.values(snapshot.deliverySelections ?? {}).filter(
      (selected) => selected === false,
    ).length,
  }
})

function fieldError(ruleId: FilterRuleId): string | undefined {
  return controller.draftIssues.value.find((item) => item.ruleId === ruleId)?.message
}

function validationFieldError(field: string): string | undefined {
  return controller.draftIssues.value.find((item) => item.field === field)?.message
}

function categoryForIssue(issue: ValidationIssue): RuleCategory | 'core' {
  if (issue.ruleId) {
    if (['job-direction', 'salary', 'contacted', 'same-hr'].includes(issue.ruleId)) return 'core'
    const category = FILTER_RULES[issue.ruleId as FilterRuleId]?.category
    if (category === 'job' || category === 'company' || category === 'recruiter') return category
    if (category === 'details') return 'details'
    if (category === 'map' || category === 'ai') return 'services'
  }
  if (issue.field.startsWith('filter.map') || issue.field.startsWith('ai.filtering')) {
    return 'services'
  }
  return 'core'
}

async function focusIssue(issue: ValidationIssue): Promise<void> {
  const category = categoryForIssue(issue)
  if (category !== 'core') {
    activeCategory.value = category
    controller.advancedOpen.value = true
  }
  await nextTick()
  const selector = issue.ruleId
    ? `[data-rule-id="${issue.ruleId}"]`
    : `[data-validation-field="${issue.field}"]`
  const target = rulesRoot.value?.querySelector<HTMLElement>(selector)
  const focusable = target?.matches('input, textarea, button, select, [tabindex]')
    ? target
    : target?.querySelector<HTMLElement>('input, textarea, button, select, [tabindex]')
  focusable?.focus({ preventScroll: true })
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  target?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
}

function setActivityEnabled(enabled: boolean): void {
  draft.value.filter.maxInactiveDays = enabled ? (draft.value.filter.maxInactiveDays ?? 7) : null
}

async function runScreening(): Promise<void> {
  await controller.requestApplyAndScreen()
  const issue = controller.draftIssues.value[0]
  if (controller.applyError.value && issue) await focusIssue(issue)
}

async function confirmReset(): Promise<void> {
  await controller.confirmApplyAndScreen()
  const issue = controller.draftIssues.value[0]
  if (controller.applyError.value && issue) await focusIssue(issue)
}

const actionLabel = computed(() => {
  if (controller.screeningStarting.value || runtime.phase.value === 'screening') return '正在筛选'
  if (controller.draftIssues.value.length > 0) return '修正后再筛选'
  if (controller.draftDirty.value) return `应用条件并筛选 ${helper.jobList.value.length} 个岗位`
  return `筛选 ${helper.jobList.value.length} 个岗位`
})
</script>

<template>
  <section ref="rulesRoot" class="bh-task-config" aria-label="本次筛选目标">
    <div class="bh-section-heading">
      <div>
        <span class="bh-eyebrow">本次任务</span>
        <h2>设置真正愿意投递的岗位</h2>
        <p>先完成方向与期望起薪，其他条件按需添加，不会自动放宽。</p>
      </div>
      <span class="bh-status" :data-state="controller.draftDirty.value ? 'review' : 'info'">
        {{ controller.draftDirty.value ? '有未应用修改' : `已启用 ${enabledCount} 项条件` }}
      </span>
    </div>

    <div class="bh-core-rule-grid">
      <DirectionRuleField
        v-model="draft.filter.direction"
        data-rule-id="job-direction"
        :error="fieldError('job-direction')"
      />
      <SalaryExpectationField
        v-model="draft.filter.salary"
        data-rule-id="salary"
        :error="fieldError('salary')"
      />
    </div>

    <div class="bh-safety-row" aria-label="安全去重">
      <div>
        <strong>安全去重</strong>
        <span>减少重复沟通，默认保持开启</span>
      </div>
      <label data-rule-id="contacted">
        <USwitch v-model="draft.filter.excludeContacted" aria-label="排除已沟通岗位" />
        <span>排除已沟通</span>
      </label>
      <label data-rule-id="same-hr">
        <USwitch v-model="draft.filter.sameHr" aria-label="排除历史投递 HR" />
        <span>排除历史 HR</span>
      </label>
    </div>

    <button class="bh-more-rules" type="button" @click="controller.advancedOpen.value = true">
      <span class="bh-more-rules__icon"><UIcon name="i-lucide-sliders-horizontal" /></span>
      <span>
        <strong>更多筛选条件</strong>
        <small>经验、学历、公司、招聘者、地图与 AI</small>
      </span>
      <span class="bh-status" data-state="info">{{ advancedCount }} 项已启用</span>
      <UIcon name="i-lucide-chevron-right" aria-hidden="true" />
    </button>

    <div v-if="controller.draftConflict.value" class="bh-notice" data-state="review" role="alert">
      <UIcon name="i-lucide-refresh-cw" aria-hidden="true" />
      <span>配置已在其他位置变化，请放弃当前草稿后重新编辑。</span>
      <UButton color="neutral" variant="subtle" @click="controller.discardDraft">重新载入</UButton>
    </div>
    <div v-if="controller.applyError.value" class="bh-notice" data-state="exclude" role="alert">
      <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
      <span>{{ controller.applyError.value }}</span>
    </div>

    <footer class="bh-primary-action-bar">
      <div>
        <strong>{{ helper.jobList.value.length }} 个岗位待筛选</strong>
        <span>条件只在点击主按钮后一次保存并生效。</span>
      </div>
      <div class="bh-cluster">
        <UButton
          v-if="canCancelToSnapshot"
          data-testid="cancel-rule-draft"
          color="neutral"
          variant="subtle"
          @click="controller.closeConfiguration"
          >取消修改</UButton
        >
        <UButton
          data-testid="run-screening"
          icon="i-lucide-scan-search"
          color="primary"
          size="xl"
          :loading="controller.screeningStarting.value"
          :disabled="
            controller.screeningStarting.value ||
            controller.taskLocked.value ||
            helper.sourceState.value !== 'ready'
          "
          @click="runScreening"
        >
          {{ actionLabel }}
        </UButton>
      </div>
    </footer>

    <USlideover
      v-model:open="controller.advancedOpen.value"
      title="更多筛选条件"
      description="所有启用条件都是硬条件，不会被自动放宽。"
      :ui="{ content: 'z-220 bh-filter-drawer', body: 'p-0 min-h-0' }"
    >
      <template #body>
        <div class="bh-filter-drawer__body">
          <div class="bh-filter-drawer__search">
            <UInput
              v-model="controller.advancedSearch.value"
              icon="i-lucide-search"
              placeholder="搜索条件，例如学历、公司或距离"
              aria-label="搜索筛选条件"
            />
          </div>
          <nav class="bh-filter-drawer__nav" aria-label="高级筛选分类">
            <button
              v-for="category in visibleCategories"
              :key="category.value"
              type="button"
              :data-active="activeCategory === category.value"
              @click="activeCategory = category.value"
            >
              <UIcon :name="category.icon" aria-hidden="true" />
              {{ category.label }}
            </button>
          </nav>

          <div v-if="visibleCategories.length === 0" class="bh-empty">
            <strong>没有匹配的筛选条件</strong>
            <p>换一个关键词，或清空搜索查看全部条件。</p>
          </div>

          <section v-else-if="activeCategory === 'job'" class="bh-rule-grid" data-rule-panel="job">
            <KeywordRuleField
              v-model="draft.filter.jobTitle"
              data-rule-id="job-title"
              label="岗位名精细规则"
              :error="fieldError('job-title')"
            />
            <ChoiceRuleField
              v-model="draft.filter.experience"
              data-rule-id="experience"
              label="经验"
              :options="experienceOptions"
              :error="fieldError('experience')"
            />
            <ChoiceRuleField
              v-model="draft.filter.education"
              data-rule-id="education"
              label="学历"
              :options="educationOptions"
              :error="fieldError('education')"
            />
            <KeywordRuleField
              v-model="draft.filter.skills"
              data-rule-id="skills"
              label="技能精细规则"
              :error="fieldError('skills')"
            />
            <KeywordRuleField
              v-model="draft.filter.benefits"
              data-rule-id="benefits"
              label="福利"
              :error="fieldError('benefits')"
            />
          </section>

          <section
            v-else-if="activeCategory === 'company'"
            class="bh-rule-grid"
            data-rule-panel="company"
          >
            <KeywordRuleField
              v-model="draft.filter.company"
              data-rule-id="company"
              label="公司名"
              :error="fieldError('company')"
            />
            <RangeRuleField
              v-model="draft.filter.companySize"
              data-rule-id="company-size"
              label="公司规模"
              unit="人"
              :error="fieldError('company-size')"
            />
            <KeywordRuleField
              v-model="draft.filter.industry"
              data-rule-id="industry"
              label="行业"
              :error="fieldError('industry')"
            />
            <ChoiceRuleField
              v-model="draft.filter.financingStage"
              data-rule-id="financing-stage"
              label="融资阶段"
              :options="financingOptions"
              :error="fieldError('financing-stage')"
            />
            <label class="bh-switch-row" data-rule-id="same-company"
              ><USwitch v-model="draft.filter.sameCompany" aria-label="排除历史投递公司" /><span
                >排除历史投递公司</span
              ></label
            >
          </section>

          <section
            v-else-if="activeCategory === 'recruiter'"
            class="bh-rule-grid"
            data-rule-panel="recruiter"
          >
            <label class="bh-switch-row" data-rule-id="recruiter-online"
              ><USwitch v-model="draft.filter.recruiterOnlineOnly" aria-label="仅在线招聘者" /><span
                >仅在线招聘者</span
              ></label
            >
            <label class="bh-switch-row" data-rule-id="headhunter"
              ><USwitch v-model="draft.filter.excludeHeadhunter" aria-label="排除猎头" /><span
                >排除猎头</span
              ></label
            >
            <label class="bh-switch-row" data-rule-id="gold-hr"
              ><USwitch v-model="draft.filter.excludeGoldHr" aria-label="排除金牌 HR" /><span
                >排除金牌 HR</span
              ></label
            >
            <KeywordRuleField
              v-model="draft.filter.recruiterTitle"
              data-rule-id="recruiter-title"
              label="招聘者职位"
              :error="fieldError('recruiter-title')"
            />
            <div class="bh-control" data-rule-id="activity">
              <label class="bh-switch-row"
                ><USwitch
                  :model-value="draft.filter.maxInactiveDays != null"
                  aria-label="限制招聘者活跃度"
                  @update:model-value="setActivityEnabled"
                /><span>招聘者活跃度</span></label
              >
              <UInputNumber
                v-if="draft.filter.maxInactiveDays != null"
                v-model="draft.filter.maxInactiveDays"
                :min="0"
                :max="365"
                suffix="天"
              />
            </div>
          </section>

          <section
            v-else-if="activeCategory === 'details'"
            class="bh-rule-grid"
            data-rule-panel="details"
          >
            <KeywordRuleField
              v-model="draft.filter.jobDescription"
              data-rule-id="job-description"
              label="岗位详情规则"
              :error="fieldError('job-description')"
            />
            <KeywordRuleField
              v-model="draft.filter.fullAddress"
              data-rule-id="full-address"
              label="完整地址"
              :error="fieldError('full-address')"
            />
          </section>

          <section v-else class="bh-stack" data-rule-panel="services">
            <div class="bh-service-rule" data-rule-id="map">
              <div class="bh-panel-heading">
                <div>
                  <h3>地图筛选</h3>
                  <p>按直线、驾车或步行距离排除过远岗位。</p>
                </div>
                <USwitch v-model="draft.filter.mapEnabled" aria-label="启用地图筛选" />
              </div>
              <div v-if="draft.filter.mapEnabled" class="bh-rule-grid">
                <div class="bh-integration-summary" data-validation-field="filter.map.apiKey">
                  <span>{{ draft.filter.map.apiKey ? '地图服务已配置' : '地图服务未配置' }}</span
                  ><UButton color="neutral" variant="subtle" @click="emit('openIntegrations')"
                    >管理凭据</UButton
                  >
                </div>
                <UFormField
                  label="直线距离上限（km）"
                  data-validation-field="filter.map.limits"
                  :error="validationFieldError('filter.map.limits')"
                  ><UInputNumber v-model="draft.filter.map.maxStraightKm" :min="0"
                /></UFormField>
                <UFormField label="驾车距离上限（km）"
                  ><UInputNumber v-model="draft.filter.map.maxDrivingKm" :min="0"
                /></UFormField>
                <UFormField label="驾车时长上限（分钟）"
                  ><UInputNumber v-model="draft.filter.map.maxDrivingMinutes" :min="0"
                /></UFormField>
                <UFormField label="步行距离上限（km）"
                  ><UInputNumber v-model="draft.filter.map.maxWalkingKm" :min="0"
                /></UFormField>
                <UFormField label="步行时长上限（分钟）"
                  ><UInputNumber v-model="draft.filter.map.maxWalkingMinutes" :min="0"
                /></UFormField>
              </div>
            </div>

            <div class="bh-service-rule" data-rule-id="ai">
              <div class="bh-panel-heading">
                <div>
                  <h3>AI 筛选</h3>
                  <p>在硬条件之后使用指定模型判断岗位详情。</p>
                </div>
                <USwitch v-model="draft.filter.aiEnabled" aria-label="启用 AI 筛选" />
              </div>
              <div v-if="draft.filter.aiEnabled" class="bh-rule-grid">
                <UFormField
                  label="筛选模型"
                  data-validation-field="ai.filteringModel"
                  :error="validationFieldError('ai.filteringModel')"
                  ><USelectMenu
                    v-model="draft.ai.filteringModel"
                    :items="modelOptions"
                    value-key="value"
                    label-key="label"
                /></UFormField>
                <UFormField label="合格分数"
                  ><UInputNumber v-model="draft.ai.filteringScore" :min="0" :max="100"
                /></UFormField>
                <UFormField label="筛选提示词"
                  ><UTextarea v-model="draft.ai.filteringPrompt" :rows="5"
                /></UFormField>
                <div class="bh-integration-summary">
                  <span>{{
                    modelOptions.length ? `已配置 ${modelOptions.length} 个模型` : '还没有可用模型'
                  }}</span
                  ><UButton color="neutral" variant="subtle" @click="emit('openIntegrations')"
                    >管理模型</UButton
                  >
                </div>
              </div>
            </div>
          </section>
        </div>
      </template>
      <template #footer>
        <div class="bh-drawer-actions">
          <UButton color="neutral" variant="subtle" @click="controller.advancedOpen.value = false"
            >返回核心条件</UButton
          >
          <UButton
            color="primary"
            :loading="controller.screeningStarting.value"
            :disabled="controller.screeningStarting.value"
            @click="runScreening"
            >{{ actionLabel }}</UButton
          >
        </div>
      </template>
    </USlideover>

    <UModal v-model:open="controller.resetWarningOpen.value" title="重新筛选会重置人工决定">
      <template #body>
        <div class="bh-confirmation">
          <p>
            当前待复核处理结果和手动剔除的队列状态只对旧筛选快照有效。继续后将按新条件重新计算。
          </p>
          <ul class="bh-stack">
            <li>将重置 {{ resetImpact.reviews }} 个人工复核决定</li>
            <li>将恢复 {{ resetImpact.selections }} 个手动剔除的合格岗位</li>
          </ul>
        </div>
      </template>
      <template #footer>
        <UButton color="neutral" variant="subtle" @click="controller.resetWarningOpen.value = false"
          >取消</UButton
        >
        <UButton
          color="primary"
          :loading="controller.screeningStarting.value"
          :disabled="controller.screeningStarting.value"
          @click="confirmReset"
          >继续并重新筛选</UButton
        >
      </template>
    </UModal>
  </section>
</template>
