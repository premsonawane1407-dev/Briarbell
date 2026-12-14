import {
  BufferGeometry, ConeGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3,
} from 'three'
import { ball, cyl, lumpy, merge, place, tint } from '../../art/geometry'
import { makeRng, between, pick } from '../../art/rng'
import { clamp, damp, dampAngle, lerp } from '../../art/noise'
import { Mat, patchHandmade } from '../../art/materials'
import { butterflyWing } from '../../art/textures'
import type { Clock } from '../../core/Clock'
import { RIVER_CURVE } from '../../config/worldConfig'
import { heightAt } from '../heightfield'
import type { WorldContext } from '../WorldContext'

const felt = (g: BufferGeometry, color: string, mottle = 0.12, seed = 1) => tint(g, color, mottle, seed)
const mesh = (g: BufferGeometry, mat = Mat.vertex(0.95)) => { const m = new Mesh(g, mat); m.castShadow = true; m.receiveShadow = false; return m }

/* ====================================================================== cat */
export type CatState = 'sleep' | 'sit' | 'walk' | 'groom' | 'pet' | 'stretch'

/**
 * The garden cat, felted from lumps of wool. It lives its own small days: sleeping where the sun is, walking to the next good spot,
 * washing a paw. It will wander out to the square, but only once the garden gate has been opened for it.
 */
export class Cat {
  readonly group = new Group()
  readonly pos = new Vector3()
  state: CatState = 'sit'
  heading = 0
  private timer = 3
  private target: Vector3 | null = null
  private head = new Group()
  private tail: Group[] = []
  private legs: Group[] = []
  private body = new Group()
  private eyes: Mesh[] = []
  private ears: Group[] = []
  private pitch = 0
  private lower = 0
  private curl = 0
  private headDown = 0
  private stuck = 0
  private purr = 0
  /** Updated each frame so the interaction follows the cat. */
  onMove: (x: number, z: number) => void = () => {}

  constructor(private world: WorldContext, home: Vector3, private garden: Vector3[], private away: Vector3[], private gateOpen: () => boolean) {
    const fur = '#cf8a48', dark = '#9a5a2a', cream = '#f3e7d0'
    const b = new Group()
    this.body = b
    const trunk = merge([
      felt(place(lumpy(0.19, 2, 0.04, 3, 0.85), 0, 0.27, 0, 0, 0, 0, [0.92, 1, 1.55]), fur, 0.1, 2),
      felt(place(lumpy(0.13, 1, 0.05, 4, 0.9), 0, 0.2, 0.2, 0, 0, 0, [0.9, 0.9, 0.8]), cream, 0.05, 3),
      ...[-0.18, -0.06, 0.06, 0.18].map((z, i) => felt(place(lumpy(0.07, 1, 0.1, i, 0.25), 0, 0.42 - Math.abs(z) * 0.1, z, 0, 0, 0, [1.7, 0.5, 0.55]), dark, 0.08, i)),
    ])
    b.add(mesh(trunk))
    this.group.add(b)
    // legs, hinged at the hips
    for (const [x, z] of [[-0.1, 0.17], [0.1, 0.17], [-0.1, -0.17], [0.1, -0.17]] as const) {
      const leg = new Group()
      leg.position.set(x, 0.24, z)
      leg.add(mesh(merge([felt(place(cyl(0.045, 0.04, 0.2, 7), 0, -0.1, 0), fur, 0.08), felt(place(lumpy(0.055, 1, 0.1, 2, 0.6), 0, -0.2, 0.025), cream, 0.05)])))
      b.add(leg)
      this.legs.push(leg)
    }
    // head with ears, eyes and nose
    this.head.position.set(0, 0.4, 0.3)
    this.head.add(mesh(merge([felt(place(lumpy(0.135, 2, 0.04, 5, 0.9), 0, 0, 0, 0, 0, 0, [1.05, 1, 0.95]), fur, 0.1, 5), felt(place(lumpy(0.06, 1, 0.06, 6, 0.8), 0, -0.04, 0.11), cream, 0.04, 6), tint(place(ball(0.02, 5, 4), 0, -0.01, 0.15), '#d98a8a', 0)])))
    for (const s of [-1, 1]) {
      const ear = new Group()
      ear.position.set(s * 0.085, 0.11, -0.01)
      ear.rotation.z = -s * 0.25
      ear.add(mesh(merge([felt(new ConeGeometry(0.055, 0.13, 4).translate(0, 0.06, 0), fur, 0.05, 7), tint(new ConeGeometry(0.03, 0.08, 4).translate(0, 0.04, 0.02), '#d9a39a', 0)])))
      this.head.add(ear)
      this.ears.push(ear)
      const eye = mesh(tint(ball(0.02, 6, 5), '#2a2420', 0))
      eye.position.set(s * 0.055, 0.02, 0.115)
      this.head.add(eye)
      this.eyes.push(eye)
    }
    b.add(this.head)
    // tail: a chain of small lumps, each swung a little from the last
    let parent: Group = b
    for (let i = 0; i < 7; i++) {
      const seg = new Group()
      seg.position.set(0, i === 0 ? 0.3 : 0.0, i === 0 ? -0.27 : -0.075)
      seg.add(mesh(felt(place(lumpy(0.042 - i * 0.002, 1, 0.08, i, 1.0), 0, 0, -0.035, 0, 0, 0, [1, 1, 1.5]), i > 4 ? dark : fur, 0.08, i)))
      parent.add(seg)
      this.tail.push(seg)
      parent = seg
    }
    this.pos.copy(home)
    this.group.position.copy(home)
    world.add(this.group)
  }

  /** She is stroking the cat: it stays, settles and purrs. */
  petted(seconds = 5) { this.state = 'pet'; this.timer = seconds; this.target = null; this.purr = seconds }
  get isPurring() { return this.state === 'pet' }

  update(dt: number, clock: Clock, heroine: Vector3) {
    this.timer -= dt
    const near = Math.hypot(heroine.x - this.pos.x, heroine.z - this.pos.z)
    if (this.state === 'walk' && this.target) {
      const dx = this.target.x - this.pos.x, dz = this.target.z - this.pos.z
      const d = Math.hypot(dx, dz)
      if (d < 0.25 || this.stuck > 3) { this.state = Math.random() < 0.55 ? 'sit' : 'sleep'; this.timer = 8 + Math.random() * 18; this.target = null; this.stuck = 0 }
      else {
        const want = Math.atan2(dx, dz)
        this.heading = dampAngle(this.heading, want, 7, dt)
        const sp = 0.85 + (near < 2 ? 0.3 : 0)
        const p = { x: this.pos.x + Math.sin(this.heading) * sp * dt, z: this.pos.z + Math.cos(this.heading) * sp * dt }
        const before = { x: p.x, z: p.z }
        this.world.collision.resolve(p, 0.2)
        if (Math.hypot(p.x - before.x, p.z - before.z) > 0.002) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt)
        this.pos.x = p.x; this.pos.z = p.z
      }
    } else if (this.timer <= 0 && this.state !== 'pet') {
      // what next: another place, a wash, a stretch, or back to sleep
      const r = Math.random()
      if (this.state === 'sleep' && r < 0.4) { this.state = 'stretch'; this.timer = 2.4 }
      else if (this.state === 'sit' && r < 0.4) { this.state = 'groom'; this.timer = 4 + Math.random() * 3 }
      else {
        const roam = this.gateOpen() && Math.random() < 0.35
        const list = roam ? this.away : this.garden
        this.target = pick(Math.random as () => number, list).clone()
        this.state = 'walk'
        this.timer = 40
      }
    } else if (this.state === 'pet' && this.timer <= 0) { this.state = 'sit'; this.timer = 6 }
    else if ((this.state === 'groom' || this.state === 'stretch') && this.timer <= 0) { this.state = 'sit'; this.timer = 4 + Math.random() * 8 }

    this.pos.y = heightAt(this.pos.x, this.pos.z)
    this.onMove(this.pos.x, this.pos.z)

    // blend toward the pose of the state
    const st = this.state
    const wantLower = st === 'sleep' ? 0.12 : st === 'pet' ? 0.04 : 0
    const wantCurl = st === 'sleep' ? 1 : 0
    const wantPitch = st === 'sit' || st === 'groom' || st === 'pet' ? 0.55 : st === 'stretch' ? -0.35 : 0
    const wantHead = st === 'sleep' ? 1 : st === 'groom' ? 0.8 : st === 'stretch' ? 0.6 : 0
    this.lower = damp(this.lower, wantLower, 5, dt)
    this.curl = damp(this.curl, wantCurl, 3, dt)
    this.pitch = damp(this.pitch, wantPitch, 5, dt)
    this.headDown = damp(this.headDown, wantHead, 4, dt)

    if (!(clock.stepNow || clock.cadence === 'smooth')) return
    const t = clock.stepped
    const walk = st === 'walk'
    const sleeping = st === 'sleep' || st === 'pet'
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z)
    this.group.rotation.y = this.heading
    // body: breathes, rises on its toes when stretching, sinks when asleep
    const breath = Math.sin(t * 2.2) * 0.012 * (sleeping ? 1.8 : 1)
    this.body.position.y = -this.lower + breath + (walk ? Math.abs(Math.sin(t * 7)) * 0.012 : 0)
    this.body.rotation.x = -this.pitch * 0.6
    this.body.scale.set(1, 1 - this.curl * 0.25, 1 - this.curl * 0.3)
    // legs
    const lp = t * 7
    this.legs.forEach((leg, i) => {
      const swing = walk ? Math.sin(lp + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.55 : 0
      const sit = st === 'sit' || st === 'groom' || st === 'pet'
      leg.rotation.x = swing + (sit && i > 1 ? -1.3 * this.pitch : 0) + (st === 'stretch' && i < 2 ? -0.9 : 0)
      leg.scale.y = sleeping ? 0.5 : 1
    })
    // head: turns to look, dips to wash, tucks in to sleep
    const look = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 1.9) * 0.2
    this.head.position.set(0, 0.4 - this.headDown * 0.12 - this.lower * 0.1, 0.3 - this.curl * 0.1)
    this.head.rotation.set(this.headDown * 0.5 + (st === 'groom' ? Math.sin(t * 9) * 0.12 : 0), walk ? 0 : (sleeping ? 0.5 : look * 0.7), sleeping ? 0.3 : 0)
    for (const e of this.eyes) e.scale.y = sleeping || (Math.sin(t * 1.3) > 0.97) ? 0.15 : 1
    this.ears.forEach((e, i) => { e.rotation.x = Math.sin(t * 0.9 + i * 2.1) > 0.94 ? -0.4 : 0 })
    // tail: lazy S-curve; curled round the body when asleep; high when walking
    this.tail.forEach((seg, i) => {
      const sway = Math.sin(t * (walk ? 3 : 1.6) - i * 0.6) * (0.14 + i * 0.015) * (sleeping ? 0.3 : 1)
      seg.rotation.y = sway + this.curl * (i === 0 ? 1.1 : 0.34)
      seg.rotation.x = i === 0 ? (walk ? 0.95 : -0.15 + this.pitch * 0.1) : (walk ? -0.12 : 0.05)
    })
    if (this.purr > 0) this.purr -= dt
  }
}

/* ===================================================================== birds */
interface BirdKind { back: string; belly: string; head: string; beak: string }
const KINDS: Record<string, BirdKind> = {
  robin: { back: '#7a5a3e', belly: '#e07a45', head: '#7a5a3e', beak: '#3b3631' },
  sparrow: { back: '#8c7358', belly: '#d9ccb2', head: '#b29a78', beak: '#7a6652' },
  bluetit: { back: '#6f8aa8', belly: '#e6d27a', head: '#f1ead2', beak: '#3b3631' },
  wren: { back: '#9a7a54', belly: '#c9b18a', head: '#9a7a54', beak: '#5a4a3a' },
}

class Bird {
  readonly group = new Group()
  private wings: Group[] = []
  state: 'perch' | 'fly' = 'perch'
  at = new Vector3()
  from = new Vector3()
  to = new Vector3()
  t = 0
  dur = 1
  timer = 3
  face = 0
  private bodyG = new Group()
  hop = 0
  constructor(readonly kind: string, scale: number) {
    const k = KINDS[kind]
    const body = merge([
      felt(place(lumpy(0.07, 2, 0.05, 2, 0.85), 0, 0.08, 0, 0, 0, 0, [0.85, 0.95, 1.3]), k.back, 0.08, 1),
      felt(place(lumpy(0.052, 1, 0.05, 4, 0.9), 0, 0.055, 0.03, 0, 0, 0, [0.9, 0.9, 1.1]), k.belly, 0.06, 2),
      felt(place(lumpy(0.047, 1, 0.04, 3, 1), 0, 0.15, 0.075), k.head, 0.06, 3),
      tint(place(new ConeGeometry(0.014, 0.045, 5).rotateX(Math.PI / 2), 0, 0.145, 0.125), k.beak, 0),
      tint(place(ball(0.009, 4, 3), 0.028, 0.162, 0.1), '#201a16', 0), tint(place(ball(0.009, 4, 3), -0.028, 0.162, 0.1), '#201a16', 0),
      felt(place(new PlaneGeometry(0.06, 0.15).rotateX(-Math.PI / 2 + 0.2), 0, 0.085, -0.14), k.back, 0.1, 5),
    ])
    this.bodyG.add(mesh(body))
    this.group.add(this.bodyG)
    const wingGeo = merge([felt(place(new PlaneGeometry(0.17, 0.08, 1, 1).translate(0.085, 0, 0), 0, 0, 0, -Math.PI / 2, 0, 0), k.back, 0.12, 6)])
    for (const s of [-1, 1]) {
      const w = new Group()
      w.position.set(s * 0.04, 0.1, 0.0)
      const wm = mesh(wingGeo, Mat.vertex(0.95))
      ;(wm.material as MeshStandardMaterial).side = DoubleSide
      wm.scale.x = s
      w.add(wm)
      this.group.add(w)
      this.wings.push(w)
    }
    this.group.scale.setScalar(scale)
  }
  pose(t: number) {
    const flying = this.state === 'fly'
    const flap = flying ? Math.sin(t * 40) * 0.9 : -0.12 + Math.sin(t * 0.5) * 0.01
    this.wings[0].rotation.z = flap * -1 + (flying ? 0 : -0.55)
    this.wings[1].rotation.z = flap + (flying ? 0 : 0.55)
    this.bodyG.rotation.x = flying ? -0.25 : this.hop * -0.4
    this.bodyG.position.y = this.hop * 0.03
  }
}

export class Birds {
  private birds: Bird[] = []
  private rng = makeRng(88)
  /** Called when a bird first lands close to the heroine, for the journal. */
  onSeen: (kind: string, at: Vector3) => void = () => {}
  readonly group = new Group()

  constructor(world: WorldContext, private perches: Vector3[], count = 8) {
    const kinds = ['robin', 'robin', 'sparrow', 'sparrow', 'sparrow', 'bluetit', 'wren', 'sparrow']
    for (let i = 0; i < count; i++) {
      const b = new Bird(kinds[i % kinds.length], 1.6)
      b.at.copy(perches[(i * 5 + 1) % perches.length])
      b.from.copy(b.at)
      b.group.position.copy(b.at)
      b.timer = between(this.rng, 2, 12)
      this.birds.push(b)
      this.group.add(b.group)
    }
    world.add(this.group)
  }

  /** The nearest perched bird to a point (for "watch the robin"). */
  nearest(p: Vector3, kind?: string) {
    let best: Bird | null = null, bd = Infinity
    for (const b of this.birds) {
      if (kind && b.kind !== kind) continue
      const d = Math.hypot(b.group.position.x - p.x, b.group.position.z - p.z)
      if (d < bd) { bd = d; best = b }
    }
    return best ? { pos: best.group.position, kind: best.kind, dist: bd } : null
  }

  update(dt: number, clock: Clock, heroine: Vector3, run: boolean) {
    for (const b of this.birds) {
      const hd = Math.hypot(b.group.position.x - heroine.x, b.group.position.z - heroine.z)
      if (b.state === 'perch') {
        b.timer -= dt
        // startled by a runner, or by a walker who comes very near
        if (b.timer <= 0 || (run && hd < 3.2) || hd < 1.3) this.takeOff(b, heroine, hd < 4)
        else if (hd < 5.5 && hd > 1.5) this.onSeen(b.kind, b.group.position)
      } else {
        b.t += dt / b.dur
        const u = clamp(b.t)
        const e = u * u * (3 - 2 * u)
        b.group.position.lerpVectors(b.from, b.to, e)
        b.group.position.y += Math.sin(u * Math.PI) * 1.3
        b.face = Math.atan2(b.to.x - b.from.x, b.to.z - b.from.z)
        if (u >= 1) { b.state = 'perch'; b.at.copy(b.to); b.timer = between(this.rng, 6, 22); b.hop = 1 }
      }
    }
    if (!(clock.stepNow || clock.cadence === 'smooth')) return
    for (const b of this.birds) {
      b.hop = Math.max(0, b.hop - 0.4)
      if (b.state === 'perch') {
        // a bird on a perch turns its head about: the whole small body quarters this way and that
        b.group.rotation.y = lerp(b.group.rotation.y, b.face + Math.sin(clock.stepped * 0.6 + b.at.x) * 0.9, 0.5)
        b.group.position.copy(b.at)
      } else b.group.rotation.y = b.face
      b.pose(clock.stepped + b.at.x)
    }
  }

  private takeOff(b: Bird, heroine: Vector3, scared: boolean) {
    // another perch: not the same one, and (when startled) away from her
    let best: Vector3 | null = null
    for (let tries = 0; tries < 12; tries++) {
      const p = this.perches[Math.floor(this.rng() * this.perches.length)]
      if (p.distanceTo(b.at) < 2 || p.distanceTo(heroine) > 34) continue
      if (scared && p.distanceTo(heroine) < 5) continue
      best = p
      if (this.birds.every((o) => o === b || o.at.distanceTo(p) > 0.8)) break
    }
    if (!best) { b.timer = 4; return }
    b.state = 'fly'
    b.from.copy(b.group.position)
    b.to.copy(best)
    b.t = 0
    b.dur = Math.max(0.9, b.from.distanceTo(b.to) / 7)
  }
}

/* ================================================================ butterflies */
export class Butterflies {
  private items: { g: Group; wings: Group[]; anchor: Vector3; phase: number; speed: number; r: number; landed: number }[] = []
  readonly group = new Group()
  constructor(world: WorldContext, anchors: Vector3[], per = 2) {
    const rng = makeRng(222)
    const palettes: [string, string, string][] = [['#e9a35a', '#f4d27a', '#4a3a2a'], ['#8fb3d6', '#d7e6f0', '#3a4a5a'], ['#e3a5b0', '#f6dce0', '#5a3a42'], ['#c9d878', '#f1f2c0', '#4a5a2a']]
    for (const a of anchors) for (let k = 0; k < per; k++) {
      const [c1, c2, spot] = pick(rng, palettes)
      const tex = butterflyWing(c1, c2, spot)
      const mat = new MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: DoubleSide, roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.07 })
      patchHandmade(mat, { tone: 0.0, wet: false })
      const g = new Group()
      const wings: Group[] = []
      for (const s of [-1, 1]) {
        const w = new Group()
        const geo = new PlaneGeometry(0.2, 0.16).translate(0.1, 0, 0)
        geo.rotateX(-Math.PI / 2)
        const m = new Mesh(geo, mat)
        m.scale.x = s
        w.add(m)
        g.add(w)
        wings.push(w)
      }
      g.add(mesh(tint(cyl(0.008, 0.008, 0.1, 4).rotateX(Math.PI / 2), '#3a3028', 0)))
      g.scale.setScalar(1.3)
      this.group.add(g)
      this.items.push({ g, wings, anchor: a.clone(), phase: rng() * 10, speed: between(rng, 0.5, 0.9), r: between(rng, 1.2, 3.2), landed: 0 })
    }
    world.add(this.group)
  }
  positions() { return this.items.map((i) => i.g.position) }
  update(clock: Clock) {
    if (!(clock.stepNow || clock.cadence === 'smooth')) return
    const t = clock.stepped
    for (const b of this.items) {
      const p = t * b.speed + b.phase
      const x = b.anchor.x + Math.sin(p * 0.9) * b.r + Math.sin(p * 2.3) * 0.4
      const z = b.anchor.z + Math.cos(p * 0.7) * b.r * 0.8 + Math.cos(p * 1.9) * 0.3
      const y = heightAt(x, z) + 0.8 + Math.sin(p * 1.7) * 0.35 + Math.sin(p * 4.1) * 0.08
      const prev = b.g.position
      const heading = Math.atan2(x - prev.x, z - prev.z)
      b.g.position.set(x, y, z)
      if (Math.hypot(x - prev.x, z - prev.z) > 0.001) b.g.rotation.y = heading
      const flap = Math.sin(t * 34 + b.phase * 3) * 0.95 + 0.35
      b.wings[0].rotation.z = flap
      b.wings[1].rotation.z = -flap
    }
  }
}

/* ======================================================================= ducks */
export class Ducks {
  readonly group = new Group()
  private ducks: { g: Group; s: number; dir: number; speed: number; phase: number; off: number }[] = []
  constructor(world: WorldContext, count = 3, private range: [number, number] = [42, 62]) {
    for (let i = 0; i < count; i++) {
      const g = new Group()
      const mallard = i % 2 === 0
      const body = merge([
        felt(place(lumpy(0.14, 2, 0.04, 3, 0.7), 0, 0.12, 0, 0, 0, 0, [0.85, 0.9, 1.35]), mallard ? '#a89a82' : '#efe3c6', 0.08, 1),
        felt(place(lumpy(0.07, 1, 0.04, 5, 1), 0, 0.27, 0.13), mallard ? '#4f6b4a' : '#f4ead2', 0.06, 2),
        tint(place(new ConeGeometry(0.03, 0.08, 6).rotateX(Math.PI / 2), 0, 0.26, 0.22), '#d9a043', 0),
        tint(place(new ConeGeometry(0.05, 0.14, 4).rotateX(-Math.PI / 2 - 0.3), 0, 0.17, -0.22), mallard ? '#8c7c66' : '#efe3c6', 0.05),
        tint(place(ball(0.012, 4, 3), 0.035, 0.29, 0.17), '#201a16', 0), tint(place(ball(0.012, 4, 3), -0.035, 0.29, 0.17), '#201a16', 0),
      ])
      g.add(mesh(body))
      g.scale.setScalar(1.5)
      this.group.add(g)
      this.ducks.push({ g, s: range[0] + 3 + i * 5, dir: i % 2 ? 1 : -1, speed: 0.22 + i * 0.05, phase: i * 2, off: (i - 1) * 0.55 })
    }
    world.add(this.group)
  }
  positions() { return this.ducks.map((d) => d.g.position) }
  update(dt: number, clock: Clock) {
    for (const d of this.ducks) {
      d.s += d.dir * d.speed * dt
      // swim up and down the river between two points, turning round at each end
      if (d.s > this.range[1]) d.dir = -1
      if (d.s < this.range[0]) d.dir = 1
    }
    if (!(clock.stepNow || clock.cadence === 'smooth')) return
    for (const d of this.ducks) {
      const idx = clamp(Math.floor(d.s), 0, RIVER_CURVE.length - 2)
      const f = d.s - idx
      const a = RIVER_CURVE[idx], b = RIVER_CURVE[idx + 1]
      const x = lerp(a[0], b[0], f), z = lerp(a[1], b[1], f)
      const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1
      const nx = -tz / l, nz = tx / l
      d.g.position.set(x + nx * d.off, -0.07 + Math.sin(clock.stepped * 1.6 + d.phase) * 0.012, z + nz * d.off)
      d.g.rotation.y = Math.atan2(tx * d.dir, tz * d.dir)
      d.g.rotation.z = Math.sin(clock.stepped * 1.6 + d.phase) * 0.03
    }
  }
}

/* ======================================================================== frog */
export class Frog {
  readonly group = new Group()
  private hopping = 0
  private from = new Vector3()
  private to = new Vector3()
  private spots: Vector3[]
  private idx = 0
  private away = 0
  onHop: () => void = () => {}
  constructor(world: WorldContext, spots: Vector3[]) {
    this.spots = spots
    const body = merge([
      felt(place(lumpy(0.07, 2, 0.05, 2, 0.7), 0, 0.05, 0, 0, 0, 0, [1, 0.8, 1.2]), '#7ea04e', 0.1, 1),
      felt(place(lumpy(0.045, 1, 0.05, 3, 0.8), 0, 0.03, 0.04), '#e2e6b8', 0.05, 2),
      felt(place(ball(0.026, 6, 5), 0.04, 0.11, 0.05), '#8aae58', 0.05), felt(place(ball(0.026, 6, 5), -0.04, 0.11, 0.05), '#8aae58', 0.05),
      tint(place(ball(0.012, 4, 3), 0.04, 0.12, 0.07), '#1b1814', 0), tint(place(ball(0.012, 4, 3), -0.04, 0.12, 0.07), '#1b1814', 0),
    ])
    this.group.add(mesh(body))
    this.group.scale.setScalar(1.6)
    // its lily pad
    const pad = new Mesh(new PlaneGeometry(0.1, 0.1), Mat.vertex(0.8))
    pad.visible = false
    this.group.position.copy(spots[0])
    world.add(this.group)
  }
  get pos() { return this.group.position }
  /** She came near: it hops to the next pad. */
  startle() { if (this.hopping > 0 || this.away > 0) return; this.from.copy(this.group.position); this.idx = (this.idx + 1) % this.spots.length; this.to.copy(this.spots[this.idx]); this.hopping = 1; this.onHop() }
  update(dt: number, clock: Clock, heroine: Vector3) {
    if (this.hopping > 0) {
      this.hopping = Math.max(0, this.hopping - dt * 1.4)
      const u = 1 - this.hopping
      this.group.position.lerpVectors(this.from, this.to, u)
      this.group.position.y += Math.sin(u * Math.PI) * 0.35
      this.group.rotation.y = Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z)
      if (this.hopping === 0) this.away = 3
    }
    this.away = Math.max(0, this.away - dt)
    if (Math.hypot(heroine.x - this.group.position.x, heroine.z - this.group.position.z) < 1.4) this.startle()
    if (clock.stepNow || clock.cadence === 'smooth') this.group.scale.y = 1.6 * (1 + Math.sin(clock.stepped * 5) * 0.05)
  }
}

/* ====================================================================== snail */
/** A garden snail, going somewhere at the speed of a snail. */
export class Snail {
  readonly group = new Group()
  private stalks: Group[] = []
  private cx: number
  private cz: number
  private a = Math.random() * 6
  constructor(world: WorldContext, x: number, z: number) {
    this.cx = x; this.cz = z
    const shell = merge([felt(place(lumpy(0.07, 2, 0.06, 4, 0.9), 0, 0.1, -0.02, 0, 0, 0, [0.8, 1, 1]), '#c9936a', 0.15, 3), felt(place(lumpy(0.045, 1, 0.08, 5, 0.9), 0.0, 0.13, -0.02, 0, 0, 0, [0.7, 1, 1]), '#a9724a', 0.12, 4)])
    const body = merge([felt(place(lumpy(0.045, 1, 0.05, 2, 0.8), 0, 0.035, 0.03, 0, 0, 0, [0.7, 0.55, 2.3]), '#e6d8b8', 0.06, 5), felt(place(lumpy(0.03, 1, 0.05, 3, 0.8), 0, 0.06, 0.13), '#e6d8b8', 0.05, 6)])
    this.group.add(this.m(shell), this.m(body))
    for (const s of [-1, 1]) {
      const st = new Group()
      st.position.set(s * 0.018, 0.08, 0.15)
      st.add(this.m(merge([tint(place(cyl(0.005, 0.005, 0.07, 4), 0, 0.035, 0), '#d6c8a8', 0), tint(place(ball(0.01, 4, 3), 0, 0.075, 0), '#2a2420', 0)])))
      this.group.add(st)
      this.stalks.push(st)
    }
    this.group.scale.setScalar(1.7)
    world.add(this.group)
    this.place(0)
  }
  private m(g: BufferGeometry) { const m = new Mesh(g, Mat.vertex(0.8)); m.castShadow = true; return m }
  get pos() { return this.group.position }
  private place(t: number) {
    const r = 0.5
    const a = this.a + t * 0.04
    const x = this.cx + Math.cos(a) * r, z = this.cz + Math.sin(a) * r
    this.group.position.set(x, heightAt(x, z) + 0.03, z)
    this.group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI / 2 * 0
  }
  update(clock: Clock) {
    if (!(clock.stepNow || clock.cadence === 'smooth')) return
    const t = clock.stepped
    this.place(t)
    this.stalks.forEach((s, i) => { s.rotation.x = Math.sin(t * 1.3 + i) * 0.25; s.rotation.z = (i ? -1 : 1) * (0.2 + Math.sin(t * 0.8 + i * 2) * 0.1) })
  }
}
