<script lang="ts" setup>
import { isPartStreaming, isToolStreaming } from '@nuxt/ui/utils/ai'
import { getToolName, isReasoningUIPart, isTextUIPart, isToolUIPart } from 'ai'
import type { UIMessage } from 'ai'
import { computed, ref, watch } from 'vue'

import { parseFiltering } from '@/composables/useApplying/utils'
import type { useHelper } from '@/composables/useHelper'
import type { Message } from '@/composables/useModel/chatModel'
import type { useSettings } from '@/composables/useSettings'

const open = defineModel('open', { default: false })
const props = defineProps<{
  helper: ReturnType<typeof useHelper>
  settingsStore: ReturnType<typeof useSettings>
}>()
const following = ref(true)
const helper = props.helper
const settingsStore = props.settingsStore
const appearance = computed(() => settingsStore.settings.appearance)
const selectJob = ref<string | null>(helper.chatModel.jobs.value[0] ?? null)

const jobs = computed(() =>
  helper.chatModel.jobs.value.map((key) => ({
    key,
    job: helper.jobMaps.get(key),
  })),
)
const messages = computed(() => {
  if (!selectJob.value) return null
  return helper.chatModel.states.get(selectJob.value) ?? null
})
const recordStatus = computed(() => {
  const state = messages.value
  if (!state) return { state: undefined, label: '无记录', description: '该岗位尚未产生 AI 记录' }
  if (state.errorRef.value) {
    return {
      state: 'exclude' as const,
      label: '处理失败',
      description: state.errorRef.value.message,
    }
  }
  if (state.statusRef.value === 'submitted' || state.statusRef.value === 'streaming') {
    return { state: 'info' as const, label: '处理中', description: '结果正在生成' }
  }
  if (state.messagesRef.value.length === 0) {
    return { state: undefined, label: '无记录', description: '该岗位尚未产生 AI 记录' }
  }
  return { state: 'pass' as const, label: '已完成', description: '只读处理记录' }
})

watch(
  () => helper.chatModel.jobs.value,
  (keys) => {
    if (!selectJob.value && keys[0]) selectJob.value = keys[0]
    if (selectJob.value && !keys.includes(selectJob.value)) selectJob.value = keys[0] ?? null
  },
  { deep: true },
)

watch(
  () => helper.currentJob.value,
  (key) => {
    if (following.value && key && helper.chatModel.jobs.value.includes(key)) {
      selectJob.value = key
    }
  },
)

function selectRecord(jobKey: string): void {
  selectJob.value = jobKey
  following.value = false
}

function toggleFollowing(): void {
  following.value = !following.value
  const currentJob = helper.currentJob.value
  if (following.value && currentJob && helper.chatModel.jobs.value.includes(currentJob)) {
    selectJob.value = currentJob
  }
}

function isMessage(message: UIMessage): message is Message {
  return 'uiRole' in message
}
</script>

<template>
  <USlideover
    v-model:open="open"
    title="AI 记录"
    description="只读展示筛选与招呼语的处理过程"
    :close="{ label: '关闭', color: 'neutral', variant: 'ghost' }"
    :side="appearance.leftChat ? 'left' : 'right'"
    inset
    :dismissible="false"
    :modal="false"
    :ui="{
      content: 'top-4 z-190 bh-ai-record',
      body: 'p-0 min-h-0',
    }"
    :style="{
      width: `min(${appearance.chatBoxWidth}px, calc(100vw - 16px))`,
    }"
  >
    <template #body>
      <div class="bh-ai-record__body">
        <div class="bh-ai-record__header bh-stack">
          <button class="bh-button" type="button" @click="toggleFollowing">
            跟随当前岗位：{{ following ? '开' : '关' }}
          </button>
          <div v-if="jobs.length" class="bh-view-filter" role="group" aria-label="岗位记录">
            <button
              v-for="job in jobs"
              :key="job.key"
              class="bh-nav__item"
              :data-active="selectJob === job.key"
              :aria-pressed="selectJob === job.key"
              type="button"
              @click="selectRecord(job.key)"
            >
              {{ job.job?.jobData.boss.name || job.job?.jobData.positionName || job.key }}
            </button>
          </div>
        </div>
        <div v-if="jobs.length === 0" class="bh-empty">
          <strong class="bh-empty__title">还没有可查看的岗位记录</strong>
          <p class="bh-muted">运行包含 AI 规则或 AI 招呼语的任务后，处理记录会按岗位显示在这里。</p>
        </div>
        <div v-else-if="!selectJob || !messages" class="bh-empty">
          <strong class="bh-empty__title">该岗位还没有 AI 处理记录</strong>
          <p class="bh-muted">选择其他岗位，或等待当前筛选和招呼语处理完成。</p>
        </div>
        <template v-else>
          <div class="bh-ai-record__status" role="status">
            <span class="bh-status" :data-state="recordStatus.state">{{ recordStatus.label }}</span>
            <span>{{ recordStatus.description }}</span>
          </div>
          <UChatMessages
            :key="selectJob"
            :messages="messages.messagesRef.value"
            :user="{ variant: 'subtle', ui: { container: 'max-w-[85%] gap-1.5' } }"
            :assistant="{ variant: 'subtle', ui: { container: 'gap-1.5' } }"
            should-auto-scroll
            should-scroll-to-bottom
            :status="messages.statusRef.value"
          >
            <template #content="{ message }">
              <template v-if="isMessage(message)">
                <template
                  v-for="(part, index) in message.parts"
                  :key="`${message.id}-${part.type}-${index}`"
                >
                  <UChatReasoning
                    v-if="isReasoningUIPart(part)"
                    :text="part.text"
                    :streaming="isPartStreaming(part)"
                  >
                    <p class="whitespace-pre-wrap">{{ part.text }}</p>
                  </UChatReasoning>
                  <UChatTool
                    v-else-if="isToolUIPart(part)"
                    :text="getToolName(part)"
                    :streaming="isToolStreaming(part)"
                  />
                  <p v-else-if="isTextUIPart(part)" class="whitespace-pre-wrap">
                    {{
                      message.uiRole === 'filtering' ? parseFiltering(part.text).message : part.text
                    }}
                  </p>
                </template>
              </template>
            </template>
            <template #indicator>
              <span class="bh-status" data-state="info" role="status">AI 正在处理，请稍候</span>
            </template>
          </UChatMessages>
        </template>
      </div>
    </template>
  </USlideover>
</template>
