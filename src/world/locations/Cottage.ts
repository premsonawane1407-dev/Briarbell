import { CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type BufferGeometry } from 'three'
import { cyl, lumpy, merge, place, tint, ball } from '../../art/geometry'
import { makeRng, between, pick } from '../../art/rng'
import { damp } from '../../art/noise'
import { Mat, patchHandmade } from '../../art/materials'
import type { Clock } from '../../core/Clock'
import { WORLD } from '../../config/worldConfig'
import { heightAt } from '../heightfield'
import type { WorldContext } from '../WorldContext'
import { buildHouse, type House } from '../props/Building'
import { Batch } from '../props/Batch'
import { barrel, bench, fenceRun, flowerBed, well, type BenchInfo } from '../props/Furniture'
import { plantTrees, scatterStones, type TreePlacement } from '../props/Nature'
import { bx, flowerPatch } from '../props/parts'

export interface CottageInfo {
  house: House
  gate: { group: Group; at: Vector3; inside: Vector3; outside: Vector3; open: boolean; setOpen(v: boolean): void }
  bench: BenchInfo
  flowerSpots: { x: number; z: number; name: string }[]
  vegPatch: Vector3
  doorstep: Vector3
  catSpot: Vector3
  well: Vector3
  washing: Vector3
  fruitTrees: Vector3[]
}

const PLOT = { x0: -41, x1: -27.2, z0: -2.5, z1: 12.5 }

export function buildCottage(world: WorldContext): CottageInfo {
  const t = world.terrain
  const { x: cx, z: cz } = WORLD.cottage
  const rng = makeRng(808)

  const house = buildHouse(world, {
    w: 7.6, d: 5.6, h: 3.3, rise: 2.4, wall: 'white', roof: 'brown', stoneTo: 0.9, timber: true, seed: 31, tag: 'cottage',
    chimney: { x: -2.2, z: -0.3 },
    doors: [{ x: 0.2, w: 1.15, h: 2.05, wood: 'sage', frame: 'dark' }],
    windows: [
      { x: -2.1, y: 1.7, w: 1.1, h: 1.2, shutters: 'sage', box: true },
      { x: 2.3, y: 1.7, w: 1.1, h: 1.2, shutters: 'sage', box: true },
      { x: -2.1, y: 3.1, w: 0.9, h: 1.0, shutters: 'sage' },
      { x: 2.3, y: 3.1, w: 0.9, h: 1.0, shutters: 'sage' },
      { face: 'back', x: 0, y: 1.8, w: 1.1, h: 1.2, shutters: 'sage' },
      { face: 'left', x: 0, y: 1.8, w: 1.0, h: 1.2, shutters: 'sage', box: true },
    ],
  }, cx, cz, WORLD.cottage.rot)

  // ground: a worn garden path to the door, a ring of trodden earth before it
  t.ellipse(-30.6, 5.0, 1.5, 1.2, 'r', 0.8, 0, 0.5)
  t.ellipse(-37, 4.5, 8, 7, 'b', 0.12, 0, 3)

  /* fences: the whole plot, with a gate in the east side */
  const gz0 = 4.0, gate = 1.4
  const gx = PLOT.x1
  fenceRun(world, [[gx, PLOT.z0], [gx, gz0]], { kind: 'cream', seed: 3 })
  fenceRun(world, [[gx, gz0 + gate], [gx, PLOT.z1]], { kind: 'cream', seed: 4 })
  fenceRun(world, [[gx, PLOT.z0], [PLOT.x0, PLOT.z0], [PLOT.x0, PLOT.z1], [gx, PLOT.z1]], { kind: 'bare', seed: 5, h: 0.9 })
  // gate posts
  const posts = new Batch()
  for (const z of [gz0 - 0.05, gz0 + gate + 0.05]) posts.add(Mat.wood('dark'), bx(0.2, 1.25, 0.2, gx, 0.62, z, 1.4), place(ball(0.12, 6, 5), gx, 1.3, z))
  world.add(posts.build({ name: 'gateposts' }))
  // the gate itself, hinged on its south post
  const hinge = new Group()
  hinge.position.set(gx, heightAt(gx, gz0), gz0)
  const gb = new Batch()
  for (let i = 0; i <= 5; i++) gb.add(Mat.wood('cream'), bx(0.04, 0.84 + Math.sin(i * 1.7) * 0.03, 0.1, 0, 0.45, 0.14 + i * 0.236, 1))
  gb.add(Mat.wood('cream'), bx(0.05, 0.07, gate - 0.1, 0, 0.25, gate / 2, 1), bx(0.05, 0.07, gate - 0.1, 0, 0.68, gate / 2, 1))
  gb.add(Mat.wood('cream'), bx(0.05, 0.07, 1.6, 0, 0.47, gate / 2, 1, 0.0, 0).rotateX(0.55))
  hinge.add(gb.build({ name: 'gate' }))
  world.add(hinge)
  const gateBox = world.collision.box(gx, gz0 + gate / 2, 0.14, gate / 2, 0, 1, 'gate')
  let openT = 0, openWant = 0
  const gateInfo = {
    group: hinge,
    at: new Vector3(gx, heightAt(gx, gz0 + gate / 2), gz0 + gate / 2),
    inside: new Vector3(gx - 1.5, heightAt(gx - 1.5, gz0 + gate / 2), gz0 + gate / 2),
    outside: new Vector3(gx + 1.5, heightAt(gx + 1.5, gz0 + gate / 2), gz0 + gate / 2),
    open: false,
    setOpen(v: boolean) { this.open = v; openWant = v ? 1 : 0; gateBox.on = false },
  }
  world.update({
    update(dt: number) {
      if (Math.abs(openT - openWant) < 0.002) { gateBox.on = openWant === 0; return }
      openT = damp(openT, openWant, 5, dt)
      hinge.rotation.y = openT * 1.55
      gateBox.on = openT < 0.12
    },
  })

  /* a trellis arch over the path with climbing roses */
  const arch = new Batch()
  const ax = -29.6, az = 4.7
  for (const s of [-1, 1]) arch.add(Mat.wood('cream'), bx(0.1, 2.3, 0.1, ax, 1.15, az + s * 0.85, 1.4))
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI
    arch.add(Mat.wood('cream'), place(bx(0.1, 0.09, 0.28, 0, 0, 0, 1.4), ax, 2.3 + Math.sin(a) * 0.3, az + Math.cos(a) * 0.9, 0, 0, 0))
  }
  const roses = new Batch()
  const rosePieces: BufferGeometry[] = []
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI
    const side = rng() < 0.5 ? -1 : 1
    const y = rng() < 0.5 ? between(rng, 0.4, 2.2) : 2.3 + Math.sin(a) * 0.3
    const z = rng() < 0.5 ? az + side * 0.85 : az + Math.cos(a) * 0.9
    rosePieces.push(tint(place(lumpy(between(rng, 0.1, 0.17), 1, 0.2, i, 0.8), ax + (rng() - 0.5) * 0.14, y, z + (rng() - 0.5) * 0.1), pick(rng, ['#6f8a4c', '#5f7c46', '#7e9a58']), 0.2))
    if (i % 3 === 0) rosePieces.push(tint(place(ball(0.06, 6, 5), ax + 0.1, y + 0.05, z), pick(rng, ['#d9594b', '#e58a7c', '#f6ecd6']), 0.1))
  }
  roses.add(Mat.felt(0.05, 2.5), ...rosePieces)
  world.add(arch.build({ name: 'arch' }))
  world.add(roses.build({ name: 'roses' }))
  world.collision.circle(ax, az - 0.85, 0.12, 2, 'arch')
  world.collision.circle(ax, az + 0.85, 0.12, 2, 'arch')

  /* vegetable patch: raised rows with a different crop in each */
  const veg = new Batch()
  const crops = new Batch()
  const vx = -31.6, vz = -0.4
  const kinds: ('greens' | 'carrots' | 'tomatoes')[] = ['greens', 'carrots', 'tomatoes']
  for (let r = 0; r < 4; r++) {
    const z = vz + r * 1.1
    veg.add(Mat.paint('#5c4636', 1), place(lumpy(1, 1, 0.05, r, 0.12), vx + 1.7, 0.06, z, 0, 0, 0, [2.0, 1, 0.42]))
    veg.add(Mat.wood('bare'), bx(4.1, 0.14, 0.06, vx + 1.7, 0.07, z - 0.46, 1.2), bx(4.1, 0.14, 0.06, vx + 1.7, 0.07, z + 0.46, 1.2))
    for (let k = 0; k < 7; k++) {
      const px = vx + 0.3 + k * 0.5
      const kind = kinds[r % 3]
      if (kind === 'greens') crops.add(Mat.felt(0.05, 1), tint(place(lumpy(0.2, 1, 0.3, k + r * 7, 0.7), px, 0.3, z), pick(rng, ['#7a9a4e', '#8aa85a', '#6a8a42']), 0.2, k))
      else if (kind === 'carrots') crops.add(Mat.felt(0.08, 1), tint(place(lumpy(0.14, 0, 0.5, k + r * 7, 1.2), px, 0.3, z), '#7e9a58', 0.2, k))
      else {
        crops.add(Mat.felt(0.03, 1), tint(place(cyl(0.02, 0.02, 0.9, 4), px, 0.5, z), '#9a7650', 0.1, k))
        crops.add(Mat.felt(0.05, 1), tint(place(lumpy(0.16, 1, 0.3, k, 1.0), px, 0.6, z), '#6f8a4c', 0.2, k), tint(place(ball(0.07, 6, 5), px + 0.07, 0.5 + (k % 3) * 0.12, z + 0.05), '#d4472f', 0.1, k))
      }
    }
  }
  world.add(veg.build({ name: 'veg-beds' }))
  world.add(crops.build({ name: 'crops', cast: false }))
  world.collision.box(vx + 1.7, vz + 1.65, 2.2, 2.4, 0, 0.3, 'veg')

  /* flower beds in front of the house */
  const beds: { x: number; z: number; name: string }[] = []
  const bedSpec: [number, number, number, number, string[], string][] = [
    [-30.6, 9.8, 1.8, 1.1, ['#f6ecd6', '#e58a7c', '#f1c14f', '#b995d2'], 'cottage daisies'],
    [-33.6, 10.9, 1.4, 0.95, ['#e58a7c', '#d9594b', '#f6ecd6'], 'garden roses'],
    [-29.6, 0.2, 0.0, 0.0, [], ''],
  ]
  for (const [x, z, rx, rz, pal, name] of bedSpec) {
    if (!rx) continue
    flowerBed(world, x, z, rx, rz, 44, pal, Math.floor(x * 3))
    world.collision.circle(x, z, Math.max(rx, rz) * 0.45, 0.3, 'bed')
    beds.push({ x, z, name })
  }
  // a bed of lavender and tall flowers under the front windows
  const under = new Batch()
  for (const z of [1.6, 7.8]) under.add(Mat.felt(0.06, 1), place(flowerPatch(rng, 34, 0.5, 1.5, ['#b995d2', '#9d83c4', '#c3a8d8'], 0.5), -31.9, 0.1, z))
  world.add(under.build({ name: 'lavender', cast: false }))

  /* a bench by the door, a well at the back, rain barrel, watering can */
  const seat = bench(world, -31.55, 7.2, Math.PI / 2, 'sage')
  well(world, -36.6, 11.4)
  const props = new Batch()
  props.add(Mat.wood('dark'), place(barrel(0.38, 0.9), -32.5, 0, -0.2))
  props.add(Mat.paint('#2c3a3e', 1), place(new CylinderGeometry(0.32, 0.32, 0.01, 10), -32.5, 0.86, -0.2))
  props.add(Mat.metal('#7f9aaa'), place(cyl(0.14, 0.17, 0.26, 10), -31.1, 0.13, 3.0))
  world.add(props.build({ name: 'cottage-props' }))
  world.collision.circle(-32.5, -0.2, 0.42, 0.9, 'barrel')

  /* clothesline with washing that swings in the wind */
  const wl0 = new Vector3(-36.5, 0, -1.3), wl1 = new Vector3(-30.0, 0, -1.3)
  const poles = new Batch()
  for (const p of [wl0, wl1]) poles.add(Mat.wood('dark'), bx(0.1, 2.3, 0.1, p.x, 1.15, p.z, 1.4))
  poles.add(Mat.paint('#6d5a44', 1), bx(wl1.x - wl0.x, 0.015, 0.015, (wl0.x + wl1.x) / 2, 2.15, wl0.z, 1))
  world.add(poles.build({ name: 'clothesline' }))
  const laundry = new Group()
  const clothMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide })
  patchHandmade(clothMat, { tone: 0.08, wind: { amp: 0.16, height: 0.9, flutter: 0.5 } })
  const cloths: BufferGeometry[] = []
  const palette = ['#efe3c6', '#9aa98a', '#c98f86', '#d4a64a', '#8ea6b4', '#efe3c6']
  for (let i = 0; i < 6; i++) {
    const w = between(rng, 0.45, 0.8), h = between(rng, 0.6, 1.0)
    const g = new PlaneGeometry(w, h, 3, 4)
    g.translate(0, -h / 2, 0)
    place(g, wl0.x + 0.7 + i * 1.0, 2.14, wl0.z, 0, (rng() - 0.5) * 0.15, 0)
    cloths.push(tint(g, palette[i], 0.1, i))
  }
  const cm = new Mesh(merge(cloths), clothMat)
  cm.position.y = heightAt(-33, -1.3)
  cm.castShadow = true
  laundry.add(cm)
  world.add(laundry)

  /* fruit trees, and rough stones along the plot's edge */
  const trees: TreePlacement[] = [
    { x: -39.0, z: 10.6, kind: 'fruit', s: 1.05, rot: 0.3, seed: 1 },
    { x: -39.8, z: 0.2, kind: 'fruit', s: 1.0, rot: 1.6, seed: 2 },
    { x: -36.0, z: 12.0 - 0.1, kind: 'round', s: 0.9, rot: 2.1, seed: 3 },
    { x: -29.0, z: 11.4, kind: 'fruit', s: 0.9, rot: 4.1, seed: 4 },
    { x: -42.5, z: 5.5, kind: 'round', s: 1.15, rot: 3.1, seed: 5 },
  ]
  plantTrees(world, trees, { variants: 1 })
  scatterStones(world, [{ x: -26.2, z: 2.4, r: 0.45 }, { x: -26.6, z: 8.0, r: 0.35 }, { x: -25.6, z: 7.3, r: 0.25 }, { x: -41.8, z: -3.4, r: 0.6 }], 12)

  const doorstep = house.doorFront ?? house.toWorld(0.2, 4.2)
  return {
    house, gate: gateInfo, bench: seat,
    flowerSpots: beds,
    vegPatch: new Vector3(vx + 1.7, 0, vz + 1.65),
    doorstep,
    catSpot: new Vector3(-31.0, heightAt(-31, 3.6), 3.6),
    well: new Vector3(-36.6, heightAt(-36.6, 11.4), 11.4),
    washing: new Vector3(-33.2, 0, -1.3),
    fruitTrees: trees.filter((p) => p.kind === 'fruit').map((p) => new Vector3(p.x, heightAt(p.x, p.z), p.z)),
  }
}
export type { Clock }
