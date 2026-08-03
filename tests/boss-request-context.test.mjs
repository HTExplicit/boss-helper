import { describe, expect, test } from 'bun:test'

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
const { getJobDetail } = await import('../src/entrypoints/boss/requests')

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
})
