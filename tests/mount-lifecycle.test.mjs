import { describe, expect, test } from 'bun:test'

Object.assign(globalThis, {
  document: {
    createElement: () => ({
      content: {},
      style: {},
    }),
    querySelector: () => ({ __vue__: { jobList: ['first'] } }),
  },
})

const { isBossJobRoute, MountCoordinator } = await import('../src/entrypoints/boss/mount')
const { useHookVueData, useHookVueFn } = await import('../src/composables/useVue')

describe('BossHelper mount lifecycle', () => {
  test('only mounts supported job routes', () => {
    expect(isBossJobRoute('/web/geek/jobs')).toBeTrue()
    expect(isBossJobRoute('/web/geek/job-recommend')).toBeTrue()
    expect(isBossJobRoute('/web/geek/resume')).toBeFalse()
  })

  test('coalesces concurrent mount attempts', async () => {
    const coordinator = new MountCoordinator()
    let attempts = 0
    const mount = async () => {
      attempts += 1
      await Promise.resolve()
    }

    const first = coordinator.run(mount)
    const second = coordinator.run(mount)
    expect(first).toBe(second)
    await Promise.all([first, second])
    expect(attempts).toBe(1)
  })

  test('allows a later mount after a failed attempt', async () => {
    const coordinator = new MountCoordinator()
    await expect(
      coordinator.run(async () => Promise.reject(new Error('mount failed'))),
    ).rejects.toThrow('mount failed')

    let mounted = false
    await coordinator.run(async () => {
      mounted = true
    })
    expect(mounted).toBeTrue()
  })

  test('uses Vue watch without redefining the source property', async () => {
    const watchers = new Map()
    const vue = {
      jobList: ['first'],
      $watch(key, callback) {
        watchers.set(key, callback)
        return () => watchers.delete(key)
      },
    }
    document.querySelector = () => ({ __vue__: vue })
    const descriptor = Object.getOwnPropertyDescriptor(vue, 'jobList')
    const data = { value: [] }
    const cleanup = await useHookVueData('#jobs', 'jobList', data)()

    expect(Object.getOwnPropertyDescriptor(vue, 'jobList')).toEqual(descriptor)
    expect(data.value).toEqual(['first'])
    vue.jobList = ['second']
    watchers.get('jobList')(vue.jobList)
    expect(data.value).toEqual(['second'])
    cleanup()
    expect(watchers.has('jobList')).toBeFalse()
  })

  test('keeps the Vue instance context when returning a method hook', async () => {
    const calls = []
    const vue = {
      pageChangeAction(page) {
        calls.push({ context: this, page })
        return this.page
      },
      page: 7,
    }
    document.querySelector = () => ({ __vue__: vue })

    const pageChange = await useHookVueFn('#jobs', 'pageChangeAction')()

    expect(pageChange(2)).toBe(7)
    expect(calls).toEqual([{ context: vue, page: 2 }])
  })
})
