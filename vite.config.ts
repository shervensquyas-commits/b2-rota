import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// identificador da versão: data + commit (igual no app e em /version.json)
const BUILD = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '.') + (process.env.VERCEL_GIT_COMMIT_SHA ? '-' + process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : '');

export default defineConfig({
  define: { __B2_BUILD__: JSON.stringify(BUILD) },
  plugins: [
    react(),
    { name: 'b2-version', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) }); } },
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/*.png', 'media/mascote.webp', 'media/avatar-*.webp'],
      manifest: {
        name: 'B2 Rota',
        short_name: 'B2 Rota',
        description: 'Planeje, entregue e ganhe. Gestão de entregas para Bárbara e Beatriz.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#170a3a',
        theme_color: '#4c1d95',
        categories: ['business', 'productivity', 'navigation'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'Nova entrega', url: '/#entregas/nova', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Rota de hoje', url: '/#rotas', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] }
        ]
      },
      workbox: {
        importScripts: ['/push-sw.js'],
        globIgnores: ['push-sw.js'],
        globPatterns: ['**/*.{js,mjs,css,html,png,webp,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://tiles.openfreemap.org',
            handler: 'CacheFirst',
            options: { cacheName: 'b2-mapa', expiration: { maxEntries: 6000, maxAgeSeconds: 60 * 60 * 24 * 90 }, cacheableResponse: { statuses: [0, 200] } }
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'b2-fontes', expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } }
          },
          {
            urlPattern: ({ url }) => url.href.includes('tesseract') || url.href.includes('tessdata'),
            handler: 'CacheFirst',
            options: { cacheName: 'b2-ocr', expiration: { maxEntries: 20 }, cacheableResponse: { statuses: [0, 200] } }
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/media/') && url.pathname.endsWith('.mp4'),
            handler: 'CacheFirst',
            options: { cacheName: 'b2-video', rangeRequests: true, cacheableResponse: { statuses: [200] } }
          }
        ]
      }
    })
  ],
  build: { chunkSizeWarningLimit: 1500 }
});
