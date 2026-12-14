// A matte for the OC-pack sheets: paper pieces photographed on mottled grey, with soft shadows.
// The Ismerie cutter (segment.mjs) drops "dark and grey" as shadow, which also drops the black hair, and its colour distance misses the
// sage-green linen (it is almost the background's grey). Here a pixel is a piece when it is very dark (hair), plainly green (linen),
// or clearly unlike the background; then the weave's gaps are closed and the holes filled.
import { backgroundColour, dilate, erode, fillHoles } from './segment.mjs'

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b
const sat = (r, g, b) => {
  const mx = Math.max(r, g, b)
  return mx === 0 ? 0 : (mx - Math.min(r, g, b)) / mx
}

export function closeMask(m, w, h, r) {
  return erode(dilate(m, w, h, r), w, h, r)
}

export function openMask(m, w, h, r) {
  return dilate(erode(m, w, h, r), w, h, r)
}

export function matte(img, { dark = 92, green = 8.5, distance = 40, closing = 3 } = {}) {
  const { width: w, height: h, data } = img
  const [br, bg, bb] = backgroundColour(img)
  const bl = lum(br, bg, bb)
  const m = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]
    const l = lum(r, g, b)
    const d = Math.max(Math.abs(r - br), Math.abs(g - bg), Math.abs(b - bb))
    let fg = false
    if (l < dark) fg = true
    else if (g - (r + b) / 2 > green && l > 70 && l < 215) fg = true
    else if (d >= distance && !(l < bl && sat(r, g, b) < 0.16)) fg = true
    m[i] = fg ? 1 : 0
  }
  // specks of mottle are not pieces; the weave's gaps are not holes
  let c = openMask(m, w, h, 1)
  c = closeMask(c, w, h, closing)
  return fillHoles(c, w, h)
}
