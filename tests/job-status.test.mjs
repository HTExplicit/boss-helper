import { describe, expect, test } from 'bun:test'

const { getJobResultDisplayMessage } = await import('../src/domain/job-status')

describe('job result display', () => {
  test('prefers the concrete reason over a generic task message', () => {
    expect(
      getJobResultDisplayMessage({
        status: 'warn',
        msg: '岗位名',
        reason: '岗位名含有排除关键词 [测试]',
      }),
    ).toBe('岗位名含有排除关键词 [测试]')
  })

  test('falls back to the message when no reason is available', () => {
    expect(getJobResultDisplayMessage({ status: 'success', msg: '投递成功' })).toBe('投递成功')
  })

  test('returns the empty-state label for an absent result', () => {
    expect(getJobResultDisplayMessage(undefined)).toBe('无内容')
  })
})
