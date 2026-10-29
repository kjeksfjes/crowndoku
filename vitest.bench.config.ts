import { defineConfig } from 'vitest/config'

// Generator surveys/benchmarks live in scripts/ and are run on demand.
export default defineConfig({
  test: { include: ['scripts/**/*.test.ts'], testTimeout: 0 },
})
