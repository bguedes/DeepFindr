import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    include: ['src/renderer/**/*.test.tsx', 'src/renderer/**/*.test.ts', 'lib/__tests__/**/*.test.ts'],
    globals: false,
    setupFiles: ['src/renderer/__tests__/setup.ts']
  },
  resolve: {
    alias: {
      '../../stores': path.resolve(__dirname, 'stores'),
      '../../../stores': path.resolve(__dirname, 'stores'),
      '../../../../stores': path.resolve(__dirname, 'stores')
    }
  }
})
