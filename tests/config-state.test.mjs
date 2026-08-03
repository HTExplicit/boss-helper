import { describe, expect, test } from 'bun:test'

const { defaultFormData } = await import('../src/composables/conf/info')
const { createDefaultFormData, mergeFormData, replaceFormData, resetFormData } =
  await import('../src/composables/conf/state')

describe('configuration state', () => {
  test('does not mutate defaults while editing filter rules', () => {
    const state = createDefaultFormData()
    state.jobTitle.enable = true
    state.jobTitle.include = false
    state.jobTitle.value.push('运维')
    state.jobContent.value.push('销售')

    expect(defaultFormData.jobTitle.enable).toBeFalse()
    expect(defaultFormData.jobTitle.include).toBeTrue()
    expect(defaultFormData.jobTitle.value).not.toContain('运维')
    expect(defaultFormData.jobContent.value).not.toContain('销售')
  })

  test('merges saved filter switches and keywords into the live object', () => {
    const state = createDefaultFormData()
    const identity = state

    mergeFormData(state, {
      jobTitle: { enable: true, include: false, value: ['运维'], options: [] },
      jobContent: { enable: true, include: false, value: ['销售'], options: [] },
    })

    expect(state).toBe(identity)
    expect(state.jobTitle).toMatchObject({ enable: true, include: false, value: ['运维'] })
    expect(state.jobContent).toMatchObject({ enable: true, include: false, value: ['销售'] })
  })

  test('resets changed and unknown fields to pristine defaults', () => {
    const state = createDefaultFormData()
    state.jobTitle = { enable: true, include: false, value: ['运维'], options: [] }
    state.legacyUnknown = true

    resetFormData(state)

    expect(state.jobTitle).toEqual(defaultFormData.jobTitle)
    expect('legacyUnknown' in state).toBeFalse()
    expect(state.jobTitle).not.toBe(defaultFormData.jobTitle)
  })

  test('replaces stale preset fields without sharing source references', () => {
    const state = createDefaultFormData()
    state.legacyUnknown = true
    const saved = createDefaultFormData()
    saved.jobTitle = { enable: true, include: false, value: ['运维'], options: [] }

    replaceFormData(state, saved)
    state.jobTitle.value.push('开发')

    expect('legacyUnknown' in state).toBeFalse()
    expect(state.jobTitle.value).toEqual(['运维', '开发'])
    expect(saved.jobTitle.value).toEqual(['运维'])
  })
})
