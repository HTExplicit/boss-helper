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
    Cookie: {
      get: (key) => (key === 'bst' ? 'zp-token' : ''),
      set: () => undefined,
      clearcookie: () => undefined,
    },
  },
  useToast: () => ({ add: () => undefined }),
})

const {
  createBossRequestHeaders,
  createBossTraceId,
  getLatestBossJobDetailCompletionAt,
  waitForBossRequestBootstrap,
} = await import('../src/entrypoints/boss/requestContext')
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
      Accept: 'application/json, text/plain, */*',
      'X-Requested-With': 'XMLHttpRequest',
      token: 'page-token',
      traceId: expect.stringMatching(/^F-[0-9a-zA-Z]{22}$/),
      zp_token: 'zp-token',
    })
  })

  test('finds the latest completed native detail request', () => {
    expect(
      getLatestBossJobDetailCompletionAt({
        timeOrigin: 1_000,
        getEntriesByType: () => [
          {
            name: 'https://www.zhipin.com/wapi/zpgeek/job/detail.json?lid=first',
            responseEnd: 250,
          },
          {
            name: 'https://www.zhipin.com/wapi/zpgeek/job/detail.json?lid=second',
            responseEnd: 400,
          },
          { name: 'https://www.zhipin.com/wapi/zpgeek/search/joblist.json', responseEnd: 900 },
        ],
      }),
    ).toBe(1_400)
  })

  test('waits for the native detail bootstrap before allowing extension requests', async () => {
    let now = 1_000
    let polls = 0
    const completedAt = await waitForBossRequestBootstrap({
      isBossPage: () => true,
      latestCompletionAt: () => (++polls >= 3 ? 1_150 : null),
      now: () => now,
      sleep: async (milliseconds) => {
        now += milliseconds
      },
      timeoutMs: 1_000,
      pollIntervalMs: 100,
    })

    expect(completedAt).toBe(1_150)
    expect(now).toBe(1_200)
  })

  test('uses the native request context for job details', async () => {
    let request
    globalThis.fetch = async (url, options) => {
      request = { url, options }
      return {
        json: async () => ({
          code: 0,
          message: 'success',
          zpData: { lid: 'lid-1', jobInfo: { encryptId: 'job-1' } },
        }),
      }
    }

    await getJobDetail({ securityId: 'security-1', encryptJobId: 'job-1', lid: 'lid-1' })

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

  test('latches a detail response bound to another job', async () => {
    let requests = 0
    globalThis.fetch = async () => {
      requests += 1
      return {
        json: async () => ({
          code: 0,
          message: 'success',
          zpData: { lid: 'lid-1', jobInfo: { encryptId: 'another-job' } },
        }),
      }
    }

    await expect(
      getJobDetail({ securityId: 'security-1', encryptJobId: 'job-1', lid: 'lid-1' }),
    ).rejects.toBeInstanceOf(RiskControlError)
    await expect(
      getJobDetail({ securityId: 'security-2', encryptJobId: 'job-2', lid: 'lid-2' }),
    ).rejects.toBeInstanceOf(RiskControlError)
    expect(requests).toBe(1)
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

  test('acknowledges the 120-contact checkpoint and retries the current job below 150', async () => {
    const requests = []
    const ba = encodeURIComponent(JSON.stringify({ checkpoint: '120' }))
    globalThis.fetch = async (url, options) => {
      const requestUrl = url instanceof URL ? url.href : typeof url === 'string' ? url : ''
      requests.push({ url: requestUrl, options })
      if (requestUrl.includes('/wapi/zpgeek/friend/add.json')) {
        const requestBody = Object.fromEntries(new URLSearchParams(options.body))
        if (requestBody.cid === '1') {
          return {
            json: async () => ({ code: 0, message: 'success' }),
          }
        }
        return {
          json: async () => ({
            code: 1,
            message: 'limit',
            zpData: {
              bizData: {
                chatRemindDialog: {
                  ba,
                  buttonList: [{ actionType: 1 }, { actionType: 2 }],
                  content: '您今天已与120位BOSS沟通，还剩30次沟通机会哦',
                },
              },
            },
          }),
        }
      }
      return {
        json: async () => ({ code: 0, message: 'success' }),
      }
    }

    const result = await sendPublishReq({
      securityId: 'security-1',
      encryptJobId: 'job-1',
      lid: 'lid-1',
    })

    expect(result).toMatchObject({
      deliveryConfirmed: true,
      reminderAcknowledged: true,
      message: expect.stringContaining('当前岗位已重新投递'),
    })
    expect(requests).toHaveLength(4)
    const reminderActions = requests
      .slice(1, 3)
      .map(({ options }) => Object.fromEntries(new URLSearchParams(options.body)))
    expect(reminderActions).toEqual([
      { ba, action: 'addf-limit-popup-c' },
      { checkpoint: '120', p8: '2', action: 'addf-limit-popup-connect' },
    ])
    expect(Object.fromEntries(new URLSearchParams(requests[3].options.body))).toEqual({ cid: '1' })
  })

  test('stops after one checkpoint retry when the platform still does not confirm delivery', async () => {
    const requests = []
    const ba = encodeURIComponent(JSON.stringify({ checkpoint: '120' }))
    globalThis.fetch = async (url, options) => {
      const requestUrl = url instanceof URL ? url.href : typeof url === 'string' ? url : ''
      requests.push({ url: requestUrl, options })
      if (requestUrl.includes('/wapi/zpgeek/friend/add.json')) {
        return {
          json: async () => ({
            code: 1,
            message: 'limit',
            zpData: {
              bizData: {
                chatRemindDialog: {
                  ba,
                  content: '您今天已与120位BOSS沟通，还剩30次沟通机会哦',
                },
              },
            },
          }),
        }
      }
      return { json: async () => ({ code: 0, message: 'success' }) }
    }

    await expect(
      sendPublishReq({ securityId: 'security-1', encryptJobId: 'job-1', lid: 'lid-1' }),
    ).rejects.toMatchObject({
      name: '投递结果未知',
      message: expect.stringContaining('二次投递仍未确认'),
    })
    expect(requests.filter(({ url }) => url.includes('/wapi/zpgeek/friend/add.json'))).toHaveLength(
      2,
    )
    expect(requests).toHaveLength(4)
  })

  test('keeps the actual 150-contact limit terminal', async () => {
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
                content: '您今天已与150位BOSS沟通，休息一下，明天再来吧~',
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

    await expect(
      getJobDetail({ securityId: 'security-1', encryptJobId: 'job-1', lid: 'lid-1' }),
    ).rejects.toBeInstanceOf(RiskControlError)
    await expect(
      getJobDetail({ securityId: 'security-2', encryptJobId: 'job-2', lid: 'lid-2' }),
    ).rejects.toBeInstanceOf(RiskControlError)
    expect(requests).toBe(1)
  })

  test('treats the exact 200 environment-abnormal response as risk control', async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      url: 'https://www.zhipin.com/wapi/zpgeek/job/detail.json',
      text: async () => JSON.stringify({ code: 1, message: '您的环境存在异常。' }),
    })

    await expect(
      getJobDetail({ securityId: 'security-1', encryptJobId: 'job-1', lid: 'lid-1' }),
    ).rejects.toBeInstanceOf(RiskControlError)
  })

  test('stops the detail batch after an ambiguous network failure', async () => {
    let requests = 0
    globalThis.fetch = async () => {
      requests += 1
      throw new TypeError('connection reset')
    }

    await expect(
      getJobDetail({ securityId: 'security-1', encryptJobId: 'job-1', lid: 'lid-1' }),
    ).rejects.toBeInstanceOf(RiskControlError)
    await expect(
      getJobDetail({ securityId: 'security-2', encryptJobId: 'job-2', lid: 'lid-2' }),
    ).rejects.toBeInstanceOf(RiskControlError)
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
