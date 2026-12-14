// Cutting a piece out of a sheet: restrict the matte to a box, keep the one big piece in it, clean the edge, give it a soft alpha,
// and let the colour bleed to the edge so smooth scaling never blends in the grey. Adapted from PuppetShow's tools/ismerie/build-assets.mjs.
import { components, dilate, erode } from './segment.mjs'
import { openMask, closeMask } from './matte.mjs'

export function blurMask(m, w, h, r) {
  let cur = Float32Array.from(m)
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0
      for (let d = -r; d <= r; d++) { const xx = x + d; if (xx >= 0 && xx < w) { s += cur[y * w + xx]; n++ } }
      tmp[y * w + x] = s / n
    }
    const out = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0
      for (let d = -r; d <= r; d++) { const yy = y + d; if (yy >= 0 && yy < h) { s += tmp[yy * w + x]; n++ } }
      out[y * w + x] = s / n
    }
    cur = out
  }
  return cur
}

/**
 * @param img     the decoded sheet
 * @param mask    the sheet's matte (1 = piece)
 * @param box     [x0, y0, x1, y1] a box that holds the piece (and none of its neighbours' pixels, or they are dropped as smaller pieces)
 * @param opts    pad, open (erode+dilate to lose halos), minDark: pixels darker than this inside the piece are shadows and go
 */
export function cutBox(img, mask, box, { pad = 3, open = 1, seed = null, keep = 1, soft = 2 } = {}) {
  const W = img.width
  const x0 = Math.max(0, box[0] - pad), y0 = Math.max(0, box[1] - pad)
  const x1 = Math.min(img.width, box[2] + pad), y1 = Math.min(img.height, box[3] + pad)
  const w = x1 - x0, h = y1 - y0
  // only the pixels inside the box proper (not the pad) may belong to the piece
  let m = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x0 + x, sy = y0 + y
    if (sx >= box[0] && sx < box[2] && sy >= box[1] && sy < box[3]) m[y * w + x] = mask[sy * W + sx]
  }
  if (open) m = dilate(erode(m, w, h, 1 + open), w, h, open)
  const { label, list } = components(m, w, h, 1)
  if (!list.length) throw new Error('nothing in box ' + box)
  const chosen = new Set()
  if (seed) {
    const id = label[(seed[1] - y0) * w + (seed[0] - x0)]
    if (id) chosen.add(id)
  }
  for (let i = 0; i < keep && chosen.size < keep; i++) chosen.add(list[i].id)
  m = m.map((_, i) => (chosen.has(label[i]) ? 1 : 0))
  const core = erode(m, w, h, 1)
  const rgb = new Float32Array(w * h * 3)
  const have = new Uint8Array(w * h)
  const inner = erode(core, w, h, 1)
  for (let i = 0; i < w * h; i++) if (inner[i]) {
    const s = ((y0 + ((i / w) | 0)) * W + x0 + (i % w)) * 4
    rgb[i * 3] = img.data[s]; rgb[i * 3 + 1] = img.data[s + 1]; rgb[i * 3 + 2] = img.data[s + 2]; have[i] = 1
  }
  for (let pass = 0; pass < 5; pass++) {
    const nh = Uint8Array.from(have)
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      if (have[i]) continue
      let n = 0, r = 0, g = 0, b = 0
      for (const j of [i - 1, i + 1, i - w, i + w]) if (have[j]) { n++; r += rgb[j * 3]; g += rgb[j * 3 + 1]; b += rgb[j * 3 + 2] }
      if (n) { rgb[i * 3] = r / n; rgb[i * 3 + 1] = g / n; rgb[i * 3 + 2] = b / n; nh[i] = 1 }
    }
    have.set(nh)
  }
  const sm = blurMask(core, w, h, soft)
  const out = Buffer.alloc(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const v = Math.min(1, Math.max(0, (sm[i] - 0.18) / 0.64))
    const o = i * 4
    if (have[i]) { out[o] = rgb[i * 3]; out[o + 1] = rgb[i * 3 + 1]; out[o + 2] = rgb[i * 3 + 2] }
    out[o + 3] = Math.round(v * v * (3 - 2 * v) * 255)
  }
  return trim({ width: w, height: h, data: out })
}

export function trim(p) {
  let x0 = p.width, y0 = p.height, x1 = 0, y1 = 0
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (p.data[(y * p.width + x) * 4 + 3] > 8) {
    if (x < x0) x0 = x
    if (x >= x1) x1 = x + 1
    if (y < y0) y0 = y
    if (y >= y1) y1 = y + 1
  }
  return crop(p, x0, y0, x1, y1)
}

export function crop(p, x0, y0, x1, y1) {
  const w = x1 - x0, h = y1 - y0
  const out = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) p.data.copy(out, y * w * 4, ((y0 + y) * p.width + x0) * 4, ((y0 + y) * p.width + x1) * 4)
  return { width: w, height: h, data: out }
}

/** Area-averaged resize, premultiplied so soft edges stay clean. */
export function resize(p, nw, nh) {
  const out = Buffer.alloc(nw * nh * 4)
  const sx = p.width / nw, sy = p.height / nh
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const xa = x * sx, xb = (x + 1) * sx, ya = y * sy, yb = (y + 1) * sy
    let r = 0, g = 0, b = 0, a = 0, wsum = 0
    for (let yy = Math.floor(ya); yy < Math.ceil(yb); yy++) for (let xx = Math.floor(xa); xx < Math.ceil(xb); xx++) {
      const wt = (Math.min(xb, xx + 1) - Math.max(xa, xx)) * (Math.min(yb, yy + 1) - Math.max(ya, yy))
      if (wt <= 0 || xx >= p.width || yy >= p.height) continue
      const o = (yy * p.width + xx) * 4
      const al = p.data[o + 3] / 255
      r += p.data[o] * al * wt; g += p.data[o + 1] * al * wt; b += p.data[o + 2] * al * wt; a += al * wt; wsum += wt
    }
    const o = (y * nw + x) * 4
    if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a }
    out[o + 3] = Math.round((a / wsum) * 255)
  }
  return { width: nw, height: nh, data: out }
}

export const fitHeight = (p, h) => (p.height <= h ? p : resize(p, Math.round((p.width * h) / p.height), h))

/** Gives the clear pixels beside a piece's edge the edge's own colour, so smooth scaling never blends in black (a dark outline). */
export function bleed(p, passes = 8) {
  const { width: w, height: h, data } = p
  const have = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) have[i] = data[i * 4 + 3] > 0 ? 1 : 0
  for (let k = 0; k < passes; k++) {
    const next = Uint8Array.from(have)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (have[i]) continue
      let n = 0, r = 0, g = 0, b = 0
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const xx = x + dx, yy = y + dy
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
        const j = yy * w + xx
        if (have[j]) { n++; r += data[j * 4]; g += data[j * 4 + 1]; b += data[j * 4 + 2] }
      }
      if (n) { data[i * 4] = r / n; data[i * 4 + 1] = g / n; data[i * 4 + 2] = b / n; next[i] = 1 }
    }
    have.set(next)
  }
}

/** A contact sheet: pieces laid out in rows on a dark backing, to look at the cut. */
export function contactSheet(pieces, width = 1600, gap = 16, bg = [38, 38, 44]) {
  let x = gap, y = gap, rowH = 0
  const placed = []
  for (const [name, p] of pieces) {
    if (x + p.width + gap > width) { x = gap; y += rowH + gap; rowH = 0 }
    placed.push([p, x, y]); x += p.width + gap; rowH = Math.max(rowH, p.height)
  }
  const height = y + rowH + gap
  const data = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i++) { data[i * 4] = bg[0]; data[i * 4 + 1] = bg[1]; data[i * 4 + 2] = bg[2]; data[i * 4 + 3] = 255 }
  for (const [p, px, py] of placed) for (let yy = 0; yy < p.height; yy++) for (let xx = 0; xx < p.width; xx++) {
    const s = (yy * p.width + xx) * 4, d = ((py + yy) * width + px + xx) * 4, a = p.data[s + 3] / 255
    for (let c = 0; c < 3; c++) data[d + c] = p.data[s + c] * a + data[d + c] * (1 - a)
  }
  return { width, height, data }
}
