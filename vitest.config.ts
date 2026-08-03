import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify('0.7.0'),
  },
  plugins: [vue()],
  resolve: {
    alias: {
      '#imports': fileURLToPath(new URL('./tests/mocks/wxt-imports.ts', import.meta.url)),
      '@nuxt/ui/vue-plugin': fileURLToPath(
        new URL('./tests/mocks/nuxt-ui-vue-plugin.ts', import.meta.url),
      ),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '~': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'happy-dom',
    restoreMocks: true,
    include: ['tests/**/*.test.ts'],
  },
})
