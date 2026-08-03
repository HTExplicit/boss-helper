import { beforeEach, describe, expect, test } from 'bun:test'

Object.assign(globalThis, {
  document: {
    createElement: () => ({
      contentWindow: { console },
      style: {},
    }),
    documentElement: { appendChild: () => undefined },
    head: { appendChild: () => undefined },
  },
  window: {
    _PAGE: { token: 'page-token|suffix' },
    Cookie: { get: () => 'zp-token' },
  },
  useToast: () => ({ add: () => undefined }),
})

const { createBossRequestHeaders, createBossTraceId } =
  await import('../src/entrypoints/boss/requestContext')
const { getBossData, getJobDetail, sendPublishReq } =
  await import('../src/entrypoints/boss/requests')
const { bossRequestGate } = await import('../src/entrypoints/boss/riskControl')
const { GreetError, LimitError, RiskControlError, UnknownDeliveryResultError } =
  await import('../src/composables/useApplying/deliverError')

beforeEach(() => {
  bossRequestGate.reset(0)
})

describe('BOSS native request context', () => {
  test('reproduces the native trace id shape deterministically', () => {
    expect(createBossTraceId(1_700_000_000_000, () => 0)).toBe('F-0018bcfe56800000000rs7')
  })

  test('includes the headers added by the BOSS request interceptor', () => {
    expect(createBossRequestHeaders()).toMatchObject({
      'X-Requested-With': 'XMLHttpRequest',
      token: 'page-token',
      traceId: expect.stringMatching(/^F-[0-9a-zA-Z]{22}$/),
      zp_token: 'zp-token',
    })
  })

  test('uses the native request context for job details', async () => {
    let request
    globalThis.fetch = async (url, options) => {
      request = { url, options }
      return {
        json: async () => ({ code: 0, message: 'success', zpData: { lid: 'lid-1' } }),
      }
    }

    await getJobDetail({ securityId: 'security-1', lid: 'lid-1' })

    expect(String(request.url)).toContain('/wapi/zpgeek/job/detail.json')
    expect(String(request.url)).toContain('securityId=security-1')
    expect(String(request.url)).toContain('lid=lid-1')
    expect(request.options.credentials).toBe('same-origin')
    expect(request.options.headers).toMatchObject({
      'X-Requested-With': 'XMLHttpRequest',
      token: 'page-token',
      zp_token: 'zp-token',
    })
  })

  test('sends the native delivery identity including lid', async () => {
    let request
    globalThis.fetch = async (url, options) => {
      request = { url, options }
      return { json: async () => ({ code: 0, message: 'success' }) }
    }

    await sendPublishReq({
      securityId: 'security-1',
      encryptJobId: 'job-1',
      lid: 'lid-1',
    })

    expect(String(request.url)).toContain('securityId=security-1')
    expect(String(request.url)).toContain('jobId=job-1')
    expect(String(request.url)).toContain('lid=lid-1')
    expect(request.options).toMatchObject({
      credentials: 'same-origin',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Requested-With': 'XMLHttpRequest',
        token: 'page-token',
        zp_token: 'zp-token',
      },
    })
  })

  test('does not retry when the delivery result is unknown', async () => {
    let requests = 0
    globalThis.fetch = async () => {
      requests += 1
      throw new TypeError('network lost')
    }

    await expect(
      sendPublishReq({ securityId: 'security-1', encryptJobId: 'job-1', lid: 'lid-1' }),
    ).rejects.toBeInstanceOf(UnknownDeliveryResultError)
    expect(requests).toBe(1)
  })

  test('stops instead of automatically acknowledging the 120-contact warning', async () => {
    let requests = 0
    globalThis.fetch = async () => {
      requests += 1
      return {
        json: async () => ({
          code: 1,
          message: 'limit',
          zpData: {
            bizData: {
              chatRemindDialog: {
                ba: 'confirm-token',
                content: '您今天已与120位BOSS沟通',
              },
            },
          },
        }),
      }
    }

    await expect(
      sendPublishReq({ securityId: 'security-1', encryptJobId: 'job-1', lid: 'lid-1' }),
    ).rejects.toBeInstanceOf(LimitError)
    expect(requests).toBe(1)
  })

  test('latches HTTP risk-control responses and prevents later requests', async () => {
    let requests = 0
    globalThis.fetch = async () => {
      requests += 1
      return {
        ok: false,
        status: 429,
        url: 'https://www.zhipin.com/wapi/zpgeek/job/detail.json',
        text: async () => '操作过于频繁',
      }
    }

    await expect(getJobDetail({ securityId: 'security-1', lid: 'lid-1' })).rejects.toBeInstanceOf(
      RiskControlError,
    )
    await expect(getJobDetail({ securityId: 'security-2', lid: 'lid-2' })).rejects.toBeInstanceOf(
      RiskControlError,
    )
    expect(requests).toBe(1)
  })

  test('treats a 200 environment-abnormal response as risk control', async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      url: 'https://www.zhipin.com/wapi/zpgeek/job/detail.json',
      text: async () => JSON.stringify({ code: 1, message: '当前网络环境异常，请稍后再试' }),
    })

    await expect(getJobDetail({ securityId: 'security-1', lid: 'lid-1' })).rejects.toBeInstanceOf(
      RiskControlError,
    )
  })

  test('stops the detail batch after an ambiguous network failure', async () => {
    let requests = 0
    globalThis.fetch = async () => {
      requests += 1
      throw new TypeError('connection reset')
    }

    await expect(getJobDetail({ securityId: 'security-1', lid: 'lid-1' })).rejects.toBeInstanceOf(
      RiskControlError,
    )
    await expect(getJobDetail({ securityId: 'security-2', lid: 'lid-2' })).rejects.toBeInstanceOf(
      RiskControlError,
    )
    expect(requests).toBe(1)
  })

  test('requests recruiter data with the job recruiter id', async () => {
    let body
    globalThis.fetch = async (_url, options) => {
      body = options.body
      return { json: async () => ({ code: 0, message: 'success', zpData: { data: {} } }) }
    }

    await getBossData({ securityId: 'security-1', encryptBossId: 'boss-1' })

    expect(body.get('bossId')).toBe('boss-1')
    expect(body.get('securityId')).toBe('security-1')
  })

  test('does not automatically retry recruiter data requests', async () => {
    let requests = 0
    globalThis.fetch = async () => {
      requests += 1
      return { json: async () => ({ code: 1, message: '非好友关系' }) }
    }

    await expect(
      getBossData({ securityId: 'security-1', encryptBossId: 'boss-1' }),
    ).rejects.toBeInstanceOf(GreetError)
    expect(requests).toBe(1)
  })

  test('keeps recruiter risk-control failures terminal', async () => {
    globalThis.fetch = async () => ({
      ok: false,
      status: 403,
      url: 'https://www.zhipin.com/wapi/zpchat/geek/getBossData',
      text: async () => '安全验证',
    })

    await expect(
      getBossData({ securityId: 'security-1', encryptBossId: 'boss-1' }),
    ).rejects.toBeInstanceOf(RiskControlError)
  })
})
