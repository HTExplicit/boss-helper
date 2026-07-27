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
