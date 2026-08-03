export type FilterResult = 'pass' | 'exclude' | 'review' | 'error'
export type ReviewResolution = 'pass' | 'exclude'
export type FilterRuleId =
  | 'job-direction'
  | 'job-title'
  | 'company'
  | 'salary'
  | 'company-size'
  | 'experience'
  | 'education'
  | 'industry'
  | 'financing-stage'
  | 'skills'
  | 'benefits'
  | 'recruiter-online'
  | 'headhunter'
  | 'contacted'
  | 'same-company'
  | 'same-hr'
  | 'job-description'
  | 'full-address'
  | 'recruiter-title'
  | 'activity'
  | 'gold-hr'
  | 'map'
  | 'ai'
  | 'job-detail'

export interface FilterRuleDefinition {
  label: string
  field: string
  category: 'job' | 'company' | 'recruiter' | 'details' | 'map' | 'ai' | 'source'
}

export const FILTER_RULES = {
  'job-direction': { label: '岗位方向', field: 'filter.direction', category: 'job' },
  'job-title': { label: '岗位名', field: 'filter.jobTitle', category: 'job' },
  company: { label: '公司名', field: 'filter.company', category: 'company' },
  salary: { label: '薪资', field: 'filter.salary', category: 'job' },
  'company-size': { label: '公司规模', field: 'filter.companySize', category: 'company' },
  experience: { label: '经验', field: 'filter.experience', category: 'job' },
  education: { label: '学历', field: 'filter.education', category: 'job' },
  industry: { label: '行业', field: 'filter.industry', category: 'company' },
  'financing-stage': {
    label: '融资阶段',
    field: 'filter.financingStage',
    category: 'company',
  },
  skills: { label: '技能', field: 'filter.skills', category: 'job' },
  benefits: { label: '福利', field: 'filter.benefits', category: 'job' },
  'recruiter-online': {
    label: '招聘者在线状态',
    field: 'filter.recruiterOnlineOnly',
    category: 'recruiter',
  },
  headhunter: { label: '猎头', field: 'filter.excludeHeadhunter', category: 'recruiter' },
  contacted: { label: '已沟通', field: 'filter.excludeContacted', category: 'job' },
  'same-company': { label: '相同公司', field: 'filter.sameCompany', category: 'company' },
  'same-hr': { label: '相同 HR', field: 'filter.sameHr', category: 'recruiter' },
  'job-description': {
    label: '岗位详情',
    field: 'filter.jobDescription',
    category: 'details',
  },
  'full-address': { label: '完整地址', field: 'filter.fullAddress', category: 'details' },
  'recruiter-title': {
    label: '招聘者职位',
    field: 'filter.recruiterTitle',
    category: 'recruiter',
  },
  activity: { label: '活跃度', field: 'filter.maxInactiveDays', category: 'recruiter' },
  'gold-hr': { label: '金牌 HR', field: 'filter.excludeGoldHr', category: 'recruiter' },
  map: { label: '地图', field: 'filter.map', category: 'map' },
  ai: { label: 'AI', field: 'filter.aiEnabled', category: 'ai' },
  'job-detail': { label: '岗位详情加载', field: 'source.jobDetails', category: 'source' },
} as const satisfies Record<FilterRuleId, FilterRuleDefinition>

export interface PrimaryFilterReason {
  ruleId: FilterRuleId
  ruleName: string
  result: 'exclude' | 'review'
  count: number
}

export interface FilterDecision {
  jobKey: string
  ruleId: FilterRuleId
  ruleName: string
  result: FilterResult
  reason: string
  actualValue?: string
  expectedValue?: string
  decidedAt: number
}

export interface KeywordRule {
  enabled: boolean
  mode: 'include' | 'exclude'
  match: 'any' | 'all'
  keywords: string[]
}

import type {
  ChoiceRule,
  DirectionRuleSettings,
  DirectionScope,
  RangeRule,
  SettingsV2,
} from './settings'
import type { ValidationIssue } from './validation'

export interface NormalizedSalaryRange {
  min: number | null
  max: number | null
  unit: 'monthly-k'
  source: string
}

export interface ScreeningJob {
  key: string
  jobId: string
  brandId: string
  bossId: string
  contact: boolean
  jobName: string
  companyName: string
  salary: string
  companySize: string
  experience: string
  education: string
  industry: string
  financingStage: string
  skills: string[]
  benefits: string[]
  recruiterOnline: boolean
  recruiterTitle: string
  isHeadhunter: boolean
  coordinates?: [number, number]
}

export interface ScreeningJobDetails {
  jobDescription: string
  fullAddress: string
  recruiterTitle: string
  activeTime?: number
  isGoldHr: boolean
}

export interface ScreeningSnapshot {
  accountId: string
  configRevision: number
  configFingerprint: string
  jobFingerprint: string
  stage: 'basic' | 'advanced'
  createdAt: number
  decisions: Record<string, FilterDecision[]>
  results: Record<string, FilterResult>
  statistics: Record<FilterResult, number>
  configurationErrors: FilterDecision[]
  reviewOverrides: Record<string, ReviewResolution>
  deliverySelections: Record<string, boolean>
  primaryReasons: PrimaryFilterReason[]
}

export interface BasicScreeningContext {
  deliveredBrandIds?: ReadonlySet<string>
  deliveredBossIds?: ReadonlySet<string>
}

export interface AdvancedScreeningOptions {
  loadDetails(job: ScreeningJob): Promise<ScreeningJobDetails>
  evaluateMap?: (
    job: ScreeningJob,
    details: ScreeningJobDetails,
  ) => Promise<{ pass: boolean; reason?: string }>
  evaluateAi?: (
    job: ScreeningJob,
    details: ScreeningJobDetails,
  ) => Promise<{ pass: boolean; reason?: string }>
  onProgress?: (progress: ScreeningProgress) => void
  shouldCancel?: () => boolean
}

export interface ScreeningProgress {
  stage: 'basic' | 'details'
  total: number
  completed: number
  currentJobKey?: string
  currentJobName?: string
  cancelling: boolean
}

export class ScreeningCancelledError extends Error {
  constructor() {
    super('已取消剩余筛选')
    this.name = 'ScreeningCancelledError'
  }
}

export class ScreeningSourceBlockedError extends Error {
  constructor(message = '岗位详情读取受到限制，已停止剩余筛选') {
    super(message)
    this.name = 'ScreeningSourceBlockedError'
  }
}

function decision(
  ruleId: FilterRuleId,
  result: FilterResult,
  reason: string,
  evidence: Pick<FilterDecision, 'actualValue' | 'expectedValue'> = {},
): FilterDecision {
  return {
    jobKey: '',
    ruleId,
    ruleName: FILTER_RULES[ruleId].label,
    result,
    reason,
    ...evidence,
    decidedAt: Date.now(),
  }
}

function forJob(value: FilterDecision, jobKey: string): FilterDecision {
  return { ...value, jobKey }
}

export function evaluateKeywordRule(
  ruleId: FilterRuleId,
  rule: KeywordRule,
  values: readonly unknown[],
): FilterDecision {
  const ruleName = FILTER_RULES[ruleId].label
  if (!rule.enabled) {
    return decision(ruleId, 'pass', `${ruleName}未启用`)
  }

  const keywords = rule.keywords
    .map((value) => (typeof value === 'string' ? value.trim().toLocaleLowerCase() : ''))
    .filter(Boolean)
  if (keywords.length === 0) {
    return decision(ruleId, 'error', `${ruleName}已启用，但关键词为空`)
  }

  const actualValues = values
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean)
  const evidence = {
    actualValue: actualValues.join('、') || '空值',
    expectedValue: `${rule.mode === 'include' ? '包含' : '排除'}${
      rule.match === 'all' ? '全部' : '任一'
    }关键词：${rule.keywords
      .map((value) => (typeof value === 'string' ? value.trim() : ''))
      .filter(Boolean)
      .join('、')}`,
  }
  if (actualValues.length === 0) {
    return decision(ruleId, 'review', `${ruleName}字段缺失`, evidence)
  }

  const text = actualValues.join('\n').toLocaleLowerCase()
  const matches = keywords.map((keyword) => text.includes(keyword))
  const matched = rule.match === 'all' ? matches.every(Boolean) : matches.some(Boolean)
  const excluded = rule.mode === 'include' ? !matched : matched

  if (excluded) {
    const expectation = rule.mode === 'include' ? '未满足包含条件' : '命中排除条件'
    return decision(ruleId, 'exclude', `${ruleName}${expectation}`, evidence)
  }

  return decision(ruleId, 'pass', `${ruleName}通过`, evidence)
}

function normalizedKeywords(values: string[]): string[] {
  return values.map((value) => value.trim().toLocaleLowerCase()).filter(Boolean)
}

const directionScopeLabels: Record<DirectionScope, string> = {
  'job-title': '岗位标题',
  skills: '技能标签',
  'job-description': '岗位详情',
}

export function directionRequiresJobDetails(rule: DirectionRuleSettings): boolean {
  return (
    rule.enabled &&
    normalizedKeywords(rule.excludeKeywords).length > 0 &&
    rule.excludeScopes.includes('job-description')
  )
}

export function evaluateDirectionRule(
  rule: DirectionRuleSettings,
  job: ScreeningJob,
  details?: Pick<ScreeningJobDetails, 'jobDescription'>,
): FilterDecision {
  const ruleId: FilterRuleId = 'job-direction'
  if (!rule.enabled) {
    return forJob(decision(ruleId, 'pass', '岗位方向未启用'), job.key)
  }

  const targets = normalizedKeywords(rule.targetKeywords)
  const excludes = normalizedKeywords(rule.excludeKeywords)
  const title = job.jobName.trim()
  const expectedParts = [
    `岗位标题命中任一目标词：${
      rule.targetKeywords
        .map((value) => value.trim())
        .filter(Boolean)
        .join('、') || '未配置'
    }`,
  ]
  if (excludes.length > 0) {
    expectedParts.push(
      `${rule.excludeScopes.map((scope) => directionScopeLabels[scope]).join('、') || '未选择范围'}不得命中排除词：${rule.excludeKeywords
        .map((value) => value.trim())
        .filter(Boolean)
        .join('、')}`,
    )
  }
  const evidence = {
    actualValue: `标题：${title || '空值'}`,
    expectedValue: expectedParts.join('；'),
  }

  if (targets.length === 0) {
    return forJob(decision(ruleId, 'error', '岗位方向已启用，但目标词为空', evidence), job.key)
  }
  if (!title) {
    return forJob(decision(ruleId, 'review', '岗位标题缺失，无法确认岗位方向', evidence), job.key)
  }

  const normalizedTitle = title.toLocaleLowerCase()
  const matchedTargetIndex = targets.findIndex((keyword) => normalizedTitle.includes(keyword))
  if (matchedTargetIndex < 0) {
    return forJob(decision(ruleId, 'exclude', '岗位标题未命中任何目标词', evidence), job.key)
  }

  const scopedValues: Array<{ scope: DirectionScope; text: string }> = []
  if (rule.excludeScopes.includes('job-title')) {
    scopedValues.push({ scope: 'job-title', text: title })
  }
  if (rule.excludeScopes.includes('skills')) {
    scopedValues.push({ scope: 'skills', text: job.skills.join('、') })
  }
  if (rule.excludeScopes.includes('job-description') && details) {
    if (!details.jobDescription.trim()) {
      return forJob(
        decision(ruleId, 'review', '岗位详情缺失，无法检查方向排除词', evidence),
        job.key,
      )
    }
    scopedValues.push({ scope: 'job-description', text: details.jobDescription })
  }

  for (const value of scopedValues) {
    const normalized = value.text.toLocaleLowerCase()
    const matchedExcludeIndex = excludes.findIndex((keyword) => normalized.includes(keyword))
    if (matchedExcludeIndex >= 0) {
      const matched = rule.excludeKeywords.map((keyword) => keyword.trim()).filter(Boolean)[
        matchedExcludeIndex
      ]
      return forJob(
        decision(ruleId, 'exclude', `${directionScopeLabels[value.scope]}命中排除词“${matched}”`, {
          ...evidence,
          actualValue: `${directionScopeLabels[value.scope]}：${value.text || '空值'}`,
        }),
        job.key,
      )
    }
  }

  const matchedTarget = rule.targetKeywords.map((keyword) => keyword.trim()).filter(Boolean)[
    matchedTargetIndex
  ]
  const awaitingDetails = directionRequiresJobDetails(rule) && details == null
  return forJob(
    decision(
      ruleId,
      'pass',
      awaitingDetails
        ? `岗位标题已命中目标词“${matchedTarget}”，待检查岗位详情排除词`
        : `岗位方向通过，标题命中“${matchedTarget}”且未命中排除词`,
      evidence,
    ),
    job.key,
  )
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value != null && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

function fingerprint(value: unknown): string {
  const text = stableStringify(value)
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function screeningConfigurationFingerprint(settings: SettingsV2): string {
  const selectedModel = settings.filter.aiEnabled
    ? (settings.ai.models.find((model) => model.id === settings.ai.filteringModel) ?? null)
    : null
  return fingerprint({
    filter: settings.filter,
    ai: settings.filter.aiEnabled
      ? {
          filteringModel: settings.ai.filteringModel,
          filteringPrompt: settings.ai.filteringPrompt,
          filteringScore: settings.ai.filteringScore,
          selectedModel,
        }
      : null,
  })
}

function jobFingerprint(jobs: ScreeningJob[]): string {
  return fingerprint(jobs)
}

function emptyKeywordError(ruleId: FilterRuleId, rule: KeywordRule): FilterDecision | null {
  if (!rule.enabled || rule.keywords.some((value) => value.trim())) return null
  const ruleName = FILTER_RULES[ruleId].label
  return decision(ruleId, 'error', `${ruleName}已启用，但关键词为空`)
}

function directionConfigurationError(rule: DirectionRuleSettings): FilterDecision | null {
  if (!rule.enabled) return null
  if (!rule.targetKeywords.some((value) => value.trim())) {
    return decision('job-direction', 'error', '岗位方向已启用，但目标词为空')
  }
  if (rule.excludeKeywords.some((value) => value.trim()) && rule.excludeScopes.length === 0) {
    return decision('job-direction', 'error', '岗位方向已配置排除词，但未选择检查范围')
  }
  return null
}

function emptyChoiceError(ruleId: FilterRuleId, rule: ChoiceRule): FilterDecision | null {
  if (!rule.enabled || rule.values.some((value) => value.trim())) return null
  const ruleName = FILTER_RULES[ruleId].label
  return decision(ruleId, 'error', `${ruleName}已启用，但选项为空`)
}

function rangeConfigurationError(ruleId: FilterRuleId, rule: RangeRule): FilterDecision | null {
  if (!rule.enabled) return null
  const ruleName = FILTER_RULES[ruleId].label
  if (rule.min == null && rule.max == null) {
    return decision(ruleId, 'error', `${ruleName}已启用，但范围为空`)
  }
  if (rule.min != null && rule.max != null && rule.min > rule.max) {
    return decision(ruleId, 'error', `${ruleName}最小值不能大于最大值`)
  }
  return null
}

function salaryConfigurationError(rule: RangeRule): FilterDecision | null {
  if (!rule.enabled) return null
  if (rule.min == null || !Number.isFinite(rule.min) || rule.min < 0) {
    return decision('salary', 'error', '请填写有效的期望起薪')
  }
  return null
}

function validateBasicSettings(settings: SettingsV2): FilterDecision[] {
  const filter = settings.filter
  return [
    directionConfigurationError(filter.direction),
    emptyKeywordError('job-title', filter.jobTitle),
    emptyKeywordError('company', filter.company),
    salaryConfigurationError(filter.salary),
    rangeConfigurationError('company-size', filter.companySize),
    emptyChoiceError('experience', filter.experience),
    emptyChoiceError('education', filter.education),
    emptyKeywordError('industry', filter.industry),
    emptyChoiceError('financing-stage', filter.financingStage),
    emptyKeywordError('skills', filter.skills),
    emptyKeywordError('benefits', filter.benefits),
  ].filter((value): value is FilterDecision => value != null)
}

function validateAdvancedSettings(settings: SettingsV2): FilterDecision[] {
  const filter = settings.filter
  return [
    emptyKeywordError('job-description', filter.jobDescription),
    emptyKeywordError('full-address', filter.fullAddress),
    emptyKeywordError('recruiter-title', filter.recruiterTitle),
  ].filter((value): value is FilterDecision => value != null)
}

export function validateFilterSettings(settings: SettingsV2): FilterDecision[] {
  return [...validateBasicSettings(settings), ...validateAdvancedSettings(settings)]
}

export function validateFilterSettingsIssues(settings: SettingsV2): ValidationIssue[] {
  return validateFilterSettings(settings).map((item) => ({
    scope: 'screening',
    field: FILTER_RULES[item.ruleId].field,
    ruleId: item.ruleId,
    message: item.reason,
  }))
}

export function enabledFilterRuleIds(settings: SettingsV2): FilterRuleId[] {
  const filter = settings.filter
  const states: Array<[FilterRuleId, boolean]> = [
    ['job-direction', filter.direction.enabled],
    ['job-title', filter.jobTitle.enabled],
    ['company', filter.company.enabled],
    ['salary', filter.salary.enabled],
    ['company-size', filter.companySize.enabled],
    ['experience', filter.experience.enabled],
    ['education', filter.education.enabled],
    ['industry', filter.industry.enabled],
    ['financing-stage', filter.financingStage.enabled],
    ['skills', filter.skills.enabled],
    ['benefits', filter.benefits.enabled],
    ['recruiter-online', filter.recruiterOnlineOnly],
    ['headhunter', filter.excludeHeadhunter],
    ['contacted', filter.excludeContacted],
    ['same-company', filter.sameCompany],
    ['same-hr', filter.sameHr],
    ['job-description', filter.jobDescription.enabled],
    ['full-address', filter.fullAddress.enabled],
    ['recruiter-title', filter.recruiterTitle.enabled],
    ['activity', filter.maxInactiveDays != null],
    ['gold-hr', filter.excludeGoldHr],
    ['map', filter.mapEnabled],
    ['ai', filter.aiEnabled],
  ]
  return states.filter(([, enabled]) => enabled).map(([ruleId]) => ruleId)
}

export function parseSalaryRange(text: string): NormalizedSalaryRange | null {
  const match = text
    .trim()
    .match(
      /^(\d+(?:\.\d+)?)\s*(K|千|万|元\s*\/\s*月|元\s*\/\s*天|元\s*\/\s*时)?(?:\s*(?:-|–|—|~|至)\s*(\d+(?:\.\d+)?)\s*(K|千|万|元\s*\/\s*月|元\s*\/\s*天|元\s*\/\s*时)?)?(?:\s*\/\s*月)?\s*(以上|以下|起|\+)?(?:\s*[·x×*]?\s*(\d+(?:\.\d+)?)\s*薪)?$/i,
    )
  if (!match) return null

  const first = Number(match[1])
  const second = match[3] == null ? null : Number(match[3])
  if (!Number.isFinite(first) || (second != null && !Number.isFinite(second))) return null
  const firstUnit = match[2] || match[4]
  const secondUnit = match[4] || match[2]
  if (!firstUnit || (second != null && !secondUnit)) return null

  const multiplier = (unit: string): number => {
    switch (unit.toLowerCase().replaceAll(' ', '')) {
      case '万':
        return 10
      case '元/月':
        return 1 / 1000
      case '元/天':
        return 21.75 / 1000
      case '元/时':
        return 174 / 1000
      default:
        return 1
    }
  }
  const normalize = (value: number, unit: string): number =>
    Math.round(value * multiplier(unit) * 1000) / 1000
  const lower = normalize(first, firstUnit)
  const upper = normalize(second ?? first, secondUnit ?? firstUnit)
  if (second != null && lower > upper) return null

  const boundary = match[5]
  if (second != null && boundary) return null
  if (boundary === '以上' || boundary === '起' || boundary === '+') {
    return { min: lower, max: null, unit: 'monthly-k', source: text }
  }
  if (boundary === '以下') return { min: null, max: upper, unit: 'monthly-k', source: text }
  return { min: lower, max: upper, unit: 'monthly-k', source: text }
}

function parseRange(text: string, salary: boolean): [number, number] | null {
  if (salary) {
    const parsed = parseSalaryRange(text)
    if (!parsed) return null
    return [parsed.min ?? Number.NEGATIVE_INFINITY, parsed.max ?? Number.POSITIVE_INFINITY]
  }
  const match = text.match(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/)
  if (!match) return null
  let min = Number(match[1])
  let max = Number(match[2] ?? match[1])
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  return min <= max ? [min, max] : [max, min]
}

function evaluateRange(
  jobKey: string,
  ruleId: FilterRuleId,
  rule: RangeRule,
  text: string,
  salary: boolean,
): FilterDecision {
  const ruleName = FILTER_RULES[ruleId].label
  if (!rule.enabled) return forJob(decision(ruleId, 'pass', `${ruleName}未启用`), jobKey)
  const unit = salary ? 'K' : '人'
  const evidence = {
    actualValue: text.trim() || '空值',
    expectedValue: salary
      ? `岗位最高薪资达到 ${rule.min == null ? '未设置' : `${rule.min}${unit}`}`
      : `${rule.min == null ? '不限' : `${rule.min}${unit}`} - ${
          rule.max == null ? '不限' : `${rule.max}${unit}`
        }`,
  }
  if (salary) {
    const parsed = parseSalaryRange(text)
    if (!parsed) {
      return forJob(
        decision(ruleId, 'review', `${ruleName}无法解析: ${text || '空值'}`, evidence),
        jobKey,
      )
    }
    if (rule.min == null) {
      return forJob(decision(ruleId, 'error', '期望起薪未设置', evidence), jobKey)
    }

    if (parsed.max == null) {
      if (parsed.min != null && parsed.min >= rule.min) {
        return forJob(
          decision(
            ruleId,
            'pass',
            `岗位最低薪资 ${parsed.min}K 已达到期望起薪 ${rule.min}K`,
            evidence,
          ),
          jobKey,
        )
      }
      return forJob(
        decision(ruleId, 'review', '岗位未提供最高薪资，无法确认是否达到期望起薪', evidence),
        jobKey,
      )
    }

    const matchesRange = parsed.max >= rule.min
    return forJob(
      decision(
        ruleId,
        matchesRange ? 'pass' : 'exclude',
        matchesRange
          ? `岗位最高薪资 ${parsed.max}K 达到期望起薪 ${rule.min}K`
          : `岗位最高薪资 ${parsed.max}K 低于期望起薪 ${rule.min}K`,
        evidence,
      ),
      jobKey,
    )
  }

  const parsed = parseRange(text, false)
  if (!parsed) {
    return forJob(
      decision(ruleId, 'review', `${ruleName}无法解析: ${text || '空值'}`, evidence),
      jobKey,
    )
  }
  const min = rule.min ?? Number.NEGATIVE_INFINITY
  const max = rule.max ?? Number.POSITIVE_INFINITY
  const matchesRange = Math.max(parsed[0], min) <= Math.min(parsed[1], max)
  return forJob(
    decision(
      ruleId,
      matchesRange ? 'pass' : 'exclude',
      matchesRange ? `${ruleName}通过` : `${ruleName}${text}与设定范围无交集`,
      evidence,
    ),
    jobKey,
  )
}

function evaluateChoice(
  jobKey: string,
  ruleId: FilterRuleId,
  rule: ChoiceRule,
  value: string,
): FilterDecision {
  const ruleName = FILTER_RULES[ruleId].label
  if (!rule.enabled) return forJob(decision(ruleId, 'pass', `${ruleName}未启用`), jobKey)
  const evidence = {
    actualValue: value.trim() || '空值',
    expectedValue: `${rule.mode === 'include' ? '包含' : '排除'}选项：${rule.values
      .map((item) => item.trim())
      .filter(Boolean)
      .join('、')}`,
  }
  if (!value.trim()) {
    return forJob(decision(ruleId, 'review', `${ruleName}字段缺失`, evidence), jobKey)
  }

  const normalized = value.trim().toLocaleLowerCase()
  const matched = rule.values.some((item) => item.trim().toLocaleLowerCase() === normalized)
  const excluded = rule.mode === 'include' ? !matched : matched
  return forJob(
    decision(
      ruleId,
      excluded ? 'exclude' : 'pass',
      excluded ? `${ruleName}${value || '空值'}不符合条件` : `${ruleName}通过`,
      evidence,
    ),
    jobKey,
  )
}

function createSnapshot(
  accountId: string,
  settings: SettingsV2,
  jobs: ScreeningJob[],
  stage: ScreeningSnapshot['stage'],
  configurationErrors: FilterDecision[],
): ScreeningSnapshot {
  return {
    accountId,
    configRevision: settings.revision,
    configFingerprint: screeningConfigurationFingerprint(settings),
    jobFingerprint: jobFingerprint(jobs),
    stage,
    createdAt: Date.now(),
    decisions: {},
    results: {},
    statistics: { pass: 0, exclude: 0, review: 0, error: 0 },
    configurationErrors,
    reviewOverrides: {},
    deliverySelections: {},
    primaryReasons: [],
  }
}

function setResult(snapshot: ScreeningSnapshot, jobKey: string, decisions: FilterDecision[]): void {
  const result =
    decisions.find((item) => item.result === 'error')?.result ??
    decisions.find((item) => item.result === 'exclude')?.result ??
    decisions.find((item) => item.result === 'review')?.result ??
    'pass'
  snapshot.decisions[jobKey] = decisions
  snapshot.results[jobKey] = result
  snapshot.statistics[result] += 1

  if (result === 'exclude' || result === 'review') {
    const primary = decisions.find((item) => item.result === result)
    if (primary) {
      const existing = snapshot.primaryReasons.find(
        (item) => item.ruleId === primary.ruleId && item.result === result,
      )
      if (existing) {
        existing.count += 1
      } else {
        snapshot.primaryReasons.push({
          ruleId: primary.ruleId,
          ruleName: primary.ruleName,
          result,
          count: 1,
        })
      }
    }
  }
}

export function effectiveFilterResult(
  snapshot: ScreeningSnapshot,
  jobKey: string,
): FilterResult | undefined {
  const result = snapshot.results[jobKey]
  if (result !== 'review') return result
  return snapshot.reviewOverrides[jobKey] ?? result
}

function selectionState(snapshot: ScreeningSnapshot): Record<string, boolean> {
  snapshot.deliverySelections ??= {}
  return snapshot.deliverySelections
}

export function isDeliverySelected(snapshot: ScreeningSnapshot, jobKey: string): boolean {
  return (
    effectiveFilterResult(snapshot, jobKey) === 'pass' &&
    snapshot.deliverySelections?.[jobKey] !== false
  )
}

export function selectedDeliveryJobKeys(snapshot: ScreeningSnapshot): string[] {
  return Object.keys(snapshot.results).filter((jobKey) => isDeliverySelected(snapshot, jobKey))
}

export function setDeliverySelected(
  snapshot: ScreeningSnapshot,
  jobKey: string,
  selected: boolean,
): void {
  if (effectiveFilterResult(snapshot, jobKey) !== 'pass') {
    throw new Error('只有当前明确合格或人工放行的岗位可以加入投递队列')
  }
  const selections = selectionState(snapshot)
  if (selected) delete selections[jobKey]
  else selections[jobKey] = false
}

export function effectiveScreeningStatistics(
  snapshot: ScreeningSnapshot,
): Record<FilterResult, number> {
  const statistics: Record<FilterResult, number> = {
    pass: 0,
    exclude: 0,
    review: 0,
    error: snapshot.configurationErrors.length,
  }
  for (const jobKey of Object.keys(snapshot.results)) {
    const result = effectiveFilterResult(snapshot, jobKey)
    if (result) statistics[result] += 1
  }
  return statistics
}

export function resolveReview(
  snapshot: ScreeningSnapshot,
  jobKey: string,
  resolution: ReviewResolution,
): void {
  if (snapshot.results[jobKey] !== 'review') {
    throw new Error('只有待复核岗位可以人工决定')
  }
  snapshot.reviewOverrides[jobKey] = resolution
}

export function clearReviewResolution(snapshot: ScreeningSnapshot, jobKey: string): void {
  delete snapshot.reviewOverrides[jobKey]
}

export function unresolvedReviewJobKeys(snapshot: ScreeningSnapshot): string[] {
  return Object.entries(snapshot.results)
    .filter(([jobKey, result]) => result === 'review' && !snapshot.reviewOverrides[jobKey])
    .map(([jobKey]) => jobKey)
}

export function screenBasicJobs(
  accountId: string,
  settings: SettingsV2,
  jobs: ScreeningJob[],
  context: BasicScreeningContext = {},
): ScreeningSnapshot {
  const errors = validateBasicSettings(settings)
  const snapshot = createSnapshot(accountId, settings, jobs, 'basic', errors)

  if (errors.length > 0) {
    snapshot.statistics.error = errors.length
    return snapshot
  }

  for (const job of jobs) {
    const checks: Array<() => FilterDecision> = [
      () => evaluateDirectionRule(settings.filter.direction, job),
      () =>
        forJob(evaluateKeywordRule('job-title', settings.filter.jobTitle, [job.jobName]), job.key),
      () =>
        forJob(evaluateKeywordRule('company', settings.filter.company, [job.companyName]), job.key),
      () => evaluateRange(job.key, 'salary', settings.filter.salary, job.salary, true),
      () =>
        evaluateRange(job.key, 'company-size', settings.filter.companySize, job.companySize, false),
      () => evaluateChoice(job.key, 'experience', settings.filter.experience, job.experience),
      () => evaluateChoice(job.key, 'education', settings.filter.education, job.education),
      () =>
        forJob(evaluateKeywordRule('industry', settings.filter.industry, [job.industry]), job.key),
      () =>
        evaluateChoice(
          job.key,
          'financing-stage',
          settings.filter.financingStage,
          job.financingStage,
        ),
      () => forJob(evaluateKeywordRule('skills', settings.filter.skills, job.skills), job.key),
      () =>
        forJob(evaluateKeywordRule('benefits', settings.filter.benefits, job.benefits), job.key),
      () =>
        forJob(
          decision(
            'recruiter-online',
            settings.filter.recruiterOnlineOnly && !job.recruiterOnline ? 'exclude' : 'pass',
            settings.filter.recruiterOnlineOnly && !job.recruiterOnline
              ? '招聘者当前不在线'
              : '招聘者在线状态通过',
            {
              actualValue: job.recruiterOnline ? '在线' : '离线',
              expectedValue: '在线',
            },
          ),
          job.key,
        ),
      () =>
        forJob(
          decision(
            'headhunter',
            settings.filter.excludeHeadhunter && job.isHeadhunter ? 'exclude' : 'pass',
            settings.filter.excludeHeadhunter && job.isHeadhunter ? '招聘者为猎头' : '猎头规则通过',
            {
              actualValue: job.isHeadhunter ? '猎头' : '非猎头',
              expectedValue: '非猎头',
            },
          ),
          job.key,
        ),
      () =>
        forJob(
          decision(
            'contacted',
            settings.filter.excludeContacted && job.contact ? 'exclude' : 'pass',
            settings.filter.excludeContacted && job.contact ? '该岗位已沟通' : '沟通状态通过',
            {
              actualValue: job.contact ? '已沟通' : '未沟通',
              expectedValue: '未沟通',
            },
          ),
          job.key,
        ),
      () =>
        forJob(
          decision(
            'same-company',
            settings.filter.sameCompany && context.deliveredBrandIds?.has(job.brandId)
              ? 'exclude'
              : 'pass',
            settings.filter.sameCompany && context.deliveredBrandIds?.has(job.brandId)
              ? '相同公司已投递'
              : '相同公司规则通过',
            {
              actualValue: job.companyName,
              expectedValue: '未投递过该公司',
            },
          ),
          job.key,
        ),
      () =>
        forJob(
          decision(
            'same-hr',
            settings.filter.sameHr && context.deliveredBossIds?.has(job.bossId)
              ? 'exclude'
              : 'pass',
            settings.filter.sameHr && context.deliveredBossIds?.has(job.bossId)
              ? '相同HR已投递'
              : '相同HR规则通过',
            {
              actualValue: job.recruiterTitle || job.bossId,
              expectedValue: '未投递过该 HR',
            },
          ),
          job.key,
        ),
    ]

    const decisions: FilterDecision[] = []
    for (const check of checks) {
      const result = check()
      decisions.push(result)
      if (result.result === 'exclude' || result.result === 'error') break
    }
    setResult(snapshot, job.key, decisions)
  }
  return snapshot
}

function hasAdvancedRules(settings: SettingsV2): boolean {
  const filter = settings.filter
  return (
    directionRequiresJobDetails(filter.direction) ||
    filter.jobDescription.enabled ||
    filter.fullAddress.enabled ||
    filter.recruiterTitle.enabled ||
    filter.maxInactiveDays != null ||
    filter.excludeGoldHr ||
    filter.mapEnabled ||
    filter.aiEnabled
  )
}

export async function screenAdvancedJobs(
  basic: ScreeningSnapshot,
  settings: SettingsV2,
  jobs: ScreeningJob[],
  options: AdvancedScreeningOptions,
): Promise<ScreeningSnapshot> {
  const errors = [...basic.configurationErrors, ...validateAdvancedSettings(settings)]
  const snapshot = createSnapshot(basic.accountId, settings, jobs, 'advanced', errors)

  if (errors.length > 0) {
    snapshot.statistics.error = errors.length
    return snapshot
  }

  let completed = 0
  const report = (job?: ScreeningJob): void => {
    options.onProgress?.({
      stage: 'details',
      total: jobs.length,
      completed,
      currentJobKey: job?.key,
      currentJobName: job?.jobName,
      cancelling: false,
    })
  }
  const assertNotCancelled = (): void => {
    if (options.shouldCancel?.()) throw new ScreeningCancelledError()
  }
  const complete = (): void => {
    completed += 1
    report()
  }

  report()
  for (const job of jobs) {
    assertNotCancelled()
    report(job)
    const existing = basic.decisions[job.key] ?? []
    if (basic.results[job.key] === 'exclude' || basic.results[job.key] === 'error') {
      setResult(snapshot, job.key, [...existing])
      complete()
      continue
    }
    if (!hasAdvancedRules(settings)) {
      setResult(snapshot, job.key, [...existing])
      complete()
      continue
    }

    let details: ScreeningJobDetails
    try {
      details = await options.loadDetails(job)
      assertNotCancelled()
    } catch (error) {
      if (
        error instanceof ScreeningCancelledError ||
        error instanceof ScreeningSourceBlockedError
      ) {
        throw error
      }
      const message = error instanceof Error ? error.message : String(error)
      setResult(snapshot, job.key, [
        ...existing,
        forJob(
          decision('job-detail', 'review', `岗位详情获取失败: ${message}`, {
            actualValue: message,
            expectedValue: '成功获取岗位详情',
          }),
          job.key,
        ),
      ])
      complete()
      continue
    }

    const recheckDirection = directionRequiresJobDetails(settings.filter.direction)
    const checks: Array<() => Promise<FilterDecision> | FilterDecision> = [
      ...(recheckDirection
        ? [() => evaluateDirectionRule(settings.filter.direction, job, details)]
        : []),
      () =>
        forJob(
          evaluateKeywordRule('job-description', settings.filter.jobDescription, [
            details.jobDescription,
          ]),
          job.key,
        ),
      () =>
        forJob(
          evaluateKeywordRule('full-address', settings.filter.fullAddress, [details.fullAddress]),
          job.key,
        ),
      () =>
        forJob(
          evaluateKeywordRule('recruiter-title', settings.filter.recruiterTitle, [
            details.recruiterTitle,
          ]),
          job.key,
        ),
      () => {
        if (settings.filter.maxInactiveDays == null) {
          return forJob(decision('activity', 'pass', '活跃度未启用'), job.key)
        }
        if (details.activeTime == null) {
          return forJob(
            decision('activity', 'review', '招聘者活跃时间缺失', {
              actualValue: '未提供',
              expectedValue: `最近 ${settings.filter.maxInactiveDays} 天内活跃`,
            }),
            job.key,
          )
        }
        const inactiveDays = (Date.now() - details.activeTime) / 86_400_000
        return forJob(
          decision(
            'activity',
            inactiveDays > settings.filter.maxInactiveDays ? 'exclude' : 'pass',
            inactiveDays > settings.filter.maxInactiveDays
              ? '招聘者活跃时间超过限制'
              : '活跃度通过',
            {
              actualValue: `${Math.max(0, Math.floor(inactiveDays))} 天前活跃`,
              expectedValue: `最近 ${settings.filter.maxInactiveDays} 天内活跃`,
            },
          ),
          job.key,
        )
      },
      () =>
        forJob(
          decision(
            'gold-hr',
            settings.filter.excludeGoldHr && details.isGoldHr ? 'exclude' : 'pass',
            settings.filter.excludeGoldHr && details.isGoldHr ? '招聘者为金牌HR' : '金牌HR规则通过',
            {
              actualValue: details.isGoldHr ? '金牌 HR' : '普通 HR',
              expectedValue: '非金牌 HR',
            },
          ),
          job.key,
        ),
      async () => {
        if (!settings.filter.mapEnabled)
          return forJob(decision('map', 'pass', '地图未启用'), job.key)
        if (!options.evaluateMap)
          return forJob(
            decision('map', 'review', '地图筛选未初始化', {
              actualValue: '未初始化',
              expectedValue: '满足地图限制',
            }),
            job.key,
          )
        try {
          const result = await options.evaluateMap(job, details)
          return forJob(
            decision(
              'map',
              result.pass ? 'pass' : 'exclude',
              result.reason ?? (result.pass ? '地图筛选通过' : '地图筛选未通过'),
              {
                actualValue: result.reason ?? (result.pass ? '地图筛选通过' : '地图筛选未通过'),
                expectedValue: '满足地图限制',
              },
            ),
            job.key,
          )
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return forJob(
            decision('map', 'review', `地图筛选失败: ${message}`, {
              actualValue: message,
              expectedValue: '满足地图限制',
            }),
            job.key,
          )
        }
      },
      async () => {
        if (!settings.filter.aiEnabled)
          return forJob(decision('ai', 'pass', 'AI筛选未启用'), job.key)
        if (!options.evaluateAi)
          return forJob(
            decision('ai', 'review', 'AI筛选未初始化', {
              actualValue: '未初始化',
              expectedValue: '达到 AI 筛选要求',
            }),
            job.key,
          )
        try {
          const result = await options.evaluateAi(job, details)
          return forJob(
            decision(
              'ai',
              result.pass ? 'pass' : 'exclude',
              result.reason ?? (result.pass ? 'AI筛选通过' : 'AI筛选未通过'),
              {
                actualValue: result.reason ?? (result.pass ? 'AI筛选通过' : 'AI筛选未通过'),
                expectedValue: '达到 AI 筛选要求',
              },
            ),
            job.key,
          )
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return forJob(
            decision('ai', 'review', `AI筛选失败: ${message}`, {
              actualValue: message,
              expectedValue: '达到 AI 筛选要求',
            }),
            job.key,
          )
        }
      },
    ]

    const decisions = recheckDirection
      ? existing.filter((item) => item.ruleId !== 'job-direction')
      : [...existing]
    for (const check of checks) {
      assertNotCancelled()
      const result = await check()
      assertNotCancelled()
      decisions.push(result)
      if (result.result === 'exclude' || result.result === 'error') break
    }
    setResult(snapshot, job.key, decisions)
    complete()
  }
  return snapshot
}

export function isScreeningSnapshotCurrent(
  snapshot: ScreeningSnapshot,
  accountId: string,
  settings: SettingsV2,
  jobs: ScreeningJob[],
): boolean {
  return (
    snapshot.accountId === accountId &&
    snapshot.configRevision === settings.revision &&
    snapshot.configFingerprint === screeningConfigurationFingerprint(settings) &&
    snapshot.jobFingerprint === jobFingerprint(jobs)
  )
}
