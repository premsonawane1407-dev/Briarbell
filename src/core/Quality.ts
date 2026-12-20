/** Graceful quality settings: the look stays handmade at every level, only the amount of small things and the cost of the light change. */
export type QualityName = 'low' | 'medium' | 'high'

export interface QualitySpec {
  pixelRatio: number
  shadowMap: number
  /** Half-width in world units of the area the sun's shadow covers round the heroine. */
  shadowExtent: number
  terrainSegments: number
  maskRes: number
  grassTufts: number
  cobbles: number
  flowers: number
  trees: number
  post: boolean
  msaa: number
  tiltShift: boolean
  particles: number
}

export const QUALITY: Record<QualityName, QualitySpec> = {
  low: { pixelRatio: 1, shadowMap: 1024, shadowExtent: 24, terrainSegments: 150, maskRes: 1024, grassTufts: 2600, cobbles: 1500, flowers: 500, trees: 0.6, post: true, msaa: 0, tiltShift: false, particles: 0.5 },
  medium: { pixelRatio: 1.25, shadowMap: 2048, shadowExtent: 30, terrainSegments: 220, maskRes: 1536, grassTufts: 6500, cobbles: 2600, flowers: 1100, trees: 0.85, post: true, msaa: 2, tiltShift: true, particles: 0.8 },
  high: { pixelRatio: 2, shadowMap: 4096, shadowExtent: 34, terrainSegments: 300, maskRes: 2048, grassTufts: 11000, cobbles: 3600, flowers: 1800, trees: 1, post: true, msaa: 4, tiltShift: true, particles: 1 },
}

/** The preset in force: ?q= in the address, else her saved choice, else the device's default. */
export function resolveQuality(saved: 'auto' | QualityName = 'auto'): QualityName {
  const forced = new URLSearchParams(location.search).get('q')
  if (forced === 'low' || forced === 'medium' || forced === 'high') return forced
  return saved !== 'auto' ? saved : defaultQuality()
}

export function defaultQuality(): QualityName {
  const q = new URLSearchParams(location.search).get('q')
  if (q === 'low' || q === 'medium' || q === 'high') return q
  const coarse = matchMedia('(pointer: coarse)').matches
  const small = Math.min(innerWidth, innerHeight) < 640
  if (coarse || small) return 'low'
  return 'high'
}
