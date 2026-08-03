import { describe, expect, it } from 'vitest'

import {
  LEGACY_MIGRATION_REPORT_KEY,
  SETTINGS_V2_KEY,
  SerialSettingsWriter,
  clearSettingsData,
  createDefaultSettings,
  initializeSettings,
  normalizeSettings,
  redactSettingsForExport,
  validateOperationalSettings,
  type SettingsStorage,
} from '@/domain/settings'

class MemoryStorage implements SettingsStorage {
  readonly data = new Map<string, unknown>()

  async get<T>(key: string): Promise<T | null> {
    return (this.data.get(key) as T | undefined) ?? null
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, structuredClone(value))
  }

  async remove(key: string): Promise<void> {
    this.data.delete(key)
  }

  async keys(): Promise<string[]> {
    return [...this.data.keys()]
  }
}

describe('initializeSettings', () => {
  it('migrates compatible legacy settings, preserves source data and reports manual review', async () => {
    const storage = new MemoryStorage()
    const legacyKey = 'local:web-geek-job-FormData-work'
    storage.data.set('local:FormDataPrese', 'work')
    storage.data.set(legacyKey, {
      jobTitle: { enable: true, include: false, value: [' 电 ', '设备', '销售', '电'] },
      jobContent: { enable: true, include: false, value: ['光电', '车'] },
      company: { enable: true, include: false, value: ['外包'] },
      companySizeRange: { enable: true, value: [20, 500, true] },
      jobAddress: { enable: true, include: true, value: ['南山'] },
      goldHunterFilter: { value: true },
      bossGoldMedalHr: { value: true },
      activityFilter: { value: true },
      sameCompanyFilter: { value: true },
      sameHrFilter: { value: true },
      notification: { value: false },
      deliveryLimit: { value: 80 },
      delayDeliveryStarts: 4,
      delayDeliveryInterval: 8,
      delayDeliveryPageNext: 45,
      delayMessageSending: 6,
      amap: {
        enable: true,
        key: 'map-key',
        origins: '113.9,22.5',
        straightDistance: 12,
        drivingDistance: 15,
        drivingDuration: 30,
        walkingDistance: 0,
        walkingDuration: 0,
      },
      salaryRange: { enable: true, value: [8, 13, false] },
      hrPosition: { enable: true, include: true, value: ['经理'] },
      customGreeting: { enable: true, value: [{ type: 'image', image: 'legacy-image' }] },
      aiFiltering: { enable: true, model: 'legacy-model', prompt: [] },
    })
    storage.data.set('local:sameCompany', { user: ['boss::job-1'] })
    storage.data.set('local:sameHr', { user: ['boss::job-1'] })
    storage.data.set('local:web-geek-job-Today', { success: 3 })
    storage.data.set('local:web-geek-job-Statistics', [{ success: 9 }])

    const settings = await initializeSettings(storage)

    expect(settings.filter.jobTitle).toEqual({
      enabled: true,
      mode: 'exclude',
      match: 'any',
      keywords: ['电', '设备', '销售'],
    })
    expect(settings.filter.jobDescription).toMatchObject({
      enabled: true,
      mode: 'exclude',
      keywords: ['光电', '车'],
    })
    expect(settings.filter.company).toMatchObject({ enabled: true, keywords: ['外包'] })
    expect(settings.filter.companySize).toEqual({ enabled: true, min: 20, max: 500 })
    expect(settings.filter.fullAddress).toMatchObject({
      enabled: true,
      mode: 'include',
      keywords: ['南山'],
    })
    expect(settings.filter).toMatchObject({
      excludeHeadhunter: true,
      excludeGoldHr: true,
      maxInactiveDays: 7,
      sameCompany: true,
      sameHr: true,
      mapEnabled: true,
    })
    expect(settings.filter.map).toEqual({
      apiKey: 'map-key',
      origin: '113.9,22.5',
      maxStraightKm: 12,
      maxDrivingKm: 15,
      maxDrivingMinutes: 30,
      maxWalkingKm: null,
      maxWalkingMinutes: null,
    })
    expect(settings.delivery).toMatchObject({
      limit: 80,
      countdownSeconds: 4,
      intervalSeconds: 8,
      pageWaitSeconds: 45,
      notifications: false,
    })
    expect(settings.message.sendDelaySeconds).toBe(6)
    expect(storage.data.get(SETTINGS_V2_KEY)).toEqual(settings)
    expect(storage.data.get(legacyKey)).toBeDefined()
    expect(storage.data.get('local:sameCompany')).toBeDefined()
    expect(storage.data.get('local:sameHr')).toBeDefined()
    expect(storage.data.get(LEGACY_MIGRATION_REPORT_KEY)).toMatchObject({
      version: 1,
      status: 'review-required',
      sourceKey: legacyKey,
      reviewItems: expect.arrayContaining([
        expect.objectContaining({ field: 'filter.salary' }),
        expect.objectContaining({ field: 'filter.recruiterTitle' }),
        expect.objectContaining({ field: 'message.customGreeting' }),
        expect.objectContaining({ field: 'ai.filteringModel' }),
        expect.objectContaining({ field: 'dedupe.company' }),
        expect.objectContaining({ field: 'dedupe.hr' }),
      ]),
    })
    expect(storage.data.get('local:web-geek-job-Today')).toEqual({ success: 3 })
    expect(storage.data.get('local:web-geek-job-Statistics')).toEqual([{ success: 9 }])
  })

  it('does not reapply legacy values after the V2 document has been created', async () => {
    const storage = new MemoryStorage()
    storage.data.set('local:web-geek-job-FormData', {
      jobTitle: { enable: true, include: false, value: ['销售'] },
    })

    const first = await initializeSettings(storage)
    first.filter.jobTitle.keywords = ['用户后续修改']
    await storage.set(SETTINGS_V2_KEY, first)
    const second = await initializeSettings(storage)

    expect(second.filter.jobTitle.keywords).toEqual(['用户后续修改'])
    expect(storage.data.get('local:web-geek-job-FormData')).toBeDefined()
  })

  it('finalizes an interrupted migration report without overwriting V2 settings', async () => {
    const storage = new MemoryStorage()
    const existing = createDefaultSettings()
    existing.delivery.limit = 66
    storage.data.set(SETTINGS_V2_KEY, existing)
    storage.data.set(LEGACY_MIGRATION_REPORT_KEY, {
      version: 1,
      status: 'pending',
      sourceKey: 'local:web-geek-job-FormData',
      sourceKeys: ['local:web-geek-job-FormData'],
      migratedFields: ['delivery.limit'],
      reviewItems: [],
      migratedAt: 1,
    })

    const settings = await initializeSettings(storage)

    expect(settings.delivery.limit).toBe(66)
    expect(storage.data.get(LEGACY_MIGRATION_REPORT_KEY)).toMatchObject({ status: 'migrated' })
  })

  it('keeps an existing V2 configuration', async () => {
    const storage = new MemoryStorage()
    const existing = createDefaultSettings()
    existing.delivery.limit = 88
    storage.data.set(SETTINGS_V2_KEY, existing)
    storage.data.set('local:sameCompany', ['kept-after-first-run'])

    const settings = await initializeSettings(storage)

    expect(settings.delivery.limit).toBe(88)
    expect(storage.data.has('local:sameCompany')).toBe(true)
  })

  it('repairs salary boundaries that were mistakenly stored as yuan instead of K', async () => {
    const storage = new MemoryStorage()
    const existing = createDefaultSettings()
    existing.filter.salary = { enabled: true, min: 7000, max: 14000 }
    storage.data.set(SETTINGS_V2_KEY, existing)

    const settings = await initializeSettings(storage)

    expect(settings.filter.salary).toEqual({ enabled: true, min: 7, max: 14 })
    expect(storage.data.get(SETTINGS_V2_KEY)).toEqual(settings)
    expect(normalizeSettings(settings).filter.salary).toEqual({ enabled: true, min: 7, max: 14 })
  })

  it('deep-merges and persists defaults added after an older V2 document', async () => {
    const storage = new MemoryStorage()
    storage.data.set(SETTINGS_V2_KEY, {
      version: 2,
      revision: 7,
      delivery: { limit: 88 },
    })

    const settings = await initializeSettings(storage)

    expect(settings.delivery).toMatchObject({
      limit: 88,
      countdownSeconds: 3,
      intervalSeconds: 5,
    })
    expect(settings.filter.direction).toEqual({
      enabled: false,
      targetKeywords: [],
      excludeKeywords: [],
      excludeScopes: ['job-title', 'skills', 'job-description'],
    })
    expect(settings.filter.jobTitle.enabled).toBe(false)
    expect(storage.data.get(SETTINGS_V2_KEY)).toEqual(settings)
  })
})

describe('normalizeSettings', () => {
  it('drops unknown properties and fills missing nested values', () => {
    const settings = normalizeSettings({
      version: 2,
      revision: 4,
      filter: { showExcluded: true, unknown: true },
      delivery: { limit: 42 },
      unknown: true,
    })

    expect(settings.revision).toBe(4)
    expect(settings.filter.showExcluded).toBe(true)
    expect(settings.filter.sameHr).toBe(true)
    expect(settings.filter.direction.excludeScopes).toEqual([
      'job-title',
      'skills',
      'job-description',
    ])
    expect(settings.delivery).toMatchObject({ limit: 42, countdownSeconds: 3 })
    expect(settings).not.toHaveProperty('unknown')
    expect(settings.filter).not.toHaveProperty('unknown')
  })

  it('rejects documents from another settings version', () => {
    expect(() => normalizeSettings({ version: 1 })).toThrow('V2')
  })
})

describe('redactSettingsForExport', () => {
  it('removes model and map credentials unless sensitive export is enabled', () => {
    const settings = createDefaultSettings()
    settings.filter.map.apiKey = 'map-secret'
    settings.ai.models.push({
      id: 'model-1',
      name: 'model',
      baseUrl: 'https://api.example.test/v1',
      model: 'model',
      apiKey: 'ai-secret',
    })

    const redacted = redactSettingsForExport(settings)
    expect(redacted.filter.map.apiKey).toBe('')
    expect(redacted.ai.models[0]?.apiKey).toBe('')
    expect(settings.filter.map.apiKey).toBe('map-secret')

    settings.data.includeSensitiveExport = true
    expect(redactSettingsForExport(settings).filter.map.apiKey).toBe('map-secret')
  })
})

describe('validateOperationalSettings', () => {
  it('blocks invalid delivery, map and AI configuration', () => {
    const settings = createDefaultSettings()
    settings.delivery.limit = 0
    settings.filter.mapEnabled = true
    settings.filter.aiEnabled = true

    expect(validateOperationalSettings(settings)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('投递上限'),
        expect.stringContaining('地图 API Key'),
        expect.stringContaining('AI 筛选模型'),
      ]),
    )
  })
})

describe('clearSettingsData', () => {
  it('clears screening/session data separately from delivery dedupe and statistics', async () => {
    const storage = new MemoryStorage()
    const keys = [
      SETTINGS_V2_KEY,
      'local:boss-helper:screening:v2:user-1',
      'local:boss-helper:delivery-session:v2:user-1',
      'local:boss-helper:screening:v3:user-1',
      'local:boss-helper:delivery-session:v3:user-1',
      'local:boss-helper:dedupe:company:v2',
      'local:boss-helper:dedupe:hr:v2',
      'local:web-geek-job-Today',
      'local:web-geek-job-Statistics',
    ]
    keys.forEach((key) => storage.data.set(key, { value: key }))

    expect(await clearSettingsData(storage, 'screening')).toHaveLength(4)
    expect(storage.data.has('local:boss-helper:screening:v2:user-1')).toBe(false)
    expect(storage.data.has('local:boss-helper:delivery-session:v2:user-1')).toBe(false)
    expect(storage.data.has('local:boss-helper:screening:v3:user-1')).toBe(false)
    expect(storage.data.has('local:boss-helper:delivery-session:v3:user-1')).toBe(false)
    expect(storage.data.has('local:boss-helper:dedupe:company:v2')).toBe(true)

    expect(await clearSettingsData(storage, 'dedupe')).toHaveLength(2)
    expect(storage.data.has('local:boss-helper:dedupe:company:v2')).toBe(false)
    expect(storage.data.has('local:boss-helper:dedupe:hr:v2')).toBe(false)
    expect(storage.data.has('local:web-geek-job-Today')).toBe(true)
    expect(storage.data.has('local:web-geek-job-Statistics')).toBe(true)
  })
})

describe('SerialSettingsWriter', () => {
  it('publishes visible save-state changes', async () => {
    const states: string[] = []
    const writer = new SerialSettingsWriter<number>(
      async () => {},
      (state) => {
        states.push(state.status)
      },
    )

    writer.schedule(1, 0)
    await writer.flush()

    expect(states).toContain('saving')
    expect(states.at(-1)).toBe('saved')
  })

  it('writes serially and guarantees that the latest update wins', async () => {
    let releaseFirst!: () => void
    const firstWrite = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    const writes: number[] = []
    const writer = new SerialSettingsWriter<number>(async (value) => {
      writes.push(value)
      if (value === 1) await firstWrite
    })

    writer.schedule(1, 0)
    await Promise.resolve()
    writer.schedule(2, 0)
    writer.schedule(3, 0)
    releaseFirst()
    await writer.flush()

    expect(writes).toEqual([1, 3])
    expect(writer.state).toMatchObject({ status: 'saved', persistedRevision: 3 })
  })

  it('reports a failed save and can save a later update', async () => {
    let fail = true
    const writer = new SerialSettingsWriter<number>(async () => {
      if (fail) throw new Error('disk full')
    })

    writer.schedule(1, 0)
    await writer.flush()
    expect(writer.state).toMatchObject({ status: 'error', error: 'disk full' })

    fail = false
    writer.schedule(2, 0)
    await writer.flush()
    expect(writer.state).toMatchObject({ status: 'saved', error: null })
  })
})
