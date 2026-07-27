export type FilterResult = 'pass' | 'exclude' | 'review' | 'error'
export type ReviewResolution = 'pass' | 'exclude'

export interface PrimaryFilterReason {
  ruleId: string
  ruleName: string
  result: 'exclude' | 'review'
  count: number
}

export interface FilterDecision {
  jobKey: string
  ruleId: string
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

import type { ChoiceRule, RangeRule, SettingsV2 } from './settings'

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
}

function decision(
  ruleId: string,
  ruleName: string,
  result: FilterResult,
  reason: string,
  evidence: Pick<FilterDecision, 'actualValue' | 'expectedValue'> = {},
): FilterDecision {
  return {
    jobKey: '',
    ruleId,
    ruleName,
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
  ruleId: string,
  ruleName: string,
  rule: KeywordRule,
  values: string[],
): FilterDecision {
  if (!rule.enabled) {
    return decision(ruleId, ruleName, 'pass', `${ruleName}未启用`)
  }

  const keywords = rule.keywords.map((value) => value.trim().toLocaleLowerCase()).filter(Boolean)
  if (keywords.length === 0) {
    return decision(ruleId, ruleName, 'error', `${ruleName}已启用，但关键词为空`)
  }

  const actualValues = values.map((value) => value.trim()).filter(Boolean)
  const evidence = {
    actualValue: actualValues.join('、') || '空值',
    expectedValue: `${rule.mode === 'include' ? '包含' : '排除'}${
      rule.match === 'all' ? '全部' : '任一'
    }关键词：${rule.keywords
      .map((value) => value.trim())
      .filter(Boolean)
      .join('、')}`,
  }
  if (actualValues.length === 0) {
    return decision(ruleId, ruleName, 'review', `${ruleName}字段缺失`, evidence)
  }

  const text = actualValues.join('\n').toLocaleLowerCase()
  const matches = keywords.map((keyword) => text.includes(keyword))
  const matched = rule.match === 'all' ? matches.every(Boolean) : matches.some(Boolean)
  const excluded = rule.mode === 'include' ? !matched : matched

  if (excluded) {
    const expectation = rule.mode === 'include' ? '未满足包含条件' : '命中排除条件'
    return decision(ruleId, ruleName, 'exclude', `${ruleName}${expectation}`, evidence)
  }

  return decision(ruleId, ruleName, 'pass', `${ruleName}通过`, evidence)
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

function configFingerprint(settings: SettingsV2): string {
  return fingerprint(settings.filter)
}

function jobFingerprint(jobs: ScreeningJob[]): string {
  return fingerprint(jobs)
}

function emptyKeywordError(
  ruleId: string,
  ruleName: string,
  rule: KeywordRule,
): FilterDecision | null {
  if (!rule.enabled || rule.keywords.some((value) => value.trim())) return null
  return decision(ruleId, ruleName, 'error', `${ruleName}已启用，但关键词为空`)
}

function emptyChoiceError(
  ruleId: string,
  ruleName: string,
  rule: ChoiceRule,
): FilterDecision | null {
  if (!rule.enabled || rule.values.some((value) => value.trim())) return null
  return decision(ruleId, ruleName, 'error', `${ruleName}已启用，但选项为空`)
}

function emptyRangeError(ruleId: string, ruleName: string, rule: RangeRule): FilterDecision | null {
  if (!rule.enabled || rule.min != null || rule.max != null) return null
  return decision(ruleId, ruleName, 'error', `${ruleName}已启用，但范围为空`)
}

function validateBasicSettings(settings: SettingsV2): FilterDecision[] {
  const filter = settings.filter
  return [
    emptyKeywordError('job-title', '岗位名', filter.jobTitle),
    emptyKeywordError('company', '公司名', filter.company),
    emptyRangeError('salary', '薪资', filter.salary),
    emptyRangeError('company-size', '公司规模', filter.companySize),
    emptyChoiceError('experience', '经验', filter.experience),
    emptyChoiceError('education', '学历', filter.education),
    emptyKeywordError('industry', '行业', filter.industry),
    emptyChoiceError('financing-stage', '融资阶段', filter.financingStage),
    emptyKeywordError('skills', '技能', filter.skills),
    emptyKeywordError('benefits', '福利', filter.benefits),
  ].filter((value): value is FilterDecision => value != null)
}

function validateAdvancedSettings(settings: SettingsV2): FilterDecision[] {
  const filter = settings.filter
  return [
    emptyKeywordError('job-description', '岗位详情', filter.jobDescription),
    emptyKeywordError('full-address', '完整地址', filter.fullAddress),
    emptyKeywordError('recruiter-title', '招聘者职位', filter.recruiterTitle),
  ].filter((value): value is FilterDecision => value != null)
}

export function validateFilterSettings(settings: SettingsV2): FilterDecision[] {
  return [...validateBasicSettings(settings), ...validateAdvancedSettings(settings)]
}

function parseRange(text: string, salary: boolean): [number, number] | null {
  const match = text.match(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/)
  if (!match) return null
  let min = Number(match[1])
  let max = Number(match[2] ?? match[1])
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  if (salary) {
    let multiplier = 1
    if (text.includes('元/月')) multiplier = 1 / 1000
    else if (text.includes('元/天')) multiplier = 21.75 / 1000
    else if (text.includes('元/时')) multiplier = 174 / 1000
    min *= multiplier
    max *= multiplier
  }
  return min <= max ? [min, max] : [max, min]
}

function evaluateRange(
  jobKey: string,
  ruleId: string,
  ruleName: string,
  rule: RangeRule,
  text: string,
  salary: boolean,
): FilterDecision {
  if (!rule.enabled) return forJob(decision(ruleId, ruleName, 'pass', `${ruleName}未启用`), jobKey)
  const unit = salary ? 'K' : '人'
  const evidence = {
    actualValue: text.trim() || '空值',
    expectedValue: `${rule.min == null ? '不限' : `${rule.min}${unit}`} - ${
      rule.max == null ? '不限' : `${rule.max}${unit}`
    }`,
  }
  const parsed = parseRange(text, salary)
  if (!parsed) {
    return forJob(
      decision(ruleId, ruleName, 'review', `${ruleName}无法解析: ${text || '空值'}`, evidence),
      jobKey,
    )
  }
  const min = rule.min ?? Number.NEGATIVE_INFINITY
  const max = rule.max ?? Number.POSITIVE_INFINITY
  const overlaps =
    Math.max(parsed[0], Math.min(min, max)) <= Math.min(parsed[1], Math.max(min, max))
  return forJob(
    decision(
      ruleId,
      ruleName,
      overlaps ? 'pass' : 'exclude',
      overlaps ? `${ruleName}通过` : `${ruleName}${text}不在设定范围内`,
      evidence,
    ),
    jobKey,
  )
}

function evaluateChoice(
  jobKey: string,
  ruleId: string,
  ruleName: string,
  rule: ChoiceRule,
  value: string,
): FilterDecision {
  if (!rule.enabled) return forJob(decision(ruleId, ruleName, 'pass', `${ruleName}未启用`), jobKey)
  const evidence = {
    actualValue: value.trim() || '空值',
    expectedValue: `${rule.mode === 'include' ? '包含' : '排除'}选项：${rule.values
      .map((item) => item.trim())
      .filter(Boolean)
      .join('、')}`,
  }
  if (!value.trim()) {
    return forJob(decision(ruleId, ruleName, 'review', `${ruleName}字段缺失`, evidence), jobKey)
  }

  const normalized = value.trim().toLocaleLowerCase()
  const matched = rule.values.some((item) => item.trim().toLocaleLowerCase() === normalized)
  const excluded = rule.mode === 'include' ? !matched : matched
  return forJob(
    decision(
      ruleId,
      ruleName,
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
    configFingerprint: configFingerprint(settings),
    jobFingerprint: jobFingerprint(jobs),
    stage,
    createdAt: Date.now(),
    decisions: {},
    results: {},
    statistics: { pass: 0, exclude: 0, review: 0, error: 0 },
    configurationErrors,
    reviewOverrides: {},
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
      () =>
        forJob(
          evaluateKeywordRule('job-title', '岗位名', settings.filter.jobTitle, [job.jobName]),
          job.key,
        ),
      () =>
        forJob(
          evaluateKeywordRule('company', '公司名', settings.filter.company, [job.companyName]),
          job.key,
        ),
      () => evaluateRange(job.key, 'salary', '薪资', settings.filter.salary, job.salary, true),
      () =>
        evaluateRange(
          job.key,
          'company-size',
          '公司规模',
          settings.filter.companySize,
          job.companySize,
          false,
        ),
      () =>
        evaluateChoice(job.key, 'experience', '经验', settings.filter.experience, job.experience),
      () => evaluateChoice(job.key, 'education', '学历', settings.filter.education, job.education),
      () =>
        forJob(
          evaluateKeywordRule('industry', '行业', settings.filter.industry, [job.industry]),
          job.key,
        ),
      () =>
        evaluateChoice(
          job.key,
          'financing-stage',
          '融资阶段',
          settings.filter.financingStage,
          job.financingStage,
        ),
      () =>
        forJob(evaluateKeywordRule('skills', '技能', settings.filter.skills, job.skills), job.key),
      () =>
        forJob(
          evaluateKeywordRule('benefits', '福利', settings.filter.benefits, job.benefits),
          job.key,
        ),
      () =>
        forJob(
          decision(
            'recruiter-online',
            '招聘者在线状态',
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
            '猎头',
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
            '已沟通',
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
            '相同公司',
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
            '相同HR',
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

  for (const job of jobs) {
    const existing = basic.decisions[job.key] ?? []
    if (basic.results[job.key] === 'exclude' || basic.results[job.key] === 'error') {
      setResult(snapshot, job.key, [...existing])
      continue
    }
    if (!hasAdvancedRules(settings)) {
      setResult(snapshot, job.key, [...existing])
      continue
    }

    let details: ScreeningJobDetails
    try {
      details = await options.loadDetails(job)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setResult(snapshot, job.key, [
        ...existing,
        forJob(
          decision('job-detail', '岗位详情', 'review', `岗位详情获取失败: ${message}`, {
            actualValue: message,
            expectedValue: '成功获取岗位详情',
          }),
          job.key,
        ),
      ])
      continue
    }

    const checks: Array<() => Promise<FilterDecision> | FilterDecision> = [
      () =>
        forJob(
          evaluateKeywordRule('job-description', '岗位详情', settings.filter.jobDescription, [
            details.jobDescription,
          ]),
          job.key,
        ),
      () =>
        forJob(
          evaluateKeywordRule('full-address', '完整地址', settings.filter.fullAddress, [
            details.fullAddress,
          ]),
          job.key,
        ),
      () =>
        forJob(
          evaluateKeywordRule('recruiter-title', '招聘者职位', settings.filter.recruiterTitle, [
            details.recruiterTitle,
          ]),
          job.key,
        ),
      () => {
        if (settings.filter.maxInactiveDays == null) {
          return forJob(decision('activity', '活跃度', 'pass', '活跃度未启用'), job.key)
        }
        if (details.activeTime == null) {
          return forJob(
            decision('activity', '活跃度', 'review', '招聘者活跃时间缺失', {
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
            '活跃度',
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
            '金牌HR',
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
          return forJob(decision('map', '地图', 'pass', '地图未启用'), job.key)
        if (!options.evaluateMap)
          return forJob(
            decision('map', '地图', 'review', '地图筛选未初始化', {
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
              '地图',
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
            decision('map', '地图', 'review', `地图筛选失败: ${message}`, {
              actualValue: message,
              expectedValue: '满足地图限制',
            }),
            job.key,
          )
        }
      },
      async () => {
        if (!settings.filter.aiEnabled)
          return forJob(decision('ai', 'AI', 'pass', 'AI筛选未启用'), job.key)
        if (!options.evaluateAi)
          return forJob(
            decision('ai', 'AI', 'review', 'AI筛选未初始化', {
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
              'AI',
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
            decision('ai', 'AI', 'review', `AI筛选失败: ${message}`, {
              actualValue: message,
              expectedValue: '达到 AI 筛选要求',
            }),
            job.key,
          )
        }
      },
    ]

    const decisions = [...existing]
    for (const check of checks) {
      const result = await check()
      decisions.push(result)
      if (result.result === 'exclude' || result.result === 'error') break
    }
    setResult(snapshot, job.key, decisions)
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
    snapshot.configFingerprint === configFingerprint(settings) &&
    snapshot.jobFingerprint === jobFingerprint(jobs)
  )
}
