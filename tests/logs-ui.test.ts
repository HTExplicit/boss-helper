import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'

import type { Log } from '@/composables/useHelper/type'

const state = vi.hoisted(() => ({ helper: null as unknown }))

vi.mock('@/composables/useHelper', () => ({ useHelper: () => state.helper }))

const ModalStub = defineComponent({
  name: 'UModal',
  props: { open: Boolean },
  template: '<div v-if="open"><slot name="body" /><slot name="footer" /></div>',
})

let Logs: (typeof import('@/components/Tabs/Logs.vue'))['default']
let clearLogs: ReturnType<typeof vi.fn>

beforeAll(async () => {
  const entries: Log[] = [
    {
      title: '前端工程师',
      state: 'success',
      state_name: '投递成功',
      message: '已发送招呼语',
    },
    {
      title: '后端工程师',
      state: 'danger',
      state_name: '请求失败',
      message: '请求被限流',
    },
  ]
  clearLogs = vi.fn()
  state.helper = {
    logs: Object.assign(ref(entries), { clear: clearLogs }),
    deliveryRuntime: { phase: ref('idle') },
  }
  Logs = (await import('@/components/Tabs/Logs.vue')).default
})

function mountLogs() {
  return mount(Logs, {
    props: { helper: state.helper as never },
    global: {
      stubs: {
        UModal: ModalStub,
      },
    },
  })
}

describe('Logs', () => {
  it('supports search and status filtering without a maintenance placeholder', async () => {
    const wrapper = mountLogs()

    expect(wrapper.text()).not.toContain('维护当中')
    expect(wrapper.findAll('[data-testid="log-row"]')).toHaveLength(2)

    await wrapper.get('[data-testid="log-search"]').setValue('后端')
    expect(wrapper.findAll('[data-testid="log-row"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('请求被限流')

    await wrapper.get('[data-testid="log-search"]').setValue('')
    await wrapper.get('[data-testid="log-filter-success"]').trigger('click')
    expect(wrapper.findAll('[data-testid="log-row"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('前端工程师')
  })

  it('requires confirmation before clearing the current log list', async () => {
    const wrapper = mountLogs()

    await wrapper.get('[data-testid="clear-logs"]').trigger('click')
    expect(clearLogs).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('清空当前任务的 2 条日志')

    await wrapper.get('[data-testid="confirm-clear-logs"]').trigger('click')
    expect(clearLogs).toHaveBeenCalledOnce()
  })

  it('keeps read access but locks log clearing during an active task', () => {
    ;(state.helper as any).deliveryRuntime.phase.value = 'delivering'
    const wrapper = mountLogs()

    expect(wrapper.findAll('[data-testid="log-row"]')).toHaveLength(2)
    expect(wrapper.get('[data-testid="clear-logs"]').attributes()).toHaveProperty('disabled')
    expect(wrapper.text()).toContain('暂停任务后可清空日志')

    ;(state.helper as any).deliveryRuntime.phase.value = 'idle'
  })
})
