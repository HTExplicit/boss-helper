<script setup lang="ts">
import { computed } from 'vue'

import JobCard from '@/components/JobCard.vue'
import type { JobData } from '@/composables/useHelper/type'
import { useTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

const props = defineProps<{
  jobs?: JobData[]
}>()

const controller = useTaskWorkspaceController()
const helper = controller.helper
const settings = controller.settingsStore.settings
const visibleJobs = computed(
  () => props.jobs ?? helper.deliveryRuntime?.visibleJobs.value ?? helper.jobList.value,
)
</script>

<template>
  <div
    class="bh-job-list"
    data-testid="job-list"
    aria-label="岗位筛选结果"
    :data-private="settings.appearance.blurCard"
  >
    <JobCard v-for="job in visibleJobs" :key="job.key" :job="job" />
  </div>
</template>
