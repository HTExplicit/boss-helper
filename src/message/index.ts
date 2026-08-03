import type { StorageLikeAsync } from '@vueuse/core'
import { defineProxy } from 'comctx'

import { type ContentCounter } from './contentScript'
import { ProvideContentAdapter } from './contentScriptShare'

// export type * from './background'
// export type * from './contentScript'

export const [, injectCounter] = defineProxy(() => ({}) as ContentCounter, {
  namespace: '__boss-helper-content__',
})

// export default class InjectAdapter implements Adapter {
//   sendMessage: SendMessage = (message) => {
//     window.postMessage(message, '*')
//   }

//   onMessage: OnMessage = (callback) => {
//     const handler = (event: MessageEvent<Partial<Message<Record<string, any>>> | undefined>) =>
//       callback(event.data)
//     window.addEventListener('message', handler)
//     return () => window.removeEventListener('message', handler)
//   }
// }

export const InjectAdapter = ProvideContentAdapter

export const counter = injectCounter(new InjectAdapter())
const isBuildSsr = import.meta.env.SSR

export const ExtStorage: StorageLikeAsync = {
  async getItem(key) {
    if (isBuildSsr) return null
    return counter.storageGet(key)
  },
  async setItem(key, value) {
    if (isBuildSsr) return
    await counter.storageSet(key, value)
  },
  async removeItem(key) {
    if (isBuildSsr) return
    await counter.storageRm(key)
  },
}
