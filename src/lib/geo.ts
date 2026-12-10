// Where a node sits on the map. The hub gives a country, not a place, so each
// country has one point: its capital, or the city its data centres gather in.

import { lang } from "./i18n.ts"

const names: Partial<Record<string, Intl.DisplayNames | null>> = {}
const namer = (l: string) => {
  if (names[l] === undefined) {
    try { names[l] = new Intl.DisplayNames([l], { type: "region" }) } catch { names[l] = null /* older browsers: codes only */ }
  }
  return names[l]
}
// The short names a status page wants, where the standard ones run long.
const SHORT: Record<string, Record<string, string>> = {
  en: { HK: "Hong Kong", MO: "Macau", KR: "Korea", US: "United States", GB: "United Kingdom", RU: "Russia", AE: "UAE", TW: "Taiwan" },
  zh: { HK: "香港", MO: "澳门", TW: "台湾", AE: "阿联酋" },
}

export function regionName(cc: string): string {
  const l = lang()
  if (SHORT[l][cc]) return SHORT[l][cc]
  try { return namer(l === "zh" ? "zh-Hans" : "en")?.of(cc) ?? cc } catch { return cc }
}

/** [latitude, longitude] */
export const GEO: Record<string, [number, number]> = {
  CN: [31.2, 121.5], HK: [22.3, 114.2], MO: [22.2, 113.5], TW: [25, 121.5], JP: [35.7, 139.7], KR: [37.5, 127], SG: [1.35, 103.8],
  MY: [3.1, 101.7], TH: [13.75, 100.5], VN: [10.8, 106.7], PH: [14.6, 121], ID: [-6.2, 106.8], IN: [19.1, 72.9], PK: [24.9, 67],
  BD: [23.8, 90.4], AE: [25.2, 55.3], SA: [24.7, 46.7], IL: [32.1, 34.8], TR: [41, 28.9], RU: [55.75, 37.6], UA: [50.45, 30.5],
  KZ: [43.2, 76.9], MN: [47.9, 106.9], DE: [50.1, 8.7], NL: [52.4, 4.9], GB: [51.5, -0.1], FR: [48.9, 2.35], IE: [53.35, -6.26],
  BE: [50.85, 4.35], LU: [49.6, 6.1], CH: [47.4, 8.5], AT: [48.2, 16.4], CZ: [50.1, 14.4], PL: [52.2, 21], SE: [59.3, 18.1],
  NO: [59.9, 10.75], FI: [60.2, 24.9], DK: [55.7, 12.6], IS: [64.1, -21.9], IT: [45.5, 9.2], ES: [40.4, -3.7], PT: [38.7, -9.1],
  GR: [38, 23.7], RO: [44.4, 26.1], BG: [42.7, 23.3], HU: [47.5, 19], RS: [44.8, 20.5], MD: [47, 28.8], LV: [56.95, 24.1],
  LT: [54.7, 25.3], EE: [59.4, 24.75], US: [38.5, -98], CA: [43.7, -79.4], MX: [19.4, -99.1], BR: [-23.5, -46.6], AR: [-34.6, -58.4],
  CL: [-33.45, -70.67], CO: [4.7, -74.1], PE: [-12.05, -77.04], ZA: [-26.2, 28.05], EG: [30.05, 31.25], NG: [6.5, 3.4],
  KE: [-1.3, 36.8], MA: [33.6, -7.6], AU: [-33.9, 151.2], NZ: [-36.85, 174.76], KH: [11.55, 104.9], NP: [27.7, 85.3],
  LK: [6.9, 79.85], QA: [25.3, 51.5], BH: [26.2, 50.6], KW: [29.4, 48], OM: [23.6, 58.4], IR: [35.7, 51.4], IQ: [33.3, 44.4],
  GE: [41.7, 44.8], AM: [40.2, 44.5], AZ: [40.4, 49.9], BY: [53.9, 27.55], SK: [48.15, 17.1], SI: [46.05, 14.5], HR: [45.8, 16],
  CY: [35.2, 33.4], MT: [35.9, 14.5], PA: [9, -79.5], CR: [9.9, -84.1], VE: [10.5, -66.9], EC: [-0.2, -78.5], UY: [-34.9, -56.2],
}
