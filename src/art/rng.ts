/** Seeded randomness (after PuppetShow's paper/rng.ts). Every piece of "hand-made" variation is reproducible from its seed. */
export type Rng = () => number

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export const makeRng = (seed: number | string): Rng => mulberry32(typeof seed === 'string' ? hashString(seed) : seed)
export const between = (r: Rng, a: number, b: number) => a + (b - a) * r()
export const pick = <T,>(r: Rng, items: readonly T[]): T => items[Math.floor(r() * items.length) % items.length]
export const sign = (r: Rng) => (r() < 0.5 ? -1 : 1)

/** A global, throwaway RNG for things that need no reproducibility. */
export const rand = Math.random
