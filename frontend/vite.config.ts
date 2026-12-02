import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Service worker du mode hors ligne, pour la version web uniquement : l'appli
// Android (`--mode android`) et l'appli macOS (`--mode desktop`) embarquent
// déjà leurs fichiers. Les données de l'API ne passent pas par le service
// worker : elles sont mises en cache dans IndexedDB (src/lib/offline).
const pwa = VitePWA({
  registerType: 'autoUpdate',
  injectRegister: 'script-defer',
  includeAssets: ['favicon.svg', 'icons.svg'],
  manifest: {
    name: 'Fin-Track',
    short_name: 'Fin-Track',
    description: 'Suivi de vos finances personnelles : dépenses, revenus, budgets et épargne.',
    lang: 'fr',
    start_url: '/',
    display: 'standalone',
    background_color: '#f5f6fa',
    theme_color: '#2F6F5E',
    icons: [
      { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
    // Toute navigation (/depenses, /rapports…) sert l'appli en cache.
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//, /^\/up$/],
    cleanupOutdatedCaches: true,
    // Une nouvelle version s'active tout de suite, sans attendre la fermeture
    // de tous les onglets (sinon les utilisateurs restaient sur l'ancienne).
    skipWaiting: true,
    clientsClaim: true,
    maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
  },
})

export default defineConfig(({ mode }) => ({
  base: '/',
  plugins: [react(), tailwindcss(), ...(mode === 'android' || mode === 'desktop' ? [] : [pwa])],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 12005,
    // `host: true` exposait le serveur de dev sur toutes les interfaces réseau,
    // y compris depuis le LAN et via les tunnels de prévisualisation, sans
    // authentification ni HTTPS. On l'écoute uniquement sur la boucle locale.
    host: '127.0.0.1',
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:12000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    // Même restriction pour `vite preview`, souvent oublié.
    host: '127.0.0.1',
    port: 12006,
  },
  build: {
    rollupOptions: {
      output: {
        // Handled automatically by Vite
      },
    },
  },
}))
