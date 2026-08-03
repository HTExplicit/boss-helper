import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  apps: [] as Array<{
    mount: ReturnType<typeof vi.fn>
    unmount: ReturnType<typeof vi.fn>
  }>,
  createApp: vi.fn(),
}))

vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return { ...actual, createApp: (...args: unknown[]) => state.createApp(...args) }
})
vi.mock('@nuxt/ui/vue-plugin', () => ({ default: {} }))
vi.mock('@/App.vue', () => ({ default: {} }))
vi.mock('@/assets/main.css?inline', () => ({ default: ':host { position: fixed; }' }))
vi.mock('@/composables/useHelper', () => ({
  HelperContext: class {},
  HelperKey: Symbol('helper'),
}))

let run: (typeof import('@/index'))['run']

beforeAll(async () => {
  run = (await import('@/index')).run
})

beforeEach(() => {
  document.body.replaceChildren()
  state.apps.length = 0
  state.createApp.mockReset().mockImplementation(() => {
    const app = {
      mount: vi.fn(),
      unmount: vi.fn(),
      use: vi.fn(),
      provide: vi.fn(),
    }
    state.apps.push(app)
    return app
  })
})

afterEach(() => {
  document.querySelector('boss-helper-workspace')?.remove()
})

describe('workspace mount lifecycle', () => {
  it('mounts one body-level workspace, initializes once and reconnects without moving native DOM', async () => {
    const nativeSource = document.createElement('section')
    nativeSource.id = 'native-job-source'
    document.body.appendChild(nativeSource)
    const firstContext = { onMount: vi.fn().mockResolvedValue(undefined) }
    const duplicateContext = { onMount: vi.fn().mockResolvedValue(undefined) }

    await run(firstContext as never)
    await run(duplicateContext as never)

    const workspaces = document.querySelectorAll('boss-helper-workspace')
    expect(workspaces).toHaveLength(1)
    const workspace = workspaces[0] as HTMLElement
    expect(workspace.parentElement).toBe(document.body)
    expect(nativeSource.parentElement).toBe(document.body)
    expect(firstContext.onMount).toHaveBeenCalledOnce()
    expect(duplicateContext.onMount).not.toHaveBeenCalled()
    expect(state.createApp).toHaveBeenCalledOnce()
    expect(workspace.shadowRoot?.querySelector('#app-root')).not.toBeNull()

    const originalShadow = workspace.shadowRoot
    workspace.remove()
    document.body.appendChild(workspace)

    expect(workspace.shadowRoot).toBe(originalShadow)
    expect(state.createApp).toHaveBeenCalledTimes(2)
    expect(firstContext.onMount).toHaveBeenCalledOnce()
    expect(state.apps[0]?.unmount).toHaveBeenCalledOnce()
  })
})
