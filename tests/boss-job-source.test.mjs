import { describe, expect, test } from 'bun:test'

const {
  applyBossOperationsSource,
  chooseBossExpectation,
  chooseBossOperationsExpectation,
  findBossNativeExpectation,
  findBossNativeJobSearch,
  getBossExpectationOptions,
  isBossOperationsExpectation,
  searchBossJobs,
  selectBossExpectation,
} = await import('../src/entrypoints/boss/jobSource')

const expectList = [
  {
    encryptId: 'xuzhou-ops',
    location: 101080100,
    locationName: '徐州',
    position: 100401,
    positionName: '运维工程师',
  },
  {
    encryptId: 'zhengzhou-devops',
    location: 101180100,
    locationName: '郑州',
    position: 100402,
    positionName: '运维开发工程师',
  },
  {
    encryptId: 'zhengzhou-ops',
    location: 101180100,
    locationName: '郑州',
    position: 100401,
    positionName: '运维工程师',
  },
]

describe('BOSS job source selection', () => {
  test('keeps a valid aggregate expectation instead of overriding it', () => {
    const result = chooseBossExpectation(
      { mixExpect: { encryptExpectId: 'aggregate' }, expectList },
      '郑州',
    )

    expect(result).toBeNull()
  })

  test('prefers an exact operations expectation in the current city when aggregate is empty', () => {
    const result = chooseBossExpectation({ mixExpect: null, expectList }, '郑州')

    expect(result).toEqual(expectList[2])
  })

  test('does not silently switch to another city when the city is unknown', () => {
    expect(chooseBossExpectation({ mixExpect: null, expectList }, '')).toBeNull()
    expect(chooseBossExpectation({ mixExpect: null, expectList }, '开封')).toBeNull()
  })

  test('selects only IT operations expectations and prefers the standard operations role', () => {
    const result = chooseBossOperationsExpectation(
      {
        mixExpect: null,
        expectList: [
          ...expectList,
          {
            encryptId: 'zhengzhou-wind',
            location: 101180100,
            locationName: '郑州',
            positionName: '风电设备运维',
          },
          {
            encryptId: 'zhengzhou-video',
            location: 101180100,
            locationName: '郑州',
            positionName: '短视频审核',
          },
        ],
      },
      101180100,
    )

    expect(result).toEqual(expectList[2])
    expect(isBossOperationsExpectation(expectList[2])).toBeTrue()
    expect(
      isBossOperationsExpectation({ encryptId: 'wind', positionName: '风电设备运维' }),
    ).toBeFalse()
  })

  test('builds human-readable options without exposing encrypted expectation ids in labels', () => {
    expect(getBossExpectationOptions(expectList)).toEqual([
      { label: '徐州 · 运维工程师', value: 'xuzhou-ops' },
      { label: '郑州 · 运维开发工程师', value: 'zhengzhou-devops' },
      { label: '郑州 · 运维工程师', value: 'zhengzhou-ops' },
    ])
  })

  test('switches through the native expectation component', () => {
    const calls = []
    const nativeExpectation = {
      expectList,
      onSelectExpect(item, disabled) {
        calls.push({ item, disabled, context: this })
      },
    }

    expect(selectBossExpectation(nativeExpectation, 'zhengzhou-ops')).toBeTrue()
    expect(calls).toEqual([{ item: expectList[2], disabled: false, context: nativeExpectation }])
  })

  test('uses the native keyword-search flow with a trimmed query', () => {
    const calls = []
    const nativeJobs = {
      onSearchChange(formData) {
        calls.push({ formData, context: this })
      },
    }

    expect(searchBossJobs(nativeJobs, '  运维工程师  ')).toBeTrue()
    expect(calls).toEqual([{ formData: { query: '运维工程师' }, context: nativeJobs }])
    expect(searchBossJobs(nativeJobs, '   ')).toBeFalse()
  })

  test('switches expectation first and only falls back to keyword search when needed', () => {
    const calls = []
    const nativeExpectation = {
      expectList,
      onSelectExpect(item, disabled) {
        calls.push({ type: 'expectation', item, disabled })
      },
    }
    const nativeJobs = {
      onSearchChange(formData) {
        calls.push({ type: 'search', formData })
      },
    }

    expect(
      applyBossOperationsSource(
        { mixExpect: null, expectList },
        '郑州',
        nativeExpectation,
        nativeJobs,
      ),
    ).toEqual({ selected: true, searched: false, expectation: expectList[2] })
    expect(calls).toEqual([{ type: 'expectation', item: expectList[2], disabled: false }])

    const fallbackCalls = []
    expect(
      applyBossOperationsSource(
        { mixExpect: { encryptExpectId: 'aggregate' }, expectList },
        '郑州',
        undefined,
        {
          onSearchChange(formData) {
            fallbackCalls.push(formData)
          },
        },
      ),
    ).toEqual({ selected: false, searched: true, expectation: null })
    expect(fallbackCalls).toEqual([{ query: '运维工程师' }])
  })

  test('finds native expectation and search methods through Vue child components', () => {
    const nativeExpectation = {
      expectList,
      onSelectExpect() {},
    }
    const nativeJobs = {
      onSearchChange() {},
    }
    const root = { $children: [{ $children: [nativeExpectation] }, nativeJobs] }

    expect(findBossNativeExpectation([root])).toBe(nativeExpectation)
    expect(findBossNativeJobSearch([root])).toBe(nativeJobs)
  })
})
