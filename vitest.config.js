import { defineConfig } from 'vitest/config'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
)

// Deliberately not reusing vite.config.js's plugins here - basicSsl() and the
// maplibre worker-copy plugin only matter for `vite`/`vite build` and would
// just add startup cost (or risk cert generation) for a plain unit-test run.
// Many raid fixtures are written as Nepal wall-clock times (the raid day is
// the Nepal date): run the suite in that zone on any machine.
// eslint-disable-next-line no-undef
process.env.TZ = 'Asia/Kathmandu'

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Automatic JSX runtime (matches vite.config.js's @vitejs/plugin-react,
  // without actually loading that plugin here) - every component source
  // file assumes it (none of them import React themselves), so without
  // this every one of them throws "React is not defined" the moment a
  // test renders it.
  esbuild: {
    jsx: 'automatic',
  },
  test: {
    environment: 'node',
    // Component tests (.test.jsx) need a DOM - everything else (plain
    // util tests) stays on the faster/lighter node environment above.
    environmentMatchGlobs: [['src/**/*.test.jsx', 'jsdom']],
    include: ['src/**/*.test.js', 'src/**/*.test.jsx'],
    setupFiles: ['src/test/setupTests.js'],
  },
})
