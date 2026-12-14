import { Color, Vector3 } from 'three'
import { damp, lerp } from '../art/noise'

/**
 * Time of day as a set of moods, blended smoothly (never a sudden change of light). Each mood is a full look: where the sun is,
 * what colour the sky and the distance are, how warm the shadows run, whether the windows and lamps glow.
 */
export type MoodName = 'morning' | 'afternoon' | 'golden' | 'evening' | 'night'

export interface Mood {
  azimuth: number // degrees, 0 = north, 90 = east
  elevation: number // degrees
  sun: string
  sunIntensity: number
  skyTop: string
  skyHorizon: string
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  fog: string
  fogNear: number
  fogFar: number
  exposure: number
  /** 0 day … 1 night: lamps and windows glow. */
  night: number
  /** 0 cool … 1 golden. */
  warmth: number
  /** Tilt-shift strength and vignette. */
  vignette: number
  stars: number
}

export const MOODS: Record<MoodName, Mood> = {
  morning: {
    azimuth: 95, elevation: 20, sun: '#ffe1bd', sunIntensity: 2.3, skyTop: '#86a9c6', skyHorizon: '#efd9c6', hemiSky: '#b7cde0', hemiGround: '#8f9a74', hemiIntensity: 1.15,
    fog: '#dfe2d8', fogNear: 30, fogFar: 230, exposure: 1.0, night: 0, warmth: 0.35, vignette: 0.34, stars: 0,
  },
  afternoon: {
    azimuth: 150, elevation: 52, sun: '#fff0d4', sunIntensity: 2.9, skyTop: '#6b9fcb', skyHorizon: '#e6e6d4', hemiSky: '#b4cfe6', hemiGround: '#9a9a6a', hemiIntensity: 1.2,
    fog: '#dbe5d6', fogNear: 45, fogFar: 300, exposure: 1.0, night: 0, warmth: 0.5, vignette: 0.3, stars: 0,
  },
  golden: {
    azimuth: 248, elevation: 13, sun: '#ffc479', sunIntensity: 3.2, skyTop: '#7893b6', skyHorizon: '#f6c690', hemiSky: '#c9bdb4', hemiGround: '#8d7a55', hemiIntensity: 0.95,
    fog: '#efd3ab', fogNear: 35, fogFar: 260, exposure: 1.02, night: 0.08, warmth: 1.0, vignette: 0.38, stars: 0,
  },
  evening: {
    azimuth: 268, elevation: 3.5, sun: '#ff9a62', sunIntensity: 2.1, skyTop: '#5a678f', skyHorizon: '#f0a08e', hemiSky: '#9a92b8', hemiGround: '#6d5a52', hemiIntensity: 0.95,
    fog: '#cfa6a4', fogNear: 28, fogFar: 230, exposure: 1.06, night: 0.55, warmth: 0.9, vignette: 0.42, stars: 0.15,
  },
  night: {
    azimuth: 40, elevation: 34, sun: '#a9bdf0', sunIntensity: 1.15, skyTop: '#1b2447', skyHorizon: '#46508a', hemiSky: '#5f70ad', hemiGround: '#30344f', hemiIntensity: 1.2,
    fog: '#323b66', fogNear: 22, fogFar: 200, exposure: 1.32, night: 1, warmth: 0.2, vignette: 0.5, stars: 1,
  },
}

export const MOOD_ORDER: MoodName[] = ['morning', 'afternoon', 'golden', 'evening', 'night']

/** The look right now: the blend of two moods. Colours are THREE.Color so the world can read them directly. */
export class DayNight {
  mood: MoodName = 'afternoon'
  /** Seconds a change of mood takes; never abrupt. */
  transition = 9
  readonly sunDir = new Vector3(0.4, 0.8, 0.3).normalize()
  readonly sun = new Color()
  sunIntensity = 2
  readonly skyTop = new Color()
  readonly skyHorizon = new Color()
  readonly hemiSky = new Color()
  readonly hemiGround = new Color()
  hemiIntensity = 1
  readonly fog = new Color()
  fogNear = 40
  fogFar = 250
  exposure = 1
  night = 0
  warmth = 0.5
  vignette = 0.3
  stars = 0
  private azimuth = 150
  private elevation = 50
  private from: Mood = MOODS.afternoon
  private to: Mood = MOODS.afternoon
  private t = 1
  /** When true the day advances by itself, slowly; off keeps the chosen mood. */
  auto = false
  /** 0 clear … 1 heavy cloud (rain): the light flattens and cools, the distance greys. */
  overcast = 0
  private overcastNow = 0
  private autoClock = 0
  private readonly tmp = new Color()
  private readonly tmp2 = new Color()

  constructor(start: MoodName = 'afternoon') {
    this.mood = start
    this.from = this.to = MOODS[start]
    this.apply(1)
  }

  set(mood: MoodName, instant = false) {
    if (mood === this.mood && !instant) return
    this.from = this.current()
    this.to = MOODS[mood]
    this.mood = mood
    this.t = instant ? 1 : 0
    if (instant) this.apply(1)
  }

  /** A snapshot of the look as it is now (so a change started part-way blends from where it is, not from where it was heading). */
  private current(): Mood {
    return {
      azimuth: this.azimuth, elevation: this.elevation, sun: '#' + this.sun.getHexString(), sunIntensity: this.sunIntensity,
      skyTop: '#' + this.skyTop.getHexString(), skyHorizon: '#' + this.skyHorizon.getHexString(), hemiSky: '#' + this.hemiSky.getHexString(),
      hemiGround: '#' + this.hemiGround.getHexString(), hemiIntensity: this.hemiIntensity, fog: '#' + this.fog.getHexString(), fogNear: this.fogNear,
      fogFar: this.fogFar, exposure: this.exposure, night: this.night, warmth: this.warmth, vignette: this.vignette, stars: this.stars,
    }
  }

  update(dt: number) {
    if (this.auto) {
      this.autoClock += dt
      if (this.autoClock > 75) {
        this.autoClock = 0
        this.set(MOOD_ORDER[(MOOD_ORDER.indexOf(this.mood) + 1) % MOOD_ORDER.length])
      }
    }
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.transition)
    const e = this.t * this.t * (3 - 2 * this.t)
    this.apply(e)
    this.overcastNow = damp(this.overcastNow, this.overcast, 0.35, dt)
    if (this.overcastNow > 0.002) this.weather(this.overcastNow)
  }

  /** Flattens the sun and greys the colours toward a rainy light; recomputed from the clean look every frame, so it never compounds. */
  private weather(o: number) {
    const day = 1 - this.night * 0.6
    this.sunIntensity *= 1 - 0.62 * o
    this.hemiIntensity *= 1 + 0.18 * o
    this.sun.lerp(this.tmp.set('#cfd6d8'), 0.6 * o)
    this.skyTop.lerp(this.tmp.set('#8d9aa2'), 0.78 * o * day)
    this.skyHorizon.lerp(this.tmp.set('#c4cac6'), 0.8 * o * day)
    this.hemiSky.lerp(this.tmp.set('#b5c0c6'), 0.5 * o)
    this.fog.lerp(this.tmp.set('#b3bdbc'), 0.62 * o * day)
    this.fogNear *= 1 - 0.38 * o
    this.fogFar *= 1 - 0.4 * o
    this.vignette += 0.06 * o
    this.warmth *= 1 - 0.5 * o
  }

  private col(out: Color, a: string, b: string, t: number) {
    this.tmp.set(a)
    this.tmp2.set(b)
    out.copy(this.tmp).lerp(this.tmp2, t)
  }

  private apply(e: number) {
    const a = this.from, b = this.to
    this.azimuth = lerp(a.azimuth, b.azimuth, e)
    this.elevation = lerp(a.elevation, b.elevation, e)
    const az = (this.azimuth * Math.PI) / 180, el = (this.elevation * Math.PI) / 180
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize()
    this.col(this.sun, a.sun, b.sun, e)
    this.col(this.skyTop, a.skyTop, b.skyTop, e)
    this.col(this.skyHorizon, a.skyHorizon, b.skyHorizon, e)
    this.col(this.hemiSky, a.hemiSky, b.hemiSky, e)
    this.col(this.hemiGround, a.hemiGround, b.hemiGround, e)
    this.col(this.fog, a.fog, b.fog, e)
    this.sunIntensity = lerp(a.sunIntensity, b.sunIntensity, e)
    this.hemiIntensity = lerp(a.hemiIntensity, b.hemiIntensity, e)
    this.fogNear = lerp(a.fogNear, b.fogNear, e)
    this.fogFar = lerp(a.fogFar, b.fogFar, e)
    this.exposure = lerp(a.exposure, b.exposure, e)
    this.night = lerp(a.night, b.night, e)
    this.warmth = lerp(a.warmth, b.warmth, e)
    this.vignette = lerp(a.vignette, b.vignette, e)
    this.stars = lerp(a.stars, b.stars, e)
  }
}
