import { PerspectiveCamera, Raycaster, Vector3, type Mesh } from 'three'
import { angleDelta, clamp, damp, dampAngle, lerp } from '../art/noise'
import { heightAt } from '../world/heightfield'
import type { Input } from './Input'

/** A shot the camera can be asked to hold for a moment: closer to the heroine and the thing she is doing, never a snap. */
export interface Shot {
  /** Point to look at (world). */
  target: Vector3
  distance?: number
  pitch?: number
  /** Turn the view by this much from where the player has it. */
  yawOffset?: number
  fov?: number
  /** How quickly the camera settles into the shot (higher = quicker). */
  stiffness?: number
}

/**
 * A comfortable, storybook third-person camera: raised, three-quarter, softly following with damping (it never snaps), turning with a
 * drag of the mouse or the right thumb, pulling in rather than poking through a wall. Interactions and discoveries can ask for a shot.
 */
export class CameraController {
  readonly camera = new PerspectiveCamera(36, 1, 0.3, 700)
  yaw = 0
  pitch = 0.62
  distance = 9.6
  private wantYaw = 0
  private wantPitch = 0.62
  private wantDistance = 9.6
  private focus = new Vector3()
  private focusSmooth = new Vector3()
  private pos = new Vector3()
  private shot: Shot | null = null
  private shotMix = 0
  private ray = new Raycaster()
  private dir = new Vector3()
  private tmp = new Vector3()
  private occluders: Mesh[] = []
  /** The distance after collision, damped so a wall brushing past does not jerk the view. */
  private shown = 9.6
  private fovNow = 36
  private shake = 0
  /** A slow breathing drift, so a held shot is never frozen (a hand-held feel, at the animation stand). */
  private drift = 0
  /** Calm mode: no breathing drift in the framing. */
  calm = false
  readonly minDistance = 4.2
  readonly maxDistance = 17

  constructor(private input: Input) {
    this.camera.position.set(0, 8, 14)
  }

  setOccluders(m: Mesh[]) { this.occluders = m }

  /** Place the camera at once (the first frame, a teleport). */
  snapTo(target: Vector3, yaw = this.yaw) {
    this.focus.copy(target)
    this.focusSmooth.copy(target)
    this.yaw = this.wantYaw = yaw
    this.apply(1 / 60, true)
  }

  setShot(s: Shot | null) { this.shot = s }
  /** Swing the view round (by the short way) so the camera sits at this heading from her: used when she sits, to look at her from the front. */
  turnTo(yaw: number, pitch?: number) {
    this.wantYaw += angleDelta(this.wantYaw, yaw)
    if (pitch !== undefined) this.wantPitch = pitch
  }
  /** A small nudge of attention: a flinch or a thump. */
  bump(amount = 0.05) { this.shake = Math.max(this.shake, amount) }

  follow(target: Vector3) { this.focus.copy(target) }

  update(dt: number, moving: boolean) {
    const look = this.input.takeLook()
    this.wantYaw += look.yaw
    this.wantPitch = clamp(this.wantPitch + look.pitch, 0.18, 1.2)
    this.wantDistance = clamp(this.wantDistance + look.zoom, this.minDistance, this.maxDistance)
    this.apply(dt, false, moving)
  }

  private apply(dt: number, snap: boolean, moving = false) {
    const k = snap ? 1 : 1 - Math.exp(-4.2 * dt)
    this.yaw = snap ? this.wantYaw : dampAngle(this.yaw, this.wantYaw + (this.shot?.yawOffset ?? 0) * this.shotMix, 5.0, dt)
    this.pitch = damp(this.pitch, this.shot?.pitch !== undefined ? lerp(this.wantPitch, this.shot.pitch, this.shotMix) : this.wantPitch, 3.6, dt)
    const wantDist = this.shot?.distance !== undefined ? lerp(this.wantDistance, this.shot.distance, this.shotMix) : this.wantDistance
    this.distance = damp(this.distance, wantDist, 3.2, dt)
    this.shotMix = damp(this.shotMix, this.shot ? 1 : 0, this.shot?.stiffness ?? 2.4, dt)
    // soft follow: the look-at point eases after the heroine, a little slower when she is idle
    const target = this.shot ? this.tmp.copy(this.focus).lerp(this.shot.target, this.shotMix * 0.85) : this.focus
    const f = snap ? 1 : 1 - Math.exp(-(moving ? 4.6 : 3.2) * dt)
    this.focusSmooth.lerp(target, f)
    void k

    this.drift += dt
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch)
    this.dir.set(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp)
    // aim a little above her feet so she sits low-centre in the frame, with room above for the village
    const lookAt = this.tmp.copy(this.focusSmooth)
    lookAt.y += 0.55 + (this.calm ? 0 : Math.sin(this.drift * 0.45) * 0.015)

    // collision: pull the camera in if something solid is between her and the camera
    let dist = this.distance
    if (this.occluders.length) {
      this.ray.set(lookAt, this.dir)
      this.ray.far = dist + 0.6
      const hits = this.ray.intersectObjects(this.occluders, false)
      if (hits.length) dist = Math.max(this.minDistance * 0.55, hits[0].distance - 0.55)
    }
    this.shown = snap ? dist : (dist < this.shown ? damp(this.shown, dist, 9, dt) : damp(this.shown, dist, 2.2, dt))

    this.pos.copy(lookAt).addScaledVector(this.dir, this.shown)
    // never below the ground
    const gy = heightAt(this.pos.x, this.pos.z) + 0.9
    if (this.pos.y < gy) this.pos.y = gy
    if (this.shake > 0) {
      this.pos.x += (Math.random() - 0.5) * this.shake
      this.pos.y += (Math.random() - 0.5) * this.shake
      this.shake = Math.max(0, this.shake - dt * 0.4)
    }
    this.camera.position.copy(this.pos)
    this.camera.lookAt(lookAt)
    const wantFov = this.shot?.fov !== undefined ? lerp(36, this.shot.fov, this.shotMix) : 36
    this.fovNow = damp(this.fovNow, wantFov, 3, dt)
    if (Math.abs(this.camera.fov - this.fovNow) > 0.01) {
      this.camera.fov = this.fovNow
      this.camera.updateProjectionMatrix()
    }
  }

  /** The camera's heading on the ground (the way "forward" points for the player), as an angle about y. */
  get heading() { return this.yaw }

  resize(w: number, h: number) {
    this.camera.aspect = w / h
    // on a tall (phone) screen, widen the view so the village is not cropped to a sliver
    this.camera.fov = this.fovNow = w / h < 0.9 ? 46 : 36
    this.camera.updateProjectionMatrix()
  }
}
