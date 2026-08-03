<script lang="ts" setup>
import { useFavicon, useTitle } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, ref, watch, watchEffect } from 'vue'

import ChatBox from '@/components/ChatBox.vue'
import Version from '@/components/Menu/Version.vue'
import Activity from '@/components/Tabs/Activity.vue'
import Settings from '@/components/Tabs/Settings.vue'
import Workbench from '@/components/Tabs/Workbench.vue'
import type { SourceState } from '@/composables/useDeliveryRuntime'
import { useHelper, VITE_VERSION } from '@/composables/useHelper'
import { useSettings } from '@/composables/useSettings'
import type { DeliveryPhase } from '@/domain/delivery'

const helper = useHelper()
const settingsStore = useSettings()
const appearance = computed(() => settingsStore.settings.appearance)
const container = ref<HTMLElement>()
const workspace = ref<HTMLElement>()
const chatOpen = ref(false)
const overlay = useOverlay()

const pages = [
  { value: 'task', label: '投递任务', icon: 'i-lucide-route' },
  { value: 'activity', label: '运行记录', icon: 'i-lucide-activity' },
  { value: 'settings', label: '设置', icon: 'i-lucide-settings-2' },
] as const
type Page = (typeof pages)[number]['value']
const activePage = ref<Page>('task')
const settingsSection = ref<string | undefined>()

const phaseLabels: Record<DeliveryPhase, string> = {
  idle: '空闲',
  screening: '筛选中',
  ready: '可投递',
  confirming: '待确认',
  countdown: '倒计时',
  delivering: '投递中',
  paused: '已暂停',
  reviewing: '待复核',
  completed: '已完成',
  error: '任务错误',
}
const sourceLabels: Record<SourceState, string> = {
  unsupported: '当前页面不可用',
  loading: '正在连接岗位页',
  ready: '岗位来源已连接',
  empty: '当前列表为空',
  error: '岗位来源异常',
}
const sourceStatus = computed(() => sourceLabels[helper.sourceState.value])
const accountName = computed(() => {
  try {
    return helper.userInfo.name || '当前账号'
  } catch {
    return '当前账号'
  }
})
const updateAvailable = computed(() => (helper.netConf.value?.version ?? '0') > VITE_VERSION)

const title = useTitle(undefined, { observe: true })
const favicon = useFavicon()
const originalTitle = title.value
const originalFavicon = favicon.value
let previousOverflow = ''
let previousBodyOverflow = ''

watch(
  () => helper.workspaceOpen.value,
  async (open, wasOpen) => {
    if (open) {
      if (!wasOpen) {
        previousOverflow = document.documentElement.style.overflow
        previousBodyOverflow = document.body.style.overflow
        chatOpen.value = appearance.value.defaultShowChatBox
      }
      if (
        ['screening', 'confirming', 'countdown', 'delivering', 'paused', 'reviewing'].includes(
          helper.deliveryRuntime.phase.value,
        )
      ) {
        activePage.value = 'task'
      }
      document.documentElement.style.overflow = 'hidden'
      document.body.style.overflow = 'hidden'
      await nextTick()
      workspace.value?.focus({ preventScroll: true })
      return
    }
    document.documentElement.style.overflow = previousOverflow
    document.body.style.overflow = previousBodyOverflow
    chatOpen.value = false
    await nextTick()
    container.value?.querySelector<HTMLElement>('.bh-launcher')?.focus({ preventScroll: true })
  },
  { immediate: true },
)

watch(
  () => appearance.value.changeIcon,
  (enabled) => {
    favicon.value = enabled ? 'https://onlinecalculator.cc/public/favicon.svg' : originalFavicon
  },
  { immediate: true },
)

watchEffect(() => {
  title.value = appearance.value.dynamicTitle
    ? `${helper.statistics.todayData.success}/${settingsStore.settings.delivery.limit} - 在线计算器`
    : originalTitle
})

onBeforeUnmount(() => {
  document.documentElement.style.overflow = previousOverflow
  document.body.style.overflow = previousBodyOverflow
  title.value = originalTitle
  favicon.value = originalFavicon
})

function openStore(): void {
  overlay.create(Version, { destroyOnClose: true }).open()
}

function openSettings(section?: string): void {
  settingsSection.value = section
  activePage.value = 'settings'
}
</script>

<template>
  <div ref="container" class="bh-root">
    <UApp :portal="container" :toaster="{ position: 'top-right', ui: { viewport: 'z-100000' } }">
      <button
        v-if="!helper.workspaceOpen.value"
        class="bh-launcher"
        type="button"
        title="打开 BossHelper 工作台"
        aria-label="打开 BossHelper 工作台"
        @click="helper.openWorkspace()"
      >
        <svg aria-hidden="true" viewBox="0 0 32 32">
          <path d="M8 7v15.5a2 2 0 0 0 2 2h14" />
          <path d="m12 17 4 4 8-10" />
          <circle cx="8" cy="7" r="2" />
        </svg>
      </button>

      <div
        v-else
        ref="workspace"
        class="bh-workspace"
        role="dialog"
        aria-modal="true"
        aria-label="BossHelper 工作台"
        tabindex="-1"
        @keydown.esc="helper.closeWorkspace()"
      >
        <header class="bh-workspace-header">
          <div class="bh-brand">
            <span class="bh-brand__mark" aria-hidden="true">
              <svg viewBox="0 0 32 32" role="img">
                <path d="M7 8.5h8.5a4 4 0 0 1 4 4v1" />
                <path d="M7 15.5h12a4 4 0 0 1 4 4V23" />
                <path d="m18.5 22 3 3 5-6" />
                <circle cx="7" cy="8.5" r="2" />
                <circle cx="7" cy="15.5" r="2" />
              </svg>
            </span>
            <div class="bh-brand__copy">
              <h1>BossHelper</h1>
              <p>{{ accountName }}</p>
            </div>
          </div>

          <div class="bh-header-status" aria-label="工作台状态">
            <span
              class="bh-status"
              :data-state="helper.sourceState.value === 'ready' ? 'pass' : 'review'"
            >
              {{ sourceStatus }}
            </span>
            <span class="bh-status" data-state="info">
              {{ phaseLabels[helper.deliveryRuntime.phase.value] }}
            </span>
          </div>

          <div class="bh-header-actions">
            <button
              class="bh-icon-button"
              type="button"
              title="处理记录"
              aria-label="处理记录"
              @click="chatOpen = !chatOpen"
            >
              <UIcon name="i-lucide-message-square-text" aria-hidden="true" />
            </button>
            <button
              class="bh-icon-button"
              type="button"
              title="最小化工作台"
              aria-label="最小化工作台"
              @click="helper.closeWorkspace()"
            >
              <UIcon name="i-lucide-minus" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div class="bh-workspace-body">
          <aside class="bh-primary-sidebar">
            <nav class="bh-primary-nav" aria-label="工作台导航">
              <button
                v-for="page in pages"
                :key="page.value"
                class="bh-primary-nav__item"
                data-app-nav
                :data-active="activePage === page.value"
                :aria-current="activePage === page.value ? 'page' : undefined"
                type="button"
                @click="activePage = page.value"
              >
                <UIcon :name="page.icon" aria-hidden="true" />
                <span>{{ page.label }}</span>
              </button>
            </nav>
            <button class="bh-version-button" type="button" @click="openStore">
              <span>v{{ VITE_VERSION }}</span>
              <span v-if="updateAvailable" class="bh-status" data-state="review">有更新</span>
            </button>
          </aside>

          <main class="bh-workspace-main">
            <div v-if="helper.netConf.value?.notification" class="bh-net-notices">
              <template
                v-for="item in helper.netConf.value.notification.filter(
                  (notification) => notification.type === 'alert',
                )"
                :key="item.key ?? item.data.title"
              >
                <Alert :id="`netConf-${item.key}`" v-bind="item.data" />
              </template>
            </div>

            <Workbench
              v-if="activePage === 'task'"
              @open-settings="openSettings"
              @open-activity="activePage = 'activity'"
            />
            <Activity v-else-if="activePage === 'activity'" />
            <Settings v-else :initial-section="settingsSection" />
          </main>
        </div>
      </div>

      <ChatBox
        v-if="helper.workspaceOpen.value"
        v-model:open="chatOpen"
        :helper="helper"
        :settings-store="settingsStore"
      />
    </UApp>
  </div>
</template>
