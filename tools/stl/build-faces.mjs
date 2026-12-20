// Cuts the painted features (brows, eyes, lips) out of the 2D doll's face plates, so they can be laid on the 3D head as transparent decals.
// The plates are whole heads (skin, ears, blush); the 3D head has its own skin, so only what differs from the skin is kept.
//   node tools/stl/build-faces.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { decodePng, encodePng } from '../oc/png.mjs'

const FACES = ['gentle', 'delight', 'surprise', 'sad', 'cross', 'sleepy']
const OUT = 'public/character3d'
mkdirSync(OUT, { recursive: true })
// the area of the plate that holds features (brows to chin), in plate pixels: the ears, hair scraps and neck are left out
const CROP = { x0: 44, y0: 92, x1: 328, y1: 338 }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

for (const id of FACES) {
  const img = decodePng(readFileSync(`public/character/face-${id}.png`))
  const { width: W, data } = img
  // the plate's own skin colour: the median of a patch of forehead
  const patch = []
  for (let y = 40; y < 84; y += 2) for (let x = 130; x < 240; x += 2) { const i = (y * W + x) * 4; if (data[i + 3] > 250) patch.push([data[i], data[i + 1], data[i + 2]]) }
  const med = [0, 1, 2].map((c) => patch.map((p) => p[c]).sort((a, b) => a - b)[patch.length >> 1])
  const w = CROP.x1 - CROP.x0, h = CROP.y1 - CROP.y0
  const out = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = CROP.x0 + x, sy = CROP.y0 + y
    const i = (sy * W + sx) * 4
    const d = Math.hypot(data[i] - med[0], data[i + 1] - med[1], data[i + 2] - med[2])
    // keep what differs strongly from skin (brows, lashes, irises, lips); the soft blush stays out, the sculpt has its own
    let a = smooth(46, 92, d) * (data[i + 3] / 255)
    // not the nose (it is sculpted), and fade toward the plate's edges so the decal has no hard border
    const nx = (sx - 185) / 34, ny = (sy - 236) / 26
    if (nx * nx + ny * ny < 1) a *= smooth(0.7, 1.0, Math.hypot(nx, ny))
    const ex = Math.min(x, w - 1 - x) / 18, ey = Math.min(y, h - 1 - y) / 18
    a *= smooth(0, 1, Math.min(ex, ey))
    const o = (y * w + x) * 4
    out[o] = data[i]; out[o + 1] = data[i + 1]; out[o + 2] = data[i + 2]; out[o + 3] = Math.round(a * 255)
  }
  writeFileSync(`${OUT}/face-${id}.png`, encodePng({ width: w, height: h, data: out }))
  console.log(id, 'skin', med.join(','), `${w}x${h}`)
}
// where the plate's nose tip sits in the crop, so the decal can be hung from the sculpt's nose
writeFileSync(`${OUT}/faces.json`, JSON.stringify({ ids: FACES, width: CROP.x1 - CROP.x0, height: CROP.y1 - CROP.y0, nose: [185 - CROP.x0, 236 - CROP.y0], plateWidth: 371 }))
