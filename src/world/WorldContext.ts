import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Object3D, Scene } from 'three'
import { CollisionWorld } from '../core/Collision'
import type { Clock } from '../core/Clock'
import type { QualitySpec } from '../core/Quality'
import type { Terrain } from './Terrain'
import type { Environment } from './Environment'
import { heightAt, isWater } from './heightfield'

/** Something that moves or changes over time. */
export interface Updatable {
  update(dt: number, clock: Clock): void
}

/**
 * What every location, prop and system builds into: the scene, the terrain, the collision world, the list of things that update,
 * and the meshes that can hide the heroine from the camera. One place to register, so adding a bench is one line, not five.
 */
export class WorldContext {
  readonly root = new Group()
  readonly collision = new CollisionWorld()
  readonly updatables: Updatable[] = []
  /** Meshes the camera must not poke through (building bodies, trees). */
  readonly occluders: Mesh[] = []
  terrain!: Terrain
  env!: Environment

  constructor(readonly scene: Scene, readonly quality: QualitySpec) {
    this.root.name = 'world'
    scene.add(this.root)
  }

  add<T extends Object3D>(o: T, opts: { occluder?: boolean } = {}): T {
    this.root.add(o)
    if (opts.occluder) o.traverse((c) => { if ((c as Mesh).isMesh) this.occluders.push(c as Mesh) })
    return o
  }

  update(u: Updatable) { this.updatables.push(u); return u }

  private proxyMat = new MeshBasicMaterial()
  /** An invisible box the camera must not pass through: a cheap stand-in for a whole building. */
  occlude(x: number, y0: number, z: number, w: number, h: number, d: number, rot = 0) {
    const m = new Mesh(new BoxGeometry(w, h, d), this.proxyMat)
    m.position.set(x, y0 + h / 2, z)
    m.rotation.y = rot
    m.updateMatrixWorld(true)
    this.occluders.push(m)
  }
  occludeRound(x: number, z: number, r: number, h: number) {
    const m = new Mesh(new CylinderGeometry(r, r, h, 8), this.proxyMat)
    m.position.set(x, h / 2, z)
    m.updateMatrixWorld(true)
    this.occluders.push(m)
  }

  /** Raised walkways (a bridge): return the deck height at a point, or null if the point is not on one. */
  readonly decks: ((x: number, z: number) => number | null)[] = []

  /** The height she stands at: the ground, or a bridge deck over it. */
  groundY = (x: number, z: number): number => {
    let y = heightAt(x, z)
    for (const d of this.decks) {
      const h = d(x, z)
      if (h !== null && h > y) y = h
    }
    return y
  }

  /** Can she stand here? Water stops her, unless a bridge is over it. */
  walkableAt(x: number, z: number): boolean {
    if (!isWater(x, z)) return true
    for (const d of this.decks) if (d(x, z) !== null) return true
    return false
  }

  /** Is a point in the shade of something solid (the sun's ray from it hits a wall or a tree)? */
  inShade(x: number, y: number, z: number): boolean {
    const d = this.env.dayNight.sunDir
    if (d.y <= 0.02) return true
    const hl = Math.hypot(d.x, d.z)
    if (hl < 1e-3) return false
    const slope = d.y / hl
    for (let s = 0.7; s < 18; s += 0.7) {
      const px = x + (d.x / hl) * s, pz = z + (d.z / hl) * s
      const top = this.collision.topAt(px, pz)
      if (top > 0 && top > y + s * slope) return true
    }
    return false
  }
}
