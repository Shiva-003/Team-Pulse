import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['*-service/src/**/*.test.ts', 'lambdas/**/*.test.ts'],
    environment: 'node',
    // Windows dev machines can crash workers when many fork at once; 3 is plenty for these fast suites.
    poolOptions: { forks: { maxForks: 3, minForks: 1 } },
    env: {
      NODE_ENV: 'test',
      MIN_GROUP_SIZE: '5', // the privacy suppression tests run with the strict setting; the app default is 1
      LOG_LEVEL: 'silent',
      JWT_ACCESS_SECRET: 'test-access-secret-change-me-123456',
    },
  },
});
