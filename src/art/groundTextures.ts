import { type CanvasTexture } from 'three'
import { createCanvas, fractalTile, toTexture } from './canvas'
import { makeRng } from './rng'

/** The three tiles the ground is made from, painted like felt and card: grass, packed earth, and the square's flagstone bed. */
const cache = new Map<string, CanvasTexture>()

function tile(key: string, size: number, paint: (ctx: CanvasRenderingContext2D, rnd: () => number, size: number) => void, seed: number): CanvasTexture {
  let t = cache.get(key)
  if (!t) {
    const c = createCanvas(size)
    paint(c.ctx, makeRng(seed), size)
    t = toTexture(c.canvas, { aniso: 8 })
    cache.set(key, t)
  }
  return t
}

const wrap = (size: number, draw: (ox: number, oy: number) => void) => {
  for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) draw(ox, oy)
}

export function grassTile(): CanvasTexture {
  return tile('grass', 512, (ctx, rnd, size) => {
    const n = fractalTile(size, rnd, [3, 6, 14, 30], [0.35, 0.3, 0.2, 0.15])
    const img = ctx.createImageData(size, size)
    for (let i = 0; i < size * size; i++) {
      const v = n[i]
      img.data[i * 4] = 92 + v * 46
      img.data[i * 4 + 1] = 128 + v * 44
      img.data[i * 4 + 2] = 62 + v * 24
      img.data[i * 4 + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    // felt fibres and little blade strokes
    ctx.lineCap = 'round'
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * size, y = rnd() * size
      const a = -Math.PI / 2 + (rnd() - 0.5) * 1.1
      const l = 5 + rnd() * 12
      const t = rnd()
      ctx.strokeStyle = t < 0.4 ? `rgba(52,86,44,${0.18 + rnd() * 0.2})` : t < 0.8 ? `rgba(170,196,96,${0.16 + rnd() * 0.2})` : `rgba(206,196,100,${0.12 + rnd() * 0.12})`
      ctx.lineWidth = 1 + rnd() * 1.6
      wrap(size, (ox, oy) => { ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); ctx.stroke() })
    }
    // clover and tiny flowers scattered in the felt
    for (let i = 0; i < 90; i++) {
      const x = rnd() * size, y = rnd() * size
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(246,240,220,0.85)' : rnd() < 0.5 ? 'rgba(232,200,96,0.8)' : 'rgba(214,150,160,0.75)'
      wrap(size, (ox, oy) => { ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.2 + rnd() * 1.4, 0, Math.PI * 2); ctx.fill() })
    }
  }, 31)
}

export function dirtTile(): CanvasTexture {
  return tile('dirt', 512, (ctx, rnd, size) => {
    const n = fractalTile(size, rnd, [4, 8, 20, 40], [0.3, 0.3, 0.25, 0.15])
    const img = ctx.createImageData(size, size)
    for (let i = 0; i < size * size; i++) {
      const v = n[i]
      img.data[i * 4] = 158 + v * 40
      img.data[i * 4 + 1] = 126 + v * 36
      img.data[i * 4 + 2] = 88 + v * 30
      img.data[i * 4 + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    // pebbles pressed in, each with a little shade
    for (let i = 0; i < 420; i++) {
      const x = rnd() * size, y = rnd() * size, r = 1.4 + rnd() * 4.2
      const t = rnd()
      wrap(size, (ox, oy) => {
        ctx.fillStyle = 'rgba(60,44,30,0.35)'
        ctx.beginPath(); ctx.ellipse(x + ox + 1, y + oy + 1.4, r * 1.1, r * 0.8, 0, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = t < 0.5 ? `rgb(${176 + t * 40},${164 + t * 30},${146 + t * 24})` : `rgb(${150 + t * 30},${128 + t * 24},${104 + t * 20})`
        ctx.beginPath(); ctx.ellipse(x + ox, y + oy, r, r * 0.78, rnd() * 3, 0, Math.PI * 2); ctx.fill()
      })
    }
    // wheel ruts and footprints are worn smooth: a few long soft strokes
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = `rgba(120,92,64,${0.05 + rnd() * 0.05})`
      ctx.lineWidth = 4 + rnd() * 9
      const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI
      wrap(size, (ox, oy) => { ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox + Math.cos(a) * 80, y + oy + Math.sin(a) * 80); ctx.stroke() })
    }
  }, 47)
}

export function flagTile(): CanvasTexture {
  return tile('flag', 512, (ctx, rnd, size) => {
    // the earth under the cobbles: warm, packed, a little darker in the joints
    const n = fractalTile(size, rnd, [4, 9, 20, 40], [0.3, 0.3, 0.25, 0.15])
    const img = ctx.createImageData(size, size)
    for (let i = 0; i < size * size; i++) {
      const v = n[i]
      img.data[i * 4] = 134 + v * 34
      img.data[i * 4 + 1] = 118 + v * 30
      img.data[i * 4 + 2] = 98 + v * 26
      img.data[i * 4 + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    // moss and weeds in the joints
    for (let i = 0; i < 260; i++) {
      const x = rnd() * size, y = rnd() * size
      ctx.fillStyle = `rgba(${86 + rnd() * 30},${112 + rnd() * 26},${60},${0.1 + rnd() * 0.18})`
      wrap(size, (ox, oy) => { ctx.beginPath(); ctx.arc(x + ox, y + oy, 2 + rnd() * 6, 0, Math.PI * 2); ctx.fill() })
    }
  }, 63)
}
