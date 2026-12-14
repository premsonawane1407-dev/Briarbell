import {
  BoxGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, TorusGeometry, Vector2, Vector3, type BufferGeometry,
} from 'three'
import { ball, cyl, lumpy, place, tint } from '../../art/geometry'
import { makeRng, between, pick } from '../../art/rng'
import { Mat } from '../../art/materials'
import type { Clock } from '../../core/Clock'
import type { WorldContext } from '../WorldContext'
import { buildHouse, type House, type HouseSpec } from '../props/Building'
import { Batch } from '../props/Batch'
import { basket, barrel, bicycle as _bike, crate, flowerPot, produceHeap, writtenCard } from '../props/Furniture'
import { bx, flowerPatch } from '../props/parts'
import { heightAt } from '../heightfield'
import { plantTrees } from '../props/Nature'

/** Something attached to a house, in the house's own frame (x along the front, z outward from the wall's centre line). */
function mount(house: House, x: number, z: number, ry = 0, y = 0): Group {
  const g = new Group()
  g.position.set(x, y, z)
  g.rotation.y = ry
  house.group.add(g)
  return g
}
const frontZ = (h: House) => h.spec.d / 2

function hangingSign(house: House, x: number, y: number, lines: string[], opts: { bg: string; ink: string; w?: number; h?: number; size?: number }) {
  const g = mount(house, x, frontZ(house) + 0.05, 0, y)
  const w = opts.w ?? 1.5, h = opts.h ?? 0.62
  const b = new Batch()
  // a wrought arm out from the wall with the board swinging from it
  b.add(Mat.metal('#37342f'), bx(0.06, 0.06, 1.2, 0, 0.45, 0.6, 1), bx(0.04, 0.5, 0.04, 0, 0.2, 0.15, 1), place(ball(0.06, 6, 5), 0, 0.46, 1.2))
  g.add(b.build({ name: 'bracket' }))
  const card = writtenCard(lines, w, h, { bg: opts.bg, ink: opts.ink, size: opts.size ?? 76, border: true })
  card.rotation.y = Math.PI / 2
  card.position.set(0, 0.05, 0.9)
  g.add(card)
  return card
}

/* ------------------------------------------------------------------ bakery */
export interface BakeryInfo {
  house: House
  bell: { group: Group; ring(): void; at: Vector3 }
  counter: Vector3
  doorFront: Vector3
  breadAt: Vector3
}

function loaf(rng: () => number, seed: number): BufferGeometry {
  const kind = Math.floor(rng() * 3)
  if (kind === 0) return tint(place(lumpy(0.16, 1, 0.07, seed, 0.62), 0, 0.1, 0, 0, 0, 0, [1.35, 1, 0.9]), pick(rng, ['#c88a45', '#d09650', '#b97a3b']), 0.12, seed)
  if (kind === 1) return tint(place(cyl(0.05, 0.05, 0.62, 8), 0, 0.06, 0, 0, 0, Math.PI / 2 + (rng() - 0.5) * 0.3), '#d4a05a', 0.12, seed)
  return tint(place(lumpy(0.12, 1, 0.1, seed, 0.7), 0, 0.08, 0), pick(rng, ['#d9a35f', '#cf9650']), 0.1, seed)
}

export function buildBakery(world: WorldContext): BakeryInfo {
  const spec: HouseSpec = {
    w: 8.6, d: 6.2, h: 3.8, rise: 2.2, wall: 'mustard', roof: 'terracotta', stoneTo: 0.55, timber: false, seed: 4, tag: 'bakery',
    chimney: { x: 2.6, z: -0.6 },
    doors: [{ x: -2.6, w: 1.2, h: 2.1, wood: 'sage', frame: 'cream' }],
    windows: [
      { x: 0.2, y: 1.55, w: 2.2, h: 1.35, frame: 'cream', arch: false },
      { x: -2.6, y: 3.05, w: 0.9, h: 1.15, shutters: 'sage', box: true },
      { x: 0.2, y: 3.05, w: 0.9, h: 1.15, shutters: 'sage', box: true },
      { x: 3.0, y: 3.05, w: 0.9, h: 1.15, shutters: 'sage', box: true },
      { x: 3.1, y: 1.55, w: 1.0, h: 1.2, shutters: 'terracotta', box: true },
      { face: 'left', x: 0, y: 1.6, w: 1.0, h: 1.2, shutters: 'sage', box: true },
      { face: 'left', x: 0, y: 3.05, w: 0.9, h: 1.15, shutters: 'sage' },
    ],
    awnings: [{ x: 0.2, w: 3.4, y: 2.45, depth: 1.5, drop: 0.55, kind: 'awning-terracotta' }],
  }
  const house = buildHouse(world, spec, -6.8, -9.6, 0)
  const fz = frontZ(house)
  const rng = makeRng(21)

  // the window display: a shelf of loaves behind the glass, seen from the square
  const disp = new Batch()
  disp.add(Mat.wood('bare'), bx(2.0, 0.06, 0.5, 0.2, 1.1, fz - 0.28, 1.4))
  const fillers: BufferGeometry[] = []
  for (let i = 0; i < 6; i++) fillers.push(place(loaf(rng, i), 0.2 + (i - 2.5) * 0.34, 1.14, fz - 0.28, 0, (rng() - 0.5) * 0.6, 0))
  disp.add(Mat.vertex(0.8), ...fillers)
  house.group.add(disp.build({ name: 'bakery-window-display', cast: false }))

  // outside: a bread table, a chalkboard, crates, sacks of flour, flower pots by the door
  const out = mount(house, 0, fz + 0.9)
  const o = new Batch()
  o.add(Mat.wood('cream'), bx(2.2, 0.08, 0.8, 0.0, 0.85, 0.2, 1.4))
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.add(Mat.wood('bare'), bx(0.08, 0.85, 0.08, sx * 1.0, 0.42, 0.2 + sz * 0.32, 1.4))
  const breads: BufferGeometry[] = []
  for (let i = 0; i < 9; i++) breads.push(place(loaf(rng, 20 + i), -0.85 + (i % 5) * 0.42, 0.9, 0.0 + Math.floor(i / 5) * 0.4 + 0.05, 0, (rng() - 0.5) * 1.2, 0))
  o.add(Mat.vertex(0.8), ...breads)
  o.add(Mat.fabric('#efe3c6'), bx(2.0, 0.015, 0.7, 0, 0.9, 0.2, 1))
  o.add(Mat.wood('bare'), place(crate(0.7, 0.5, 0.3), 1.9, 0, 0.6, 0, 0.3, 0), place(crate(0.7, 0.5, 0.3), 1.9, 0.3, 0.6, 0, 0.1, 0))
  o.add(Mat.fabric('#e8dcc0'), place(lumpy(0.32, 1, 0.15, 3, 0.8), -2.2, 0.22, 0.2), place(lumpy(0.3, 1, 0.15, 5, 0.8), -2.55, 0.2, 0.05))
  out.add(o.build({ name: 'bakery-out' }))
  const board = writtenCard(['today', 'rye + honey', 'cinnamon knots'], 0.8, 1.0, { bg: '#33403a', ink: '#f1e7cf', size: 54, border: false })
  board.position.set(-3.5 + 0.35, 0.7, 0.9)
  board.rotation.x = -0.14
  out.add(board)
  const bboard = new Mesh(new BoxGeometry(0.06, 0.6, 0.04), Mat.wood('dark'))
  void bboard
  world.collision.box(...(() => { const p = house.toWorld(0, fz + 1.1); return [p.x, p.z, 1.2, 0.62, house.ry, 0.9, 'bread-table'] as const })())

  hangingSign(house, 3.9, 3.0, ['BAKERY'], { bg: '#e8dbb8', ink: '#7a3f2a', w: 1.5, h: 0.6, size: 92 })

  // pots by the door
  const pots = new Batch()
  for (const sx of [-1, 1]) {
    const x = -2.6 + sx * 1.15
    pots.add(Mat.clay('#b9603f'), place(flowerPot(0.2, 0.32), x, 0, fz + 0.3))
    pots.add(Mat.felt(0.06, 1), place(flowerPatch(rng, 12, 0.18, 0.18, ['#f6ecd6', '#e58a7c', '#f1c14f'], 0.22), x, 0.34, fz + 0.3))
  }
  house.group.add(pots.build({ name: 'bakery-pots' }))

  // the door bell: a brass bell on a bracket that swings when it is rung
  const bellGroup = new Group()
  const profile = [[0.0, 0.34], [0.05, 0.32], [0.09, 0.24], [0.13, 0.1], [0.17, 0.0], [0.19, -0.04], [0.14, -0.04], [0.1, 0.02], [0.0, 0.05]].map(([r, y]) => new Vector2(r, y))
  const bellMesh = new Mesh(new LatheGeometry(profile, 12), Mat.brass())
  bellMesh.castShadow = true
  bellMesh.position.y = -0.34
  const clapper = new Mesh(new CylinderGeometry(0.02, 0.02, 0.12, 5), Mat.metal('#3b3631'))
  clapper.position.y = -0.4
  bellGroup.add(bellMesh, clapper)
  const bellPivot = mount(house, -1.55, fz + 0.28, 0, 2.7)
  const arm = new Batch()
  arm.add(Mat.metal('#37342f'), bx(0.05, 0.05, 0.46, 0, 0, -0.08, 1), place(new TorusGeometry(0.05, 0.012, 4, 8), 0, -0.05, 0.14, Math.PI / 2, 0, 0))
  bellPivot.add(arm.build({ name: 'bell-bracket' }))
  bellPivot.add(bellGroup)
  bellGroup.position.set(0, -0.05, 0.14)
  let swing = 0, swingT = 0
  world.update({
    update(dt: number, clock: Clock) {
      if (swing < 0.002) { bellGroup.rotation.z = 0; return }
      swingT += dt
      swing *= Math.exp(-dt * 1.4)
      if (clock.stepNow || clock.cadence === 'smooth') bellGroup.rotation.z = Math.sin(clock.stepped * 14) * swing
    },
  })
  const bell = {
    group: bellPivot,
    ring() { swing = 0.55; swingT = 0 },
    at: house.toWorld(-1.55, fz + 0.4).setY(heightAt(house.x, house.z) + 2.4),
  }
  void swingT
  return {
    house, bell,
    counter: house.toWorld(0.2, fz + 1.5),
    doorFront: house.doorFront ?? house.toWorld(-2.6, fz + 1.4),
    breadAt: house.toWorld(0, fz + 1.5),
  }
}

/* -------------------------------------------------------------- flower shop */
export interface FlowerShopInfo {
  house: House
  buckets: Vector3[]
  front: Vector3
}

export function buildFlowerShop(world: WorldContext): FlowerShopInfo {
  const spec: HouseSpec = {
    w: 7.4, d: 5.6, h: 3.4, rise: 1.9, wall: 'rose', roof: 'brown', stoneTo: 0.55, seed: 9, tag: 'flowershop',
    chimney: { x: -1.8, z: 0.2 },
    doors: [{ x: -1.8, w: 1.1, h: 2.05, wood: 'blue', frame: 'cream' }],
    windows: [
      { x: 0.7, y: 1.5, w: 1.5, h: 1.3, shutters: 'sage', box: true },
      { x: -1.8, y: 3.0, w: 0.9, h: 1.1, shutters: 'blue', box: true },
      { x: 1.2, y: 3.0, w: 0.9, h: 1.1, shutters: 'blue', box: true },
      { face: 'left', x: 0, y: 1.6, w: 1.0, h: 1.2, shutters: 'blue', box: true },
    ],
    awnings: [{ x: -1.8, w: 2.4, y: 2.55, depth: 1.2, drop: 0.5, kind: 'awning-sage' }],
  }
  const house = buildHouse(world, spec, 7.0, -9.9, 0)
  const fz = frontZ(house)
  const rng = makeRng(33)

  // a glass lean-to greenhouse on the front-right
  const gx = 3.8, gd = 2.4
  const gh = new Batch()
  const frame: BufferGeometry[] = []
  const glass: BufferGeometry[] = []
  const gw = 3.0, ghh = 2.2
  for (const sx of [-1, 1]) for (const sz of [0, 1]) frame.push(bx(0.09, ghh, 0.09, sx * gw / 2, ghh / 2, sz * gd, 1.4))
  for (const sz of [0, 1]) frame.push(bx(gw, 0.09, 0.09, 0, ghh, sz * gd, 1.4), bx(gw, 0.09, 0.09, 0, 0.5, sz * gd, 1.4))
  for (const sx of [-1, 1]) frame.push(bx(0.09, 0.09, gd, sx * gw / 2, ghh, gd / 2, 1.4), bx(0.09, 0.09, gd, sx * gw / 2, 0.5, gd / 2, 1.4))
  for (let i = -1; i <= 1; i++) frame.push(bx(0.05, ghh, 0.05, i * gw / 3, ghh / 2, gd, 1.4))
  frame.push(bx(gw + 0.2, 0.06, gd + 0.3, 0, ghh + 0.35, gd / 2 - 0.1, 1.4))
  glass.push(bx(gw - 0.02, ghh - 0.6, 0.02, 0, 0.5 + (ghh - 0.6) / 2, gd, 1), bx(0.02, ghh - 0.6, gd, -gw / 2, 0.5 + (ghh - 0.6) / 2, gd / 2, 1), bx(0.02, ghh - 0.6, gd, gw / 2, 0.5 + (ghh - 0.6) / 2, gd / 2, 1))
  const slope = place(new BoxGeometry(gw + 0.1, 0.03, gd + 0.4), 0, ghh + 0.18, gd / 2 - 0.05, -0.08, 0, 0)
  glass.push(slope)
  gh.add(Mat.wood('cream'), ...frame)
  gh.add(Mat.wood('cream'), bx(gw, 0.5, gd, 0, 0.25, gd / 2, 1.4).scale(1, 1, 1))
  gh.add(Mat.glass(), ...glass)
  // plants inside: shelves of pots and ferns
  const inside = new Batch()
  for (let i = 0; i < 5; i++) {
    const px = -1.1 + i * 0.55
    inside.add(Mat.clay('#b9603f'), place(flowerPot(0.14, 0.2), px, 0.52, gd * 0.65))
    inside.add(Mat.foliage(0.06, 1), place(tint(lumpy(0.3, 1, 0.3, i + 3, 0.9), pick(rng, ['#6f8a4c', '#5f7c46', '#7e9a58']), 0.15), px, 0.85, gd * 0.65))
  }
  const gGroup = mount(house, gx, fz - 0.05)
  gGroup.add(gh.build({ name: 'greenhouse' }), inside.build({ name: 'greenhouse-plants' }))
  {
    const p = house.toWorld(gx, fz + gd / 2)
    world.collision.box(p.x, p.z, gw / 2 + 0.1, gd / 2 + 0.1, house.ry, 2.4, 'greenhouse')
  }

  // buckets of cut flowers in front of the shop
  const buckets: Vector3[] = []
  const bk = new Batch()
  const flowers = new Batch()
  const cols: string[][] = [['#e58a7c', '#f0a65f'], ['#f6ecd6', '#f1c14f'], ['#b995d2', '#9db6e0'], ['#e58a7c', '#f6ecd6'], ['#f1c14f', '#f0a65f']]
  for (let i = 0; i < 5; i++) {
    const bxp = -0.2 + i * 0.62 + (i > 1 ? 0.0 : 0), bz = fz + 0.9 + (i % 2) * 0.35
    bk.add(Mat.metal('#6f7b7f'), place(new CylinderGeometry(0.22, 0.17, 0.4, 10, 1, true), bxp, 0.2, bz))
    flowers.add(Mat.felt(0.06, 1), place(flowerPatch(rng, 16, 0.18, 0.18, cols[i], 0.36), bxp, 0.42, bz))
    buckets.push(house.toWorld(bxp, bz))
  }
  // a tiered wooden stand with potted plants
  bk.add(Mat.wood('blue'), bx(1.5, 0.06, 0.5, 2.4, 0.4, fz + 0.9, 1.4), bx(1.4, 0.06, 0.45, 2.4, 0.8, fz + 0.85, 1.4), bx(0.06, 0.8, 0.5, 1.7, 0.4, fz + 0.9, 1.4), bx(0.06, 0.8, 0.5, 3.1, 0.4, fz + 0.9, 1.4))
  for (let i = 0; i < 4; i++) {
    bk.add(Mat.clay('#c98f86'), place(flowerPot(0.12, 0.18), 1.95 + i * 0.35, 0.43, fz + 0.9))
    flowers.add(Mat.felt(0.06, 1), place(flowerPatch(rng, 6, 0.11, 0.11, ['#f6ecd6', '#e58a7c', '#f1c14f'], 0.22), 1.95 + i * 0.35, 0.62, fz + 0.9))
  }
  house.group.add(bk.build({ name: 'florist-buckets' }), flowers.build({ name: 'florist-flowers', cast: false }))
  {
    const p = house.toWorld(1.0, fz + 1.1)
    world.collision.box(p.x, p.z, 1.9, 0.62, house.ry, 0.8, 'florist-stand')
  }
  hangingSign(house, -3.3, 3.0, ['FLOWERS'], { bg: '#e6efdb', ink: '#4d6a42', w: 1.6, h: 0.6, size: 84 })

  // hanging baskets from the awning
  const hb = new Batch()
  for (const sx of [-2.8, -0.8]) {
    hb.add(Mat.wood('mustard'), place(basket(0.22, 0.2), sx, 2.1, fz + 0.9))
  }
  hb.add(Mat.felt(0.08, 1), ...[-2.8, -0.8].map((sx) => place(flowerPatch(rng, 14, 0.22, 0.22, ['#e58a7c', '#f6ecd6', '#b995d2'], 0.3), sx, 2.25, fz + 0.9)))
  house.group.add(hb.build({ name: 'hanging-baskets', cast: false }))

  return { house, buckets, front: house.toWorld(-1.8, fz + 1.6) }
}

/* ------------------------------------------------------------------ grocery */
export interface GroceryInfo { house: House; crates: Vector3; front: Vector3 }

export function buildGrocery(world: WorldContext): GroceryInfo {
  const spec: HouseSpec = {
    w: 8.0, d: 6.0, h: 3.6, rise: 2.0, wall: 'cream', roof: 'slate', stoneTo: 0.55, timber: true, jetty: 0.12, seed: 14, tag: 'grocery',
    chimney: { x: -2.4, z: 0.0 },
    doors: [{ x: 2.4, w: 1.2, h: 2.1, wood: 'terracotta', frame: 'dark' }],
    windows: [
      { x: -1.2, y: 1.55, w: 2.4, h: 1.3, frame: 'dark' },
      { x: -2.8, y: 3.05, w: 0.9, h: 1.1, shutters: 'blue', box: true },
      { x: 0.2, y: 3.05, w: 0.9, h: 1.1, shutters: 'blue', box: true },
      { x: 2.4, y: 3.05, w: 0.9, h: 1.1, shutters: 'blue', box: true },
      { face: 'right', x: 0, y: 1.6, w: 1.0, h: 1.2, shutters: 'blue', box: true },
    ],
    awnings: [{ x: -1.2, w: 3.6, y: 2.5, depth: 1.5, drop: 0.55, kind: 'awning-blue' }, { x: 2.4, w: 2.0, y: 2.65, depth: 1.1, drop: 0.45, kind: 'awning-blue' }],
  }
  const house = buildHouse(world, spec, 9.6, 10.6, Math.PI)
  const fz = frontZ(house)
  const rng = makeRng(44)
  const b = new Batch()
  const goods = new Batch()
  const kinds: Parameters<typeof produceHeap>[1][] = ['apples', 'greens', 'tomatoes', 'lemons', 'carrots', 'pears']
  for (let i = 0; i < 6; i++) {
    const cx = -3.0 + i * 0.95, cz = fz + 0.65 + (i % 2) * 0.15
    b.add(Mat.wood('bare'), place(crate(0.82, 0.6, 0.34), cx, 0, cz, 0, (rng() - 0.5) * 0.2, 0))
    goods.add(Mat.vertex(0.8), place(produceHeap(rng, kinds[i], 14, 0.3, 0.22), cx, 0.28, cz))
  }
  // tiered shelf with jars at the wall
  b.add(Mat.wood('blue'), bx(2.0, 0.06, 0.4, -1.2, 0.7, fz + 0.22, 1.4), bx(2.0, 0.06, 0.4, -1.2, 1.2, fz + 0.22, 1.4))
  // barrels and sacks by the door
  b.add(Mat.wood('dark'), place(barrel(0.34, 0.8), 3.9, 0, fz + 0.7), place(barrel(0.3, 0.7), 4.35, 0, fz + 0.45))
  b.add(Mat.fabric('#d8c9a4'), place(lumpy(0.34, 1, 0.14, 7, 0.9), 0.5, 0.26, fz + 1.4), place(lumpy(0.32, 1, 0.14, 8, 0.9), 0.95, 0.24, fz + 1.3))
  // a cart of pumpkins
  const cart = new Batch()
  cart.add(Mat.wood('mustard'), bx(1.5, 0.08, 0.8, 0, 0.55, 0, 1.4), bx(1.5, 0.35, 0.05, 0, 0.75, 0.38, 1.4), bx(1.5, 0.35, 0.05, 0, 0.75, -0.38, 1.4), bx(0.05, 0.35, 0.8, 0.72, 0.75, 0, 1.4), bx(0.05, 0.35, 0.8, -0.72, 0.75, 0, 1.4))
  cart.add(Mat.wood('dark'), place(new TorusGeometry(0.34, 0.04, 5, 14), 0, 0.34, 0.45, 0, 0, 0), place(new TorusGeometry(0.34, 0.04, 5, 14), 0, 0.34, -0.45, 0, 0, 0), bx(1.9, 0.05, 0.05, -1.1, 0.5, 0, 1.2))
  const pump: BufferGeometry[] = []
  for (let i = 0; i < 7; i++) pump.push(tint(place(lumpy(0.2, 1, 0.1, i, 0.75), -0.5 + (i % 4) * 0.34, 0.76 + Math.floor(i / 4) * 0.2, (rng() - 0.5) * 0.3), pick(rng, ['#d9803a', '#cf7430', '#de8d44']), 0.1, i))
  goods.add(Mat.vertex(0.8), ...pump.map((g) => place(g, 0, 0, 0)))
  const cg = mount(house, 5.3, fz + 1.3, -0.35)
  cg.add(cart.build({ name: 'cart' }))
  {
    const p = house.toWorld(5.3, fz + 1.3)
    world.collision.box(p.x, p.z, 0.9, 0.55, house.ry - 0.35, 1.0, 'cart')
  }
  house.group.add(b.build({ name: 'grocery-out' }), goods.build({ name: 'grocery-goods', cast: false }))
  {
    const p = house.toWorld(-0.2, fz + 0.8)
    world.collision.box(p.x, p.z, 3.3, 0.45, house.ry, 0.7, 'grocery-crates')
  }
  hangingSign(house, -3.6, 3.1, ['GROCER'], { bg: '#e3e8e0', ink: '#3f5f73', w: 1.5, h: 0.6, size: 86 })
  // strings of dried peppers and garlic under the awning
  const hang = new Batch()
  for (let i = 0; i < 6; i++) {
    const hx = -2.6 + i * 0.5
    hang.add(Mat.vertex(0.8), tint(place(lumpy(0.07, 0, 0.2, i, 1.6), hx, 2.2, fz + 0.1), pick(rng, ['#c23b27', '#e0a03a', '#efe3c6']), 0.1, i))
    hang.add(Mat.paint('#6d5a44', 1), bx(0.012, 0.28, 0.012, hx, 2.38, fz + 0.1, 1))
  }
  house.group.add(hang.build({ name: 'hanging-goods', cast: false }))
  return { house, crates: house.toWorld(-0.2, fz + 1.2), front: house.doorFront ?? house.toWorld(2.4, fz + 1.4) }
}

/* ------------------------------------------------------------- the quiet houses */
/** Houses that give the village its walls: they line the lanes and the square, each a different colour. */
export function buildNeighbours(world: WorldContext): House[] {
  const specs: [HouseSpec, number, number, number][] = [
    [{ w: 6.4, d: 5.0, h: 3.2, rise: 1.8, wall: 'blue', roof: 'terracotta', seed: 21, doors: [{ x: 1.6, wood: 'cream', frame: 'dark' }], windows: [{ x: -1.4, y: 1.5, shutters: 'cream', box: true }, { x: 1.6, y: 3.0, w: 0.8, h: 1.0, shutters: 'cream' }, { x: -1.4, y: 3.0, w: 0.8, h: 1.0, shutters: 'cream' }], chimney: { x: 1.6, z: -0.4 }, tag: 'house-nw' }, -17.0, -9.4, 0.1],
    [{ w: 6.0, d: 5.2, h: 3.4, rise: 2.0, wall: 'sage', roof: 'brown', seed: 22, timber: true, doors: [{ x: -1.5, wood: 'terracotta', frame: 'cream' }], windows: [{ x: 1.5, y: 1.5, shutters: 'terracotta', box: true }, { x: -1.5, y: 3.0, w: 0.8, h: 1.0 }, { x: 1.5, y: 3.0, w: 0.8, h: 1.0 }], tag: 'house-ne' }, 18.6, -9.2, -0.1],
    [{ w: 6.2, d: 5.0, h: 3.0, rise: 1.7, wall: 'white', roof: 'terracotta', seed: 23, doors: [{ x: 1.4, wood: 'blue', frame: 'dark' }], windows: [{ x: -1.5, y: 1.5, shutters: 'blue', box: true }, { x: 1.4, y: 3.0, w: 0.8, h: 1.0, shutters: 'blue' }], chimney: { x: -1.5, z: 0.3 }, tag: 'house-sw' }, -8.4, 12.6, Math.PI],
    [{ w: 6.6, d: 5.4, h: 3.4, rise: 1.9, wall: 'mustard', roof: 'slate', seed: 24, stoneTo: 1.1, doors: [{ x: 0, wood: 'sage', frame: 'cream' }], windows: [{ x: -2.1, y: 1.8, shutters: 'sage', box: true }, { x: 2.1, y: 1.8, shutters: 'sage', box: true }, { x: -2.1, y: 3.0, w: 0.8, h: 1.0 }, { x: 2.1, y: 3.0, w: 0.8, h: 1.0 }], chimney: { x: 2.1, z: 0.2 }, tag: 'house-w' }, -17.6, 9.6, Math.PI - 0.2],
    [{ w: 5.8, d: 4.8, h: 3.0, rise: 1.7, wall: 'rose', roof: 'terracotta', seed: 25, doors: [{ x: -1.4, wood: 'mustard', frame: 'cream' }], windows: [{ x: 1.4, y: 1.5, shutters: 'cream', box: true }, { x: -1.4, y: 3.0, w: 0.8, h: 1.0 }], tag: 'house-e' }, 20.4, 9.8, Math.PI + 0.15],
    [{ w: 6.0, d: 4.8, h: 3.2, rise: 1.8, wall: 'cream', roof: 'brown', seed: 26, doors: [{ x: 0, wood: 'blue', frame: 'dark' }], windows: [{ x: -1.9, y: 1.5, shutters: 'blue', box: true }, { x: 1.9, y: 1.5, shutters: 'blue', box: true }, { x: 0, y: 3.0, w: 0.8, h: 1.0 }], chimney: { x: 0, z: 0 }, tag: 'house-far-n' }, -6.0, -26.0, -0.2],
    [{ w: 5.6, d: 4.6, h: 3.0, rise: 1.7, wall: 'blue', roof: 'terracotta', seed: 27, doors: [{ x: 1.2, wood: 'cream', frame: 'dark' }], windows: [{ x: -1.3, y: 1.5, shutters: 'cream', box: true }, { x: 1.2, y: 3.0, w: 0.8, h: 1.0 }], tag: 'house-far-s' }, 6.4, 25.0, Math.PI + 0.25],
  ]
  void between
  return specs.map(([s, x, z, ry]) => buildHouse(world, s, x, z, ry))
}

/** Little extras that need trees, used by the outskirts. */
export { plantTrees }
