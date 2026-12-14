/**
 * All sound is made here, from nothing: no audio files. Ambient beds (wind, birds, crickets, the fountain, the river, rain), footsteps
 * that depend on the ground, little instruments for the bell and the coin, and a sparse music-box tune that wanders over a slow chord.
 * It starts on the first click (browsers insist), and every layer can be turned down from the settings.
 */
export type Sfx = 'bell' | 'coin' | 'pop' | 'page' | 'purr' | 'meow' | 'discover' | 'thump' | 'creak' | 'click' | 'splash' | 'sparkle' | 'whistle' | 'sip' | 'rustle' | 'knock'
export type Ground = 'grass' | 'dirt' | 'stone' | 'wood' | 'water'

const PENTA = [0, 2, 4, 7, 9]
const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

export interface AmbienceState {
  /** 0 night … 1 bright day. */
  daylight: number
  wind: number
  rain: number
  /** Distance to the fountain and the river (world units), and whether she is among trees. */
  fountain: number
  river: number
  forest: number
  indoors?: boolean
}

export class AudioSystem {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private sfxBus!: GainNode
  private ambBus!: GainNode
  private musicBus!: GainNode
  private noiseBuf!: AudioBuffer
  private layers: Record<string, { gain: GainNode; filter?: BiquadFilterNode }> = {}
  volume = 0.7
  music = 0.5
  muted = false
  private nextBird = 2
  private nextNote = 3
  private chordIdx = 0
  private nextChord = 0
  private lastState: AmbienceState = { daylight: 1, wind: 0.3, rain: 0, fountain: 99, river: 99, forest: 0 }
  private started = false

  get running() { return this.started && !!this.ctx }

  /** Must be called from a click or key press. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    this.ctx = ctx
    this.master = ctx.createGain()
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16; comp.ratio.value = 3.5; comp.attack.value = 0.01; comp.release.value = 0.3
    this.master.connect(comp).connect(ctx.destination)
    this.sfxBus = ctx.createGain(); this.ambBus = ctx.createGain(); this.musicBus = ctx.createGain()
    this.sfxBus.connect(this.master); this.ambBus.connect(this.master); this.musicBus.connect(this.master)
    // a few seconds of noise to build every airy sound from
    const len = ctx.sampleRate * 3
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = this.noiseBuf.getChannelData(0)
    let b0 = 0, b1 = 0, b2 = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.052
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2
    }
    this.layer('wind', 'bandpass', 520, 0.6)
    this.layer('fountain', 'bandpass', 2400, 0.7)
    this.layer('river', 'lowpass', 900, 0.5)
    this.layer('rain', 'highpass', 1800, 0.4)
    this.layer('forest', 'bandpass', 3000, 0.4)
    this.layer('crickets', 'bandpass', 4300, 12)
    this.apply()
    this.nextChord = ctx.currentTime
    this.started = true
  }

  private layer(name: string, type: BiquadFilterType, freq: number, q: number) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    src.loop = true
    src.playbackRate.value = 0.8 + Math.random() * 0.4
    const filter = ctx.createBiquadFilter()
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(this.ambBus)
    src.start(0, Math.random() * 2)
    this.layers[name] = { gain, filter }
    if (name === 'crickets') {
      // pulse the crickets: a slow gate on the gain
      const lfo = ctx.createOscillator(), lg = ctx.createGain()
      lfo.frequency.value = 7.5; lg.gain.value = 0.5
      lfo.connect(lg).connect(gain.gain)
      lfo.start()
    }
  }

  private apply() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, 0.1)
    this.musicBus.gain.setTargetAtTime(this.music * 0.6, t, 0.3)
    this.sfxBus.gain.setTargetAtTime(0.9, t, 0.1)
    this.ambBus.gain.setTargetAtTime(0.9, t, 0.1)
  }
  setVolumes(volume: number, music: number) { this.volume = volume; this.music = music; this.apply() }
  setMuted(m: boolean) { this.muted = m; this.apply() }

  /* ------------------------------------------------------------- ambience */
  update(dt: number, s: AmbienceState) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    this.lastState = s
    const t = ctx.currentTime
    const set = (n: string, v: number, tc = 0.6) => this.layers[n]?.gain.gain.setTargetAtTime(v, t, tc)
    const out = s.indoors ? 0.35 : 1
    set('wind', (0.02 + s.wind * 0.07) * out)
    this.layers.wind.filter!.frequency.setTargetAtTime(380 + s.wind * 500, t, 0.5)
    set('fountain', Math.max(0, 1 - s.fountain / 16) ** 2 * 0.1 * out)
    set('river', Math.max(0, 1 - s.river / 18) ** 2 * 0.14 * out)
    set('rain', s.rain * 0.075 * (s.indoors ? 0.4 : 1))
    set('forest', s.forest * (0.012 + s.wind * 0.02))
    set('crickets', (1 - s.daylight) * (1 - s.rain) * 0.0035 * out, 2)

    // birds, in daylight and dry weather
    this.nextBird -= dt
    if (this.nextBird <= 0) {
      this.nextBird = 2 + Math.random() * 6 + (1 - s.daylight) * 20
      if (s.daylight > 0.45 && s.rain < 0.4 && Math.random() < 0.85) this.chirp(0.04 * out)
    }
    // the tune
    if (this.music > 0.01) this.tune(s)
  }

  private chirp(vol: number) {
    const ctx = this.ctx!
    const t0 = ctx.currentTime + 0.02
    const pan = ctx.createStereoPanner()
    pan.pan.value = Math.random() * 1.6 - 0.8
    pan.connect(this.ambBus)
    const base = 2200 + Math.random() * 1800
    const n = 2 + Math.floor(Math.random() * 4)
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain()
      const s = t0 + i * (0.09 + Math.random() * 0.05)
      o.type = 'sine'
      o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.3), s)
      o.frequency.exponentialRampToValueAtTime(base * (1.15 + Math.random() * 0.5), s + 0.07)
      g.gain.setValueAtTime(0.0001, s)
      g.gain.exponentialRampToValueAtTime(vol, s + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.09)
      o.connect(g).connect(pan)
      o.start(s); o.stop(s + 0.11)
    }
  }

  /** A sparse music-box tune over a slow, slightly changing chord. */
  private tune(s: AmbienceState) {
    const ctx = this.ctx!
    const now = ctx.currentTime
    const roots = [48, 53, 55, 50]
    if (now > this.nextChord) {
      this.chordIdx = (this.chordIdx + 1) % roots.length
      this.nextChord = now + 14 + Math.random() * 4
      const r = roots[this.chordIdx]
      for (const iv of [0, 7, 12, 16]) this.pad(midi(r + iv), now, 17)
    }
    if (now > this.nextNote) {
      const night = 1 - s.daylight
      this.nextNote = now + (0.7 + Math.random() * 1.9) * (1 + night * 0.8)
      const r = roots[this.chordIdx] + 24
      const step = PENTA[Math.floor(Math.random() * PENTA.length)] + (Math.random() < 0.3 ? 12 : 0)
      this.pluck(midi(r + step), now, 0.09 + Math.random() * 0.03)
      if (Math.random() < 0.25) this.pluck(midi(r + PENTA[Math.floor(Math.random() * PENTA.length)] + 12), now + 0.22, 0.05)
    }
  }
  private pad(f: number, t: number, len: number) {
    const ctx = this.ctx!
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.018, t + 4)
    g.gain.linearRampToValueAtTime(0.0001, t + len)
    g.connect(this.musicBus)
    for (const det of [-3, 3]) {
      const o = ctx.createOscillator()
      o.type = 'sine'; o.frequency.value = f; o.detune.value = det
      o.connect(g); o.start(t); o.stop(t + len + 0.1)
    }
  }
  private pluck(f: number, t: number, vol: number) {
    const ctx = this.ctx!
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'triangle'; o.frequency.value = f
    o2.type = 'sine'; o2.frequency.value = f * 3.01
    const g2 = ctx.createGain(); g2.gain.value = 0.18
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6)
    o.connect(g); o2.connect(g2).connect(g)
    g.connect(this.musicBus)
    o.start(t); o2.start(t); o.stop(t + 2.7); o2.stop(t + 2.7)
  }

  /* ------------------------------------------------------------ footsteps */
  footstep(ground: Ground, run: boolean) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    src.playbackRate.value = 0.8 + Math.random() * 0.5
    const f = ctx.createBiquadFilter(), g = ctx.createGain()
    const v = (run ? 0.16 : 0.1) * (0.8 + Math.random() * 0.4)
    let len = 0.09
    switch (ground) {
      case 'stone': f.type = 'bandpass'; f.frequency.value = 1400 + Math.random() * 600; f.Q.value = 1.4; len = 0.05; break
      case 'dirt': f.type = 'lowpass'; f.frequency.value = 900; len = 0.08; break
      case 'wood': f.type = 'bandpass'; f.frequency.value = 420 + Math.random() * 120; f.Q.value = 2.2; len = 0.1; break
      case 'water': f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.8; len = 0.18; break
      default: f.type = 'lowpass'; f.frequency.value = 520; len = 0.12
    }
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v * (ground === 'grass' ? 0.55 : 1), t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    src.connect(f).connect(g).connect(this.sfxBus)
    src.start(t, Math.random() * 2, len + 0.05)
    if (ground === 'wood') {
      const o = ctx.createOscillator(), og = ctx.createGain()
      o.type = 'sine'; o.frequency.value = 150
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.06, t + 0.005); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
      o.connect(og).connect(this.sfxBus); o.start(t); o.stop(t + 0.14)
    }
  }

  /* ----------------------------------------------------------------- sfx */
  private tone(type: OscillatorType, f0: number, f1: number, t: number, len: number, vol: number, dest: AudioNode = this.sfxBus, atk = 0.006) {
    const ctx = this.ctx!
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.8)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + atk)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(dest)
    o.start(t); o.stop(t + len + 0.05)
  }
  private noise(t: number, len: number, type: BiquadFilterType, f: number, vol: number, q = 1, sweep = 0) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const fl = ctx.createBiquadFilter(), g = ctx.createGain()
    fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q
    if (sweep) fl.frequency.exponentialRampToValueAtTime(f * sweep, t + len)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, len / 4))
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    src.connect(fl).connect(g).connect(this.sfxBus)
    src.start(t, Math.random() * 2, len + 0.05)
  }

  sfx(name: Sfx, vol = 1) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const t = ctx.currentTime + 0.005
    switch (name) {
      case 'bell':
        for (const [m, v] of [[1, 0.3], [2.41, 0.17], [3.97, 0.1], [5.6, 0.05]] as const) this.tone('sine', 660 * m, 660 * m, t, 3.4 / m ** 0.4, 0.3 * v * vol, this.sfxBus, 0.003)
        this.noise(t, 0.05, 'highpass', 4000, 0.05 * vol)
        break
      case 'coin':
        this.tone('sine', 1760, 1760, t, 0.5, 0.12 * vol); this.tone('sine', 2637, 2637, t + 0.07, 0.7, 0.1 * vol)
        this.noise(t + 0.45, 0.25, 'bandpass', 2600, 0.06 * vol, 1.2); this.noise(t + 0.62, 0.2, 'bandpass', 2000, 0.05 * vol, 1.2)
        break
      case 'pop': this.tone('sine', 380, 900, t, 0.12, 0.2 * vol); break
      case 'page': this.noise(t, 0.28, 'bandpass', 2200, 0.1 * vol, 0.7, 0.4); break
      case 'purr':
        for (let i = 0; i < 24; i++) this.noise(t + i * 0.085, 0.07, 'lowpass', 260, 0.075 * vol, 0.7)
        break
      case 'meow':
        this.tone('sawtooth', 620, 880, t, 0.14, 0.035 * vol); this.tone('sawtooth', 880, 520, t + 0.14, 0.32, 0.035 * vol)
        this.noise(t, 0.4, 'bandpass', 1500, 0.02 * vol, 3)
        break
      case 'discover':
        ;[0, 4, 7, 12].forEach((iv, i) => this.tone('triangle', midi(72 + iv), midi(72 + iv), t + i * 0.1, 1.1, 0.12 * vol, this.sfxBus, 0.004))
        break
      case 'thump': this.tone('sine', 120, 55, t, 0.18, 0.28 * vol); this.noise(t, 0.08, 'lowpass', 400, 0.08 * vol); break
      case 'creak': this.tone('sawtooth', 160, 260, t, 0.7, 0.03 * vol); this.tone('sawtooth', 241, 190, t + 0.25, 0.5, 0.025 * vol); break
      case 'click': this.tone('square', 1400, 900, t, 0.04, 0.06 * vol); break
      case 'splash': this.noise(t, 0.5, 'bandpass', 1800, 0.12 * vol, 0.7, 0.4); this.noise(t + 0.08, 0.35, 'highpass', 3000, 0.06 * vol); break
      case 'sparkle': for (let i = 0; i < 4; i++) this.tone('sine', 2600 + i * 420, 2600 + i * 420, t + i * 0.05, 0.4, 0.05 * vol); break
      case 'whistle':
        this.tone('triangle', 440, 440, t, 1.4, 0.06 * vol, this.sfxBus, 0.08); this.tone('triangle', 554, 554, t, 1.4, 0.05 * vol, this.sfxBus, 0.08)
        this.tone('triangle', 440, 400, t + 1.5, 0.8, 0.04 * vol, this.sfxBus, 0.05)
        break
      case 'sip': this.noise(t, 0.35, 'bandpass', 900, 0.06 * vol, 1.5, 1.8); break
      case 'rustle': this.noise(t, 0.6, 'bandpass', 3200, 0.08 * vol, 0.8, 0.6); break
      case 'knock': this.tone('sine', 180, 110, t, 0.09, 0.3 * vol); this.tone('sine', 180, 110, t + 0.18, 0.09, 0.26 * vol); break
    }
  }

  dispose() { void this.ctx?.close(); this.ctx = null }
  get state() { return this.lastState }
}
