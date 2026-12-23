import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// Frontend build: Vite + TypeScript + Tailwind CSS v4 -> ./dist
// The Cloudflare Worker (src/worker/index.ts) is bundled separately by Wrangler
// and serves ./dist through the ASSETS binding.
export default defineConfig({
  plugins: [tailwindcss()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
  },
  server: {
    port: 5173,
    proxy: {
      // Local dev: proxy API + auth + feeds to `npm run dev:worker` (wrangler dev on 8787)
      '/api': 'http://127.0.0.1:8787',
      '/auth': 'http://127.0.0.1:8787',
      '/telegram': 'http://127.0.0.1:8787',
      '/ics': 'http://127.0.0.1:8787',
      '/u': 'http://127.0.0.1:8787',
    },
  },
});
