<script lang="ts" setup>
import { useFavicon, useTitle } from '@vueuse/core'
import { computed, watch, watchEffect } from 'vue'

import Alert from '@/components/Alert.vue'
import { useSettings } from '@/composables/useSettings'
import { useStatistics } from '@/composables/useStatistics'

const title = useTitle(undefined, { observe: true })
const { todayData } = useStatistics()
const settings = useSettings().settings
const appearance = computed(() => settings.appearance)

watch(
  () => appearance.value.changeIcon,
  (v) => {
    if (!v) {
      return
    }
    const icon = useFavicon()
    icon.value = 'https://onlinecalculator.cc/public/favicon.svg'
  },
)

watch(
  () => appearance.value.hideHeader,
  (val) => {
    const h = document.getElementById('header')
    if (!h) return
    h.style.display = val ? 'none' : ''
  },
)

let dynamicTitle: ReturnType<typeof watchEffect> | null = null

watch(
  () => appearance.value.dynamicTitle,
  (val) => {
    if (!val) {
      dynamicTitle?.stop()
    } else {
      dynamicTitle = watchEffect(() => {
        title.value = `${todayData.success}/${settings.delivery.limit} - 在线计算器`
      })
    }
  },
)

let ticking = false

watch(
  () => appearance.value.blurCard,
  (val) => {
    const host = document.querySelector('boss-helper-job')?.shadowRoot?.host
    if (!host) return
    const card = host.querySelector<HTMLDivElement>('.boss-helper-card')
    const blur = card?.querySelector<HTMLDivElement>('.card-grid-overlay')
    if (!blur || !card) return
    if (!val) {
      blur.style.display = 'none'
      card.onmousemove = null
      card.onmouseleave = null
    } else {
      blur.style.display = 'unset'
      card.onmousemove = (e) => {
        if (!ticking) {
          window.requestAnimationFrame(() => {
            const rect = card.getBoundingClientRect()
            card.style.setProperty('--x', `${e.clientX - rect.left}px`)
            card.style.setProperty('--y', `${e.clientY - rect.top}px`)
            card.style.setProperty('--r', '120px')
            ticking = false
          })
          ticking = true
        }
        card.onmouseleave = () => {
          card.style.setProperty('--r', '0px')
        }
      }
    }
  },
)

watch(
  () => appearance.value.listSink,
  (val) => {
    const h = document.getElementById('boss-helper-job-warp')
    if (!h) return
    h.style.marginBottom = val ? '300px' : 'unset'
  },
)
</script>

<template>
  <div class="flex flex-col gap-2" data-help="外观配置, 自行体会">
    <div class="flex flex-row flex-wrap gap-4">
      <Alert
        id="appearance-alert-1"
        style="margin-bottom: 10px"
        type="success"
        description="此处提供一些便捷的外观调整功能。目前出于开发阶段, 暂无帮助文档，自行探索. 自动保存"
      />
      <USwitch v-model="appearance.hideHeader" label="隐藏头" />
      <USwitch v-model="appearance.changeIcon" label="更换图标" />
      <USwitch v-model="appearance.dynamicTitle" label="动态标题" />
      <USwitch v-model="appearance.blurCard" label="模糊卡片" />
      <USwitch v-model="appearance.listSink" label="列表下沉" />
      <USwitch v-model="appearance.leftChat" label="左侧聊天" />
      <USwitch v-model="appearance.defaultShowChatBox" label="默认显示聊天框" />
    </div>
    <UFormField label="内容偏移">
      <UInputNumber
        v-model="appearance.contentOffset"
        :step="0.5"
        :min="0"
        :max="30"
        size="sm"
        class="w-3/5"
      />
    </UFormField>
    <UFormField label="聊天框宽度">
      <UInputNumber
        v-model="appearance.chatBoxWidth"
        :step="10"
        :min="200"
        :max="1500"
        size="sm"
        class="w-3/5"
      />
    </UFormField>
  </div>
</template>
