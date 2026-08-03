import { computed, ref } from 'vue'

import { createScreeningConfigurationDraft } from '@/domain/settings'
import type { TaskStage, TaskWorkspaceController } from '@/features/task/useTaskWorkspace'

export function createTaskControllerMock(
  helper: Record<string, any>,
  settingsStore: Record<string, any>,
  overrides: Partial<TaskWorkspaceController> = {},
): TaskWorkspaceController {
  const controller = {
    helper,
    settingsStore,
    runtime: helper.deliveryRuntime,
    stage: computed<TaskStage>(() => 'configure'),
    taskLocked: computed(() => false),
    screeningStarting: ref(false),
    draft: ref(createScreeningConfigurationDraft(settingsStore.settings)),
    draftDirty: computed(() => false),
    draftConflict: ref(false),
    draftIssues: computed(() => []),
    applyError: ref<string | null>(null),
    advancedOpen: ref(false),
    advancedSearch: ref(''),
    resetWarningOpen: ref(false),
    hasDecisionsToReset: computed(() => false),
    resetDraft() {},
    discardDraft() {},
    editConfiguration() {},
    closeConfiguration() {},
    async requestApplyAndScreen() {},
    async confirmApplyAndScreen() {},
    cancelScreening() {},
    async startNewTask() {},
    ...overrides,
  }
  return controller as unknown as TaskWorkspaceController
}
