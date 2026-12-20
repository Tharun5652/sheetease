import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

// SHEETEASE_ARTIFACT=1 builds a hosted-preview variant: relative paths, in-memory routing,
// no service worker, and downloads through the host page's download capability.
const artifact = process.env.SHEETEASE_ARTIFACT === '1'
// onnxruntime-web ships 15–28 MB WebAssembly files. Transformers.js loads them from jsDelivr on
// first use of an on-device AI model (and only then), so the copies the bundler would emit are
// dropped: they exceed Cloudflare's 25 MiB asset limit and are never requested.
const dropOrtWasm = { name: 'drop-ort-wasm', generateBundle(_: unknown, bundle: Record<string, unknown>) { for (const k of Object.keys(bundle)) if (/ort-wasm[^/]*\.wasm$/.test(k)) delete bundle[k] } }
const SEARCH = 'SheetEase, a free local-first spreadsheet app. Fill simple forms, type records in plain words, scan barcodes and attach photos, then export real Excel workbooks with formulas and totals. Burgundy and cream Liquid Glass design with a landing page and a workspace with sidebar, editor grid, forms, analytics and backups.'

export default defineConfig({
  base: artifact ? './' : (process.env.SHEETEASE_BASE ?? '/'),
  define: { __ARTIFACT__: JSON.stringify(artifact) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es', plugins: () => [dropOrtWasm] },
  plugins: [
    dropOrtWasm,
    react(),
    tailwindcss(),
    artifact && {
      name: 'artifact-html',
      transformIndexHtml: (html: string) => html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '').replace(/(src|href)="\/(theme-boot\.js|favicon\.svg)"/g, '$1="./$2"').replace('</title>', `</title>\n    <meta name="claude:search" content="${SEARCH}" />`),
    },
    !artifact && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/*.png', 'fonts/*.woff2'],
      manifest: {
        name: 'SheetEase',
        short_name: 'SheetEase',
        description: 'You do the work. We handle the Excel.',
        theme_color: '#790B13',
        background_color: '#FFF0DC',
        display: 'standalone',
        start_url: './app',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // The OCR engine and language files are cached the first time they are used instead.
        globIgnores: ['vendor/**'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/vendor\//],
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.startsWith('/vendor/'), handler: 'CacheFirst', options: { cacheName: 'sheetease-vendor', expiration: { maxEntries: 30 } } },
        ],
      },
    }),
  ],
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false } } },
  preview: { proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false } } },
  build: { chunkSizeWarningLimit: 1500, outDir: artifact ? 'dist-artifact' : 'dist' },
  test: { environment: 'jsdom', include: ['src/**/*.test.ts'] },
} as never)
