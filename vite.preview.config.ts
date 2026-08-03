import { fileURLToPath, URL } from 'node:url'

import ui from '@nuxt/ui/vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import { defineConfig } from 'vite'

import { version } from './package.json'

export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),
    ui({
      colorMode: false,
      router: false,
      prose: false,
      ui: {
        colors: {
          primary: 'blue',
          neutral: 'slate',
          warning: 'orange',
          success: 'emerald',
          error: 'rose',
        },
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  resolve: {
    alias: [
      {
        find: /^@\/message$/,
        replacement: fileURLToPath(new URL('./src/preview/message.ts', import.meta.url)),
      },
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      { find: '~', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
    ],
  },
  server: {
    host: '127.0.0.1',
    port: 4178,
  },
})
