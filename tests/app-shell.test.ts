import { shallowMount } from '@vue/test-utils'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'

const state = vi.hoisted(() => ({
  helper: null as unknown,
  settingsStore: null as unknown,
}))

vi.mock('@/composables/useHelper', () => ({
  VITE_VERSION: '0.7.0',
  useHelper: () => state.helper,
}))
vi.mock('@/composables/useSettings', () => ({
  useSettings: () => state.settingsStore,
}))
vi.mock('@/components/Menu/Version.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/ChatBox.vue', () => ({ default: { template: '<div />' } }))

let App: (typeof import('@/App.vue'))['default']
let workspaceOpen: ReturnType<typeof ref<boolean>>

beforeAll(async () => {
  vi.stubGlobal('useOverlay', () => ({ create: () => ({ open: vi.fn() }) }))
  App = (await import('@/App.vue')).default
})

beforeEach(() => {
  workspaceOpen = ref(false)
  state.settingsStore = {
    settings: reactive({
      appearance: {
        changeIcon: false,
        dynamicTitle: false,
        blurCard: false,
        leftChat: false,
        chatBoxWidth: 600,
        defaultShowChatBox: false,
        hideHeader: false,
        listSink: false,
        contentOffset: 25,
      },
      delivery: { limit: 120 },
    }),
  }
  state.helper = {
    netConf: ref(null),
    sourceState: ref('ready'),
    sourceError: ref(null),
    workspaceOpen,
    jobList: ref([]),
    userInfo: { name: '测试账号' },
    deliveryRuntime: { phase: ref('idle') },
    statistics: {
      todayData: reactive({ total: 0, success: 0 }),
      statisticsData: ref([]),
    },
    openWorkspace: () => {
      workspaceOpen.value = true
    },
    closeWorkspace: () => {
      workspaceOpen.value = false
    },
  }
})

function mountApp() {
  return shallowMount(App, {
    global: {
      stubs: {
        UApp: { template: '<div><slot /></div>' },
        UIcon: true,
        Alert: true,
        ChatBox: true,
        Workbench: {
          emits: ['openSettings', 'openActivity'],
          template:
            '<div data-testid="workbench-stub"><button data-testid="open-integrations" @click="$emit(\'openSettings\', \'integrations\')" /><button data-testid="open-activity" @click="$emit(\'openActivity\')" /></div>',
        },
        Activity: { template: '<div data-testid="activity-stub" />' },
        Settings: {
          props: ['initialSection'],
          template: '<div data-testid="settings-stub">{{ initialSection }}</div>',
        },
      },
    },
  })
}

describe('App task-centered workspace', () => {
  it('opens manually, exposes exactly three primary destinations and restores launcher focus', async () => {
    const wrapper = mountApp()

    expect(wrapper.find('.bh-workspace').exists()).toBe(false)
    expect(wrapper.get('.bh-launcher').find('svg').exists()).toBe(true)
    await wrapper.get('.bh-launcher').trigger('click')
    await nextTick()

    expect(wrapper.findAll('[data-app-nav]').map((item) => item.text())).toEqual([
      '投递任务',
      '运行记录',
      '设置',
    ])
    expect(wrapper.find('[data-testid="workbench-stub"]').exists()).toBe(true)
    expect(wrapper.get('.bh-workspace').attributes('role')).toBe('dialog')
    wrapper.get('[aria-label="处理记录"]')

    await wrapper.findAll('[data-app-nav]')[1]!.trigger('click')
    expect(wrapper.find('[data-testid="activity-stub"]').exists()).toBe(true)

    await wrapper.get('[aria-label="最小化工作台"]').trigger('click')
    await nextTick()
    expect(wrapper.find('.bh-workspace').exists()).toBe(false)
    expect(wrapper.find('.bh-launcher').exists()).toBe(true)
  })

  it('routes task actions without creating a separate delivery page', async () => {
    const wrapper = mountApp()
    await wrapper.get('.bh-launcher').trigger('click')

    await wrapper.get('[data-testid="open-integrations"]').trigger('click')
    expect(wrapper.get('[data-testid="settings-stub"]').text()).toBe('integrations')

    await wrapper.findAll('[data-app-nav]')[0]!.trigger('click')
    await wrapper.get('[data-testid="open-activity"]').trigger('click')
    expect(wrapper.find('[data-testid="activity-stub"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('投递进度')
  })

  it('returns to the task page when an active task is reopened', async () => {
    const wrapper = mountApp()
    await wrapper.get('.bh-launcher').trigger('click')
    await wrapper.findAll('[data-app-nav]')[2]!.trigger('click')
    await wrapper.get('[aria-label="最小化工作台"]').trigger('click')

    ;(state.helper as any).deliveryRuntime.phase.value = 'delivering'
    await wrapper.get('.bh-launcher').trigger('click')
    await nextTick()

    expect(wrapper.find('[data-testid="workbench-stub"]').exists()).toBe(true)
  })
})
