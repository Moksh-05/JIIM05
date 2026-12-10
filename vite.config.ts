import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7);
const version = commit ? `${pkg.version}+${commit}` : `${pkg.version}-dev`;

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    VitePWA({
      // ask before swapping versions: a silent reload mid-workout could lose an unsaved set
      registerType: 'prompt',
      injectRegister: 'script-defer',
      includeAssets: ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', '.well-known/assetlinks.json'],
      manifest: {
        id: '/',
        name: 'JIIM — Strength Log',
        short_name: 'JIIM',
        description: 'Log every set and see, lift by lift, whether you are beating last session.',
        lang: 'en',
        dir: 'ltr',
        theme_color: '#0c0d10',
        background_color: '#0c0d10',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        categories: ['health', 'fitness', 'sports', 'lifestyle'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Start a workout', short_name: 'Train', url: '/#/train', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Ask the coach', short_name: 'Coach', url: '/#/ai', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Log body weight', short_name: 'Body', url: '/#/profile', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,json}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//, /^\/privacy\.html/, /^\/delete-account\.html/],
        cleanupOutdatedCaches: true,
        // The service worker itself takes over the moment a new one finishes installing,
        // instead of waiting for every open tab to fully close first. A PWA that's only
        // ever backgrounded (never force-closed) across several deploys could otherwise
        // sit on a stale build indefinitely — this is what makes closing and reopening
        // the app (completely normal use, no special step) always enough to pick up the
        // latest version, with nothing to tap and nothing to clear.
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\//,
            handler: 'CacheFirst',
            options: { cacheName: 'exercise-images', expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
});
