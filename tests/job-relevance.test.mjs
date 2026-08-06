import { describe, expect, test } from 'bun:test'

const { buildExpectedPositionMap, isItOperationsPosition, scoreItOperationsJob } =
  await import('../src/domain/job-relevance')

describe('IT operations relevance', () => {
  test('recognizes the two BOSS operations position codes', () => {
    expect(isItOperationsPosition(100401)).toBe(true)
    expect(isItOperationsPosition(100402)).toBe(true)
    expect(isItOperationsPosition(100405)).toBe(false)
  })

  test('maps the numeric expectation id to its position code', () => {
    const positions = buildExpectedPositionMap([
      { id: 1560007697, position: 100401 },
      { id: 1560007698, position: 100402 },
      { id: 'bad', position: 100405 },
    ])

    expect(positions).toEqual(
      new Map([
        [1560007697, 100401],
        [1560007698, 100402],
      ]),
    )
  })

  test('keeps Linux and container operations roles', () => {
    const result = scoreItOperationsJob({
      jobName: '运维工程师',
      skills: ['Linux', 'Docker', 'Kubernetes', 'Zabbix'],
      industry: '计算机软件',
    })

    expect(result.relevant).toBe(true)
    expect(result.positiveSignals).toEqual(
      expect.arrayContaining(['运维', 'Linux', 'Docker', 'Kubernetes', 'Zabbix']),
    )
  })

  test('keeps common IT operations synonyms without requiring a long description', () => {
    for (const jobName of ['系统管理员', '网络管理员', '数据库管理员', 'IT技术支持']) {
      expect(scoreItOperationsJob({ jobName }).relevant).toBeTrue()
    }
  })

  test('does not reject a technical operations role from a broad power-industry label alone', () => {
    const result = scoreItOperationsJob({
      jobName: '运维工程师',
      industry: '电力',
    })

    expect(result.relevant).toBeTrue()
  })

  test('rejects equipment operations despite the shared 运维 word', () => {
    const result = scoreItOperationsJob({
      jobName: '风电设备运维工程师',
      skills: ['风机维护', '电气检修'],
      industry: '新能源',
    })

    expect(result.relevant).toBe(false)
    expect(result.negativeSignals).toEqual(expect.arrayContaining(['风电', '设备', '电气']))
  })

  test('rejects short-video audit roles with no IT operations evidence', () => {
    const result = scoreItOperationsJob({
      jobName: '短视频内容审核专员',
      skills: ['内容审核', '短视频'],
      industry: '互联网',
    })

    expect(result.relevant).toBe(false)
    expect(result.negativeSignals).toEqual(expect.arrayContaining(['短视频', '审核']))
  })

  test('does not treat an English substring such as audit as the IT signal', () => {
    const result = scoreItOperationsJob({
      jobName: '内容审核专员',
      skills: ['audit'],
      industry: '互联网',
    })

    expect(result.positiveSignals).not.toContain('IT')
    expect(result.relevant).toBeFalse()
  })
})
