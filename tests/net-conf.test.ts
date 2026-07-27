import { describe, expect, it, vi } from 'vitest'

import { LOCAL_NET_CONF, loadNetConf, type NetConfFetch } from '@/services/netConf'

describe('loadNetConf', () => {
  it('uses a valid configuration from the maintained fork', async () => {
    const remote = {
      ...LOCAL_NET_CONF,
      version: '0.6.1',
      feedback: 'https://github.com/z1990700333/boss-helper/issues',
    }
    const request = vi.fn<NetConfFetch>().mockResolvedValue({
      ok: true,
      json: async () => remote,
    })

    await expect(loadNetConf(request, 100)).resolves.toEqual(remote)
    expect(request).toHaveBeenCalledWith(
      expect.stringContaining('z1990700333/boss-helper'),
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
