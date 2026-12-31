import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
)

// maplibre-gl's worker script imports a sibling "maplibre-gl-shared.mjs"
// by a hardcoded relative path, so the two files have to be served
// next to each other, unhashed, at a stable URL — copying them into
// public/ (verbatim, from whatever maplibre-gl version is installed)
// makes Vite serve them as-is in both dev and the production build. See
// the setWorkerUrl call in TerritoryMap.jsx for the other half of this.
function copyMaplibreWorker() {
  return {
    name: 'copy-maplibre-worker',
    buildStart() {
      const dest = fileURLToPath(new URL('public/mlgl/', import.meta.url))
      mkdirSync(dest, { recursive: true })
      for (const file of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) {
        copyFileSync(
          fileURLToPath(
            new URL(`node_modules/maplibre-gl/dist/${file}`, import.meta.url)
          ),
          dest + file
        )
      }
    },
  }
}

// Same mapping as netlify.toml, so /delete-account (a static page in public/)
// also works on the dev and preview servers instead of falling into the SPA.
function staticPageUrls() {
  const rewrite = (server) => {
    server.middlewares.use((req, _res, next) => {
      req.url = req.url.replace(
        /^\/delete-account\/?(?=\?|$)/,
        '/delete-account.html'
      )
      next()
    })
  }
  return {
    name: 'static-page-urls',
    configureServer: rewrite,
    configurePreviewServer: rewrite,
  }
}

// https://vite.dev/config/
// Netlify serves from the domain root, GitHub Pages serves from /fahhkit/ —
// only apply the GH Pages base when explicitly building for that deploy.
// `npm run build:app` (the Capacitor/Android build - see App.jsx's
// VITE_APP_SHELL check) sets its own --outDir so it never collides with the
// website's own `dist`; base stays '/' since the app is served from a
// bundled WebView root either way.
export default defineConfig({
  // Web build's Settings > About version (native shows the app's own).
  // Also the app version stamped on every run upload (runPayload.js reads
  // import.meta.env.VITE_APP_VERSION): one source for every build/env file,
  // unless a build sets VITE_APP_VERSION itself.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(
      process.env.VITE_APP_VERSION || pkg.version
    ),
  },
  base: process.env.GH_PAGES ? '/fahhkit/' : '/',
  // navigator.geolocation (used all over /game and run-tracking) only
  // works in a "secure context" — localhost counts, but a phone hitting the
  // dev server over plain http://<lan-ip>:5173 does not, so it silently
  // fails with no error callback ever firing. A self-signed HTTPS cert
  // (only used for `vite`/`vite dev`, not the production build) fixes that;
  // the phone's browser will show a one-time "not secure" warning to click
  // through the first time it connects.
  plugins: [react(), basicSsl(), copyMaplibreWorker(), staticPageUrls()],
  // listen on the LAN, not just localhost, so a phone on the same wifi can load it
  server: { host: true },
  assetsInclude: ['**/*.jfif'],
  // maplibre-gl loads its parser in a Web Worker; Vite's dep pre-bundling
  // mangles that worker's own import (it never resolves, stalling every
  // vector tile fetch on the /game map), so it has to run un-bundled.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  // Production only: no debugger statements or console.log/debug in the
  // bundle (warn/error/info stay: the [auth] trail relies on them).
  esbuild: {
    drop: process.env.NODE_ENV === 'production' ? ['debugger'] : [],
    pure:
      process.env.NODE_ENV === 'production'
        ? ['console.log', 'console.debug']
        : [],
  },
  build: {
    // Real file names / lines in devtools and in the stack the error boundary
    // logs. Left out of the Capacitor build (the app's own bundle, not served).
    sourcemap: !process.env.VITE_APP_SHELL,
    // Lowest supported iOS is 15: transpile JS and CSS down to Safari 15 (the
    // default would be a newer baseline). Runtime APIs: utils/polyfills.js.
    target: ['es2020', 'safari15', 'chrome90'],
    cssTarget: ['safari15', 'chrome90'],
    rollupOptions: {
      output: {
        // Map libraries in their own long-cached chunk (loaded in parallel
        // with the app code instead of inside one 2 MB file).
        manualChunks(id) {
          if (
            /node_modules\/(maplibre-gl|leaflet|react-leaflet|@maplibre|@react-leaflet)/.test(
              id
            )
          )
            return 'vendor-map'
        },
      },
    },
  },
})
