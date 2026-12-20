// Paints the sculpted figure from the photograph of the real felt-and-linen doll.
//
// The front of the figure takes its colour straight from the photo (the sculpt was made from it, so the two line up closely; a small
// vertical warp corrects the boots). The photo cannot show her back, so the back is painted by rules (hair, sage shirt, terracotta
// straps and skirt, cream trousers) using real pixels from the same classes of cloth, so it has the same mottled, woven look.
import { readFileSync } from 'node:fs'
import { decodePng } from '../oc/png.mjs'

const CX = 556 // photo column of the figure's centre line
const PX = 13.95 // photo pixels per sculpt unit
const FOOT_ROW = 1417
// sculpt height → photo height: the sculpt's boots and lower legs are a little shorter than in the photo
const WARP = [[0, 0], [8.7, 12.0], [17.5, 17.5], [98.8, 98.8]]
const warp = (y, from = 0, to = 1) => {
  for (let i = 0; i + 1 < WARP.length; i++) {
    const a = WARP[i], b = WARP[i + 1]
    if (y <= b[from] || i === WARP.length - 2) return a[to] + ((y - a[from]) / (b[from] - a[from])) * (b[to] - a[to])
  }
  return y
}
export const toPhoto = (x, y) => [CX + x * PX, FOOT_ROW - warp(y) * PX]
export const fromPhoto = (px, row) => [(px - CX) / PX, warp((FOOT_ROW - row) / PX, 1, 0)]

const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

export function loadPhoto(file) {
  const img = decodePng(readFileSync(file))
  const { width: W, height: H, data } = img
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b
  function classify(r, g, b) {
    const L = lum(r, g, b)
    if (r > 190 && g > 150 && b < 110 && g - b > 80 && r - g < 60) return 'clip'
    if (L < 80) return 'hair'
    if (L < 135 && r - b < 55 && g < 120) return 'hair' // the lighter, warmer curls
    if (g >= r - 12 && g > b + 12 && L > 100) return 'shirt'
    if (r > g * 1.45 && b < 100 && L < 160 && r > 120) return 'terracotta'
    if (r > 180 && g > 130 && b > 95 && r - g > 25 && r - g < 70 && r - b > 55) return 'skin'
    if (r > 185 && g > 170 && b > 135 && r - b < 75) return 'cream'
    return 'other'
  }
  // pools of real pixels per class and row band, for painting the parts the photo cannot show
  const pools = {}
  const want = {
    hair: [40, 440], shirt: [380, 760], terracotta: [760, 880], cream: [930, 1190], skin: [700, 870], boot: [1262, 1412], lace: [895, 925],
  }
  for (const [name, [r0, r1]] of Object.entries(want)) {
    const cls = name === 'boot' ? 'terracotta' : name === 'lace' ? 'cream' : name
    const arr = []
    for (let y = r0; y < r1; y += 2) for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4
      if (data[i + 3] < 250) continue
      const r = data[i], g = data[i + 1], b = data[i + 2]
      let c = classify(r, g, b)
      if (name === 'boot' && c !== 'terracotta' && c !== 'other') continue
      if (name === 'skin' && (x > 330 && x < 790) ) continue // hands only (the arms are out at the sides)
      if (c === cls || (name === 'boot' && c === 'other')) arr.push([r, g, b])
    }
    pools[name] = arr
  }
  const mean = (arr) => arr.reduce((s, c) => [s[0] + c[0], s[1] + c[1], s[2] + c[2]], [0, 0, 0]).map((v) => v / arr.length)
  const palette = Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, v.length ? mean(v) : [128, 128, 128]]))

  /** Mean colour (sRGB 0..255) of the opaque pixels in a (2r+1) window; falls back to the nearest opaque pixel. */
  function sample(px, row, r = 4) {
    const cx = Math.round(px), cy = Math.round(row)
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : (y * W + x) * 4)
    let s = [0, 0, 0], n = 0
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      const i = at(x, y)
      if (i < 0 || data[i + 3] < 200) continue
      s[0] += data[i]; s[1] += data[i + 1]; s[2] += data[i + 2]; n++
    }
    if (n > (2 * r + 1) ** 2 * 0.25) return [s[0] / n, s[1] / n, s[2] / n]
    // off the silhouette: the single nearest opaque pixel (averaging a ring would mix cloth with whatever lies across the gap)
    let best = null, bd = Infinity
    for (let rad = r + 2; rad < 90 && !best; rad += 2) {
      for (let a = 0; a < 48; a++) {
        const x = Math.round(cx + Math.cos((a / 48) * Math.PI * 2) * rad), y = Math.round(cy + Math.sin((a / 48) * Math.PI * 2) * rad)
        const i = at(x, y)
        if (i < 0 || data[i + 3] < 200) continue
        const d = Math.hypot(x - cx, y - cy)
        if (d < bd) { bd = d; best = [data[i], data[i + 1], data[i + 2]] }
      }
    }
    return best ?? [128, 128, 128]
  }
  const pick = (name, seed) => { const a = pools[name]; return a[Math.floor((((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1) * a.length)] }

  return { W, H, data, sample, classify, pools, palette, pick }
}

/**
 * Colour for one vertex (sculpt units, y up, faces +z). `n` is its normal, `groups` how much it belongs to arm/leg/head/trunk.
 * Returns linear RGB 0..1.
 */
export function paintVertex(photo, p, n, groups, k) {
  const [X, Y, Z] = p
  const [px, row] = toPhoto(X, Y)
  const front = photo.sample(px, row, 4)
  const soft = photo.sample(px, row, 16)
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  const vary = (base, name, amount) => mix(base, photo.pick(name, k * 1.7 + X * 3.1 + Y * 5.3), amount)
  const P = photo.palette

  // what the back of her looks like, by height
  let back
  if (groups.armPaint > 0.5) back = front
  else if (groups.leg > 0.5) back = soft
  else if (Y >= 73.2 || groups.head > 0.6) back = vary(P.hair, 'hair', 0.55)
  else if (Y >= 71) back = vary(P.shirt, 'shirt', 0.35)
  else if (Math.abs(X) > 12 && Y >= 53) back = vary(P.shirt, 'shirt', 0.35) // sleeves, beyond the trunk
  else if (Y >= 58.8) {
    const strap = Math.abs(Math.abs(X) - 5.8) < 1.7
    back = strap ? vary(P.terracotta, 'terracotta', 0.4) : vary(P.shirt, 'shirt', 0.35)
  } else if (Y >= 56.2) back = vary(P.terracotta, 'terracotta', 0.4)
  else if (Y >= 37.6) back = vary(P.terracotta, 'terracotta', 0.4)
  else if (Y >= 35.4) back = vary(P.cream, 'lace', 0.45)
  else back = vary(P.cream, 'cream', 0.4)

  // front-facing: the photo itself; back-facing: the painted back; the sides blend
  const wFront = smooth(-0.2, 0.3, n[2])
  let c
  if (groups.armPaint > 0.5) {
    // arms: the sculpt's sleeve ends at the elbow (y about 53.8) and its forearm and mitten are skin; the photo's arms hang a little differently, so go by position along the arm
    const sleeve = smooth(53.1, 54.5, Y)
    const cloth = vary(P.shirt, 'shirt', 0.7)
    const cuff = Y > 53.2 && Y < 55.2 ? 0.86 : 1
    const skin = vary(P.skin, 'skin', 0.45)
    c = mix(skin, [cloth[0] * cuff, cloth[1] * cuff, cloth[2] * cuff], sleeve)
  } else c = mix(back, front, wFront)
  // the photo's cloth is richer than its averages: a touch more saturation, warmer hair, a little lift for the game's lighting
  const L = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
  const sat = 1.2
  c = [L + (c[0] - L) * sat, L + (c[1] - L) * sat, L + (c[2] - L) * sat]
  if (groups.head > 0.5 && L < 130 && Y > 73) c = [c[0] * 1.1, c[1] * 1.0, c[2] * 0.86]
  const lift = 1.07
  c = c.map((v) => Math.min(255, Math.max(0, v * lift)))
  return [lin(c[0]), lin(c[1]), lin(c[2])]
}

/** Where the face is in the sculpt: the centre of the skin pixels of the head in the photo. */
export function faceBox(photo) {
  let sx = 0, sy = 0, n = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
  for (let y = 170; y < 360; y++) for (let x = 420; x < 700; x++) {
    const i = (y * photo.W + x) * 4
    if (photo.data[i + 3] < 250) continue
    if (photo.classify(photo.data[i], photo.data[i + 1], photo.data[i + 2]) !== 'skin') continue
    sx += x; sy += y; n++
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  const [cx, cy] = fromPhoto(sx / n, sy / n)
  const [ax] = fromPhoto(x0, 0), [bx] = fromPhoto(x1, 0)
  const [, ay] = fromPhoto(0, y1), [, by] = fromPhoto(0, y0)
  return { center: [cx, cy], width: bx - ax, height: by - ay }
}
