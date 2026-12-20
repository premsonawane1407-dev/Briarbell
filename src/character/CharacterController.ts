import { Vector3 } from 'three'
import { clamp, damp, dampAngle } from '../art/noise'
import type { Clock } from '../core/Clock'
import type { Input } from '../core/Input'
import type { CameraController } from '../core/CameraController'
import {  } from '../world/heightfield'
import type { WorldContext } from '../world/WorldContext'
import { WORLD } from '../config/worldConfig'
import { findPath, type P2 } from '../core/Pathfinding'
import { CLIPS, IDLE_CHOICES, sideClip, type Clip } from './clips'
import { DollAnimator } from './DollAnimator'
import type { Boil, Doll } from './Doll'

export type Mode = 'free' | 'auto' | 'busy' | 'seated' | 'locked'

export interface WalkOpts {
  /** How close counts as there. */
  within?: number
  /** Walk, not run. */
  slow?: boolean
}

/**
 * The heroine in the world: movement relative to the camera, acceleration, collision, the ground under her, and the hand-off to the
 * animator. She can also be told to walk to a spot (to reach something she is interacting with) and to perform a clip there; the
 * player can always cancel by moving.
 */
export class CharacterController {
  /** Her true position (feet). The doll is shown at this, quantised to the paper's cadence. */
  readonly pos = new Vector3()
  /** The smoothed point the camera follows. */
  readonly focus = new Vector3()
  readonly vel = new Vector3()
  readonly animator = new DollAnimator()
  mode: Mode = 'free'
  radius = 0.26
  walkSpeed = 1.55
  runSpeed = 3.3
  /** Things that can stop her walking at a point (the river, a closed gate). Return false to block. */
  readonly walkable: ((x: number, z: number) => boolean)[] = [(x, z) => this.world.walkableAt(x, z)]
  private auto: { x: number; z: number; opts: WalkOpts; resolve: (ok: boolean) => void; path: P2[]; pinned: number } | null = null
  private idleFor = 0
  /** A small idle gesture is playing: it never holds her still, and the player's first step ends it. */
  private idleActive = false
  private nextIdle = 5
  private shade = 1
  private shownPos = new Vector3()
  private shownTwist = 0
  private seatBlend = 0
  /** Where she steps to when she gets up (in front of the bench, not through it). */
  private exitTo: { x: number; z: number } | null = null
  private exiting = false
  private rng = 0.37
  private moveDirX = 0
  private moveDirY = 0
  speedNow = 0
  private lastAction = 0
  /** Which way the 3D body faces: a world yaw, 0 = south (+z). The paper doll ignores it and faces the camera. */
  facing = 0
  private faceTarget: { x: number; z: number; until: number } | null = null
  private seatFacing: number | null = null
  private time = 0

  constructor(public doll: Doll, private world: WorldContext, private input: Input, private camera: CameraController) {
    this.teleport(WORLD.spawn.x, WORLD.spawn.z)
  }

  /** Swap the body (paper doll or 3D). */
  setDoll(d: Doll) {
    this.doll = d
    this.animator.mode3d = d.faces3D
  }

  /** Turn toward something for a while (the thing she is about to pick, pet, read or talk to). */
  faceToward(x: number, z: number, seconds = 5) {
    this.faceTarget = { x, z, until: this.time + seconds }
  }

  get moving() { return this.speedNow > 0.1 }
  get seated() { return this.mode === 'seated' }
  get busy() { return this.mode === 'busy' || this.mode === 'auto' || this.mode === 'seated' }
  /** True when she is free to be spoken to (standing and not in the middle of a gesture). */
  get available() { return this.mode === 'free' && !this.animator.busy }

  teleport(x: number, z: number) {
    this.pos.set(x, this.world.groundY(x, z), z)
    this.focus.copy(this.pos)
    this.shownPos.copy(this.pos)
    this.vel.set(0, 0, 0)
  }

  /** +1 if the point lies to the right of her on the screen, -1 if to the left. */
  sideOf(x: number, z: number): number {
    const cx = Math.cos(this.camera.yaw), cz = -Math.sin(this.camera.yaw)
    return (x - this.pos.x) * cx + (z - this.pos.z) * cz >= 0 ? 1 : -1
  }

  /** Walks to a point, returning whether she got there (false if the player moved, or she was blocked). */
  walkTo(x: number, z: number, opts: WalkOpts = {}): Promise<boolean> {
    if (this.mode === 'locked' || this.mode === 'seated') return Promise.resolve(false)
    this.auto?.resolve(false)
    // the way round whatever is in between (benches, the fountain, a fence), not straight into it
    const path = findPath((px, pz) => !this.canStand(px, pz), { x: this.pos.x, z: this.pos.z }, { x, z }, { loose: (px, pz) => this.world.collision.overlaps(px, pz, 0.1) }) ?? [{ x, z }]
    return new Promise((resolve) => {
      this.auto = { x, z, opts, resolve, path, pinned: 0 }
      this.mode = 'auto'
    })
  }

  private canStand(x: number, z: number) {
    for (const w of this.walkable) if (!w(x, z)) return false
    return !this.world.collision.overlaps(x, z, this.radius + 0.01)
  }

  /** Plays a gesture clip (movement is paused for its length). */
  async perform(clip: Clip, onEvent?: (name: string) => void): Promise<void> {
    if (this.mode === 'locked') return
    this.idleActive = false
    const was = this.mode
    this.mode = was === 'seated' ? 'seated' : 'busy'
    this.vel.set(0, 0, 0)
    await this.animator.play(clip, { onEvent, replace: true })
    if (was !== 'seated' && this.mode === 'busy') this.mode = 'free'
  }
  /** The side-aware gestures (the flower is on her right, so she reaches with the right arm). */
  gesture(name: Parameters<typeof sideClip>[0], x: number, z: number, onEvent?: (n: string) => void) {
    return this.perform(sideClip(name, this.sideOf(x, z)), onEvent)
  }
  clip(name: keyof typeof CLIPS, onEvent?: (n: string) => void) { return this.perform(CLIPS[name], onEvent) }

  /** Sit at a point; when she gets up she steps out to `exit`. */
  async sit(x: number, z: number, exit?: { x: number; z: number }) {
    if (this.mode === 'locked' || this.mode === 'seated') return
    this.mode = 'busy'
    this.vel.set(0, 0, 0)
    this.exitTo = exit ?? null
    this.seatFacing = exit ? Math.atan2(exit.x - x, exit.z - z) : null
    this.pos.x = x; this.pos.z = z
    const settled = this.animator.play(CLIPS.sitDown, { replace: true })
    await settled
    this.mode = 'seated'
    void this.animator.play(CLIPS.sitIdle, { replace: true })
  }
  async standUp(): Promise<void> {
    if (this.mode !== 'seated') return
    this.animator.release()
    await new Promise<void>((r) => { const w = () => (this.animator.busy ? setTimeout(w, 30) : r()); w() })
    this.mode = 'busy'
    this.exiting = true
    this.seatFacing = null
    await this.animator.play(CLIPS.standUp, { replace: true })
    this.exiting = false
    if (this.exitTo) { this.pos.x = this.exitTo.x; this.pos.z = this.exitTo.z; this.exitTo = null }
    this.mode = 'free'
  }

  lock(v: boolean) { this.mode = v ? 'locked' : 'free'; if (v) { this.vel.set(0, 0, 0); this.auto?.resolve(false); this.auto = null } }

  /* ----------------------------------------------------------------- frame */
  update(dt: number, clock: Clock) {
    this.lastAction += dt
    this.time += dt
    const inputMag = Math.hypot(this.input.move.x, this.input.move.y)

    // the player can always take over: any move input cancels an auto-walk, a held pose, or a seat
    if (inputMag > 0.35) {
      if (this.mode === 'auto') { this.auto?.resolve(false); this.auto = null; this.mode = 'free' }
      else if (this.mode === 'seated') void this.standUp()
      else if (this.idleActive) this.animator.cancel(0.2)
      else if (this.mode === 'busy' && this.animator.busy && this.animator.playing && CLIPS[this.animator.playing as keyof typeof CLIPS]?.hold) this.animator.release()
    }

    let wantX = 0, wantZ = 0, wantSpeed = 0, run = false
    if (this.mode === 'free') {
      const yaw = this.camera.yaw
      // camera right and forward on the ground
      const rx = Math.cos(yaw), rz = -Math.sin(yaw)
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
      const mx = this.input.move.x, my = this.input.move.y
      wantX = rx * mx + fx * my
      wantZ = rz * mx + fz * my
      const mag = Math.hypot(wantX, wantZ)
      run = this.input.run
      wantSpeed = mag * (run ? this.runSpeed : this.walkSpeed)
      if (mag > 1e-3) { wantX /= mag; wantZ /= mag }
    } else if (this.mode === 'auto' && this.auto) {
      const a = this.auto
      const wp = a.path[0] ?? { x: a.x, z: a.z }
      const last = a.path.length <= 1
      const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z
      const d = Math.hypot(dx, dz)
      const dGoal = Math.hypot(a.x - this.pos.x, a.z - this.pos.z)
      const within = a.opts.within ?? 0.1
      if (!last && d < 0.3) a.path.shift()
      else if (dGoal <= within || (last && d < 0.12)) {
        this.auto = null
        this.mode = 'free'
        a.resolve(true)
      } else {
        wantX = dx / d; wantZ = dz / d
        run = !a.opts.slow && dGoal > 6
        wantSpeed = Math.min(run ? this.runSpeed : this.walkSpeed, d * 3 + 0.3)
      }
    }

    // acceleration: a quick start with a hint of anticipation, a softer stop
    const target = { x: wantX * wantSpeed, z: wantZ * wantSpeed }
    const rate = wantSpeed > 0 ? 9 : 12
    this.vel.x = damp(this.vel.x, target.x, rate, dt)
    this.vel.z = damp(this.vel.z, target.z, rate, dt)
    if (wantSpeed === 0 && Math.hypot(this.vel.x, this.vel.z) < 0.05) { this.vel.x = 0; this.vel.z = 0 }

    // getting up from a bench: she steps out in front of it
    if (this.exiting && this.exitTo) {
      const ex = this.exitTo.x - this.pos.x, ez = this.exitTo.z - this.pos.z
      const ed = Math.hypot(ex, ez)
      if (ed > 0.02) { const m = Math.min(ed, 1.7 * dt); this.pos.x += (ex / ed) * m; this.pos.z += (ez / ed) * m }
    }
    // move, sliding along walls and the river
    const bx0 = this.pos.x, bz0 = this.pos.z
    if (this.mode !== 'seated' && (this.vel.x !== 0 || this.vel.z !== 0)) this.step(this.vel.x * dt, this.vel.z * dt)
    this.speedNow = Math.hypot(this.vel.x, this.vel.z)
    if (this.mode === 'auto' && this.auto && wantSpeed > 0.3) {
      // pinned against something: after a moment, settle for where she is if that is close enough, else give up
      const moved = Math.hypot(this.pos.x - bx0, this.pos.z - bz0)
      this.auto.pinned = moved < wantSpeed * dt * 0.25 ? this.auto.pinned + dt : Math.max(0, this.auto.pinned - dt)
      if (this.auto.pinned > 0.9) {
        const a = this.auto
        this.auto = null
        this.mode = 'free'
        this.vel.set(0, 0, 0)
        a.resolve(Math.hypot(a.x - this.pos.x, a.z - this.pos.z) < 2.6)
      }
    }
    const gy = this.world.groundY(this.pos.x, this.pos.z)
    this.pos.y = damp(this.pos.y, gy, 18, dt)

    // the way she travels, as the screen sees it (for the walk's legs and the card's turn)
    if (this.speedNow > 0.05) {
      const yaw = this.camera.yaw
      const rx = Math.cos(yaw), rz = -Math.sin(yaw)
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
      const vx = this.vel.x / this.speedNow, vz = this.vel.z / this.speedNow
      this.moveDirX = vx * rx + vz * rz
      this.moveDirY = vx * fx + vz * fz
    }

    this.animator.update(
      dt,
      { speed: this.mode === 'seated' ? 0 : this.speedNow, dirX: this.moveDirX, dirY: this.moveDirY, run: this.speedNow > this.walkSpeed * 1.35, seated: this.mode === 'seated' },
      this.idleFor,
    )

    // idle life: after a while standing there, she does something small
    if (this.mode === 'free' && !this.animator.busy && this.speedNow < 0.05) {
      this.idleFor += dt
      if (this.idleFor > this.nextIdle) {
        this.idleFor = 0
        this.rng = (this.rng * 9301 + 49297 + clock.stepIndex) % 233280
        this.nextIdle = 4.5 + (this.rng / 233280) * 6
        const total = IDLE_CHOICES.reduce((a, c) => a + c.weight, 0)
        let r = ((this.rng * 7) % 233280) / 233280 * total
        let pick = IDLE_CHOICES[0].name
        for (const c of IDLE_CHOICES) { r -= c.weight; if (r <= 0) { pick = c.name; break } }
        this.idleActive = true
        void this.animator.play(CLIPS[pick]).then(() => { this.idleActive = false })
      }
    } else if (this.speedNow > 0.05) this.idleFor = 0

    // which way the 3D body faces: where she is going; what she is dealing with; the front of the bench; or, after a while standing, a little toward the camera
    if (this.doll.faces3D) {
      const going = this.speedNow > 0.3 && this.mode !== 'seated'
      let want = this.facing
      if (this.mode === 'seated' && this.seatFacing !== null) want = this.seatFacing
      else if (going) { want = Math.atan2(this.vel.x, this.vel.z); this.faceTarget = null }
      else if (this.faceTarget && this.time < this.faceTarget.until) want = Math.atan2(this.faceTarget.x - this.pos.x, this.faceTarget.z - this.pos.z)
      else if (this.mode === 'free' && !this.animator.busy && this.idleFor > 3) want = this.camera.yaw + 0.45
      this.facing = dampAngle(this.facing, want, going ? 10 : 4.5, dt)
    }

    // she stands in sun or shade
    const inShade = this.world.inShade(this.pos.x, this.pos.y + 0.5, this.pos.z)
    this.shade = damp(this.shade, inShade ? 0.72 : 1, 3, dt)
    this.doll.setShade(this.shade)

    // the camera's point of interest eases after her
    this.focus.copy(this.pos)
    if (this.seatBlend > 0) this.focus.y += this.seatBlend * 0.15
  }

  private step(dx: number, dz: number) {
    const tryMove = (x: number, z: number): boolean => {
      for (const w of this.walkable) if (!w(x, z)) return false
      return true
    }
    let nx = this.pos.x + dx, nz = this.pos.z + dz
    if (!tryMove(nx, nz)) {
      if (tryMove(this.pos.x + dx, this.pos.z)) nz = this.pos.z
      else if (tryMove(this.pos.x, this.pos.z + dz)) nx = this.pos.x
      else { nx = this.pos.x; nz = this.pos.z }
    }
    const p = { x: nx, z: nz }
    this.world.collision.resolve(p, this.radius)
    // the edge of the playable world is a gentle wall
    const d = Math.hypot(p.x, p.z)
    if (d > WORLD.playRadius) { p.x *= WORLD.playRadius / d; p.z *= WORLD.playRadius / d }
    if (tryMove(p.x, p.z)) { this.pos.x = p.x; this.pos.z = p.z }
  }

  /* ---------------------------------------------------------------- showing her */
  /** Shows her as she is now: at the cadence the paper is moved, with a little hand-moved wobble. */
  show(clock: Clock, boilOn: boolean) {
    const pose = this.animator.pose
    const doll = this.doll
    if (clock.stepNow || clock.cadence === 'smooth') {
      const boil: Boil | null = boilOn && clock.cadence !== 'smooth' ? { angle: 0.008, offset: 1.1, seed: clock.stepIndex * 0.37 } : null
      doll.setLocomotion?.(this.animator.stridePhase, this.animator.walkWeight, this.animator.runWeight)
      doll.setFacing?.(this.facing)
      doll.apply(pose, boil, 1 + pose.breath * 0.009)
      doll.setFace(this.animator.face)
      this.shownPos.copy(this.pos)
      this.shownTwist = pose.twist
      if (this.mode === 'seated' || pose.sit > 0.01) this.seatBlend = pose.sit
      else this.seatBlend = 0
    }
    const root = doll.root
    root.position.set(this.shownPos.x, this.shownPos.y, this.shownPos.z)
    doll.orient(this.camera.yaw, this.camera.pitch, this.shownTwist)
    // her contact shadow lies on the ground under her, smaller and paler when she is up in a hop
    const hop = clamp(pose.hop / 60, 0, 1)
    doll.contactShadow.position.set(this.shownPos.x, this.shownPos.y + 0.03, this.shownPos.z)
    doll.contactShadow.scale.set(1 - hop * 0.25, 0.55 * (1 - hop * 0.25), 1)
    ;(doll.contactShadow.material as { opacity: number }).opacity = 0.9 - hop * 0.3
  }

}
export { dampAngle }
