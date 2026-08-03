import { Adapter, SendMessage, OnMessage, Message } from 'comctx'

export function createDocumentCustomEvent<T>(
  ownerDocument: Document,
  type: string,
  detail: T,
): CustomEvent<T> {
  const CustomEventConstructor = ownerDocument.defaultView?.CustomEvent ?? CustomEvent
  return new CustomEventConstructor(type, { detail })
}

export class ProvideContentAdapter implements Adapter {
  sendMessage: SendMessage = (message) => {
    if (typeof document === 'undefined') return

    /**
     * Compatible with Firefox
     * https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Sharing_objects_with_page_scripts#cloneinto
     */
    const detail =
      // @ts-ignore
      typeof cloneInto === 'function' ? cloneInto(message, document.defaultView) : message

    document.dispatchEvent(createDocumentCustomEvent(document, 'message', detail))
  }
  onMessage: OnMessage = (callback) => {
    if (typeof document === 'undefined') return () => undefined

    const ownerDocument = document
    const handler = (event: Event) => {
      callback((event as CustomEvent<Partial<Message> | undefined>).detail)
    }
    ownerDocument.addEventListener('message', handler)
    return () => ownerDocument.removeEventListener('message', handler)
  }
}
