<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import { computed, ref } from 'vue'

import { useHelper } from '@/composables/useHelper'

import DeliveryTask from './DeliveryTask.vue'
import Filter from './Filter.vue'
import ScreeningRules from './ScreeningRules.vue'

const helper = useHelper()
const activeStep = ref('source')
const jobCount = computed(() => helper.jobList.value.length)

const items: TabsItem[] = [
  { slot: 'source', value: 'source', label: '1 岗位来源', icon: 'i-lucide-search' },
  { slot: 'rules', value: 'rules', label: '2 严格筛选', icon: 'i-lucide-list-filter' },
  { slot: 'results', value: 'results', label: '3 结果与投递', icon: 'i-lucide-send' },
]
</script>

<template>
  <UTabs
    v-model="activeStep"
    data-testid="workbench-steps"
    :items="items"
    variant="link"
    :unmount-on-hide="false"
    :ui="{ list: 'w-full grid grid-cols-1 sm:grid-cols-3' }"
  >
    <template #source>
      <section class="flex flex-col gap-3 py-2" aria-label="岗位来源">
        <div class="border-y border-default py-3 flex items-center gap-2">
          <UBadge color="neutral" variant="subtle">当前岗位 {{ jobCount }}</UBadge>
          <UButton
            class="ml-auto"
            icon="i-lucide-arrow-right"
            trailing
            variant="subtle"
            @click="activeStep = 'rules'"
          >
            严格筛选
          </UButton>
        </div>
        <Filter />
      </section>
    </template>

    <template #rules>
      <ScreeningRules @screened="activeStep = 'results'" />
    </template>

    <template #results>
      <DeliveryTask />
    </template>
  </UTabs>
</template>
