import { describe, expect, test } from 'bun:test'

import { parseHTML } from 'linkedom'

const { createDocumentCustomEvent, ProvideContentAdapter } =
  await import('../src/message/contentScriptShare')

describe('content message bridge events', () => {
  test('creates events from the receiving document realm', () => {
    const { document, CustomEvent } = parseHTML('<html><body></body></html>')
    const event = createDocumentCustomEvent(document, 'message', { ok: true })

    expect(event).toBeInstanceOf(CustomEvent)
    expect(() => document.dispatchEvent(event)).not.toThrow()
    expect(event.detail).toEqual({ ok: true })
  })

  test('cleans up from the document that registered the listener', () => {
    const { document } = parseHTML('<html><body></body></html>')
    const previousDocument = globalThis.document
    try {
      globalThis.document = document
      const cleanup = new ProvideContentAdapter().onMessage(() => undefined)
      globalThis.document = undefined

      expect(cleanup).not.toThrow()
    } finally {
      globalThis.document = previousDocument
    }
  })

  test('does not register a listener when no document exists', () => {
    const previousDocument = globalThis.document
    try {
      globalThis.document = undefined
      const cleanup = new ProvideContentAdapter().onMessage(() => undefined)

      expect(cleanup).not.toThrow()
    } finally {
      globalThis.document = previousDocument
    }
  })
})
