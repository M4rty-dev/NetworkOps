import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Režim "single" vyrobí jeden HTML súbor, ktorý funguje aj bez servera.
export default defineConfig(({ mode }) => ({ base: './', plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])], build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 2000 }, test: { include: ['tests/*.test.ts'] } }))
