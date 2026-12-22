import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { sentryVitePlugin } from '@sentry/vite-plugin';

export default defineConfig({
  build: {
    sourcemap: 'hidden',
  },
  worker: {
    format: 'es',
  },
  // Pre-bundle at startup so adding it later doesn't leave the dev server with a stale dependency cache.
  optimizeDeps: {
    include: ['boneyard-js/react'],
  },
  plugins: [
    tailwindcss(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Exam View Portal',
        short_name: 'ExamView',
        description: 'Advanced Exam Portal and Assessment Platform',
        theme_color: '#ffffff',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      },
      workbox: {
        // Main bundle is currently ~16MB; default 2MiB cap aborts `vite build`.
        // Prefer code-splitting later; until then allow precache of the shell chunk.
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        // Only cache the API routes minimally, primarily cache the HTML/CSS/JS shell
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // <== 365 days
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    }),
    // Upload source maps to Sentry on production builds when SENTRY_AUTH_TOKEN is provided.
    ...(process.env.SENTRY_AUTH_TOKEN
      ? [
          sentryVitePlugin({
            org: 'abc-upy',
            project: 'exam-view-frontend',
            authToken: process.env.SENTRY_AUTH_TOKEN,
            sourcemaps: {
              filesToDeleteAfterUpload: ['./dist/**/*.map'],
            },
          }),
        ]
      : []),
  ],
  server: {
    port: 7001, // Required by PLANNING.md
    proxy: {
      // Same-origin `/api` + `/socket.io` so auth cookies stay first-party in local dev.
      '/api': {
        target: 'http://localhost:7002',
        changeOrigin: true,
        timeout: 15 * 60 * 1000,
        proxyTimeout: 15 * 60 * 1000,
        // Keep Set-Cookie host-only for the Vite origin (strip Domain / Secure from API).
        configure: (proxy) => {
          proxy.on('proxyRes', (proxyRes) => {
            const raw = proxyRes.headers['set-cookie'];
            if (!raw) return;
            const list = Array.isArray(raw) ? raw : [raw];
            proxyRes.headers['set-cookie'] = list.map((cookie) =>
              String(cookie)
                .replace(/;\s*Domain=[^;]*/gi, '')
                .replace(/;\s*Secure/gi, ''),
            );
          });
        },
      },
      '/socket.io': {
        target: 'http://localhost:7002',
        changeOrigin: true,
        ws: true,
        configure: (proxy) => {
          proxy.on('error', (err) => {
            if (err?.code === 'EPIPE' || err?.code === 'ECONNRESET') return;
          });
          proxy.on('proxyReqWs', (_proxyReq, _req, socket) => {
            socket.on('error', (err) => {
              if (err?.code === 'EPIPE' || err?.code === 'ECONNRESET') return;
            });
          });
        },
      },
    },
  },
});
