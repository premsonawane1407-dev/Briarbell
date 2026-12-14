import { clamp, fbm2, lerp, smoothstep } from '../art/noise'
import { PATH_CURVES, RIVER_CURVE, WORLD, type V2 } from '../config/worldConfig'

/** Distance from a point to the nearest part of a polyline. */
export function distToCurve(x: number, z: number, curve: V2[]): number {
  let best = Infinity
  for (let i = 0; i < curve.length - 1; i++) {
    const [ax, az] = curve[i], [bx, bz] = curve[i + 1]
    const dx = bx - ax, dz = bz - az
    const l2 = dx * dx + dz * dz
    const t = l2 ? clamp(((x - ax) * dx + (z - az) * dz) / l2) : 0
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t))
    if (d < best) best = d
  }
  return best
}

export const riverDistance = (x: number, z: number) => distToCurve(x, z, RIVER_CURVE)

/** The nearest path's distance (minus its half width): negative on the path itself. */
export function pathEdgeDistance(x: number, z: number): number {
  let best = Infinity
  for (const p of PATH_CURVES) best = Math.min(best, distToCurve(x, z, p.curve) - p.width / 2)
  return best
}

/**
 * The ground's height anywhere. Gently rolling meadow in the middle, flat where the village stands (the square and its shops are
 * level, because a hand-made set is built on a table), a raised plot for the cottage, a carved river, and hills that rise round the
 * edge to hide the world's end.
 */
export function heightAt(x: number, z: number): number {
  const r = Math.hypot(x, z * 0.92)
  let h = fbm2(x * 0.021 + 3.3, z * 0.021 - 5.1, 3) * 1.5 + fbm2(x * 0.09 + 1.1, z * 0.09 + 7.4, 2) * 0.22
  // the ring of hills
  const outer = smoothstep(54, 118, r)
  h += outer * (6 + 11 * (fbm2(x * 0.011 - 7, z * 0.011 + 2.4, 3) * 0.5 + 0.5))
  // the forest to the north rises a little
  h += smoothstep(-26, -52, z) * 1.6 * (0.6 + 0.4 * fbm2(x * 0.05, z * 0.05, 2))
  // the village is level
  const core = 1 - smoothstep(22, 34, Math.hypot(x * 0.92, z))
  h = lerp(h, fbm2(x * 0.5, z * 0.5, 2) * 0.035, core)
  // the cottage's plot is a little higher than the lane
  const cx = WORLD.cottage.x, cz = WORLD.cottage.z
  const plot = 1 - smoothstep(10, 17, Math.hypot(x - cx, (z - cz) * 1.15))
  h = lerp(h, 0.5 + fbm2(x * 0.4, z * 0.4, 2) * 0.03, plot)
  // the river: a bed with soft banks
  const d = riverDistance(x, z)
  const half = WORLD.river.width / 2
  const bank = 1 - smoothstep(half * 0.7, half + 3.6, d)
  const bed = WORLD.river.bed + 0.18 * fbm2(x * 0.3, z * 0.3, 2)
  h = lerp(h, Math.min(h, bed), smoothstep(0, 1, bank) * smoothstep(0.0, 0.55, bank + 0.15))
  // walking paths press the ground a touch
  const pe = pathEdgeDistance(x, z)
  if (pe < 0.4) h -= 0.035 * (1 - smoothstep(-0.4, 0.4, pe))
  return h
}

/** Surface normal by sampling. */
export function normalAt(x: number, z: number, out: { x: number; y: number; z: number }) {
  const e = 0.3
  const hx = heightAt(x + e, z) - heightAt(x - e, z)
  const hz = heightAt(x, z + e) - heightAt(x, z - e)
  const l = Math.hypot(hx, 2 * e, hz)
  out.x = -hx / l; out.y = (2 * e) / l; out.z = -hz / l
}

export function isWater(x: number, z: number): boolean {
  return riverDistance(x, z) < WORLD.river.width * 0.5 && heightAt(x, z) < WORLD.river.surface
}
