import { clamp, damp, lerp, smoothstep } from '../art/noise'
import { makePose, CHANNELS, type FaceId, type Pose } from './dollSpec'
import { sampleTrack, type Clip } from './clips'

/** What the body is doing, from the controller: how fast, which way across the screen, and the player's intent. */
export interface Locomotion {
  /** Ground speed in units/s. */
  speed: number
  /** Velocity direction relative to the camera: x across the screen (right +), y away from the camera (+). Unit-ish. */
  dirX: number
  dirY: number
  run: boolean
  /** True while she has no ground under her feet pose-wise (never, for now) or is held in a clip that owns the legs. */
  seated: boolean
}

interface Playing {
  clip: Clip
  t: number
  w: number
  /** 'in' ramping up, 'run' playing, 'out' ramping down. */
  phase: 'in' | 'run' | 'out'
  released: boolean
  speed: number
  fired: number
  outTime?: number
  resolve: () => void
  onEvent?: (name: string) => void
}

const SMOOTH = (u: number) => u * u * (3 - 2 * u)

/**
 * Turns intent into poses. A base body (breathing, idle weight, the walk and the run) is layered with hand-posed clips (blending in,
 * playing, blending out) the way a stop-motion animator layers a walk with a gesture. It produces a continuous pose each frame; the
 * controller shows it at the paper's cadence, which is what gives it the held, handmade rhythm.
 */
export class DollAnimator {
  readonly pose: Pose = makePose()
  private base: Pose = makePose()
  private cur: Playing | null = null
  /** Walk phase in radians; every π is one footfall. */
  private phase = 0
  private walkW = 0
  private runW = 0
  private lat = 0
  private latVel = 0
  private depth = 0
  private time = 0
  private hairV = 0
  private lastLat = 0
  face: FaceId = 'gentle'
  /** A 3D body does its own stride (real swing forward and back), so the card-only parts of the walk (scissoring across the screen, the waddle, the card turn) are left out. */
  mode3d = false
  /** The mood she returns to between gestures. */
  mood: FaceId = 'gentle'
  private blinkIn = 2.4
  private blinkFor = 0
  private moodHold = 0
  private moodOverride: FaceId | null = null

  get stridePhase() { return this.phase }
  get walkWeight() { return this.walkW }
  get runWeight() { return this.runW }
  get busy() { return !!this.cur }
  get playing() { return this.cur?.clip.name ?? null }
  get seatedClip() { return !!this.cur && this.cur.clip.hold === true && this.cur.clip.name === 'sitIdle' }
  get blinking() { return this.blinkFor > 0 }

  /** Plays a clip over the body. Resolves when it has finished (a clip that holds resolves when released). */
  play(clip: Clip, opts: { speed?: number; onEvent?: (name: string) => void; replace?: boolean } = {}): Promise<void> {
    if (this.cur) {
      if (!opts.replace) return Promise.resolve()
      this.cur.resolve()
    }
    return new Promise<void>((resolve) => {
      this.cur = { clip, t: 0, w: 0, phase: 'in', released: false, speed: opts.speed ?? 1, fired: 0, resolve, onEvent: opts.onEvent }
    })
  }

  /** Lets a held clip (sitting, reading, talking) end. */
  release() { if (this.cur && this.cur.clip.hold) this.cur.released = true }
  /** Stops anything, quickly. */
  cancel(outSeconds?: number) {
    if (!this.cur) return
    this.cur.released = true
    this.cur.phase = 'out'
    if (outSeconds) this.cur.outTime = outSeconds
  }

  /** A passing expression (she is delighted by something) that fades back to her mood. */
  express(face: FaceId, seconds = 1.6) { this.moodOverride = face; this.moodHold = seconds }

  update(dt: number, loco: Locomotion, idleTime: number): void {
    this.time += dt
    const b = this.base
    for (const c of CHANNELS) b[c] = 0

    /* ---- the base body ---- */
    const speedN = clamp(loco.speed / 1.6)
    const moving = loco.speed > 0.08
    this.walkW = damp(this.walkW, moving ? 1 : 0, moving ? 14 : 9, dt)
    this.runW = damp(this.runW, loco.run && moving ? 1 : 0, 6, dt)
    const stride = lerp(0.52, 0.9, this.runW)
    if (moving) this.phase += (loco.speed * dt * Math.PI) / stride
    this.lat = damp(this.lat, loco.dirX * (moving ? 1 : 0), 10, dt)
    this.depth = damp(this.depth, loco.dirY * (moving ? 1 : 0), 10, dt)
    this.latVel = (this.lat - this.lastLat) / Math.max(dt, 1e-4)
    this.lastLat = this.lat
    const w = this.walkW
    const run = this.runW
    const s = Math.sin(this.phase)
    const liftA = Math.max(0, s), liftB = Math.max(0, -s)
    const bounce = Math.abs(Math.sin(this.phase))

    // standing: a slow weight shift and a breath
    const idle = 1 - w
    const breath = Math.sin(this.time * 1.55)
    b.breath = breath
    b.sway = Math.sin(this.time * 0.37) * 2.2 * idle
    b.lean = Math.sin(this.time * 0.37 + 1) * 0.006 * idle
    b.headTilt = Math.sin(this.time * 0.29 + 2) * 0.018 * idle
    b.shA = 0.2 + Math.sin(this.time * 0.9) * 0.012
    b.shB = 0.2 + Math.sin(this.time * 0.9 + 1.7) * 0.012
    b.wrA = 0.05
    b.wrB = 0.05

    // walking: the legs swing across the screen the way she travels, and each foot lifts in turn
    const k3 = this.mode3d ? 0 : 1 // 1 for the card, 0 for the 3D body
    const reach = (0.34 + 0.2 * run) * w * k3
    const lift = (0.62 + 0.55 * run) * w * k3
    const across = this.lat
    const dA = across * reach * Math.cos(this.phase)
    const dB = -across * reach * Math.cos(this.phase)
    // outward hip angle for "foot to the right" is -d on the left leg, +d on the right
    b.hpA += -dA + (-0.05 - 0.07 * run) * w * liftA * k3
    b.hpB += dB + (-0.05 - 0.07 * run) * w * liftB * k3
    b.knA += lift * liftA
    b.knB += lift * liftB
    b.anA += (-0.35 * liftA) * w * k3
    b.anB += (-0.35 * liftB) * w * k3
    // a toddler's waddle: the pelvis moves over the standing foot, the shoulders answer
    const sideShift = (12 + 6 * run) * w * k3
    b.sway += s * sideShift * -1
    b.lean += s * 0.05 * w * k3
    b.hop += bounce * (5 + 9 * run) * w * k3
    b.squash += run * 0.1 * w * k3
    b.headTilt += -s * 0.035 * w * k3
    b.headNod += bounce * -2 * w * k3
    // arms swing a little against the legs
    const swing = (0.16 + 0.34 * run) * w * k3
    b.shA += swing * -s
    b.shB += swing * s
    b.elA += (0.12 + 0.55 * run) * w * k3
    b.elB += (0.12 + 0.55 * run) * w * k3
    // card turn about the vertical: she angles toward the way she is going
    b.twist = -this.lat * 0.5 * w * k3
    // pinafore and hair: swing against movement across the screen and with each footfall
    const move = clamp(this.latVel * 0.05, -1, 1)
    this.hairV = damp(this.hairV, clamp(-this.lat * 0.5 * w + move, -1, 1), 7, dt)
    b.skirt = clamp(-this.lat * 0.35 * w + Math.sin(this.phase) * 0.1 * w + this.hairV * 0.15, -1, 1)
    b.hair = clamp(this.hairV * 0.5 + Math.cos(this.phase * 2) * 0.08 * w, -1, 1)
    void speedN

    /* ---- the clip over it ---- */
    const out = this.pose
    for (const c of CHANNELS) out[c] = b[c]
    const cur = this.cur
    if (cur) {
      const { clip } = cur
      cur.t += dt * cur.speed
      const total = clip.duration
      const blendIn = clip.blendIn ?? 0.25, blendOut = cur.outTime ?? clip.blendOut ?? 0.35
      // weight envelope
      if (cur.phase === 'in') {
        cur.w = Math.min(1, cur.w + dt / blendIn)
        if (cur.w >= 1) cur.phase = 'run'
      }
      let sampleT = cur.t
      if (clip.loop || clip.hold) {
        if (cur.t > total) {
          if (clip.loop) sampleT = cur.t % total
          else sampleT = total
        }
        if (cur.released && cur.phase !== 'out') cur.phase = 'out'
      } else if (cur.t >= total - blendOut && cur.phase !== 'out') {
        cur.phase = 'out'
      }
      if (cur.phase === 'out') cur.w = Math.max(0, cur.w - dt / blendOut)
      // events
      for (let i = cur.fired; i < (clip.events?.length ?? 0); i++) {
        if (cur.t >= clip.events![i][0]) { cur.onEvent?.(clip.events![i][1]); cur.fired = i + 1 } else break
      }
      const ww = SMOOTH(clamp(cur.w))
      for (const [c, tr] of clip.tracks) {
        const v = sampleTrack(tr, sampleT)
        out[c] = lerp(b[c], v, ww)
      }
      // a clip owns the walk's limb swing only through the channels it names; hold the body from stepping in place
      if (clip.face) {
        let f: FaceId | null = null
        for (const [t, id] of clip.face) if (sampleT >= t) f = id
        if (f) this.moodOverride = f, this.moodHold = 0.15
      }
      const finished = (cur.phase === 'out' && cur.w <= 0) || (!clip.hold && !clip.loop && cur.t >= total + 0.02 && cur.w <= 0)
      if (finished) {
        this.cur = null
        cur.resolve()
      }
    }

    /* ---- faces: her mood, a clip's expression, and the blink ---- */
    this.moodHold -= dt
    let face: FaceId = this.mood
    if (this.moodOverride && this.moodHold > 0) face = this.moodOverride
    else this.moodOverride = null
    if (loco.run && moving && !this.moodOverride) face = 'delight'
    // a blink: the closed-eyed head, for a step or two
    this.blinkIn -= dt
    if (this.blinkFor > 0) this.blinkFor -= dt
    else if (this.blinkIn <= 0) { this.blinkFor = 0.11; this.blinkIn = 2.6 + ((this.time * 7.31) % 1) * 3.4 }
    if (this.blinkFor > 0 && face === 'gentle') face = 'sleepy'
    this.face = face
    void idleTime
    void smoothstep
  }
}
