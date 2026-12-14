import { type CanvasTexture } from 'three'
import { createCanvas, fractalTile, hexToRgb, mixRgb, rgb, tileNoise, toTexture, type MapPair } from './canvas'
import { makeRng, between, type Rng } from './rng'

/**
 * Procedural, hand-made-looking textures. Nothing here is a clean gradient: every surface carries brush strokes, mottling, wear and a
 * height map for the bump, so the light rakes across paper, plaster, clay and cloth and not across a flat print.
 * Each painter takes a seed, so the same name always paints the same thing.
 */

const cache = new Map<string, MapPair>()
const memo = (key: string, make: () => MapPair): MapPair => {
  let v = cache.get(key)
  if (!v) cache.set(key, (v = make()))
  return v
}

function finish(colour: HTMLCanvasElement, height: HTMLCanvasElement, repeat?: [number, number]): MapPair {
  return { map: toTexture(colour, { repeat }), bump: toTexture(height, { srgb: false, repeat }) }
}

/** Fills a canvas from a per-pixel function returning [r,g,b] and writes a matching grey height. */
function pixels(size: number, fn: (x: number, y: number, i: number) => [number, number, number, number]) {
  const c = createCanvas(size)
  const h = createCanvas(size)
  const ci = c.ctx.createImageData(size, size)
  const hi = h.ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x
    const [r, g, b, hv] = fn(x, y, i)
    ci.data[i * 4] = r; ci.data[i * 4 + 1] = g; ci.data[i * 4 + 2] = b; ci.data[i * 4 + 3] = 255
    const hh = Math.max(0, Math.min(255, hv * 255))
    hi.data[i * 4] = hh; hi.data[i * 4 + 1] = hh; hi.data[i * 4 + 2] = hh; hi.data[i * 4 + 3] = 255
  }
  c.ctx.putImageData(ci, 0, 0)
  h.ctx.putImageData(hi, 0, 0)
  return { c, h }
}

/** Wraps a stroke so it tiles: drawn at the nine offsets round the canvas. */
function wrapDraw(size: number, draw: (ox: number, oy: number) => void) {
  for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) draw(ox, oy)
}

/* ------------------------------------------------------------------- plaster */

/** Hand-painted plaster: mottled washes, brush strokes, specks, a few hairline cracks, damp rising at the foot. */
export function plaster(name: string, base: string, opts: { seed?: number; dark?: string; cracks?: number } = {}): MapPair {
  return memo('plaster:' + name, () => {
    const size = 512
    const rnd = makeRng(opts.seed ?? 11)
    const lo = hexToRgb(opts.dark ?? '#000000')
    const b = hexToRgb(base)
    const wash = fractalTile(size, rnd, [3, 6, 12, 28], [0.4, 0.3, 0.2, 0.1])
    const fine = tileNoise(size, 64, rnd)
    const { c, h } = pixels(size, (x, y, i) => {
      const w = wash[i]
      const tone = 0.9 + (w - 0.5) * 0.34 + (fine[i] - 0.5) * 0.06
      // damp at the foot of the wall (the bottom of the canvas), a little darker and greener
      const foot = Math.max(0, (y / size - 0.82) / 0.18)
      const col = mixRgb(b, lo, 0.0)
      const k = tone * (1 - foot * 0.12)
      return [col[0] * k - foot * 6, col[1] * k - foot * 2, col[2] * k - foot * 8, 0.5 + (w - 0.5) * 0.25 + (fine[i] - 0.5) * 0.3]
    })
    const ctx = c.ctx
    // brush strokes: long, soft, a little lighter or darker than the wall, mostly sideways
    for (let i = 0; i < 260; i++) {
      const x = rnd() * size, y = rnd() * size
      const len = 40 + rnd() * 110
      const ang = (rnd() - 0.5) * 0.35
      const light = rnd() < 0.5
      ctx.strokeStyle = light ? `rgba(255,248,230,${0.035 + rnd() * 0.05})` : `rgba(70,50,30,${0.03 + rnd() * 0.04})`
      ctx.lineWidth = 6 + rnd() * 16
      ctx.lineCap = 'round'
      wrapDraw(size, (ox, oy) => {
        ctx.beginPath()
        ctx.moveTo(x + ox, y + oy)
        ctx.lineTo(x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len)
        ctx.stroke()
      })
    }
    // specks of grit
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(60,45,30,0.10)' : 'rgba(255,250,235,0.14)'
      const s = 0.6 + rnd() * 1.6
      ctx.fillRect(rnd() * size, rnd() * size, s, s)
    }
    // hairline cracks, branching a little
    const hc = h.ctx
    for (let i = 0; i < (opts.cracks ?? 3); i++) {
      let x = rnd() * size, y = rnd() * size * 0.7
      let a = Math.PI / 2 + (rnd() - 0.5) * 1.2
      ctx.strokeStyle = 'rgba(50,38,28,0.45)'
      hc.strokeStyle = 'rgba(0,0,0,0.5)'
      ctx.lineWidth = hc.lineWidth = 0.8
      ctx.beginPath(); hc.beginPath(); ctx.moveTo(x, y); hc.moveTo(x, y)
      for (let s = 0; s < 14; s++) {
        a += (rnd() - 0.5) * 0.9
        x += Math.cos(a) * (5 + rnd() * 9)
        y += Math.sin(a) * (5 + rnd() * 9)
        ctx.lineTo(x, y); hc.lineTo(x, y)
      }
      ctx.stroke(); hc.stroke()
    }
    return finish(c.canvas, h.canvas)
  })
}

/* -------------------------------------------------------------------- roof */

/** Handmade clay roof tiles: rows of scalloped tiles, each its own tone, with shadow lines, soot and a little moss. */
export function roofTiles(name: string, base: string, seed = 5): MapPair {
  return memo('roof:' + name, () => {
    const size = 512
    const rnd = makeRng(seed)
    const col = createCanvas(size)
    const hei = createCanvas(size)
    const b = hexToRgb(base)
    const rows = 12, cols = 8
    const th = size / rows, tw = size / cols
    col.ctx.fillStyle = rgb(b[0] * 0.5, b[1] * 0.45, b[2] * 0.45)
    col.ctx.fillRect(0, 0, size, size)
    hei.ctx.fillStyle = '#000'
    hei.ctx.fillRect(0, 0, size, size)
    for (let r = rows + 1; r >= 0; r--) {
      for (let k = -1; k <= cols; k++) {
        const off = r % 2 ? tw / 2 : 0
        const x = k * tw + off + (rnd() - 0.5) * 3
        const y = r * th + (rnd() - 0.5) * 3
        const t = 0.82 + rnd() * 0.3
        const tint = mixRgb(b, [rnd() < 0.5 ? 150 : 215, 80, 55], rnd() * 0.22)
        const path = new Path2D()
        const rr = tw * 0.5
        path.moveTo(x + 2, y - th * 0.4)
        path.lineTo(x + tw - 2, y - th * 0.4)
        path.lineTo(x + tw - 2, y + th * 0.55)
        path.quadraticCurveTo(x + tw - 2, y + th * 0.55 + rr * 0.55, x + tw / 2, y + th * 0.55 + rr * 0.55)
        path.quadraticCurveTo(x + 2, y + th * 0.55 + rr * 0.55, x + 2, y + th * 0.55)
        path.closePath()
        for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
          col.ctx.save(); col.ctx.translate(ox, oy)
          const g = col.ctx.createLinearGradient(0, y - th * 0.4, 0, y + th * 0.9)
          g.addColorStop(0, rgb(tint[0] * t * 0.82, tint[1] * t * 0.82, tint[2] * t * 0.82))
          g.addColorStop(0.7, rgb(tint[0] * t, tint[1] * t, tint[2] * t))
          g.addColorStop(1, rgb(tint[0] * t * 1.12, tint[1] * t * 1.1, tint[2] * t * 1.1))
          col.ctx.fillStyle = g
          col.ctx.shadowColor = 'rgba(40,18,10,0.55)'
          col.ctx.shadowBlur = 6
          col.ctx.shadowOffsetY = 4
          col.ctx.fill(path)
          col.ctx.restore()
          hei.ctx.save(); hei.ctx.translate(ox, oy)
          const hg = hei.ctx.createLinearGradient(0, y - th * 0.4, 0, y + th * 0.9)
          hg.addColorStop(0, '#444'); hg.addColorStop(1, '#fff')
          hei.ctx.fillStyle = hg
          hei.ctx.fill(path)
          hei.ctx.restore()
        }
      }
    }
    // soot and moss
    for (let i = 0; i < 240; i++) {
      col.ctx.fillStyle = rnd() < 0.7 ? 'rgba(40,36,28,0.07)' : 'rgba(96,120,60,0.12)'
      col.ctx.beginPath()
      col.ctx.arc(rnd() * size, rnd() * size, 2 + rnd() * 9, 0, Math.PI * 2)
      col.ctx.fill()
    }
    return finish(col.canvas, hei.canvas)
  })
}

/* ------------------------------------------------------------------- stone */

/** Irregular hand-laid stones with mortar between: warm grey, each stone its own tone, small chips. */
export function stoneWall(name: string, seed = 21, hue: [number, number, number] = [168, 156, 140]): MapPair {
  return memo('stone:' + name, () => {
    const size = 512
    const rnd = makeRng(seed)
    const col = createCanvas(size)
    const hei = createCanvas(size)
    col.ctx.fillStyle = '#6e6454'
    col.ctx.fillRect(0, 0, size, size)
    hei.ctx.fillStyle = '#000'
    hei.ctx.fillRect(0, 0, size, size)
    let y = 0
    while (y < size) {
      const rowH = 36 + rnd() * 30
      let x = -rnd() * 40
      while (x < size) {
        const w = 44 + rnd() * 56
        const t = 0.78 + rnd() * 0.42
        const warm = rnd() < 0.3 ? [10, 0, -10] : rnd() < 0.5 ? [-4, 2, 6] : [0, 0, 0]
        const r0 = 6 + rnd() * 7
        for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
          for (const [ctx, hv] of [[col.ctx, 0], [hei.ctx, 1]] as const) {
            ctx.save()
            ctx.translate(ox, oy)
            ctx.beginPath()
            ctx.roundRect(x + 2, y + 2, w - 4, rowH - 4, r0)
            if (hv === 0) {
              const g = ctx.createRadialGradient(x + w * 0.4, y + rowH * 0.35, 4, x + w / 2, y + rowH / 2, w * 0.7)
              g.addColorStop(0, rgb((hue[0] + warm[0]) * t * 1.08, (hue[1] + warm[1]) * t * 1.06, (hue[2] + warm[2]) * t * 1.04))
              g.addColorStop(1, rgb((hue[0] + warm[0]) * t * 0.82, (hue[1] + warm[1]) * t * 0.82, (hue[2] + warm[2]) * t * 0.82))
              ctx.fillStyle = g
            } else {
              const g = ctx.createRadialGradient(x + w / 2, y + rowH / 2, 2, x + w / 2, y + rowH / 2, w * 0.6)
              g.addColorStop(0, '#fff'); g.addColorStop(1, '#8a8a8a')
              ctx.fillStyle = g
            }
            ctx.fill()
            ctx.restore()
          }
        }
        x += w
      }
      y += rowH
    }
    for (let i = 0; i < 500; i++) {
      col.ctx.fillStyle = rnd() < 0.6 ? 'rgba(40,34,26,0.14)' : 'rgba(250,240,225,0.12)'
      col.ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2)
    }
    // a little moss in the joints
    for (let i = 0; i < 120; i++) {
      col.ctx.fillStyle = 'rgba(92,118,58,0.18)'
      col.ctx.beginPath(); col.ctx.arc(rnd() * size, rnd() * size, 3 + rnd() * 7, 0, Math.PI * 2); col.ctx.fill()
    }
    return finish(col.canvas, hei.canvas)
  })
}

/* -------------------------------------------------------------------- wood */

/** Painted or bare planks: vertical boards with grain, knots and the dark gap between boards. */
export function planks(name: string, base: string, opts: { seed?: number; boards?: number; horizontal?: boolean; worn?: boolean } = {}): MapPair {
  return memo('wood:' + name, () => {
    const size = 512
    const rnd = makeRng(opts.seed ?? 3)
    const boards = opts.boards ?? 6
    const bw = size / boards
    const b = hexToRgb(base)
    const noise = tileNoise(size, 6, rnd)
    const { c, h } = pixels(size, (x, y, i) => {
      const bi = Math.floor(x / bw)
      const bx = (x % bw) / bw
      const grain = Math.sin((x * 0.9 + noise[i] * 40 + bi * 37) * 0.55) * 0.5 + 0.5
      const t = 0.86 + grain * 0.16 + (noise[i] - 0.5) * 0.18 - bi * 0.004 + (((bi * 7919) % 13) / 13 - 0.5) * 0.12
      const edge = Math.min(bx, 1 - bx)
      const gap = edge < 0.035 ? 0.35 + edge * 8 : 1
      return [b[0] * t * gap, b[1] * t * gap, b[2] * t * gap, edge < 0.03 ? 0 : 0.55 + grain * 0.4]
    })
    const ctx = c.ctx
    // knots
    for (let i = 0; i < 6; i++) {
      const x = rnd() * size, y = rnd() * size
      for (let k = 3; k > 0; k--) {
        ctx.strokeStyle = `rgba(60,40,25,${0.18 + 0.1 * (3 - k)})`
        ctx.lineWidth = 1.4
        ctx.beginPath(); ctx.ellipse(x, y, 3 + k * 2.4, 6 + k * 5, 0, 0, Math.PI * 2); ctx.stroke()
      }
    }
    // chipped paint on the edges, when it is worn
    if (opts.worn) for (let i = 0; i < 160; i++) {
      ctx.fillStyle = 'rgba(176,150,112,0.5)'
      const s = 1 + rnd() * 3.5
      ctx.fillRect(Math.floor(rnd() * boards) * bw + (rnd() < 0.5 ? 0 : bw - 4), rnd() * size, s, s * 2)
    }
    // nails
    ctx.fillStyle = 'rgba(30,24,20,0.7)'
    for (let k = 0; k < boards; k++) for (const yy of [30, size - 30]) { ctx.beginPath(); ctx.arc(k * bw + bw / 2, yy, 2.2, 0, Math.PI * 2); ctx.fill() }
    const out = finish(c.canvas, h.canvas)
    if (opts.horizontal) {
      out.map.rotation = Math.PI / 2; out.map.center.set(0.5, 0.5)
      out.bump.rotation = Math.PI / 2; out.bump.center.set(0.5, 0.5)
    }
    return out
  })
}

/* ------------------------------------------------------------------ fabric */

/** A woven cloth with stripes (awnings, bunting, cushions): visible weave, soft wrinkles, a faded edge. */
export function stripedCloth(name: string, a: string, b: string, stripes = 8, seed = 8): MapPair {
  return memo('cloth:' + name, () => {
    const size = 512
    const rnd = makeRng(seed)
    const ca = hexToRgb(a), cb = hexToRgb(b)
    const wr = fractalTile(size, rnd, [2, 4, 9], [0.5, 0.3, 0.2])
    const { c, h } = pixels(size, (x, y, i) => {
      const s = Math.floor((x / size) * stripes) % 2
      const col = s ? cb : ca
      const weave = (Math.sin(x * 2.2) * Math.sin(y * 2.2)) * 0.5 + 0.5
      const t = 0.92 + (wr[i] - 0.5) * 0.28 + weave * 0.05
      return [col[0] * t, col[1] * t, col[2] * t, 0.45 + weave * 0.3 + (wr[i] - 0.5) * 0.35]
    })
    return finish(c.canvas, h.canvas)
  })
}

export function cloth(name: string, base: string, seed = 9): MapPair {
  return memo('cloth1:' + name, () => {
    const size = 256
    const rnd = makeRng(seed)
    const b = hexToRgb(base)
    const wr = fractalTile(size, rnd, [3, 7, 14], [0.5, 0.3, 0.2])
    const { c, h } = pixels(size, (x, y, i) => {
      const weave = (Math.sin(x * 2.4) * Math.sin(y * 2.4)) * 0.5 + 0.5
      const t = 0.92 + (wr[i] - 0.5) * 0.3 + weave * 0.06
      return [b[0] * t, b[1] * t, b[2] * t, 0.45 + weave * 0.3 + (wr[i] - 0.5) * 0.3]
    })
    return finish(c.canvas, h.canvas)
  })
}

/* ---------------------------------------------------------- felt and ground */

/** A tileable felt/fibre height map: the fine nap that breaks up light on the ground and foliage. */
export function feltBump(): CanvasTexture {
  return memo('felt', () => {
    const size = 256
    const rnd = makeRng(77)
    const n1 = tileNoise(size, 32, rnd)
    const n2 = tileNoise(size, 64, rnd)
    const n3 = tileNoise(size, 128, rnd)
    const { c, h } = pixels(size, (_x, _y, i) => {
      const v = n1[i] * 0.4 + n2[i] * 0.35 + n3[i] * 0.25
      return [v * 255, v * 255, v * 255, v]
    })
    return { map: toTexture(c.canvas, { srgb: false }), bump: toTexture(h.canvas, { srgb: false }) }
  }).bump as CanvasTexture
}

/** A tileable low-frequency tone map: world-space painted unevenness, so nothing repeats visibly. */
export function toneMap(): CanvasTexture {
  return memo('tone', () => {
    const size = 256
    const rnd = makeRng(91)
    const a = fractalTile(size, rnd, [2, 5, 11], [0.55, 0.3, 0.15])
    const { c, h } = pixels(size, (_x, _y, i) => [a[i] * 255, a[i] * 255, a[i] * 255, a[i]])
    return { map: toTexture(c.canvas, { srgb: false }), bump: toTexture(h.canvas, { srgb: false }) }
  }).map as CanvasTexture
}

/** A small grey stone for cobbles and pebbles, used as the texture of every instanced stone. */
export function pebbleSkin(): MapPair {
  return memo('pebble', () => {
    const size = 128
    const rnd = makeRng(5)
    const n = fractalTile(size, rnd, [3, 8, 16], [0.4, 0.35, 0.25])
    const { c, h } = pixels(size, (_x, _y, i) => {
      const t = 0.82 + n[i] * 0.3
      return [210 * t, 204 * t, 192 * t, n[i]]
    })
    return finish(c.canvas, h.canvas)
  })
}

/* ------------------------------------------------------ alpha-cut cards */

/** A tuft of grass: several felt-cut blades fanning out of one point, painted base to tip. Alpha-tested. */
export function grassTuft(variant = 0): CanvasTexture {
  return memo('tuft:' + variant, () => {
    const w = 128, h = 128
    const rnd = makeRng(100 + variant)
    const c = createCanvas(w, h)
    const n = 7 + variant * 2
    for (let i = 0; i < n; i++) {
      const bx = w / 2 + (rnd() - 0.5) * 30
      const lean = (rnd() - 0.5) * 60
      const len = h * (0.55 + rnd() * 0.42)
      const bw = 5 + rnd() * 5
      const g = c.ctx.createLinearGradient(0, h, 0, h - len)
      const tone = rnd()
      g.addColorStop(0, `rgb(${58 + tone * 18},${86 + tone * 20},${40})`)
      g.addColorStop(1, `rgb(${150 + tone * 40},${176 + tone * 30},${80 + tone * 16})`)
      c.ctx.fillStyle = g
      c.ctx.beginPath()
      c.ctx.moveTo(bx - bw, h)
      c.ctx.quadraticCurveTo(bx - bw * 0.5 + lean * 0.3, h - len * 0.55, bx + lean, h - len)
      c.ctx.quadraticCurveTo(bx + bw * 0.5 + lean * 0.35, h - len * 0.55, bx + bw, h)
      c.ctx.closePath()
      c.ctx.fill()
    }
    const t = toTexture(c.canvas, { clamp: true, aniso: 4 })
    return { map: t, bump: t }
  }).map as CanvasTexture
}

/** Cotton wool, as stop-motion animators make smoke: a fibrous, soft-edged puff. */
export function cottonPuff(): CanvasTexture {
  return memo('cotton', () => {
    const size = 128
    const rnd = makeRng(444)
    const c = createCanvas(size)
    const g = c.ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255,252,246,0.95)')
    g.addColorStop(0.55, 'rgba(244,238,230,0.7)')
    g.addColorStop(1, 'rgba(240,234,226,0)')
    c.ctx.fillStyle = g
    c.ctx.fillRect(0, 0, size, size)
    // fibres: short curved wisps around the edge
    c.ctx.lineCap = 'round'
    for (let i = 0; i < 140; i++) {
      const a = rnd() * Math.PI * 2
      const r = 10 + rnd() * 48
      const x = size / 2 + Math.cos(a) * r, y = size / 2 + Math.sin(a) * r
      c.ctx.strokeStyle = `rgba(255,252,246,${0.1 + rnd() * 0.25})`
      c.ctx.lineWidth = 1 + rnd() * 2
      c.ctx.beginPath()
      c.ctx.moveTo(x, y)
      c.ctx.quadraticCurveTo(x + (rnd() - 0.5) * 18, y + (rnd() - 0.5) * 18, x + (rnd() - 0.5) * 22, y + (rnd() - 0.5) * 22)
      c.ctx.stroke()
    }
    const t = toTexture(c.canvas, { clamp: true })
    return { map: t, bump: t }
  }).map as CanvasTexture
}

/** A paper-cut cloud: scalloped upper edge, flat base, a few cut-out puffs, paper grain. */
export function paperCloud(variant = 0): CanvasTexture {
  return memo('cloud:' + variant, () => {
    const w = 512, h = 256
    const rnd = makeRng(900 + variant * 13)
    const c = createCanvas(w, h)
    const ctx = c.ctx
    const puffs: [number, number, number][] = []
    const n = 5 + Math.floor(rnd() * 3)
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1)
      const x = 70 + t * (w - 140)
      const r = 34 + Math.sin(t * Math.PI) * (42 + rnd() * 24)
      puffs.push([x, h - 70 - r * 0.55, r])
    }
    ctx.fillStyle = '#fbf6ec'
    ctx.beginPath()
    for (const [x, y, r] of puffs) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2) }
    ctx.rect(60, h - 120, w - 120, 52)
    ctx.fill()
    // a lower shadow band, like the underside of a card
    ctx.globalCompositeOperation = 'source-atop'
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0.45, 'rgba(255,255,255,0)')
    g.addColorStop(0.85, 'rgba(188,196,214,0.55)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(150,150,160,${rnd() * 0.06})`
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2)
    }
    ctx.globalCompositeOperation = 'source-over'
    return { map: toTexture(c.canvas, { clamp: true }), bump: toTexture(c.canvas, { clamp: true }) }
  }).map as CanvasTexture
}

/** A butterfly wing pair, painted in a given palette; the two halves mirror. */
export function butterflyWing(a: string, b: string, spot: string): CanvasTexture {
  return memo(`wing:${a}${b}${spot}`, () => {
    const s = 128
    const c = createCanvas(s)
    const ctx = c.ctx
    const draw = (flip: number) => {
      ctx.save()
      ctx.translate(s / 2, s / 2)
      ctx.scale(flip, 1)
      ctx.beginPath()
      ctx.moveTo(2, 0)
      ctx.bezierCurveTo(10, -66, 66, -62, 60, -16)
      ctx.bezierCurveTo(58, 4, 30, 6, 2, 2)
      ctx.bezierCurveTo(34, 12, 50, 40, 36, 56)
      ctx.bezierCurveTo(22, 66, 8, 40, 2, 4)
      ctx.closePath()
      const g = ctx.createRadialGradient(10, 0, 4, 34, -10, 60)
      g.addColorStop(0, a); g.addColorStop(1, b)
      ctx.fillStyle = g
      ctx.fill()
      ctx.strokeStyle = 'rgba(40,30,30,0.55)'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = spot
      ctx.beginPath(); ctx.arc(40, -28, 7, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.arc(24, 36, 5, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
    }
    draw(1); draw(-1)
    ctx.fillStyle = '#3a2c26'
    ctx.fillRect(s / 2 - 1.5, s / 2 - 16, 3, 34)
    const t = toTexture(c.canvas, { clamp: true, aniso: 4 })
    return { map: t, bump: t }
  }).map as CanvasTexture
}

/** A four-point paper sparkle: the quiet way the world says "touch me". */
export function sparkle(): CanvasTexture {
  return memo('sparkle', () => {
    const s = 64
    const c = createCanvas(s)
    const ctx = c.ctx
    ctx.fillStyle = '#fff3c4'
    ctx.beginPath()
    ctx.moveTo(32, 2); ctx.quadraticCurveTo(34, 30, 62, 32); ctx.quadraticCurveTo(34, 34, 32, 62); ctx.quadraticCurveTo(30, 34, 2, 32); ctx.quadraticCurveTo(30, 30, 32, 2)
    ctx.fill()
    const t = toTexture(c.canvas, { clamp: true, aniso: 2 })
    return { map: t, bump: t }
  }).map as CanvasTexture
}

/** A petal/leaf shape in a given colour, soft at the base. */
export function leafCard(base: string, tip: string, kind: 'petal' | 'leaf' = 'leaf'): CanvasTexture {
  return memo(`leaf:${base}:${tip}:${kind}`, () => {
    const w = 64, h = 64
    const c = createCanvas(w, h)
    const ctx = c.ctx
    const g = ctx.createLinearGradient(0, h, 0, 0)
    g.addColorStop(0, base); g.addColorStop(1, tip)
    ctx.fillStyle = g
    ctx.beginPath()
    if (kind === 'leaf') {
      ctx.moveTo(w / 2, h - 2)
      ctx.bezierCurveTo(w * 0.05, h * 0.7, w * 0.1, h * 0.15, w / 2, 2)
      ctx.bezierCurveTo(w * 0.9, h * 0.15, w * 0.95, h * 0.7, w / 2, h - 2)
    } else {
      ctx.moveTo(w / 2, h - 2)
      ctx.bezierCurveTo(w * 0.0, h * 0.55, w * 0.1, h * 0.05, w / 2, 4)
      ctx.bezierCurveTo(w * 0.9, h * 0.05, w * 1.0, h * 0.55, w / 2, h - 2)
    }
    ctx.fill()
    ctx.strokeStyle = 'rgba(40,40,20,0.25)'
    ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.moveTo(w / 2, h - 4); ctx.lineTo(w / 2, 10); ctx.stroke()
    const t = toTexture(c.canvas, { clamp: true, aniso: 4 })
    return { map: t, bump: t }
  }).map as CanvasTexture
}

/** A hand-lettered paper sign: cream card, inked border, a few words. */
export function paperSign(lines: string[], opts: { w?: number; h?: number; bg?: string; ink?: string; font?: string; size?: number; border?: boolean } = {}): CanvasTexture {
  const w = opts.w ?? 512, h = opts.h ?? 256
  const c = createCanvas(w, h)
  const ctx = c.ctx
  const rnd = makeRng(lines.join('|').length * 31)
  ctx.fillStyle = opts.bg ?? '#efe3c8'
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(120,90,50,${rnd() * 0.07})`
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3)
  }
  if (opts.border !== false) {
    ctx.strokeStyle = opts.ink ?? '#4d3a2b'
    ctx.lineWidth = 5
    ctx.strokeRect(14, 14, w - 28, h - 28)
    ctx.lineWidth = 1.5
    ctx.strokeRect(24, 24, w - 48, h - 48)
  }
  ctx.fillStyle = opts.ink ?? '#4d3a2b'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const size = opts.size ?? Math.min(70, (h - 60) / lines.length)
  ctx.font = `${size}px ${opts.font ?? "'Caveat','Kalam','Segoe Print','Bradley Hand',cursive"}`
  lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.08))
  return toTexture(c.canvas, { clamp: true })
}

export { createCanvas }
export type { Rng }
export const between_ = between
