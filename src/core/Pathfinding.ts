export interface P2 { x: number; z: number }

/**
 * A small grid A* for "walk over there": she goes round benches, fountains and fences rather than into them. The grid is only as big as
 * the trip (plus a margin), the result is pulled straight wherever the way is clear, and a goal that is itself blocked (a villager's spot,
 * the far side of a bed) is moved to the nearest free cell.
 */
export function findPath(blocked: (x: number, z: number) => boolean, from: P2, to: P2, opts: { cell?: number; margin?: number; maxCells?: number; loose?: (x: number, z: number) => boolean } = {}): P2[] | null {
  const cell = opts.cell ?? 0.4
  const margin = opts.margin ?? 9
  const sightWith = (test: (x: number, z: number) => boolean, a: P2, b: P2) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(d / 0.2))
    for (let i = 1; i <= n; i++) {
      const t = i / n
      if (test(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false
    }
    return true
  }
  const sight = (a: P2, b: P2) => sightWith(blocked, a, b)
  if (sight(from, to)) return [to]

  const x0 = Math.min(from.x, to.x) - margin, z0 = Math.min(from.z, to.z) - margin
  const W = Math.ceil((Math.abs(from.x - to.x) + margin * 2) / cell) + 1
  const H = Math.ceil((Math.abs(from.z - to.z) + margin * 2) / cell) + 1
  if (W * H > (opts.maxCells ?? 120000)) return null
  const cx = (i: number) => x0 + i * cell, cz = (j: number) => z0 + j * cell
  const ix = (x: number) => Math.round((x - x0) / cell), iz = (z: number) => Math.round((z - z0) / cell)
  const blockedCell = new Int8Array(W * H).fill(-1) // -1 unknown, 0 free, 1 blocked
  const isBlocked = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= W || j >= H) return true
    const k = j * W + i
    if (blockedCell[k] < 0) blockedCell[k] = blocked(cx(i), cz(j)) ? 1 : 0
    return blockedCell[k] === 1
  }

  let si = ix(from.x), sj = iz(from.z)
  // she may be standing somewhere the grid calls blocked (a tight spot she squeezed into): start from the nearest free cell, after a first step to it
  let escape: P2 | null = null
  if (isBlocked(si, sj)) {
    let bd = Infinity, bi2 = si, bj2 = sj
    for (let r = 1; r < 10; r++) {
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r || isBlocked(si + di, sj + dj)) continue
        const d = Math.hypot(cx(si + di) - from.x, cz(sj + dj) - from.z)
        // the way out must be one she can actually take (the loose test lets her squeeze along a tight slot, but not through a wall)
        if (d < bd && (!opts.loose || sightWith(opts.loose, from, { x: cx(si + di), z: cz(sj + dj) }))) { bd = d; bi2 = si + di; bj2 = sj + dj }
      }
      if (bd < Infinity) break
    }
    if (bd === Infinity) return null
    si = bi2; sj = bj2
    escape = { x: cx(si), z: cz(sj) }
  }
  let gi = ix(to.x), gj = iz(to.z)
  const goalMoved = isBlocked(gi, gj)
  if (goalMoved) {
    // the nearest free cell to the goal
    let found = false
    let bi = gi, bj = gj
    for (let r = 1; r < 8 && !found; r++) {
      let best = Infinity
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
        if (isBlocked(gi + di, gj + dj)) continue
        const d = Math.hypot(cx(gi + di) - to.x, cz(gj + dj) - to.z)
        if (d < best) { best = d; found = true; bi = gi + di; bj = gj + dj }
      }
    }
    if (!found) return null
    gi = bi; gj = bj
  }

  const N = W * H
  const g = new Float32Array(N).fill(Infinity)
  const came = new Int32Array(N).fill(-1)
  const closed = new Uint8Array(N)
  // a binary heap of [f, index]
  const heap: number[] = [], hf: number[] = []
  const push = (idx: number, f: number) => {
    let i = heap.length
    heap.push(idx); hf.push(f)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (hf[p] <= hf[i]) break
      ;[heap[p], heap[i]] = [heap[i], heap[p]]; [hf[p], hf[i]] = [hf[i], hf[p]]
      i = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!, lf = hf.pop()!
    if (heap.length) {
      heap[0] = last; hf[0] = lf
      let i = 0
      for (;;) {
        const l = i * 2 + 1, r = l + 1
        let m = i
        if (l < heap.length && hf[l] < hf[m]) m = l
        if (r < heap.length && hf[r] < hf[m]) m = r
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i], heap[m]]; [hf[m], hf[i]] = [hf[i], hf[m]]
        i = m
      }
    }
    return top
  }
  const h = (i: number, j: number) => Math.hypot(i - gi, j - gj)
  const s = sj * W + si, goal = gj * W + gi
  g[s] = 0
  push(s, h(si, sj))
  let reached = false
  while (heap.length) {
    const cur = pop()
    if (closed[cur]) continue
    closed[cur] = 1
    if (cur === goal) { reached = true; break }
    const ci = cur % W, cj = (cur / W) | 0
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue
      const ni = ci + di, nj = cj + dj
      if (isBlocked(ni, nj)) continue
      if (di && dj && (isBlocked(ci + di, cj) || isBlocked(ci, cj + dj))) continue
      const k = nj * W + ni
      if (closed[k]) continue
      const ng = g[cur] + (di && dj ? 1.4142 : 1)
      if (ng < g[k]) { g[k] = ng; came[k] = cur; push(k, ng + h(ni, nj)) }
    }
  }
  if (!reached) return null

  const raw: P2[] = []
  for (let k = goal; k !== -1; k = came[k]) raw.push({ x: cx(k % W), z: cz((k / W) | 0) })
  raw.reverse()
  raw[raw.length - 1] = { x: cx(gi), z: cz(gj) }
  // pull the string: from each point, skip ahead to the furthest one that can be seen directly
  const out: P2[] = escape ? [escape] : []
  let a: P2 = escape ?? from
  let i = 0
  while (i < raw.length) {
    let far = i
    for (let k = raw.length - 1; k > i; k--) if (sight(a, raw[k])) { far = k; break }
    out.push(raw[far])
    a = raw[far]
    i = far + 1
  }
  // end exactly on the asked-for point when the goal was free (otherwise on the nearest free cell to it)
  if (out.length && !goalMoved) out[out.length - 1] = to
  return out
}
