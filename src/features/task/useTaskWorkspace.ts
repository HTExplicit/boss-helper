import {
  computed,
  inject,
  provide,
  ref,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from 'vue'

import { useHelper } from '@/composables/useHelper'
import { useSettings } from '@/composables/useSettings'
import { validateFilterSettingsIssues } from '@/domain/filtering'
import {
  createScreeningConfigurationDraft,
  mergeScreeningConfigurationDraft,
  validateOperationalSettingsIssues,
  type ScreeningConfigurationDraft,
} from '@/domain/settings'
import type { ValidationIssue } from '@/domain/validation'

export type TaskStage =
  | 'source'
  | 'configure'
  | 'screening'
  | 'review'
  | 'running'
  | 'reviewing'
  | 'completed'
  | 'error'

type Helper = ReturnType<typeof useHelper>
type SettingsStore = ReturnType<typeof useSettings>

export interface TaskWorkspaceController {
  helper: Helper
  settingsStore: SettingsStore
  runtime: Helper['deliveryRuntime']
  stage: ComputedRef<TaskStage>
  taskLocked: ComputedRef<boolean>
  screeningStarting: Ref<boolean>
  draft: Ref<ScreeningConfigurationDraft>
  draftDirty: ComputedRef<boolean>
  draftConflict: Ref<boolean>
  draftIssues: ComputedRef<ValidationIssue[]>
  applyError: Ref<string | null>
  advancedOpen: Ref<boolean>
  advancedSearch: Ref<string>
  resetWarningOpen: Ref<boolean>
  hasDecisionsToReset: ComputedRef<boolean>
  resetDraft: () => void
  discardDraft: () => void
  editConfiguration: () => void
  closeConfiguration: () => void
  requestApplyAndScreen: () => Promise<void>
  confirmApplyAndScreen: () => Promise<void>
  cancelScreening: () => void
  startNewTask: () => Promise<void>
}

export const TaskWorkspaceKey = Symbol('TaskWorkspace') as InjectionKey<TaskWorkspaceController>

function signature(value: ScreeningConfigurationDraft): string {
  return JSON.stringify(value)
}

export function createTaskWorkspaceController(
  helper: Helper = useHelper(),
  settingsStore: SettingsStore = useSettings(),
): TaskWorkspaceController {
  const runtime = helper.deliveryRuntime
  const draft = ref(createScreeningConfigurationDraft(settingsStore.settings))
  const baseSignature = ref(signature(draft.value))
  const baseRevision = ref(settingsStore.settings.revision)
  const draftConflict = ref(false)
  const applyError = ref<string | null>(null)
  const advancedOpen = ref(false)
  const advancedSearch = ref('')
  const resetWarningOpen = ref(false)
  const screeningStarting = ref(false)
  const forceConfiguration = ref(false)

  const draftDirty = computed(() => signature(draft.value) !== baseSignature.value)
  const draftSettings = computed(() =>
    mergeScreeningConfigurationDraft(settingsStore.settings, draft.value),
  )
  const draftIssues = computed<ValidationIssue[]>(() => [
    ...validateFilterSettingsIssues(draftSettings.value),
    ...validateOperationalSettingsIssues(draftSettings.value).filter(
      (issue) => issue.scope === 'screening',
    ),
  ])
  const taskLocked = computed(() =>
    ['confirming', 'countdown', 'delivering', 'reviewing'].includes(runtime.phase.value),
  )
  const hasDecisionsToReset = computed(() => {
    const snapshot = runtime.screening.value
    if (!snapshot) return false
    return (
      Object.keys(snapshot.reviewOverrides).length > 0 ||
      Object.values(snapshot.deliverySelections ?? {}).some((selected) => selected === false)
    )
  })
  const stage = computed<TaskStage>(() => {
    const phase = runtime.phase.value
    if (forceConfiguration.value && !taskLocked.value) return 'configure'
    if (phase === 'screening') return 'screening'
    if (phase === 'confirming') return 'review'
    if (['countdown', 'delivering', 'paused'].includes(phase)) return 'running'
    if (phase === 'reviewing') return 'reviewing'
    if (phase === 'completed') return 'completed'
    if (phase === 'error') return 'error'
    if (helper.sourceState.value !== 'ready') return 'source'
    if (
      runtime.screening.value?.stage === 'advanced' &&
      runtime.screening.value.configurationErrors.length === 0 &&
      !runtime.screeningStale.value
    ) {
      return 'review'
    }
    return 'configure'
  })

  function resetDraft(): void {
    draft.value = createScreeningConfigurationDraft(settingsStore.settings)
    baseSignature.value = signature(draft.value)
    baseRevision.value = settingsStore.settings.revision
    draftConflict.value = false
    applyError.value = null
  }

  function discardDraft(): void {
    resetDraft()
    advancedOpen.value = false
  }

  function editConfiguration(): void {
    if (taskLocked.value) {
      applyError.value = '当前任务仍在运行，请先暂停后再修改筛选条件'
      return
    }
    resetDraft()
    forceConfiguration.value = true
  }

  function closeConfiguration(): void {
    discardDraft()
    forceConfiguration.value = false
  }

  async function applyAndScreen(): Promise<void> {
    if (screeningStarting.value) return
    screeningStarting.value = true
    applyError.value = null
    try {
      if (taskLocked.value) {
        applyError.value = '当前任务阶段不能修改筛选条件'
        return
      }
      if (draftConflict.value) {
        applyError.value = '筛选配置已在其他位置变化，请重新载入后再修改'
        return
      }
      const issue = draftIssues.value[0]
      if (issue) {
        applyError.value = issue.message
        return
      }
      if (draftDirty.value) {
        await settingsStore.applyScreeningConfigurationDraft(draft.value)
        resetDraft()
      }
      forceConfiguration.value = false
      advancedOpen.value = false
      await runtime.preScreen()
    } catch (error) {
      applyError.value = error instanceof Error ? error.message : String(error)
    } finally {
      screeningStarting.value = false
    }
  }

  async function requestApplyAndScreen(): Promise<void> {
    if (hasDecisionsToReset.value) {
      resetWarningOpen.value = true
      return
    }
    await applyAndScreen()
  }

  async function confirmApplyAndScreen(): Promise<void> {
    resetWarningOpen.value = false
    await applyAndScreen()
  }

  function cancelScreening(): void {
    runtime.cancelScreening()
  }

  async function startNewTask(): Promise<void> {
    await runtime.clearCachedState()
    resetDraft()
    forceConfiguration.value = true
  }

  watch(
    () => settingsStore.settings.revision,
    (revision) => {
      if (revision === baseRevision.value) return
      if (draftDirty.value) {
        draftConflict.value = true
        return
      }
      resetDraft()
    },
  )

  watch(
    () => runtime.phase.value,
    (phase) => {
      if (phase === 'ready' || phase === 'screening') forceConfiguration.value = false
    },
  )

  return {
    helper,
    settingsStore,
    runtime,
    stage,
    taskLocked,
    screeningStarting,
    draft,
    draftDirty,
    draftConflict,
    draftIssues,
    applyError,
    advancedOpen,
    advancedSearch,
    resetWarningOpen,
    hasDecisionsToReset,
    resetDraft,
    discardDraft,
    editConfiguration,
    closeConfiguration,
    requestApplyAndScreen,
    confirmApplyAndScreen,
    cancelScreening,
    startNewTask,
  }
}

export function provideTaskWorkspaceController(controller: TaskWorkspaceController): void {
  provide(TaskWorkspaceKey, controller)
}

export function useTaskWorkspaceController(): TaskWorkspaceController {
  const controller = inject(TaskWorkspaceKey)
  if (!controller) {
    throw new Error('Task workspace components must be rendered inside Workbench')
  }
  return controller
}
