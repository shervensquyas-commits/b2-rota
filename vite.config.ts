import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

import { DB_SCHEMA } from './src/lib/versionCore';

// identificador da versão: data + commit (igual no app e em /version.json)
const BUILD = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '.') + (process.env.VERCEL_GIT_COMMIT_SHA ? '-' + process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : '');
// carregado pelo service worker deste build: diz ao app que versão está à espera. O nome muda sempre, para nunca misturar builds.
const SW_ID = `sw-build-${BUILD}.js`;

export default defineConfig({
  define: { __B2_BUILD__: JSON.stringify(BUILD) },
  plugins: [
    react(),
    {
      name: 'b2-preview-isolation',
      configResolved(c) {
        if (c.command !== 'build' || !process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'production') return;
        const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_ANON_KEY, prod = process.env.B2_PRODUCTION_SUPABASE_HOST;
        let safe = false;
        try { safe = !!url && !!key && !!prod && process.env.B2_SUPABASE_TARGET === 'staging' && c.env.VITE_SUPABASE_URL === url && c.env.VITE_SUPABASE_ANON_KEY === key && new URL(url).protocol === 'https:' && new URL(url).hostname !== new URL(prod.includes('://') ? prod : 'https://' + prod).hostname; } catch {}
        if (!safe) throw new Error('Preview bloqueado: staging distinto e variáveis explícitas obrigatórios.');
      }
    },
    {
      name: 'b2-version',
      generateBundle() {
        const id = JSON.stringify({ build: BUILD, db: DB_SCHEMA });
        this.emitFile({ type: 'asset', fileName: 'version.json', source: id });
        this.emitFile({ type: 'asset', fileName: SW_ID, source: `self.addEventListener('message',e=>{if(e.data&&e.data.type==='B2_BUILD'&&e.ports[0])e.ports[0].postMessage(${id})});` });
      }
    },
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
        importScripts: ['/push-sw.js', '/' + SW_ID],
        globIgnores: ['push-sw.js', 'sw-build-*.js'],
        globPatterns: ['**/*.{js,mjs,css,html,png,webp,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/media/abertura/'),
            handler: 'CacheFirst',
            options: { cacheName: 'b2-abertura', expiration: { maxEntries: 4 }, cacheableResponse: { statuses: [200] } }
          },
          {
            urlPattern: ({ url }) => /^\/media\/(garage|bot)\//.test(url.pathname) && url.pathname.endsWith('.glb'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'b2-garagem', expiration: { maxEntries: 6 }, cacheableResponse: { statuses: [200] } }
          },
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

