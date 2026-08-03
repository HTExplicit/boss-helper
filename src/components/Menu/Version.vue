<script lang="ts" setup>
import { store } from '@/components/StoreIcons'
import { useHelper, VITE_VERSION } from '@/composables/useHelper'

const helper = useHelper()

const emits = defineEmits<{
  close: [value: boolean]
}>()
</script>

<template>
  <UModal title="扩展与更新" @open="helper.initNetConf">
    <template #body>
      <div class="bh-stack">
        <div class="bh-rule-group bh-stack">
          <div class="bh-cluster">
            <span class="bh-status">当前版本 {{ VITE_VERSION }}</span>
            <span class="bh-status" data-state="info">
              最新版本 {{ helper.netConf.value?.version ?? '正在获取' }}
            </span>
          </div>
          <div>
            <strong>更新内容</strong>
            <p class="bh-muted whitespace-pre-line">
              {{ helper.netConf.value?.version_description ?? '暂未获取到更新日志' }}
            </p>
          </div>
        </div>
        <div class="bh-rule-grid" aria-label="扩展安装渠道">
          <a
            v-for="(item, key) in store"
            :key="key"
            class="bh-rule-group bh-stack"
            :href="helper.netConf.value?.store?.[key]?.[1] ?? item[2]"
            target="_blank"
            rel="noopener noreferrer"
          >
            <component :is="item[0]" />
            <strong>{{ helper.netConf.value?.store?.[key]?.[0] ?? item[1] }}</strong>
            <span class="bh-muted">打开安装页面</span>
          </a>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="bh-row-actions">
        <UButton class="bh-button" color="primary" @click="emits('close', false)">关闭</UButton>
      </div>
    </template>
  </UModal>
</template>
