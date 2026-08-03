import type { KeywordRule } from './filtering'
import type { ValidationIssue, ValidationScope } from './validation'

export const SETTINGS_V2_KEY = 'local:boss-helper:settings:v2'
export const LEGACY_MIGRATION_REPORT_KEY = 'local:boss-helper:migration:legacy-v1'

export interface LegacyMigrationReviewItem {
  field: string
  label: string
  reason: string
}

export interface LegacyMigrationReport {
  version: 1
  status: 'pending' | 'migrated' | 'review-required'
  sourceKey: string
  sourceKeys: string[]
  migratedFields: string[]
  reviewItems: LegacyMigrationReviewItem[]
  migratedAt: number
}

export interface RangeRule {
  enabled: boolean
  min: number | null
  max: number | null
}

export interface ChoiceRule {
  enabled: boolean
  mode: 'include' | 'exclude'
  values: string[]
}

export type DirectionScope = 'job-title' | 'skills' | 'job-description'

export interface DirectionRuleSettings {
  enabled: boolean
  targetKeywords: string[]
  excludeKeywords: string[]
  excludeScopes: DirectionScope[]
}

export interface MapFilterSettings {
  apiKey: string
  origin: string
  maxStraightKm: number | null
  maxDrivingKm: number | null
  maxDrivingMinutes: number | null
  maxWalkingKm: number | null
  maxWalkingMinutes: number | null
}

export interface SettingsV2 {
  version: 2
  revision: number
  filter: {
    direction: DirectionRuleSettings
    jobTitle: KeywordRule
    company: KeywordRule
    salary: RangeRule
    companySize: RangeRule
    experience: ChoiceRule
    education: ChoiceRule
    industry: KeywordRule
    financingStage: ChoiceRule
    skills: KeywordRule
    benefits: KeywordRule
    recruiterOnlineOnly: boolean
    excludeHeadhunter: boolean
    excludeContacted: boolean
    sameCompany: boolean
    sameHr: boolean
    jobDescription: KeywordRule
    fullAddress: KeywordRule
    recruiterTitle: KeywordRule
    maxInactiveDays: number | null
    excludeGoldHr: boolean
    mapEnabled: boolean
    map: MapFilterSettings
    aiEnabled: boolean
    showExcluded: boolean
  }
  delivery: {
    limit: number
    countdownSeconds: number
    intervalSeconds: number
    pageWaitSeconds: number
    maxConsecutiveFailures: number
    notifications: boolean
  }
  message: {
    customGreetingEnabled: boolean
    customGreeting: string
    greetingVariables: boolean
    sendDelaySeconds: number
  }
  ai: {
    filteringModel: string
    filteringPrompt: string
    filteringScore: number
    greetingEnabled: boolean
    greetingModel: string
    greetingPrompt: string
    models: Array<{
      id: string
      name: string
      baseUrl: string
      model: string
      apiKey: string
    }>
  }
  appearance: {
    hideHeader: boolean
    changeIcon: boolean
    dynamicTitle: boolean
    blurCard: boolean
    listSink: boolean
    contentOffset: number
    leftChat: boolean
    chatBoxWidth: number
    defaultShowChatBox: boolean
  }
  data: {
    includeSensitiveExport: boolean
  }
}

export type FilterSettings = SettingsV2['filter']

export interface ScreeningConfigurationDraft {
  filter: FilterSettings
  ai: Pick<SettingsV2['ai'], 'filteringModel' | 'filteringPrompt' | 'filteringScore'>
}

export interface SettingsStorage {
  get<T>(key: string): Promise<T | null>
  set<T>(key: string, value: T): Promise<void>
  remove(key: string): Promise<void>
  keys?(): Promise<string[]>
}

const keywordRule = (mode: KeywordRule['mode'] = 'exclude'): KeywordRule => ({
  enabled: false,
  mode,
  match: 'any',
  keywords: [],
})

export function createDefaultSettings(): SettingsV2 {
  return {
    version: 2,
    revision: 0,
    filter: {
      direction: {
        enabled: false,
        targetKeywords: [],
        excludeKeywords: [],
        excludeScopes: ['job-title', 'skills', 'job-description'],
      },
      jobTitle: keywordRule('include'),
      company: keywordRule(),
      salary: { enabled: false, min: null, max: null },
      companySize: { enabled: false, min: null, max: null },
      experience: { enabled: false, mode: 'include', values: [] },
      education: { enabled: false, mode: 'include', values: [] },
      industry: keywordRule(),
      financingStage: { enabled: false, mode: 'include', values: [] },
      skills: keywordRule('include'),
      benefits: keywordRule('include'),
      recruiterOnlineOnly: false,
      excludeHeadhunter: false,
      excludeContacted: true,
      sameCompany: false,
      sameHr: true,
      jobDescription: keywordRule(),
      fullAddress: keywordRule(),
      recruiterTitle: keywordRule(),
      maxInactiveDays: null,
      excludeGoldHr: false,
      mapEnabled: false,
      map: {
        apiKey: '',
        origin: '',
        maxStraightKm: null,
        maxDrivingKm: null,
        maxDrivingMinutes: null,
        maxWalkingKm: null,
        maxWalkingMinutes: null,
      },
      aiEnabled: false,
      showExcluded: false,
    },
    delivery: {
      limit: 120,
      countdownSeconds: 3,
      intervalSeconds: 5,
      pageWaitSeconds: 60,
      maxConsecutiveFailures: 3,
      notifications: true,
    },
    message: {
      customGreetingEnabled: false,
      customGreeting: '',
      greetingVariables: false,
      sendDelaySeconds: 5,
    },
    ai: {
      filteringModel: '',
      filteringPrompt: '',
      filteringScore: 10,
      greetingEnabled: false,
      greetingModel: '',
      greetingPrompt: '',
      models: [],
    },
    appearance: {
      hideHeader: false,
      changeIcon: false,
      dynamicTitle: false,
      blurCard: false,
      listSink: false,
      contentOffset: 25,
      leftChat: false,
      chatBoxWidth: 600,
      defaultShowChatBox: false,
    },
    data: {
      includeSensitiveExport: false,
    },
  }
}

const LEGACY_EXACT_KEYS = new Set([
  'local:FormDataPrese',
  'local:FormDataPreses',
  'local:appearance-conf',
  'sync:appearance-conf',
  'local:conf-model',
  'sync:conf-model',
  'local:conf-user',
  'local:pipeline-cache',
  'local:sameCompany',
  'local:sameHr',
])

const LEGACY_PREFIXES = ['local:web-geek-job-FormData']

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

type UnknownRecord = Record<string, unknown>

function asRecord(value: unknown): UnknownRecord | null {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => {
      const key = item.toLocaleLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function boundedNumber(value: unknown, min: number, max: number): number | null {
  const number = finiteNumber(value)
  return number != null && number >= min && number <= max ? number : null
}

function positiveNumber(value: unknown): number | null {
  const number = finiteNumber(value)
  return number != null && number > 0 ? number : null
}

function legacyToggle(value: unknown): boolean | null {
  const record = asRecord(value)
  return typeof record?.value === 'boolean' ? record.value : null
}

function hasStoredValues(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  const record = asRecord(value)
  return record != null && Object.values(record).some(hasStoredValues)
}

function finalMigrationStatus(
  report: Pick<LegacyMigrationReport, 'reviewItems'>,
): LegacyMigrationReport['status'] {
  return report.reviewItems.length > 0 ? 'review-required' : 'migrated'
}

function migrateLegacyForm(
  form: UnknownRecord,
  sourceKey: string,
  sourceKeys: string[],
  legacyDedupe: { company: unknown; hr: unknown },
): { settings: SettingsV2; report: LegacyMigrationReport } {
  const settings = createDefaultSettings()
  const migratedFields: string[] = []
  const reviewItems: LegacyMigrationReviewItem[] = []
  const migrated = (field: string): void => {
    if (!migratedFields.includes(field)) migratedFields.push(field)
  }
  const review = (field: string, label: string, reason: string): void => {
    if (!reviewItems.some((item) => item.field === field)) {
      reviewItems.push({ field, label, reason })
    }
  }
  const keyword = (sourceField: string, field: string, target: KeywordRule): void => {
    const source = asRecord(form[sourceField])
    if (!source) return
    target.enabled = source.enable === true
    target.mode = source.include === true ? 'include' : 'exclude'
    target.match = 'any'
    target.keywords = stringList(source.value)
    migrated(field)
  }

  keyword('jobTitle', 'filter.jobTitle', settings.filter.jobTitle)
  keyword('jobContent', 'filter.jobDescription', settings.filter.jobDescription)
  keyword('company', 'filter.company', settings.filter.company)
  keyword('jobAddress', 'filter.fullAddress', settings.filter.fullAddress)

  const companySize = asRecord(form.companySizeRange)
  if (companySize) {
    const range = Array.isArray(companySize.value) ? companySize.value : []
    const min = finiteNumber(range[0])
    const max = finiteNumber(range[1])
    if (min != null && max != null) {
      settings.filter.companySize = { enabled: companySize.enable === true, min, max }
      migrated('filter.companySize')
    } else if (companySize.enable === true) {
      review('filter.companySize', '旧公司规模', '区间数据不完整，未自动启用')
    }
  }

  const booleanMappings: Array<[string, string, (value: boolean) => void]> = [
    [
      'goldHunterFilter',
      'filter.excludeHeadhunter',
      (value) => (settings.filter.excludeHeadhunter = value),
    ],
    ['bossGoldMedalHr', 'filter.excludeGoldHr', (value) => (settings.filter.excludeGoldHr = value)],
    ['sameCompanyFilter', 'filter.sameCompany', (value) => (settings.filter.sameCompany = value)],
    ['sameHrFilter', 'filter.sameHr', (value) => (settings.filter.sameHr = value)],
    [
      'notification',
      'delivery.notifications',
      (value) => (settings.delivery.notifications = value),
    ],
    [
      'greetingVariable',
      'message.greetingVariables',
      (value) => (settings.message.greetingVariables = value),
    ],
  ]
  for (const [sourceField, field, assign] of booleanMappings) {
    const value = legacyToggle(form[sourceField])
    if (value == null) continue
    assign(value)
    migrated(field)
  }

  const activity = legacyToggle(form.activityFilter)
  if (activity != null) {
    settings.filter.maxInactiveDays = activity ? 7 : null
    migrated('filter.maxInactiveDays')
  }

  const deliveryLimit = boundedNumber(asRecord(form.deliveryLimit)?.value, 1, 150)
  if (deliveryLimit != null && Number.isInteger(deliveryLimit)) {
    settings.delivery.limit = deliveryLimit
    migrated('delivery.limit')
  } else if (asRecord(form.deliveryLimit)?.value != null) {
    review('delivery.limit', '旧投递上限', '数值不在 1 到 150 之间')
  }

  const numberMappings: Array<[string, string, number, number, (value: number) => void]> = [
    [
      'delayDeliveryStarts',
      'delivery.countdownSeconds',
      0,
      30,
      (value) => (settings.delivery.countdownSeconds = value),
    ],
    [
      'delayDeliveryInterval',
      'delivery.intervalSeconds',
      1,
      120,
      (value) => (settings.delivery.intervalSeconds = value),
    ],
    [
      'delayDeliveryPageNext',
      'delivery.pageWaitSeconds',
      5,
      300,
      (value) => (settings.delivery.pageWaitSeconds = value),
    ],
    [
      'delayMessageSending',
      'message.sendDelaySeconds',
      0,
      120,
      (value) => (settings.message.sendDelaySeconds = value),
    ],
  ]
  for (const [sourceField, field, min, max, assign] of numberMappings) {
    if (form[sourceField] == null) continue
    const value = boundedNumber(form[sourceField], min, max)
    if (value == null) {
      review(field, '旧操作延时', `数值不在 ${min} 到 ${max} 之间`)
      continue
    }
    assign(value)
    migrated(field)
  }

  const amap = asRecord(form.amap)
  if (amap) {
    settings.filter.mapEnabled = amap.enable === true
    settings.filter.map = {
      apiKey: typeof amap.key === 'string' ? amap.key : '',
      origin: typeof amap.origins === 'string' ? amap.origins : '',
      maxStraightKm: positiveNumber(amap.straightDistance),
      maxDrivingKm: positiveNumber(amap.drivingDistance),
      maxDrivingMinutes: positiveNumber(amap.drivingDuration),
      maxWalkingKm: positiveNumber(amap.walkingDistance),
      maxWalkingMinutes: positiveNumber(amap.walkingDuration),
    }
    migrated('filter.map')
  }

  const greeting = asRecord(form.customGreeting)
  if (greeting && typeof greeting.value === 'string') {
    settings.message.customGreetingEnabled = greeting.enable === true
    settings.message.customGreeting = greeting.value
    migrated('message.customGreeting')
  } else if (greeting?.enable === true || Array.isArray(greeting?.value)) {
    review(
      'message.customGreeting',
      '旧图片或多段招呼语',
      '新版只自动迁移纯文本字符串，原内容已保留在旧配置中',
    )
  }

  if (asRecord(form.salaryRange)?.enable === true) {
    review('filter.salary', '旧薪资区间', '新版改为期望起薪，需要手动确认')
  }
  if (asRecord(form.hrPosition)?.enable === true) {
    review('filter.recruiterTitle', '旧 HR 精确职位', '新版为字面子串规则，不自动改变匹配语义')
  }
  if (
    ['aiFiltering', 'aiGreeting', 'aiReply'].some((field) => asRecord(form[field])?.enable === true)
  ) {
    review('ai.filteringModel', '旧 AI 模型与提示词', '新版模型存储结构不同，需要重新确认凭据')
  }
  if (hasStoredValues(legacyDedupe.company)) {
    review('dedupe.company', '旧公司去重记录', '旧版实际保存的是岗位 ID，不写入新公司去重库')
  }
  if (hasStoredValues(legacyDedupe.hr)) {
    review('dedupe.hr', '旧 HR 去重记录', '旧版实际保存的是岗位 ID，不写入新 HR 去重库')
  }

  const report: LegacyMigrationReport = {
    version: 1,
    status: 'pending',
    sourceKey,
    sourceKeys,
    migratedFields,
    reviewItems,
    migratedAt: Date.now(),
  }
  return { settings, report }
}

async function prepareLegacyMigration(
  storage: SettingsStorage,
): Promise<{ settings: SettingsV2; report: LegacyMigrationReport } | null> {
  const availableKeys = storage.keys
    ? await storage.keys()
    : [...LEGACY_EXACT_KEYS, 'local:web-geek-job-FormData']
  const sourceKeys = availableKeys.filter(
    (key) => LEGACY_EXACT_KEYS.has(key) || LEGACY_PREFIXES.some((prefix) => key.startsWith(prefix)),
  )
  const preset = await storage.get<unknown>('local:FormDataPrese')
  const selectedKey =
    typeof preset === 'string' && preset && preset !== 'default'
      ? `local:web-geek-job-FormData-${preset}`
      : 'local:web-geek-job-FormData'
  const formKeys = [
    selectedKey,
    'local:web-geek-job-FormData',
    ...sourceKeys.filter((key) => LEGACY_PREFIXES.some((prefix) => key.startsWith(prefix))),
  ].filter((key, index, values) => values.indexOf(key) === index)

  for (const sourceKey of formKeys) {
    const form = asRecord(await storage.get(sourceKey))
    if (!form) continue
    return migrateLegacyForm(form, sourceKey, sourceKeys, {
      company: await storage.get('local:sameCompany'),
      hr: await storage.get('local:sameHr'),
    })
  }
  return null
}

export async function readLegacyMigrationReport(
  storage: SettingsStorage,
): Promise<LegacyMigrationReport | null> {
  const report = await storage.get<LegacyMigrationReport>(LEGACY_MIGRATION_REPORT_KEY)
  return report?.version === 1 ? report : null
}

export function createScreeningConfigurationDraft(
  settings: SettingsV2,
): ScreeningConfigurationDraft {
  return clone({
    filter: settings.filter,
    ai: {
      filteringModel: settings.ai.filteringModel,
      filteringPrompt: settings.ai.filteringPrompt,
      filteringScore: settings.ai.filteringScore,
    },
  })
}

export function mergeScreeningConfigurationDraft(
  settings: SettingsV2,
  draft: ScreeningConfigurationDraft,
): SettingsV2 {
  const next = clone(settings)
  next.filter = clone(draft.filter)
  Object.assign(next.ai, clone(draft.ai))
  return next
}

function mergeDefaults<T>(defaults: T, value: unknown): T {
  if (Array.isArray(defaults)) {
    return (Array.isArray(value) ? clone(value) : clone(defaults)) as T
  }
  if (defaults != null && typeof defaults === 'object') {
    const source =
      value != null && typeof value === 'object' ? (value as Record<string, unknown>) : {}
    const merged: Record<string, unknown> = {}
    for (const [key, defaultValue] of Object.entries(defaults as Record<string, unknown>)) {
      merged[key] = mergeDefaults(defaultValue, source[key])
    }
    return merged as T
  }
  return (value === undefined || value === null ? defaults : value) as T
}

export function normalizeSettings(value: unknown): SettingsV2 {
  if (!value || typeof value !== 'object' || (value as Partial<SettingsV2>).version !== 2) {
    throw new Error('不是有效的 BossHelper V2 配置')
  }
  const settings = mergeDefaults(createDefaultSettings(), value)
  const scopes = new Set<DirectionScope>(['job-title', 'skills', 'job-description'])
  settings.filter.direction.targetKeywords = settings.filter.direction.targetKeywords.filter(
    (item): item is string => typeof item === 'string',
  )
  settings.filter.direction.excludeKeywords = settings.filter.direction.excludeKeywords.filter(
    (item): item is string => typeof item === 'string',
  )
  settings.filter.direction.excludeScopes = settings.filter.direction.excludeScopes.filter(
    (item): item is DirectionScope => scopes.has(item as DirectionScope),
  )

  // Earlier 0.7 workbench builds accepted yuan values while labelling the fields as K.
  for (const boundary of ['min', 'max'] as const) {
    const salary = settings.filter.salary[boundary]
    if (salary != null && Number.isFinite(salary) && salary >= 1000) {
      settings.filter.salary[boundary] = salary / 1000
    }
  }

  return settings
}

export function redactSettingsForExport(settings: SettingsV2): SettingsV2 {
  const exported = clone(settings)
  if (!exported.data.includeSensitiveExport) {
    exported.filter.map.apiKey = ''
    exported.ai.models.forEach((model) => {
      model.apiKey = ''
    })
  }
  return exported
}

function validNumber(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max
}

export function validateOperationalSettingsIssues(settings: SettingsV2): ValidationIssue[] {
  const errors: ValidationIssue[] = []
  const add = (scope: ValidationScope, field: string, message: string): void => {
    errors.push({ scope, field, message })
  }
  const delivery = settings.delivery
  if (!Number.isInteger(delivery.limit) || !validNumber(delivery.limit, 1, 150)) {
    add('delivery', 'delivery.limit', '投递上限必须是 1 到 150 之间的整数')
  }
  if (
    !Number.isInteger(delivery.countdownSeconds) ||
    !validNumber(delivery.countdownSeconds, 0, 30)
  ) {
    add('delivery', 'delivery.countdownSeconds', '投递倒计时必须是 0 到 30 秒之间的整数')
  }
  if (!validNumber(delivery.intervalSeconds, 1, 120)) {
    add('delivery', 'delivery.intervalSeconds', '投递间隔必须在 1 到 120 秒之间')
  }
  if (!validNumber(delivery.pageWaitSeconds, 5, 300)) {
    add('delivery', 'delivery.pageWaitSeconds', '翻页等待必须在 5 到 300 秒之间')
  }
  if (
    !Number.isInteger(delivery.maxConsecutiveFailures) ||
    !validNumber(delivery.maxConsecutiveFailures, 1, 20)
  ) {
    add('delivery', 'delivery.maxConsecutiveFailures', '连续失败暂停阈值必须是 1 到 20 之间的整数')
  }
  if (!validNumber(settings.message.sendDelaySeconds, 0, 120)) {
    add('message', 'message.sendDelaySeconds', '招呼语延迟必须在 0 到 120 秒之间')
  }
  if (
    settings.message.customGreetingEnabled &&
    settings.message.customGreeting.trim().length === 0
  ) {
    add('message', 'message.customGreeting', '自定义招呼语已启用，但内容为空')
  }

  if (settings.filter.mapEnabled) {
    const map = settings.filter.map
    if (!map.apiKey.trim()) add('screening', 'filter.map.apiKey', '地图 API Key 不能为空')
    if (!map.origin.trim()) add('screening', 'filter.map.origin', '地图起点不能为空')
    const limits = [
      map.maxStraightKm,
      map.maxDrivingKm,
      map.maxDrivingMinutes,
      map.maxWalkingKm,
      map.maxWalkingMinutes,
    ]
    if (!limits.some((value) => value != null && Number.isFinite(value) && value > 0)) {
      add('screening', 'filter.map.limits', '地图筛选至少需要一个大于 0 的距离或时长上限')
    }
    if (limits.some((value) => value != null && (!Number.isFinite(value) || value <= 0))) {
      add('screening', 'filter.map.limits', '地图距离和时长上限必须大于 0')
    }
  }

  const validateModel = (
    id: string,
    purpose: string,
    scope: ValidationScope,
    field: string,
  ): void => {
    if (!id.trim()) {
      add(scope, field, `${purpose}不能为空`)
      return
    }
    const model = settings.ai.models.find((item) => item.id === id)
    if (!model) {
      add(scope, field, `${purpose}不存在`)
      return
    }
    if (!model.baseUrl.trim() || !model.model.trim() || !model.apiKey.trim()) {
      add(scope, field, `${purpose}配置不完整`)
    }
  }
  if (settings.filter.aiEnabled) {
    validateModel(settings.ai.filteringModel, 'AI 筛选模型', 'screening', 'ai.filteringModel')
  }
  if (settings.ai.greetingEnabled) {
    validateModel(settings.ai.greetingModel, 'AI 招呼语模型', 'message', 'ai.greetingModel')
    if (!settings.ai.greetingPrompt.trim()) {
      add('message', 'ai.greetingPrompt', 'AI 招呼语提示词不能为空')
    }
  }
  return errors
}

export function validateOperationalSettings(settings: SettingsV2): string[] {
  return validateOperationalSettingsIssues(settings).map((issue) => issue.message)
}

export type SettingsDataCategory = 'screening' | 'dedupe'

export async function clearSettingsData(
  storage: SettingsStorage,
  category: SettingsDataCategory,
): Promise<string[]> {
  const keys = storage.keys ? await storage.keys() : []
  const selected =
    category === 'screening'
      ? keys.filter(
          (key) =>
            key.startsWith('local:boss-helper:screening:v2:') ||
            key.startsWith('local:boss-helper:delivery-session:v2:') ||
            key.startsWith('local:boss-helper:screening:v3:') ||
            key.startsWith('local:boss-helper:delivery-session:v3:') ||
            key.startsWith('local:boss-helper:screening:v4:') ||
            key.startsWith('local:boss-helper:delivery-session:v4:'),
        )
      : keys.filter(
          (key) =>
            key === 'local:boss-helper:dedupe:company:v2' ||
            key === 'local:boss-helper:dedupe:hr:v2',
        )
  await Promise.all(selected.map((key) => storage.remove(key)))
  return selected
}

export async function initializeSettings(storage: SettingsStorage): Promise<SettingsV2> {
  const existing = await storage.get<Partial<SettingsV2>>(SETTINGS_V2_KEY)
  if (existing?.version === 2) {
    const settings = normalizeSettings(existing)
    await storage.set(SETTINGS_V2_KEY, settings)
    const report = await readLegacyMigrationReport(storage)
    if (report?.status === 'pending') {
      await storage.set(LEGACY_MIGRATION_REPORT_KEY, {
        ...report,
        status: finalMigrationStatus(report),
      })
    }
    return settings
  }

  const migration = await prepareLegacyMigration(storage)
  if (!migration) {
    const settings = createDefaultSettings()
    await storage.set(SETTINGS_V2_KEY, settings)
    return settings
  }

  await storage.set(LEGACY_MIGRATION_REPORT_KEY, migration.report)
  await storage.set(SETTINGS_V2_KEY, migration.settings)
  await storage.set(LEGACY_MIGRATION_REPORT_KEY, {
    ...migration.report,
    status: finalMigrationStatus(migration.report),
  })
  return migration.settings
}

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

export interface SaveState {
  status: SaveStatus
  revision: number
  persistedRevision: number
  error: string | null
}

export class SerialSettingsWriter<T> {
  state: SaveState = {
    status: 'idle',
    revision: 0,
    persistedRevision: 0,
    error: null,
  }

  private latestValue: T | undefined
  private timer: ReturnType<typeof setTimeout> | null = null
  private running: Promise<void> | null = null

  constructor(
    private readonly write: (value: T) => Promise<void>,
    private readonly onStateChange?: (state: SaveState) => void,
  ) {}

  schedule(value: T, debounceMs: number): void {
    this.state.revision += 1
    this.latestValue = clone(value)
    this.state.status = debounceMs > 0 ? 'pending' : 'saving'
    this.state.error = null
    this.notify()

    if (this.timer) clearTimeout(this.timer)
    this.timer = null

    if (debounceMs > 0) {
      this.timer = setTimeout(() => {
        this.timer = null
        void this.drain()
      }, debounceMs)
      return
    }
    void this.drain()
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    await this.drain()
  }

  private drain(): Promise<void> {
    if (this.running) return this.running
    this.running = this.run().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async run(): Promise<void> {
    while (this.latestValue !== undefined && this.state.persistedRevision < this.state.revision) {
      const revision = this.state.revision
      const value = clone(this.latestValue)
      this.state.status = 'saving'
      this.notify()
      try {
        await this.write(value)
        this.state.persistedRevision = revision
        this.state.status =
          this.state.persistedRevision === this.state.revision ? 'saved' : 'saving'
        this.state.error = null
        this.notify()
      } catch (error) {
        this.state.status = 'error'
        this.state.error = error instanceof Error ? error.message : String(error)
        this.notify()
        return
      }
    }
  }

  private notify(): void {
    this.onStateChange?.({ ...this.state })
  }
}
