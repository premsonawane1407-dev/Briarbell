import {
  BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3, type BufferGeometry,
} from 'three'
import { ball, crookedBox, cyl, lumpy, merge, place, tint, worldUV } from '../../art/geometry'
import { makeRng, pick, between } from '../../art/rng'
import { Mat, PALETTE } from '../../art/materials'
import { paperSign } from '../../art/textures'
import { heightAt } from '../heightfield'
import type { WorldContext } from '../WorldContext'
import { Batch } from './Batch'
import { awningGeometry, bx, flowerPatch, type AwningKind, type WoodKind } from './parts'

/** Puts a built group on the ground at (x, z), turned by ry, and into the world. */
export function stand(world: WorldContext, g: Group, x: number, z: number, ry = 0, y = 0): Group {
  g.position.set(x, heightAt(x, z) + y, z)
  g.rotation.y = ry
  world.add(g)
  return g
}

const local = (ry: number, x: number, z: number, lx: number, lz: number) => {
  const c = Math.cos(ry), s = Math.sin(ry)
  return new Vector3(x + lx * c + lz * s, 0, z - lx * s + lz * c)
}
export { local }

/* ------------------------------------------------------------------ bench */
export interface BenchInfo { group: Group; seat: Vector3; ry: number }
/** A garden bench with plank seat and back and cast ends. The seat is 0.44 high: where she sits. */
export function bench(world: WorldContext, x: number, z: number, ry: number, kind: WoodKind = 'sage'): BenchInfo {
  const b = new Batch()
  const L = 1.9
  const planks: BufferGeometry[] = []
  for (let i = 0; i < 3; i++) planks.push(bx(L, 0.05, 0.15, 0, 0.44, -0.16 + i * 0.165, 1.2))
  for (let i = 0; i < 2; i++) planks.push(bx(L, 0.13, 0.04, 0, 0.74 + i * 0.17, -0.3, 1.2, 0, 0))
  const back = bx(L, 0.0001, 0.0001)
  void back
  b.add(Mat.wood(kind), ...planks)
  const iron: BufferGeometry[] = []
  for (const sx of [-1, 1]) {
    iron.push(bx(0.06, 0.44, 0.5, sx * (L / 2 - 0.12), 0.22, 0, 1))
    iron.push(bx(0.06, 0.62, 0.06, sx * (L / 2 - 0.12), 0.75, -0.3, 1))
    iron.push(bx(0.06, 0.06, 0.52, sx * (L / 2 - 0.12), 0.5, -0.02, 1))
  }
  b.add(Mat.metal('#3b3835'), ...iron)
  const group = b.build({ name: 'bench' })
  stand(world, group, x, z, ry)
  world.collision.box(x, z, L / 2 + 0.05, 0.3, ry, 0.9, 'bench')
  const seat = local(ry, x, z, 0, 0.02)
  seat.y = heightAt(x, z)
  return { group, seat, ry }
}

/* --------------------------------------------------------------- lamp post */
export interface LampInfo { group: Group; top: Vector3 }
/** A wrought lamp post with a glass lantern that glows in the evening. */
export function lampPost(world: WorldContext, x: number, z: number, h = 3.4): LampInfo {
  const b = new Batch()
  const post = cyl(0.06, 0.1, h, 8)
  b.add(Mat.metal('#37342f'), place(post, 0, h / 2, 0), place(cyl(0.16, 0.2, 0.3, 8), 0, 0.15, 0), place(cyl(0.1, 0.07, 0.12, 8), 0, 0.4, 0))
  b.add(Mat.metal('#37342f'), place(bx(0.6, 0.04, 0.04, 0.3, h - 0.25, 0, 1), 0, 0, 0))
  b.add(Mat.metal('#37342f'), place(cyl(0.2, 0.02, 0.3, 4), 0.6, h + 0.3, 0, 0, Math.PI / 4, 0), place(ball(0.04, 6, 5), 0.6, h + 0.5, 0))
  b.add(Mat.windowGlow(), place(new BoxGeometry(0.26, 0.4, 0.26), 0.6, h, 0))
  b.add(Mat.metal('#37342f'), place(bx(0.32, 0.05, 0.32, 0.6, h - 0.22, 0, 1), 0, 0, 0))
  const group = b.build({ name: 'lamp' })
  stand(world, group, x, z, 0)
  world.collision.circle(x, z, 0.16, h, 'lamp')
  return { group, top: new Vector3(x + 0.6, heightAt(x, z) + h, z) }
}

/* ------------------------------------------------------------ noticeboard */
export interface BoardInfo { group: Group; front: Vector3 }
export function noticeboard(world: WorldContext, x: number, z: number, ry: number): BoardInfo {
  const b = new Batch()
  const rng = makeRng(77)
  b.add(Mat.wood('dark'), bx(0.14, 2.5, 0.14, -1.2, 1.25, 0, 1.4), bx(0.14, 2.5, 0.14, 1.2, 1.25, 0, 1.4), bx(2.8, 0.12, 0.34, 0, 2.62, 0, 1.4))
  b.add(Mat.roof('brown'), place(bx(3.0, 0.1, 0.9, 0, 0, 0, 2), 0, 2.78, 0.06, 0.38, 0, 0), place(bx(3.0, 0.1, 0.9, 0, 0, 0, 2), 0, 2.78, -0.06, -0.38, 0, 0))
  b.add(Mat.wood('bare'), bx(2.34, 1.5, 0.08, 0, 1.55, 0, 1.6))
  const group = b.build({ name: 'noticeboard' })
  // pinned papers: cream cards at slight angles, one of them readable
  const paper = new MeshStandardMaterial({ roughness: 0.95, side: DoubleSide })
  const cards: [number, number, number, number, string][] = [[-0.8, 1.9, 0.5, 0.36, '#f1e6c8'], [-0.1, 1.95, 0.46, 0.34, '#e9cfc0'], [0.7, 1.85, 0.42, 0.5, '#d9e0c4'], [-0.6, 1.35, 0.44, 0.5, '#e6dcc0'], [0.15, 1.3, 0.55, 0.42, '#f1e6c8'], [0.85, 1.28, 0.36, 0.4, '#e3d3b0']]
  const cardGeo: BufferGeometry[] = []
  for (const [cx, cy, cw, ch, col] of cards) {
    const g = new BoxGeometry(cw, ch, 0.012)
    cardGeo.push(tint(place(g, cx, cy, 0.05, 0, 0, (rng() - 0.5) * 0.2), col, 0.06))
  }
  const cm = new Mesh(merge(cardGeo), Mat.vertex(0.95))
  cm.castShadow = false
  group.add(cm)
  void paper
  // a bright pin on each
  const pins = merge(cards.map(([cx, cy, , ch]) => tint(place(ball(0.025, 6, 4), cx, cy + ch * 0.38, 0.065), '#c1493a')))
  group.add(new Mesh(pins, Mat.vertex(0.5)))
  stand(world, group, x, z, ry)
  world.collision.box(x, z, 1.35, 0.25, ry, 2.8, 'noticeboard')
  const front = local(ry, x, z, 0, 1.3)
  front.y = heightAt(x, z)
  return { group, front }
}

/** A paper card that can carry written lines (the noticeboard's main notice, signs, the menu). */
export function writtenCard(lines: string[], w: number, h: number, opts: Parameters<typeof paperSign>[1] = {}): Mesh {
  const tex = paperSign(lines, { w: 512, h: Math.round((512 * h) / w), ...opts })
  const m = new Mesh(new BoxGeometry(w, h, 0.02), new MeshStandardMaterial({ map: tex, roughness: 0.95 }))
  m.castShadow = true
  return m
}

/* ------------------------------------------------------------- produce, crates, barrels */
const FRUIT: Record<string, string[]> = {
  apples: ['#c4523f', '#d7694b', '#b8452f', '#d98c4b'],
  pears: ['#c9c35e', '#b9b24f', '#d6cf78'],
  tomatoes: ['#d4472f', '#c23b27', '#e0603a'],
  lemons: ['#e6c445', '#d8b53a', '#efd25c'],
  greens: ['#7a9a4e', '#8aa85a', '#6a8a42'],
  carrots: ['#e0803a', '#d5702c', '#e89452'],
}
export function produceHeap(rng: () => number, kind: keyof typeof FRUIT, n: number, rx: number, rz: number, r = 0.08): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, rad = Math.sqrt(rng())
    const x = Math.cos(a) * rad * rx, z = Math.sin(a) * rad * rz
    const y = (1 - rad) * 0.1 + rng() * 0.03
    parts.push(tint(place(lumpy(r * between(rng, 0.85, 1.15), 1, 0.08, i), x, y, z), pick(rng, FRUIT[kind]), 0.1, i))
  }
  return merge(parts)
}

export function crate(w = 0.8, d = 0.55, h = 0.3, kind: WoodKind = 'bare'): BufferGeometry {
  const parts: BufferGeometry[] = []
  const t = 0.035
  parts.push(bx(w, 0.03, d, 0, 0.015, 0, 1.2))
  for (const sx of [-1, 1]) parts.push(bx(t, h, d, sx * (w / 2 - t / 2), h / 2, 0, 1.2))
  for (const sz of [-1, 1]) parts.push(bx(w, h, t, 0, h / 2, sz * (d / 2 - t / 2), 1.2))
  void kind
  return merge(parts)
}

export function barrel(r = 0.32, h = 0.7): BufferGeometry {
  const g = new CylinderGeometry(r * 0.92, r * 0.92, h, 12, 4)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / (h / 2)
    const bulge = 1 + (1 - y * y) * 0.1
    p.setXYZ(i, p.getX(i) * bulge, p.getY(i), p.getZ(i) * bulge)
  }
  g.computeVertexNormals()
  worldUV(g, 1.4)
  return g.translate(0, h / 2, 0)
}

export function basket(r = 0.3, h = 0.24): BufferGeometry {
  const g = new CylinderGeometry(r, r * 0.78, h, 12, 2, true)
  worldUV(g, 0.6)
  return g.translate(0, h / 2, 0)
}

export function flowerPot(r = 0.2, h = 0.3): BufferGeometry {
  return merge([place(cyl(r, r * 0.72, h, 10), 0, h / 2, 0), place(cyl(r * 1.1, r * 1.1, 0.06, 10), 0, h, 0)])
}

/* ------------------------------------------------------------ market stall */
export interface StallInfo { group: Group; front: Vector3; counterTop: number }
export function marketStall(world: WorldContext, x: number, z: number, ry: number, kind: AwningKind = 'awning-terracotta', goods: (keyof typeof FRUIT)[] = ['apples', 'pears']): StallInfo {
  const b = new Batch()
  const rng = makeRng(Math.floor(x * 7 + z * 13) + 5)
  const w = 3.0, d = 1.7, H = 2.5
  // posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(Mat.wood('bare'), bx(0.12, H + (sz < 0 ? 0.35 : 0), 0.12, sx * w / 2, (H + (sz < 0 ? 0.35 : 0)) / 2, sz * d / 2, 1.4))
  // slanted cloth roof, higher at the back
  const roof = awningGeometry(w + 0.5, d + 0.7, 0.35)
  b.add(Mat.cloth(kind), place(roof, 0, H + 0.38, -d / 2 - 0.1, 0, 0, 0))
  // counter and shelf
  b.add(Mat.wood('cream'), bx(w - 0.1, 0.1, 0.8, 0, 0.82, d / 2 - 0.5, 1.4), bx(w - 0.2, 0.78, 0.7, 0, 0.39, d / 2 - 0.5, 1.4))
  b.add(Mat.wood('bare'), bx(w - 0.1, 0.07, 0.4, 0, 1.25, -d / 2 + 0.2, 1.4), bx(w - 0.1, 0.07, 0.4, 0, 0.65, -d / 2 + 0.2, 1.4))
  // crates of goods on the counter and at the feet
  const fruit = new Batch()
  for (let i = 0; i < 3; i++) {
    const cx = (i - 1) * 0.95
    b.add(Mat.wood('bare'), place(crate(0.8, 0.55, 0.22), cx, 0.87, d / 2 - 0.5))
    fruit.add(Mat.vertex(0.8), place(produceHeap(rng, goods[i % goods.length], 14, 0.3, 0.2), cx, 0.97, d / 2 - 0.5))
  }
  for (let i = 0; i < 2; i++) {
    b.add(Mat.wood('bare'), place(crate(0.7, 0.5, 0.3), -1.0 + i * 2.0, 0.0, d / 2 + 0.55, 0, 0.15 * (i - 0.5), 0))
    fruit.add(Mat.vertex(0.8), place(produceHeap(rng, goods[(i + 1) % goods.length], 12, 0.26, 0.18), -1.0 + i * 2.0, 0.17, d / 2 + 0.55))
  }
  // a hanging chalkboard price
  b.add(Mat.wood('dark'), bx(0.8, 0.42, 0.04, 0.0, 1.9, d / 2 + 0.02, 1))
  const group = b.build({ name: 'stall' })
  group.add(fruit.build({ cast: false }))
  const board = writtenCard(['fresh today'], 0.74, 0.36, { bg: '#2f3a35', ink: '#efe6cf', size: 64, border: false })
  board.position.set(0, 1.9, d / 2 + 0.06)
  group.add(board)
  stand(world, group, x, z, ry)
  world.collision.box(x, z, w / 2 + 0.2, d / 2 + 0.25, ry, H, 'stall')
  world.occlude(x, heightAt(x, z), z, w, H, d, ry)
  const front = local(ry, x, z, 0, d / 2 + 1.25)
  front.y = heightAt(x, z)
  return { group, front, counterTop: 0.87 }
}

/* ------------------------------------------------------------------ bicycle */
export function bicycle(world: WorldContext, x: number, z: number, ry: number): Group {
  const b = new Batch()
  const wheel = () => {
    const tyre = new TorusGeometry(0.42, 0.035, 6, 24)
    const rim = new TorusGeometry(0.39, 0.012, 4, 24)
    const spokes: BufferGeometry[] = []
    for (let i = 0; i < 8; i++) spokes.push(place(cyl(0.006, 0.006, 0.78, 3), 0, 0, 0, 0, 0, (i / 8) * Math.PI))
    return [tyre, rim, merge(spokes)]
  }
  const [t1, r1, s1] = wheel(), [t2, r2, s2] = wheel()
  const wy = 0.45
  b.add(Mat.metal('#2e2b28'), place(t1, -0.62, wy, 0), place(t2, 0.62, wy, 0))
  b.add(Mat.metal('#bfb6a2'), place(r1, -0.62, wy, 0), place(r2, 0.62, wy, 0), place(s1, -0.62, wy, 0), place(s2, 0.62, wy, 0))
  const tube = (ax: number, ay: number, bx_: number, by: number, r = 0.022) => {
    const len = Math.hypot(bx_ - ax, by - ay)
    return place(cyl(r, r, len, 6), (ax + bx_) / 2, (ay + by) / 2, 0, 0, 0, Math.atan2(bx_ - ax, by - ay) * -1)
  }
  const frame = [tube(-0.62, wy, -0.12, 0.5), tube(-0.12, 0.5, 0.42, 0.95), tube(-0.62, wy, -0.18, 0.88), tube(-0.18, 0.88, 0.42, 0.95), tube(-0.12, 0.5, -0.18, 0.88), tube(0.42, 0.95, 0.62, wy), tube(-0.12, 0.5, 0.0, 0.1)]
  b.add(Mat.paint('#7f9aaa', 0.5), ...frame)
  b.add(Mat.metal('#2e2b28'), place(bx(0.34, 0.05, 0.12, -0.2, 0.96, 0, 1), 0, 0, 0), place(bx(0.04, 0.04, 0.6, 0.42, 1.05, 0, 1), 0, 0, 0), place(cyl(0.015, 0.015, 0.3, 4), 0.42, 1.0, 0))
  // a wicker basket on the handlebars
  b.add(Mat.wood('mustard'), place(basket(0.2, 0.22), 0.48, 1.08, 0))
  const g = b.build({ name: 'bicycle' })
  stand(world, g, x, z, ry)
  g.rotation.x = 0
  g.rotation.z = -0.16 // leaning
  world.collision.box(x, z, 0.9, 0.25, ry, 1.1, 'bicycle')
  return g
}

/* -------------------------------------------------------------------- fence */
export interface FenceOpts { kind?: WoodKind; h?: number; spacing?: number; seed?: number; collide?: boolean; picket?: boolean }
/** A run of picket (or rail) fence along a polyline, each picket a little different. */
export function fenceRun(world: WorldContext, pts: [number, number][], o: FenceOpts = {}): Group {
  const b = new Batch()
  const rng = makeRng(o.seed ?? 31)
  const h = o.h ?? 0.78, sp = o.spacing ?? 0.24
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bxp, bz] = pts[i + 1]
    const len = Math.hypot(bxp - ax, bz - az)
    const ang = Math.atan2(-(bz - az), bxp - ax)
    const n = Math.max(1, Math.round(len / sp))
    const parts: BufferGeometry[] = []
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const px = ax + (bxp - ax) * t, pz = az + (bz - az) * t
      const ph = h * between(rng, 0.9, 1.06)
      const g = bx(0.1, ph, 0.04, 0, ph / 2, 0, 1)
      // pointed tops
      parts.push(place(g, px, heightAt(px, pz), pz, 0, ang, (rng() - 0.5) * 0.06))
      parts.push(place(bx(0.1, 0.1, 0.04, 0, 0, 0, 1), px, heightAt(px, pz) + ph + 0.02, pz, 0, ang, Math.PI / 4))
    }
    for (const y of [0.22, 0.56]) {
      const mx = (ax + bxp) / 2, mz = (az + bz) / 2
      parts.push(place(bx(len, 0.07, 0.05, 0, 0, 0, 1), mx, heightAt(mx, mz) + y, mz, 0, ang, 0))
    }
    b.add(Mat.wood(o.kind ?? 'cream'), ...parts)
    if (o.collide !== false) world.collision.wall(ax, az, bxp, bz, 0.22, h, 'fence')
  }
  const g = b.build({ name: 'fence' })
  world.add(g)
  return g
}

/* -------------------------------------------------------------------- misc */
export function well(world: WorldContext, x: number, z: number): Group {
  const b = new Batch()
  b.add(Mat.stone(), place(new CylinderGeometry(0.75, 0.82, 0.85, 14, 3, true), 0, 0.42, 0), place(new CylinderGeometry(0.75, 0.75, 0.12, 14), 0, 0.88, 0))
  b.add(Mat.stoneLight(), place(new CylinderGeometry(0.88, 0.88, 0.14, 14), 0, 0.95, 0))
  b.add(Mat.wood('dark'), bx(0.12, 1.9, 0.12, -0.7, 1.8, 0, 1.4), bx(0.12, 1.9, 0.12, 0.7, 1.8, 0, 1.4), bx(1.7, 0.1, 0.1, 0, 2.68, 0, 1.4), cyl(0.08, 0.08, 1.4, 8).rotateZ(Math.PI / 2).translate(0, 2.2, 0))
  b.add(Mat.roof('brown'), place(bx(2.2, 0.08, 1.2, 0, 0, 0, 2), 0, 3.0, 0.4, 0.55, 0, 0), place(bx(2.2, 0.08, 1.2, 0, 0, 0, 2), 0, 3.0, -0.4, -0.55, 0, 0))
  b.add(Mat.paint('#2c3a3e', 1), place(new CylinderGeometry(0.64, 0.64, 0.02, 14), 0, 0.82, 0))
  const g = b.build({ name: 'well' })
  stand(world, g, x, z, 0)
  world.collision.circle(x, z, 0.95, 3, 'well')
  return g
}

export function signpost(world: WorldContext, x: number, z: number, ry: number, signs: { text: string; angle: number }[]): Group {
  const g = new Group()
  const post = new Mesh(merge([bx(0.14, 2.3, 0.14, 0, 1.15, 0, 1.4)]), Mat.wood('dark'))
  post.castShadow = true
  g.add(post)
  signs.forEach((s, i) => {
    const m = writtenCard([s.text], 1.1, 0.3, { bg: '#e8dbb8', ink: '#4d3a2b', size: 56, border: true })
    m.position.set(0.5, 1.95 - i * 0.4, 0.09)
    const holder = new Group()
    holder.rotation.y = s.angle
    holder.add(m)
    g.add(holder)
  })
  stand(world, g, x, z, ry)
  world.collision.circle(x, z, 0.2, 2.3, 'signpost')
  return g
}

/** A big handmade flower or shrub clump for planters, the beds in the square and the garden. */
export function flowerBed(world: WorldContext, x: number, z: number, rx: number, rz: number, n = 40, palette?: readonly string[], seed = 3): Group {
  const rng = makeRng(seed)
  const b = new Batch()
  const soil = new CylinderGeometry(1, 1, 0.14, 18)
  soil.scale(rx, 1, rz)
  b.add(Mat.paint('#5c4636', 1), soil.translate(0, 0.07, 0))
  b.add(Mat.felt(0.07, 0.6), place(flowerPatch(rng, n, rx * 0.92, rz * 0.92, palette, 0.28), 0, 0.12, 0))
  const g = b.build({ name: 'bed', receive: true })
  stand(world, g, x, z, 0)
  return g
}

export { PALETTE, crookedBox }
