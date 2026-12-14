import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import { type Rng } from './rng'

export function createCanvas(w: number, h = w): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  return { canvas, ctx }
}

/** Tileable gradient noise in 0..1 (after PuppetShow's paper/grain.ts): every octave uses random gradients so a bump map shows no lattice. */
export function tileNoise(size: number, cells: number, rnd: Rng): Float32Array {
  const gx = new Float32Array(cells * cells)
  const gy = new Float32Array(cells * cells)
  for (let i = 0; i < gx.length; i++) {
    const a = rnd() * Math.PI * 2
    gx[i] = Math.cos(a)
    gy[i] = Math.sin(a)
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells
    const y0 = Math.floor(fy)
    const ty = fy - y0
    const sy = fade(ty)
    const r0 = (y0 % cells) * cells
    const r1 = ((y0 + 1) % cells) * cells
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells
      const x0 = Math.floor(fx)
      const tx = fx - x0
      const sx = fade(tx)
      const c0 = x0 % cells
      const c1 = (x0 + 1) % cells
      const n00 = gx[r0 + c0] * tx + gy[r0 + c0] * ty
      const n10 = gx[r0 + c1] * (tx - 1) + gy[r0 + c1] * ty
      const n01 = gx[r1 + c0] * tx + gy[r1 + c0] * (ty - 1)
      const n11 = gx[r1 + c1] * (tx - 1) + gy[r1 + c1] * (ty - 1)
      const a = n00 * (1 - sx) + n10 * sx
      const b = n01 * (1 - sx) + n11 * sx
      out[y * size + x] = Math.min(1, Math.max(0, 0.5 + (a * (1 - sy) + b * sy) * 0.85))
    }
  }
  return out
}

export function fractalTile(size: number, rnd: Rng, cells = [4, 8, 16, 32], weights = [0.4, 0.3, 0.2, 0.1]): Float32Array {
  const out = new Float32Array(size * size)
  cells.forEach((c, k) => {
    const n = tileNoise(size, c, rnd)
    for (let i = 0; i < out.length; i++) out[i] += n[i] * weights[k]
  })
  return out
}

export interface TexOpts {
  srgb?: boolean
  repeat?: [number, number]
  aniso?: number
  nearest?: boolean
  clamp?: boolean
}

export function toTexture(canvas: HTMLCanvasElement, o: TexOpts = {}): CanvasTexture {
  const t = new CanvasTexture(canvas)
  t.colorSpace = o.srgb === false ? NoColorSpace : SRGBColorSpace
  if (!o.clamp) {
    t.wrapS = RepeatWrapping
    t.wrapT = RepeatWrapping
  }
  if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1])
  t.anisotropy = o.aniso ?? 8
  t.minFilter = LinearMipmapLinearFilter
  t.userData.shared = true
  t.needsUpdate = true
  return t
}

/** A pair of maps from one painter: the colour, and a height map for the bump. */
export interface MapPair {
  map: Texture
  bump: Texture
}

export const rgb = (r: number, g: number, b: number) => `rgb(${r | 0},${g | 0},${b | 0})`
export const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export const mixRgb = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
