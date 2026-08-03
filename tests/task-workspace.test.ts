import { describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'

import {
  createScreeningConfigurationDraft,
  createDefaultSettings,
  mergeScreeningConfigurationDraft,
} from '@/domain/settings'
import { createTaskWorkspaceController } from '@/features/task/useTaskWorkspace'

function createHarness() {
  const settings = reactive(createDefaultSettings())
  const phase = ref('idle')
  const screening = ref<any>(null)
  const screeningStale = ref(false)
  const preScreen = vi.fn().mockResolvedValue(undefined)
  const clearCachedState = vi.fn().mockResolvedValue(undefined)
  const runtime = {
    phase,
    screening,
    screeningStale,
    preScreen,
    cancelScreening: vi.fn(),
    clearCachedState,
  }
  const helper = {
    sourceState: ref('ready'),
    deliveryRuntime: runtime,
  }
  const applyScreeningConfigurationDraft = vi.fn(async (draft) => {
    const next = mergeScreeningConfigurationDraft(settings, draft)
    Object.assign(settings, next)
    settings.revision += 1
  })
  const settingsStore = {
    settings,
    applyScreeningConfigurationDraft,
  }
  const controller = createTaskWorkspaceController(helper as never, settingsStore as never)
  return {
    settings,
    phase,
    screening,
    screeningStale,
    preScreen,
    clearCachedState,
    helper,
    settingsStore,
    applyScreeningConfigurationDraft,
    controller,
  }
}

describe('task workspace controller', () => {
  it('keeps changes in a local draft until one atomic apply revision', async () => {
    const harness = createHarness()
    const originalRevision = harness.settings.revision
    harness.controller.draft.value.filter.salary.enabled = true
    harness.controller.draft.value.filter.salary.min = 20

    expect(harness.settings.filter.salary.enabled).toBe(false)
    expect(harness.controller.draftDirty.value).toBe(true)

    harness.controller.discardDraft()
    expect(harness.settings.revision).toBe(originalRevision)
    expect(harness.applyScreeningConfigurationDraft).not.toHaveBeenCalled()

    harness.controller.draft.value.filter.salary.enabled = true
    harness.controller.draft.value.filter.salary.min = 20
    await harness.controller.requestApplyAndScreen()

    expect(harness.applyScreeningConfigurationDraft).toHaveBeenCalledOnce()
    expect(harness.settings.revision).toBe(originalRevision + 1)
    expect(harness.settings.filter.salary).toMatchObject({ enabled: true, min: 20 })
    expect(harness.preScreen).toHaveBeenCalledOnce()
  })

  it('keeps invalid fields local and reports them without starting screening', async () => {
    const harness = createHarness()
    harness.controller.draft.value.filter.company.enabled = true
    harness.controller.draft.value.filter.company.keywords = []

    await harness.controller.requestApplyAndScreen()

    expect(harness.controller.draftIssues.value[0]).toMatchObject({
      ruleId: 'company',
      field: 'filter.company',
    })
    expect(harness.controller.applyError.value).toContain('关键词为空')
    expect(harness.applyScreeningConfigurationDraft).not.toHaveBeenCalled()
    expect(harness.preScreen).not.toHaveBeenCalled()
  })

  it('coalesces repeated primary-action clicks into one screening operation', async () => {
    const harness = createHarness()
    let finish!: () => void
    harness.preScreen.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )

    const first = harness.controller.requestApplyAndScreen()
    const second = harness.controller.requestApplyAndScreen()
    await Promise.resolve()

    expect(harness.controller.screeningStarting.value).toBe(true)
    expect(harness.preScreen).toHaveBeenCalledOnce()
    finish()
    await Promise.all([first, second])
    expect(harness.controller.screeningStarting.value).toBe(false)
  })

  it('warns before replacing review decisions or manual queue edits', async () => {
    const harness = createHarness()
    harness.screening.value = {
      stage: 'advanced',
      configurationErrors: [],
      reviewOverrides: { 'job-review': 'pass' },
      deliverySelections: { 'job-pass': false },
    }

    await harness.controller.requestApplyAndScreen()
    expect(harness.controller.resetWarningOpen.value).toBe(true)
    expect(harness.preScreen).not.toHaveBeenCalled()

    await harness.controller.confirmApplyAndScreen()
    expect(harness.preScreen).toHaveBeenCalledOnce()
  })

  it('derives every task stage from source, screening and delivery state', () => {
    const harness = createHarness()
    expect(harness.controller.stage.value).toBe('configure')

    harness.helper.sourceState.value = 'empty'
    expect(harness.controller.stage.value).toBe('source')
    harness.helper.sourceState.value = 'ready'

    harness.phase.value = 'screening'
    expect(harness.controller.stage.value).toBe('screening')
    harness.phase.value = 'ready'
    harness.screening.value = {
      stage: 'advanced',
      configurationErrors: [],
      reviewOverrides: {},
      deliverySelections: {},
    }
    expect(harness.controller.stage.value).toBe('review')

    harness.phase.value = 'confirming'
    expect(harness.controller.stage.value).toBe('review')
    expect(harness.controller.taskLocked.value).toBe(true)
    harness.phase.value = 'countdown'
    expect(harness.controller.stage.value).toBe('running')

    harness.phase.value = 'delivering'
    expect(harness.controller.stage.value).toBe('running')
    harness.phase.value = 'paused'
    expect(harness.controller.stage.value).toBe('running')
    expect(harness.controller.taskLocked.value).toBe(false)
    harness.phase.value = 'reviewing'
    expect(harness.controller.stage.value).toBe('reviewing')
    harness.phase.value = 'completed'
    expect(harness.controller.stage.value).toBe('completed')
    harness.phase.value = 'error'
    expect(harness.controller.stage.value).toBe('error')
  })

  it('starts a new task without replacing V2 settings', async () => {
    const harness = createHarness()
    const originalDraft = createScreeningConfigurationDraft(harness.settings)
    await harness.controller.startNewTask()

    expect(harness.clearCachedState).toHaveBeenCalledOnce()
    expect(harness.controller.draft.value).toEqual(originalDraft)
    expect(harness.applyScreeningConfigurationDraft).not.toHaveBeenCalled()
  })
})
