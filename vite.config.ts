import { readFileSync } from "node:fs"
import { defineConfig, type Plugin } from "vite"

// A theme reads public data only, so any hub with its status page open can serve
// as the source: MONITOR_HUB=https://hub.example.com npm run dev. Without one,
// the dev server answers /api in the browser with dev/hub.js, the stand-in the
// theme site previews with, so the page runs with no hub at all. It is never
// part of the build.
const hub = process.env.MONITOR_HUB

const standIn: Plugin = {
  name: "strand-stand-in-hub",
  apply: "serve",
  transformIndexHtml: () => [
    { tag: "script", children: readFileSync(new URL("./dev/hub.js", import.meta.url), "utf8"), injectTo: "head-prepend" },
  ],
}

export default defineConfig({
  plugins: hub ? [] : [standIn],
  build: {
    // The map's land outline is 44 KB of JSON; it belongs in the entry chunk.
    chunkSizeWarningLimit: 300,
    // The font stays a file under assets/, cached for a year by the hub, rather
    // than a data URL inside the stylesheet.
    assetsInlineLimit: 0,
  },
  server: hub ? { proxy: { "/api": { target: hub, changeOrigin: true, ws: true } } } : {},
})
