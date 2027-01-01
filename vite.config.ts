import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Alles, was der Worker zum Rechnen lädt, ohne reine Typen. */
function parts(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, from] of readFileSync(file, 'utf8').matchAll(/^import (?!type )[^;]* from '(\.[^']+)';/gm)) {
    const path = join(dirname(file), from);
    parts(existsSync(`${path}.ts`) ? `${path}.ts` : path, seen);
  }
  return seen;
}
/** Ergebnisse im Speicher des Geräts gelten nur, solange Karten, Bots und Spielregeln gleich bleiben. Änderungen an der Oberfläche zählen nicht. */
const version = ['public/cards.json', 'public/combos.json', 'public/bots.json', ...[...parts('src/data/sim.worker.ts')].sort()]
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
          // Typische Listen für geschätzte Decks: einmal geladen, lassen sie sich auch ohne Netz verfeinern.
          { urlPattern: /^https:\/\/json\.edhrec\.com\/pages\/(?:average-decks|precon)\//, handler: 'StaleWhileRevalidate', options: { cacheName: 'typical-decks', expiration: { maxEntries: 40 }, cacheableResponse: { statuses: [200] } } },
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
        // Android: „Teilen“ in einer anderen App schickt eine Liste oder einen geteilten Link hierher.
        share_target: { action: './', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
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
