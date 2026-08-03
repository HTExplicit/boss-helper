import ui from '@nuxt/ui/vue-plugin'
import { createApp, type App as VueApp } from 'vue'

import App from './App.vue'
import { HelperContext, HelperKey } from './composables/useHelper'

import AppStyle from '@/assets/main.css?inline'

const WORKSPACE_TAG = 'boss-helper-workspace'

interface WorkspaceElement extends HTMLElement {
  initializeSource(): Promise<void>
}

function waitForBody(): Promise<HTMLElement> {
  if (document.body) return Promise.resolve(document.body)
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (!document.body) return
      observer.disconnect()
      resolve(document.body)
    })
    observer.observe(document.documentElement, { childList: true })
  })
}

export async function run<C extends HelperContext<C, T, S>, T, S>(
  ctx: HelperContext<C, T, S>,
): Promise<void> {
  if (!customElements.get(WORKSPACE_TAG)) {
    customElements.define(
      WORKSPACE_TAG,
      class extends HTMLElement implements WorkspaceElement {
        private vueApp: VueApp | null = null
        private container: HTMLElement | null = null
        private sourceInitialization: Promise<void> | null = null

        connectedCallback(): void {
          if (this.vueApp) return
          const shadow = this.shadowRoot ?? this.attachShadow({ mode: 'open' })
          if (!this.container) {
            const style = document.createElement('style')
            style.textContent = AppStyle
            shadow.appendChild(style)

            this.container = document.createElement('div')
            this.container.id = 'app-root'
            shadow.appendChild(this.container)
          }

          const app = createApp(App)
          app.use(ui)
          app.provide(HelperKey, ctx as never)
          app.mount(this.container)
          this.vueApp = app
        }

        disconnectedCallback(): void {
          this.vueApp?.unmount()
          this.vueApp = null
        }

        initializeSource(): Promise<void> {
          this.sourceInitialization ??= ctx.onMount()
          return this.sourceInitialization
        }
      },
    )
  }

  const body = await waitForBody()
  let workspace = document.querySelector<WorkspaceElement>(WORKSPACE_TAG)
  if (!workspace) {
    workspace = document.createElement(WORKSPACE_TAG) as WorkspaceElement
    body.appendChild(workspace)
  }
  if (typeof workspace.initializeSource === 'function') {
    await workspace.initializeSource()
  } else {
    await ctx.onMount()
  }
}
