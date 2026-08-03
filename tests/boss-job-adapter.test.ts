import { describe, expect, it } from 'vitest'

import { convertBossJob } from '@/entrypoints/boss/jobAdapter'
import type { BossZpJobItemData } from '@/entrypoints/boss/types'

describe('convertBossJob', () => {
  it('preserves the real company, recruiter and contact identifiers', () => {
    const raw = {
      encryptJobId: 'job-1',
      encryptBrandId: 'brand-1',
      encryptBossId: 'boss-1',
      contact: true,
      jobName: '前端工程师',
      jobExperience: '3-5年',
      jobDegree: '本科',
      salaryDesc: '15-25K',
      cityName: '上海',
      areaDistrict: '浦东新区',
      businessDistrict: '张江',
      skills: ['Vue'],
      jobLabels: ['3-5年', '本科'],
      welfareList: ['双休'],
      bossName: '王经理',
      bossTitle: '技术负责人',
      bossAvatar: 'avatar.png',
      bossCert: 1,
      bossOnline: true,
      goldHunter: 0,
      brandName: '示例科技',
      brandLogo: 'logo.png',
      brandScaleName: '100-499人',
      brandIndustry: '互联网',
      brandStageName: 'B轮',
    } as BossZpJobItemData

    const job = convertBossJob(raw)

    expect(job).toMatchObject({
      jobId: 'job-1',
      brandId: 'brand-1',
      bossId: 'boss-1',
      contact: true,
    })
  })

  it('normalizes drifted card fields before they reach screening', () => {
    const raw = {
      encryptJobId: 'job-2',
      encryptBrandId: 'brand-2',
      encryptBossId: 'boss-2',
      contact: 1,
      jobName: null,
      jobLabels: ['3-5年', null, 42],
      skills: ['Vue', undefined, { name: 'TypeScript' }],
      welfareList: '双休',
      gps: { longitude: 'not-a-number', latitude: 31.2 },
      lastModifyTime: 'yesterday',
      bossCert: undefined,
      goldHunter: undefined,
      bossOnline: 'yes',
    } as unknown as BossZpJobItemData

    const job = convertBossJob(raw)

    expect(job).toMatchObject({
      key: 'boss::job-2',
      jobName: '',
      positionName: '',
      contact: false,
      experienceName: '3-5年',
      degreeName: '学历不限',
      showSkills: ['Vue'],
      jobLabels: ['3-5年'],
      skills: ['Vue'],
      welfareList: [],
      activeTime: undefined,
      activeTimeStr: undefined,
      addressCoords: undefined,
      boss: {
        name: '',
        title: '',
        avatar: '',
        certificated: false,
        isHeadhunter: false,
        isFriend: false,
        isOnline: false,
      },
      brand: {
        name: '',
        logo: '',
        scale: '',
        industry: '',
      },
    })
  })
})
