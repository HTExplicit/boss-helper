import { mount } from '@vue/test-utils'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

const state = vi.hoisted(() => ({ controller: null as any }))

vi.mock('@/features/task/useTaskWorkspace', () => ({
  createTaskWorkspaceController: () => state.controller,
  provideTaskWorkspaceController: vi.fn(),
}))
vi.mock('@/components/Tabs/Filter.vue', () => ({
  default: { name: 'Filter', template: '<div data-testid="source-summary" />' },
}))
vi.mock('@/components/Tabs/ScreeningRules.vue', () => ({
  default: { name: 'ScreeningRules', template: '<div data-testid="rules" />' },
}))
vi.mock('@/components/Tabs/ScreeningProgress.vue', () => ({
  default: { name: 'ScreeningProgress', template: '<div data-testid="screening-progress" />' },
}))
vi.mock('@/components/Tabs/ScreeningResults.vue', () => ({
  default: { name: 'ScreeningResults', template: '<div data-testid="results" />' },
}))
vi.mock('@/components/Tabs/ScreeningAudit.vue', () => ({
  default: {
    name: 'ScreeningAudit',
    emits: ['openDelivery'],
    template:
      '<button data-testid="audit" type="button" @click="$emit(\'openDelivery\')">预检</button>',
  },
}))
vi.mock('@/components/Tabs/DeliveryTask.vue', () => ({
  default: { name: 'DeliveryTask', template: '<div data-testid="delivery-monitor" />' },
}))
vi.mock('@/components/Tabs/DeliveryConfirmation.vue', () => ({
  default: { name: 'DeliveryConfirmation', template: '<div data-testid="confirmation-host" />' },
}))

let Workbench: (typeof import('@/components/Tabs/Workbench.vue'))['default']
const stage = ref('configure')
const sourceState = ref('ready')
const requestDelivery = vi.fn()

beforeAll(async () => {
  state.controller = {
    stage,
    runtime: {
      phase: ref('idle'),
      sessionSnapshot: ref(null),
      remainingDeliveryAllowance: computed(() => 118),
      error: ref(null),
      requestDelivery,
    },
    helper: {
      sourceState,
      sourceError: ref(null),
      closeWorkspace: vi.fn(),
      onMount: vi.fn().mockResolvedValue(undefined),
    },
    applyError: ref(null),
    editConfiguration: vi.fn(),
    startNewTask: vi.fn(),
  }
  Workbench = (await import('@/components/Tabs/Workbench.vue')).default
})

beforeEach(() => {
  stage.value = 'configure'
  sourceState.value = 'ready'
  requestDelivery.mockClear()
})

function mountWorkbench() {
  return mount(Workbench, {
    global: {
      stubs: {
        UIcon: true,
        UButton: { template: '<button v-bind="$attrs"><slot /></button>' },
      },
    },
  })
}

describe('Task workspace stage matrix', () => {
  it.each([
    ['configure', 'rules'],
    ['screening', 'screening-progress'],
    ['review', 'results'],
    ['running', 'delivery-monitor'],
    ['reviewing', 'delivery-monitor'],
    ['completed', 'delivery-monitor'],
  ])('renders only the %s stage content', async (nextStage, testId) => {
    stage.value = nextStage
    const wrapper = mountWorkbench()

    wrapper.get(`[data-testid="${testId}"]`)
    wrapper.get('[data-testid="confirmation-host"]')
    expect(wrapper.get('[data-task-view="task"]').attributes('data-task-stage')).toBe(nextStage)
  })

  it('shows state-specific source recovery without exposing task actions', () => {
    stage.value = 'source'
    sourceState.value = 'empty'
    const wrapper = mountWorkbench()

    expect(wrapper.get('[data-testid="source-stage"]').attributes('data-source-state')).toBe(
      'empty',
    )
    expect(wrapper.text()).toContain('当前页面还没有可处理的岗位')
    expect(wrapper.find('[data-testid="rules"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="audit"]').exists()).toBe(false)
  })

  it('opens confirmation from the checked list without navigating away', async () => {
    stage.value = 'review'
    const wrapper = mountWorkbench()

    await wrapper.get('[data-testid="audit"]').trigger('click')

    expect(requestDelivery).toHaveBeenCalledOnce()
    wrapper.get('[data-task-view="task"]')
  })
})
