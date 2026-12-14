/**
 * A small 2D collision world on the ground plane: circles (trees, the fountain, posts) and oriented boxes (house walls, fences,
 * benches). The heroine is a circle; `resolve` pushes her out of whatever she overlaps. Shapes are bucketed in a grid, so the cost
 * does not grow with the size of the village. Boxes may be switched off (an open gate).
 */
export interface Circle { kind: 'circle'; x: number; z: number; r: number; on: boolean; tag?: string; h: number }
export interface Box { kind: 'box'; x: number; z: number; hw: number; hd: number; cos: number; sin: number; on: boolean; tag?: string; h: number }
export type Shape = Circle | Box

const CELL = 8

export class CollisionWorld {
  private shapes: Shape[] = []
  private grid = new Map<number, Shape[]>()

  private key(cx: number, cz: number) { return (cx + 512) * 1024 + (cz + 512) }

  private insert(s: Shape, minX: number, minZ: number, maxX: number, maxZ: number) {
    for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++) {
      for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
        const k = this.key(cx, cz)
        const l = this.grid.get(k)
        if (l) l.push(s); else this.grid.set(k, [s])
      }
    }
  }

  circle(x: number, z: number, r: number, h = 0, tag?: string): Circle {
    const s: Circle = { kind: 'circle', x, z, r, on: true, tag, h }
    this.shapes.push(s)
    this.insert(s, x - r, z - r, x + r, z + r)
    return s
  }

  /** A box centred on (x, z), half-width hw (local x), half-depth hd (local z), turned by `rot` (radians about y). */
  box(x: number, z: number, hw: number, hd: number, rot = 0, h = 0, tag?: string): Box {
    const s: Box = { kind: 'box', x, z, hw, hd, cos: Math.cos(rot), sin: Math.sin(rot), on: true, tag, h }
    this.shapes.push(s)
    const ex = Math.abs(s.cos) * hw + Math.abs(s.sin) * hd
    const ez = Math.abs(s.sin) * hw + Math.abs(s.cos) * hd
    this.insert(s, x - ex, z - ez, x + ex, z + ez)
    return s
  }

  /** A line of fence: a thin box along a segment. */
  wall(x0: number, z0: number, x1: number, z1: number, thick = 0.25, h = 0, tag?: string): Box {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
    const len = Math.hypot(x1 - x0, z1 - z0)
    return this.box(cx, cz, len / 2, thick / 2, Math.atan2(-(z1 - z0), x1 - x0), h, tag)
  }

  /** Pushes a circle of radius r at (x, z) out of every shape it overlaps. Returns true if it moved. */
  resolve(p: { x: number; z: number }, r: number): boolean {
    let moved = false
    for (let pass = 0; pass < 3; pass++) {
      let any = false
      const seen = new Set<Shape>()
      for (let cx = Math.floor((p.x - r) / CELL); cx <= Math.floor((p.x + r) / CELL); cx++) {
        for (let cz = Math.floor((p.z - r) / CELL); cz <= Math.floor((p.z + r) / CELL); cz++) {
          const l = this.grid.get(this.key(cx, cz))
          if (!l) continue
          for (const s of l) {
            if (!s.on || seen.has(s)) continue
            seen.add(s)
            if (s.kind === 'circle') {
              const dx = p.x - s.x, dz = p.z - s.z
              const d = Math.hypot(dx, dz)
              const min = r + s.r
              if (d < min) {
                const nx = d > 1e-5 ? dx / d : 1, nz = d > 1e-5 ? dz / d : 0
                p.x = s.x + nx * min; p.z = s.z + nz * min
                any = true
              }
            } else {
              // into the box's own frame
              const dx = p.x - s.x, dz = p.z - s.z
              const lx = dx * s.cos - dz * s.sin
              const lz = dx * s.sin + dz * s.cos
              const qx = Math.max(-s.hw, Math.min(s.hw, lx))
              const qz = Math.max(-s.hd, Math.min(s.hd, lz))
              let ox = lx - qx, oz = lz - qz
              let d = Math.hypot(ox, oz)
              if (d < r) {
                if (d < 1e-5) {
                  // centre inside the box: leave by the nearest face
                  const px = s.hw - Math.abs(lx), pz = s.hd - Math.abs(lz)
                  if (px < pz) { ox = Math.sign(lx || 1); oz = 0; d = -px } else { ox = 0; oz = Math.sign(lz || 1); d = -pz }
                  const push = r - d
                  const nlx = lx + ox * push, nlz = lz + oz * push
                  p.x = s.x + nlx * s.cos + nlz * s.sin
                  p.z = s.z - nlx * s.sin + nlz * s.cos
                } else {
                  const push = r - d
                  const nlx = lx + (ox / d) * push, nlz = lz + (oz / d) * push
                  p.x = s.x + nlx * s.cos + nlz * s.sin
                  p.z = s.z - nlx * s.sin + nlz * s.cos
                }
                any = true
              }
            }
          }
        }
      }
      if (!any) break
      moved = true
    }
    return moved
  }

  /** The height of the tallest solid shape over a point (0 if none): the sun's shadows are found by walking a ray over these. */
  topAt(x: number, z: number): number {
    const l = this.grid.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL)))
    if (!l) return 0
    let top = 0
    for (const s of l) {
      if (!s.on || s.h <= top) continue
      if (s.kind === 'circle') {
        if (Math.hypot(x - s.x, z - s.z) <= s.r) top = s.h
      } else {
        const dx = x - s.x, dz = z - s.z
        const lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos
        if (Math.abs(lx) <= s.hw && Math.abs(lz) <= s.hd) top = s.h
      }
    }
    return top
  }

  /** Would a circle of radius r centred here touch any solid shape at all? (The strict test: for finding a place she can stand.) */
  overlaps(x: number, z: number, r: number): boolean {
    const p = { x, z }
    return this.resolve(p, r) && Math.hypot(p.x - x, p.z - z) > 1e-4
  }

  /** Is this point inside any solid shape? */
  blocked(x: number, z: number, r = 0.01): boolean {
    const p = { x, z }
    return this.resolve(p, r) && Math.hypot(p.x - x, p.z - z) > r * 0.5
  }
}
