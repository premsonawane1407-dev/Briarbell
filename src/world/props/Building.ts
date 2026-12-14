import { Group, Vector3, type BufferGeometry } from 'three'
import { crookedBox, gableRoof, place, worldUV } from '../../art/geometry'
import { makeRng } from '../../art/rng'
import { Mat } from '../../art/materials'
import { heightAt } from '../heightfield'
import type { WorldContext } from '../WorldContext'
import { Batch } from './Batch'
import { addAwning, addDoor, addWindow, bx, toFace, type AwningSpec, type DoorSpec, type WinSpec } from './parts'

export interface HouseSpec {
  /** Footprint: width along x (the ridge runs this way) and depth along z. The front faces +z. */
  w: number
  d: number
  /** Wall height to the eaves, and how high the roof rises above that. */
  h: number
  rise: number
  wall: 'cream' | 'rose' | 'blue' | 'mustard' | 'sage' | 'white'
  roof: 'terracotta' | 'brown' | 'slate'
  /** The ground floor is built of stone to this height (0 = just a low plinth). */
  stoneTo?: number
  /** Dark timbers on the upper wall. */
  timber?: boolean
  doors?: DoorSpec[]
  windows?: WinSpec[]
  awnings?: AwningSpec[]
  chimney?: { x: number; z: number }
  seed?: number
  tag?: string
  /** The upper floor leans out a little over the lower. */
  jetty?: number
  /** Skip the collision box (a backdrop building the heroine cannot reach). */
  noCollide?: boolean
}

export interface House {
  group: Group
  /** World position of the top of the chimney, for smoke. */
  chimneyTop: Vector3 | null
  /** World position in front of the (first) door. */
  doorFront: Vector3 | null
  spec: HouseSpec
  x: number
  z: number
  ry: number
  /** Convert a point in the house's own frame (x along the front, z outward from the front) to the world. */
  toWorld(lx: number, lz: number, out?: Vector3): Vector3
}

/**
 * A hand-built house: crooked plaster walls on a stone course, an overhanging tiled roof with a ridge cap, timber, a door with a
 * step, windows with sills, shutters and flower boxes, awnings, a chimney. Everything welded into a few meshes per material.
 */
export function buildHouse(world: WorldContext, spec: HouseSpec, x: number, z: number, ry = 0): House {
  const { w, d } = spec
  // the walls are at least tall enough for the highest window to sit under the eave (otherwise its shutters would poke through the roof)
  const windowTop = Math.max(0, ...(spec.windows ?? []).map((win) => win.y + (win.h ?? 1.2) / 2))
  const h = Math.max(spec.h, windowTop + 0.3)
  const rng = makeRng((spec.seed ?? 1) * 977)
  const b = new Batch()
  const stoneTo = spec.stoneTo ?? 0.55
  const jet = spec.jetty ?? 0

  /* walls */
  if (stoneTo > 0.6) {
    b.add(Mat.stone(), crookedBox(w, stoneTo, d, { baseAtZero: true, amp: 0.03, seed: spec.seed ?? 1, uv: 2.2 }))
    const up = crookedBox(w + jet * 2, h - stoneTo, d + jet * 2, { amp: 0.035, seed: (spec.seed ?? 1) + 2, uv: 2.4 })
    b.add(Mat.plaster(spec.wall), place(up, 0, stoneTo + (h - stoneTo) / 2, 0))
  } else {
    b.add(Mat.plaster(spec.wall), crookedBox(w, h, d, { baseAtZero: true, amp: 0.035, seed: spec.seed ?? 1, uv: 2.4 }))
    b.add(Mat.stone(), crookedBox(w + 0.16, stoneTo, d + 0.16, { baseAtZero: true, amp: 0.025, seed: (spec.seed ?? 1) + 5, uv: 2.2 }))
  }
  const wallW = w + jet * 2, wallD = d + jet * 2

  /* timbers: corner posts and a band at the floor line */
  if (spec.timber) {
    const t: BufferGeometry[] = []
    const y0 = stoneTo > 0.6 ? stoneTo : 0.5, y1 = h
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) t.push(bx(0.22, y1 - y0, 0.22, sx * (wallW / 2 - 0.03), (y0 + y1) / 2, sz * (wallD / 2 - 0.03), 1.4))
    const band = stoneTo > 0.6 ? stoneTo + 0.05 : h * 0.5
    t.push(bx(wallW + 0.1, 0.2, wallD + 0.1, 0, band, 0, 1.4))
    t.push(bx(wallW + 0.1, 0.18, wallD + 0.1, 0, h - 0.08, 0, 1.4))
    b.add(Mat.wood('dark'), ...t)
  }

  /* roof and the gable ends, on the wall top */
  const gr = gableRoof(wallW, wallD, spec.rise, { overhang: 0.38, seed: spec.seed ?? 1 })
  b.add(Mat.roof(spec.roof), place(gr.roof, 0, h, 0))
  b.add(Mat.plaster(spec.wall), place(gr.gable, 0, h, 0))

  /* chimney */
  let chimneyLocal: Vector3 | null = null
  if (spec.chimney) {
    const cx = spec.chimney.x, cz = spec.chimney.z
    const ch = 1.5
    const baseY = h + spec.rise * (1 - Math.abs(cz) / (wallD / 2)) - 0.2
    b.add(Mat.stone(), crookedBox(0.8, ch, 0.8, { baseAtZero: true, amp: 0.02, seed: 4, uv: 1.4 }).translate(cx, baseY, cz))
    b.add(Mat.stoneLight(), bx(1.0, 0.16, 1.0, cx, baseY + ch + 0.05, cz, 1.4))
    b.add(Mat.metal('#2f2c2a'), bx(0.5, 0.06, 0.5, cx, baseY + ch + 0.15, cz, 1))
    chimneyLocal = new Vector3(cx, baseY + ch + 0.3, cz)
  }

  /* openings */
  for (const door of spec.doors ?? []) addDoor(b, { ...door }, wallW, wallD)
  for (const win of spec.windows ?? []) addWindow(b, win, wallW, wallD, rng)
  for (const aw of spec.awnings ?? []) addAwning(b, aw, wallW, wallD)
  void toFace

  const group = b.build({ name: spec.tag ?? 'house' })
  const gy = heightAt(x, z)
  group.position.set(x, gy, z)
  group.rotation.y = ry
  world.add(group)

  /* collision and the camera */
  const hw = wallW / 2 + 0.15, hd = wallD / 2 + 0.15
  if (!spec.noCollide) world.collision.box(x, z, hw, hd, ry, h + spec.rise, spec.tag)
  world.occlude(x, gy, z, wallW, h + spec.rise * 0.6, wallD, ry)

  const house: House = {
    group, spec, x, z, ry, chimneyTop: null, doorFront: null,
    toWorld(lx, lz, out = new Vector3()) {
      const c = Math.cos(ry), s = Math.sin(ry)
      return out.set(x + lx * c + lz * s, gy, z - lx * s + lz * c)
    },
  }
  if (chimneyLocal) {
    const p = house.toWorld(chimneyLocal.x, chimneyLocal.z)
    p.y = gy + chimneyLocal.y
    house.chimneyTop = p
  }
  const door = spec.doors?.[0]
  if (door) {
    const face = door.face ?? 'front'
    const out = 1.4
    const l = face === 'front' ? [door.x, wallD / 2 + out] : face === 'back' ? [-door.x, -wallD / 2 - out] : face === 'right' ? [wallW / 2 + out, -door.x] : [-wallW / 2 - out, door.x]
    house.doorFront = house.toWorld(l[0], l[1])
  }
  void worldUV
  return house
}
