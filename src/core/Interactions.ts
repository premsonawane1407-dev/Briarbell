import { Group, Sprite, SpriteMaterial, Vector3 } from 'three'
import { sparkle } from '../art/textures'
import { damp } from '../art/noise'
import type { CharacterController } from '../character/CharacterController'
import type { UI } from '../ui/UI'
import type { WorldContext } from '../world/WorldContext'
import { heightAt } from '../world/heightfield'
import type { CameraController } from './CameraController'
import type { Clock } from './Clock'
import type { Input } from './Input'

/**
 * One thing she can touch. The registry holds these; the manager finds the nearest one in reach, shows a small paper prompt over it,
 * and runs it when she presses E (or taps it, or clicks it from afar, in which case she walks over first).
 */
export interface Interactable {
  id: string
  /** What the prompt says: "Pick a flower". */
  label: string | (() => string)
  x: number
  z: number
  /** Height of the prompt and sparkle above the ground. */
  lift?: number
  /** How close she must be for the prompt to appear. */
  radius: number
  /** Where she should stand to do it (she walks there first if she is not close). */
  stand?: { x: number; z: number } | (() => { x: number; z: number } | null)
  available?: () => boolean
  /** Sparkle only while this is true (something still to find here). */
  fresh?: () => boolean
  run: () => Promise<void> | void
}

export class InteractionManager {
  private items: Interactable[] = []
  private sprites = new Map<Interactable, Sprite>()
  private group = new Group()
  current: Interactable | null = null
  busy = false
  private tmp = new Vector3()
  private sparkMat: SpriteMaterial
  private downAt = { x: 0, y: 0, t: 0 }
  /** When she is seated, the one thing to do is get up. */
  private getUp: Interactable
  private cooldown = 0
  private labelOf = (i: Interactable) => (typeof i.label === 'function' ? i.label() : i.label)
  private canvas: HTMLCanvasElement

  constructor(world: WorldContext, private heroine: CharacterController, private camera: CameraController, private input: Input, private ui: UI, canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.sparkMat = new SpriteMaterial({ map: sparkle(), transparent: true, depthWrite: false, fog: false, color: '#fff3c4' })
    this.group.name = 'sparkles'
    world.add(this.group)
    this.getUp = { id: 'get-up', label: 'Stand up', x: 0, z: 0, radius: 99, run: () => this.heroine.standUp() }
    canvas.addEventListener('pointerdown', (e) => { this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() } })
    canvas.addEventListener('pointerup', (e) => this.onPointerUp(e))
    ui.onInteractTap = () => { void this.trigger() }
  }

  add(i: Interactable): Interactable {
    this.items.push(i)
    const s = new Sprite(this.sparkMat.clone())
    s.scale.setScalar(0.42)
    s.renderOrder = 10
    s.visible = false
    this.group.add(s)
    this.sprites.set(i, s)
    return i
  }
  get(id: string) { return this.items.find((i) => i.id === id) }
  all() { return this.items }

  /* --------------------------------------------------------------- picking */
  private screenOf(i: Interactable, out: { x: number; y: number; z: number }) {
    const y = heightAt(i.x, i.z) + (i.lift ?? 1.3)
    this.tmp.set(i.x, y, i.z).project(this.camera.camera)
    out.x = (this.tmp.x * 0.5 + 0.5) * this.canvas.clientWidth
    out.y = (-this.tmp.y * 0.5 + 0.5) * this.canvas.clientHeight
    out.z = this.tmp.z
  }

  private onPointerUp(e: PointerEvent) {
    const d = this.downAt
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y)
    if (moved > 7 || performance.now() - d.t > 450 || this.busy || this.ui.modal) return
    // the nearest touchable thing on screen to the click, if it is anywhere near
    const out = { x: 0, y: 0, z: 0 }
    let best: Interactable | null = null
    let bestD = e.pointerType === 'touch' ? 80 : 56
    const p = this.heroine.pos
    for (const i of this.items) {
      if (i.available && !i.available()) continue
      if (Math.hypot(i.x - p.x, i.z - p.z) > 16) continue
      this.screenOf(i, out)
      if (out.z > 1) continue
      const dd = Math.hypot(out.x - e.clientX, out.y - e.clientY)
      if (dd < bestD) { bestD = dd; best = i }
    }
    if (best) void this.run(best)
  }

  /* ----------------------------------------------------------------- frame */
  update(dt: number, clock: Clock) {
    this.cooldown = Math.max(0, this.cooldown - dt)
    this.input.enabled = !this.ui.modal
    const p = this.heroine.pos
    let pick: Interactable | null = null
    if (this.heroine.seated) pick = this.getUp
    else if (!this.busy && !this.ui.modal && this.heroine.mode === 'free') {
      let bestScore = Infinity
      for (const i of this.items) {
        if (i.available && !i.available()) continue
        const d = Math.hypot(i.x - p.x, i.z - p.z)
        if (d > i.radius) continue
        let score = d / i.radius
        if (i === this.current) score *= 0.75
        if (score < bestScore) { bestScore = score; pick = i }
      }
    }
    this.current = pick

    // the label floats over the thing she can touch
    if (pick && !this.busy) {
      if (pick === this.getUp) this.ui.prompt('Stand up', innerWidth / 2, innerHeight * 0.62, this.input.isTouch)
      else {
        const o = { x: 0, y: 0, z: 0 }
        this.screenOf(pick, o)
        this.ui.prompt(this.labelOf(pick), Math.min(innerWidth - 90, Math.max(90, o.x)), Math.min(innerHeight - 50, Math.max(70, o.y - 6)), this.input.isTouch)
      }
    } else this.ui.prompt(null)

    if (pick && !this.busy && this.cooldown <= 0 && this.input.pressed('e', 'enter', ' ')) void this.trigger()
    else if (!pick && !this.busy && !this.ui.modal && this.heroine.mode === 'free' && this.heroine.available && this.input.pressed(' ')) void this.heroine.clip('hop')

    // little paper sparkles over what is still to find
    const step = clock.stepNow || clock.cadence === 'smooth'
    for (const [i, s] of this.sprites) {
      const d = Math.hypot(i.x - p.x, i.z - p.z)
      const isCur = i === this.current
      const worth = isCur || (d < 11 && (!i.fresh || i.fresh()) && (!i.available || i.available()))
      if (!worth) { if (s.visible) s.visible = false; continue }
      s.visible = true
      const mat = s.material as SpriteMaterial
      mat.opacity = damp(mat.opacity, isCur ? 1 : Math.max(0.25, 1 - d / 12) * 0.8, 8, dt)
      if (step) {
        const t = clock.stepped
        const base = isCur ? 0.58 : 0.4
        s.scale.setScalar(base * (1 + Math.sin(t * 4 + i.x) * 0.12))
        mat.rotation = Math.floor(t * 3 + i.z) * 0.35
        s.position.set(i.x, heightAt(i.x, i.z) + (i.lift ?? 1.3) + 0.35 + Math.sin(t * 2.2 + i.z) * 0.07, i.z)
      }
    }
  }

  async trigger() {
    if (this.busy || this.cooldown > 0 || !this.current) return
    await this.run(this.current)
  }

  async run(i: Interactable) {
    if (this.busy) return
    this.busy = true
    this.ui.prompt(null)
    try {
      if (i === this.getUp) { await i.run(); return }
      if (this.heroine.seated) await this.heroine.standUp()
      const stand = typeof i.stand === 'function' ? i.stand() ?? undefined : i.stand
      if (stand) {
        const d = Math.hypot(stand.x - this.heroine.pos.x, stand.z - this.heroine.pos.z)
        if (d > 0.18) {
          const ok = await this.heroine.walkTo(stand.x, stand.z, { within: 0.14 })
          if (!ok) return
        }
      } else if (Math.hypot(i.x - this.heroine.pos.x, i.z - this.heroine.pos.z) > i.radius * 0.8) {
        // clicked from afar: walk up to it first
        const ok = await this.heroine.walkTo(i.x, i.z, { within: i.radius * 0.6 })
        if (!ok) return
      }
      if (i.available && !i.available()) return
      if (i !== this.getUp) this.heroine.faceToward(i.x, i.z)
      await i.run()
    } finally {
      this.busy = false
      this.cooldown = 0.45
    }
  }
}
