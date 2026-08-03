<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import Appearance from '@/components/Tabs/ConfigItem/Appearance.vue'
import { useHelper } from '@/composables/useHelper'
import { useSettings } from '@/composables/useSettings'
import { useStatistics } from '@/composables/useStatistics'
import type { SettingsDataCategory, SettingsV2 } from '@/domain/settings'
import { exportJson, importJson } from '@/utils/jsonImportExport'

const settingsStore = useSettings()
const statistics = useStatistics()
const helper = useHelper()
const settings = settingsStore.settings
const toast = useToast()

const props = defineProps<{
  initialSection?: string
}>()

const sections = [
  { label: '投递与安全', value: 'delivery', description: '配额、节奏与失败暂停' },
  { label: '招呼语', value: 'message', description: '招呼语与发送延迟' },
  { label: '集成服务', value: 'integrations', description: '地图凭据与 AI 模型' },
  { label: '隐私与界面', value: 'appearance', description: '隐私伪装与记录面板' },
  { label: '数据', value: 'data', description: '导入导出与分类清理' },
] as const
type SettingSection = (typeof sections)[number]['value']

const activeSection = ref<SettingSection>('delivery')

watch(
  () => props.initialSection,
  (section) => {
    if (sections.some((item) => item.value === section)) {
      activeSection.value = section as SettingSection
    }
  },
  { immediate: true },
)

const taskCriticalLocked = computed(() =>
  ['confirming', 'countdown', 'delivering', 'reviewing'].includes(
    helper.deliveryRuntime.phase.value,
  ),
)

function navigateToSection(section: SettingSection): void {
  activeSection.value = section
}

const saveLabels = {
  idle: '就绪',
  pending: '等待保存',
  saving: '保存中',
  saved: '已保存',
  error: '保存失败',
} as const
const saveLabel = computed(() => saveLabels[settingsStore.saveState.status])
const saveState = computed<'pass' | 'review' | 'exclude' | undefined>(() => {
  switch (settingsStore.saveState.status) {
    case 'saved':
      return 'pass'
    case 'pending':
    case 'saving':
      return 'review'
    case 'error':
      return 'exclude'
    default:
      return undefined
  }
})

function fieldError(field: string): string | undefined {
  return settingsStore.validationErrors.value.find((issue) => issue.field === field)?.message
}

const modelOptions = computed(() =>
  settings.ai.models.map((model) => ({
    label: model.name || model.model || model.id,
    value: model.id,
  })),
)

function addModel(): void {
  const id = globalThis.crypto?.randomUUID?.() ?? `model-${Date.now()}`
  settings.ai.models.push({
    id,
    name: '新模型',
    baseUrl: 'https://api.openai.com/v1',
    model: '',
    apiKey: '',
  })
  if (!settings.ai.filteringModel) settings.ai.filteringModel = id
}

async function exportSettings(): Promise<void> {
  exportJson(settingsStore.exportSettings(), 'BossHelper-v0.7.0-配置')
}

async function importSettings(): Promise<void> {
  if (taskCriticalLocked.value) {
    toast.add({ title: '请先暂停当前任务再导入配置', color: 'warning' })
    return
  }
  try {
    settingsStore.importSettings(await importJson())
    toast.add({ title: '配置已导入', color: 'success' })
  } catch (error) {
    toast.add({
      title: '配置导入失败',
      description: error instanceof Error ? error.message : String(error),
      color: 'error',
    })
  }
}

async function exportStatistics(): Promise<void> {
  const value = JSON.parse(await statistics.getStatistics()) as object
  exportJson(value, 'BossHelper-投递统计')
}

type PendingAction =
  | { kind: 'clear'; category: SettingsDataCategory; label: string }
  | { kind: 'reset'; label: string }
  | {
      kind: 'remove-model'
      modelId: string
      label: string
      consequences: string[]
    }

const pendingAction = ref<PendingAction | null>(null)
const confirmationOpen = computed({
  get: () => pendingAction.value != null,
  set: (open: boolean) => {
    if (!open) pendingAction.value = null
  },
})
const confirmationTitle = computed(() => {
  if (pendingAction.value?.kind === 'remove-model') return '确认删除 AI 模型'
  if (pendingAction.value?.kind === 'reset') return '确认恢复默认设置'
  return '确认清理数据'
})
const confirmationActionLabel = computed(() => {
  if (pendingAction.value?.kind === 'remove-model') return '删除此模型'
  if (pendingAction.value?.kind === 'reset') return '恢复默认设置'
  return '清理所选数据'
})

function requestRemoveModel(model: SettingsV2['ai']['models'][number]): void {
  const consequences: string[] = []
  if (settings.ai.filteringModel === model.id) {
    consequences.push('AI 筛选将停止使用此模型，重新选择模型前无法调用它。')
  }
  if (settings.ai.greetingModel === model.id) {
    consequences.push('AI 招呼语将停止使用此模型，重新选择模型前无法调用它。')
  }
  if (consequences.length === 0) {
    consequences.push('该模型当前未被筛选或招呼语功能选中。')
  }
  pendingAction.value = {
    kind: 'remove-model',
    modelId: model.id,
    label: model.name || model.model || model.id,
    consequences,
  }
}

async function confirmDataAction(): Promise<void> {
  const action = pendingAction.value
  if (!action) return
  if (taskCriticalLocked.value) {
    pendingAction.value = null
    toast.add({ title: '请先暂停当前任务再执行此操作', color: 'warning' })
    return
  }
  try {
    if (action.kind === 'reset') {
      settingsStore.resetSettings()
      toast.add({ title: '设置已恢复默认值', color: 'success' })
    } else if (action.kind === 'remove-model') {
      const index = settings.ai.models.findIndex((model) => model.id === action.modelId)
      if (index >= 0) settings.ai.models.splice(index, 1)
      if (settings.ai.filteringModel === action.modelId) settings.ai.filteringModel = ''
      if (settings.ai.greetingModel === action.modelId) settings.ai.greetingModel = ''
      toast.add({ title: 'AI 模型已删除', color: 'success' })
    } else {
      const removed = await settingsStore.clearData(action.category)
      if (action.category === 'screening') {
        await helper.deliveryRuntime.clearCachedState()
      }
      toast.add({
        title: `${action.label}已清理`,
        description: `${removed.length} 项`,
        color: 'success',
      })
    }
  } catch (error) {
    toast.add({
      title: `${action.label}失败`,
      description: error instanceof Error ? error.message : String(error),
      color: 'error',
    })
  } finally {
    pendingAction.value = null
  }
}
</script>

<template>
  <div class="bh-task-view" data-task-view="settings">
    <header class="bh-task-header">
      <div>
        <h2 class="bh-task-title">设置</h2>
        <p class="bh-muted">管理投递安全、招呼语、集成服务、隐私和数据。</p>
      </div>
      <span class="bh-status" :data-state="saveState">{{ saveLabel }}</span>
    </header>
    <div class="bh-toolbar" data-testid="settings-save-state">
      <div class="bh-cluster">
        <span class="bh-muted">修订 {{ settings.revision }}</span>
      </div>
      <p v-if="settingsStore.saveState.error" class="bh-control__error" role="alert">
        {{ settingsStore.saveState.error }}
      </p>
      <span v-else class="bh-muted">修改后自动保存</span>
    </div>

    <div v-if="taskCriticalLocked" class="bh-notice" data-state="review" role="status">
      <UIcon name="i-lucide-lock-keyhole" aria-hidden="true" />
      <span>投递任务正在运行，影响当前任务的设置已锁定。先回到任务页暂停后再修改。</span>
    </div>

    <div
      v-if="settingsStore.deliveryValidationErrors.value.length > 0"
      class="bh-confirmation"
      role="alert"
    >
      <strong class="bh-confirmation__title">设置暂时阻止运行</strong>
      <p
        v-for="error in settingsStore.deliveryValidationErrors.value"
        :key="`${error.scope}:${error.field}`"
      >
        {{ error.message }}
      </p>
    </div>

    <div class="bh-settings-shell">
      <nav class="bh-settings-nav" data-testid="settings-nav" aria-label="设置分类">
        <button
          v-for="section in sections"
          :key="section.value"
          class="bh-nav__item"
          data-settings-category
          :data-active="activeSection === section.value"
          :aria-current="activeSection === section.value ? 'page' : undefined"
          type="button"
          @click="navigateToSection(section.value)"
        >
          {{ section.label }}
        </button>
      </nav>

      <div class="bh-stack">
        <section
          v-show="activeSection === 'delivery'"
          class="bh-section"
          data-setting-section="delivery"
        >
          <header class="bh-section__header">
            <span class="bh-step-marker" aria-hidden="true">投</span>
            <div>
              <h2 class="bh-section__title">投递与安全</h2>
              <p class="bh-section__description">设置配额、操作节奏和自动暂停边界。</p>
            </div>
          </header>
          <fieldset class="bh-section__body bh-rule-grid" :disabled="taskCriticalLocked">
            <UFormField label="每日投递上限" :error="fieldError('delivery.limit')">
              <UInputNumber v-model="settings.delivery.limit" :min="1" :max="150" />
            </UFormField>
            <UFormField label="启动倒计时（秒）" :error="fieldError('delivery.countdownSeconds')">
              <UInputNumber v-model="settings.delivery.countdownSeconds" :min="0" :max="30" />
            </UFormField>
            <UFormField label="投递间隔（秒）" :error="fieldError('delivery.intervalSeconds')">
              <UInputNumber v-model="settings.delivery.intervalSeconds" :min="1" :max="120" />
            </UFormField>
            <UFormField label="翻页等待（秒）" :error="fieldError('delivery.pageWaitSeconds')">
              <UInputNumber v-model="settings.delivery.pageWaitSeconds" :min="5" :max="300" />
            </UFormField>
            <UFormField label="连续失败暂停" :error="fieldError('delivery.maxConsecutiveFailures')">
              <UInputNumber v-model="settings.delivery.maxConsecutiveFailures" :min="1" :max="20" />
            </UFormField>
            <USwitch v-model="settings.delivery.notifications" label="任务通知" />
          </fieldset>
        </section>

        <section
          v-show="activeSection === 'message'"
          class="bh-section"
          data-setting-section="message"
        >
          <header class="bh-section__header">
            <span class="bh-step-marker" aria-hidden="true">信</span>
            <div>
              <h2 class="bh-section__title">招呼语</h2>
              <p class="bh-section__description">控制发送给招聘者的招呼语与延迟。</p>
            </div>
          </header>
          <fieldset class="bh-section__body bh-stack" :disabled="taskCriticalLocked">
            <div class="bh-rule-grid">
              <USwitch v-model="settings.message.customGreetingEnabled" label="自定义招呼语" />
              <USwitch v-model="settings.message.greetingVariables" label="招呼语变量" />
            </div>
            <UTextarea
              v-if="settings.message.customGreetingEnabled"
              v-model="settings.message.customGreeting"
              :rows="4"
              aria-label="自定义招呼语内容"
              :aria-invalid="Boolean(fieldError('message.customGreeting'))"
            />
            <p v-if="fieldError('message.customGreeting')" class="bh-control__error" role="alert">
              {{ fieldError('message.customGreeting') }}
            </p>
            <UFormField label="发送延迟（秒）" :error="fieldError('message.sendDelaySeconds')">
              <UInputNumber v-model="settings.message.sendDelaySeconds" :min="0" :max="120" />
            </UFormField>
            <div class="bh-settings-group">
              <div class="bh-panel-heading">
                <div>
                  <h3>AI 招呼语</h3>
                  <p>使用集成服务中已配置的模型生成本次招呼语。</p>
                </div>
                <USwitch v-model="settings.ai.greetingEnabled" label="启用 AI 招呼语" />
              </div>
              <div v-if="settings.ai.greetingEnabled" class="bh-rule-grid">
                <UFormField label="AI 招呼语模型" :error="fieldError('ai.greetingModel')">
                  <USelectMenu
                    v-model="settings.ai.greetingModel"
                    :items="modelOptions"
                    value-key="value"
                    label-key="label"
                  />
                </UFormField>
                <UFormField label="AI 招呼语提示词" :error="fieldError('ai.greetingPrompt')">
                  <UTextarea v-model="settings.ai.greetingPrompt" :rows="4" />
                </UFormField>
              </div>
            </div>
          </fieldset>
        </section>

        <section
          v-show="activeSection === 'integrations'"
          class="bh-section"
          data-setting-section="integrations"
        >
          <header class="bh-section__header">
            <span class="bh-step-marker" aria-hidden="true">连</span>
            <div>
              <h2 class="bh-section__title">集成服务</h2>
              <p class="bh-section__description">
                集中管理地图凭据和共享 AI 模型；具体筛选阈值位于投递任务。
              </p>
            </div>
            <UButton
              class="bh-button"
              icon="i-lucide-plus"
              variant="subtle"
              :disabled="taskCriticalLocked"
              @click="addModel"
            >
              添加模型
            </UButton>
          </header>
          <fieldset class="bh-section__body bh-stack" :disabled="taskCriticalLocked">
            <div class="bh-settings-group">
              <div class="bh-panel-heading">
                <div>
                  <h3>地图服务</h3>
                  <p>凭据只在启用地图筛选时使用，导出默认会移除 API Key。</p>
                </div>
              </div>
              <div class="bh-rule-grid">
                <UFormField label="高德地图 API Key" :error="fieldError('filter.map.apiKey')">
                  <UInput v-model="settings.filter.map.apiKey" type="password" />
                </UFormField>
                <UFormField label="出发地" :error="fieldError('filter.map.origin')">
                  <UInput
                    v-model="settings.filter.map.origin"
                    placeholder="例如：北京市朝阳区某小区"
                  />
                </UFormField>
              </div>
            </div>

            <div class="bh-settings-group">
              <div class="bh-panel-heading">
                <div>
                  <h3>AI 模型</h3>
                  <p>筛选和 AI 招呼语共享这些模型凭据。</p>
                </div>
              </div>
              <div v-if="settings.ai.models.length === 0" class="bh-empty">
                <strong class="bh-empty__title">尚未添加 AI 模型</strong>
                <p class="bh-muted">不使用 AI 时可以保持为空；需要时先添加模型和 API Key。</p>
              </div>
              <div
                v-for="model in settings.ai.models"
                :key="model.id"
                class="bh-rule-group bh-stack"
              >
                <div class="bh-rule-grid">
                  <UFormField label="名称"><UInput v-model="model.name" /></UFormField>
                  <UFormField label="模型"><UInput v-model="model.model" /></UFormField>
                  <UFormField label="Base URL"><UInput v-model="model.baseUrl" /></UFormField>
                  <UFormField label="API Key">
                    <UInput v-model="model.apiKey" type="password" />
                  </UFormField>
                </div>
                <div class="bh-row-actions">
                  <UButton
                    class="bh-button"
                    :data-testid="`remove-model-${model.id}`"
                    icon="i-lucide-trash-2"
                    color="error"
                    variant="subtle"
                    @click="requestRemoveModel(model)"
                  >
                    删除模型
                  </UButton>
                </div>
              </div>
            </div>
          </fieldset>
        </section>

        <section
          v-show="activeSection === 'appearance'"
          class="bh-section"
          data-setting-section="appearance"
        >
          <header class="bh-section__header">
            <span class="bh-step-marker" aria-hidden="true">显</span>
            <div>
              <h2 class="bh-section__title">隐私与界面</h2>
              <p class="bh-section__description">调整隐私伪装和 AI 记录面板。</p>
            </div>
          </header>
          <div class="bh-section__body"><Appearance :appearance="settings.appearance" /></div>
        </section>

        <section v-show="activeSection === 'data'" class="bh-section" data-setting-section="data">
          <header class="bh-section__header">
            <span class="bh-step-marker" aria-hidden="true">数</span>
            <div>
              <h2 class="bh-section__title">数据</h2>
              <p class="bh-section__description">
                配置和统计可单独导出；清理操作只影响列出的分类。
              </p>
            </div>
          </header>
          <div class="bh-section__body bh-stack">
            <div
              v-if="settingsStore.legacyMigrationReport.value"
              class="bh-notice bh-stack"
              data-state="review"
              data-testid="legacy-migration-report"
              role="status"
            >
              <div class="bh-cluster">
                <UIcon name="i-lucide-history" aria-hidden="true" />
                <strong>
                  已迁移
                  {{ settingsStore.legacyMigrationReport.value.migratedFields.length }}
                  项兼容配置
                </strong>
              </div>
              <p class="bh-muted">原始旧版配置仍保留，不会被自动删除。</p>
              <template v-if="settingsStore.legacyMigrationReport.value.reviewItems.length">
                <strong>需要手动确认</strong>
                <ul class="bh-stack">
                  <li
                    v-for="item in settingsStore.legacyMigrationReport.value.reviewItems"
                    :key="item.field"
                  >
                    <strong>{{ item.label }}</strong
                    >：{{ item.reason }}
                  </li>
                </ul>
              </template>
            </div>
            <USwitch v-model="settings.data.includeSensitiveExport" label="导出时包含 API Key" />
            <div class="bh-cluster">
              <UButton
                class="bh-button"
                data-testid="export-settings"
                icon="i-lucide-download"
                variant="subtle"
                @click="exportSettings"
              >
                导出配置
              </UButton>
              <UButton
                class="bh-button"
                data-testid="import-settings"
                icon="i-lucide-upload"
                variant="subtle"
                :disabled="taskCriticalLocked"
                @click="importSettings"
              >
                导入配置
              </UButton>
              <UButton
                class="bh-button"
                data-testid="export-statistics"
                icon="i-lucide-file-down"
                variant="subtle"
                @click="exportStatistics"
              >
                导出统计
              </UButton>
            </div>
            <div class="bh-rule-group bh-stack">
              <strong>分类清理</strong>
              <p class="bh-muted">每次操作都会先显示具体影响，不会清理其他设置或统计。</p>
              <div class="bh-cluster">
                <UButton
                  class="bh-button"
                  data-testid="clear-screening"
                  color="warning"
                  variant="subtle"
                  :disabled="taskCriticalLocked"
                  @click="
                    pendingAction = {
                      kind: 'clear',
                      category: 'screening',
                      label: '筛选与任务缓存',
                    }
                  "
                >
                  清理筛选与任务缓存
                </UButton>
                <UButton
                  class="bh-button"
                  color="warning"
                  variant="subtle"
                  :disabled="taskCriticalLocked"
                  @click="
                    pendingAction = {
                      kind: 'clear',
                      category: 'dedupe',
                      label: '公司与 HR 去重记录',
                    }
                  "
                >
                  清理去重记录
                </UButton>
                <UButton
                  class="bh-button"
                  data-variant="danger"
                  color="error"
                  variant="subtle"
                  :disabled="taskCriticalLocked"
                  @click="pendingAction = { kind: 'reset', label: '恢复默认设置' }"
                >
                  恢复默认设置
                </UButton>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>

    <UModal v-model:open="confirmationOpen" :title="confirmationTitle">
      <template #body>
        <div class="bh-confirmation">
          <strong class="bh-confirmation__title">{{ pendingAction?.label }}</strong>
          <template v-if="pendingAction?.kind === 'remove-model'">
            <p v-for="consequence in pendingAction.consequences" :key="consequence">
              {{ consequence }}
            </p>
          </template>
          <p v-else-if="pendingAction?.kind === 'reset'">
            所有设置将恢复默认值；统计、去重记录和当前任务缓存不会由此操作清理。
          </p>
          <p v-else>只清理所选分类，其他设置、统计和记录保持不变。</p>
        </div>
      </template>
      <template #footer>
        <div class="bh-row-actions">
          <UButton class="bh-button" color="neutral" variant="subtle" @click="pendingAction = null">
            取消
          </UButton>
          <UButton
            class="bh-button"
            data-testid="confirm-data-action"
            data-variant="danger"
            color="error"
            @click="confirmDataAction"
          >
            {{ confirmationActionLabel }}
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
