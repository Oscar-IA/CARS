import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Babylon is intentionally extracted into a large vendor chunk.
    chunkSizeWarningLimit: 8000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('@babylonjs/core') ||
            id.includes('@babylonjs/materials') ||
            id.includes('@babylonjs/loaders')
          ) {
            return 'babylon'
          }
        },
      },
    },
  },
})
