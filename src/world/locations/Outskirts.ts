import {
  ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, TorusGeometry, Vector3, type BufferGeometry,
} from 'three'
import { ball, crookedBox, cyl, lumpy, merge, place, tint } from '../../art/geometry'
import { makeRng, between, pick } from '../../art/rng'
import { Mat, patchHandmade } from '../../art/materials'
import { fbm2 } from '../../art/noise'
import type { Clock } from '../../core/Clock'
import { WORLD } from '../../config/worldConfig'
import { heightAt, riverDistance } from '../heightfield'
import type { WorldContext } from '../WorldContext'
import { Batch } from '../props/Batch'
import { isOpenGround, plantTrees, type TreeKind, type TreePlacement } from '../props/Nature'
import { bx } from '../props/parts'
import {  } from '../props/Furniture'

/* ------------------------------------------------------------------- forest */
export function buildForest(world: WorldContext, density: number) {
  const rng = makeRng(1717)
  const trees: TreePlacement[] = []
  const t = world.terrain
  let seed = 0
  const place_ = (x: number, z: number, kinds: [TreeKind, number][]) => {
    let r = rng() * kinds.reduce((a, k) => a + k[1], 0)
    let kind: TreeKind = kinds[0][0]
    for (const [k, w] of kinds) { r -= w; if (r <= 0) { kind = k; break } }
    trees.push({ x, z, kind, s: between(rng, 0.8, 1.35), rot: rng() * 6.28, seed: seed++ })
  }
  // the northern forest: dense pines and round trees, a path of light through it
  const cell = 3.7 / Math.sqrt(density)
  for (let z = -27; z > -90; z -= cell) for (let x = -70; x < 70; x += cell) {
    const px = x + (rng() - 0.5) * cell * 0.9, pz = z + (rng() - 0.5) * cell * 0.9
    if (!isOpenGround(px, pz, { path: 2.2, river: 2.5 })) continue
    const n = fbm2(px * 0.05, pz * 0.05, 2)
    if (n < -0.25 && rng() < 0.6) continue // clearings
    place_(px, pz, [['pine', 4.5], ['round', 3], ['tall', 1], ['birch', 1.5]])
  }
  // trees on the surrounding hills and along the lanes: sparse
  for (let i = 0; i < 260 * density; i++) {
    const a = rng() * Math.PI * 2, r = between(rng, 34, 82)
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.95
    if (z < -26) continue
    if (Math.hypot(x - WORLD.cottage.x, z - WORLD.cottage.z) < 18) continue
    if (!isOpenGround(x, z, { path: 2.6, river: 3 })) continue
    if (fbm2(x * 0.04 + 5, z * 0.04, 2) < -0.05) continue
    place_(x, z, [['round', 4], ['tall', 1.5], ['birch', 1.5], ['pine', 1.5]])
  }
  const keep = trees.filter((p) => !world.collision.blocked(p.x, p.z, 1.0))
  plantTrees(world, keep, { variants: 3 })
  // damp moss under the trees
  for (let i = 0; i < 60; i++) {
    const x = between(rng, -60, 60), z = between(rng, -80, -30)
    if (isOpenGround(x, z, { path: 1.5 })) t.disc(x, z, between(rng, 2, 5), 'b', 0.35, 1.5)
  }
  // fallen logs and a ring of mushrooms in a clearing
  const logs = new Batch()
  for (let i = 0; i < 9; i++) {
    const x = between(rng, -40, 40), z = between(rng, -70, -34)
    if (!isOpenGround(x, z, { path: 2 }) || world.collision.blocked(x, z, 1)) continue
    logs.add(Mat.bark(), tint(place(cyl(0.28, 0.32, between(rng, 2.0, 3.4), 8), x, heightAt(x, z) + 0.25, z, 0, rng() * 3, Math.PI / 2), '#6b5038', 0.2))
    world.collision.circle(x, z, 0.5, 0.5, 'log')
  }
  world.add(logs.build({ name: 'logs' }))
  const mush = new Batch()
  const ring = { x: 11.5, z: -40.5 }
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rng() * 0.3, r = 1.5 + rng() * 0.3
    const x = ring.x + Math.cos(a) * r, z = ring.z + Math.sin(a) * r
    const y = heightAt(x, z)
    const s = between(rng, 0.7, 1.3)
    mush.add(Mat.vertex(0.9), tint(place(cyl(0.05 * s, 0.07 * s, 0.22 * s, 6), x, y + 0.11 * s, z), '#efe3c6', 0.05), tint(place(lumpy(0.17 * s, 1, 0.08, i, 0.55), x, y + 0.24 * s, z), pick(rng, ['#c4523f', '#c9663f']), 0.1))
    mush.add(Mat.vertex(0.9), tint(place(ball(0.03 * s, 4, 3), x + 0.06 * s, y + 0.3 * s, z), '#f6ecd6', 0))
  }
  world.add(mush.build({ name: 'mushroom-ring', cast: false }))
  t.disc(ring.x, ring.z, 3.2, 'b', 0.5, 1.2)
  return { mushroomRing: new Vector3(ring.x, heightAt(ring.x, ring.z), ring.z) }
}

/* ------------------------------------------------------------------ windmill */
export function buildWindmill(world: WorldContext, x: number, z: number, ry: number) {
  const b = new Batch()
  const rng = makeRng(77)
  // a tapering stone tower, plaster above, a conical cap
  const base = crookedBox(1, 1, 1, { baseAtZero: true, amp: 0.0, uv: 2 })
  void base
  const tower = new CylinderGeometry(2.1, 3.1, 5.0, 16, 4)
  const pos = tower.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + (rng() - 0.5) * 0.04)
  tower.computeVertexNormals()
  place(tower, 0, 2.5, 0)
  b.add(Mat.stone(), tower)
  const upper = new CylinderGeometry(1.75, 2.1, 2.6, 16, 2)
  place(upper, 0, 6.3, 0)
  b.add(Mat.plaster('cream'), upper)
  b.add(Mat.roof('terracotta'), place(new ConeGeometry(2.3, 2.4, 16, 1), 0, 8.9, 0))
  b.add(Mat.wood('dark'), place(new CylinderGeometry(0.18, 0.18, 1.0, 8), 0, 10.2, 0))
  // door and windows
  b.add(Mat.wood('terracotta'), bx(1.0, 1.8, 0.22, 0, 0.9, 3.05 - 0.5, 1.2))
  b.add(Mat.pane(), bx(0.6, 0.8, 0.16, 0, 3.6, 2.28, 1), bx(0.5, 0.7, 0.16, 0, 6.5, 1.85, 1))
  b.add(Mat.wood('cream'), bx(0.8, 0.1, 0.2, 0, 3.15, 2.3, 1), bx(0.7, 0.1, 0.2, 0, 6.1, 1.88, 1))
  // the sail hub
  const group = b.build({ name: 'windmill' })
  group.position.set(x, heightAt(x, z), z)
  group.rotation.y = ry
  world.add(group)
  const hub = new Group()
  hub.position.set(0, 7.3, 2.05)
  group.add(hub)
  const sb = new Batch()
  sb.add(Mat.wood('dark'), place(cyl(0.2, 0.2, 0.6, 8), 0, 0, 0.1, Math.PI / 2, 0, 0))
  const sailCloth = Mat.fabric('#efe3c6')
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2
    const arm = new Group()
    arm.rotation.z = a
    const ab = new Batch()
    ab.add(Mat.wood('bare'), bx(0.14, 5.4, 0.1, 0.0, 2.8, 0, 1.4))
    for (let r = 0; r < 6; r++) ab.add(Mat.wood('bare'), bx(1.0, 0.05, 0.05, 0.5, 1.2 + r * 0.7, 0.04, 1))
    ab.add(sailCloth, bx(0.95, 3.6, 0.03, 0.56, 3.3, 0.02, 1.2))
    arm.add(ab.build({ name: 'sail' }))
    hub.add(arm)
  }
  hub.add(sb.build({ name: 'hub' }))
  let step = -1
  world.update({
    update(_dt: number, clock: Clock) {
      const s = Math.floor(clock.elapsed * 5)
      if (s === step) return
      step = s
      hub.rotation.z = -s * 0.07
    },
  })
  world.collision.circle(x, z, 3.2, 10, 'windmill')
  world.occludeRound(x, z, 3.0, 9)
  return { x, z }
}

/* ------------------------------------------------------------------ railway */
const RAIL_Z = 74
const railPath = (x: number) => RAIL_Z + Math.sin(x * 0.03) * 5 + Math.sin(x * 0.011 + 1) * 3
export function buildRailway(world: WorldContext) {
  const rails: BufferGeometry[] = [], sleepers: BufferGeometry[] = [], bed: BufferGeometry[] = []
  const step = 0.7
  for (let x = -110; x < 110; x += step) {
    const z = railPath(x), z2 = railPath(x + step)
    const ang = Math.atan2(-(z2 - z), step)
    const y = heightAt(x, z)
    sleepers.push(place(bx(0.22, 0.1, 1.5, 0, 0, 0, 1.2), x, y + 0.08, z, 0, ang, 0))
    for (const s of [-0.55, 0.55]) rails.push(place(bx(step + 0.04, 0.09, 0.07, 0, 0, 0, 1), x, y + 0.17, z + s * Math.cos(ang), 0, ang, 0))
    bed.push(place(bx(step + 0.05, 0.1, 2.4, 0, 0, 0, 2), x, y + 0.03, z, 0, ang, 0))
  }
  const b = new Batch()
  b.add(Mat.wood('dark'), ...sleepers)
  b.add(Mat.metal('#5a5650'), ...rails)
  b.add(Mat.pebble(), ...bed.map((g) => tint(g, '#a49d8d', 0.2)))
  world.add(b.build({ name: 'railway' }))

  /* a small paper train that comes through now and then */
  const train = new Group()
  const tb = new Batch()
  const wheel = (x: number, z: number) => place(new TorusGeometry(0.28, 0.06, 5, 12), x, 0.34, z, 0, 0, 0)
  // the engine
  tb.add(Mat.paint('#46603f', 0.8), bx(2.6, 1.2, 1.3, 0, 0.95, 0, 1.4), place(cyl(0.5, 0.5, 2.0, 12), 0.5, 1.4, 0, 0, 0, Math.PI / 2))
  tb.add(Mat.paint('#b9603f', 0.8), bx(1.2, 1.6, 1.4, -1.1, 1.4, 0, 1.4), bx(1.4, 0.1, 1.7, -1.1, 2.25, 0, 1.4))
  tb.add(Mat.metal('#2f2c2a'), place(cyl(0.18, 0.26, 0.8, 8), 1.4, 2.3, 0), place(cyl(0.3, 0.18, 0.2, 8), 1.4, 2.8, 0), bx(3.2, 0.2, 1.1, 0, 0.45, 0, 1))
  tb.add(Mat.brass(), place(ball(0.2, 8, 6), 0.0, 2.15, 0))
  tb.add(Mat.windowGlow(), bx(0.5, 0.6, 0.04, -1.1, 1.7, 0.72, 1), bx(0.5, 0.6, 0.04, -1.1, 1.7, -0.72, 1))
  const wheels: BufferGeometry[] = []
  for (const sx of [-1.2, -0.2, 0.9]) for (const sz of [-0.62, 0.62]) wheels.push(wheel(sx, sz))
  tb.add(Mat.metal('#2f2c2a'), ...wheels)
  const cols = ['#c4a24a', '#8ea6b4', '#c98f86']
  for (let c = 0; c < 3; c++) {
    const ox = 3.8 + c * 3.2
    tb.add(Mat.paint(cols[c], 0.85), bx(2.8, 1.3, 1.3, ox, 1.0, 0, 1.4))
    tb.add(Mat.roof('brown'), bx(3.0, 0.1, 1.5, ox, 1.72, 0, 2))
    tb.add(Mat.pane(), bx(0.5, 0.5, 0.04, ox - 0.7, 1.15, 0.67, 1), bx(0.5, 0.5, 0.04, ox + 0.7, 1.15, 0.67, 1), bx(0.5, 0.5, 0.04, ox - 0.7, 1.15, -0.67, 1), bx(0.5, 0.5, 0.04, ox + 0.7, 1.15, -0.67, 1))
    tb.add(Mat.metal('#2f2c2a'), bx(3.0, 0.16, 1.0, ox, 0.46, 0, 1), wheel(ox - 0.9, 0.62), wheel(ox - 0.9, -0.62), wheel(ox + 0.9, 0.62), wheel(ox + 0.9, -0.62))
  }
  train.add(tb.build({ name: 'train' }))
  train.visible = false
  world.add(train)
  const state = { t: -20, active: false, smoke: [] as Vector3[] }
  let nextRun = 25
  const speed = 6
  const info = { whistle: null as null | (() => void), onPass: null as null | ((x: number, z: number) => void), position: new Vector3(), get visible() { return train.visible } }
  world.update({
    update(dt: number, clock: Clock) {
      if (!state.active) {
        nextRun -= dt
        if (nextRun <= 0) { state.active = true; state.t = -110; train.visible = true; info.whistle?.() }
        return
      }
      state.t += dt * speed
      if (state.t > 110 + 16) { state.active = false; train.visible = false; nextRun = between(Math.random as () => number, 70, 140); return }
      if (clock.stepNow || clock.cadence === 'smooth') {
        const x = state.t, z = railPath(x)
        const z2 = railPath(x + 1)
        train.position.set(x, heightAt(x, z), z)
        train.rotation.y = Math.atan2(-(z2 - z), 1)
        // the engine leads, so the train runs toward +x with its engine at the front
        train.rotation.y += Math.PI
        info.position.set(x, 0, z)
        info.onPass?.(x, z)
      }
    },
  })
  void rails
  return info
}

/* ------------------------------------------------------------- field details */
export function buildFieldDetails(world: WorldContext) {
  const rng = makeRng(555)
  // a scarecrow in the south field
  const sx = -22, sz = 30
  const sc = new Batch()
  sc.add(Mat.wood('dark'), bx(0.12, 2.4, 0.12, 0, 1.2, 0, 1.4), bx(1.7, 0.1, 0.1, 0, 1.6, 0, 1.4))
  sc.add(Mat.fabric('#9aa98a'), place(lumpy(0.5, 1, 0.08, 4, 1.1), 0, 1.35, 0.02, 0, 0, 0, [1, 1.2, 0.6]))
  sc.add(Mat.fabric('#9aa98a'), place(cyl(0.12, 0.1, 0.8, 6), -0.6, 1.5, 0, 0, 0, Math.PI / 2), place(cyl(0.12, 0.1, 0.8, 6), 0.6, 1.5, 0, 0, 0, Math.PI / 2))
  sc.add(Mat.fabric('#d8c9a4'), place(lumpy(0.28, 1, 0.1, 2, 1.0), 0, 2.05, 0))
  sc.add(Mat.wood('mustard'), place(new CylinderGeometry(0.42, 0.42, 0.04, 12), 0, 2.3, 0), place(new CylinderGeometry(0.24, 0.3, 0.26, 12), 0, 2.45, 0))
  sc.add(Mat.vertex(0.9), tint(place(ball(0.03, 4, 3), -0.07, 2.08, 0.25), '#2f2c2a', 0), tint(place(ball(0.03, 4, 3), 0.07, 2.08, 0.25), '#2f2c2a', 0))
  const g = sc.build({ name: 'scarecrow' })
  g.position.set(sx, heightAt(sx, sz), sz)
  g.rotation.y = 0.5
  world.add(g)
  world.collision.circle(sx, sz, 0.4, 2.4, 'scarecrow')
  // hay bales
  const hay = new Batch()
  for (let i = 0; i < 6; i++) {
    const x = -16 + (i % 3) * 1.5 + Math.floor(i / 3) * 0.6, z = 33 + Math.floor(i / 3) * 1.1
    const y = heightAt(x, z)
    hay.add(Mat.vertex(0.95), tint(place(cyl(0.6, 0.6, 1.0, 14), x, y + 0.6, z, Math.PI / 2, rng() * 0.4, 0), pick(rng, ['#cfb36a', '#c9aa5e', '#d6bb74']), 0.2, i))
    world.collision.circle(x, z, 0.75, 1.2, 'hay')
  }
  world.add(hay.build({ name: 'hay' }))
  // a low stone wall along the south lane
  const wall: BufferGeometry[] = []
  for (let i = 0; i < 18; i++) {
    const x = 4.5 + Math.sin(i * 0.2) * 0.2, z = 17 + i * 1.1
    wall.push(place(crookedBox(0.55, between(rng, 0.45, 0.65), 1.3, { baseAtZero: true, amp: 0.05, seed: i, uv: 1.2 }), x, heightAt(x, z), z, 0, rng() * 0.15, 0))
  }
  const wb = new Batch()
  wb.add(Mat.stone(), ...wall)
  world.add(wb.build({ name: 'south-wall' }))
  world.collision.wall(4.5, 17, 4.5, 36.5, 0.5, 0.6, 'wall')
  // picnic blanket and basket in the meadow
  const pb = new Batch()
  const px = 14, pz = 22
  pb.add(Mat.fabric('#c98f86'), bx(2.2, 0.03, 1.8, 0, 0.02, 0, 1))
  pb.add(Mat.fabric('#efe3c6'), bx(2.2, 0.031, 0.3, 0, 0.022, 0.3, 1), bx(2.2, 0.031, 0.3, 0, 0.022, -0.5, 1), bx(0.3, 0.031, 1.8, 0.5, 0.022, 0, 1), bx(0.3, 0.031, 1.8, -0.7, 0.022, 0, 1))
  pb.add(Mat.wood('mustard'), place(new CylinderGeometry(0.28, 0.24, 0.26, 12, 1, true), 0.4, 0.15, 0.1))
  pb.add(Mat.vertex(0.8), tint(place(lumpy(0.07, 1, 0.1, 3), 0.3, 0.3, 0.1), '#c4523f', 0.1), tint(place(lumpy(0.07, 1, 0.1, 5), 0.5, 0.3, 0.14), '#d9a838', 0.1))
  const pg = pb.build({ name: 'picnic' })
  pg.position.set(px, heightAt(px, pz) + 0.02, pz)
  pg.rotation.y = 0.4
  world.add(pg)
  return { scarecrow: new Vector3(sx, 0, sz), picnic: new Vector3(px, heightAt(px, pz), pz), hay: new Vector3(-15, 0, 33) }
}

/* ---------------------------------------------------------------- the river's edge */
export function buildRiverside(world: WorldContext, count: number) {
  const rng = makeRng(31)
  // reeds and cattails: crossed thin cards, tall, swaying
  const reedMat = new MeshStandardMaterial({ color: '#8c9c58', side: DoubleSide, roughness: 1, vertexColors: true })
  patchHandmade(reedMat, { tone: 0.2, wind: { amp: 0.14, height: 1.6, flutter: 0.5 } })
  const blade = (h: number, w: number, col: string) => {
    const g = new PlaneGeometry(w, h, 1, 3)
    g.translate(0, h / 2, 0)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - (p.getY(i) / h) * 0.85))
    return tint(g, col, 0.15)
  }
  const tuft = merge([place(blade(1.6, 0.14, '#8c9c58'), 0, 0, 0, 0, 0, 0.05), place(blade(1.3, 0.12, '#7e9050'), 0.05, 0, 0.03, 0, 1.0, -0.1), place(blade(1.8, 0.12, '#93a35e'), -0.04, 0, -0.02, 0, 2.0, 0.08), place(blade(1.1, 0.12, '#7a8c4c'), 0, 0, 0.05, 0, 0.5, -0.05)])
  const mesh = new InstancedMesh(tuft, reedMat, count)
  const tmp = new Object3D()
  let n = 0
  for (let tries = 0; n < count && tries < count * 40; tries++) {
    const z = between(rng, -70, 90)
    const x = 38 + Math.sin(z * 0.05) * 5 + (rng() - 0.5) * 14
    const d = riverDistance(x, z)
    if (d < WORLD.river.width / 2 - 0.4 || d > WORLD.river.width / 2 + 3.5) continue
    const y = heightAt(x, z)
    if (y < WORLD.river.surface - 0.25) continue
    if (Math.abs(z - WORLD.bridge.z) < 2.4 && Math.abs(x - WORLD.bridge.x) < 8) continue
    tmp.position.set(x, y, z)
    tmp.rotation.set(0, rng() * 6.28, 0)
    tmp.scale.setScalar(between(rng, 0.7, 1.35))
    tmp.updateMatrix()
    mesh.setMatrixAt(n++, tmp.matrix)
  }
  mesh.count = n
  mesh.frustumCulled = false
  mesh.instanceMatrix.needsUpdate = true
  world.add(mesh)
  // lily pads in the slower reaches
  const pads: BufferGeometry[] = []
  const padSpots: Vector3[] = []
  for (let i = 0; i < 22; i++) {
    const z = between(rng, -50, 70)
    const x = 38.2 + Math.sin(z * 0.045) * 4.2 + (rng() - 0.5) * 2.4
    if (riverDistance(x, z) > WORLD.river.width / 2 - 0.5) continue
    if (Math.abs(z - WORLD.bridge.z) < 4) continue
    const r = between(rng, 0.22, 0.34)
    padSpots.push(new Vector3(x, WORLD.river.surface + 0.05, z))
    const g = new CylinderGeometry(r, r, 0.015, 9)
    pads.push(tint(place(g, x, WORLD.river.surface + 0.03, z, 0, rng() * 3, 0), pick(rng, ['#6f8a4c', '#7e9a58']), 0.1))
    if (i % 4 === 0) pads.push(tint(place(lumpy(0.07, 1, 0.1, i, 0.6), x + 0.05, WORLD.river.surface + 0.08, z), '#e8b4b0', 0.05))
  }
  if (pads.length) {
    const m = new Mesh(merge(pads), Mat.vertex(0.8))
    m.receiveShadow = true
    world.add(m)
  }
  return { pads: padSpots }
}
