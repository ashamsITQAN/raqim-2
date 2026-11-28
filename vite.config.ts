import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import packageJson from './package.json' with { type: 'json' };

// The address the site is served under: `/` on its own domain, `/raqim/` on GitHub Pages.
const base = process.env.RAQIM_BASE ?? '/';

export default defineConfig({
  base,
  define: {
    __RAQIM_VERSION__: JSON.stringify(packageJson.version),
  },
  plugins: [
    react(),
    tailwindcss(),
    // Raqim works with no connection once it has been opened: the page, the fonts and the codecs are all kept.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'monolith.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,wasm,png,webmanifest}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        name: 'Raqim | رقيم',
        short_name: 'Raqim',
        description: 'Names, tags and copies for the audio files of a Quran recitation, by the Marqoom audio standard.',
        theme_color: '#fcfcfd',
        background_color: '#fcfcfd',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
  build: { target: 'es2023' },
});
