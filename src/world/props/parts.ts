import { BoxGeometry, BufferAttribute, BufferGeometry, ExtrudeGeometry, PlaneGeometry, type Color } from 'three'
import { archShape, ball, cyl, lumpy, merge, place, tint, worldUV } from '../../art/geometry'
import { makeRng, between, pick, type Rng } from '../../art/rng'
import { Mat, PALETTE } from '../../art/materials'
import type { Batch } from './Batch'

export type Face = 'front' | 'back' | 'left' | 'right'
export type WoodKind = 'bare' | 'sage' | 'blue' | 'cream' | 'terracotta' | 'dark' | 'mustard'
export type AwningKind = 'awning-terracotta' | 'awning-sage' | 'awning-blue' | 'awning-mustard'

/** A box at a position, with UVs in world scale so its texture keeps a believable size. */
export function bx(w: number, h: number, d: number, x = 0, y = 0, z = 0, uv = 1.6, ry = 0, rz = 0): BufferGeometry {
  const g = new BoxGeometry(w, h, d)
  worldUV(g, uv)
  return place(g, x, y, z, 0, ry, rz)
}

/** Moves geometry built on a wall's own frame (x along the wall, y up, z outward) onto one face of a w × d house. */
export function toFace(g: BufferGeometry, face: Face, w: number, d: number): BufferGeometry {
  switch (face) {
    case 'front': return place(g, 0, 0, d / 2, 0, 0, 0)
    case 'back': return place(g, 0, 0, -d / 2, 0, Math.PI, 0)
    case 'right': return place(g, w / 2, 0, 0, 0, Math.PI / 2, 0)
    case 'left': return place(g, -w / 2, 0, 0, 0, -Math.PI / 2, 0)
  }
}

export const BLOOM = ['#e58a7c', '#f1c14f', '#f6ecd6', '#b995d2', '#d9594b', '#f0a65f', '#9db6e0']

/** A little crowd of felt flowers and leaves, in a rounded patch about the origin on the xz plane. */
export function flowerPatch(rng: Rng, n: number, rx: number, rz: number, palette: readonly string[] = BLOOM, height = 0.22): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng())
    const x = Math.cos(a) * r * rx, z = Math.sin(a) * r * rz
    const h = height * between(rng, 0.6, 1.2)
    // leaf tuft
    parts.push(tint(place(lumpy(0.07, 0, 0.25, i + 1, 0.8), x, h * 0.3, z), pick(rng, ['#6f8a4c', '#7e9a58', '#5f7c46']), 0.2, i))
    // blossom
    const c = pick(rng, palette)
    parts.push(tint(place(lumpy(between(rng, 0.045, 0.075), 0, 0.18, i + 9, 0.7), x + between(rng, -0.03, 0.03), h, z + between(rng, -0.03, 0.03)), c, 0.12, i))
  }
  return merge(parts)
}

/* ---------------------------------------------------------------- windows */
export interface WinSpec {
  face?: Face
  x: number
  /** Centre height above the ground. */
  y: number
  w?: number
  h?: number
  shutters?: WoodKind
  box?: boolean
  frame?: WoodKind
  /** A rounded top. */
  arch?: boolean
}

export function addWindow(b: Batch, s: WinSpec, wallW: number, wallD: number, rng: Rng) {
  const ww = s.w ?? 0.9, hh = s.h ?? 1.2
  const face = s.face ?? 'front'
  const t = 0.1
  const frameMat = Mat.wood(s.frame ?? 'cream')
  const wall: BufferGeometry[] = []
  const frame: BufferGeometry[] = []
  const pane: BufferGeometry[] = []
  const stone: BufferGeometry[] = []
  const shut: BufferGeometry[] = []
  const boxes: BufferGeometry[] = []
  const blooms: BufferGeometry[] = []
  void wall
  if (s.arch) {
    const sh = archShape(ww, hh)
    const p = new ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false, curveSegments: 10 })
    pane.push(place(p, s.x, s.y - hh / 2, 0.03))
    const outer = new ExtrudeGeometry(archShape(ww + t * 2, hh + t), { depth: 0.1, bevelEnabled: false, curveSegments: 10 })
    frame.push(place(outer, s.x, s.y - hh / 2 - t * 0.0, 0.0))
    // lift the pane over the frame
    pane.length = 0
    pane.push(place(new ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false, curveSegments: 10 }), s.x, s.y - hh / 2, 0.08))
  } else {
    pane.push(bx(ww, hh, 0.04, s.x, s.y, 0.03, 1))
    frame.push(
      bx(ww + t * 2, t, 0.13, s.x, s.y + hh / 2 + t / 2, 0.06),
      bx(ww + t * 2, t, 0.13, s.x, s.y - hh / 2 - t / 2, 0.06),
      bx(t, hh, 0.13, s.x - ww / 2 - t / 2, s.y, 0.06),
      bx(t, hh, 0.13, s.x + ww / 2 + t / 2, s.y, 0.06),
    )
  }
  // cross bars
  frame.push(bx(0.045, hh, 0.07, s.x, s.y, 0.075), bx(ww, 0.045, 0.07, s.x, s.y + hh * 0.08, 0.075))
  stone.push(bx(ww + 0.34, 0.09, 0.28, s.x, s.y - hh / 2 - t - 0.04, 0.12, 2))
  if (s.shutters) {
    for (const sgn of [-1, 1]) {
      const swing = sgn * (0.05 + rng() * 0.18)
      const g = bx(ww / 2 + 0.02, hh + 0.12, 0.05, 0, 0, 0, 1.2)
      shut.push(place(g, s.x + sgn * (ww / 2 + t + ww / 4 + 0.02), s.y, 0.04, 0, swing, 0))
      // slats
      for (let k = -2; k <= 2; k++) shut.push(place(bx(ww / 2 - 0.04, 0.03, 0.03, 0, 0, 0, 1), s.x + sgn * (ww / 2 + t + ww / 4 + 0.02), s.y + k * hh * 0.2, 0.075, 0, swing, 0))
    }
  }
  if (s.box) {
    const by = s.y - hh / 2 - 0.32
    boxes.push(bx(ww + 0.18, 0.22, 0.3, s.x, by, 0.2, 1.4))
    blooms.push(place(flowerPatch(rng, 14, ww / 2 + 0.02, 0.1), s.x, by + 0.11, 0.2))
  }
  b.add(Mat.pane(), ...pane.map((g) => toFace(g, face, wallW, wallD)))
  b.add(frameMat, ...frame.map((g) => toFace(g, face, wallW, wallD)))
  b.add(Mat.stoneLight(), ...stone.map((g) => toFace(g, face, wallW, wallD)))
  if (shut.length) b.add(Mat.wood(s.shutters!), ...shut.map((g) => toFace(g, face, wallW, wallD)))
  if (boxes.length) b.add(Mat.wood('dark'), ...boxes.map((g) => toFace(g, face, wallW, wallD)))
  if (blooms.length) b.add(Mat.felt(0.05, 1), ...blooms.map((g) => toFace(g, face, wallW, wallD)))
}

/* ------------------------------------------------------------------ doors */
export interface DoorSpec { face?: Face; x: number; w?: number; h?: number; wood?: WoodKind; frame?: WoodKind; step?: boolean }

export function addDoor(b: Batch, s: DoorSpec, wallW: number, wallD: number) {
  const w = s.w ?? 1.15, h = s.h ?? 2.0
  const face = s.face ?? 'front'
  const frame = new ExtrudeGeometry(archShape(w + 0.36, h + 0.18), { depth: 0.12, bevelEnabled: false, curveSegments: 12 })
  const leaf = new ExtrudeGeometry(archShape(w, h), { depth: 0.07, bevelEnabled: false, curveSegments: 12 })
  b.add(Mat.wood(s.frame ?? 'dark'), toFace(place(frame, s.x, 0, 0.0), face, wallW, wallD))
  b.add(Mat.wood(s.wood ?? 'sage'), toFace(place(leaf, s.x, 0, 0.1), face, wallW, wallD))
  const hardware: BufferGeometry[] = [place(ball(0.05, 8, 6), s.x + w * 0.32, h * 0.46, 0.22)]
  // strap hinges
  for (const y of [h * 0.28, h * 0.68]) hardware.push(bx(w * 0.5, 0.05, 0.03, s.x - w * 0.22, y, 0.2, 1))
  b.add(Mat.metal('#3b3631'), ...hardware.slice(1).map((g) => toFace(g, face, wallW, wallD)))
  b.add(Mat.brass(), toFace(hardware[0], face, wallW, wallD))
  if (s.step !== false) {
    b.add(Mat.stone(), toFace(bx(w + 0.7, 0.16, 0.55, s.x, 0.08, 0.3, 2), face, wallW, wallD))
    b.add(Mat.paint('#a35f45'), toFace(bx(w * 0.8, 0.025, 0.4, s.x, 0.18, 0.5, 1), face, wallW, wallD))
  }
}

/* ---------------------------------------------------------------- awnings */
export interface AwningSpec { face?: Face; x: number; w: number; y: number; depth?: number; drop?: number; kind: AwningKind; posts?: boolean }

/** A striped cloth awning: a sagging slope with a scalloped valance, held out on two arms (or posts). */
export function awningGeometry(w: number, depth: number, drop: number): BufferGeometry {
  const slope = new PlaneGeometry(w, 1, Math.max(8, Math.round(w * 4)), 5)
  const p = slope.attributes.position
  const uv = slope.attributes.uv as BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), v = p.getY(i) + 0.5
    const sag = Math.sin((x / w + 0.5) * Math.PI * 4) * 0.025 * v
    p.setXYZ(i, x, -v * drop + sag - 0.02 * Math.sin(v * Math.PI), v * depth)
    uv.setXY(i, x / 3.2, v * 0.2)
  }
  slope.computeVertexNormals()
  // the valance: a hanging band with a scalloped edge, at the front lip
  const val = new PlaneGeometry(w, 0.26, Math.max(12, Math.round(w * 8)), 2)
  const q = val.attributes.position
  const uv2 = val.attributes.uv as BufferAttribute
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = q.getY(i)
    const low = y < 0
    const scallop = low ? -0.07 * Math.abs(Math.sin(x * 4.4)) : 0
    q.setXYZ(i, x, -drop + y + scallop - 0.12, depth + 0.005)
    uv2.setXY(i, x / 3.2, 0.5)
  }
  val.computeVertexNormals()
  return merge([slope, val])
}

export function addAwning(b: Batch, s: AwningSpec, wallW: number, wallD: number) {
  const face = s.face ?? 'front'
  const depth = s.depth ?? 1.5, drop = s.drop ?? 0.6
  const g = place(awningGeometry(s.w, depth, drop), s.x, s.y, 0.04)
  b.add(Mat.cloth(s.kind), toFace(g, face, wallW, wallD))
  const rods: BufferGeometry[] = []
  for (const sgn of [-1, 1]) {
    const px = s.x + sgn * (s.w / 2 - 0.1)
    if (s.posts) rods.push(place(cyl(0.035, 0.04, s.y - drop + 0.1, 6), px, (s.y - drop + 0.1) / 2, depth - 0.05))
    else rods.push(place(cyl(0.025, 0.025, depth * 1.05, 6), px, s.y - drop * 0.55, depth / 2, Math.PI / 2 - 0.2, 0, 0))
  }
  b.add(Mat.metal('#44403b'), ...rods.map((r) => toFace(r, face, wallW, wallD)))
}

export { makeRng, PALETTE }
export type { Color }
