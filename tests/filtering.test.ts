import { describe, expect, it, vi } from 'vitest'

import {
  effectiveFilterResult,
  effectiveScreeningStatistics,
  evaluateKeywordRule,
  isScreeningSnapshotCurrent,
  parseSalaryRange,
  resolveReview,
  screenAdvancedJobs,
  screenBasicJobs,
  screeningConfigurationFingerprint,
  ScreeningSourceBlockedError,
  type ScreeningJob,
} from '@/domain/filtering'
import { createDefaultSettings, normalizeSettings } from '@/domain/settings'

function createJob(overrides: Partial<ScreeningJob> = {}): ScreeningJob {
  return {
    key: 'boss::job-1',
    jobId: 'job-1',
    brandId: 'brand-1',
    bossId: 'boss-1',
    contact: false,
    jobName: 'Vue 前端工程师',
    companyName: '示例科技',
    salary: '15-25K',
    companySize: '100-499人',
    experience: '3-5年',
    education: '本科',
    industry: '互联网',
    financingStage: 'B轮',
    skills: ['Vue', 'TypeScript'],
    benefits: ['双休', '五险一金'],
    recruiterOnline: true,
    recruiterTitle: '技术负责人',
    isHeadhunter: false,
    ...overrides,
  }
}

describe('evaluateKeywordRule', () => {
  it.each([
    {
      name: 'include any passes when one keyword matches',
      rule: {
        enabled: true,
        mode: 'include' as const,
        match: 'any' as const,
        keywords: ['Vue', 'React'],
      },
      text: ['TypeScript', 'Vue 3'],
      result: 'pass',
    },
    {
      name: 'include all excludes when one keyword is missing',
      rule: {
        enabled: true,
        mode: 'include' as const,
        match: 'all' as const,
        keywords: ['Vue', 'React'],
      },
      text: ['Vue 3'],
      result: 'exclude',
    },
    {
      name: 'exclude any excludes when one keyword matches',
      rule: {
        enabled: true,
        mode: 'exclude' as const,
        match: 'any' as const,
        keywords: ['外包', '销售'],
      },
      text: ['软件外包服务'],
      result: 'exclude',
    },
    {
      name: 'exclude all passes when only one keyword matches',
      rule: {
        enabled: true,
        mode: 'exclude' as const,
        match: 'all' as const,
        keywords: ['外包', '销售'],
      },
      text: ['软件外包服务'],
      result: 'pass',
    },
  ])('$name', ({ rule, text, result }) => {
    expect(evaluateKeywordRule('job-title', rule, text).result).toBe(result)
  })

  it('fails closed when an enabled rule has no keywords', () => {
    expect(
      evaluateKeywordRule(
        'job-title',
        { enabled: true, mode: 'include', match: 'any', keywords: [' ', ''] },
        ['Vue'],
      ),
    ).toMatchObject({
      result: 'error',
      ruleId: 'job-title',
      reason: '岗位名已启用，但关键词为空',
    })
  })

  it.each([
    { keyword: 'C++', text: 'C++ 开发工程师' },
    { keyword: '[Go]', text: '平台 [Go] 工程师' },
    { keyword: '.', text: 'Node.js 工程师' },
    { keyword: '电', text: '设备电气销售经理' },
  ])('treats the exclusion keyword $keyword as a literal substring', ({ keyword, text }) => {
    expect(
      evaluateKeywordRule(
        'job-title',
        { enabled: true, mode: 'exclude', match: 'any', keywords: [keyword] },
        [text],
      ),
    ).toMatchObject({ result: 'exclude', reason: '岗位名命中排除条件' })
  })

  it('captures the actual value and hard-rule expectation with the decision', () => {
    expect(
      evaluateKeywordRule(
        'job-title',
        { enabled: true, mode: 'include', match: 'all', keywords: ['Vue', 'React'] },
        ['Vue 3'],
      ),
    ).toMatchObject({
      result: 'exclude',
      actualValue: 'Vue 3',
      expectedValue: '包含全部关键词：Vue、React',
    })
  })
})

describe('screenBasicJobs', () => {
  it('stores actual and expected values for range, choice and boolean hard-rule decisions', () => {
    const rangeSettings = createDefaultSettings()
    rangeSettings.filter.salary = { enabled: true, min: 30, max: 40 }
    const range = screenBasicJobs('user-1', rangeSettings, [createJob()])
    expect(range.decisions['boss::job-1'].at(-1)).toMatchObject({
      actualValue: '15-25K',
      expectedValue: '岗位最高薪资达到 30K',
    })

    const choiceSettings = createDefaultSettings()
    choiceSettings.filter.experience = { enabled: true, mode: 'include', values: ['5-10年'] }
    const choice = screenBasicJobs('user-1', choiceSettings, [createJob()])
    expect(choice.decisions['boss::job-1'].at(-1)).toMatchObject({
      actualValue: '3-5年',
      expectedValue: '包含选项：5-10年',
    })

    const booleanSettings = createDefaultSettings()
    const contacted = screenBasicJobs('user-1', booleanSettings, [createJob({ contact: true })])
    expect(contacted.decisions['boss::job-1'].at(-1)).toMatchObject({
      actualValue: '已沟通',
      expectedValue: '未沟通',
    })
  })

  it.each([
    { salary: '15-25K', min: 20, max: 30, result: 'pass' },
    { salary: '20-25K', min: 20, max: 30, result: 'pass' },
    { salary: '20-30K', min: 20, max: 30, result: 'pass' },
    { salary: '25-35K', min: 20, max: 30, result: 'pass' },
    { salary: '30-40K', min: 20, max: 30, result: 'pass' },
    { salary: '10-19K', min: 20, max: 30, result: 'exclude' },
    { salary: '31-40K', min: 20, max: 30, result: 'pass' },
  ] as const)(
    'matches $salary when its highest salary reaches the $min K expectation',
    ({ salary, min, max, result }) => {
      // Given: a desired starting salary stored in the legacy range shape.
      const settings = createDefaultSettings()
      settings.filter.salary = { enabled: true, min, max }

      // When: the card salary is screened.
      const snapshot = screenBasicJobs('user-1', settings, [createJob({ salary })])

      // Then: only the job's highest salary is compared; the retired max setting is ignored.
      expect(snapshot.results['boss::job-1']).toBe(result)
    },
  )

  it('matches yuan-style 7000-14000 settings against 7-14K jobs after normalization', () => {
    const stored = createDefaultSettings()
    stored.filter.salary = { enabled: true, min: 7000, max: 14000 }
    const settings = normalizeSettings(stored)
    const jobs = [
      createJob({ key: 'boss::7-9', jobId: '7-9', salary: '7-9K' }),
      createJob({ key: 'boss::10-11', jobId: '10-11', salary: '10-11K' }),
      createJob({ key: 'boss::14-18', jobId: '14-18', salary: '14-18K' }),
      createJob({ key: 'boss::15-18', jobId: '15-18', salary: '15-18K' }),
    ]

    const snapshot = screenBasicJobs('user-1', settings, jobs)

    expect(snapshot.results).toMatchObject({
      'boss::7-9': 'pass',
      'boss::10-11': 'pass',
      'boss::14-18': 'pass',
      'boss::15-18': 'pass',
    })
    expect(snapshot.decisions['boss::7-9'].find((item) => item.ruleId === 'salary')).toMatchObject({
      actualValue: '7-9K',
      expectedValue: '岗位最高薪资达到 7K',
    })
  })

  it.each([
    { salary: '1-2万', min: 10, max: 20 },
    { salary: '6000-8000元/月', min: 6, max: 8 },
    { salary: '500-800元/天', min: 10.875, max: 17.4 },
    { salary: '80-120元/时', min: 13.92, max: 20.88 },
    { salary: '15-25K·13薪', min: 15, max: 25 },
  ])('normalizes $salary before applying the hard range', ({ salary, min, max }) => {
    // Given: a rule expressed in monthly K.
    const settings = createDefaultSettings()
    settings.filter.salary = { enabled: true, min, max }

    // When: a supported BOSS salary unit is screened.
    const snapshot = screenBasicJobs('user-1', settings, [createJob({ salary })])

    // Then: the normalized interval matches the rule exactly.
    expect(snapshot.results['boss::job-1']).toBe('pass')
  })

  it.each([
    { salary: '20K以上', min: 20, max: null, result: 'pass' },
    { salary: '20K以下', min: 20, max: null, result: 'pass' },
    { salary: '20K以上', min: 30, max: null, result: 'review' },
    { salary: '20K以下', min: 10, max: null, result: 'pass' },
    { salary: '20K以上', min: 19, max: null, result: 'pass' },
    { salary: '20K以下', min: 21, max: null, result: 'exclude' },
  ] as const)(
    'uses a known highest salary for $salary and reviews an insufficient open upper bound',
    ({ salary, min, max, result }) => {
      // Given: one desired starting-salary threshold.
      const settings = createDefaultSettings()
      settings.filter.salary = { enabled: true, min, max }

      // When: an open-ended card salary is screened.
      const snapshot = screenBasicJobs('user-1', settings, [createJob({ salary })])

      // Then: a known upper bound is decisive; an unknown upper bound is only safe when its lower bound already passes.
      expect(snapshot.results['boss::job-1']).toBe(result)
    },
  )

  it.each([
    { text: '15K-25K', min: 15, max: 25 },
    { text: '1万-2万', min: 10, max: 20 },
    { text: '6000-8000元/月', min: 6, max: 8 },
    { text: '500-800元/天', min: 10.875, max: 17.4 },
    { text: '80-120元/时', min: 13.92, max: 20.88 },
    { text: '15-25K·13薪', min: 15, max: 25 },
    { text: '20K+', min: 20, max: null },
    { text: '20K以下', min: null, max: 20 },
  ])('normalizes $text into a monthly K range', ({ text, min, max }) => {
    expect(parseSalaryRange(text)).toMatchObject({ min, max, unit: 'monthly-k' })
  })

  it.each(['面议', '1-2万/年', '20-30元/周', '20-10K', '15-25'])(
    'does not guess an ambiguous salary unit for %s',
    (salary) => {
      expect(parseSalaryRange(salary)).toBeNull()
    },
  )

  it('requires a target word in the title and rejects direction exclusions from title or skills', () => {
    const settings = createDefaultSettings()
    settings.filter.direction = {
      enabled: true,
      targetKeywords: ['前端', 'Vue'],
      excludeKeywords: ['销售', '主播'],
      excludeScopes: ['job-title', 'skills', 'job-description'],
    }
    const jobs = [
      createJob({ key: 'boss::pass', jobId: 'pass' }),
      createJob({ key: 'boss::wrong-title', jobId: 'wrong-title', jobName: 'Java 后端工程师' }),
      createJob({
        key: 'boss::excluded-skill',
        jobId: 'excluded-skill',
        jobName: 'Vue 前端工程师',
        skills: ['电话销售'],
      }),
    ]

    const snapshot = screenBasicJobs('user-1', settings, jobs)

    expect(snapshot.results).toMatchObject({
      'boss::pass': 'pass',
      'boss::wrong-title': 'exclude',
      'boss::excluded-skill': 'exclude',
    })
    expect(snapshot.decisions['boss::wrong-title'][0]).toMatchObject({
      ruleId: 'job-direction',
      reason: '岗位标题未命中任何目标词',
    })
    expect(snapshot.decisions['boss::excluded-skill'][0]).toMatchObject({
      ruleId: 'job-direction',
      reason: '技能标签命中排除词“销售”',
    })
  })

  it('blocks screening when unified direction is enabled without target words', () => {
    const settings = createDefaultSettings()
    settings.filter.direction.enabled = true

    const snapshot = screenBasicJobs('user-1', settings, [createJob()])

    expect(snapshot.configurationErrors).toEqual([
      expect.objectContaining({ ruleId: 'job-direction', result: 'error' }),
    ])
    expect(snapshot.decisions).toEqual({})
  })

  it('applies the practical filter package to card data', () => {
    const settings = createDefaultSettings()
    settings.filter.experience = { enabled: true, mode: 'include', values: ['3-5年'] }
    settings.filter.education = { enabled: true, mode: 'include', values: ['本科'] }
    settings.filter.industry = {
      enabled: true,
      mode: 'include',
      match: 'any',
      keywords: ['互联网'],
    }
    settings.filter.financingStage = { enabled: true, mode: 'include', values: ['B轮'] }
    settings.filter.skills = {
      enabled: true,
      mode: 'include',
      match: 'all',
      keywords: ['Vue', 'TypeScript'],
    }
    settings.filter.benefits = {
      enabled: true,
      mode: 'include',
      match: 'any',
      keywords: ['双休'],
    }
    settings.filter.recruiterOnlineOnly = true

    const jobs = [
      createJob(),
      createJob({ key: 'boss::job-2', jobId: 'job-2', recruiterOnline: false }),
    ]
    const snapshot = screenBasicJobs('user-1', settings, jobs)

    expect(snapshot.results).toEqual({ 'boss::job-1': 'pass', 'boss::job-2': 'exclude' })
    expect(snapshot.decisions['boss::job-2'].at(-1)).toMatchObject({
      ruleId: 'recruiter-online',
      reason: '招聘者当前不在线',
    })
  })

  it('uses brandId, bossId and original contact for dedupe filters', () => {
    const settings = createDefaultSettings()
    settings.filter.sameCompany = true
    settings.filter.sameHr = true
    settings.filter.excludeContacted = true
    const jobs = [
      createJob(),
      createJob({ key: 'boss::job-2', jobId: 'job-2', brandId: 'brand-2' }),
      createJob({
        key: 'boss::job-3',
        jobId: 'job-3',
        brandId: 'brand-3',
        bossId: 'boss-3',
        contact: true,
      }),
    ]

    const snapshot = screenBasicJobs('user-1', settings, jobs, {
      deliveredBrandIds: new Set(['brand-1']),
      deliveredBossIds: new Set(['boss-1']),
    })

    expect(snapshot.decisions['boss::job-1'].at(-1)).toMatchObject({ ruleId: 'same-company' })
    expect(snapshot.decisions['boss::job-2'].at(-1)).toMatchObject({ ruleId: 'same-hr' })
    expect(snapshot.decisions['boss::job-3'].at(-1)).toMatchObject({ ruleId: 'contacted' })
  })

  it('sends a required card value to review when it cannot be parsed', () => {
    const settings = createDefaultSettings()
    settings.filter.salary = { enabled: true, min: 10, max: 20 }

    const snapshot = screenBasicJobs('user-1', settings, [createJob({ salary: '面议' })])

    expect(snapshot.results['boss::job-1']).toBe('review')
    expect(
      snapshot.decisions['boss::job-1'].find((item) => item.ruleId === 'salary')?.reason,
    ).toContain('无法解析')
  })

  it.each(['1-2万/年', '20-30元/周', '薪资保密'])(
    'sends the ambiguous salary %s to review instead of guessing a unit',
    (salary) => {
      // Given: a salary hard rule and an unsupported or ambiguous card value.
      const settings = createDefaultSettings()
      settings.filter.salary = { enabled: true, min: 10, max: 30 }

      // When: the card value is screened.
      const snapshot = screenBasicJobs('user-1', settings, [createJob({ salary })])

      // Then: the user must review the value rather than receiving a false exclusion.
      expect(snapshot.results['boss::job-1']).toBe('review')
    },
  )

  it('sends missing keyword and choice field values to review instead of excluding them', () => {
    const keywordSettings = createDefaultSettings()
    keywordSettings.filter.jobTitle = {
      enabled: true,
      mode: 'include',
      match: 'any',
      keywords: ['前端'],
    }
    const keyword = screenBasicJobs('user-1', keywordSettings, [createJob({ jobName: '' })])
    expect(keyword.results['boss::job-1']).toBe('review')
    expect(
      keyword.decisions['boss::job-1'].find((item) => item.ruleId === 'job-title'),
    ).toMatchObject({
      ruleId: 'job-title',
      reason: '岗位名字段缺失',
      actualValue: '空值',
    })

    const choiceSettings = createDefaultSettings()
    choiceSettings.filter.education = { enabled: true, mode: 'include', values: ['本科'] }
    const choice = screenBasicJobs('user-1', choiceSettings, [createJob({ education: '' })])
    expect(choice.results['boss::job-1']).toBe('review')
    expect(
      choice.decisions['boss::job-1'].find((item) => item.ruleId === 'education'),
    ).toMatchObject({
      ruleId: 'education',
      reason: '学历字段缺失',
      actualValue: '空值',
    })
  })

  it('keeps a definite hard-rule mismatch excluded when another field needs review', () => {
    const settings = createDefaultSettings()
    settings.filter.salary = { enabled: true, min: 10, max: 20 }

    const snapshot = screenBasicJobs('user-1', settings, [
      createJob({ salary: '面议', contact: true }),
    ])

    expect(snapshot.results['boss::job-1']).toBe('exclude')
    expect(snapshot.primaryReasons).toContainEqual({
      ruleId: 'contacted',
      ruleName: '已沟通',
      result: 'exclude',
      count: 1,
    })
  })

  it('keeps configuration errors global instead of duplicating them onto every job', () => {
    const settings = createDefaultSettings()
    settings.filter.jobTitle.enabled = true
    const jobs = [createJob(), createJob({ key: 'boss::job-2', jobId: 'job-2' })]

    const snapshot = screenBasicJobs('user-1', settings, jobs)

    expect(snapshot.configurationErrors).toHaveLength(1)
    expect(snapshot.statistics.error).toBe(1)
    expect(snapshot.results).toEqual({})
    expect(snapshot.decisions).toEqual({})
  })

  it('requires the desired starting salary even when a retired maximum value remains', () => {
    // Given: a legacy salary range with no desired starting-salary threshold.
    const settings = createDefaultSettings()
    settings.filter.salary = { enabled: true, min: null, max: 20 }

    // When: screening starts.
    const snapshot = screenBasicJobs('user-1', settings, [createJob()])

    // Then: the error is global and no job receives a misleading result.
    expect(snapshot.configurationErrors).toEqual([
      expect.objectContaining({
        ruleId: 'salary',
        result: 'error',
        reason: '请填写有效的期望起薪',
      }),
    ])
    expect(snapshot.results).toEqual({})
  })

  it('aggregates the primary reason for excluded jobs', () => {
    const settings = createDefaultSettings()
    settings.filter.jobTitle = {
      enabled: true,
      mode: 'include',
      match: 'any',
      keywords: ['前端'],
    }
    const jobs = [
      createJob({ key: 'boss::job-1', jobId: 'job-1', jobName: 'Java 工程师' }),
      createJob({ key: 'boss::job-2', jobId: 'job-2', jobName: '测试工程师' }),
    ]

    const snapshot = screenBasicJobs('user-1', settings, jobs)

    expect(snapshot.primaryReasons).toEqual([
      { ruleId: 'job-title', ruleName: '岗位名', result: 'exclude', count: 2 },
    ])
  })

  it('applies review decisions only to effective results', () => {
    const settings = createDefaultSettings()
    settings.filter.salary = { enabled: true, min: 10, max: 20 }
    const snapshot = screenBasicJobs('user-1', settings, [createJob({ salary: '面议' })])

    resolveReview(snapshot, 'boss::job-1', 'pass')

    expect(snapshot.results['boss::job-1']).toBe('review')
    expect(snapshot.reviewOverrides).toEqual({ 'boss::job-1': 'pass' })
    expect(effectiveFilterResult(snapshot, 'boss::job-1')).toBe('pass')
    expect(effectiveScreeningStatistics(snapshot)).toEqual({
      pass: 1,
      exclude: 0,
      review: 0,
      error: 0,
    })
  })
})

describe('screenAdvancedJobs', () => {
  it('excludes a job when the loaded description contains any literal exclusion keyword', async () => {
    const settings = createDefaultSettings()
    settings.filter.jobDescription = {
      enabled: true,
      mode: 'exclude',
      match: 'any',
      keywords: ['光电', '车'],
    }
    const jobs = [createJob()]
    const basic = screenBasicJobs('user-1', settings, jobs)

    const snapshot = await screenAdvancedJobs(basic, settings, jobs, {
      loadDetails: async () => ({
        jobDescription: '负责光电设备研发与调试',
        fullAddress: '深圳市南山区',
        recruiterTitle: '技术负责人',
        activeTime: Date.now(),
        isGoldHr: false,
      }),
    })

    expect(snapshot.results['boss::job-1']).toBe('exclude')
    expect(
      snapshot.decisions['boss::job-1'].find((item) => item.ruleId === 'job-description'),
    ).toMatchObject({ result: 'exclude', reason: '岗位详情命中排除条件' })
  })

  it('sends a missing runtime description field to review instead of throwing', async () => {
    const settings = createDefaultSettings()
    settings.filter.jobDescription.enabled = true
    settings.filter.jobDescription.keywords = ['销售']
    const jobs = [createJob()]
    const basic = screenBasicJobs('user-1', settings, jobs)

    const snapshot = await screenAdvancedJobs(basic, settings, jobs, {
      loadDetails: async () => ({
        jobDescription: undefined as unknown as string,
        fullAddress: '',
        recruiterTitle: '',
        isGoldHr: false,
      }),
    })

    expect(snapshot.results['boss::job-1']).toBe('review')
    expect(
      snapshot.decisions['boss::job-1'].find((item) => item.ruleId === 'job-description'),
    ).toMatchObject({ result: 'review', reason: '岗位详情字段缺失' })
  })

  it('checks unified direction exclusions against the loaded job description', async () => {
    const settings = createDefaultSettings()
    settings.filter.direction = {
      enabled: true,
      targetKeywords: ['前端'],
      excludeKeywords: ['销售', '驻场'],
      excludeScopes: ['job-title', 'skills', 'job-description'],
    }
    const jobs = [createJob()]
    const basic = screenBasicJobs('user-1', settings, jobs)

    expect(basic.results['boss::job-1']).toBe('pass')
    expect(basic.decisions['boss::job-1'][0]?.reason).toContain('待检查岗位详情')

    const snapshot = await screenAdvancedJobs(basic, settings, jobs, {
      loadDetails: async () => ({
        jobDescription: '负责前端页面，同时承担电话销售工作',
        fullAddress: '上海市浦东新区',
        recruiterTitle: '技术负责人',
        activeTime: Date.now(),
        isGoldHr: false,
      }),
    })

    expect(snapshot.results['boss::job-1']).toBe('exclude')
    expect(
      snapshot.decisions['boss::job-1'].find((item) => item.ruleId === 'job-direction'),
    ).toMatchObject({
      result: 'exclude',
      reason: '岗位详情命中排除词“销售”',
    })
    expect(
      snapshot.decisions['boss::job-1'].filter((item) => item.ruleId === 'job-direction'),
    ).toHaveLength(1)
  })

  it('keeps a definite advanced mismatch excluded after a basic field needs review', async () => {
    const settings = createDefaultSettings()
    settings.filter.salary = { enabled: true, min: 10, max: 20 }
    settings.filter.jobDescription = {
      enabled: true,
      mode: 'include',
      match: 'any',
      keywords: ['Vue'],
    }
    settings.filter.excludeGoldHr = true
    const jobs = [createJob({ salary: '面议' })]
    const basic = screenBasicJobs('user-1', settings, jobs)

    const snapshot = await screenAdvancedJobs(basic, settings, jobs, {
      loadDetails: async () => ({
        jobDescription: '负责 Vue 开发',
        fullAddress: '上海市浦东新区',
        recruiterTitle: '技术负责人',
        activeTime: Date.now(),
        isGoldHr: true,
      }),
    })

    expect(basic.results['boss::job-1']).toBe('review')
    expect(snapshot.results['boss::job-1']).toBe('exclude')
    expect(snapshot.primaryReasons).toContainEqual({
      ruleId: 'gold-hr',
      ruleName: '金牌 HR',
      result: 'exclude',
      count: 1,
    })
  })

  it('sends the job to review when enabled advanced filtering cannot load details', async () => {
    const settings = createDefaultSettings()
    settings.filter.jobDescription.enabled = true
    settings.filter.jobDescription.keywords = ['外包']
    const jobs = [createJob()]
    const basic = screenBasicJobs('user-1', settings, jobs)

    const snapshot = await screenAdvancedJobs(basic, settings, jobs, {
      loadDetails: async () => {
        throw new Error('详情超时')
      },
    })

    expect(snapshot.results['boss::job-1']).toBe('review')
    expect(snapshot.decisions['boss::job-1'].at(-1)).toMatchObject({
      ruleId: 'job-detail',
      reason: '岗位详情获取失败: 详情超时',
      actualValue: '详情超时',
      expectedValue: '成功获取岗位详情',
    })
  })

  it('stops the remaining detail queue when the source reports risk control', async () => {
    const settings = createDefaultSettings()
    settings.filter.jobDescription.enabled = true
    settings.filter.jobDescription.keywords = ['外包']
    const jobs = [createJob(), createJob({ key: 'boss::job-2', jobId: 'job-2', bossId: 'boss-2' })]
    const basic = screenBasicJobs('user-1', settings, jobs)
    const loadDetails = vi.fn(async () => {
      throw new ScreeningSourceBlockedError('详情读取受到限制')
    })

    await expect(screenAdvancedJobs(basic, settings, jobs, { loadDetails })).rejects.toThrow(
      '详情读取受到限制',
    )
    expect(loadDetails).toHaveBeenCalledOnce()
  })

  it('keeps missing recruiter activity as a review with the configured expectation', async () => {
    const settings = createDefaultSettings()
    settings.filter.maxInactiveDays = 7
    const jobs = [createJob()]
    const basic = screenBasicJobs('user-1', settings, jobs)

    const snapshot = await screenAdvancedJobs(basic, settings, jobs, {
      loadDetails: async () => ({
        jobDescription: '负责 Vue 开发',
        fullAddress: '上海市浦东新区',
        recruiterTitle: '技术负责人',
        isGoldHr: false,
      }),
    })

    expect(
      snapshot.decisions['boss::job-1'].find((item) => item.ruleId === 'activity'),
    ).toMatchObject({
      ruleId: 'activity',
      result: 'review',
      actualValue: '未提供',
      expectedValue: '最近 7 天内活跃',
    })
  })

  it.each([
    {
      rule: 'map' as const,
      configure: (settings: ReturnType<typeof createDefaultSettings>): void => {
        settings.filter.mapEnabled = true
      },
    },
    {
      rule: 'ai' as const,
      configure: (settings: ReturnType<typeof createDefaultSettings>): void => {
        settings.filter.aiEnabled = true
      },
    },
  ])('turns a thrown $rule evaluator into a review decision', async ({ rule, configure }) => {
    const settings = createDefaultSettings()
    configure(settings)
    const jobs = [createJob()]
    const basic = screenBasicJobs('user-1', settings, jobs)

    const snapshot = await screenAdvancedJobs(basic, settings, jobs, {
      loadDetails: async () => ({
        jobDescription: '负责 Vue 开发',
        fullAddress: '上海市浦东新区',
        recruiterTitle: '技术负责人',
        activeTime: Date.now(),
        isGoldHr: false,
      }),
      evaluateMap: async () => {
        throw new Error('地图服务超时')
      },
      evaluateAi: async () => {
        throw new Error('AI 服务超时')
      },
    })

    expect(snapshot.results['boss::job-1']).toBe('review')
    expect(snapshot.decisions['boss::job-1'].find((item) => item.ruleId === rule)).toMatchObject({
      ruleId: rule,
      result: 'review',
      actualValue: rule === 'map' ? '地图服务超时' : 'AI 服务超时',
      expectedValue: rule === 'map' ? '满足地图限制' : '达到 AI 筛选要求',
    })
  })
})

describe('screening snapshot validity', () => {
  it('invalidates results after settings or job list changes', () => {
    const settings = createDefaultSettings()
    const jobs = [createJob()]
    const snapshot = screenBasicJobs('user-1', settings, jobs)

    expect(isScreeningSnapshotCurrent(snapshot, 'user-1', settings, jobs)).toBe(true)

    const changedSettings = structuredClone(settings)
    changedSettings.filter.excludeHeadhunter = true
    expect(isScreeningSnapshotCurrent(snapshot, 'user-1', changedSettings, jobs)).toBe(false)

    const changedJobs = [...jobs, createJob({ key: 'boss::job-2', jobId: 'job-2' })]
    expect(isScreeningSnapshotCurrent(snapshot, 'user-1', settings, changedJobs)).toBe(false)

    const changedJobData = [createJob({ salary: '30-40K' })]
    expect(isScreeningSnapshotCurrent(snapshot, 'user-1', settings, changedJobData)).toBe(false)
  })
})

describe('screening configuration fingerprint', () => {
  it('includes AI filtering parameters and only the referenced model configuration', () => {
    const settings = createDefaultSettings()
    settings.ai.models = [
      {
        id: 'selected',
        name: '筛选模型',
        baseUrl: 'https://api.example.test/v1',
        model: 'model-a',
        apiKey: 'key-a',
      },
      {
        id: 'unused',
        name: '未使用模型',
        baseUrl: 'https://unused.example.test/v1',
        model: 'model-unused',
        apiKey: 'unused-key',
      },
    ]
    settings.ai.filteringModel = 'selected'

    const disabled = screeningConfigurationFingerprint(settings)
    settings.ai.models[0]!.model = 'model-b'
    expect(screeningConfigurationFingerprint(settings)).toBe(disabled)

    settings.filter.aiEnabled = true
    const enabled = screeningConfigurationFingerprint(settings)
    settings.ai.filteringPrompt = '新的筛选提示词'
    expect(screeningConfigurationFingerprint(settings)).not.toBe(enabled)

    const promptChanged = screeningConfigurationFingerprint(settings)
    settings.ai.filteringScore = 8
    expect(screeningConfigurationFingerprint(settings)).not.toBe(promptChanged)

    const thresholdChanged = screeningConfigurationFingerprint(settings)
    settings.ai.models[0]!.apiKey = 'key-b'
    expect(screeningConfigurationFingerprint(settings)).not.toBe(thresholdChanged)

    const selectedModelChanged = screeningConfigurationFingerprint(settings)
    settings.ai.models[1]!.model = 'does-not-affect-screening'
    expect(screeningConfigurationFingerprint(settings)).toBe(selectedModelChanged)
  })
})
