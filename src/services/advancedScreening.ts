import { createOpenAI } from '@ai-sdk/openai'
import { generateText } from 'ai'

import { parseFiltering } from '@/composables/useApplying/utils'
import type { ScreeningJob, ScreeningJobDetails } from '@/domain/filtering'
import type { SettingsV2 } from '@/domain/settings'

export type JsonFetch = (url: URL) => Promise<unknown>
export type AiTextGenerator = (
  model: SettingsV2['ai']['models'][number],
  prompt: string,
  system: string,
) => Promise<string>

const fetchJson: JsonFetch = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

function objectValue(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') throw new Error('服务返回格式无效')
  return value as Record<string, unknown>
}

async function geocode(address: string, key: string, request: JsonFetch): Promise<string> {
  const url = new URL('https://restapi.amap.com/v3/geocode/geo')
  url.search = new URLSearchParams({ address, output: 'JSON', key }).toString()
  const data = objectValue(await request(url))
  const first = Array.isArray(data.geocodes) ? objectValue(data.geocodes[0]) : null
  if (data.status !== '1' || !first || typeof first.location !== 'string') {
    throw new Error(typeof data.info === 'string' ? data.info : '地址解析失败')
  }
  return first.location
}

async function distance(
  origin: string,
  destination: string,
  type: 0 | 1 | 3,
  key: string,
  request: JsonFetch,
): Promise<{ distance: number; duration: number }> {
  const url = new URL('https://restapi.amap.com/v3/distance')
  url.search = new URLSearchParams({
    origins: origin,
    destination,
    type: String(type),
    output: 'JSON',
    key,
  }).toString()
  const data = objectValue(await request(url))
  const first = Array.isArray(data.results) ? objectValue(data.results[0]) : null
  const distanceValue = Number(first?.distance)
  const durationValue = Number(first?.duration ?? 0)
  if (data.status !== '1' || !first || !Number.isFinite(distanceValue)) {
    throw new Error(typeof data.info === 'string' ? data.info : '距离计算失败')
  }
  return { distance: distanceValue, duration: durationValue }
}

function formatMeasurement(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '')
}

export async function evaluateMapScreening(
  job: ScreeningJob,
  details: ScreeningJobDetails,
  settings: SettingsV2,
  request: JsonFetch = fetchJson,
): Promise<{ pass: boolean; reason: string }> {
  const map = settings.filter.map
  const destination = job.coordinates
    ? `${job.coordinates[0]},${job.coordinates[1]}`
    : await geocode(details.fullAddress, map.apiKey, request)

  const needStraight = map.maxStraightKm != null
  const needDriving = map.maxDrivingKm != null || map.maxDrivingMinutes != null
  const needWalking = map.maxWalkingKm != null || map.maxWalkingMinutes != null
  const [straight, driving, walking] = await Promise.all([
    needStraight ? distance(map.origin, destination, 0, map.apiKey, request) : null,
    needDriving ? distance(map.origin, destination, 1, map.apiKey, request) : null,
    needWalking ? distance(map.origin, destination, 3, map.apiKey, request) : null,
  ])

  const checks: Array<{ label: string; value: number; limit: number; unit: string }> = []
  if (straight && map.maxStraightKm != null) {
    checks.push({
      label: '直线距离',
      value: straight.distance / 1000,
      limit: map.maxStraightKm,
      unit: 'km',
    })
  }
  if (driving && map.maxDrivingKm != null) {
    checks.push({
      label: '驾车距离',
      value: driving.distance / 1000,
      limit: map.maxDrivingKm,
      unit: 'km',
    })
  }
  if (driving && map.maxDrivingMinutes != null) {
    checks.push({
      label: '驾车时长',
      value: driving.duration / 60,
      limit: map.maxDrivingMinutes,
      unit: '分钟',
    })
  }
  if (walking && map.maxWalkingKm != null) {
    checks.push({
      label: '步行距离',
      value: walking.distance / 1000,
      limit: map.maxWalkingKm,
      unit: 'km',
    })
  }
  if (walking && map.maxWalkingMinutes != null) {
    checks.push({
      label: '步行时长',
      value: walking.duration / 60,
      limit: map.maxWalkingMinutes,
      unit: '分钟',
    })
  }

  const failed = checks.find((check) => check.value > check.limit)
  if (failed) {
    return {
      pass: false,
      reason: `${failed.label} ${formatMeasurement(failed.value)} ${failed.unit}，超过上限 ${formatMeasurement(failed.limit)} ${failed.unit}`,
    }
  }
  return { pass: true, reason: '地图筛选通过' }
}

const defaultGenerate: AiTextGenerator = async (model, prompt, system) => {
  const provider = createOpenAI({
    baseURL: model.baseUrl,
    apiKey: model.apiKey,
  })
  const response = await generateText({
    model: provider.chat(model.model),
    system,
    prompt,
  })
  return response.text
}

const DEFAULT_AI_SYSTEM =
  '评估岗位匹配度，只返回 JSON：{"positive":[{"reason":"...","score":0}],"negative":[{"reason":"...","score":0}]}。score 使用绝对分值。'

export async function evaluateAiScreening(
  job: ScreeningJob,
  details: ScreeningJobDetails,
  settings: SettingsV2,
  generate: AiTextGenerator = defaultGenerate,
): Promise<{ pass: boolean; reason: string }> {
  const model = settings.ai.models.find((item) => item.id === settings.ai.filteringModel)
  if (!model) throw new Error('AI 筛选模型不存在')
  const prompt = JSON.stringify({
    jobName: job.jobName,
    companyName: job.companyName,
    salary: job.salary,
    experience: job.experience,
    education: job.education,
    skills: job.skills,
    benefits: job.benefits,
    jobDescription: details.jobDescription,
    address: details.fullAddress,
    recruiterTitle: details.recruiterTitle,
  })
  const text = await generate(
    model,
    prompt,
    settings.ai.filteringPrompt.trim() || DEFAULT_AI_SYSTEM,
  )
  const parsed = parseFiltering(text)
  if (!parsed.res || (!Array.isArray(parsed.res.positive) && !Array.isArray(parsed.res.negative))) {
    throw new Error('AI 筛选返回格式无效')
  }
  return {
    pass: parsed.rating >= settings.ai.filteringScore,
    reason: parsed.message,
  }
}

export interface AiGreetingContext {
  jobName: string
  companyName: string
  recruiterTitle: string
}

export async function generateAiGreeting(
  context: AiGreetingContext,
  settings: SettingsV2,
  generate: AiTextGenerator = defaultGenerate,
): Promise<string> {
  const model = settings.ai.models.find((item) => item.id === settings.ai.greetingModel)
  if (!model) throw new Error('AI 招呼语模型不存在')
  const message = await generate(
    model,
    JSON.stringify(context),
    settings.ai.greetingPrompt.trim() || '生成一条简短、专业的求职招呼语，只返回正文。',
  )
  const trimmed = message.trim()
  if (!trimmed) throw new Error('AI 招呼语为空')
  return trimmed
}
