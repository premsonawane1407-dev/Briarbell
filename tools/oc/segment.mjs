// Finds the pieces on a sheet photographed on a grey, mottled background with soft shadows: which pixels are piece, and which pieces there are.
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b
const sat = (r, g, b) => {
  const mx = Math.max(r, g, b)
  return mx === 0 ? 0 : (mx - Math.min(r, g, b)) / mx
}

/** The typical background colour: the median of the plainly grey, mid-light pixels. */
export function backgroundColour(img) {
  const { width: w, height: h, data } = img
  const rs = []
  const gs = []
  const bs = []
  for (let i = 0; i < w * h; i += 7) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]
    if (sat(r, g, b) < 0.12 && lum(r, g, b) > 100 && lum(r, g, b) < 190) {
      rs.push(r); gs.push(g); bs.push(b)
    }
  }
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1]
  return [med(rs), med(gs), med(bs)]
}

/** 1 where there is piece, 0 for background and for the grey shadows round the pieces. */
export function foreground(img, { threshold = 38 } = {}) {
  const { width: w, height: h, data } = img
  const [br, bg, bb] = backgroundColour(img)
  const bl = lum(br, bg, bb)
  const m = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]
    const d = Math.max(Math.abs(r - br), Math.abs(g - bg), Math.abs(b - bb))
    if (d < threshold) continue
    // a soft shadow: darker than the background and still grey
    if (lum(r, g, b) < bl && sat(r, g, b) < 0.16) continue
    m[i] = 1
  }
  return m
}

export function erode(m, w, h, r = 1) {
  let cur = m
  for (let k = 0; k < r; k++) {
    const out = new Uint8Array(w * h)
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      out[i] = cur[i] && cur[i - 1] && cur[i + 1] && cur[i - w] && cur[i + w] ? 1 : 0
    }
    cur = out
  }
  return cur
}

export function dilate(m, w, h, r = 1) {
  let cur = m
  for (let k = 0; k < r; k++) {
    const out = new Uint8Array(w * h)
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      out[i] = cur[i] || cur[i - 1] || cur[i + 1] || cur[i - w] || cur[i + w] ? 1 : 0
    }
    cur = out
  }
  return cur
}

/** Fills the holes in a mask: anything not reachable from the border through empty pixels is filled. */
export function fillHoles(m, w, h) {
  const reach = new Uint8Array(w * h)
  const stack = []
  const push = (i) => { if (!m[i] && !reach[i]) { reach[i] = 1; stack.push(i) } }
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1) }
  while (stack.length) {
    const i = stack.pop()
    const x = i % w, y = (i / w) | 0
    if (x > 0) push(i - 1)
    if (x < w - 1) push(i + 1)
    if (y > 0) push(i - w)
    if (y < h - 1) push(i + w)
  }
  const out = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) out[i] = reach[i] ? 0 : 1
  return out
}

/** The separate pieces of a mask: { id, area, x0, y0, x1, y1 } for each, biggest first, and a label per pixel. */
export function components(m, w, h, minArea = 150) {
  const label = new Int32Array(w * h)
  const out = []
  let next = 1
  const stack = []
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || label[s]) continue
    let area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0
    label[s] = next
    stack.push(s)
    while (stack.length) {
      const i = stack.pop()
      area++
      const x = i % w, y = (i / w) | 0
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j >= 0 && m[j] && !label[j]) { label[j] = next; stack.push(j) }
      }
    }
    out.push({ id: next, area, x0, y0, x1: x1 + 1, y1: y1 + 1 })
    next++
  }
  return { label, list: out.filter((c) => c.area >= minArea).sort((a, b) => b.area - a.area) }
}
