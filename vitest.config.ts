import { defineConfig } from 'vitest/config'

export default defineConfig({ define: { __BUILD_TIME__: JSON.stringify('test') }, test: { environment: 'jsdom' } })
