import type { JobData } from '@/composables/useHelper'

import type { BossZpJobItemData } from './types'

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function textList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

function formatActiveTime(timestamp: number): string {
  const diff = Date.now() - timestamp
  const day = 24 * 60 * 60 * 1000

  if (diff < day) return '今日活跃'
  if (diff < 2 * day) return '昨日活跃'
  if (diff < 7 * day) return '本周活跃'
  if (diff < 30 * day) return '本月活跃'
  return '较久未活跃'
}

export function convertBossJob(item: BossZpJobItemData): JobData {
  const jobId = text(item.encryptJobId)
  const brandId = text(item.encryptBrandId)
  const bossId = text(item.encryptBossId)
  const jobName = text(item.jobName)
  const jobLabels = textList(item.jobLabels)
  const skills = textList(item.skills)
  const welfareList = textList(item.welfareList)
  const activeTime =
    typeof item.lastModifyTime === 'number' && Number.isFinite(item.lastModifyTime)
      ? item.lastModifyTime
      : undefined
  const longitude = item.gps?.longitude
  const latitude = item.gps?.latitude
  const addressCoords =
    Number.isFinite(longitude) && Number.isFinite(latitude)
      ? ([longitude, latitude] as [number, number])
      : undefined

  return {
    key: `boss::${jobId}`,
    jobId,
    brandId,
    bossId,
    contact: item.contact === true,
    link: `https://www.zhipin.com/job_detail/${jobId}.html`,
    jobName,
    positionName: jobName,
    jobDescription: '',
    experienceName: text(item.jobExperience) || jobLabels[0] || '经验不限',
    degreeName: text(item.jobDegree) || '学历不限',
    salary: text(item.salaryDesc),
    address: [item.cityName, item.areaDistrict, item.businessDistrict]
      .map(text)
      .filter(Boolean)
      .join('-'),
    addressCoords,
    showSkills: skills,
    jobLabels,
    skills,
    activeTime,
    activeTimeStr: activeTime == null ? undefined : formatActiveTime(activeTime),
    welfareList,
    boss: {
      link: `https://www.zhipin.com/boss_detail/${bossId}.html`,
      name: text(item.bossName),
      title: text(item.bossTitle),
      avatar: text(item.bossAvatar),
      certificated: typeof item.bossCert === 'number' && item.bossCert > 0,
      isHeadhunter: item.goldHunter === 1,
      isFriend: item.contact === true,
      isOnline: item.bossOnline === true,
    },
    brand: {
      link: `https://www.zhipin.com/gongsi/${brandId}.html`,
      name: text(item.brandName),
      logo: text(item.brandLogo),
      scale: text(item.brandScaleName),
      industry: text(item.brandIndustry),
      stageName: text(item.brandStageName),
      introduce: '',
      labels: [],
    },
  }
}
