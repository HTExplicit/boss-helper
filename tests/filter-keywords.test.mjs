import { describe, expect, test } from 'bun:test'

Object.assign(globalThis, {
  document: {
    createElement: () => ({
      name: '',
      style: {},
      contentWindow: { console },
    }),
    head: { appendChild: () => undefined },
  },
  window: {},
  useToast: () => ({ add: () => undefined }),
})

const { findMatchingKeyword, getCompanyDedupeId, getHrDedupeId, TaskRegistry } =
  await import('../src/composables/useApplying/handles')
const { normalizeNotificationToast } = await import('../src/composables/useHelper/netConf')

function createContext(rule, value) {
  return {
    helper: {
      conf: {
        formData: {
          [rule]: { enable: true, include: false, value, options: [] },
        },
      },
    },
    now: new Date(),
  }
}

describe('findMatchingKeyword', () => {
  test('matches trimmed keywords as case-insensitive literal substrings', () => {
    expect(findMatchingKeyword('高级 C++ 开发工程师', [' c++ '])).toBe('c++')
    expect(findMatchingKeyword('使用 [Go] 工具', ['[go]'])).toBe('[go]')
    expect(findMatchingKeyword('电气销售经理', ['电'])).toBe('电')
  })

  test('ignores empty values and reports no match for missing text', () => {
    expect(findMatchingKeyword('软件工程师', ['', '   '])).toBeUndefined()
    expect(findMatchingKeyword(undefined, ['销售'])).toBeUndefined()
  })
})

describe('keyword task handlers', () => {
  test('job title exclusion reads jobName and skips literal matches', async () => {
    const context = createContext('jobTitle', [' c++ '])
    const handler = await new TaskRegistry().jobTitle().task(context)

    expect(await handler(context, { jobData: { jobName: '高级 C++ 开发工程师' } })).toEqual({
      isSkip: true,
      reason: '岗位名含有排除关键词 [c++]',
    })
  })

  test('job content exclusion treats special characters as literals', async () => {
    const context = createContext('jobContent', ['[Go]'])
    const handler = await new TaskRegistry().jobContent().task(context)

    expect(await handler(context, { jobData: { jobDescription: '负责 [Go] 工具开发' } })).toEqual({
      isSkip: true,
      reason: '工作内容含有排除关键词 [[Go]]',
    })
  })

  test('job content exclusion fails closed when details have no content', async () => {
    const context = createContext('jobContent', ['销售'])
    const handler = await new TaskRegistry().jobContent().task(context)

    expect(await handler(context, { jobData: { jobDescription: undefined } })).toEqual({
      isSkip: true,
      reason: '工作内容为空，无法可靠筛选',
      status: 'warn',
    })
  })
})

describe('delivery dedupe identities', () => {
  test('uses company and HR identities instead of the job identity', () => {
    const firstJob = {
      key: 'boss::job-1',
      brand: { link: 'https://www.zhipin.com/gongsi/company-1.html', name: '示例公司' },
      boss: { link: 'https://www.zhipin.com/boss_detail/hr-1.html', name: '张经理' },
    }
    const secondJob = { ...firstJob, key: 'boss::job-2' }

    expect(getCompanyDedupeId(firstJob)).toBe(getCompanyDedupeId(secondJob))
    expect(getHrDedupeId(firstJob)).toBe(getHrDedupeId(secondJob))
  })
})

describe('legacy remote notifications', () => {
  test('maps old toast fields without forwarding an invalid root type', () => {
    expect(
      normalizeNotificationToast({
        title: '旧公告',
        message: '公告内容',
        type: 'warning',
        dangerouslyUseHTMLString: true,
        url: 'https://example.test',
      }),
    ).toEqual({ title: '旧公告', description: '公告内容', color: 'warning' })
  })
})
