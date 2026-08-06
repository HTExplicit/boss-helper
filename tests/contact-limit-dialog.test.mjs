import { describe, expect, test } from 'bun:test'

const {
  CONTACT_LIMIT_DIALOG_CONFIRM,
  CONTACT_LIMIT_DIALOG_MESSAGE,
  CONTACT_LIMIT_DIALOG_SELECTOR,
  CONTACT_LIMIT_DIALOG_TITLE,
  isContactLimitShortcut,
  installContactLimitShortcut,
  toggleContactLimitHook,
} = await import('../src/entrypoints/boss/contactLimitDialog')

function shortcutEvent(overrides = {}) {
  return {
    code: 'KeyL',
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    repeat: false,
    isComposing: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopPropagation() {
      this.propagationStopped = true
    },
    ...overrides,
  }
}

function nativeTarget({ nativeStart } = {}) {
  let isDialogOpen = false
  const delegatedPosts = []
  const startCalls = []
  const officialLimitResponse = {
    code: 1,
    message: 'limit',
    zpData: {
      bizCode: 1,
      bizData: {
        chatRemindDialog: {
          title: CONTACT_LIMIT_DIALOG_TITLE,
          content: CONTACT_LIMIT_DIALOG_MESSAGE,
          buttonList: [{ text: CONTACT_LIMIT_DIALOG_CONFIRM }],
          remindType: 2,
        },
      },
    },
  }
  const axios = {
    post: async (url, ...args) => {
      delegatedPosts.push({ url, args })
      return officialLimitResponse
    },
  }
  const startChat =
    nativeStart ??
    (async (job, options) => {
      startCalls.push({ job, options })
      const response = await axios.post('/wapi/zpgeek/friend/add.json', {
        job,
        options,
      })
      if (response?.zpData?.bizData?.chatRemindDialog) {
        isDialogOpen = true
      }
      return response
    })
  const runtime = Object.assign(
    (moduleId) => {
      if (moduleId === 49490) return { Z: startChat }
      if (moduleId === 49657) return { A: axios }
      throw new Error(`unknown module: ${moduleId}`)
    },
    { m: { 49490: {}, 49657: {} } },
  )
  const target = {
    document: {
      querySelector(selector) {
        expect(selector).toBe(CONTACT_LIMIT_DIALOG_SELECTOR)
        return isDialogOpen ? {} : null
      },
    },
    webpackChunkgeek: {
      push(chunk) {
        chunk[2](runtime)
      },
    },
  }

  return {
    target,
    axios,
    delegatedPosts,
    officialLimitResponse,
    startCalls,
    startChat,
    setDialogOpen(value) {
      isDialogOpen = value
    },
  }
}

describe('BOSS contact limit shortcut hook', () => {
  test('matches Ctrl+Shift+L only on supported job routes', () => {
    expect(isContactLimitShortcut(shortcutEvent(), '/web/geek/jobs')).toBeTrue()
    expect(isContactLimitShortcut(shortcutEvent(), '/web/geek/job-recommend')).toBeTrue()
    expect(isContactLimitShortcut(shortcutEvent(), '/web/geek/chat')).toBeFalse()
    expect(isContactLimitShortcut(shortcutEvent({ altKey: true }), '/web/geek/jobs')).toBeFalse()
    expect(isContactLimitShortcut(shortcutEvent({ metaKey: true }), '/web/geek/jobs')).toBeFalse()
    expect(isContactLimitShortcut(shortcutEvent({ repeat: true }), '/web/geek/jobs')).toBeFalse()
    expect(
      isContactLimitShortcut(shortcutEvent({ isComposing: true }), '/web/geek/jobs'),
    ).toBeFalse()
  })

  test('enables the hook without showing a dialog until native start-chat is called', async () => {
    const { target, axios, delegatedPosts, startCalls, startChat } = nativeTarget()
    const originalPost = axios.post

    expect(toggleContactLimitHook(target)).toBe('enabled')
    expect(startCalls).toEqual([])
    expect(delegatedPosts).toEqual([])
    expect(target.document.querySelector(CONTACT_LIMIT_DIALOG_SELECTOR)).toBeNull()

    const response = await startChat({}, { source: 'click' })

    expect(response.zpData.bizData.chatRemindDialog).toEqual({
      title: CONTACT_LIMIT_DIALOG_TITLE,
      content: CONTACT_LIMIT_DIALOG_MESSAGE,
      buttonList: [{ text: CONTACT_LIMIT_DIALOG_CONFIRM }],
      remindType: 2,
    })
    expect(startCalls).toEqual([{ job: {}, options: { source: 'click' } }])
    expect(delegatedPosts).toEqual([])
    expect(target.document.querySelector(CONTACT_LIMIT_DIALOG_SELECTOR)).toEqual({})

    expect(toggleContactLimitHook(target)).toBe('disabled')
    expect(axios.post).toBe(originalPost)
  })

  test('restores the real 150-limit response after the hook is disabled', async () => {
    const { target, axios, delegatedPosts, officialLimitResponse, startChat } = nativeTarget()
    const originalPost = axios.post

    expect(toggleContactLimitHook(target)).toBe('enabled')
    await startChat({}, { source: 'preview' })
    expect(delegatedPosts).toEqual([])

    expect(toggleContactLimitHook(target)).toBe('disabled')
    const response = await startChat({}, { source: 'real' })

    expect(response).toBe(officialLimitResponse)
    expect(axios.post).toBe(originalPost)
    expect(delegatedPosts).toHaveLength(1)
    expect(delegatedPosts[0].url).toBe('/wapi/zpgeek/friend/add.json')
  })

  test('toggles the hook from one capture-phase shortcut listener', async () => {
    const { target, axios, startCalls, startChat } = nativeTarget()
    const listeners = []
    const removed = []
    const results = []
    const originalPost = axios.post
    const shortcutTarget = {
      addEventListener(type, listener, capture) {
        listeners.push({ type, listener, capture })
      },
      removeEventListener(type, listener, capture) {
        removed.push({ type, listener, capture })
      },
    }
    const stop = installContactLimitShortcut({
      target: shortcutTarget,
      getPath: () => '/web/geek/jobs',
      toggle: () => toggleContactLimitHook(target),
      onResult(value) {
        results.push(value)
      },
    })

    expect(listeners).toHaveLength(1)
    const event = shortcutEvent()
    listeners[0].listener(event)
    await Promise.resolve()
    expect(event.defaultPrevented).toBeTrue()
    expect(event.propagationStopped).toBeTrue()
    expect(results).toEqual(['enabled'])
    expect(startCalls).toEqual([])
    expect(axios.post).not.toBe(originalPost)

    listeners[0].listener(shortcutEvent())
    await Promise.resolve()
    expect(results).toEqual(['enabled', 'disabled'])
    expect(axios.post).toBe(originalPost)

    await startChat({}, { source: 'real-after-toggle' })
    expect(startCalls).toHaveLength(1)

    stop()
    expect(removed).toEqual([listeners[0]])
  })

  test('cleans up an active hook when the shortcut listener is removed', () => {
    const { target, axios } = nativeTarget()
    const originalPost = axios.post
    const listeners = []
    const shortcutTarget = {
      addEventListener(type, listener, capture) {
        listeners.push({ type, listener, capture })
      },
      removeEventListener() {},
    }

    const stop = installContactLimitShortcut({
      target: shortcutTarget,
      getPath: () => '/web/geek/jobs',
      toggle: () => toggleContactLimitHook(target),
    })
    listeners[0].listener(shortcutEvent())
    expect(axios.post).not.toBe(originalPost)

    stop()
    expect(axios.post).toBe(originalPost)
  })

  test('returns unavailable when the BOSS webpack runtime is not ready', () => {
    const target = {
      document: {
        querySelector() {
          return null
        },
      },
    }

    expect(toggleContactLimitHook(target)).toBe('unavailable')
  })
})
