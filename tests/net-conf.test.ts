import { describe, expect, it, vi } from 'vitest'

import { normalizeNotificationToast } from '@/composables/useHelper/netConf'
import { LOCAL_NET_CONF, loadNetConf, type NetConfFetch } from '@/services/netConf'

describe('normalizeNotificationToast', () => {
  it('converts legacy notification fields without forwarding an invalid toast type', () => {
    expect(
      normalizeNotificationToast({
        title: '旧公告',
        message: '公告内容',
        type: 'success',
        dangerouslyUseHTMLString: true,
        url: 'https://example.test',
      }),
    ).toEqual({
      title: '旧公告',
      description: '公告内容',
      color: 'success',
    })
  })

  it('keeps valid Reka toast types and explicit Nuxt colors', () => {
    expect(
      normalizeNotificationToast({
        title: '后台任务',
        type: 'background',
        color: 'primary',
      }),
    ).toEqual({ title: '后台任务', color: 'primary', type: 'background' })
  })
})

describe('loadNetConf', () => {
  it('uses a valid configuration from the maintained fork', async () => {
    const remote = {
      ...LOCAL_NET_CONF,
      version: '0.6.1',
      feedback: 'https://github.com/HTExplicit/boss-helper/issues',
    }
    const request = vi.fn<NetConfFetch>().mockResolvedValue({
      ok: true,
      json: async () => remote,
    })

    await expect(loadNetConf(request, 100)).resolves.toEqual(remote)
    expect(request).toHaveBeenCalledWith(
      expect.stringContaining('HTExplicit/boss-helper'),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })

  it('returns an isolated local fallback when the network request fails', async () => {
    const request = vi.fn<NetConfFetch>().mockRejectedValue(new Error('offline'))

    const first = await loadNetConf(request, 100)
    first.version = 'changed'
    const second = await loadNetConf(request, 100)

    expect(second).toEqual(LOCAL_NET_CONF)
    expect(second).not.toBe(LOCAL_NET_CONF)
  })
})
