// Builds the 3D heroine: sculpted STL → simplified, scaled, skinned and painted → a GLB the game loads.
//   node tools/stl/build-heroine3d.mjs [--model refs/model/1.stl] [--photo photo.png] [--out public/character3d/heroine.glb] [--tris 80000]
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { readStl, simplify, normals, bounds } from './mesh.mjs'
import { writeGlb } from './glb.mjs'
import { JOINTS, skinVertex } from './skeleton.mjs'
import { loadPhoto, paintVertex, faceBox } from './paint.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const model = arg('model', 'references/model/1.stl')
const photoFile = arg('photo', 'references/model/b59579a5-fcc3-451a-9ca6-5595259d7ebb.png')
const out = arg('out', 'public/character3d/heroine.glb')
const tris = Number(arg('tris', 80000))
const DOLL_HEIGHT = 1.12 // the game's height for her (see src/character/dollSpec.ts)

console.log('reading', model)
const raw = readStl(model)
const m = await simplify(raw, tris)
const nrm = normals(m.positions, m.indices)
const { mn, mx } = bounds(m.positions)
const height = mx[1] - mn[1]
console.log(`  ${raw.indices.length / 3} → ${m.indices.length / 3} triangles, ${m.positions.length / 3} vertices (simplify error ${m.error.toFixed(5)}), height ${height.toFixed(2)}`)

const photo = loadPhoto(photoFile)
const V = m.positions.length / 3
const joints = new Uint8Array(V * 4), weights = new Float32Array(V * 4), colors = new Uint8Array(V * 4)
const tally = { arm: 0, leg: 0, head: 0, trunk: 0 }
for (let i = 0; i < V; i++) {
  const p = [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]]
  const s = skinVertex(p)
  joints.set(s.bones, i * 4); weights.set(s.weights, i * 4)
  const c = paintVertex(photo, p, [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], s.groups, i)
  colors[i * 4] = Math.round(Math.min(1, c[0]) * 255); colors[i * 4 + 1] = Math.round(Math.min(1, c[1]) * 255); colors[i * 4 + 2] = Math.round(Math.min(1, c[2]) * 255); colors[i * 4 + 3] = 255
  for (const g of Object.keys(tally)) if (s.groups[g] > 0.5) tally[g]++
}
console.log('  vertices by part', tally)

// where her face is, in the sculpt's units (for the expression decals)
const fb = faceBox(photo)
let zFront = -Infinity
for (let i = 0; i < V; i++) {
  const dx = m.positions[i * 3] - fb.center[0], dy = m.positions[i * 3 + 1] - fb.center[1]
  if (Math.hypot(dx, dy) < 2.2) zFront = Math.max(zFront, m.positions[i * 3 + 2])
}

// the sculpt's nose: the front-most vertex near the middle of the face
let nose = [fb.center[0], fb.center[1], -Infinity]
for (let i = 0; i < V; i++) {
  const x = m.positions[i * 3], y = m.positions[i * 3 + 1], z = m.positions[i * 3 + 2]
  if (Math.abs(x - fb.center[0]) < 2.5 && Math.abs(y - fb.center[1]) < 6 && z > nose[2]) nose = [x, y, z]
}

// scale to the game's height; skeleton joints go with it
const k = DOLL_HEIGHT / height
const positions = Float32Array.from(m.positions, (v) => v * k)
const bones = JOINTS.map(([name, parent, w], i) => {
  const pw = parent < 0 ? [0, 0, 0] : JOINTS[parent][2]
  return { name, parent, t: [(w[0] - pw[0]) * k, (w[1] - pw[1]) * k, (w[2] - pw[2]) * k], children: [] }
})
bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].children.push(i) })

mkdirSync(dirname(out), { recursive: true })
const { bytes } = writeGlb(out, {
  positions, normals: nrm, colors, indices: m.indices,
  skin: { joints, weights, bones },
  extras: { scale: k, height: DOLL_HEIGHT, face: { center: [fb.center[0] * k, fb.center[1] * k, zFront * k], width: fb.width * k, height: fb.height * k, nose: nose.map((v) => v * k) } },
})
console.log(`wrote ${out}: ${(bytes / 1024).toFixed(0)} KB, scale ${k.toFixed(5)}, face at`, [fb.center[0] * k, fb.center[1] * k, zFront * k].map((v) => v.toFixed(3)), 'size', (fb.width * k).toFixed(3), 'x', (fb.height * k).toFixed(3))
