import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      // Die großen Symbole lädt das Gerät nur beim Installieren.
      includeManifestIcons: false,
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'], maximumFileSizeToCacheInBytes: 20_000_000,
        // Bilder gibt es nur auf Wunsch. Einmal geladen, bleiben sie auf dem Handy.
        globIgnores: ['**/prints.json', '**/tournaments.json', '**/*.png'],
        runtimeCaching: [
          { urlPattern: /\/tournaments\.json$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'tournaments' } },
          { urlPattern: /\/prints\.json$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'art-index' } },
          { urlPattern: /^https:\/\/cards\.scryfall\.io\/art_crop\//, handler: 'CacheFirst', options: { cacheName: 'art', expiration: { maxEntries: 80 }, cacheableResponse: { statuses: [200] } } },
        ] },
      manifest: {
        name: 'Pod Check: compare Commander decks',
        short_name: 'Pod Check',
        lang: 'en',
        display: 'standalone',
        start_url: './',
        background_color: '#1a1d20',
        theme_color: '#1a1d20',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
