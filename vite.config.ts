import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Ergebnisse im Speicher des Geräts gelten nur, solange Karten, Bots und Spielregeln gleich bleiben. */
const version = ['public/cards.json', 'public/combos.json', 'public/bots.json', 'src/rules/brackets.ts', ...readdirSync('src/analysis').sort().map((f) => `src/analysis/${f}`)]
  .reduce((h, f) => h.update(readFileSync(f)), createHash('sha1')).digest('hex').slice(0, 12);

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(version) },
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
