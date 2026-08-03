import { computed, reactive, ref, watch } from 'vue'

import { validateFilterSettingsIssues } from '@/domain/filtering'
import {
  SETTINGS_V2_KEY,
  SerialSettingsWriter,
  clearSettingsData,
  createScreeningConfigurationDraft,
  createDefaultSettings,
  initializeSettings,
  mergeScreeningConfigurationDraft,
  normalizeSettings,
  readLegacyMigrationReport,
  redactSettingsForExport,
  validateOperationalSettingsIssues,
  type SaveState,
  type LegacyMigrationReport,
  type SettingsDataCategory,
  type SettingsStorage,
  type SettingsV2,
  type ScreeningConfigurationDraft,
} from '@/domain/settings'
import { counter } from '@/message'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

const storage: SettingsStorage = {
  get: (key) => counter.storageGet(key),
  async set(key, value) {
    await counter.storageSet(key, value)
  },
  async remove(key) {
    await counter.storageRm(key)
  },
  keys: () => counter.storageKeys(),
}

const settings = reactive<SettingsV2>(createDefaultSettings())
const initialized = ref(false)
const legacyMigrationReport = ref<LegacyMigrationReport | null>(null)
const isApplyingStoredSettings = ref(false)
const saveState = reactive<SaveState>({
  status: 'idle',
  revision: 0,
  persistedRevision: 0,
  error: null,
})

const writer = new SerialSettingsWriter<SettingsV2>(
  async (value) => {
    await storage.set(SETTINGS_V2_KEY, value)
  },
  (state) => Object.assign(saveState, state),
)

let previous = clone(settings)

function changedLeaves(before: unknown, after: unknown): unknown[] {
  if (Object.is(before, after)) return []
  if (
    before == null ||
    after == null ||
    typeof before !== 'object' ||
    typeof after !== 'object' ||
    Array.isArray(before) ||
    Array.isArray(after)
  ) {
    return [after]
  }

  const keys = new Set([
    ...Object.keys(before as Record<string, unknown>),
    ...Object.keys(after as Record<string, unknown>),
  ])
  return [...keys].flatMap((key) =>
    key === 'revision'
      ? []
      : changedLeaves(
          (before as Record<string, unknown>)[key],
          (after as Record<string, unknown>)[key],
        ),
  )
}

watch(
  settings,
  () => {
    if (!initialized.value || isApplyingStoredSettings.value) return
    const before = previous
    isApplyingStoredSettings.value = true
    settings.revision += 1
    const next = clone(settings)
    isApplyingStoredSettings.value = false
    previous = next

    const changes = changedLeaves(before, next)
    const immediate = changes.length > 0 && changes.every((value) => typeof value === 'boolean')
    writer.schedule(next, immediate ? 0 : 400)
  },
  { deep: true, flush: 'sync' },
)

const filterValidationErrors = computed(() => validateFilterSettingsIssues(settings))
const operationalValidationErrors = computed(() => validateOperationalSettingsIssues(settings))
const screeningValidationErrors = computed(() => [
  ...filterValidationErrors.value,
  ...operationalValidationErrors.value.filter((issue) => issue.scope === 'screening'),
])
const deliveryValidationErrors = computed(() =>
  operationalValidationErrors.value.filter(
    (issue) => issue.scope === 'delivery' || issue.scope === 'message',
  ),
)
const validationErrors = computed(() => [
  ...screeningValidationErrors.value,
  ...deliveryValidationErrors.value,
])
const canScreen = computed(() => initialized.value)

async function init(): Promise<void> {
  if (initialized.value) return
  const stored = await initializeSettings(storage)
  legacyMigrationReport.value = await readLegacyMigrationReport(storage)
  isApplyingStoredSettings.value = true
  Object.assign(settings, clone(stored))
  previous = clone(settings)
  isApplyingStoredSettings.value = false
  initialized.value = true
}

async function flush(): Promise<void> {
  await writer.flush()
}

function exportSettings(): SettingsV2 {
  return redactSettingsForExport(settings)
}

function replaceSettings(value: SettingsV2): void {
  isApplyingStoredSettings.value = true
  const next = clone(value)
  next.revision = Math.max(settings.revision, next.revision) + 1
  Object.assign(settings, next)
  previous = clone(settings)
  isApplyingStoredSettings.value = false
  writer.schedule(clone(settings), 0)
}

function importSettings(value: unknown): void {
  replaceSettings(normalizeSettings(value))
}

function resetSettings(): void {
  replaceSettings(createDefaultSettings())
}

function getScreeningConfigurationDraft(): ScreeningConfigurationDraft {
  return createScreeningConfigurationDraft(settings)
}

async function applyScreeningConfigurationDraft(draft: ScreeningConfigurationDraft): Promise<void> {
  replaceSettings(mergeScreeningConfigurationDraft(settings, draft))
  await flush()
}

async function clearData(category: SettingsDataCategory): Promise<string[]> {
  return clearSettingsData(storage, category)
}

export function useSettings() {
  return {
    settings,
    initialized,
    legacyMigrationReport,
    saveState,
    filterValidationErrors,
    operationalValidationErrors,
    screeningValidationErrors,
    deliveryValidationErrors,
    validationErrors,
    canScreen,
    init,
    flush,
    exportSettings,
    importSettings,
    resetSettings,
    getScreeningConfigurationDraft,
    applyScreeningConfigurationDraft,
    clearData,
    storage,
  }
}
