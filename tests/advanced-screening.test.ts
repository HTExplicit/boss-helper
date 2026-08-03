import { describe, expect, it, vi } from 'vitest'

import type { ScreeningJob, ScreeningJobDetails } from '@/domain/filtering'
import { createDefaultSettings } from '@/domain/settings'
import {
  evaluateAiScreening,
  evaluateMapScreening,
  generateAiGreeting,
  type JsonFetch,
} from '@/services/advancedScreening'

const job: ScreeningJob = {
  key: 'boss::job-1',
  jobId: 'job-1',
  brandId: 'brand-1',
  bossId: 'boss-1',
  contact: false,
  jobName: '前端工程师',
  companyName: '示例科技',
  salary: '15-25K',
  companySize: '100-499人',
  experience: '3-5年',
  education: '本科',
  industry: '互联网',
  financingStage: 'B轮',
  skills: ['Vue'],
  benefits: ['双休'],
  recruiterOnline: true,
  recruiterTitle: '技术负责人',
  isHeadhunter: false,
}

const details: ScreeningJobDetails = {
  jobDescription: '负责 Vue 与 TypeScript 开发',
  fullAddress: '上海市浦东新区',
  recruiterTitle: '技术负责人',
  activeTime: Date.now(),
  isGoldHr: false,
}

describe('evaluateMapScreening', () => {
  it('geocodes the job and excludes it when an enabled distance limit is exceeded', async () => {
    const settings = createDefaultSettings()
    settings.filter.mapEnabled = true
    settings.filter.map.apiKey = 'test-key'
    settings.filter.map.origin = '121.47,31.23'
    settings.filter.map.maxDrivingKm = 10
    const request = vi
      .fn<JsonFetch>()
      .mockResolvedValueOnce({
        status: '1',
        geocodes: [{ location: '121.70,31.20' }],
      })
      .mockResolvedValueOnce({
        status: '1',
        results: [{ distance: '12500', duration: '1800' }],
      })

    const result = await evaluateMapScreening(job, details, settings, request)

    expect(result).toEqual({ pass: false, reason: '驾车距离 12.5 km，超过上限 10 km' })
    expect(request).toHaveBeenCalledTimes(2)
    expect(request.mock.calls[1]?.[0].toString()).toContain('type=1')
  })
})

describe('evaluateAiScreening', () => {
  it('uses the configured model and applies the existing positive/negative score threshold', async () => {
    const settings = createDefaultSettings()
    settings.filter.aiEnabled = true
    settings.ai.filteringModel = 'model-1'
    settings.ai.filteringScore = 10
    settings.ai.models.push({
      id: 'model-1',
      name: '筛选模型',
      baseUrl: 'https://api.example.test/v1',
      model: 'example-model',
      apiKey: 'secret',
    })
    const generate = vi.fn().mockResolvedValue(
      JSON.stringify({
        positive: [{ reason: '技术栈匹配', score: 8 }],
        negative: [{ reason: '通勤较远', score: 2 }],
      }),
    )

    const result = await evaluateAiScreening(job, details, settings, generate)

    expect(result.pass).toBe(false)
    expect(result.reason).toContain('分数6')
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'model-1' }),
      expect.stringContaining('前端工程师'),
      expect.any(String),
    )
  })
})

describe('generateAiGreeting', () => {
  it('uses the greeting model and returns a trimmed message', async () => {
    const settings = createDefaultSettings()
    settings.ai.greetingEnabled = true
    settings.ai.greetingModel = 'model-1'
    settings.ai.greetingPrompt = '生成简短、专业的招呼语'
    settings.ai.models.push({
      id: 'model-1',
      name: '招呼语模型',
      baseUrl: 'https://api.example.test/v1',
      model: 'example-model',
      apiKey: 'secret',
    })
    const generate = vi.fn().mockResolvedValue('  您好，我对这个岗位很感兴趣。  ')

    await expect(
      generateAiGreeting(
        { jobName: job.jobName, companyName: job.companyName, recruiterTitle: job.recruiterTitle },
        settings,
        generate,
      ),
    ).resolves.toBe('您好，我对这个岗位很感兴趣。')
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'model-1' }),
      expect.stringContaining('前端工程师'),
      '生成简短、专业的招呼语',
    )
  })
})
