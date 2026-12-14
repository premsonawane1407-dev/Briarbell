import { BoxGeometry, BufferGeometry, ConeGeometry, Group, Mesh, Vector3 } from 'three'
import { ball, cyl, lumpy, merge, place, tint } from '../../art/geometry'
import { angleDelta, clamp, damp, dampAngle } from '../../art/noise'
import { Mat } from '../../art/materials'
import type { Clock } from '../../core/Clock'
import { heightAt } from '../heightfield'
import type { WorldContext } from '../WorldContext'

export type Role = 'knead' | 'arrange' | 'sort' | 'water' | 'fish' | 'stroll' | 'idle'
export type Hat = 'cap' | 'straw' | 'bonnet' | 'flatcap' | 'beret' | 'none'

export interface VillagerSpec {
  id: string
  name: string
  role: Role
  skin: string
  hair: string
  top: string
  bottom: string
  apron?: string
  hat: Hat
  hatColor?: string
  scale?: number
  /** What she carries in her hand. */
  holds?: 'can' | 'rod' | 'flower' | 'apple' | 'basket' | 'bread' | 'none'
  skirt?: boolean
}

const felt = (g: BufferGeometry, c: string, m = 0.1, s = 1) => tint(g, c, m, s)

/**
 * A neighbour, felted from lumps of wool: a round head with two dot eyes, a coat or apron, arms that can move, a hat. They are not
 * clever; each does one small job over and over (kneading, watering, fishing), looks up when she comes near, and has a few things to say.
 */
export class Villager {
  readonly group = new Group()
  readonly pos = new Vector3()
  yaw = 0
  baseYaw = 0
  readonly spec: VillagerSpec
  private head = new Group()
  private arms: Group[] = []
  private body = new Group()
  private hold: Group | null = null
  private lookYaw = 0
  private lookPitch = 0
  private blink = 0
  private nextBlink = 2
  talking = false
  private route: Vector3[] = []
  private routeIdx = 0
  private pause = 3
  private walking = false
  private stuck = 0
  private phase = Math.random() * 10
  private eyes: Mesh[] = []
  /** Updated while strolling so the interaction follows her. */
  onMove: (x: number, z: number) => void = () => {}

  constructor(private world: WorldContext, spec: VillagerSpec, x: number, z: number, yaw: number, route: Vector3[] = []) {
    this.spec = spec
    const s = spec.scale ?? 1
    this.route = route
    const body = new Group()
    this.body = body
    const trunk: BufferGeometry[] = []
    // long coat or skirt standing in for legs, and boots at its hem
    trunk.push(felt(place(cyl(spec.skirt ? 0.17 : 0.15, spec.skirt ? 0.27 : 0.2, 0.52, 10), 0, 0.3, 0), spec.bottom, 0.1, 2))
    trunk.push(felt(place(cyl(0.065, 0.06, 0.08, 7), -0.08, 0.04, 0.03), '#5a4636', 0.05), felt(place(cyl(0.065, 0.06, 0.08, 7), 0.08, 0.04, 0.03), '#5a4636', 0.05))
    trunk.push(felt(place(lumpy(0.2, 2, 0.04, 3, 0.8), 0, 0.7, 0, 0, 0, 0, [1.05, 1.12, 0.85]), spec.top, 0.1, 3))
    if (spec.apron) {
      trunk.push(felt(place(new BoxGeometry(0.3, 0.46, 0.03), 0, 0.5, 0.17), spec.apron, 0.08, 4))
      trunk.push(felt(place(new BoxGeometry(0.2, 0.18, 0.03), 0, 0.82, 0.17), spec.apron, 0.08, 5))
    }
    body.add(this.m(merge(trunk)))
    // head
    const face: BufferGeometry[] = [
      felt(place(lumpy(0.155, 2, 0.03, 6, 0.9), 0, 0, 0, 0, 0, 0, [1, 1.04, 0.98]), spec.skin, 0.06, 6),
      felt(place(ball(0.026, 6, 5), 0, -0.02, 0.15), '#e0a08a', 0.04),
      felt(place(ball(0.03, 5, 4), -0.095, -0.04, 0.115, 0, 0, 0, [1, 0.7, 0.4]), '#e8a595', 0), felt(place(ball(0.03, 5, 4), 0.095, -0.04, 0.115, 0, 0, 0, [1, 0.7, 0.4]), '#e8a595', 0),
      tint(place(new BoxGeometry(0.06, 0.012, 0.01), 0, -0.085, 0.145), '#8a4a3a', 0),
    ]
    // hair at the back and sides, in any case; the hat on top
    face.push(felt(place(lumpy(0.15, 1, 0.05, 8, 0.9), 0, 0.01, -0.05, 0, 0, 0, [1.04, 1, 0.95]), spec.hair, 0.12, 7))
    if (spec.hat === 'bonnet' || spec.hair !== spec.skin) face.push(felt(place(lumpy(0.09, 1, 0.1, 5, 0.9), 0, -0.04, -0.16), spec.hair, 0.12, 8))
    const hc = spec.hatColor ?? '#d9c58a'
    switch (spec.hat) {
      case 'cap': face.push(felt(place(lumpy(0.17, 1, 0.05, 4, 0.9), 0, 0.1, -0.01, 0, 0, 0, [1.05, 0.62, 1.05]), hc, 0.05, 9), felt(place(cyl(0.16, 0.17, 0.05, 12), 0, 0.04, 0), hc, 0.05)); break
      case 'straw': face.push(felt(place(cyl(0.33, 0.33, 0.025, 16), 0, 0.1, 0), hc, 0.15, 10), felt(place(cyl(0.13, 0.15, 0.13, 12), 0, 0.17, 0), hc, 0.12, 11), felt(place(cyl(0.155, 0.155, 0.03, 12), 0, 0.12, 0), '#b9603f', 0.05)); break
      case 'bonnet': face.push(felt(place(lumpy(0.17, 1, 0.05, 4, 0.9), 0, 0.06, -0.03, 0, 0, 0, [1.1, 0.8, 1.1]), hc, 0.08, 12), felt(place(new BoxGeometry(0.34, 0.03, 0.1), 0, 0.0, 0.15), hc, 0.05)); break
      case 'flatcap': face.push(felt(place(lumpy(0.16, 1, 0.05, 4, 0.9), 0, 0.09, 0.0, 0, 0, 0, [1.15, 0.5, 1.15]), hc, 0.1, 13), felt(place(new BoxGeometry(0.2, 0.025, 0.12), 0, 0.075, 0.16), hc, 0.05)); break
      case 'beret': face.push(felt(place(lumpy(0.17, 1, 0.05, 4, 0.9), 0.03, 0.11, 0, 0, 0, 0.15, [1.2, 0.4, 1.2]), hc, 0.1, 14), tint(place(ball(0.02, 4, 3), 0.03, 0.2, 0), hc, 0)); break
      default: break
    }
    this.head.position.set(0, 0.98, 0)
    this.head.add(this.m(merge(face)))
    for (const sx of [-1, 1]) {
      const e = new Mesh(tint(ball(0.02, 6, 5), '#2a2420', 0), Mat.vertex(0.9))
      e.position.set(sx * 0.058, 0.01, 0.138)
      this.head.add(e)
      this.eyes.push(e)
    }
    body.add(this.head)
    // arms hang from the shoulders and pivot there
    for (const sx of [-1, 1]) {
      const arm = new Group()
      arm.position.set(sx * 0.225, 0.84, 0)
      arm.add(this.m(merge([felt(place(cyl(0.05, 0.042, 0.34, 7), 0, -0.17, 0), spec.top, 0.08, 10 + sx), felt(place(ball(0.05, 6, 5), 0, -0.36, 0), spec.skin, 0.04)])))
      body.add(arm)
      this.arms.push(arm)
    }
    this.attachHeld(spec.holds ?? 'none')
    body.scale.setScalar(s)
    this.group.add(body)
    this.group.userData.villager = spec.id
    this.pos.set(x, heightAt(x, z), z)
    this.yaw = this.baseYaw = yaw
    this.group.position.copy(this.pos)
    this.group.rotation.y = yaw
    world.add(this.group)
    if (spec.role !== 'stroll') world.collision.circle(x, z, 0.34, 1.3, 'villager:' + spec.id)
  }

  private m(g: BufferGeometry) { const m = new Mesh(g, Mat.vertex(0.95)); m.castShadow = true; return m }

  private attachHeld(kind: NonNullable<VillagerSpec['holds']>) {
    const hand = this.arms[1]
    const g = new Group()
    switch (kind) {
      case 'can': {
        g.add(this.m(merge([tint(place(cyl(0.11, 0.1, 0.17, 10), 0, 0, 0), '#8ea6b4', 0.1), tint(place(cyl(0.02, 0.02, 0.2, 6), 0, 0.04, 0.16, Math.PI / 2.4, 0, 0), '#8ea6b4', 0), tint(place(cyl(0.05, 0.03, 0.03, 8), 0, 0.12, 0.27, Math.PI / 2.4, 0, 0), '#6f8794', 0)])))
        g.position.set(0, -0.36, 0.14)
        break
      }
      case 'rod': {
        g.add(this.m(merge([tint(place(cyl(0.012, 0.018, 2.0, 5), 0, 0.9, 0.55, 0.0, 0, 0), '#8a6a44', 0)])))
        g.rotation.x = 1.0
        g.position.set(0, -0.32, 0.04)
        break
      }
      case 'flower': g.add(this.m(merge([tint(place(cyl(0.01, 0.01, 0.22, 4), 0, 0.1, 0), '#6f8a4c', 0), tint(place(lumpy(0.05, 1, 0.2, 2, 1), 0, 0.23, 0), '#e58a7c', 0.1, 1)]))); g.position.set(0, -0.36, 0.05); break
      case 'apple': g.add(this.m(tint(place(lumpy(0.05, 1, 0.1, 2, 1), 0, 0, 0), '#c4523f', 0.1, 1))); g.position.set(0, -0.4, 0.05); break
      case 'basket': g.add(this.m(merge([tint(place(cyl(0.14, 0.11, 0.13, 10), 0, 0, 0), '#b99458', 0.15), tint(place(lumpy(0.07, 1, 0.1, 3, 1), -0.03, 0.08, 0), '#d9a35f', 0.1), tint(place(lumpy(0.06, 1, 0.1, 5, 1), 0.05, 0.08, 0.02), '#c4523f', 0.1)]))); g.position.set(0, -0.42, 0.05); break
      case 'bread': g.add(this.m(tint(place(lumpy(0.07, 1, 0.1, 2, 0.8), 0, 0, 0, 0, 0, 0, [1.6, 0.8, 0.9]), '#c88a45', 0.1, 1))); g.position.set(0, -0.4, 0.06); break
      default: return
    }
    hand.add(g)
    this.hold = g
  }

  /** She is talking to them: they turn to her and gesture; afterwards they go back to work. */
  speakWith(on: boolean) { this.talking = on }

  update(dt: number, clock: Clock, heroine: Vector3) {
    const sp = this.spec
    const dx = heroine.x - this.pos.x, dz = heroine.z - this.pos.z
    const near = Math.hypot(dx, dz)

    // strolling neighbours walk their route, with pauses; everyone else keeps still on the spot
    if (sp.role === 'stroll' && this.route.length > 1) {
      this.walking = false
      if (!this.talking && this.pause > 0) this.pause -= dt
      else if (!this.talking) {
        const t = this.route[this.routeIdx]
        const ex = t.x - this.pos.x, ez = t.z - this.pos.z
        const d = Math.hypot(ex, ez)
        if (d < 0.35 || this.stuck > 4) { this.routeIdx = (this.routeIdx + 1) % this.route.length; this.pause = 3 + Math.random() * 6; this.stuck = 0 }
        else {
          this.walking = true
          this.baseYaw = dampAngle(this.baseYaw, Math.atan2(ex, ez), 5, dt)
          const p = { x: this.pos.x + Math.sin(this.baseYaw) * 0.8 * dt, z: this.pos.z + Math.cos(this.baseYaw) * 0.8 * dt }
          const b = { x: p.x, z: p.z }
          this.world.collision.resolve(p, 0.3)
          if (Math.hypot(p.x - b.x, p.z - b.z) > 0.003) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt)
          this.pos.x = p.x; this.pos.z = p.z
          this.onMove(p.x, p.z)
        }
      }
    }
    this.pos.y = heightAt(this.pos.x, this.pos.z)

    // body turns toward her when she talks to them; the head looks when she is near
    const wantYaw = this.talking ? Math.atan2(dx, dz) : this.baseYaw
    this.yaw = dampAngle(this.yaw, wantYaw, this.talking ? 4 : 3, dt)
    const rel = angleDelta(this.yaw, Math.atan2(dx, dz))
    const lookAt = near < 6.5 && Math.abs(rel) < 2.1
    this.lookYaw = damp(this.lookYaw, lookAt ? clamp(rel, -1.0, 1.0) : 0, 4, dt)
    this.lookPitch = damp(this.lookPitch, lookAt ? clamp((heroine.y + 0.8 - (this.pos.y + 1.1)) / Math.max(1, near), -0.3, 0.3) : 0, 3, dt)

    this.nextBlink -= dt
    if (this.nextBlink < 0) { this.blink = 0.12; this.nextBlink = 2 + Math.random() * 4 }
    this.blink = Math.max(0, this.blink - dt)

    if (!(clock.stepNow || clock.cadence === 'smooth')) return
    const t = clock.stepped + this.phase
    this.group.position.copy(this.pos)
    this.group.rotation.y = this.yaw
    const [la, ra] = this.arms
    let bob = 0, lean = 0
    // default hang
    la.rotation.set(0, 0, -0.1); ra.rotation.set(0, 0, 0.1)
    this.head.rotation.set(this.lookPitch + Math.sin(t * 0.7) * 0.03, this.lookYaw + Math.sin(t * 0.4) * 0.05, 0)
    const talk = this.talking ? 1 : 0
    switch (sp.role) {
      case 'knead': {
        // pressing and folding dough: both hands forward, rocking with the stroke
        const k = Math.sin(t * 3.1)
        const w = talk ? 0.0 : 1
        la.rotation.x = -0.95 * w + k * 0.35 * w; ra.rotation.x = -0.95 * w - k * 0.35 * w
        la.rotation.z = -0.25; ra.rotation.z = 0.25
        lean = (0.1 + k * 0.05) * w
        bob = Math.abs(k) * 0.01 * w
        break
      }
      case 'arrange': {
        // reaching to a bucket, setting a stem, stepping back to look: slow, in a cycle of about eight seconds
        const c = (t % 8) / 8
        const reach = c < 0.35 ? Math.sin((c / 0.35) * Math.PI) : 0
        const back = c > 0.55 && c < 0.85 ? Math.sin(((c - 0.55) / 0.3) * Math.PI) : 0
        ra.rotation.x = -0.4 - reach * 0.9; ra.rotation.z = 0.2
        la.rotation.x = -0.25 - reach * 0.3
        lean = reach * 0.22
        this.head.rotation.x += reach * 0.2 - back * 0.1
        this.head.rotation.y += back * 0.35
        break
      }
      case 'sort': {
        // lifting an apple, turning it over, putting it down
        const c = (t % 5) / 5
        const up = Math.sin(clamp(c * 1.6) * Math.PI)
        ra.rotation.x = -0.3 - up * 0.9; ra.rotation.z = 0.15
        la.rotation.x = -0.35 + Math.sin(t * 0.9) * 0.1
        lean = up * 0.12
        break
      }
      case 'water': {
        // the can goes from bed to bed with a slow sweep and a long pour
        const c = (t % 9) / 9
        const pour = Math.sin(clamp(c * 1.3) * Math.PI)
        ra.rotation.x = -0.8 * pour - 0.15; ra.rotation.z = 0.25
        if (this.hold) this.hold.rotation.x = pour * 0.55
        this.group.rotation.y = this.yaw + Math.sin(t * 0.35) * 0.35
        lean = pour * 0.08
        break
      }
      case 'fish': {
        // two hands on the rod, a long wait, an occasional small tug
        la.rotation.set(-1.0, 0, -0.1); ra.rotation.set(-1.15, 0, 0.1)
        const tug = (t % 22) > 21 ? Math.sin(((t % 22) - 21) * Math.PI) : 0
        la.rotation.x -= tug * 0.4; ra.rotation.x -= tug * 0.4
        if (this.hold) this.hold.rotation.x = 1.0 - tug * 0.4 + Math.sin(t * 0.8) * 0.02
        this.head.rotation.x += 0.12
        lean = 0.03 + Math.sin(t * 0.6) * 0.01
        break
      }
      case 'stroll': {
        if (this.walking) {
          const sw = Math.sin(t * 5.5)
          la.rotation.x = sw * 0.5; ra.rotation.x = -sw * 0.5
          bob = Math.abs(sw) * 0.035
          lean = 0.05
        }
        break
      }
      default: break
    }
    if (talk) {
      // a hand rises to make a point, comes down, rises again
      const g = Math.max(0, Math.sin(t * 2.2))
      ra.rotation.x = Math.min(ra.rotation.x, -0.5 - g * 0.6)
      ra.rotation.z = 0.35
      this.head.rotation.x += Math.sin(t * 3.4) * 0.05
    }
    this.body.position.y = bob
    this.body.rotation.x = lean
    const closed = this.blink > 0
    for (const e of this.eyes) e.scale.y = closed ? 0.12 : 1
  }
}

/** A free spot near (x, z): the closest point not inside anything. */
export function freeSpot(world: WorldContext, x: number, z: number, r = 0.4): { x: number; z: number } {
  if (!world.collision.overlaps(x, z, r)) return { x, z }
  for (let ring = 1; ring < 10; ring++) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      const px = x + Math.cos(a) * ring * 0.3, pz = z + Math.sin(a) * ring * 0.3
      if (!world.collision.overlaps(px, pz, r)) return { x: px, z: pz }
    }
  }
  return { x, z }
}

export type { ConeGeometry }
