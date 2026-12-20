// Prints, for horizontal slices of the figure, where the solid is along x (islands) and how deep it is in z.
// Used to find where the joints are. Usage: node tools/stl/slices.mjs <file.stl> [step]
import { readStl, simplify, bounds } from './mesh.mjs'
const file = process.argv[2]
const step = Number(process.argv[3] ?? 2)
const raw = readStl(file)
const m = await simplify(raw, 60000)
const { mn, mx } = bounds(m.positions)
console.log('height', (mx[1] - mn[1]).toFixed(2), 'x', mn[0].toFixed(1), mx[0].toFixed(1), 'z', mn[2].toFixed(1), mx[2].toFixed(1), 'verts', m.positions.length / 3, 'tris', m.indices.length / 3)
const P = m.positions
for (let y = mx[1]; y >= 0; y -= step) {
  const xs = []
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < step * 0.5) xs.push([P[i], P[i + 2]])
  if (!xs.length) continue
  xs.sort((a, b) => a[0] - b[0])
  const islands = []
  let cur = null
  for (const [x, z] of xs) {
    if (!cur || x - cur.x1 > 1.2) { cur = { x0: x, x1: x, z0: z, z1: z }; islands.push(cur) }
    else { cur.x1 = x; cur.z0 = Math.min(cur.z0, z); cur.z1 = Math.max(cur.z1, z) }
  }
  console.log(String(y.toFixed(1)).padStart(5), islands.map((s) => `[${s.x0.toFixed(1)}..${s.x1.toFixed(1)} z${s.z0.toFixed(1)}..${s.z1.toFixed(1)}]`).join(' '))
}
