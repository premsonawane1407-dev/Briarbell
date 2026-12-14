/**
 * Time, in two forms. Smooth time (dt, elapsed) drives movement and the camera. Stepped time quantises to a cadence, so the paper
 * things that are animated by hand (the puppet's pose, leaves, smoke, water) hold a pose for a moment and then move on, as they
 * do on an animation stand. The cadence is a setting: smooth, handmade (15 fps) or classic (12 fps).
 */
export type Cadence = 'smooth' | 'handmade' | 'classic'
export const CADENCE_FPS: Record<Cadence, number> = { smooth: 0, handmade: 15, classic: 12 }

export class Clock {
  dt = 0
  elapsed = 0
  /** Elapsed time rounded down to the cadence. */
  stepped = 0
  /** True on the frame a new step begins. */
  stepNow = false
  /** How many steps have happened in all (for per-step randomness). */
  stepIndex = 0
  cadence: Cadence = 'handmade'
  private last = performance.now()
  private lastStep = -1

  get fps() {
    const f = CADENCE_FPS[this.cadence]
    return f || 60
  }

  tick() {
    const now = performance.now()
    this.advance(Math.min(0.05, (now - this.last) / 1000))
    this.last = now
  }

  /** Moves time on by a given amount (the loop does this from the wall clock; tests and the debug console do it by hand). */
  advance(dt: number) {
    this.dt = dt
    this.elapsed += this.dt
    const f = CADENCE_FPS[this.cadence]
    if (f === 0) {
      this.stepped = this.elapsed
      this.stepNow = true
      this.stepIndex++
    } else {
      const idx = Math.floor(this.elapsed * f)
      this.stepNow = idx !== this.lastStep
      this.lastStep = idx
      this.stepped = idx / f
      if (this.stepNow) this.stepIndex = idx
    }
  }
}

/** Slow things (wind, smoke) step at a fixed gentle rate, whatever the cadence, so they never look like video. */
export const steppedAt = (t: number, fps: number) => Math.floor(t * fps) / fps
