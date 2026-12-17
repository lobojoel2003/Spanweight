import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@spanweight/clearance': src('./packages/clearance/src/index.ts'),
      '@spanweight/router': src('./packages/router/src/index.ts'),
    },
  },
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'tools/*/test/**/*.test.ts',
      'apps/web/src/**/*.test.ts',
    ],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'tools/data/src/**/*.ts', 'apps/web/src/lib/**/*.ts'],
      exclude: ['**/index.ts', 'tools/data/src/cli.ts', 'tools/data/src/demo.ts'],
      reporter: ['text-summary', 'lcov', 'json-summary'],
    },
  },
});
