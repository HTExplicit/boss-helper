<script setup lang="ts">
import { ref } from 'vue'

import { useHelper } from '@/composables/useHelper'

const helper = useHelper()
const runtime = helper.deliveryRuntime
const confirmationOpen = runtime.confirmationOpen
const actionError = ref<string | null>(null)

async function run(action: () => Promise<void> | void): Promise<void> {
  actionError.value = null
  try {
    await action()
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <div class="flex flex-col gap-4 py-2">
    <div class="grid grid-cols-2 sm:grid-cols-5 gap-3 border-y border-default py-3">
      <div>
        <div class="text-xs text-muted">当前岗位</div>
        <strong>{{ helper.jobList.value.length }}</strong>
      </div>
      <div>
        <div class="text-xs text-muted">通过</div>
        <strong>{{ runtime.counts.value.passed }}</strong>
      </div>
      <div>
        <div class="text-xs text-muted">排除</div>
        <strong>{{ runtime.counts.value.excluded }}</strong>
      </div>
      <div>
        <div class="text-xs text-muted">成功</div>
        <strong>{{ runtime.counts.value.succeeded }}</strong>
      </div>
      <div>
        <div class="text-xs text-muted">剩余配额</div>
        <strong>{{ runtime.remainingDeliveryAllowance.value }}</strong>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <UButton
        data-testid="pre-screen"
        icon="i-lucide-scan-search"
        color="primary"
        variant="subtle"
        :loading="runtime.phase.value === 'screening'"
        :disabled="!runtime.canStartScreening.value"
        @click="run(() => runtime.preScreen())"
      >
        预筛选
      </UButton>
      <UButton
        v-if="runtime.phase.value === 'ready'"
        data-testid="request-delivery"
        icon="i-lucide-send"
        color="success"
        :disabled="!runtime.canStartDelivery.value"
        @click="run(() => runtime.requestDelivery())"
      >
        开始投递
      </UButton>
      <UButton
        v-if="runtime.phase.value === 'countdown'"
        icon="i-lucide-x"
        color="warning"
        @click="run(() => runtime.cancelCountdown())"
      >
        取消倒计时
      </UButton>
      <UButton
        v-if="runtime.phase.value === 'delivering'"
        icon="i-lucide-pause"
        color="warning"
        @click="run(() => runtime.pause())"
      >
        暂停
      </UButton>
      <UButton
        v-if="runtime.phase.value === 'paused'"
        icon="i-lucide-play"
        color="primary"
        @click="run(() => runtime.resume())"
      >
        继续
      </UButton>
      <UButton
        v-if="['paused', 'countdown', 'delivering'].includes(runtime.phase.value)"
        icon="i-lucide-square"
        color="error"
        variant="subtle"
        @click="run(() => runtime.terminate())"
      >
        终止
      </UButton>
    </div>

    <UProgress
      v-if="runtime.sessionSnapshot.value"
      :value="runtime.sessionSnapshot.value.progress"
    />
    <p v-if="actionError" class="text-sm text-error break-words">{{ actionError }}</p>

    <UModal v-model:open="confirmationOpen" title="确认投递">
      <template #body>
        <div class="grid grid-cols-2 gap-3 text-sm">
          <span>通过 {{ runtime.counts.value.passed }}</span>
          <span>排除 {{ runtime.counts.value.excluded }}</span>
          <span>筛选错误 {{ runtime.counts.value.screeningErrors }}</span>
          <span>剩余配额 {{ runtime.remainingDeliveryAllowance.value }}</span>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="subtle"
            @click="run(() => runtime.cancelConfirmation())"
          >
            取消
          </UButton>
          <UButton
            data-testid="confirm-delivery"
            icon="i-lucide-check"
            color="success"
            @click="run(() => runtime.confirmDelivery())"
          >
            确认投递
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
