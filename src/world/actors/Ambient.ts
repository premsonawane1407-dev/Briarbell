import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, MeshStandardMaterial, Object3D,
  PlaneGeometry, PointLight, Points, PointsMaterial, Sprite, SpriteMaterial, Vector3,
} from 'three'
import { clamp, damp, hash2, lerp } from '../../art/noise'
import { cottonPuff, leafCard, sparkle } from '../../art/textures'
import { Globals } from '../../core/Globals'
import type { Clock } from '../../core/Clock'
import { heightAt } from '../heightfield'
import type { Environment } from '../Environment'
import type { WorldContext } from '../WorldContext'

/* ================================================================= weather */
/**
 * Clear or rain, blended slowly: the cloud comes over first, the world darkens and greys, the rain arrives, and afterwards the ground
 * dries far more slowly than the sky clears. Everything that cares (light, wetness, wind, rain sound) reads from here.
 */
export class Weather {
  target = 0
  /** 0 clear … 1 raining. */
  amount = 0
  wet = 0
  wind = 0.4
  constructor(private env: Environment) {}
  setRain(on: boolean) { this.target = on ? 1 : 0 }
  get raining() { return this.amount > 0.08 }
  update(dt: number, elapsed: number) {
    this.amount = damp(this.amount, this.target, 0.35, dt)
    this.wet = damp(this.wet, this.amount > this.wet ? this.amount : 0, this.target > 0 ? 0.5 : 0.05, dt)
    Globals.wet.value = this.wet
    this.env.dayNight.overcast = this.amount
    const gust = 0.5 + 0.5 * Math.sin(elapsed * 0.13) * Math.sin(elapsed * 0.37 + 1)
    this.wind = 0.28 + gust * 0.34 + this.amount * 0.3
    Globals.windStrength.value = this.wind
  }
}

const stepping = (c: Clock) => c.stepNow || c.cadence === 'smooth'

/* ============================================================ chimney smoke */
/**
 * Cotton wool, the way animators fake smoke: puffs that swell, drift with the wind and thin out. Only chimneys near her are animated
 * (the rest are too far to read), and in the evening more of them are lit.
 */
export class ChimneySmoke {
  private smokes: { at: Vector3; puffs: { s: Sprite; age: number; speed: number; seed: number }[]; lit: number; id: number }[] = []
  private group = new Group()
  private tex = cottonPuff()
  constructor(world: WorldContext, chimneys: Vector3[], perChimney = 7) {
    chimneys.forEach((c, id) => {
      const puffs = []
      for (let i = 0; i < perChimney; i++) {
        const m = new SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, opacity: 0, color: '#f6efe4' })
        const s = new Sprite(m)
        s.visible = false
        this.group.add(s)
        puffs.push({ s, age: i / perChimney, speed: 0.1 + hash2(id, i) * 0.05, seed: hash2(i, id) * 10 })
      }
      this.smokes.push({ at: c.clone(), puffs, lit: hash2(id, 4) < 0.7 ? 1 : 0, id })
    })
    world.add(this.group)
  }
  update(dt: number, clock: Clock, heroine: Vector3, night: number, rain: number) {
    const step = stepping(clock)
    const wind = Globals.windStrength.value
    const tint = new Color('#f6efe4').lerp(new Color('#aeb5c8'), night * 0.6 + rain * 0.4)
    for (const sm of this.smokes) {
      const near = Math.hypot(sm.at.x - heroine.x, sm.at.z - heroine.z) < 55
      for (const p of sm.puffs) {
        if (!near || !sm.lit) { if (p.s.visible) p.s.visible = false; continue }
        p.age += dt * p.speed
        if (p.age > 1) { p.age -= 1; p.seed = Math.random() * 10 }
        if (!step) continue
        const a = p.age
        const mat = p.s.material as SpriteMaterial
        p.s.visible = true
        p.s.position.set(sm.at.x + (a * a * 3.2 + Math.sin(a * 5 + p.seed) * 0.12) * (0.4 + wind), sm.at.y + 0.2 + a * 3.8, sm.at.z + Math.cos(a * 4 + p.seed) * 0.12 * a)
        p.s.scale.setScalar(0.3 + a * 1.5 + Math.floor(a * 6) * 0.03)
        mat.opacity = Math.sin(clamp(a * 1.05) * Math.PI) * 0.62
        mat.rotation = Math.floor(a * 8 + p.seed) * 0.6
        mat.color.copy(tint)
      }
    }
  }
}

/* =============================================================== petals/leaves */
/** A few petals and leaves always drifting through the air around her, moved in small steps like things held on wires. */
export class Drift {
  private mesh: InstancedMesh
  private n: number
  private d: { x: number; y: number; z: number; s: number; ph: number; fall: number; sp: number }[] = []
  private tmp = new Object3D()
  private R = 15
  constructor(world: WorldContext, count: number) {
    this.n = Math.max(12, Math.round(count))
    const geo = new PlaneGeometry(0.15, 0.15)
    const mat = new MeshStandardMaterial({ map: leafCard('#ffffff', '#f4efe6', 'petal'), alphaTest: 0.35, side: DoubleSide, roughness: 1 })
    this.mesh = new InstancedMesh(geo, mat, this.n)
    const palette = ['#f2c9cf', '#f6e3b0', '#f8f1e2', '#e8a9a0', '#c9b25a', '#b4883d', '#9ea560']
    const col = new Color()
    for (let i = 0; i < this.n; i++) {
      this.mesh.setColorAt(i, col.set(palette[i % palette.length]))
      this.d.push({ x: (Math.random() - 0.5) * this.R * 2, y: Math.random() * 7, z: (Math.random() - 0.5) * this.R * 2, s: 0.8 + Math.random() * 0.9, ph: Math.random() * 10, fall: 0.22 + Math.random() * 0.3, sp: 0.6 + Math.random() })
    }
    this.mesh.frustumCulled = false
    this.mesh.castShadow = false
    world.add(this.mesh)
  }
  update(dt: number, clock: Clock, center: Vector3, rain: number) {
    const visible = rain < 0.5
    this.mesh.visible = visible
    if (!visible) return
    const wind = Globals.windStrength.value
    for (const p of this.d) {
      p.y -= p.fall * dt
      p.x += (0.25 + wind * 0.7) * dt
      p.z += Math.sin(p.ph * 0.3 + clock.elapsed * 0.2) * 0.15 * dt
      // out of the volume (or on the ground): start again somewhere up wind of her
      const ground = heightAt(center.x + p.x, center.z + p.z)
      if (p.x > this.R) p.x -= this.R * 2
      if (p.x < -this.R) p.x += this.R * 2
      if (p.z > this.R) p.z -= this.R * 2
      if (p.z < -this.R) p.z += this.R * 2
      if (center.y + p.y < ground + 0.03) p.y = 4 + Math.random() * 4
    }
    if (!stepping(clock)) return
    const t = clock.stepped
    for (let i = 0; i < this.n; i++) {
      const p = this.d[i]
      const wx = center.x + p.x, wz = center.z + p.z
      const y = Math.max(heightAt(wx, wz) + 0.03, center.y + p.y)
      this.tmp.position.set(wx + Math.sin(t * p.sp + p.ph) * 0.35, y, wz + Math.cos(t * p.sp * 0.8 + p.ph) * 0.3)
      this.tmp.rotation.set(Math.sin(t * 1.7 + p.ph) * 1.1 + 1.0, t * p.sp * 0.8 + p.ph, Math.cos(t * 1.3 + p.ph) * 0.8)
      this.tmp.scale.setScalar(p.s)
      this.tmp.updateMatrix()
      this.mesh.setMatrixAt(i, this.tmp.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

/* ======================================================================= rain */
/** Thin streaks of paper falling in a box that follows her, stepped so the rain jumps from frame to frame like an animator’s. */
export class Rain {
  private mesh: InstancedMesh
  private n: number
  private p: { x: number; y: number; z: number; v: number }[] = []
  private tmp = new Object3D()
  private R = 11
  private H = 11
  constructor(world: WorldContext, count: number) {
    this.n = Math.round(count)
    const geo = new BoxGeometry(0.014, 0.6, 0.014)
    const mat = new MeshStandardMaterial({ color: '#e9f1f4', transparent: true, opacity: 0.5, roughness: 1, emissive: '#cfdde2', emissiveIntensity: 0.5, depthWrite: false })
    this.mesh = new InstancedMesh(geo, mat, this.n)
    for (let i = 0; i < this.n; i++) this.p.push({ x: (Math.random() - 0.5) * this.R * 2, y: Math.random() * this.H, z: (Math.random() - 0.5) * this.R * 2, v: 12 + Math.random() * 5 })
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    world.add(this.mesh)
  }
  update(dt: number, clock: Clock, center: Vector3, amount: number) {
    const shown = Math.floor(this.n * clamp(amount * 1.3))
    this.mesh.visible = shown > 0
    this.mesh.count = shown
    if (!shown) return
    const wind = Globals.windStrength.value
    for (let i = 0; i < shown; i++) {
      const q = this.p[i]
      q.y -= q.v * dt
      q.x += wind * 1.5 * dt
      if (q.y < 0) { q.y += this.H; q.x = (Math.random() - 0.5) * this.R * 2; q.z = (Math.random() - 0.5) * this.R * 2 }
    }
    if (!stepping(clock)) return
    const lean = 0.07 + Globals.windStrength.value * 0.12
    for (let i = 0; i < shown; i++) {
      const q = this.p[i]
      const wx = center.x + q.x, wz = center.z + q.z
      this.tmp.position.set(wx, Math.max(heightAt(wx, wz), center.y - 1) + q.y, wz)
      this.tmp.rotation.set(0, 0, -lean)
      this.tmp.updateMatrix()
      this.mesh.setMatrixAt(i, this.tmp.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

/* ================================================================ fireflies */
/** Warm specks that rise out of the grass after dark. They live in a repeating grid, so wherever she walks there are some. */
export class Fireflies {
  private pts: Points
  private n: number
  private pos: Float32Array
  private col: Float32Array
  private seeds: { ox: number; oz: number; oy: number; ph: number }[] = []
  private cell = 26
  constructor(world: WorldContext, count: number, private blocked: (x: number, z: number) => boolean) {
    this.n = Math.round(count)
    this.pos = new Float32Array(this.n * 3)
    this.col = new Float32Array(this.n * 3)
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(this.pos, 3))
    g.setAttribute('color', new BufferAttribute(this.col, 3))
    const m = new PointsMaterial({ map: sparkle(), size: 0.34, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: true })
    this.pts = new Points(g, m)
    this.pts.frustumCulled = false
    this.pts.visible = false
    for (let i = 0; i < this.n; i++) this.seeds.push({ ox: hash2(i, 1) * this.cell, oz: hash2(i, 2) * this.cell, oy: 0.4 + hash2(i, 3) * 1.6, ph: hash2(i, 5) * 20 })
    world.add(this.pts)
  }
  update(clock: Clock, center: Vector3, night: number, rain: number) {
    const k = clamp((night - 0.35) / 0.4) * (1 - rain)
    this.pts.visible = k > 0.01
    if (!this.pts.visible || !stepping(clock)) return
    const t = clock.stepped
    const C = this.cell
    for (let i = 0; i < this.n; i++) {
      const s = this.seeds[i]
      // the cell this one lives in nearest to her, so the field follows her without any popping near her
      const cx = Math.round((center.x - s.ox) / C) * C + s.ox, cz = Math.round((center.z - s.oz) / C) * C + s.oz
      const x = cx + Math.sin(t * 0.5 + s.ph) * 1.4 + Math.sin(t * 1.3 + s.ph * 2) * 0.3
      const z = cz + Math.cos(t * 0.4 + s.ph) * 1.4 + Math.cos(t * 1.1 + s.ph * 3) * 0.3
      const y = heightAt(x, z) + s.oy + Math.sin(t * 0.9 + s.ph) * 0.35
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z
      const d = Math.hypot(x - center.x, z - center.z)
      const fade = clamp((C * 0.5 - d) / 6) * (this.blocked(x, z) ? 0 : 1)
      const blink = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.4 + s.ph * 4))
      const v = fade * blink * k
      this.col[i * 3] = 1.0 * v; this.col[i * 3 + 1] = 0.86 * v; this.col[i * 3 + 2] = 0.45 * v
    }
    ;(this.pts.geometry.attributes.position as BufferAttribute).needsUpdate = true
    ;(this.pts.geometry.attributes.color as BufferAttribute).needsUpdate = true
  }
}

/* ================================================================= lamp light */
/** Lamp halos (a paper-glow card on every lantern) and a few real lights that hop between the lamps nearest to her. */
export class LampLight {
  private halos: Sprite[] = []
  private lights: PointLight[] = []
  private glow: PointLight
  private lamps: Vector3[]
  constructor(world: WorldContext, lamps: Vector3[], lightCount = 3) {
    this.lamps = lamps
    const map = sparkle()
    for (const l of lamps) {
      const s = new Sprite(new SpriteMaterial({ map, color: '#ffd28a', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, fog: false }))
      s.scale.setScalar(1.3)
      s.position.copy(l)
      this.halos.push(s)
      world.add(s)
    }
    // a faint warm glow that goes with her after dark, as if she carried a small lantern
    this.glow = new PointLight('#ffcf94', 0, 7, 2)
    world.add(this.glow)
    for (let i = 0; i < lightCount; i++) {
      const pl = new PointLight('#ffb865', 0, 11, 2)
      pl.castShadow = false
      this.lights.push(pl)
      world.add(pl)
    }
  }
  update(dt: number, clock: Clock, heroine: Vector3, night: number, camera: Vector3) {
    const on = clamp((night - 0.25) / 0.45)
    for (const h of this.halos) {
      const m = h.material as SpriteMaterial
      // a halo that would swallow the screen when the camera passes close to a lantern fades away instead
      const near = clamp((h.position.distanceTo(camera) - 1.5) / 3)
      m.opacity = on * 0.8 * near
      h.visible = on > 0.01 && near > 0.01
      if (stepping(clock)) h.scale.setScalar(1.3 + Math.sin(clock.stepped * 3 + h.position.x) * 0.05)
    }
    this.glow.position.set(heroine.x, heroine.y + 1.3, heroine.z)
    this.glow.intensity = lerp(this.glow.intensity, on * 2.4, 1 - Math.exp(-4 * dt))
    const order = this.lamps.map((p, i) => ({ i, d: Math.hypot(p.x - heroine.x, p.z - heroine.z) })).sort((a, b) => a.d - b.d)
    this.lights.forEach((l, k) => {
      const t = this.lamps[order[k]?.i ?? 0]
      l.position.set(t.x, t.y - 0.3, t.z)
      const flicker = 1 + Math.sin(clock.stepped * 9 + k * 3) * 0.04
      l.intensity = lerp(l.intensity, on * 9 * flicker, 1 - Math.exp(-6 * dt))
    })
  }
}
