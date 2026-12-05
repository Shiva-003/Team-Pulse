import { sveltekit } from '@sveltejs/kit/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

// Same-origin API: the browser only ever talks to /api/*. Locally Vite forwards each path prefix to its
// service; in AWS, CloudFront sends /api/* to the ALB, which does the same path routing.
const target = (port: number) => ({ target: `http://localhost:${port}`, changeOrigin: false });

export default defineConfig({
  plugins: [sveltekit(), svelteTesting()],
  server: {
    proxy: {
      '/api/auth': target(4001),
      '/api/users': target(4001),
      '/api/teams': target(4001),
      '/api/habits': target(4002),
      '/api/goals': target(4002),
      '/api/challenges': target(4003),
      '/api/events': target(4004),
      '/api/streaks': target(4004),
      '/api/insights': target(4005),
      '/api/notifications': target(4006),
      '/api/recommendations': target(4007),
    },
  },
  test: {
    testTimeout: 20_000, // slow Windows + Docker machines time out the 5s default
    include: ['src/**/*.test.ts'],
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    globals: false,
  },
});
