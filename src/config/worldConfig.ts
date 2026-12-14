/**
 * The layout of the village, in world units (1 unit ≈ the height of the heroine). x runs east, z runs south, y up; north is -z.
 * It is one compact, connected diorama: a central square with paths branching to the cottage (west), the river (east), the forest
 * (north) and the meadows (south). Everything else in the world reads from here.
 */
export type V2 = [number, number]

export const WORLD = {
  size: 280,
  /** The player can walk this far from the middle of the square. */
  playRadius: 78,
  spawn: { x: 1.2, z: 6.2 },
  plaza: { x: 0, z: 0.5, rx: 12.5, rz: 9.2 },
  fountain: { x: 0, z: -0.4, r: 1.9 },
  cottage: { x: -35, z: 5, rot: Math.PI / 2 },
  river: { width: 5.6, surface: -0.1, bed: -0.75 },
  bridge: { x: 36.8, z: 0.3, length: 12.6, width: 2.5, arch: 0.5 },
}

/** The river's centre line, north to south. */
export const RIVER_LINE: V2[] = [[44, -100], [40, -60], [37.5, -30], [36.5, -8], [37, 12], [40.5, 36], [46, 70], [50, 110]]

/** Walking paths as smooth curves through these points (dirt, with the stones along them). Width is the full width. */
export const PATHS: { name: string; width: number; pts: V2[] }[] = [
  { name: 'west', width: 2.6, pts: [[-11, 1.2], [-17, 3.2], [-23, 2.2], [-28.5, 4.6]] },
  { name: 'east', width: 2.8, pts: [[11, 0.6], [18, -0.8], [25, 1.2], [32, 0.4], [36.6, 0.2]] },
  { name: 'north', width: 2.4, pts: [[0, -13], [1.5, -20], [-2.5, -28], [-1, -38], [-5.5, -48], [-4, -62]] },
  { name: 'south', width: 2.8, pts: [[0, 9.6], [1.5, 17], [-1.5, 26], [-4.5, 36], [-3, 46], [-10, 56]] },
  { name: 'eastfar', width: 2.5, pts: [[36.6, 0.2], [43, 0.8], [50, 3], [58, 3.6], [67, 7]] },
  { name: 'garden', width: 1.5, pts: [[-28.5, 4.6], [-30.6, 4.9], [-31.9, 5.0]] },
]

/** Smooth interpolation through path points (Catmull-Rom), sampled to a polyline. */
export function sampleCurve(pts: V2[], step = 0.6): V2[] {
  const out: V2[] = []
  const p = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))]
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = p(i - 1), p1 = p(i), p2 = p(i + 1), p3 = p(i + 2)
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    const n = Math.max(2, Math.ceil(len / step))
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

export const RIVER_CURVE = sampleCurve(RIVER_LINE, 2)
export const PATH_CURVES = PATHS.map((p) => ({ ...p, curve: sampleCurve(p.pts, 0.5) }))
