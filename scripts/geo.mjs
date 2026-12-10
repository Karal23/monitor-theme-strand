// Builds src/data/world.json, the map's land, from Natural Earth's 1:110m land
// (public domain) as packaged by world-atlas:
//
//   curl -fsSLo land-110m.json https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json
//   node scripts/geo.mjs land-110m.json src/data/world.json
//
// Out: `path`, the coastline as one SVG path in tenths of a degree (y is minus
// the latitude); `dots`, land on a 1.5-degree grid, a row of hex digits per band
// of latitude from `lat0` down to `lat1`.
import fs from 'node:fs'
const [, , inFile, outFile] = process.argv
const topo = JSON.parse(fs.readFileSync(inFile, 'utf8'))
const { scale, translate } = topo.transform
const arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * scale[0] + translate[0], y * scale[1] + translate[1]] }) })
const arc = i => i >= 0 ? arcs[i] : arcs[~i].slice().reverse()
// rings that cross the antimeridian are unwrapped so they stay continuous (lon may pass 180)
const ring = idx => { const r = idx.flatMap((i, k) => { const a = arc(i); return k ? a.slice(1) : a }); let off = 0; return r.map(([x, y], i) => { if (i) { const d = x + off - (r[i - 1][0] + prevOff); if (d > 180) off -= 360; else if (d < -180) off += 360 } prevOff = off; return [x + off, y] }) }
let prevOff = 0
const polys = []
for (const g of topo.objects.land.geometries) {
  if (g.type === 'Polygon') polys.push(g.arcs.map(ring))
  else if (g.type === 'MultiPolygon') for (const p of g.arcs) polys.push(p.map(ring))
}
const LAT0 = 78, LAT1 = -56
// coastline: rings, simplified by dropping points closer than 0.35 deg
let path = ''
for (const p of polys) for (const r of p) {
  const pts = []
  for (const [x, y] of r) {
    const last = pts[pts.length - 1]
    if (!last || Math.hypot(x - last[0], y - last[1]) > 0.35) pts.push([x, y])
  }
  if (pts.length < 4) continue
  if (pts.every(([, y]) => y < LAT1 || y > LAT0)) continue
  path += 'M' + pts.map(([x, y]) => `${Math.round(x * 10)} ${Math.round(-y * 10)}`).join('L') + 'Z'
}
const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c } return c }
const inLand = (x, y) => polys.some(p => inRing(x, y, p[0]) && !p.slice(1).some(h => inRing(x, y, h)))
const STEP = 1.5
const rows = []
for (let lat = LAT0 - STEP / 2; lat > LAT1; lat -= STEP) {
  let bits = ''
  for (let lon = -180 + STEP / 2; lon < 180; lon += STEP) bits += inLand(lon, lat) ? '1' : '0'
  while (bits.length % 4) bits += '0'
  rows.push(bits.match(/.{4}/g).map(b => parseInt(b, 2).toString(16)).join(''))
}
fs.writeFileSync(outFile, JSON.stringify({ step: STEP, lat0: LAT0, lat1: LAT1, dots: rows, path }))
console.log('rows', rows.length, 'cols', rows[0].length * 4, 'path bytes', path.length)
