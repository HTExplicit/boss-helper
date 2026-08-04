import { describe, expect, test } from 'bun:test'

const { refreshBossGatewayToken, shouldRefreshBossGatewayToken } =
  await import('../src/entrypoints/boss/gatewayToken')
const { RiskControlError } = await import('../src/composables/useApplying/deliverError')

function createCookieState(values) {
  const state = new Map(Object.entries(values))
  const setCalls = []
  const clearCalls = []
  return {
    state,
    setCalls,
    clearCalls,
    api: {
      get: (key) => state.get(key),
      set: (...args) => {
        setCalls.push(args)
        state.set(args[0], args[1])
      },
      clearcookie: (...args) => {
        clearCalls.push(args)
        state.delete(args[0])
      },
    },
  }
}

describe('BOSS gateway token refresh', () => {
  test('runs the dynamic security strategy and clears one-time cookies', async () => {
    const cookies = createCookieState({
      __zp_sseed__: 'seed-1',
      __zp_sname__: 'strategy-1',
      __zp_sts__: '1700000000000',
    })
    const loadedScripts = []

    const refreshed = await refreshBossGatewayToken({
      cookies: cookies.api,
      domain: '.zhipin.com',
      loadStrategy: async (scriptName) => {
        loadedScripts.push(scriptName)
        return class {
          z(seed, timestamp) {
            return `token:${seed}:${timestamp}`
          }
        }
      },
      timezoneOffset: () => -480,
    })

    expect(refreshed).toBe(true)
    expect(loadedScripts).toEqual(['strategy-1'])
    expect(cookies.setCalls).toEqual([
      ['__zp_stoken__', 'token:seed-1:1700000000000', 3840, '.zhipin.com', '/'],
    ])
    expect(cookies.clearCalls.map(([name]) => name)).toEqual([
      '__zp_sseed__',
      '__zp_sname__',
      '__zp_sts__',
    ])
  })

  test('does nothing when the server did not issue a refresh challenge', async () => {
    const cookies = createCookieState({})
    const refreshed = await refreshBossGatewayToken({
      cookies: cookies.api,
      domain: '.zhipin.com',
      loadStrategy: async () => {
        throw new Error('must not load')
      },
      timezoneOffset: () => -480,
    })

    expect(refreshed).toBe(false)
    expect(cookies.setCalls).toHaveLength(0)
  })

  test('fails closed when only part of the refresh challenge is present', async () => {
    const cookies = createCookieState({ __zp_sseed__: 'seed-1' })

    await expect(
      refreshBossGatewayToken({
        cookies: cookies.api,
        domain: '.zhipin.com',
        loadStrategy: async () =>
          class {
            z() {
              return 'unused'
            }
          },
        timezoneOffset: () => -480,
      }),
    ).rejects.toBeInstanceOf(RiskControlError)
  })

  test('matches the native response-code refresh exclusions', () => {
    expect(shouldRefreshBossGatewayToken(0)).toBe(true)
    expect(shouldRefreshBossGatewayToken(32)).toBe(false)
    expect(shouldRefreshBossGatewayToken(5004)).toBe(false)
  })
})
