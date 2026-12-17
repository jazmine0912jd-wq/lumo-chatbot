import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: { LUMO_DB_PATH: ':memory:' },
    testTimeout: 30_000,
  },
});
