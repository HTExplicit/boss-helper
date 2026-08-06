export type JobRelevanceInput = {
  jobName?: string
  skills?: readonly string[]
  industry?: string
}

export type JobRelevanceResult = {
  relevant: boolean
  score: number
  positiveSignals: string[]
  negativeSignals: string[]
}

type ExpectedPosition = {
  id?: number | string
  position?: number | string
}

const IT_OPERATIONS_POSITIONS = new Set([100401, 100402])

const positiveSignals = [
  ['运维', 4],
  ['系统运维', 3],
  ['应用运维', 3],
  ['网络运维', 3],
  ['大数据运维', 3],
  ['安全运维', 3],
  ['系统管理员', 4],
  ['网络管理员', 4],
  ['数据库管理员', 4],
  ['IT技术支持', 3],
  ['系统集成', 3],
  ['Linux', 2],
  ['Docker', 2],
  ['Kubernetes', 2],
  ['K8S', 2],
  ['Zabbix', 2],
  ['Prometheus', 2],
  ['数据库', 2],
  ['服务器', 2],
  ['网络', 2],
  ['系统', 2],
  ['实施', 2],
  ['技术支持', 2],
  ['IT', 2],
  ['DBA', 2],
  ['Nginx', 1],
  ['MySQL', 1],
  ['Redis', 1],
  ['Shell', 1],
  ['Grafana', 1],
  ['云计算', 1],
  ['计算机软件', 1],
  ['计算机服务', 1],
  ['信息安全', 1],
] as const

const negativeSignals = [
  ['风电', 4],
  ['光伏', 4],
  ['短视频', 4],
  ['审核', 4],
  ['风机', 3],
  ['新能源', 1],
  ['电气', 1],
  ['机械', 1],
  ['电力', 1],
  ['水电', 1],
  ['变电', 1],
  ['暖通', 1],
  ['电梯', 1],
  ['物业', 1],
  ['直播', 3],
  ['主播', 3],
  ['剪辑', 3],
  ['客服', 3],
  ['销售', 3],
  ['设备', 2],
  ['运营', 2],
  ['产品', 2],
  ['需求分析', 2],
  ['视频', 2],
] as const

function normalizePosition(position: number | string | undefined): number | null {
  if (position == null || position === '') return null
  const value = Number(position)
  return Number.isInteger(value) ? value : null
}

export function isItOperationsPosition(position: number | string | undefined): boolean {
  const normalized = normalizePosition(position)
  return normalized != null && IT_OPERATIONS_POSITIONS.has(normalized)
}

export function buildExpectedPositionMap(
  expectList: readonly ExpectedPosition[],
): Map<number, number> {
  const positions = new Map<number, number>()
  for (const expected of expectList) {
    const id = normalizePosition(expected.id)
    const position = normalizePosition(expected.position)
    if (id != null && position != null) positions.set(id, position)
  }
  return positions
}

function hasSignal(text: string, signal: string): boolean {
  if (/^[a-z0-9]+$/i.test(signal)) {
    const escaped = signal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(text)
  }
  return text.toLowerCase().includes(signal.toLowerCase())
}

export function scoreItOperationsJob(input: JobRelevanceInput): JobRelevanceResult {
  const text = [input.jobName, input.industry, ...(input.skills ?? [])]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')

  const positive = positiveSignals.filter(([signal]) => hasSignal(text, signal))
  const negative = negativeSignals.filter(([signal]) => hasSignal(text, signal))
  const score =
    positive.reduce((total, [, weight]) => total + weight, 0) -
    negative.reduce((total, [, weight]) => total + weight, 0)

  return {
    relevant: score >= 3,
    score,
    positiveSignals: positive.map(([signal]) => signal),
    negativeSignals: negative.map(([signal]) => signal),
  }
}
