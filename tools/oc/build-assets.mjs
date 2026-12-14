// Cuts the paper-doll pieces of the village's heroine out of the sheets in "OC PACK 1/" and writes them as transparent PNGs, with a
// manifest of their sizes and pivots, to public/character/. Run:  npm run assets
// The sheets are the user's own and are never modified. A contact sheet is written next to the parts so the cut can be checked by eye.
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng, encodePng } from './png.mjs'
import { matte } from './matte.mjs'
import { bleed, contactSheet, crop, cutBox, resize } from './cut.mjs'

const SRC = 'OC PACK 1'
const OUT = 'public/character'
// contact sheets and tests are for looking at while building; they are not shipped with the game
const DEBUG = 'tools/oc/_debug'
mkdirSync(DEBUG, { recursive: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const SHEETS = {
  parts: 'Gemini_Generated_Image_coq35ecoq35ecoq3.png', // the painted parts, flat on grey
  legs: 'Gemini_Generated_Image_u79oosu79oosu79o.png', // legs with knee tabs, socks and boots
  faces: 'Gemini_Generated_Image_9t7zuk9t7zuk9t7z.png', // six moods, each a whole head
}
const sheets = {}
const sheet = (key, opts) => (sheets[key] ??= (() => {
  const img = decodePng(readFileSync(join(SRC, SHEETS[key])))
  return { img, mask: matte(img, opts) }
})())

const parts = {}
const manifest = {}
const save = (name, p, extra = {}) => {
  bleed(p)
  parts[name] = p
  writeFileSync(join(OUT, name + '.png'), encodePng(p))
  manifest[name] = { w: p.width, h: p.height, ...extra }
}

/** Where a piece is a frame with openings (hair round the face), the sheet's grey seen through them is not paper: it goes clear. */
function clearLight(name, threshold) {
  const p = parts[name]
  for (let i = 0; i < p.width * p.height; i++) {
    const o = i * 4
    if (p.data[o + 3] && 0.299 * p.data[o] + 0.587 * p.data[o + 1] + 0.114 * p.data[o + 2] > threshold) p.data[o + 3] = 0
  }
  writeFileSync(join(OUT, name + '.png'), encodePng(p))
}

/** Paints over a small mark (the sheet's sparkle watermark) with the skin colour round it. */
function inpaintWhite(p, x0, y0, x1, y1) {
  const { width: w, data } = p
  const bad = new Uint8Array(p.width * p.height)
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const o = (y * w + x) * 4
    if (data[o + 3] > 0 && data[o] > 205 && data[o + 1] > 195 && data[o + 2] > 185) bad[y * w + x] = 1
  }
  // grow the mark a little, then fill from the pixels around it
  for (let k = 0; k < 4; k++) {
    const g = Uint8Array.from(bad)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (bad[y * w + x]) for (const j of [-1, 1, -w, w]) g[y * w + x + j] = 1
    bad.set(g)
  }
  for (let pass = 0; pass < 40; pass++) {
    let any = false
    const next = Uint8Array.from(bad)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * w + x
      if (!bad[i]) continue
      let n = 0, r = 0, g = 0, b = 0
      for (const j of [i - 1, i + 1, i - w, i + w]) if (!bad[j]) { n++; r += data[j * 4]; g += data[j * 4 + 1]; b += data[j * 4 + 2] }
      if (n) { data[i * 4] = r / n; data[i * 4 + 1] = g / n; data[i * 4 + 2] = b / n; next[i] = 0 } else any = true
    }
    bad.set(next)
    if (!any) break
  }
}

/* ---------------------------------------------------------------- the body parts */
{
  const { img, mask } = sheet('parts')
  const cut = (name, box, extra, opts) => save(name, cutBox(img, mask, box, opts), extra)
  cut('hair-front', [268, 76, 538, 278])
  clearLight('hair-front', 128)
  cut('hair-back', [551, 65, 826, 286])
  cut('hairclip', [232, 297, 285, 343])
  cut('collar', [357, 298, 453, 362])
  cut('shirt', [232, 387, 385, 566])
  cut('pinafore', [426, 362, 684, 734])
  cut('sleeve-a', [93, 369, 199, 540])
  cut('sleeve-b', [665, 368, 770, 539])
  cut('forearm-a', [94, 557, 151, 688])
  cut('forearm-b', [713, 543, 770, 688])
  cut('hand-a', [61, 706, 123, 803])
  cut('hand-b', [741, 705, 803, 803])
  cut('rivet', [710, 889, 731, 917], {}, { open: 0, pad: 2 })
}

/* ------------------------------------------------------------------ legs and boots */
{
  const { img, mask } = sheet('legs', { dark: 60, distance: 46 })
  const boxes = { a: [225, 425, 420, 885], b: [445, 425, 640, 870] }
  for (const side of ['a', 'b']) {
    const leg = cutBox(img, mask, boxes[side])
    // the brass rivet at the knee: the pin the thigh turns on
    let sx = 0, sy = 0, n = 0
    for (let y = 0; y < leg.height; y++) for (let x = 0; x < leg.width; x++) {
      const o = (y * leg.width + x) * 4
      const r = leg.data[o], g = leg.data[o + 1], b = leg.data[o + 2]
      if (leg.data[o + 3] > 200 && r - b > 55 && r > 90 && r < 215 && g > 60 && y > leg.height * 0.3 && y < leg.height * 0.75) { sx += x; sy += y; n++ }
    }
    if (n < 30) throw new Error('no knee rivet found on leg ' + side)
    const rx = sx / n, ry = sy / n
    // the thigh is the paper capsule: everything above the rivet, and a disc round it (the capsule's rounded end). The shin is everything
    // below the rivet and the same disc, so it carries the cuff and the part of the leg that hides under the thigh.
    const R = 64
    const make = (upper) => {
      const p = { width: leg.width, height: leg.height, data: Buffer.from(leg.data) }
      for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
        const inDisc = Math.hypot(x - rx, y - ry) <= R
        const keep = inDisc || (upper ? y <= ry : y >= ry)
        if (!keep) p.data[(y * p.width + x) * 4 + 3] = 0
      }
      return p
    }
    const upper = make(true)
    const lower = make(false)
    // trim each, and remember where the rivet lands in each piece
    const trimmed = (p) => {
      let x0 = p.width, y0 = p.height, x1 = 0, y1 = 0
      for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (p.data[(y * p.width + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1) }
      return { p: crop(p, x0, y0, x1, y1), x0, y0 }
    }
    const tu = trimmed(upper)
    const tl = trimmed(lower)
    save('thigh-' + side, tu.p, { pivot: [rx - tu.x0, ry - tu.y0], hip: [tu.p.width / 2, R * 0.55] })
    save('shin-' + side, tl.p, { pivot: [rx - tl.x0, ry - tl.y0] })
  }
  save('boot-a', cutBox(img, mask, [205, 880, 372, 1105]), { ankle: null })
  save('boot-b', cutBox(img, mask, [498, 885, 660, 1105]), { ankle: null })
}

/* ---------------------------------------------------------------------- faces */
// Every face is a whole head: the same shape on every sheet, so swapping them (replacement animation, as in real stop motion) never
// moves the head. Each is placed on a canvas of one size by the top left of its silhouette, so the swap does not jitter either.
{
  const place = (list, canvasW, canvasH) => list.map((p) => {
    const out = { width: canvasW, height: canvasH, data: Buffer.alloc(canvasW * canvasH * 4) }
    for (let y = 0; y < Math.min(p.height, canvasH); y++) p.data.copy(out.data, y * canvasW * 4, y * p.width * 4, y * p.width * 4 + Math.min(p.width, canvasW) * 4)
    return out
  })
  const faces = sheet('faces')
  const faceBoxes = {
    'face-gentle': [22, 26, 395, 418], 'face-delight': [437, 25, 810, 418], 'face-surprise': [853, 26, 1226, 418],
    'face-sad': [22, 437, 394, 828], 'face-cross': [437, 436, 810, 828], 'face-sleepy': [854, 437, 1226, 828],
  }
  const cuts = Object.entries(faceBoxes).map(([k, b]) => [k, cutBox(faces.img, faces.mask, b, { open: 1 })])
  const W = Math.max(...cuts.map(([, p]) => p.width)), H = Math.max(...cuts.map(([, p]) => p.height))
  const placed = place(cuts.map(([, p]) => p), W, H)
  // the sparkle watermark sits on the sleepy face's cheek
  const sl = cuts.findIndex(([k]) => k === 'face-sleepy')
  inpaintWhite(placed[sl], Math.round(W * 0.66), Math.round(H * 0.62), Math.round(W * 0.93), Math.round(H * 0.86))
  placed.forEach((p, i) => save(cuts[i][0], p))
}

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1))
{
  // each leg put back together (shin, then thigh over it, pinned at the rivets) and bent: to see that the split is invisible
  const comp = { width: 900, height: 420, data: Buffer.alloc(900 * 420 * 4, 0) }
  for (let i = 0; i < 900 * 420; i++) { comp.data[i * 4] = 60; comp.data[i * 4 + 1] = 60; comp.data[i * 4 + 2] = 70; comp.data[i * 4 + 3] = 255 }
  const blit = (p, ox, oy, ang, px, py) => {
    const c = Math.cos(ang), s = Math.sin(ang)
    for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
      const al = p.data[(y * p.width + x) * 4 + 3] / 255
      if (al <= 0) continue
      const dx = x - px, dy = y - py
      const X = Math.round(ox + dx * c - dy * s), Y = Math.round(oy + dx * s + dy * c)
      if (X < 0 || Y < 0 || X >= comp.width || Y >= comp.height) continue
      const d = (Y * comp.width + X) * 4
      for (let k = 0; k < 3; k++) comp.data[d + k] = p.data[(y * p.width + x) * 4 + k] * al + comp.data[d + k] * (1 - al)
    }
  }
  const bends = [0, 0.5, 1.2]
  bends.forEach((ang, i) => {
    const ox = 120 + i * 280, oy = 150
    const sh = manifest['shin-a'].pivot, th = manifest['thigh-a'].pivot
    blit(parts['shin-a'], ox, oy, ang, sh[0], sh[1])
    blit(parts['thigh-a'], ox, oy, 0, th[0], th[1])
  })
  writeFileSync(join(DEBUG, '_legtest.png'), encodePng(comp))
}
const order = Object.keys(parts)
writeFileSync(join(DEBUG, '_contact.png'), encodePng(contactSheet(order.map((k) => [k, parts[k]]), 2200)))
console.log(order.length, 'pieces written to', OUT)
for (const k of order) console.log(k.padEnd(14), manifest[k].w + 'x' + manifest[k].h, manifest[k].pivot ? 'pivot ' + manifest[k].pivot.map((v) => v.toFixed(0)) : '')
