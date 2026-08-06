import { describe, expect, test } from 'bun:test'

Object.assign(globalThis, {
  document: {
    createElement: () => ({ contentWindow: { console }, style: {} }),
    head: { appendChild: () => undefined },
  },
  logger: { error: () => undefined },
  delay: async () => undefined,
  useToast: () => ({ add: () => undefined }),
  window: {},
})

const { computed, ref } = await import('vue')
Object.assign(globalThis, { computed })

const { RiskControlError, UnknownDeliveryResultError } =
  await import('../src/composables/useApplying/deliverError')
const { useDeliveryWorkflow } = await import('../src/composables/useApplying')

describe('delivery terminal failures', () => {
  test('stops the batch after an unknown delivery result', async () => {
    const jobs = [
      { key: 'job-1', jobName: 'First', brand: { name: 'A' } },
      { key: 'job-2', jobName: 'Second', brand: { name: 'B' } },
    ]
    let attempts = 0
    let loadMoreCalls = 0
    const helper = {
      conf: {
        formData: {
          delayDeliveryStarts: 0,
          delayDeliveryInterval: 0,
          delayDeliveryPageNext: 0,
        },
      },
      currentJob: ref(''),
      jobList: ref(jobs),
      jobMaps: new Map(),
      jobResultMaps: new Map(),
      notification: async () => undefined,
      statistics: { todayData: { tasks: {} } },
      loadMoreJob: async () => {
        loadMoreCalls += 1
        return false
      },
    }
    const task = {
      id: 'deliver',
      deps: [],
      before: [],
      after: [],
      task: () => async () => {
        attempts += 1
        throw new UnknownDeliveryResultError('result unknown')
      },
    }
    const workflow = await useDeliveryWorkflow([task], helper)
    const rawData = new Map(jobs.map((job) => [job.key, {}]))

    await workflow.executeAll(rawData)

    expect(workflow.status.value).toBe('error')
    expect(workflow.errorMessage.value).toBe('result unknown')
    expect(attempts).toBe(1)
    expect(loadMoreCalls).toBe(0)
    expect(helper.jobResultMaps.get('job-1')?.status).toBe('error')
    expect(helper.jobResultMaps.get('job-2')).toMatchObject({ status: 'warn', msg: '已停止' })
    expect(workflow.current.value).toBe(0)
  })

  test('stops the batch immediately after an environment-abnormal response', async () => {
    const jobs = [
      { key: 'job-1', jobName: 'First', brand: { name: 'A' } },
      { key: 'job-2', jobName: 'Second', brand: { name: 'B' } },
    ]
    let attempts = 0
    let loadMoreCalls = 0
    const helper = {
      conf: {
        formData: {
          delayDeliveryStarts: 0,
          delayDeliveryInterval: 0,
          delayDeliveryPageNext: 0,
        },
      },
      currentJob: ref(''),
      jobList: ref(jobs),
      jobMaps: new Map(),
      jobResultMaps: new Map(),
      notification: async () => undefined,
      statistics: { todayData: { success: 0, total: 0, tasks: {} } },
      loadMoreJob: async () => {
        loadMoreCalls += 1
        return false
      },
    }
    const task = {
      id: 'detail',
      deps: [],
      before: [],
      after: [],
      task: () => async () => {
        attempts += 1
        throw new RiskControlError('您的环境存在异常。')
      },
    }
    const workflow = await useDeliveryWorkflow([task], helper)

    await workflow.executeAll(new Map(jobs.map((job) => [job.key, {}])))

    expect(workflow.status.value).toBe('error')
    expect(workflow.errorMessage.value).toContain('环境存在异常')
    expect(attempts).toBe(1)
    expect(loadMoreCalls).toBe(0)
    expect(helper.jobResultMaps.get('job-1')?.status).toBe('error')
    expect(helper.jobResultMaps.get('job-2')).toMatchObject({ status: 'warn', msg: '已停止' })
    expect(helper.statistics.todayData.success).toBe(0)
  })

  test('enforces the configured daily delivery limit before another job', async () => {
    const jobs = [{ key: 'job-1', jobName: 'First', brand: { name: 'A' } }]
    let attempts = 0
    const helper = {
      conf: {
        formData: {
          deliveryLimit: { value: 2 },
          delayDeliveryStarts: 0,
          delayDeliveryInterval: 0,
          delayDeliveryPageNext: 0,
        },
      },
      currentJob: ref(''),
      jobList: ref(jobs),
      jobMaps: new Map(),
      jobResultMaps: new Map(),
      notification: async () => undefined,
      statistics: { todayData: { success: 2, total: 2, tasks: {} } },
      loadMoreJob: async () => false,
    }
    const task = {
      id: 'deliver',
      deps: [],
      before: [],
      after: [],
      task: () => async () => {
        attempts += 1
      },
    }
    const workflow = await useDeliveryWorkflow([task], helper)

    await workflow.executeAll(new Map([['job-1', {}]]))

    expect(workflow.status.value).toBe('error')
    expect(workflow.errorMessage.value).toContain('每日投递上限')
    expect(attempts).toBe(0)
  })

  test('continues after 120 deliveries when the configured limit is 150', async () => {
    const jobs = [{ key: 'job-121', jobName: 'Next', brand: { name: 'A' } }]
    let attempts = 0
    const helper = {
      conf: {
        formData: {
          deliveryLimit: { value: 150 },
          delayDeliveryStarts: 0,
          delayDeliveryInterval: 0,
          delayDeliveryPageNext: 0,
        },
      },
      currentJob: ref(''),
      jobList: ref(jobs),
      jobMaps: new Map(),
      jobResultMaps: new Map(),
      notification: async () => undefined,
      statistics: { todayData: { success: 120, total: 120, tasks: {} } },
      loadMoreJob: async () => false,
    }
    const task = {
      id: 'deliver',
      deps: [],
      before: [],
      after: [],
      task: () => async () => {
        attempts += 1
      },
    }
    const workflow = await useDeliveryWorkflow([task], helper)

    await workflow.executeAll(new Map([['job-121', {}]]))

    expect(workflow.status.value).toBe('stop')
    expect(attempts).toBe(1)
    expect(helper.jobResultMaps.get('job-121')).toMatchObject({
      status: 'success',
      msg: '投递成功',
    })
  })
})

describe('delivery workflow rebuilds', () => {
  test('does not duplicate before handlers across rebuilds', async () => {
    let beforeCalls = 0
    let taskCalls = 0
    const task = {
      id: 'screen',
      deps: [],
      before: [],
      after: [],
      task: () => ({
        before: [async () => void (beforeCalls += 1)],
        fn: async () => void (taskCalls += 1),
      }),
    }
    const helper = {
      jobList: ref([]),
      jobMaps: new Map(),
      jobResultMaps: new Map(),
      statistics: { todayData: { tasks: {} } },
    }
    const workflow = await useDeliveryWorkflow([task], helper)

    await workflow.rebuild()
    await workflow.rebuild()
    await workflow.execute({
      jobData: { key: 'job-1', jobName: 'Test', brand: { name: 'A' } },
      rawData: {},
      state: {},
    })

    expect(beforeCalls).toBe(1)
    expect(taskCalls).toBe(1)
    expect(task.before).toHaveLength(0)
  })
})
