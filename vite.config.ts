import { defineConfig } from 'vite'
import { webData, machData } from './scripts/web-data.ts'

export default defineConfig({
  define: {
    __VF_ARCHIVE__: JSON.stringify(webData()),
    __VF_MACH__: JSON.stringify(machData()),
  },
  build: {
    rolldownOptions: { input: ['index.html', 'self-check.html', 'sandbox.html'] },
  },
})
