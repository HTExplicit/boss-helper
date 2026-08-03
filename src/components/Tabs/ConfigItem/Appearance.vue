<script lang="ts" setup>
import { computed } from 'vue'

import type { SettingsV2 } from '@/domain/settings'

const props = defineProps<{
  appearance: SettingsV2['appearance']
}>()
const appearance = computed(() => props.appearance)
</script>

<template>
  <div class="bh-stack">
    <section class="bh-rule-group bh-stack" aria-labelledby="appearance-privacy-title">
      <div>
        <h3 id="appearance-privacy-title" class="bh-section__title">隐私伪装</h3>
        <p class="bh-section__description">在共享屏幕或临时离席时降低求职信息的可见度。</p>
      </div>
      <div class="bh-rule-grid">
        <USwitch v-model="appearance.changeIcon" label="使用计算器网站图标" />
        <USwitch v-model="appearance.dynamicTitle" label="使用计算器样式页面标题" />
        <USwitch v-model="appearance.blurCard" label="模糊岗位列表，悬停或聚焦时显示" />
      </div>
    </section>

    <section class="bh-rule-group bh-stack" aria-labelledby="appearance-record-title">
      <div>
        <h3 id="appearance-record-title" class="bh-section__title">AI 记录面板</h3>
        <p class="bh-section__description">控制只读记录面板的位置、默认状态和宽度。</p>
      </div>
      <div class="bh-rule-grid">
        <USwitch v-model="appearance.leftChat" label="从左侧打开 AI 记录" />
        <USwitch v-model="appearance.defaultShowChatBox" label="启动时显示 AI 记录" />
        <UFormField label="AI 记录宽度（像素）">
          <UInputNumber
            v-model="appearance.chatBoxWidth"
            :step="10"
            :min="200"
            :max="1500"
            class="w-full"
          />
        </UFormField>
      </div>
    </section>
  </div>
</template>
