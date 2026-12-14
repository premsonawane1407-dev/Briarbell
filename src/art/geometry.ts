import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, Matrix4, Quaternion, Shape,
  TubeGeometry, Vector3, BoxGeometry, PlaneGeometry, SphereGeometry, type ExtrudeGeometryOptions,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { noise2 } from './noise'
import { makeRng } from './rng'

/**
 * Hand-made geometry. Nothing here is a perfect primitive: edges wander, walls lean, blobs are lumpy, the way a thing is when a person
 * cut and glued it. Every function takes a seed, so the same call always makes the same wobble.
 */

/** Gives a geometry a vertex colour attribute (white if it had none), so different geometries can be merged. */
export function ensureColor(g: BufferGeometry, color?: Color | string | number): BufferGeometry {
  const n = g.attributes.position.count
  if (!g.attributes.color || color !== undefined) {
    const c = new Color(color ?? 0xffffff)
    const a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
    g.setAttribute('color', new BufferAttribute(a, 3))
  }
  return g
}

/** Multiplies the vertex colours by a colour, and by a little per-vertex mottle. */
export function tint(g: BufferGeometry, color: Color | string | number, mottle = 0, seed = 1): BufferGeometry {
  ensureColor(g)
  const c = new Color(color)
  const col = g.attributes.color as BufferAttribute
  const pos = g.attributes.position
  for (let i = 0; i < col.count; i++) {
    const m = mottle ? 1 + noise2(pos.getX(i) * 3.1 + seed * 7, pos.getY(i) * 3.1 + pos.getZ(i) * 2.3) * mottle : 1
    col.setXYZ(i, col.getX(i) * c.r * m, col.getY(i) * c.g * m, col.getZ(i) * c.b * m)
  }
  return g
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  const prepared = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p
    ensureColor(g)
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    return g
  })
  const out = mergeGeometries(prepared, false)
  if (!out) throw new Error('merge failed')
  return out
}

/** Planar UVs from world-ish position and the dominant normal, so a texture keeps one real-world scale on every face. */
export function worldUV(g: BufferGeometry, unitsPerTile = 2): BufferGeometry {
  const pos = g.attributes.position
  const nor = g.attributes.normal
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i))
    let u: number, v: number
    if (ny >= nx && ny >= nz) { u = pos.getX(i); v = pos.getZ(i) }
    else if (nx >= nz) { u = pos.getZ(i); v = pos.getY(i) }
    else { u = pos.getX(i); v = pos.getY(i) }
    uv[i * 2] = u / unitsPerTile
    uv[i * 2 + 1] = v / unitsPerTile
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  return g
}

/** Moves every vertex a little, by smooth noise: a wall that is not quite flat, a roof that sags. */
export function wobble(g: BufferGeometry, amp = 0.05, freq = 1.2, seed = 1): BufferGeometry {
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    pos.setXYZ(
      i,
      x + noise2(y * freq + seed * 3.1, z * freq + seed) * amp,
      y + noise2(x * freq + seed * 5.3, z * freq - seed) * amp * 0.6,
      z + noise2(x * freq - seed * 2.7, y * freq + seed * 1.9) * amp,
    )
  }
  g.computeVertexNormals()
  return g
}

/** A box whose edges wander: subdivided, then wobbled. UVs are in world scale. */
export function crookedBox(w: number, h: number, d: number, o: { amp?: number; seed?: number; seg?: number; uv?: number; baseAtZero?: boolean } = {}): BufferGeometry {
  const seg = o.seg ?? Math.max(2, Math.round(Math.max(w, h, d) / 1.4))
  const g = new BoxGeometry(w, h, d, seg, Math.max(2, Math.round(h / 1.4)), seg)
  if (o.baseAtZero) g.translate(0, h / 2, 0)
  wobble(g, o.amp ?? 0.04, 0.9, o.seed ?? 1)
  return worldUV(g, o.uv ?? 2.4)
}

/** A lumpy sphere: foliage, a stone, a flower head, a loaf. */
export function lumpy(radius: number, detail = 1, amp = 0.18, seed = 1, squash = 1): BufferGeometry {
  // weld the facets first, so the lumps can be shaded smoothly (an icosahedron comes with flat faces)
  const raw = new IcosahedronGeometry(radius, detail)
  raw.deleteAttribute('normal')
  raw.deleteAttribute('uv')
  const g = mergeVertices(raw, 1e-4)
  const pos = g.attributes.position
  const v = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const n = noise2(v.x * 1.7 / radius + seed * 9.1, v.y * 1.7 / radius + v.z * 1.3 / radius + seed) * amp + noise2(v.z * 3.1 / radius - seed, v.x * 3.1 / radius) * amp * 0.5
    v.multiplyScalar(1 + n)
    v.y *= squash
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

/** A tapered, slightly bent stem or trunk along a curve. */
export function branch(points: Vector3[], r0: number, r1: number, seg = 8, radial = 6): BufferGeometry {
  const curve = new CatmullRomCurve3(points)
  const g = new TubeGeometry(curve, seg, 1, radial, false)
  const pos = g.attributes.position
  const frames = seg + 1
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / (radial + 1))
    const t = ring / (frames - 1)
    const c = curve.getPointAt(Math.min(1, t))
    const r = r0 + (r1 - r0) * t
    const dx = pos.getX(i) - c.x, dy = pos.getY(i) - c.y, dz = pos.getZ(i) - c.z
    const len = Math.hypot(dx, dy, dz) || 1
    pos.setXYZ(i, c.x + (dx / len) * r, c.y + (dy / len) * r, c.z + (dz / len) * r)
  }
  g.computeVertexNormals()
  return g
}

export function cyl(rTop: number, rBottom: number, h: number, radial = 10, seed = 1, amp = 0.0): BufferGeometry {
  const g = new CylinderGeometry(rTop, rBottom, h, radial, 2)
  if (amp) wobble(g, amp, 1.4, seed)
  return g
}

/** Extrudes a flat outline into a thin piece, with a small bevel: cut card, plank, tile. */
export function slab(shape: Shape, depth: number, bevel = 0.01, curve = 8): BufferGeometry {
  const o: ExtrudeGeometryOptions = { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: curve }
  return new ExtrudeGeometry(shape, o)
}

export function roundedRectShape(w: number, h: number, r: number): Shape {
  const s = new Shape()
  const x = -w / 2, y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y)
  return s
}

/** An arched door/window opening: rectangle with a round top. */
export function archShape(w: number, h: number): Shape {
  const s = new Shape()
  const r = w / 2
  s.moveTo(-r, 0)
  s.lineTo(r, 0)
  s.lineTo(r, h - r)
  s.absarc(0, h - r, r, 0, Math.PI, false)
  s.lineTo(-r, 0)
  return s
}

/** Transforms a geometry into place (so parts can be built at the origin and merged). */
export function place(g: BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1): BufferGeometry {
  const m = new Matrix4()
  const e = { x: rx, y: ry, z: rz }
  const sc = typeof s === 'number' ? [s, s, s] : s
  const quat = new Quaternion()
  const qx = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), e.x)
  const qy = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), e.y)
  const qz = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), e.z)
  quat.multiply(qy).multiply(qx).multiply(qz)
  m.compose(new Vector3(x, y, z), quat, new Vector3(sc[0], sc[1], sc[2]))
  g.applyMatrix4(m)
  return g
}

/**
 * A gabled roof over a w × d footprint (ridge along x). Two slanted slabs with overhang and thickness, a ridge cap, and the two
 * triangular gable ends. Returns the roof pieces (to wear the roof material) and the gable fill (to wear the wall material).
 */
export function gableRoof(w: number, d: number, rise: number, o: { overhang?: number; thick?: number; seed?: number; eave?: number } = {}): { roof: BufferGeometry; gable: BufferGeometry; ridgeY: number } {
  const ov = o.overhang ?? 0.5
  const th = o.thick ?? 0.16
  const seed = o.seed ?? 1
  // a hair above the wall top so the slab's underside meets the wall instead of sinking into it
  const lift = 0.06
  const slope = Math.atan2(rise, d / 2)
  const len = Math.hypot(rise, d / 2) + ov / Math.cos(slope)
  const make = (sgn: number) => {
    const g = new BoxGeometry(w + ov * 2, th, len, Math.max(2, Math.round(w / 1.2)), 1, 6)
    wobble(g, 0.028, 1.1, seed + sgn)
    // the slab lies out from the ridge along +z (or -z) and is tipped DOWN toward the eave: rotateX turns +z toward -y for a positive angle
    g.translate(0, 0, sgn * len / 2)
    g.rotateX(sgn * slope)
    g.translate(0, rise + lift, 0)
    return worldUV(g, 2.2)
  }
  const roof = merge([make(1), make(-1)])
  // ridge cap
  const ridge = new CylinderGeometry(0.1, 0.1, w + ov * 2 + 0.1, 8)
  ridge.rotateZ(Math.PI / 2)
  ridge.translate(0, rise + lift + th * 0.5, 0)
  worldUV(ridge, 1)
  const roofAll = merge([roof, ridge])
  // gable ends
  const tri = new Shape()
  tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rise); tri.lineTo(-d / 2, 0)
  const ends = [-1, 1].map((s) => {
    const g = new ExtrudeGeometry(tri, { depth: 0.14, bevelEnabled: false })
    g.rotateY(Math.PI / 2)
    g.translate(s * (w / 2 - 0.07), 0, 0)
    return g
  })
  const gable = merge(ends)
  worldUV(gable, 2.4)
  return { roof: roofAll, gable, ridgeY: rise }
}

/** A flat card (paper-cut shapes): a plane with its origin at the bottom centre. */
export function card(w: number, h: number, segW = 1, segH = 1): BufferGeometry {
  const g = new PlaneGeometry(w, h, segW, segH)
  g.translate(0, h / 2, 0)
  return g
}

export function ball(r: number, ws = 12, hs = 9): BufferGeometry {
  return new SphereGeometry(r, ws, hs)
}

export function disposeGeometry(g: BufferGeometry) {
  g.dispose()
}

export { makeRng }
