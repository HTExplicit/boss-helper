import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { useHookVueData } from '@/composables/useVue'

function attachVueData(id: string, vueData: object): HTMLElement {
  const element = document.createElement('div') as HTMLElement & { __vue__?: object }
  element.id = id
  element.__vue__ = vueData
  document.body.appendChild(element)
  return element
}

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('Vue source hooks', () => {
  it('restores the original descriptor while preserving the latest data-property value', async () => {
    const vueData = { jobList: ['initial'] }
    const original = Object.getOwnPropertyDescriptor(vueData, 'jobList')
    attachVueData('source', vueData)
    const mirrored = ref<string[]>([])
    const updated = vi.fn()

    const cleanup = await useHookVueData<string[]>('#source', 'jobList', mirrored, updated)()
    vueData.jobList = ['next']

    expect(mirrored.value).toEqual(['next'])
    expect(updated).toHaveBeenLastCalledWith(['next'])
    cleanup()

    expect(Object.getOwnPropertyDescriptor(vueData, 'jobList')).toMatchObject({
      configurable: original?.configurable,
      enumerable: original?.enumerable,
      writable: original?.writable,
      value: ['next'],
    })
    vueData.jobList = ['after-cleanup']
    expect(mirrored.value).toEqual(['next'])
  })

  it('aborts a pending bind and clears its polling interval and timeout', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const binding = useHookVueData<string[]>('#missing', 'jobList', ref([]))(controller.signal)

    expect(vi.getTimerCount()).toBe(2)
    controller.abort(new DOMException('route changed', 'AbortError'))

    await expect(binding).rejects.toMatchObject({ name: 'AbortError' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('detaches the old source before a rapid route rebind writes to the new source', async () => {
    const oldSource = { jobList: ['old'] }
    const oldElement = attachVueData('source', oldSource)
    const mirrored = ref<string[]>([])
    const oldController = new AbortController()
    await useHookVueData<string[]>('#source', 'jobList', mirrored)(oldController.signal)

    oldController.abort()
    oldElement.remove()
    const newSource = { jobList: ['new'] }
    attachVueData('source', newSource)
    const newController = new AbortController()
    const cleanup = await useHookVueData<string[]>(
      '#source',
      'jobList',
      mirrored,
    )(newController.signal)

    oldSource.jobList = ['stale write']
    expect(mirrored.value).toEqual(['new'])
    newSource.jobList = ['current write']
    expect(mirrored.value).toEqual(['current write'])

    cleanup()
  })
})
