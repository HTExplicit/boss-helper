// import axios from 'axios'

import {
  GreetError,
  BossHelperError,
  LimitError,
  PublishError,
  RateLimitError,
  RiskControlError,
  UnknownDeliveryResultError,
} from '@/composables/useApplying/deliverError'
import { calculateFileMD5 } from '@/utils/file'
import { logger } from '@/utils/logger'

import { createBossRequestHeaders } from './requestContext'
import { bossRequestGate, requestBossJson } from './riskControl'
import { BossZpBossData, BossZpDetailData } from './types'

// const { userInfo } = useStore()
const toast = useToast()
export const sameCompanyKey = 'local:sameCompany'
export const sameHrKey = 'local:sameHr'

type ChatReminderButton = {
  actionType?: number | string
}

type ChatReminderDialog = {
  ba?: string
  buttonList?: ChatReminderButton[]
  content?: string
}

export type PublishRequestResult = {
  deliveryConfirmed: boolean
  reminderAcknowledged: boolean
  message?: string
}

type PublishRequestParams = Record<string, string>

function getRemainingChatOpportunities(content: string): number | null {
  const match = content.match(/(?:还剩|剩余)\s*(\d+)\s*次沟通机会/)
  if (!match) return null
  const remaining = Number.parseInt(match[1], 10)
  return Number.isFinite(remaining) ? remaining : null
}

function createReminderConfirmAction(dialog: ChatReminderDialog): Record<string, string> {
  let action: Record<string, string> = {}
  if (dialog.ba) {
    try {
      const decoded = JSON.parse(decodeURIComponent(dialog.ba))
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
        action = Object.fromEntries(
          Object.entries(decoded).map(([key, value]) => [key, String(value)]),
        )
      }
    } catch (error) {
      logger.warn('BOSS 沟通提醒埋点参数无法解析，使用基础确认参数', error)
    }
  }

  const buttons = dialog.buttonList ?? []
  const confirmButton = buttons.length === 2 ? buttons[1] : buttons[0]
  if (confirmButton?.actionType != null) {
    action.p8 = String(confirmButton.actionType)
  }
  action.action = 'addf-limit-popup-connect'
  return action
}

async function postChatReminderAction(action: Record<string, string>): Promise<void> {
  const headers = createBossRequestHeaders()
  const response = await requestBossJson<{ code?: number; message?: string }>(() =>
    fetch('https://www.zhipin.com/wapi/zpCommon/actionLog/geek/chatremind.json', {
      body: new URLSearchParams(action),
      credentials: 'same-origin',
      headers: {
        ...headers,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      method: 'POST',
    }),
  )
  if (Number(response?.code ?? 0) !== 0) {
    throw new UnknownDeliveryResultError(
      `BOSS 120 次沟通提醒确认失败：${response?.message || '未知错误'}`,
    )
  }
}

export async function acknowledgeChatReminder(dialog: ChatReminderDialog): Promise<void> {
  await postChatReminderAction({
    ...(dialog.ba ? { ba: dialog.ba } : {}),
    action: 'addf-limit-popup-c',
  })
  await postChatReminderAction(createReminderConfirmAction(dialog))
}

export async function getJobDetail(params: {
  securityId: string
  encryptJobId: string
  lid: string
}): Promise<{
  code: number
  message: string
  zpData: BossZpDetailData
}> {
  const headers = createBossRequestHeaders()
  if (!headers.zp_token) {
    toast.add({
      title: '没有获取到token,请刷新重试',
      color: 'error',
    })
    throw new PublishError('没有获取到token')
  }
  const url = new URL('https://www.zhipin.com/wapi/zpgeek/job/detail.json')
  url.searchParams.set('securityId', params.securityId)
  url.searchParams.set('lid', params.lid)
  url.searchParams.set('_', String(Date.now()))

  try {
    const response = await requestBossJson<{
      code: number
      message: string
      zpData: BossZpDetailData
    }>(() =>
      fetch(url.toString(), {
        credentials: 'same-origin',
        headers,
        signal: AbortSignal.timeout(5000),
      }),
    )
    if (
      response.code === 0 &&
      response.zpData &&
      (response.zpData.jobInfo.encryptId !== params.encryptJobId ||
        response.zpData.lid !== params.lid)
    ) {
      const blocked = new RiskControlError('岗位详情响应与请求岗位不匹配，已停止本页后续自动请求')
      bossRequestGate.trip(blocked)
      throw blocked
    }
    return response
  } catch (error) {
    if (error instanceof BossHelperError) throw error
    const blocked = new RiskControlError(
      `岗位详情请求异常，已停止本页后续自动请求: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    )
    bossRequestGate.trip(blocked)
    throw blocked
  }
}

async function sendPublishRequest(
  data: { securityId: string; encryptJobId: string; lid: string },
  params: PublishRequestParams,
  reminderRetry: boolean,
): Promise<PublishRequestResult> {
  const url = new URL('https://www.zhipin.com/wapi/zpgeek/friend/add.json')
  Object.entries({
    securityId: data.securityId,
    jobId: data.encryptJobId,
    lid: data.lid,
  }).forEach(([key, value]) => url.searchParams.append(key, String(value)))

  const headers = createBossRequestHeaders()
  if (!headers.zp_token) {
    toast.add({
      title: '没有获取到token,请刷新重试',
      color: 'error',
    })
    throw new PublishError('没有获取到token')
  }
  try {
    const res: any = await requestBossJson(() =>
      fetch(url, {
        body: new URLSearchParams(params),
        credentials: 'same-origin',
        headers: {
          ...headers,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        method: 'POST',
      }),
    )

    if (res.code === 1) {
      const dialog = (res?.zpData?.bizData?.chatRemindDialog ?? {}) as ChatReminderDialog
      const content = String(dialog.content || res.message || '未知错误')
      if (/您今天已与\d+位BOSS沟通/.test(content)) {
        const remaining = getRemainingChatOpportunities(content)
        if (remaining != null && remaining > 0) {
          logger.warn('收到平台沟通提醒', { content, remaining })
          if (reminderRetry) {
            throw new UnknownDeliveryResultError(
              `已确认平台沟通提醒，但当前岗位二次投递仍未确认（剩余 ${remaining} 次）`,
            )
          }
          await acknowledgeChatReminder(dialog)
          // The first response only opens the 120-contact checkpoint. The
          // native page retries the original delivery with cid=1 after the
          // confirmation; without this request the current job is never
          // delivered and every following job can hit the same checkpoint.
          const retryResult = await sendPublishRequest(data, { ...params, cid: '1' }, true)
          return {
            ...retryResult,
            reminderAcknowledged: true,
            message: `已确认平台沟通提醒（剩余 ${remaining} 次），当前岗位已重新投递`,
          }
        }
        logger.error('投递已到平台上限', res)
        throw new LimitError(content)
      } else if (content.includes('操作过于频繁')) {
        logger.error('投递过于频繁', res)
        throw new RateLimitError(content)
      }

      logger.error('投递失败', res)
      throw new PublishError(content)
    } else if (res.code !== 0) {
      logger.error('投递失败', res)
      throw new PublishError(`未知错误状态:${res.message}`)
    }
    return {
      deliveryConfirmed: true,
      reminderAcknowledged: false,
    }
  } catch (e: any) {
    if (e instanceof BossHelperError) {
      throw e
    }
    throw new UnknownDeliveryResultError(
      `投递响应未确认，不会自动重试: ${e instanceof Error ? e.message : String(e)}`,
      { cause: e },
    )
  }
}

export async function sendPublishReq(
  data: { securityId: string; encryptJobId: string; lid: string },
  params: PublishRequestParams = {},
): Promise<PublishRequestResult> {
  return sendPublishRequest(data, params, false)
}

export async function getBossData(job: {
  encryptBossId: string
  securityId: string
}): Promise<BossZpBossData> {
  const url = 'https://www.zhipin.com/wapi/zpchat/geek/getBossData'
  // userInfo.value?.token 不相等！
  const headers = createBossRequestHeaders()
  if (!headers.zp_token) {
    toast.add({
      title: '没有获取到token,请刷新重试',
      color: 'error',
    })
    throw new GreetError('没有获取到token')
  }
  try {
    const body = new FormData()
    body.append('bossId', job.encryptBossId)
    body.append('securityId', job.securityId)
    body.append('bossSrc', '0')

    const res: {
      code: number
      message: string
      zpData: BossZpBossData
    } = await requestBossJson(() =>
      fetch(url, {
        body: body,
        credentials: 'same-origin',
        headers,
        method: 'POST',
      }),
    )

    if (res.code !== 0) {
      throw new GreetError(`状态错误:${res.message}`)
    }
    return res.zpData
  } catch (e: any) {
    if (e instanceof BossHelperError) {
      throw e
    }
    throw new GreetError(`Boss信息获取失败，不会自动重试: ${e?.message ?? String(e)}`, {
      cause: e,
    })
  }
}

export async function uploadImage(securityId: string, file: File) {
  const toast = useToast()
  const token = window?.Cookie.get('bst')
  if (!token) {
    toast.add({
      title: '没有获取到token,请刷新重试',
      color: 'error',
    })
    throw new Error('没有获取到token')
  }

  const params = new URLSearchParams()
  params.append('fileMd5', await calculateFileMD5(file))
  params.append('fileSize', file.size.toString())
  params.append('source', 'chat_file')
  params.append('securityId', securityId)

  const quickRes: {
    code: number
    message: string
    zpData?: {
      metadata: {
        width: number
        height: number
        fileSize: number
        contentMd5: string
        originFilename: string
        aigcMetadataBO: {
          label: number
          contentProducer: any
          produceID: any
          reserveCode1: any
          contentPropagator: any
          propagateID: any
          reserveCode2: any
          aigcempty: boolean
          aigcnotEmpty: boolean
        }
      }
      url: string
      relativeUrl: string
      source: string
      tinyUrl: string
      relativeTinyUrl: string
      waterUrl: any
      relativeWaterUrl: any
      flagKey: any
      fileName: any
    }
  } = await requestBossJson(() =>
    fetch('https://www.zhipin.com/wapi/zpupload/quicklyUpload', {
      headers: {
        zp_token: token,
      },
      referrer: 'https://www.zhipin.com/web/geek/chat',
      body: params,
      method: 'POST',
    }),
  )
  if (quickRes.code === 0 && quickRes.zpData && quickRes.zpData.url) {
    return {
      tinyImage: {
        url: quickRes.zpData.tinyUrl,
        width: 200,
        height: 118,
      },
      originImage: {
        url: quickRes.zpData.url,
        width: quickRes.zpData.metadata.width,
        height: quickRes.zpData.metadata.height,
      },
    }
  }
  const body = new FormData()
  body.append('securityId', securityId)

  body.append('source', 'chat_file')
  body.append('file', file, file.name)

  const res: {
    code: number
    message: string
    zpData: {
      metadata: {
        width: number
        height: number
        fileSize: number
        contentMd5: string
        originFilename: string
        aigcMetadataBO: {
          label: number
          contentProducer: any
          produceID: any
          reserveCode1: any
          contentPropagator: any
          propagateID: any
          reserveCode2: any
          aigcnotEmpty: boolean
          aigcempty: boolean
        }
      }
      url: string
      relativeUrl: string
      source: string
      tinyUrl: string
      relativeTinyUrl: string
      waterUrl: any
      relativeWaterUrl: any
      flagKey: any
      fileName: any
    }
  } = await requestBossJson(() =>
    fetch('https://www.zhipin.com/wapi/zpupload/image/uploadSingle', {
      headers: {
        zp_token: token,
      },
      referrer: 'https://www.zhipin.com/web/geek/chat',
      body: body,
      method: 'POST',
    }),
  )
  if (res.code !== 0) {
    throw new Error('上传图片失败:' + res.message)
  }
  return {
    tinyImage: {
      url: res.zpData.tinyUrl,
      width: 200,
      height: 118,
    },
    originImage: {
      url: res.zpData.url,
      width: res.zpData.metadata.width,
      height: res.zpData.metadata.height,
    },
  }
}
