<script setup lang="ts">
import { computed, ref } from 'vue'

import Appearance from '@/components/Tabs/ConfigItem/Appearance.vue'
import { useHelper } from '@/composables/useHelper'
import { useSettings } from '@/composables/useSettings'
import { useStatistics } from '@/composables/useStatistics'
import type { SettingsDataCategory } from '@/domain/settings'
import { exportJson, importJson } from '@/utils/jsonImportExport'

const settingsStore = useSettings()
const statistics = useStatistics()
const helper = useHelper()
const settings = settingsStore.settings
const toast = useToast()

const sections = [
  { label: '投递', value: 'delivery', icon: 'i-lucide-send' },
  { label: '消息', value: 'message', icon: 'i-lucide-message-square' },
  { label: 'AI', value: 'ai', icon: 'i-lucide-sparkles' },
  { label: '外观', value: 'appearance', icon: 'i-lucide-palette' },
  { label: '数据', value: 'data', icon: 'i-lucide-database' },
]

const saveLabels = {
  idle: '就绪',
  pending: '等待保存',
  saving: '保存中',
  saved: '已保存',
  error: '保存失败',
} as const
const saveLabel = computed(() => saveLabels[settingsStore.saveState.status])
const saveColor = computed(() => {
  switch (settingsStore.saveState.status) {
    case 'saved':
      return 'success'
    case 'pending':
    case 'saving':
      return 'warning'
    case 'error':
      return 'error'
    default:
      return 'neutral'
  }
})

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

function removeModel(index: number): void {
  const [removed] = settings.ai.models.splice(index, 1)
  if (!removed) return
  if (settings.ai.filteringModel === removed.id) settings.ai.filteringModel = ''
  if (settings.ai.greetingModel === removed.id) settings.ai.greetingModel = ''
}

async function exportSettings(): Promise<void> {
  exportJson(settingsStore.exportSettings(), 'BossHelper-v0.7.0-配置')
}

async function importSettings(): Promise<void> {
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

const pendingAction = ref<PendingAction | null>(null)
const confirmationOpen = computed({
  get: () => pendingAction.value != null,
  set: (open: boolean) => {
    if (!open) pendingAction.value = null
  },
})

async function confirmDataAction(): Promise<void> {
  const action = pendingAction.value
  if (!action) return
  try {
    if (action.kind === 'reset') {
      settingsStore.resetSettings()
      toast.add({ title: '设置已恢复默认值', color: 'success' })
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
  <div class="flex flex-col gap-3 py-2">
    <div
      data-testid="settings-save-state"
      class="border-y border-default py-2 flex flex-wrap items-center gap-2 text-sm"
    >
      <UBadge :color="saveColor" variant="subtle">{{ saveLabel }}</UBadge>
      <span v-if="settingsStore.saveState.error" class="text-error break-words">
        {{ settingsStore.saveState.error }}
      </span>
      <span v-else class="text-muted">修订 {{ settings.revision }}</span>
    </div>

    <div
      v-if="settingsStore.operationalValidationErrors.value.length > 0"
      class="border-l-2 border-error pl-3 text-sm text-error"
    >
      <div v-for="error in settingsStore.operationalValidationErrors.value" :key="error">
        {{ error }}
      </div>
    </div>

    <UAccordion
      type="multiple"
      :items="sections"
      :unmount-on-hide="false"
      :default-value="['delivery']"
      :ui="{ content: 'data-[state=open]:pt-1 data-[state=open]:pb-4 px-2' }"
    >
      <template #body="{ item }">
        <section v-if="item.value === 'delivery'" class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <UFormField label="每日投递上限"
            ><UInputNumber v-model="settings.delivery.limit" :min="1" :max="150"
          /></UFormField>
          <UFormField label="启动倒计时 (秒)"
            ><UInputNumber v-model="settings.delivery.countdownSeconds" :min="0" :max="30"
          /></UFormField>
          <UFormField label="投递间隔 (秒)"
            ><UInputNumber v-model="settings.delivery.intervalSeconds" :min="1" :max="120"
          /></UFormField>
          <UFormField label="翻页等待 (秒)"
            ><UInputNumber v-model="settings.delivery.pageWaitSeconds" :min="5" :max="300"
          /></UFormField>
          <UFormField label="连续失败暂停"
            ><UInputNumber v-model="settings.delivery.maxConsecutiveFailures" :min="1" :max="20"
          /></UFormField>
          <USwitch v-model="settings.delivery.notifications" label="任务通知" />
        </section>

        <section v-else-if="item.value === 'message'" class="flex flex-col gap-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <USwitch v-model="settings.message.customGreetingEnabled" label="自定义招呼语" />
            <USwitch v-model="settings.message.greetingVariables" label="招呼语变量" />
          </div>
          <UTextarea
            v-if="settings.message.customGreetingEnabled"
            v-model="settings.message.customGreeting"
            :rows="4"
          />
          <UFormField label="发送延迟 (秒)">
            <UInputNumber v-model="settings.message.sendDelaySeconds" :min="0" :max="120" />
          </UFormField>
        </section>

        <section v-else-if="item.value === 'ai'" class="flex flex-col gap-4">
          <div class="flex justify-between items-center gap-3">
            <strong class="text-sm">模型</strong>
            <UButton icon="i-lucide-plus" size="sm" variant="subtle" @click="addModel"
              >添加模型</UButton
            >
          </div>
          <div
            v-for="(model, index) in settings.ai.models"
            :key="model.id"
            class="border-y border-default py-3 grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <UFormField label="名称"><UInput v-model="model.name" /></UFormField>
            <UFormField label="模型"><UInput v-model="model.model" /></UFormField>
            <UFormField label="Base URL"><UInput v-model="model.baseUrl" /></UFormField>
            <UFormField label="API Key"
              ><UInput v-model="model.apiKey" type="password"
            /></UFormField>
            <div class="sm:col-span-2 flex justify-end">
              <UButton
                icon="i-lucide-trash-2"
                color="error"
                variant="subtle"
                @click="removeModel(index)"
                >删除</UButton
              >
            </div>
          </div>

          <UFormField label="AI 筛选模型">
            <USelectMenu
              v-model="settings.ai.filteringModel"
              :items="modelOptions"
              value-key="value"
              label-key="label"
            />
          </UFormField>
          <UFormField label="AI 筛选分数"
            ><UInputNumber v-model="settings.ai.filteringScore" :min="0" :max="100"
          /></UFormField>
          <UFormField label="AI 筛选提示词"
            ><UTextarea v-model="settings.ai.filteringPrompt" :rows="4"
          /></UFormField>
          <USwitch v-model="settings.ai.greetingEnabled" label="AI 招呼语" />
          <template v-if="settings.ai.greetingEnabled">
            <UFormField label="AI 招呼语模型">
              <USelectMenu
                v-model="settings.ai.greetingModel"
                :items="modelOptions"
                value-key="value"
                label-key="label"
              />
            </UFormField>
            <UFormField label="AI 招呼语提示词"
              ><UTextarea v-model="settings.ai.greetingPrompt" :rows="4"
            /></UFormField>
          </template>
        </section>

        <section v-else-if="item.value === 'appearance'">
          <Appearance />
        </section>

        <section v-else-if="item.value === 'data'" class="flex flex-col gap-4">
          <USwitch v-model="settings.data.includeSensitiveExport" label="导出时包含 API Key" />
          <div class="flex flex-wrap gap-2">
            <UButton
              data-testid="export-settings"
              icon="i-lucide-download"
              variant="subtle"
              @click="exportSettings"
              >导出配置</UButton
            >
            <UButton
              data-testid="import-settings"
              icon="i-lucide-upload"
              variant="subtle"
              @click="importSettings"
              >导入配置</UButton
            >
            <UButton
              data-testid="export-statistics"
              icon="i-lucide-file-down"
              variant="subtle"
              @click="exportStatistics"
              >导出统计</UButton
            >
          </div>
          <USeparator />
          <div class="flex flex-wrap gap-2">
            <UButton
              data-testid="clear-screening"
              icon="i-lucide-eraser"
              color="warning"
              variant="subtle"
              @click="
                pendingAction = { kind: 'clear', category: 'screening', label: '筛选与任务缓存' }
              "
              >清理筛选与任务缓存</UButton
            >
            <UButton
              icon="i-lucide-eraser"
              color="warning"
              variant="subtle"
              @click="
                pendingAction = { kind: 'clear', category: 'dedupe', label: '公司与 HR 去重记录' }
              "
              >清理去重记录</UButton
            >
            <UButton
              icon="i-lucide-rotate-ccw"
              color="error"
              variant="subtle"
              @click="pendingAction = { kind: 'reset', label: '恢复默认设置' }"
              >恢复默认设置</UButton
            >
          </div>
        </section>
      </template>
    </UAccordion>

    <UModal v-model:open="confirmationOpen" title="确认数据操作">
      <template #body>
        <p class="text-sm">{{ pendingAction?.label }}</p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton icon="i-lucide-x" color="neutral" variant="subtle" @click="pendingAction = null"
            >取消</UButton
          >
          <UButton
            data-testid="confirm-data-action"
            icon="i-lucide-check"
            color="error"
            @click="confirmDataAction"
            >确认</UButton
          >
        </div>
      </template>
    </UModal>
  </div>
</template>
