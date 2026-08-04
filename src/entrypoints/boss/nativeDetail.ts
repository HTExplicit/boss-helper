import { RiskControlError } from '@/composables/useApplying/deliverError'

import { refreshBossGatewayToken } from './gatewayToken'
import { bossRequestGate } from './riskControl'
import { BossZpDetailData, BossZpJobItemData } from './types'

export type NativeBossJobView = {
  currentJob: BossZpJobItemData
  jobDetail: BossZpDetailData
  seenJobIds?: string[]
  loadJobDetail: () => Promise<unknown>
}

function matchesJob(detail: BossZpDetailData | undefined, job: BossZpJobItemData): boolean {
  return detail?.jobInfo?.encryptId === job.encryptJobId && detail?.lid === job.lid
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message)
  }
  return String(error)
}

function tripNativeDetail(error: unknown): RiskControlError {
  const blocked =
    error instanceof RiskControlError
      ? error
      : new RiskControlError(
          `BOSS 原生岗位详情请求失败：${errorMessage(error)}，已停止本页后续自动请求`,
          { cause: error },
        )
  bossRequestGate.trip(blocked)
  return blocked
}

export async function loadBossJobDetailThroughNativeView(
  view: NativeBossJobView,
  job: BossZpJobItemData,
): Promise<BossZpDetailData> {
  if (matchesJob(view.jobDetail, job)) return view.jobDetail

  return bossRequestGate.run(async () => {
    try {
      await refreshBossGatewayToken()
      view.currentJob = job
      view.seenJobIds ??= []
      if (!view.seenJobIds.includes(job.encryptJobId)) {
        view.seenJobIds.push(job.encryptJobId)
      }
      await view.loadJobDetail()
      if (!matchesJob(view.jobDetail, job)) {
        throw new Error('返回详情为空或与请求岗位不匹配')
      }
      return view.jobDetail
    } catch (error) {
      throw tripNativeDetail(error)
    }
  })
}
