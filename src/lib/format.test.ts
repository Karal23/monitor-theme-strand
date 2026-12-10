import { ago, bytes, dur, months, price, rate, size, uptime, windows } from "./format.ts"
import { guessLang, setLang } from "./i18n.ts"
import { done, eq } from "./test.ts"

// three digits at most before the point; more places as the figure shrinks
eq(size(0), ["0", "B"], "zero bytes")
eq(size(999), ["999", "B"], "under a thousand stays in bytes")
eq(size(1000), ["0.98", "KB"], "a thousand bytes moves up a unit")
eq(size(1536), ["1.50", "KB"], "1.5 KiB")
eq(size(12.5 * 1024 ** 2), ["12.5", "MB"], "two digits, one place")
eq(size(512 * 1024 ** 3), ["512", "GB"], "three digits, none")
eq(size(-1), ["—", ""], "negative is no figure")
eq(size(NaN), ["—", ""], "NaN is no figure")
// a provider counting in thousands
eq(bytes(5e11, 1000), "500 GB", "500 GB in 1000s")
eq(bytes(5e11), "466 GB", "the same in 1024s")
eq(rate(2 * 1024 ** 2), "2.00 MB/s", "rate")
eq(rate(0), "0 B/s", "a rate of zero keeps its unit")

eq(ago(null), "—", "never seen")
eq(ago(40), "40s", "seconds")
eq(ago(600), "10m", "minutes")
eq(ago(5 * 3600), "5h", "hours")
eq(ago(3 * 86400), "3d", "days")
eq(dur(45), "45 min", "minutes")
eq(dur(130), "2h 10m", "hours and minutes")
eq(dur(120), "2h", "whole hours")
eq(dur(1500), "1d 1h", "days")
eq(uptime(30 * 86400 + 3600 * 5), "30d 5h", "uptime in days")
eq(uptime(90), "1m", "uptime in minutes")

eq(months("monthly"), 1, "named cycle")
eq(months("60m"), 60, "cycle in months")
eq(months("once"), 0, "once")
eq(Number.isNaN(months("weekly")), true, "unknown cycle")
eq(price(29.9, "CNY", "monthly"), "¥29.90/mo", "yuan a month")
eq(price(49.99, "USD", "yearly"), "US$49.99/yr", "dollars a year")
eq(price(150000, "KRW", "60m"), "₩150,000/5yr", "five years")
eq(price(18, "EUR", "semiannual"), "€18.00/6mo", "half a year")
eq(price(120, "USD", "once"), "US$120.00 once", "once")
eq(price(0, "CNY", "once"), "", "unpriced")
eq(price(5, "bogus", "monthly"), "bogus 5.00/mo", "a code Intl refuses")

// the window buttons follow the hub's retention, never a fixed 30 days
eq(windows(30).map(([, l]) => l), ["1H", "6H", "24H", "7D", "30D"], "thirty days kept")
eq(windows(7).map(([, l]) => l), ["1H", "6H", "24H", "7D"], "a week kept")
eq(windows(1).map(([, l]) => l), ["1H", "6H", "24H"], "a day kept")
eq(windows(92).map(([h]) => h), [1, 6, 24, 168, 720, 2208], "90 days dropped beside 92")
eq(windows(30, [24, 168, 720]).map(([h]) => h), [24, 168, 720], "the record's windows")

// in Chinese: spans and billing periods in words, figures unchanged
setLang("zh")
eq(ago(600), "10 分钟", "minutes ago, in Chinese")
eq(ago(5 * 3600), "5 小时", "hours ago, in Chinese")
eq(dur(45), "45 分钟", "a short span, in Chinese")
eq(dur(130), "2 小时 10 分", "hours and minutes, in Chinese")
eq(uptime(30 * 86400 + 3600 * 5), "30 天 5 小时", "uptime, in Chinese")
eq(price(29.9, "CNY", "monthly"), "¥29.90/月", "a month, in Chinese")
eq(price(150000, "KRW", "60m"), "₩150,000/5 年", "five years, in Chinese")
eq(price(18, "EUR", "semiannual"), "€18.00/6 个月", "half a year, in Chinese")
eq(price(120, "USD", "once"), "US$120.00 一次性", "once, in Chinese")
eq(bytes(5e11, 1000), "500 GB", "sizes are the same in either")
setLang("en")

eq(guessLang(["zh-CN", "en"]), "zh", "a Chinese browser")
eq(guessLang(["zh-TW"]), "zh", "traditional Chinese reads simplified before English")
eq(guessLang(["en-US", "zh-CN"]), "en", "the first preference decides")
eq(guessLang([]), "en", "no preference")

done("format")
