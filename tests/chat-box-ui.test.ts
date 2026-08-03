import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, reactive, ref } from 'vue'

const state = vi.hoisted(() => ({
  helper: null as unknown,
  settingsStore: null as unknown,
}))

vi.mock('@/composables/useHelper', () => ({ useHelper: () => state.helper }))
vi.mock('@/composables/useSettings', () => ({ useSettings: () => state.settingsStore }))

const SlideoverStub = defineComponent({
  name: 'USlideover',
  props: ['title', 'description'],
  template:
    '<aside><h2>{{ title }}</h2><p>{{ description }}</p><slot name="header" /><slot name="body" /><slot name="footer" /></aside>',
})

let ChatBox: (typeof import('@/components/ChatBox.vue'))['default']

beforeAll(async () => {
  state.settingsStore = {
    settings: reactive({
      appearance: {
        leftChat: false,
        chatBoxWidth: 480,
      },
    }),
  }
  state.helper = {
    chatModel: {
      jobs: ref([]),
      states: new Map(),
    },
    currentJob: ref(null),
    jobMaps: new Map(),
  }
  ChatBox = (await import('@/components/ChatBox.vue')).default
})

describe('AI record panel', () => {
  it('is explicitly read-only and has no fake prompt or decorative status copy', () => {
    const wrapper = mount(ChatBox, {
      props: {
        open: true,
        helper: state.helper as never,
        settingsStore: state.settingsStore as never,
      },
      global: {
        stubs: {
          USlideover: SlideoverStub,
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UChatMessages: true,
          UChatReasoning: true,
          UChatTool: true,
          USkeleton: true,
        },
      },
    })

    expect(wrapper.text()).toContain('AI 记录')
    expect(wrapper.text()).toContain('只读')
    expect(wrapper.text()).toContain('还没有可查看的岗位记录')
    expect(wrapper.findComponent({ name: 'UChatPrompt' }).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Searching...')
  })

  it('distinguishes completed and failed read-only records', async () => {
    const statusRef = ref('ready')
    const errorRef = ref<Error>()
    const helper = {
      chatModel: {
        jobs: ref(['job-1']),
        states: new Map([
          [
            'job-1',
            {
              statusRef,
              errorRef,
              messagesRef: ref([{ id: 'message-1', role: 'assistant', parts: [] }]),
            },
          ],
        ]),
      },
      currentJob: ref('job-1'),
      jobMaps: new Map([
        [
          'job-1',
          {
            jobData: {
              boss: { name: '林女士' },
              positionName: '前端工程师',
            },
          },
        ],
      ]),
    }
    const wrapper = mount(ChatBox, {
      props: {
        open: true,
        helper: helper as never,
        settingsStore: state.settingsStore as never,
      },
      global: {
        stubs: {
          USlideover: SlideoverStub,
          UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
          UChatMessages: { template: '<div><slot name="indicator" /></div>' },
          UChatReasoning: true,
          UChatTool: true,
        },
      },
    })

    expect(wrapper.text()).toContain('已完成')
    errorRef.value = new Error('模型超时')
    await nextTick()
    expect(wrapper.text()).toContain('处理失败')
    expect(wrapper.text()).toContain('模型超时')
  })
})
