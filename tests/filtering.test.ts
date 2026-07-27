import { describe, expect, it } from 'vitest'

import {
  evaluateKeywordRule,
  isScreeningSnapshotCurrent,
  screenAdvancedJobs,
  screenBasicJobs,
  type ScreeningJob,
} from '@/domain/filtering'
import { createDefaultSettings } from '@/domain/settings'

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
    expect(evaluateKeywordRule('job-title', '岗位名', rule, text).result).toBe(result)
  })

  it('fails closed when an enabled rule has no keywords', () => {
    expect(
      evaluateKeywordRule(
        'job-title',
        '岗位名',
        { enabled: true, mode: 'include', match: 'any', keywords: [' ', ''] },
        ['Vue'],
      ),
    ).toMatchObject({
      result: 'error',
      ruleId: 'job-title',
      reason: '岗位名已启用，但关键词为空',
    })
  })
})

describe('screenBasicJobs', () => {
  it('uses inclusive range boundaries', () => {
    const settings = createDefaultSettings()
    settings.filter.salary = { enabled: true, min: 25, max: 30 }
    settings.filter.companySize = { enabled: true, min: 499, max: 1000 }

    const snapshot = screenBasicJobs('user-1', settings, [createJob()])

    expect(snapshot.results['boss::job-1']).toBe('pass')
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

  it('fails closed when a required card value cannot be parsed', () => {
    const settings = createDefaultSettings()
    settings.filter.salary = { enabled: true, min: 10, max: 20 }

    const snapshot = screenBasicJobs('user-1', settings, [createJob({ salary: '面议' })])

    expect(snapshot.results['boss::job-1']).toBe('error')
    expect(snapshot.decisions['boss::job-1'].at(-1)?.reason).toContain('无法解析')
  })
})

describe('screenAdvancedJobs', () => {
  it('fails closed when enabled advanced filtering cannot load details', async () => {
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

    expect(snapshot.results['boss::job-1']).toBe('error')
    expect(snapshot.decisions['boss::job-1'].at(-1)).toMatchObject({
      ruleId: 'job-detail',
      reason: '岗位详情获取失败: 详情超时',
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
  ])('turns a thrown $rule evaluator into a closed error decision', async ({ rule, configure }) => {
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

    expect(snapshot.results['boss::job-1']).toBe('error')
    expect(snapshot.decisions['boss::job-1'].at(-1)).toMatchObject({
      ruleId: rule,
      result: 'error',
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
