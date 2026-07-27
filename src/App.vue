<script lang="ts" setup>
import { TabsItem } from '@nuxt/ui'
import { computed, onMounted, ref } from 'vue'

import ChatBox from '@/components/ChatBox.vue'
import Version from '@/components/Menu/Version.vue'
import About from '@/components/Tabs/About.vue'
import Logs from '@/components/Tabs/Logs.vue'
import Settings from '@/components/Tabs/Settings.vue'
import Workbench from '@/components/Tabs/Workbench.vue'
import { useConf } from '@/composables/conf'
import { useModel } from '@/composables/useModel'
import { useSettings } from '@/composables/useSettings'

import { useHelper, VITE_VERSION } from './composables/useHelper'

const model = useModel()
const conf = useConf()
const helper = useHelper()
const { todayData } = helper.statistics
const settingsStore = useSettings()
const appearance = computed(() => settingsStore.settings.appearance)

const items = computed<TabsItem[]>(() => {
  const configs = [
    { slot: 'workbench', label: '工作台' },
    { slot: 'settings', label: '设置' },
    { slot: 'logs', label: '日志' },
    { slot: 'about', label: '关于' },
  ] satisfies (TabsItem | boolean | null | undefined | '')[]

  return configs.filter((item) => !!item) as TabsItem[]
})

const container = ref<HTMLElement>()

const chatOpen = ref(appearance.value.defaultShowChatBox)

onMounted(() => {
  void conf.confInit()
  void settingsStore.init()
  void model.initModel()
  chatOpen.value = appearance.value.defaultShowChatBox
})

function tagOpen(url: string) {
  window.open(url)
}

const isDot = computed(() => {
  return (helper.netConf.value?.version ?? '0') > VITE_VERSION
})

const overlay = useOverlay()

function openStore() {
  overlay
    .create(Version, {
      destroyOnClose: true,
    })
    .open()
}
</script>

<template>
  <div
    class="shadow-wrapper w-284 max-w-[calc(100vw-2rem)] min-w-0 m-4 sm:m-10 mx-auto mb-24"
    :style="{
      marginRight:
        appearance.leftChat && appearance.contentOffset != 25
          ? `${appearance.contentOffset}%`
          : undefined,
      marginLeft:
        !appearance.leftChat && appearance.contentOffset != 25
          ? `${appearance.contentOffset}%`
          : undefined,
    }"
    ref="container"
  >
    <UApp :portal="container" :toaster="{ position: 'top-right', ui: { viewport: 'z-100000' } }">
      <div>
        <div class="rounded-lg pt-3 pb-6 px-4 bg-default flex flex-col">
          <div class="flex gap-2 items-center">
            <span class="text-xl">{{ !appearance.hideHeader ? 'BossHelper' : 'Helper' }}</span>
            <UChip :show="isDot">
              <UButton color="primary" variant="subtle" @click="openStore" size="xs">
                v{{ VITE_VERSION }} {{ isDot ? ' 有更新' : '' }}
              </UButton>
            </UChip>
            <span v-if="todayData.total > 0" style="margin-right: 15px">
              今日投递: {{ todayData.success }}/{{ settingsStore.settings.delivery.limit }}
            </span>
            <span v-if="helper.workflow && helper.workflow.total.value > 0">
              当前页面处理: {{ helper.workflow.current.value + 1 }}/{{
                helper.workflow.total.value
              }}
            </span>
          </div>

          <div v-if="helper.netConf.value && helper.netConf.value.notification" class="netAlerts">
            <template
              v-for="item in helper.netConf.value.notification.filter(
                (item) => item.type === 'alert',
              )"
              :key="item.key ?? item.data.title"
            >
              <Alert :id="`netConf-${item.key}`" v-bind="item.data" />
            </template>
          </div>
          <UTabs
            :items="items"
            variant="link"
            :ui="{ list: 'items-center' }"
            :unmount-on-hide="false"
          >
            <template #workbench><Workbench /></template>
            <template #settings><Settings /></template>
            <template #logs><Logs /></template>
            <template #about><About /></template>
            <template #list-trailing>
              <UButton
                class="ml-2"
                size="xs"
                color="primary"
                @click.stop="
                  () => {
                    chatOpen = !chatOpen
                  }
                "
              >
                对话
              </UButton>
              <UButton
                v-if="helper.netConf.value?.feedback"
                class="ml-2"
                size="xs"
                color="info"
                @click.stop="tagOpen(helper.netConf.value.feedback)"
              >
                反馈
              </UButton>
            </template>
          </UTabs>
        </div>
      </div>
      <ChatBox v-model:open="chatOpen" />
    </UApp>
  </div>
</template>
