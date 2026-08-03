<script setup lang="ts">
import { computed, ref } from 'vue'

import {
  createTaskWorkspaceController,
  provideTaskWorkspaceController,
} from '@/features/task/useTaskWorkspace'

import DeliveryConfirmation from './DeliveryConfirmation.vue'
import DeliveryTask from './DeliveryTask.vue'
import Filter from './Filter.vue'
import ScreeningAudit from './ScreeningAudit.vue'
import ScreeningProgress from './ScreeningProgress.vue'
import ScreeningResults from './ScreeningResults.vue'
import ScreeningRules from './ScreeningRules.vue'

const emit = defineEmits<{
  openSettings: [section?: string]
  openActivity: []
}>()

const controller = createTaskWorkspaceController()
provideTaskWorkspaceController(controller)
const runtime = controller.runtime
const sourceRetrying = ref(false)

const sourcePresentation = computed(() => {
  const state = controller.helper.sourceState.value
  if (state === 'loading') {
    return {
      icon: 'i-lucide-loader-circle',
      eyebrow: '正在连接',
      title: '正在读取当前岗位列表',
      description: '请稍候，连接完成后会自动进入目标设置。',
      action: null,
    }
  }
  if (state === 'empty') {
    return {
      icon: 'i-lucide-inbox',
      eyebrow: '列表为空',
      title: '当前页面还没有可处理的岗位',
      description: '请先在 BOSS 页面调整搜索条件或加载岗位，再回到工作台刷新来源。',
      action: 'refresh' as const,
    }
  }
  if (state === 'error') {
    return {
      icon: 'i-lucide-plug-zap',
      eyebrow: '连接失败',
      title: '岗位来源暂时不可用',
      description: controller.helper.sourceError.value || '重新连接不会修改已有设置和任务记录。',
      action: 'retry' as const,
    }
  }
  return {
    icon: 'i-lucide-panels-top-left',
    eyebrow: '页面不支持',
    title: '请打开 BOSS 推荐或搜索岗位页',
    description: '工作台只读取支持页面的岗位列表，不会搬移或删除 BOSS 原页面节点。',
    action: 'return' as const,
  }
})

const currentStep = computed(() => {
  switch (controller.stage.value) {
    case 'review':
      return 2
    case 'running':
    case 'reviewing':
    case 'completed':
      return 3
    case 'error':
      return runtime.sessionSnapshot.value ? 3 : 1
    default:
      return 1
  }
})

const stepState = (step: number): 'current' | 'complete' | 'upcoming' => {
  if (currentStep.value === step) return 'current'
  return currentStep.value > step ? 'complete' : 'upcoming'
}

function requestDelivery(): void {
  controller.applyError.value = null
  try {
    runtime.requestDelivery()
  } catch (error) {
    controller.applyError.value = error instanceof Error ? error.message : String(error)
  }
}

function recoverFromError(): void {
  controller.editConfiguration()
}

async function retrySource(): Promise<void> {
  sourceRetrying.value = true
  try {
    await controller.helper.onMount()
  } finally {
    sourceRetrying.value = false
  }
}
</script>

<template>
  <div class="bh-task-workspace" data-task-view="task" :data-task-stage="controller.stage.value">
    <header class="bh-task-topbar">
      <Filter />
      <div class="bh-task-topbar__quota">
        <span>今日剩余</span>
        <strong>{{ runtime.remainingDeliveryAllowance.value }}</strong>
      </div>
    </header>

    <ol class="bh-task-steps" aria-label="投递任务进度">
      <li v-for="step in [1, 2, 3]" :key="step" :data-state="stepState(step)">
        <span class="bh-task-steps__marker">
          <UIcon v-if="stepState(step) === 'complete'" name="i-lucide-check" aria-hidden="true" />
          <template v-else>{{ step }}</template>
        </span>
        <span>
          <strong>{{ step === 1 ? '设置目标' : step === 2 ? '检查名单' : '运行投递' }}</strong>
          <small>{{
            step === 1 ? '应用筛选条件' : step === 2 ? '复核真正会投的岗位' : '确认一次后自动继续'
          }}</small>
        </span>
      </li>
    </ol>

    <main class="bh-task-stage" tabindex="-1">
      <section
        v-if="controller.stage.value === 'source'"
        class="bh-state-page"
        data-testid="source-stage"
        :data-source-state="controller.helper.sourceState.value"
      >
        <div class="bh-state-page__icon">
          <UIcon :name="sourcePresentation.icon" aria-hidden="true" />
        </div>
        <span class="bh-eyebrow">{{ sourcePresentation.eyebrow }}</span>
        <h2>{{ sourcePresentation.title }}</h2>
        <p>{{ sourcePresentation.description }}</p>
        <div class="bh-state-page__actions">
          <UButton
            v-if="sourcePresentation.action === 'return'"
            icon="i-lucide-minimize-2"
            color="primary"
            @click="controller.helper.closeWorkspace()"
            >返回 BOSS 页面</UButton
          >
          <UButton
            v-else-if="sourcePresentation.action"
            icon="i-lucide-refresh-cw"
            color="primary"
            :loading="sourceRetrying"
            :disabled="sourceRetrying"
            @click="retrySource"
            >{{ sourcePresentation.action === 'retry' ? '重新连接' : '刷新岗位来源' }}</UButton
          >
        </div>
      </section>

      <ScreeningRules
        v-else-if="controller.stage.value === 'configure'"
        @open-integrations="emit('openSettings', 'integrations')"
      />

      <ScreeningProgress v-else-if="controller.stage.value === 'screening'" />

      <section v-else-if="controller.stage.value === 'review'" class="bh-review-stage">
        <div class="bh-section-heading">
          <div>
            <span class="bh-eyebrow">名单检查</span>
            <h2>只保留真正想投递的岗位</h2>
            <p>合格岗位默认加入队列，取消勾选不会改变原始筛选结论。</p>
          </div>
          <UButton
            icon="i-lucide-settings-2"
            color="neutral"
            variant="subtle"
            @click="controller.editConfiguration"
            >修改条件</UButton
          >
        </div>
        <ScreeningAudit @open-delivery="requestDelivery" />
        <ScreeningResults />
      </section>

      <DeliveryTask
        v-else-if="['running', 'reviewing', 'completed'].includes(controller.stage.value)"
        @start-new="controller.startNewTask"
        @open-activity="emit('openActivity')"
        @edit-configuration="controller.editConfiguration"
      />

      <section v-else class="bh-state-page" data-testid="task-error-stage">
        <div class="bh-state-page__icon" data-state="exclude">
          <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
        </div>
        <span class="bh-eyebrow">任务需要处理</span>
        <h2>当前流程已停止</h2>
        <p>{{ runtime.error.value || '筛选或投递未能继续，请检查配置后重试。' }}</p>
        <div class="bh-state-page__actions">
          <UButton color="primary" icon="i-lucide-pencil-line" @click="recoverFromError"
            >返回修改条件</UButton
          >
          <UButton
            color="neutral"
            variant="subtle"
            icon="i-lucide-activity"
            @click="emit('openActivity')"
            >查看运行记录</UButton
          >
        </div>
      </section>
    </main>
    <DeliveryConfirmation />
  </div>
</template>
