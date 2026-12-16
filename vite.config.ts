import { defineConfig } from 'vite'
import { webData } from './scripts/web-data.ts'

export default defineConfig({
  define: { __VF_ARCHIVE__: JSON.stringify(webData()) },
  build: {
    rolldownOptions: { input: ['index.html', 'self-check.html'] },
  },
})
