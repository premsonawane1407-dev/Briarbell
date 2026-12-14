import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Vector3,
} from 'three'
import { merge, place, tint, ensureColor } from '../../art/geometry'
import { makeRng, between, pick } from '../../art/rng'
import { Mat, patchHandmade } from '../../art/materials'
import { WORLD } from '../../config/worldConfig'
import type { Quality } from './types'
import { heightAt } from '../heightfield'
import type { WorldContext } from '../WorldContext'
import { buildFountain } from '../props/Fountain'
import { bench, bicycle, flowerBed, lampPost, marketStall, noticeboard, type BenchInfo, type BoardInfo, type LampInfo, type StallInfo } from '../props/Furniture'
import { plantTrees, type TreePlacement } from '../props/Nature'

export interface SquareInfo {
  fountain: { x: number; z: number }
  benches: BenchInfo[]
  lamps: LampInfo[]
  board: BoardInfo
  stalls: StallInfo[]
  bicycleAt: Vector3
}

/** Flat paving stones, laid in rings round the fountain, each one different, slightly raised and rounded at the edge. */
function cobbles(world: WorldContext, count: number) {
  const rng = makeRng(2024)
  const slab = new CylinderGeometry(1, 0.96, 0.06, 9, 1)
  slab.translate(0, 0.03, 0)
  const geo = ensureColor(slab)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + (Math.sin(i * 12.9) * 0.08)), p.getY(i), p.getZ(i) * (1 + Math.cos(i * 7.3) * 0.08))
  geo.computeVertexNormals()
  const mesh = new InstancedMesh(geo, Mat.pebble(), count)
  const tmp = new Object3D()
  const col = new Color()
  const { x: cx, z: cz, rx, rz } = WORLD.plaza
  const fx = WORLD.fountain.x, fz = WORLD.fountain.z
  let n = 0
  const palette = ['#b8ad98', '#c4b9a2', '#a89f8c', '#bfae94', '#aaa391', '#c9b79a']
  // spacing follows the count, so the whole square is paved at every quality
  const space = Math.sqrt((Math.PI * rx * rz * 0.9) / count) * 1.06
  const rad = space * 0.5
  for (let ring = 2.6; n < count && ring < 14.5; ring += space * 0.92) {
    const circ = Math.PI * 2 * ring * 0.9
    const m = Math.max(6, Math.round(circ / space))
    const off = rng() * 6.28
    for (let k = 0; k < m && n < count; k++) {
      const a = off + (k / m) * Math.PI * 2 + (rng() - 0.5) * 0.03
      const r = ring + (rng() - 0.5) * space * 0.18
      const x = fx + Math.cos(a) * r, z = fz + Math.sin(a) * r * 0.78
      const ex = (x - cx) / (rx - 0.4), ez = (z - cz) / (rz - 0.4)
      if (ex * ex + ez * ez > 1) continue
      const s = rad * between(rng, 0.78, 1.0)
      tmp.position.set(x, heightAt(x, z) - 0.02, z)
      tmp.rotation.set(0, rng() * 6.28, 0)
      tmp.scale.set(s * 1.1, between(rng, 0.7, 1.3), s)
      tmp.updateMatrix()
      mesh.setMatrixAt(n, tmp.matrix)
      col.set(pick(rng, palette)).multiplyScalar(between(rng, 0.88, 1.08))
      mesh.setColorAt(n, col)
      n++
    }
  }
  mesh.count = n
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.receiveShadow = true
  mesh.castShadow = false
  mesh.frustumCulled = false
  world.add(mesh)
}

/** A string of paper pennants across a gap, sagging in a catenary and fluttering a little. */
export function bunting(world: WorldContext, a: Vector3, b: Vector3, count = 16, sag = 0.7, seed = 4) {
  const rng = makeRng(seed)
  const cols = ['#c4673f', '#d4a64a', '#9aa98a', '#c98f86', '#efe3c6', '#8ea6b4']
  const geos: BufferGeometry[] = []
  const line: BufferGeometry[] = []
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t
    const y = a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag
    const tri = new PlaneGeometry(0.34, 0.4)
    const pos = tri.attributes.position
    // a pennant: narrow at the bottom
    for (let k = 0; k < pos.count; k++) if (pos.getY(k) < 0) pos.setX(k, pos.getX(k) * 0.02)
    tri.translate(0, -0.2, 0)
    place(tri, x, y, z, 0, Math.atan2(-(b.z - a.z), b.x - a.x), (rng() - 0.5) * 0.12)
    geos.push(tint(tri, pick(rng, cols), 0.04, i))
  }
  const seg = 12
  for (let i = 0; i < seg; i++) {
    const t0 = i / seg, t1 = (i + 1) / seg
    const p = (t: number) => new Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag, a.z + (b.z - a.z) * t)
    const p0 = p(t0), p1 = p(t1)
    const len = p0.distanceTo(p1)
    const c = new CylinderGeometry(0.01, 0.01, len, 3)
    c.rotateZ(Math.PI / 2)
    const mid = p0.clone().add(p1).multiplyScalar(0.5)
    const dir = p1.clone().sub(p0)
    place(c, mid.x, mid.y, mid.z, 0, Math.atan2(-dir.z, dir.x), Math.atan2(dir.y, Math.hypot(dir.x, dir.z)))
    line.push(c)
  }
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide })
  patchHandmade(mat, { tone: 0.1, wind: { amp: 0.14, height: 1.0, flutter: 0.6 } })
  const g = new Group()
  g.add(new Mesh(merge(geos), mat), new Mesh(merge(line), Mat.paint('#6d5a44', 1)))
  g.children.forEach((c) => (c.castShadow = true))
  world.add(g)
}

export function buildSquare(world: WorldContext, q: Quality): SquareInfo {
  const t = world.terrain
  const { x: cx, z: cz, rx, rz } = WORLD.plaza
  // flagstone ground, with a ring of moss in the cracks at the edge
  t.ellipse(cx, cz, rx, rz, 'g', 1, 0, 0.5)
  t.ellipse(cx, cz, rx + 0.9, rz + 0.9, 'g', 0.5, 0, 1.2)
  t.disc(0, -0.4, 3.0, 'g', 1, 0.4)

  const fountain = buildFountain(world)
  cobbles(world, q.cobbles)

  const benches = [
    bench(world, -5.4, 0.9, Math.PI / 2, 'sage'),
    bench(world, 5.6, 1.7, -Math.PI / 2, 'blue'),
    bench(world, -3.2, 5.4, Math.PI, 'sage'),
    bench(world, 3.8, -4.3, 0, 'terracotta'),
  ]
  const lamps = [
    lampPost(world, -8.4, -4.2), lampPost(world, 8.6, -4.6), lampPost(world, -9.3, 5.4), lampPost(world, 9.6, 5.8),
    lampPost(world, -2.6, -7.0), lampPost(world, 2.9, -7.0), lampPost(world, -13.5, 2.4), lampPost(world, 13.5, 1.2),
    lampPost(world, 2.6, 11.3), lampPost(world, 2.0, -15.5),
  ]
  const board = noticeboard(world, -11.9, -2.0, Math.PI / 2)
  const stalls = [
    marketStall(world, 7.4, 4.0, -Math.PI / 2 + 0.1, 'awning-mustard', ['apples', 'pears', 'lemons']),
    marketStall(world, -7.6, 4.4, Math.PI / 2 - 0.12, 'awning-sage', ['greens', 'tomatoes', 'carrots']),
  ]
  bicycle(world, -10.0, -6.2, 0.15)
  const bikeAt = new Vector3(-10.0, heightAt(-10, -6.2), -6.2)

  // flower beds at the plaza corners and a ring of planters by the fountain steps
  flowerBed(world, -10.4, 6.8, 1.6, 1.1, 46, undefined, 3)
  flowerBed(world, 11.4, -6.0, 1.7, 1.1, 48, ['#f6ecd6', '#e58a7c', '#f1c14f', '#9db6e0'], 5)
  flowerBed(world, 3.8, 7.0, 1.1, 0.8, 28, ['#b995d2', '#f6ecd6', '#e58a7c'], 8)
  world.collision.circle(-10.4, 6.8, 1.2, 0.4, 'bed')
  world.collision.circle(11.4, -6.0, 1.2, 0.4, 'bed')

  // a few shade trees at the plaza's edge
  const rng = makeRng(61)
  const trees: TreePlacement[] = [
    { x: -14.4, z: 3.4, kind: 'round', s: 0.8, rot: rng() * 6, seed: 1 },
    { x: 14.2, z: 7.4, kind: 'round', s: 0.85, rot: rng() * 6, seed: 2 },
    { x: -2.0, z: 12.6, kind: 'birch', s: 1.0, rot: rng() * 6, seed: 3 },
    { x: 9.0, z: -13.5, kind: 'tall', s: 0.9, rot: rng() * 6, seed: 4 },
  ]
  plantTrees(world, trees, { variants: 1 })

  // pennants over the northern gap and across the plaza
  bunting(world, new Vector3(-2.6, 4.4, -8.2), new Vector3(3.2, 4.6, -8.2), 14, 0.5, 11)
  bunting(world, new Vector3(-8.4, 3.5, -4.2), new Vector3(-2.6, 3.7, -7.0), 11, 0.55, 12)
  bunting(world, new Vector3(2.9, 3.6, -7.0), new Vector3(8.6, 3.4, -4.6), 11, 0.55, 13)
  return { fountain, benches, lamps, board, stalls, bicycleAt: bikeAt }
}
