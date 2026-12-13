import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
    resolve: {
        alias: {
            '@': path.resolve(import.meta.dirname),
        },
    },
    test: {
        env: {
            DO_INFERENCE_API_KEY: 'test-key',
            SPACES_KEY: 'key',
            SPACES_SECRET: 'secret',
        },
        environment: 'node',
        include: ['{app,components,lib,pipeline}/**/*.test.{ts,tsx}'],
    },
})
