// Developer aid: shows what the segmenter finds on an OC-pack sheet (a picture with the pieces boxed and numbered, and a list).
// Run: node tools/oc/inspect.mjs <file in "OC PACK 1"> <outdir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng, encodePng } from './png.mjs'
import { components } from './segment.mjs'
import { matte } from './matte.mjs'

const dir = 'OC PACK 1'
const name = process.argv[2]
const out = process.argv[3]
mkdirSync(out, { recursive: true })
const img = decodePng(readFileSync(join(dir, name)))
const { width: w, height: h } = img
const mask = matte(img)
const { list } = components(mask, w, h, 300)
console.log(name, w + 'x' + h, list.length, 'pieces')
for (const c of list.slice(0, 60)) console.log(String(c.id).padStart(4), 'area', String(c.area).padStart(7), 'box', c.x0, c.y0, c.x1, c.y1, ' size', c.x1 - c.x0, 'x', c.y1 - c.y0)
const pic = { width: w, height: h, data: Buffer.from(img.data) }
for (let i = 0; i < w * h; i++) if (!mask[i]) { pic.data[i * 4] >>= 2; pic.data[i * 4 + 1] >>= 2; pic.data[i * 4 + 2] >>= 2 }
const ids = new Set(list.map((c) => c.id))
for (const c of list) {
  for (let x = c.x0; x < c.x1; x++) for (const y of [c.y0, c.y1 - 1, c.y0 + 1, c.y1 - 2]) { const o = (y * w + x) * 4; pic.data[o] = 255; pic.data[o + 1] = 40; pic.data[o + 2] = 40 }
  for (let y = c.y0; y < c.y1; y++) for (const x of [c.x0, c.x1 - 1, c.x0 + 1, c.x1 - 2]) { const o = (y * w + x) * 4; pic.data[o] = 255; pic.data[o + 1] = 40; pic.data[o + 2] = 40 }
}
writeFileSync(join(out, 'inspect_' + name.slice(17, 25) + '.png'), encodePng(pic))
