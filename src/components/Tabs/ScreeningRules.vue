<script setup lang="ts">
import { computed, ref } from 'vue'

import ChoiceRuleField from '@/components/Settings/ChoiceRuleField.vue'
import KeywordRuleField from '@/components/Settings/KeywordRuleField.vue'
import RangeRuleField from '@/components/Settings/RangeRuleField.vue'
import { useHelper } from '@/composables/useHelper'
import { useSettings } from '@/composables/useSettings'

const emit = defineEmits<{ screened: [] }>()
const helper = useHelper()
const runtime = helper.deliveryRuntime
const settingsStore = useSettings()
const settings = settingsStore.settings
const actionError = ref<string | null>(null)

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
  const customOptions = unique(current).filter((value) => !observedSet.has(value))
  return [...observedOptions, ...customOptions]
}

const experienceOptions = computed(() =>
  uniqueOptions(
    settings.filter.experience.values,
    helper.jobList.value.map((job) => job.experienceName),
  ),
)
const educationOptions = computed(() =>
  uniqueOptions(
    settings.filter.education.values,
    helper.jobList.value.map((job) => job.degreeName),
  ),
)
const financingOptions = computed(() =>
  uniqueOptions(
    settings.filter.financingStage.values,
    helper.jobList.value.map((job) => job.brand.stageName),
  ),
)

const commonEnabledCount = computed(
  () =>
    [
      settings.filter.jobTitle.enabled,
      settings.filter.salary.enabled,
      settings.filter.experience.enabled,
      settings.filter.education.enabled,
      settings.filter.excludeContacted,
      settings.filter.sameHr,
    ].filter(Boolean).length,
)

const advancedEnabledCount = computed(
  () =>
    [
      settings.filter.company.enabled,
      settings.filter.companySize.enabled,
      settings.filter.industry.enabled,
      settings.filter.financingStage.enabled,
      settings.filter.skills.enabled,
      settings.filter.benefits.enabled,
      settings.filter.recruiterOnlineOnly,
      settings.filter.excludeHeadhunter,
      settings.filter.sameCompany,
      settings.filter.jobDescription.enabled,
      settings.filter.fullAddress.enabled,
      settings.filter.recruiterTitle.enabled,
      settings.filter.maxInactiveDays != null,
      settings.filter.excludeGoldHr,
      settings.filter.mapEnabled,
      settings.filter.aiEnabled,
    ].filter(Boolean).length,
)

const advancedItems = computed(() => [
  {
    label: `展开高级规则 (${advancedEnabledCount.value})`,
    value: 'advanced',
    icon: 'i-lucide-sliders-horizontal',
  },
])

const validationErrors = computed(() =>
  settingsStore.filterValidationErrors.value.map((item) => item.reason),
)
const screeningActionLabel = computed(() => {
  if (runtime.phase.value === 'screening') return '筛选中'
  if (runtime.canStartScreening.value) return runtime.screening.value ? '重新筛选' : '运行筛选'
  if (validationErrors.value.length > 0) return '修正筛选配置'
  if (['pending', 'saving'].includes(settingsStore.saveState.status)) return '等待配置保存'
  if (settingsStore.saveState.status === 'error') return '配置保存失败'
  if (['confirming', 'countdown', 'delivering'].includes(runtime.phase.value))
    return '投递任务进行中'
  return '暂不可筛选'
})

function setActivityEnabled(enabled: boolean): void {
  settings.filter.maxInactiveDays = enabled ? (settings.filter.maxInactiveDays ?? 7) : null
}

async function runScreening(): Promise<void> {
  actionError.value = null
  try {
    await runtime.preScreen()
    emit('screened')
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <section class="flex flex-col gap-4 py-2" aria-label="严格筛选规则">
    <div class="border-y border-default py-3 flex flex-wrap items-center gap-2">
      <UBadge color="neutral" variant="subtle">硬条件 · 全部满足</UBadge>
      <span class="text-sm text-muted">已启用 {{ commonEnabledCount + advancedEnabledCount }}</span>
      <UBadge v-if="runtime.screeningStale.value" color="warning" variant="subtle">
        结果待更新
      </UBadge>
      <div class="ml-auto">
        <UButton
          data-testid="run-screening"
          icon="i-lucide-scan-search"
          color="primary"
          :loading="runtime.phase.value === 'screening'"
          :disabled="!runtime.canStartScreening.value"
          @click="runScreening"
        >
          {{ screeningActionLabel }}
        </UButton>
      </div>
    </div>

    <div v-if="validationErrors.length" class="border-l-2 border-error pl-3 text-sm text-error">
      <div v-for="error in validationErrors" :key="error">{{ error }}</div>
    </div>
    <p v-if="actionError" class="text-sm text-error break-words">{{ actionError }}</p>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
      <KeywordRuleField v-model="settings.filter.jobTitle" label="岗位名" />
      <RangeRuleField v-model="settings.filter.salary" label="薪资" unit="K" />
      <ChoiceRuleField
        v-model="settings.filter.experience"
        label="经验"
        :options="experienceOptions"
      />
      <ChoiceRuleField
        v-model="settings.filter.education"
        label="学历"
        :options="educationOptions"
      />
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <USwitch v-model="settings.filter.excludeContacted" label="排除已沟通岗位" />
      <USwitch v-model="settings.filter.sameHr" label="排除历史投递 HR" />
    </div>

    <div class="flex items-center gap-2 pt-1">
      <strong class="text-sm">高级规则</strong>
      <UBadge color="neutral" variant="subtle">{{ advancedEnabledCount }}</UBadge>
    </div>
    <UAccordion
      type="single"
      collapsible
      :items="advancedItems"
      :unmount-on-hide="false"
      :ui="{ content: 'data-[state=open]:pt-2 data-[state=open]:pb-4 px-2' }"
    >
      <template #body>
        <div class="flex flex-col gap-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
            <KeywordRuleField v-model="settings.filter.company" label="公司名" />
            <RangeRuleField v-model="settings.filter.companySize" label="公司规模" unit="人" />
            <KeywordRuleField v-model="settings.filter.industry" label="行业" />
            <ChoiceRuleField
              v-model="settings.filter.financingStage"
              label="融资阶段"
              :options="financingOptions"
            />
            <KeywordRuleField v-model="settings.filter.skills" label="技能" />
            <KeywordRuleField v-model="settings.filter.benefits" label="福利" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <USwitch v-model="settings.filter.recruiterOnlineOnly" label="仅在线招聘者" />
            <USwitch v-model="settings.filter.excludeHeadhunter" label="排除猎头" />
            <USwitch v-model="settings.filter.sameCompany" label="排除历史投递公司" />
            <USwitch v-model="settings.filter.excludeGoldHr" label="排除金牌 HR" />
          </div>

          <USeparator label="岗位详情规则" />
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
            <KeywordRuleField v-model="settings.filter.jobDescription" label="岗位详情" />
            <KeywordRuleField v-model="settings.filter.fullAddress" label="完整地址" />
            <KeywordRuleField v-model="settings.filter.recruiterTitle" label="招聘者职位" />
            <div class="border-b border-default pb-3 flex flex-col gap-2">
              <USwitch
                :model-value="settings.filter.maxInactiveDays != null"
                label="招聘者活跃度"
                @update:model-value="setActivityEnabled"
              />
              <UInputNumber
                v-if="settings.filter.maxInactiveDays != null"
                v-model="settings.filter.maxInactiveDays"
                :min="0"
                :max="365"
                suffix="天"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <USwitch v-model="settings.filter.mapEnabled" label="地图筛选" />
            <USwitch v-model="settings.filter.aiEnabled" label="AI 筛选" />
          </div>

          <div
            v-if="settings.filter.mapEnabled"
            class="border-y border-default py-3 grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <UFormField label="地图 API Key">
              <UInput v-model="settings.filter.map.apiKey" type="password" />
            </UFormField>
            <UFormField label="地图起点">
              <UInput v-model="settings.filter.map.origin" />
            </UFormField>
            <UFormField label="直线距离上限 (km)">
              <UInputNumber v-model="settings.filter.map.maxStraightKm" :min="0" />
            </UFormField>
            <UFormField label="驾车距离上限 (km)">
              <UInputNumber v-model="settings.filter.map.maxDrivingKm" :min="0" />
            </UFormField>
            <UFormField label="驾车时长上限 (分钟)">
              <UInputNumber v-model="settings.filter.map.maxDrivingMinutes" :min="0" />
            </UFormField>
            <UFormField label="步行距离上限 (km)">
              <UInputNumber v-model="settings.filter.map.maxWalkingKm" :min="0" />
            </UFormField>
            <UFormField label="步行时长上限 (分钟)">
              <UInputNumber v-model="settings.filter.map.maxWalkingMinutes" :min="0" />
            </UFormField>
          </div>
        </div>
      </template>
    </UAccordion>
  </section>
</template>
