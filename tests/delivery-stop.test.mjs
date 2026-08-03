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

const { UnknownDeliveryResultError } = await import('../src/composables/useApplying/deliverError')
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
    expect(helper.jobResultMaps.get('job-2')?.status).toBe('wait')
  })
})
