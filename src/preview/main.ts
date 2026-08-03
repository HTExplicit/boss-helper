import ui from '@nuxt/ui/vue-plugin'
import { createApp } from 'vue'

import App from '@/App.vue'
import { HelperKey } from '@/composables/useHelper'
import { useSettings } from '@/composables/useSettings'

import { createPreviewHelper, type PreviewScenario } from './mockServices'

import '@/assets/main.css'

const supportedScenarios = new Set<PreviewScenario>([
  'source',
  'empty',
  'config',
  'review',
  'confirm',
  'running',
  'completed',
  'error',
  'settings',
  'ai',
])
const requested = new URLSearchParams(location.search).get('scenario') as PreviewScenario | null
const scenario = requested && supportedScenarios.has(requested) ? requested : 'config'

if (!location.pathname.includes('/web/geek/')) {
  history.replaceState({}, '', `/web/geek/jobs?scenario=${scenario}`)
}

const settingsStore = useSettings()
await settingsStore.init()
settingsStore.settings.filter.direction.enabled = true
settingsStore.settings.filter.direction.targetKeywords = ['前端', 'Vue']
settingsStore.settings.filter.direction.excludeKeywords = ['设计', '销售']
settingsStore.settings.filter.salary.enabled = true
settingsStore.settings.filter.salary.min = 20
settingsStore.settings.delivery.limit = 120
settingsStore.settings.delivery.intervalSeconds = 8
settingsStore.settings.appearance.defaultShowChatBox = scenario === 'ai'
settingsStore.settings.ai.models = [
  {
    id: 'preview-model',
    name: '筛选模型',
    baseUrl: 'https://api.example.test/v1',
    model: 'reasoning-large',
    apiKey: 'preview-only',
  },
]
settingsStore.settings.ai.filteringModel = 'preview-model'

const app = createApp(App)
app.use(ui)
app.provide(HelperKey, createPreviewHelper(scenario) as never)
app.mount('#app-root')
