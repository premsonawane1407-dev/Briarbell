/** What the village remembers between visits. Small, versioned, forgiving of anything missing or broken. */
export interface Settings {
  /** Which body she wears: the flat paper doll or the felt 3D doll. */
  character: '2d' | '3d'
  volume: number
  music: number
  quality: 'auto' | 'low' | 'medium' | 'high'
  cadence: 'handmade' | 'classic' | 'smooth'
  /** Fewer flourishes: no camera drift or boil, calmer pacing. */
  calm: boolean
  autoTime: boolean
  weather: 'clear' | 'rain'
  mood: 'morning' | 'afternoon' | 'golden' | 'evening' | 'night'
}

export interface SaveData {
  v: 1
  /** id → when it was found. */
  found: Record<string, number>
  flags: Record<string, boolean | number | string>
  pos: { x: number; z: number } | null
  playSeconds: number
  settings: Settings
}

const KEY = 'little-things-village/save'

export const DEFAULT_SETTINGS: Settings = { character: '3d', volume: 0.7, music: 0.5, quality: 'auto', cadence: 'handmade', calm: false, autoTime: false, weather: 'clear', mood: 'afternoon' }

const fresh = (): SaveData => ({ v: 1, found: {}, flags: {}, pos: null, playSeconds: 0, settings: { ...DEFAULT_SETTINGS } })

export class Save {
  data: SaveData
  private dirty = false
  private timer = 0
  private listeners = new Set<() => void>()

  constructor() {
    this.data = this.load()
    addEventListener('beforeunload', () => this.flush())
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush() })
  }

  private load(): SaveData {
    try {
      const raw = localStorage.getItem(KEY)
      if (!raw) return fresh()
      const d = JSON.parse(raw) as Partial<SaveData>
      if (d.v !== 1) return fresh()
      return { ...fresh(), ...d, settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) }, found: d.found ?? {}, flags: d.flags ?? {} }
    } catch {
      return fresh()
    }
  }

  get hasProgress() { return Object.keys(this.data.found).length > 0 || this.data.pos !== null }
  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn) }

  has(id: string) { return id in this.data.found }
  flag<T extends boolean | number | string>(k: string, d: T): T { return (this.data.flags[k] as T) ?? d }
  setFlag(k: string, v: boolean | number | string) { this.data.flags[k] = v; this.touch() }

  /** Records a discovery. Returns true the first time. */
  discover(id: string): boolean {
    if (this.has(id)) return false
    this.data.found[id] = Date.now()
    this.touch()
    return true
  }

  setPos(x: number, z: number) { this.data.pos = { x, z }; this.dirty = true }
  addTime(dt: number) { this.data.playSeconds += dt }

  touch() {
    this.dirty = true
    for (const l of this.listeners) l()
  }

  update(dt: number) {
    this.timer += dt
    if (this.timer > 15) { this.timer = 0; if (this.dirty) this.flush() }
  }

  flush() {
    if (!this.dirty) return
    try { localStorage.setItem(KEY, JSON.stringify(this.data)) } catch { /* private mode or full: the village simply forgets */ }
    this.dirty = false
  }

  reset() {
    try { localStorage.removeItem(KEY) } catch { /* nothing to remove */ }
    this.data = fresh()
    this.dirty = false
    for (const l of this.listeners) l()
  }
}
