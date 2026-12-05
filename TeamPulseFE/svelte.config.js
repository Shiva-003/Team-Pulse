import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // SPA: one index.html fallback; every route is rendered in the browser (S3 + CloudFront in AWS).
    adapter: adapter({ fallback: 'index.html', strict: false }),
    alias: { $lib: 'src/lib' },
  },
};

export default config;
