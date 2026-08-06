export type BossExpectation = {
  encryptId: string
  id?: number | string
  location?: number | string
  locationName?: string
  position?: number | string
  positionName?: string
}

export type NativeBossExpectation = {
  expectList?: BossExpectation[]
  onSelectExpect?: (expectation: BossExpectation, disabled: boolean) => unknown
}

export type NativeBossJobSearch = {
  onSearchChange?: (formData: { query: string }) => unknown
}

export type BossExpectationInfo = {
  mixExpect?: { encryptExpectId?: string } | null
  expectList?: BossExpectation[]
}

export type BossOperationsSourceResult = {
  selected: boolean
  searched: boolean
  expectation: BossExpectation | null
}

type VueComponentLike = {
  $children?: VueComponentLike[]
  expectList?: BossExpectation[]
  expectInfo?: BossExpectationInfo
  onSelectExpect?: NativeBossExpectation['onSelectExpect']
  onSearchChange?: NativeBossJobSearch['onSearchChange']
}

const OPERATIONS_POSITION_CODES = new Set([100401, 100402])
const OPERATIONS_NAME_PATTERN =
  /(?:运维|系统管理员|网络管理员|数据库管理员|IT技术支持|技术支持|系统集成|devops)/i
const EXCLUDED_OPERATIONS_NAME_PATTERN =
  /(?:风电|光伏|风机|短视频|视频审核|内容审核|直播|主播|机械设备|电气设备|设备运维)/i

function normalize(value: number | string | undefined): string {
  return value == null ? '' : String(value).trim().toLocaleLowerCase()
}

function normalizeCode(value: number | string | undefined): number | null {
  const normalized = normalize(value)
  if (!normalized || !/^\d+$/.test(normalized)) return null
  const code = Number(normalized)
  return Number.isInteger(code) ? code : null
}

function hasLocation(item: BossExpectation): boolean {
  return item.location != null || Boolean(item.locationName?.trim())
}

function matchesLocation(item: BossExpectation, currentCity: number | string): boolean {
  const city = normalize(currentCity)
  if (!city) return false

  const locationCode = normalize(item.location)
  const locationName = normalize(item.locationName)
  return city === locationCode || city === locationName
}

function scopeExpectations(
  expectations: BossExpectation[],
  currentCity: number | string,
): BossExpectation[] | null {
  const city = normalize(currentCity)
  if (!city) {
    const knownLocations = new Set(
      expectations.filter(hasLocation).map((item) => normalize(item.location ?? item.locationName)),
    )
    return knownLocations.size > 1 ? null : expectations
  }

  const sameCity = expectations.filter((item) => matchesLocation(item, currentCity))
  if (sameCity.length > 0) return sameCity

  // If the page exposes no location metadata, there is no safe way to scope it.
  return expectations.some(hasLocation) ? null : expectations
}

function walkVueComponents(
  roots: readonly unknown[],
  predicate: (component: VueComponentLike) => boolean,
): VueComponentLike | null {
  const queue = roots.slice()
  const seen = new Set<object>()
  let visited = 0

  while (queue.length > 0 && visited < 500) {
    const candidate = queue.shift()
    if (candidate == null || typeof candidate !== 'object') continue
    const component = candidate as VueComponentLike & {
      $parent?: VueComponentLike
      $root?: VueComponentLike
    }
    if (seen.has(component)) continue
    seen.add(component)
    visited += 1

    if (predicate(component)) return component
    if (Array.isArray(component.$children)) queue.push(...component.$children)
    if (component.$parent) queue.push(component.$parent)
    if (component.$root) queue.push(component.$root)
  }

  return null
}

export function findBossNativeExpectation(roots: readonly unknown[]): NativeBossExpectation | null {
  const component = walkVueComponents(roots, (candidate) => {
    const list = candidate.expectList ?? candidate.expectInfo?.expectList
    return Array.isArray(list) && typeof candidate.onSelectExpect === 'function'
  })
  if (!component) return null

  const list = component.expectList ?? component.expectInfo?.expectList
  if (!Array.isArray(list) || typeof component.onSelectExpect !== 'function') return null
  if (component.expectList) return component as NativeBossExpectation

  return {
    expectList: list,
    onSelectExpect: component.onSelectExpect.bind(component),
  }
}

export function findBossNativeJobSearch(roots: readonly unknown[]): NativeBossJobSearch | null {
  const component = walkVueComponents(
    roots,
    (candidate) => typeof candidate.onSearchChange === 'function',
  )
  return component ? (component as NativeBossJobSearch) : null
}

export function isBossOperationsExpectation(expectation: BossExpectation): boolean {
  const name = expectation.positionName?.trim() ?? ''
  if (EXCLUDED_OPERATIONS_NAME_PATTERN.test(name)) return false

  const positionCode = normalizeCode(expectation.position)
  return positionCode != null && OPERATIONS_POSITION_CODES.has(positionCode)
    ? true
    : OPERATIONS_NAME_PATTERN.test(name)
}

function operationsRank(expectation: BossExpectation): number {
  const positionCode = normalizeCode(expectation.position)
  const name = expectation.positionName?.trim() ?? ''
  let rank = 0

  if (positionCode === 100401) rank += 100
  else if (positionCode === 100402) rank += 90
  if (name === '运维工程师') rank += 30
  else if (/运维/i.test(name)) rank += 20
  if (/系统管理员|网络管理员|数据库管理员/i.test(name)) rank += 15
  if (/技术支持|系统集成/i.test(name)) rank += 10

  return rank
}

export function chooseBossExpectation(
  expectationInfo: BossExpectationInfo,
  currentCity: number | string,
): BossExpectation | null {
  if (expectationInfo.mixExpect?.encryptExpectId) return null

  const expectations = (expectationInfo.expectList ?? []).filter((item) => item.encryptId)
  if (expectations.length === 0) return null

  const candidates = scopeExpectations(expectations, currentCity)
  if (!candidates || candidates.length === 0) return null

  return candidates.reduce((best, item) => {
    const bestLength = best.positionName?.trim().length ?? Number.POSITIVE_INFINITY
    const itemLength = item.positionName?.trim().length ?? Number.POSITIVE_INFINITY
    return itemLength < bestLength ? item : best
  })
}

export function chooseBossOperationsExpectation(
  expectationInfo: BossExpectationInfo,
  currentCity: number | string,
): BossExpectation | null {
  if (expectationInfo.mixExpect?.encryptExpectId) return null

  const operations = (expectationInfo.expectList ?? []).filter(
    (item) => item.encryptId && isBossOperationsExpectation(item),
  )
  const candidates = scopeExpectations(operations, currentCity)
  if (!candidates || candidates.length === 0) return null

  return candidates.slice().sort((left, right) => {
    const rankDiff = operationsRank(right) - operationsRank(left)
    if (rankDiff !== 0) return rankDiff
    return (
      (left.positionName?.trim().length ?? Number.POSITIVE_INFINITY) -
      (right.positionName?.trim().length ?? Number.POSITIVE_INFINITY)
    )
  })[0]
}

export function getBossExpectationOptions(expectations: BossExpectation[]) {
  return expectations
    .filter((item) => item.encryptId)
    .map((item) => ({
      label: [item.locationName, item.positionName].filter(Boolean).join(' · '),
      value: item.encryptId,
    }))
}

export function selectBossExpectation(
  nativeExpectation: NativeBossExpectation,
  encryptId: string,
): boolean {
  const expectation = nativeExpectation.expectList?.find((item) => item.encryptId === encryptId)
  if (!expectation || typeof nativeExpectation.onSelectExpect !== 'function') return false

  nativeExpectation.onSelectExpect.call(nativeExpectation, expectation, false)
  return true
}

export function searchBossJobs(nativeJobs: NativeBossJobSearch, query: string): boolean {
  const normalizedQuery = query.trim()
  if (!normalizedQuery || typeof nativeJobs.onSearchChange !== 'function') return false

  nativeJobs.onSearchChange.call(nativeJobs, { query: normalizedQuery })
  return true
}

/**
 * Prefer the platform's own expectation selector. Keyword search is only a
 * fallback because it broadens results more aggressively than an expectation.
 */
export function applyBossOperationsSource(
  expectationInfo: BossExpectationInfo,
  currentCity: number | string,
  nativeExpectation?: NativeBossExpectation,
  nativeJobs?: NativeBossJobSearch,
  query = '运维工程师',
): BossOperationsSourceResult {
  const expectation = chooseBossOperationsExpectation(expectationInfo, currentCity)
  const selected =
    expectation != null && nativeExpectation != null
      ? selectBossExpectation(nativeExpectation, expectation.encryptId)
      : false
  const searched = !selected && nativeJobs != null ? searchBossJobs(nativeJobs, query) : false

  return { selected, searched, expectation }
}
