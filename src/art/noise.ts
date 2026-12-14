/** Smooth gradient noise (2D), fractal sums, and a few easing helpers. Deterministic: the same coordinates always give the same value. */
const P = new Uint8Array(512)
{
  // a fixed permutation so the world is the same every visit
  const base = new Uint8Array(256)
  for (let i = 0; i < 256; i++) base[i] = i
  let s = 1337
  for (let i = 255; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0
    const j = s % (i + 1)
    const t = base[i]; base[i] = base[j]; base[j] = t
  }
  for (let i = 0; i < 512; i++) P[i] = base[i & 255]
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const grad = (h: number, x: number, y: number) => {
  switch (h & 7) {
    case 0: return x + y
    case 1: return x - y
    case 2: return -x + y
    case 3: return -x - y
    case 4: return x
    case 5: return -x
    case 6: return y
    default: return -y
  }
}
/** Gradient noise, roughly -1..1. */
export function noise2(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const X = xi & 255, Y = yi & 255
  const u = fade(xf), v = fade(yf)
  const aa = P[P[X] + Y], ab = P[P[X] + Y + 1], ba = P[P[X + 1] + Y], bb = P[P[X + 1] + Y + 1]
  const x1 = grad(aa, xf, yf) * (1 - u) + grad(ba, xf - 1, yf) * u
  const x2 = grad(ab, xf, yf - 1) * (1 - u) + grad(bb, xf - 1, yf - 1) * u
  return (x1 * (1 - v) + x2 * v) * 1.41
}
export function fbm2(x: number, y: number, octaves = 4, lacunarity = 2, gain = 0.5): number {
  let a = 1, f = 1, s = 0, n = 0
  for (let i = 0; i < octaves; i++) {
    s += a * noise2(x * f, y * f)
    n += a
    a *= gain
    f *= lacunarity
  }
  return s / n
}
/** Cheap 2-in, 1-out hash in 0..1. */
export function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const damp = (current: number, target: number, lambda: number, dt: number) => lerp(current, target, 1 - Math.exp(-lambda * dt))
/** The shortest signed angle from a to b. */
export const angleDelta = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}
export const dampAngle = (current: number, target: number, lambda: number, dt: number) => current + angleDelta(current, target) * (1 - Math.exp(-lambda * dt))
