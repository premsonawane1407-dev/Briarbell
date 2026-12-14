import type { Experience } from '../core/Experience'

/**
 * Development check: floods outward from where she starts, over every spot a body of her size can stand, and reports each interaction
 * and neighbour that she could not walk up to. Run `village.audit()` in the console after changing a layout.
 */
export function auditReachability(exp: Experience, opts: { cell?: number } = {}) {
  const h = exp.heroine
  const col = exp.world.collision
  const gate = exp.village.cottage.gate
  const wasOpen = gate.open
  gate.setOpen(true)
  const can = (x: number, z: number) => h.walkable.every((w) => w(x, z)) && !col.overlaps(x, z, h.radius + 0.01)
  const c = opts.cell ?? 0.4
  const x0 = -70, z0 = -80, W = Math.ceil(150 / c), H = Math.ceil(175 / c)
  const free = new Uint8Array(W * H)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) free[j * W + i] = can(x0 + i * c, z0 + j * c) ? 1 : 0
  const seen = new Uint8Array(W * H)
  const spawn = { x: 1.2, z: 6.2 }
  const si = Math.round((spawn.x - x0) / c), sj = Math.round((spawn.z - z0) / c)
  const stack: number[] = [sj * W + si]
  seen[sj * W + si] = 1
  while (stack.length) {
    const k = stack.pop()!
    const i = k % W, j = (k / W) | 0
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue
      const ni = i + a, nj = j + b
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue
      const n = nj * W + ni
      if (seen[n] || !free[n]) continue
      seen[n] = 1
      stack.push(n)
    }
  }
  const reach = (x: number, z: number, r: number) => {
    const m = Math.ceil(r / c)
    for (let dj = -m; dj <= m; dj++) for (let di = -m; di <= m; di++) {
      if (Math.hypot(di * c, dj * c) > r) continue
      const i = Math.round((x - x0) / c) + di, j = Math.round((z - z0) / c) + dj
      if (i >= 0 && j >= 0 && i < W && j < H && seen[j * W + i]) return true
    }
    return false
  }
  const problems: string[] = []
  for (const it of exp.interactions.all()) {
    if (it.id === 'train') continue
    const s = typeof it.stand === 'function' ? it.stand() : it.stand
    const ok = s ? reach(s.x, s.z, 0.5) : reach(it.x, it.z, it.radius * 0.7)
    if (!ok) problems.push(`${it.id}: ${s ? 'stand point' : 'target'} at (${(s ?? it).x.toFixed(1)}, ${(s ?? it).z.toFixed(1)}) cannot be reached`)
  }
  for (const [id, v] of Object.entries(exp.life.villagers)) if (!reach(v.pos.x, v.pos.z, 2.0)) problems.push(`villager ${id} at (${v.pos.x.toFixed(1)}, ${v.pos.z.toFixed(1)}) cannot be reached`)
  gate.setOpen(wasOpen)
  return { reachableCells: seen.reduce((a, b) => a + b, 0), problems }
}
