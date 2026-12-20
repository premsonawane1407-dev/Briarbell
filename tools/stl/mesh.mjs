// Mesh helpers for turning the sculpted STL figure into a game-ready character (run with node; nothing here ships to the browser).
import { readFileSync } from 'node:fs'
import { MeshoptSimplifier } from 'meshoptimizer'

/** Binary STL → welded, indexed mesh. The sculpt stands on Z and faces −Y; we want Y up, facing +Z, feet on the ground. */
export function readStl(file) {
  const b = readFileSync(file)
  const n = b.readUInt32LE(80)
  if (84 + n * 50 !== b.length) throw new Error('not a binary STL: ' + file)
  const map = new Map()
  const pos = []
  const idx = new Uint32Array(n * 3)
  let zmin = Infinity
  for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) {
    const o = 84 + i * 50 + 12 + v * 12
    const x = b.readFloatLE(o), y = b.readFloatLE(o + 4), z = b.readFloatLE(o + 8)
    const k = x.toFixed(4) + ',' + y.toFixed(4) + ',' + z.toFixed(4)
    let id = map.get(k)
    if (id === undefined) { id = pos.length / 3; map.set(k, id); pos.push(x, y, z) }
    idx[i * 3 + v] = id
    if (z < zmin) zmin = z
  }
  const V = pos.length / 3
  const p = new Float32Array(V * 3)
  for (let i = 0; i < V; i++) { p[i * 3] = pos[i * 3]; p[i * 3 + 1] = pos[i * 3 + 2] - zmin; p[i * 3 + 2] = -pos[i * 3 + 1] }
  // re-centre in x/z on the middle of the feet-to-head axis (the bounding box centre)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < V; i++) { x0 = Math.min(x0, p[i * 3]); x1 = Math.max(x1, p[i * 3]); z0 = Math.min(z0, p[i * 3 + 2]); z1 = Math.max(z1, p[i * 3 + 2]) }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
  for (let i = 0; i < V; i++) { p[i * 3] -= cx; p[i * 3 + 2] -= cz }
  // flip winding is not needed: the swap of y and z with a sign change keeps orientation (a rotation, not a mirror)
  return { positions: p, indices: idx }
}

/** Drop unused vertices and renumber. */
export function compact(positions, indices) {
  const remap = new Int32Array(positions.length / 3).fill(-1)
  let n = 0
  const out = []
  const idx = new Uint32Array(indices.length)
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i]
    if (remap[v] < 0) { remap[v] = n++; out.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]) }
    idx[i] = remap[v]
  }
  return { positions: new Float32Array(out), indices: idx }
}

export async function simplify(mesh, targetTris, maxError = 0.03) {
  await MeshoptSimplifier.ready
  const [ind, err] = MeshoptSimplifier.simplify(mesh.indices, mesh.positions, 3, targetTris * 3, maxError, [])
  const m = compact(mesh.positions, ind)
  return { ...m, error: err }
}

/** Smooth vertex normals, weighted by triangle area. */
export function normals(positions, indices) {
  const nrm = new Float32Array(positions.length)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    for (const k of [a, b, c]) { nrm[k] += nx; nrm[k + 1] += ny; nrm[k + 2] += nz }
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1
    nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l
  }
  return nrm
}

export function bounds(positions) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], positions[i + k]); mx[k] = Math.max(mx[k], positions[i + k]) }
  return { mn, mx }
}
