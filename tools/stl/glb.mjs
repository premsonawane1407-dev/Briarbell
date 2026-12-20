// A small binary glTF (GLB) writer: one skinned mesh with vertex colours, optional bone hierarchy. Bones have identity rotation at rest,
// so a bone's local rotation axes are the world axes: easy to drive from code.
import { writeFileSync } from 'node:fs'

const pad4 = (n) => (n + 3) & ~3

export function writeGlb(file, { positions, normals, colors, uvs, indices, skin, extras }) {
  const chunks = []
  const views = []
  const accessors = []
  let offset = 0
  const addView = (buf, target) => {
    const bytes = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength)
    const start = pad4(offset)
    chunks.push(Buffer.alloc(start - offset), bytes)
    offset = start + bytes.length
    views.push({ buffer: 0, byteOffset: start, byteLength: bytes.length, ...(target ? { target } : {}) })
    return views.length - 1
  }
  const addAcc = (view, componentType, count, type, extra = {}) => { accessors.push({ bufferView: view, componentType, count, type, ...extra }); return accessors.length - 1 }

  const n = positions.length / 3
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], positions[i * 3 + k]); mx[k] = Math.max(mx[k], positions[i * 3 + k]) }
  const attrs = {}
  attrs.POSITION = addAcc(addView(positions, 34962), 5126, n, 'VEC3', { min: mn, max: mx })
  if (normals) attrs.NORMAL = addAcc(addView(normals, 34962), 5126, n, 'VEC3')
  if (uvs) attrs.TEXCOORD_0 = addAcc(addView(uvs, 34962), 5126, n, 'VEC2')
  if (colors) attrs.COLOR_0 = addAcc(addView(colors, 34962), 5121, n, 'VEC4', { normalized: true })
  if (skin) {
    attrs.JOINTS_0 = addAcc(addView(skin.joints, 34962), 5121, n, 'VEC4')
    attrs.WEIGHTS_0 = addAcc(addView(skin.weights, 34962), 5126, n, 'VEC4')
  }
  const useShort = n < 65536
  const idx = useShort ? Uint16Array.from(indices) : Uint32Array.from(indices)
  const indexAcc = addAcc(addView(idx, 34963), useShort ? 5123 : 5125, indices.length, 'SCALAR')

  const nodes = [{ name: 'Body', mesh: 0 }]
  const gltf = {
    asset: { version: '2.0', generator: 'little-things-village/tools/stl' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes: [{ name: 'Heroine', primitives: [{ attributes: attrs, indices: indexAcc, material: 0 }] }],
    materials: [{ name: 'cloth', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }],
  }
  if (extras) gltf.extras = extras
  if (skin) {
    // bone nodes follow the body node; parents are given by index into skin.bones
    const base = nodes.length
    skin.bones.forEach((b, i) => nodes.push({ name: b.name, translation: b.t, ...(b.children?.length ? { children: b.children.map((c) => base + c) } : {}) }))
    const roots = skin.bones.map((b, i) => (b.parent < 0 ? base + i : -1)).filter((i) => i >= 0)
    gltf.scenes[0].nodes.push(...roots)
    // inverse bind matrices: bones have identity rotation, so each is a translation by minus the bone's world position
    const world = skin.bones.map(() => [0, 0, 0])
    skin.bones.forEach((b, i) => { const p = b.parent < 0 ? [0, 0, 0] : world[b.parent]; world[i] = [p[0] + b.t[0], p[1] + b.t[1], p[2] + b.t[2]] })
    const ibm = new Float32Array(skin.bones.length * 16)
    world.forEach((w, i) => { ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1], i * 16) })
    const ibmAcc = addAcc(addView(ibm), 5126, skin.bones.length, 'MAT4')
    gltf.skins = [{ joints: skin.bones.map((_, i) => base + i), inverseBindMatrices: ibmAcc, skeleton: roots[0] }]
    nodes[0].skin = 0
  }
  gltf.buffers = [{ byteLength: offset }]
  gltf.bufferViews = views
  gltf.accessors = accessors

  const json = Buffer.from(JSON.stringify(gltf), 'utf8')
  const jsonPadded = Buffer.concat([json, Buffer.alloc(pad4(json.length) - json.length, 0x20)])
  const bin = Buffer.concat(chunks)
  const binPadded = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length)])
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonPadded.length + 8 + binPadded.length, 8)
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonPadded.length, 0); jh.writeUInt32LE(0x4e4f534a, 4)
  const bh = Buffer.alloc(8); bh.writeUInt32LE(binPadded.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  writeFileSync(file, Buffer.concat([header, jh, jsonPadded, bh, binPadded]))
  return { bytes: 12 + 8 + jsonPadded.length + 8 + binPadded.length }
}
