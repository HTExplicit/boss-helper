import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('sendPublishReq', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
    Object.assign(window, {
      Cookie: { get: vi.fn(() => 'token') },
    })
  })

  it('treats the 120-contact response as a limit without retrying friend/add', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({
          code: 1,
          message: '您今天已与120位BOSS沟通',
          zpData: {
            bizData: {
              chatRemindDialog: {
                content: '您今天已与120位BOSS沟通',
                ba: 'limit-dialog',
              },
            },
          },
        }),
      })
      .mockResolvedValueOnce({ json: async () => ({ code: 0 }) })
      .mockResolvedValueOnce({ json: async () => ({ code: 0 }) })
    vi.stubGlobal('fetch', fetchMock)
    const { sendPublishReq } = await import('@/entrypoints/boss/requests')
    const { LimitError } = await import('@/composables/useApplying/deliverError')

    await expect(
      sendPublishReq({ securityId: 'security-1', encryptJobId: 'job-1' }),
    ).rejects.toBeInstanceOf(LimitError)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/friend/add.json')
  })
})

describe('getJobDetail', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
    Object.assign(window, {
      Cookie: { get: vi.fn(() => 'token') },
    })
  })

  it('reads a job detail without driving the BOSS page UI', async () => {
    const detail = { lid: 'lid-1', jobInfo: { postDescription: '岗位详情' } }
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ code: 0, message: 'success', zpData: detail }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const { getJobDetail } = await import('@/entrypoints/boss/requests')

    await expect(getJobDetail({ securityId: 'security-1', lid: 'lid-1' })).resolves.toBe(detail)
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, options] = fetchMock.mock.calls[0]!
    expect(String(url)).toContain('/wapi/zpgeek/job/detail.json')
    expect(String(url)).toContain('securityId=security-1')
    expect(String(url)).toContain('lid=lid-1')
    expect(options).toMatchObject({ headers: { Zp_token: 'token' } })
  })

  it('stops immediately when BOSS reports risk control and does not retry', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ code: 1, message: '操作过于频繁，请完成安全验证' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const { getJobDetail } = await import('@/entrypoints/boss/requests')
    const { ScreeningSourceBlockedError } = await import('@/domain/filtering')

    await expect(getJobDetail({ securityId: 'security-1', lid: 'lid-1' })).rejects.toBeInstanceOf(
      ScreeningSourceBlockedError,
    )
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
