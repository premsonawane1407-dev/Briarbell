import {
  BufferGeometry, Color, ConeGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, Vector3,
} from 'three'
import { branch, cyl, lumpy, merge, place, tint } from '../../art/geometry'
import { makeRng, between, pick, type Rng } from '../../art/rng'
import { Mat, patchHandmade } from '../../art/materials'
import { grassTuft } from '../../art/textures'
import { clamp, fbm2, smoothstep } from '../../art/noise'
import { PATH_CURVES, WORLD } from '../../config/worldConfig'
import { heightAt, pathEdgeDistance, riverDistance } from '../heightfield'
import type { WorldContext } from '../WorldContext'

export type TreeKind = 'round' | 'tall' | 'pine' | 'fruit' | 'birch'

const GREENS = ['#687f4e', '#76804f', '#5a7348', '#7c8a52', '#667d4d']
const WARM = ['#a19e57', '#aa9f55', '#8c9650']

function blobs(rng: Rng, centre: Vector3, r: number, n: number, palette: string[], seed: number, squash = 0.85): BufferGeometry[] {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2
    const rad = i === 0 ? 0 : between(rng, 0.45, 0.85) * r
    const rr = (i === 0 ? 1 : between(rng, 0.55, 0.8)) * r
    const g = lumpy(rr, 2, 0.2, seed + i, squash)
    const y = centre.y + (i === 0 ? 0 : between(rng, -0.25, 0.4) * r)
    const col = pick(rng, palette)
    place(g, centre.x + Math.cos(a) * rad, y, centre.z + Math.sin(a) * rad)
    // lighter on top, darker beneath
    const pos = g.attributes.position
    tint(g, col, 0.3, seed + i)
    const c = g.attributes.color
    for (let k = 0; k < pos.count; k++) {
      const t = clamp((pos.getY(k) - (y - rr)) / (rr * 2))
      const m = 0.74 + t * 0.4
      c.setXYZ(k, c.getX(k) * m, c.getY(k) * m, c.getZ(k) * m)
    }
    parts.push(g)
  }
  return parts
}

export interface TreeGeo { trunk: BufferGeometry; leaves: BufferGeometry; height: number; trunkR: number }

export function treeGeometry(kind: TreeKind, seed: number): TreeGeo {
  const rng = makeRng(seed * 131 + 7)
  const bark = ['#6b5038', '#76583e', '#5f4731']
  switch (kind) {
    case 'pine': {
      const trunk = tint(place(cyl(0.2, 0.34, 2.6, 7), 0, 1.3, 0), pick(rng, bark), 0.15)
      const parts: BufferGeometry[] = []
      const tiers = 5
      for (let i = 0; i < tiers; i++) {
        const r = 1.9 - i * 0.28, h = 2.4 - i * 0.2
        const cone = new ConeGeometry(r, h, 9, 2)
        const p = cone.attributes.position
        for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) + (rng() - 0.5) * 0.12, p.getY(k), p.getZ(k) + (rng() - 0.5) * 0.12)
        cone.computeVertexNormals()
        place(cone, 0, 2.1 + i * 1.15 + h / 2, 0, 0, rng() * 6, 0)
        parts.push(tint(cone, pick(rng, ['#46603f', '#3f5a40', '#4d6a44']), 0.14, seed + i))
      }
      return { trunk, leaves: merge(parts), height: 2.1 + tiers * 1.15 + 1, trunkR: 0.34 }
    }
    case 'tall': {
      const trunk = tint(branch([new Vector3(0, 0, 0), new Vector3(0.05, 1.6, 0), new Vector3(0, 3.2, 0.05)], 0.36, 0.2, 5, 7), pick(rng, bark), 0.15)
      const parts = [...blobs(rng, new Vector3(0, 4.5, 0), 1.25, 3, GREENS, seed, 1.9), ...blobs(rng, new Vector3(0, 6.6, 0), 1.0, 3, GREENS, seed + 9, 1.8), ...blobs(rng, new Vector3(0, 8.4, 0), 0.7, 2, WARM, seed + 21, 1.6)]
      return { trunk, leaves: merge(parts), height: 9.2, trunkR: 0.28 }
    }
    case 'birch': {
      const trunk = branch([new Vector3(0, 0, 0), new Vector3(0.1, 1.8, 0.05), new Vector3(-0.05, 3.5, 0), new Vector3(0.1, 4.6, 0.05)], 0.2, 0.09, 8, 6)
      tint(trunk, '#e6dfcd', 0.1)
      const c = trunk.attributes.color, p = trunk.attributes.position
      for (let i = 0; i < p.count; i++) {
        const band = Math.sin(p.getY(i) * 7.3 + p.getX(i) * 20) > 0.82
        if (band) c.setXYZ(i, c.getX(i) * 0.25, c.getY(i) * 0.25, c.getZ(i) * 0.25)
      }
      const parts = [...blobs(rng, new Vector3(0, 5.0, 0), 1.5, 5, ['#9db35a', '#a9bb64', '#8ba654'], seed, 1.0)]
      return { trunk, leaves: merge(parts), height: 6.8, trunkR: 0.22 }
    }
    case 'fruit': {
      const trunk = tint(branch([new Vector3(0, 0, 0), new Vector3(0.1, 0.9, 0), new Vector3(-0.1, 1.6, 0.05)], 0.34, 0.2, 5, 7), pick(rng, bark), 0.15)
      const parts = blobs(rng, new Vector3(0, 2.6, 0), 1.5, 5, ['#7a9a52', '#6f8f4c', '#86a258'], seed, 0.8)
      // the fruit: small, bright, scattered on the canopy's skin
      const fruitCols = pick(rng, [['#c4523f', '#d7694b'], ['#e0b63f', '#d9a838'], ['#c4523f', '#e0b63f']])
      for (let i = 0; i < 16; i++) {
        const a = rng() * Math.PI * 2, e = between(rng, -0.2, 0.9)
        const R = 1.7
        parts.push(tint(place(lumpy(0.09, 0, 0.1, i), Math.cos(a) * Math.cos(e) * R, 2.6 + Math.sin(e) * R * 0.8, Math.sin(a) * Math.cos(e) * R), pick(rng, fruitCols), 0.1))
      }
      return { trunk, leaves: merge(parts), height: 4.5, trunkR: 0.26 }
    }
    default: {
      const trunk = tint(branch([new Vector3(0, 0, 0), new Vector3(0.15, 1.5, 0.05), new Vector3(-0.05, 2.9, 0.1), new Vector3(0.1, 3.7, 0)], 0.5, 0.2, 7, 8), pick(rng, bark), 0.18)
      const parts = [...blobs(rng, new Vector3(0, 5.0, 0), 2.1, 6, GREENS, seed, 0.82), ...blobs(rng, new Vector3(0.2, 6.2, 0.1), 1.3, 2, WARM, seed + 4, 0.8)]
      return { trunk, leaves: merge(parts), height: 7.6, trunkR: 0.5 }
    }
  }
}

export interface TreePlacement { x: number; z: number; kind: TreeKind; s: number; rot: number; seed: number }

/** Plants many trees as instanced meshes (one for trunks, one for leaves, per variant). Adds trunk collision. */
export function plantTrees(world: WorldContext, items: TreePlacement[], opts: { collide?: boolean; variants?: number } = {}): InstancedMesh[] {
  const out: InstancedMesh[] = []
  const variants = opts.variants ?? 3
  const kinds = new Set(items.map((t) => t.kind))
  const tmp = new Object3D()
  const col = new Color()
  for (const kind of kinds) {
    for (let v = 0; v < variants; v++) {
      const list = items.filter((t) => t.kind === kind && t.seed % variants === v)
      if (!list.length) continue
      const geo = treeGeometry(kind, v + 1 + (kind.length * 3))
      const trunk = new InstancedMesh(geo.trunk, Mat.bark(), list.length)
      const leaves = new InstancedMesh(geo.leaves, Mat.foliage(kind === 'pine' ? 0.06 : 0.1, geo.height), list.length)
      list.forEach((t, i) => {
        const y = heightAt(t.x, t.z)
        tmp.position.set(t.x, y - 0.05, t.z)
        tmp.rotation.set(0, t.rot, (Math.sin(t.seed * 3.1) * 0.025))
        tmp.scale.setScalar(t.s)
        tmp.updateMatrix()
        trunk.setMatrixAt(i, tmp.matrix)
        leaves.setMatrixAt(i, tmp.matrix)
        col.setScalar(0.88 + ((t.seed * 7919) % 100) / 100 * 0.22)
        col.r *= 0.96 + ((t.seed * 31) % 10) / 100
        leaves.setColorAt(i, col)
        if (opts.collide !== false) world.collision.circle(t.x, t.z, geo.trunkR * t.s + 0.12, geo.height * t.s * 0.7, 'tree')
      })
      for (const m of [trunk, leaves]) {
        m.castShadow = true
        m.receiveShadow = true
        m.instanceMatrix.needsUpdate = true
        if (m.instanceColor) m.instanceColor.needsUpdate = true
        m.computeBoundingSphere()
        world.add(m)
        out.push(m)
      }
    }
  }
  return out
}

/** Is this spot free for something to grow: not on a path, the square, the river, a building or the cottage plot? */
export function isOpenGround(x: number, z: number, o: { path?: number; river?: number } = {}): boolean {
  if (pathEdgeDistance(x, z) < (o.path ?? 1.0)) return false
  if (riverDistance(x, z) < WORLD.river.width / 2 + (o.river ?? 1.2)) return false
  const dx = (x - WORLD.plaza.x) / (WORLD.plaza.rx + 1.5), dz = (z - WORLD.plaza.z) / (WORLD.plaza.rz + 1.5)
  if (dx * dx + dz * dz < 1) return false
  return true
}

/* --------------------------------------------------------------- the meadow */
/** Grass tufts as crossed cards: a dense scatter that thins toward the paths and the square. */
export function grassField(world: WorldContext, count: number, radius = 46, avoid: (x: number, z: number) => boolean = () => false): InstancedMesh[] {
  const rng = makeRng(404)
  const meshes: InstancedMesh[] = []
  const VARIANTS = 3
  const per = Math.floor(count / VARIANTS)
  for (let v = 0; v < VARIANTS; v++) {
    const tex = grassTuft(v)
    const m = new MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: DoubleSide, roughness: 1, color: '#d8e2b8' })
    patchHandmade(m, { tone: 0.25, wind: { amp: 0.16, height: 0.6, flutter: 0.6 } })
    const a = new PlaneGeometry(0.62, 0.55).translate(0, 0.27, 0)
    const b = a.clone().rotateY(Math.PI / 2)
    const c = a.clone().rotateY(Math.PI / 4)
    const geo = merge([a, b, c])
    const mesh = new InstancedMesh(geo, m, per)
    const tmp = new Object3D()
    const col = new Color()
    let n = 0
    for (let tries = 0; n < per && tries < per * 6; tries++) {
      const ang = rng() * Math.PI * 2, r = Math.sqrt(rng()) * radius
      const x = Math.cos(ang) * r + 4, z = Math.sin(ang) * r
      if (!isOpenGround(x, z, { path: 0.5, river: 0.2 }) || avoid(x, z)) continue
      // clumps: density follows a slow noise
      const dens = smoothstep(-0.35, 0.35, fbm2(x * 0.09 + 11, z * 0.09 - 3, 2))
      if (rng() > 0.25 + dens * 0.75) continue
      tmp.position.set(x, heightAt(x, z) - 0.02, z)
      tmp.rotation.set(0, rng() * 6.28, 0)
      tmp.scale.setScalar(between(rng, 0.8, 1.5))
      tmp.updateMatrix()
      mesh.setMatrixAt(n, tmp.matrix)
      col.setHSL(between(rng, 0.2, 0.28), between(rng, 0.35, 0.5), between(rng, 0.55, 0.78))
      mesh.setColorAt(n, col)
      n++
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    world.add(mesh)
    meshes.push(mesh)
  }
  return meshes
}

/** Wild flowers: felt blossoms on thin stems, scattered in drifts of one or two colours. */
export function flowerField(world: WorldContext, count: number, radius = 44, avoid: (x: number, z: number) => boolean = () => false): InstancedMesh {
  const rng = makeRng(808)
  const stem = tint(place(cyl(0.012, 0.016, 0.34, 4), 0, 0.17, 0), '#6f8a4c', 0.1)
  const head = tint(place(lumpy(0.065, 0, 0.2, 5, 0.65), 0, 0.37, 0), '#ffffff', 0)
  const leaf = tint(place(lumpy(0.05, 0, 0.3, 2, 0.5), 0.04, 0.1, 0), '#7e9a58', 0.1)
  // the head keeps white vertex colour so each instance's own colour tints it
  const geo = merge([stem, leaf, head])
  const mat = Mat.felt(0.1, 0.4)
  const mesh = new InstancedMesh(geo, mat, count)
  const tmp = new Object3D()
  const col = new Color()
  const palette = ['#f6ecd6', '#f1c14f', '#e58a7c', '#b995d2', '#f0a65f', '#9db6e0', '#f6ecd6']
  let n = 0
  for (let tries = 0; n < count && tries < count * 8; tries++) {
    const ang = rng() * Math.PI * 2, r = Math.sqrt(rng()) * radius
    const x = Math.cos(ang) * r + 4, z = Math.sin(ang) * r
    if (!isOpenGround(x, z, { path: 0.6, river: 0.5 }) || avoid(x, z)) continue
    const drift = fbm2(x * 0.13 + 40, z * 0.13 + 9, 2)
    if (drift < 0.02 && rng() > 0.15) continue
    tmp.position.set(x, heightAt(x, z), z)
    tmp.rotation.set((rng() - 0.5) * 0.3, rng() * 6.28, (rng() - 0.5) * 0.3)
    tmp.scale.setScalar(between(rng, 0.8, 1.6))
    tmp.updateMatrix()
    mesh.setMatrixAt(n, tmp.matrix)
    col.set(palette[Math.floor(((fbm2(x * 0.3, z * 0.3, 1) * 0.5 + 0.5) * palette.length + rng() * 0.8)) % palette.length])
    mesh.setColorAt(n, col)
    n++
  }
  mesh.count = n
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.frustumCulled = false
  mesh.castShadow = false
  world.add(mesh)
  return mesh
}

/** Stones and boulders: lumpy, mossy on top. */
export function scatterStones(world: WorldContext, spots: { x: number; z: number; r: number }[], seed = 5): void {
  const rng = makeRng(seed)
  const parts: BufferGeometry[] = []
  for (const s of spots) {
    const g = lumpy(s.r, 1, 0.22, Math.floor(rng() * 90), 0.62)
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rng() * 6)
    const m = new Matrix4().compose(new Vector3(s.x, heightAt(s.x, s.z) + s.r * 0.18, s.z), q, new Vector3(1, 1, 1))
    g.applyMatrix4(m)
    tint(g, pick(rng, ['#a8a090', '#b2a994', '#9b9484']), 0.18, 3)
    const c = g.attributes.color, p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      if (g.attributes.normal.getY(i) > 0.55) { c.setXYZ(i, c.getX(i) * 0.78, c.getY(i) * 0.95, c.getZ(i) * 0.7) }
    }
    parts.push(g)
    world.collision.circle(s.x, s.z, s.r * 0.8, s.r * 0.8, 'stone')
  }
  const m = new Mesh(merge(parts), Mat.pebble())
  m.castShadow = true
  m.receiveShadow = true
  world.add(m)
}

export { PATH_CURVES }
