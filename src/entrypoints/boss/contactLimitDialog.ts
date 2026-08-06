import { isBossJobRoute } from './mount'

export const CONTACT_LIMIT_SHORTCUT_CODE = 'KeyL'
export const CONTACT_LIMIT_DIALOG_SELECTOR = '.chat-block-dialog'
export const CONTACT_LIMIT_DIALOG_TITLE = '您已达到沟通上限'
export const CONTACT_LIMIT_DIALOG_MESSAGE = '您今天已与150位BOSS沟通，休息一下，明天再来吧~'
export const CONTACT_LIMIT_DIALOG_CONFIRM = '确定'

const BOSS_AXIOS_MODULE_ID = 49657
const BOSS_START_CHAT_URL = '/wapi/zpgeek/friend/add.json'
const BOSS_CHAT_REMINDER_ACTION_URL = '/wapi/zpCommon/actionLog/geek/chatremind.json'

type AxiosLike = {
  post: (url: string, ...args: unknown[]) => Promise<unknown>
}

type BossWebpackRequire = ((moduleId: number) => any) & {
  m?: Record<number, unknown>
}

type BossWebpackChunk = {
  push: (chunk: [string[], Record<string, never>, (runtime: BossWebpackRequire) => void]) => unknown
}

type NativeBossWindow = Window & {
  webpackChunkgeek?: BossWebpackChunk
}

type NativeDialogData = {
  title: string
  content: string
  buttonList: Array<{ text: string }>
  remindType: number
}

type ActiveContactLimitHook = {
  axios: AxiosLike
  originalPost: AxiosLike['post']
  patchedPost: AxiosLike['post']
}

export type ContactLimitHookResult = 'enabled' | 'disabled' | 'unavailable' | 'failed'

const activeHooks = new WeakMap<object, ActiveContactLimitHook>()

function captureBossWebpackRequire(target: NativeBossWindow): BossWebpackRequire | undefined {
  const chunks = target.webpackChunkgeek
  if (!chunks || typeof chunks.push !== 'function') {
    return undefined
  }

  let runtime: BossWebpackRequire | undefined
  chunks.push([
    [`boss-helper-contact-limit-${Date.now()}`],
    {},
    (candidate) => {
      runtime = candidate
    },
  ])
  return runtime
}

function createNativeDialogData(): NativeDialogData {
  return {
    title: CONTACT_LIMIT_DIALOG_TITLE,
    content: CONTACT_LIMIT_DIALOG_MESSAGE,
    buttonList: [{ text: CONTACT_LIMIT_DIALOG_CONFIRM }],
    // The native component closes immediately for remindType 2 and performs no follow-up action.
    remindType: 2,
  }
}

function createPreviewResponse(dialog: NativeDialogData) {
  return {
    code: 1,
    message: 'limit',
    zpData: {
      bizCode: 1,
      bizData: {
        chatRemindDialog: dialog,
      },
    },
  }
}

function disableContactLimitHook(target: NativeBossWindow): ContactLimitHookResult {
  const activeHook = activeHooks.get(target)
  if (!activeHook) {
    return 'disabled'
  }

  activeHook.axios.post = activeHook.originalPost
  activeHooks.delete(target)
  return 'disabled'
}

export function toggleContactLimitHook(target: NativeBossWindow = window): ContactLimitHookResult {
  if (activeHooks.has(target)) {
    return disableContactLimitHook(target)
  }

  const runtime = captureBossWebpackRequire(target)
  if (!runtime?.m?.[BOSS_AXIOS_MODULE_ID]) {
    return 'unavailable'
  }

  let axios: AxiosLike | undefined
  try {
    axios = runtime(BOSS_AXIOS_MODULE_ID)?.A
  } catch {
    return 'unavailable'
  }

  if (typeof axios?.post !== 'function') {
    return 'unavailable'
  }

  const originalPost = axios.post
  const dialog = createNativeDialogData()
  const patchedPost: AxiosLike['post'] = function (this: AxiosLike, url, ...args) {
    const requestUrl = String(url || '')
    if (requestUrl.includes(BOSS_START_CHAT_URL)) {
      return Promise.resolve(createPreviewResponse(dialog))
    }
    if (requestUrl.includes(BOSS_CHAT_REMINDER_ACTION_URL)) {
      return Promise.resolve({ code: 0, message: 'success', zpData: {} })
    }
    return originalPost.call(this, url, ...args)
  }

  try {
    axios.post = patchedPost
    activeHooks.set(target, { axios, originalPost, patchedPost })
    return 'enabled'
  } catch (error) {
    console.warn('[BossHelper] BOSS 原生沟通上限 Hook 安装失败', error)
    return 'failed'
  }
}

export function isContactLimitShortcut(
  event: Pick<
    KeyboardEvent,
    'code' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'repeat' | 'isComposing'
  >,
  path: string,
): boolean {
  return (
    isBossJobRoute(path) &&
    event.code === CONTACT_LIMIT_SHORTCUT_CODE &&
    event.ctrlKey &&
    event.shiftKey &&
    !event.altKey &&
    !event.metaKey &&
    !event.repeat &&
    !event.isComposing
  )
}

type ShortcutTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>

export function installContactLimitShortcut({
  target = window,
  getPath = () => window.location.pathname,
  toggle = () => toggleContactLimitHook(window),
  onResult,
}: {
  target?: ShortcutTarget
  getPath?: () => string
  toggle?: () => ContactLimitHookResult | Promise<ContactLimitHookResult>
  onResult?: (result: ContactLimitHookResult) => void
} = {}): () => void {
  let hookEnabled = false

  const handleResult = (result: ContactLimitHookResult) => {
    if (result === 'enabled') {
      hookEnabled = true
    } else if (result === 'disabled') {
      hookEnabled = false
    }
    onResult?.(result)
  }

  const handler = (event: KeyboardEvent) => {
    if (!isContactLimitShortcut(event, getPath())) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    try {
      const result = toggle()
      if (result instanceof Promise) {
        void result.then(handleResult).catch((error) => {
          console.warn('[BossHelper] BOSS 原生沟通上限 Hook 切换失败', error)
          onResult?.('failed')
        })
      } else {
        handleResult(result)
      }
    } catch (error) {
      console.warn('[BossHelper] BOSS 原生沟通上限 Hook 切换失败', error)
      onResult?.('failed')
    }
  }

  target.addEventListener('keydown', handler, true)
  return () => {
    target.removeEventListener('keydown', handler, true)
    if (hookEnabled) {
      const cleanupResult = toggle()
      hookEnabled = false
      if (cleanupResult instanceof Promise) {
        void cleanupResult.catch((error) => {
          console.warn('[BossHelper] BOSS 原生沟通上限 Hook 清理失败', error)
        })
      }
    }
  }
}
