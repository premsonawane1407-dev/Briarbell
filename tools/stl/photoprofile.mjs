// Prints the photo's silhouette (per row) and the colour on its centre line, to line the photo up with the 3D figure.
import { readFileSync } from 'node:fs'
import { decodePng } from '../oc/png.mjs'
const img = decodePng(readFileSync(process.argv[2]))
const { width: W, height: H, data } = img
const a = (x, y) => data[(y * W + x) * 4 + 3]
let top = H, bot = 0
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a(x, y) > 128) { top = Math.min(top, y); bot = Math.max(bot, y) }
console.log('size', W, H, 'opaque rows', top, '→', bot)
const step = Number(process.argv[3] ?? 25)
for (let y = top; y <= bot; y += step) {
  let xl = W, xr = 0, n = 0
  for (let x = 0; x < W; x++) if (a(x, y) > 128) { xl = Math.min(xl, x); xr = Math.max(xr, x); n++ }
  // islands
  const isl = []; let cur = null
  for (let x = 0; x < W; x++) { if (a(x, y) > 128) { if (!cur) { cur = [x, x]; isl.push(cur) } else cur[1] = x } else if (cur && x - cur[1] > 6) cur = null }
  const cx = Math.round((xl + xr) / 2)
  const i = (y * W + 543) * 4
  console.log(String(y).padStart(4), 'h=' + ((bot - y) / (bot - top) * 98.73).toFixed(1).padStart(5), isl.map((s) => `[${s[0]}..${s[1]}]`).join(' '), ' centre rgb', data[i], data[i + 1], data[i + 2], 'a', data[i + 3])
}
