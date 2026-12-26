import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'

// VITE_SINGLE=1 vyrobí jeden HTML súbor, ktorý funguje aj bez servera
const single = !!process.env.VITE_SINGLE
export default defineConfig({ base: './', plugins: [react(), ...(single ? [viteSingleFile()] : [])], build: { outDir: single ? 'dist-single' : 'dist', chunkSizeWarningLimit: 2000 }, test: { include: ['tests/*.test.ts'] } })
