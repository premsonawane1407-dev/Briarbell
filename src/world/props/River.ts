import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3, type WebGLProgramParametersWithUniforms,
} from 'three'
import { cyl, place, tint } from '../../art/geometry'
import { Mat, patchHandmade } from '../../art/materials'
import { Globals } from '../../core/Globals'
import type { Clock } from '../../core/Clock'
import { RIVER_CURVE, WORLD } from '../../config/worldConfig'
import { clamp } from '../../art/noise'
import { heightAt } from '../heightfield'
import type { WorldContext } from '../WorldContext'
import { Batch } from './Batch'
import { bx } from './parts'

/**
 * The river: a flat ribbon of "paper" water along the carved bed. Its colour comes from how deep it is there (shallow and foamy at the
 * banks, deep in the middle), with strips of lighter and darker paper sliding downstream in steps, and little glints that flicker.
 */
export function buildRiver(world: WorldContext) {
  const curve = RIVER_CURVE
  const half = WORLD.river.width / 2 + 4.5
  const cols = 11
  const pos: number[] = [], col: number[] = [], idx: number[] = []
  const y = WORLD.river.surface
  for (let i = 0; i < curve.length; i++) {
    const [x, z] = curve[i]
    const a = curve[Math.max(0, i - 1)], b = curve[Math.min(curve.length - 1, i + 1)]
    let tx = b[0] - a[0], tz = b[1] - a[1]
    const l = Math.hypot(tx, tz) || 1
    tx /= l; tz /= l
    const nx = -tz, nz = tx
    for (let k = 0; k < cols; k++) {
      const o = ((k / (cols - 1)) * 2 - 1) * half
      const px = x + nx * o, pz = z + nz * o
      pos.push(px, y, pz)
      col.push(clamp(y - heightAt(px, pz), 0, 1.2), 0, 0)
    }
  }
  for (let i = 0; i < curve.length - 1; i++) for (let k = 0; k < cols - 1; k++) {
    const a = i * cols + k, b = a + 1, c = a + cols, d = c + 1
    idx.push(a, b, c, b, d, c)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setIndex(idx)

  const uWaterT = { value: 0 }
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0, side: DoubleSide })
  patchHandmade(mat, { tone: 0.0, wet: false })
  const base = mat.onBeforeCompile
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, r) => {
    base.call(mat, shader, r)
    shader.uniforms.uWaterT = uWaterT
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uWaterT;
float hmHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `
{
  float depth = vColor.r;
  vec2 p = vHmWorld.xz;
  float n1 = texture2D(uTone, p * vec2(0.06, 0.045) + vec2(0.0, -uWaterT * 0.05)).r;
  float n2 = texture2D(uTone, p * vec2(0.17, 0.11) + vec2(0.31, -uWaterT * 0.1)).r;
  float band = fract(n1 * 3.4 + n2 * 1.9);
  float crest = smoothstep(0.78, 0.82, band) - smoothstep(0.88, 0.93, band);
  vec3 deep = vec3(0.27, 0.43, 0.49);
  vec3 shallow = vec3(0.50, 0.70, 0.68);
  vec3 c = mix(shallow, deep, smoothstep(0.0, 0.62, depth));
  c *= mix(1.0, 0.9, step(0.5, band) * 0.6);
  c += crest * vec3(0.2, 0.24, 0.2);
  float foam = 1.0 - smoothstep(0.015, 0.2, depth + (n2 - 0.5) * 0.14);
  c = mix(c, vec3(0.93, 0.95, 0.88), foam * 0.9);
  float cell = hmHash(floor(p * 5.0) + floor(uWaterT * 2.0));
  c += step(0.987, cell) * 0.45 * (1.0 - foam);
  diffuseColor.rgb = c;
}`)
  }
  mat.customProgramCacheKey = () => 'river'
  const mesh = new Mesh(g, mat)
  mesh.receiveShadow = true
  mesh.name = 'river'
  mesh.renderOrder = -1
  world.add(mesh)
  world.update({ update: (_dt: number, clock: Clock) => { uWaterT.value = Math.floor(clock.elapsed * 6) / 6 } })
  void Globals

  return { mesh, bridge: buildBridge(world) }
}

/** A humped wooden footbridge on stone abutments, with rails and lanterns. The path crosses the river on it. */
export function buildBridge(world: WorldContext) {
  const { x: x0, z: z0, length: L, width: W, arch } = WORLD.bridge
  const e0 = heightAt(x0 - L / 2, z0), e1 = heightAt(x0 + L / 2, z0)
  const deckY = (x: number) => {
    const t = clamp((x - (x0 - L / 2)) / L)
    return e0 + (e1 - e0) * t + 0.14 + arch * 4 * t * (1 - t)
  }
  const slopeAt = (x: number) => (deckY(x + 0.05) - deckY(x - 0.05)) / 0.1
  const b = new Batch()
  const planks: BufferGeometry[] = [], beams: BufferGeometry[] = [], rails: BufferGeometry[] = [], posts: BufferGeometry[] = []
  const n = Math.round(L / 0.3)
  for (let i = 0; i < n; i++) {
    const x = x0 - L / 2 + (i + 0.5) * (L / n)
    const ang = Math.atan(slopeAt(x))
    planks.push(place(bx(L / n - 0.02, 0.07, W + (i % 3) * 0.02, 0, 0, 0, 1.2), x, deckY(x), z0, 0, 0, ang))
  }
  const seg = 24
  for (const sz of [-1, 1]) {
    for (let i = 0; i < seg; i++) {
      const xa = x0 - L / 2 + (i / seg) * L, xb = x0 - L / 2 + ((i + 1) / seg) * L
      const xm = (xa + xb) / 2
      const len = Math.hypot(xb - xa, deckY(xb) - deckY(xa))
      const ang = Math.atan2(deckY(xb) - deckY(xa), xb - xa)
      beams.push(place(bx(len + 0.04, 0.22, 0.14, 0, 0, 0, 1.4), xm, deckY(xm) - 0.16, z0 + sz * (W / 2 - 0.12), 0, 0, ang))
      rails.push(place(bx(len + 0.04, 0.08, 0.1, 0, 0, 0, 1.4), xm, deckY(xm) + 0.98, z0 + sz * (W / 2 - 0.03), 0, 0, ang))
      rails.push(place(bx(len + 0.04, 0.06, 0.06, 0, 0, 0, 1.4), xm, deckY(xm) + 0.55, z0 + sz * (W / 2 - 0.03), 0, 0, ang))
    }
    const pn = 11
    for (let i = 0; i <= pn; i++) {
      const x = x0 - L / 2 + (i / pn) * L
      posts.push(place(bx(0.13, 1.1, 0.13, 0, 0.55, 0, 1.4), x, deckY(x), z0 + sz * (W / 2 - 0.03), 0, 0, 0))
    }
  }
  b.add(Mat.wood('bare'), ...planks)
  b.add(Mat.wood('dark'), ...beams, ...rails, ...posts)
  // stone abutments and a lantern on each end post
  const stones: BufferGeometry[] = []
  for (const sgn of [-1, 1]) {
    const xe = x0 + sgn * (L / 2 - 0.5)
    stones.push(bx(1.5, 1.4, W + 0.6, xe, (deckY(xe) - 0.1) / 2 - 0.5, z0, 2.2))
  }
  b.add(Mat.stone(), ...stones)
  const lanterns: BufferGeometry[] = []
  for (const sgn of [-1, 1]) for (const sz of [-1, 1]) {
    const x = x0 + sgn * (L / 2)
    lanterns.push(place(bx(0.2, 0.26, 0.2, 0, 0, 0, 1), x, deckY(x) + 1.25, z0 + sz * (W / 2 - 0.03)))
  }
  b.add(Mat.windowGlow(), ...lanterns)
  b.add(Mat.metal('#37342f'), ...lanterns.map((_, i) => {
    const sgn = i < 2 ? -1 : 1, sz = i % 2 ? 1 : -1
    const x = x0 + sgn * (L / 2)
    return place(cyl(0.05, 0.14, 0.12, 4), x, deckY(x) + 1.45, z0 + sz * (W / 2 - 0.03))
  }))
  const group: Group = b.build({ name: 'bridge' })
  world.add(group)

  const onDeck = (x: number, z: number) => Math.abs(x - x0) <= L / 2 && Math.abs(z - z0) <= W / 2 - 0.02
  world.decks.push((x, z) => (onDeck(x, z) ? deckY(x) + 0.04 : null))
  // the rails stop her leaning out over the water
  for (const sz of [-1, 1]) world.collision.wall(x0 - L / 2 + 0.9, z0 + sz * (W / 2 + 0.02), x0 + L / 2 - 0.9, z0 + sz * (W / 2 + 0.02), 0.1, 1.0, 'rail')
  world.terrain.addSurfacePatch('wood', onDeck)
  void Color, void Vector3, void tint
  return { x: x0, z: z0, length: L, width: W, deckY, onDeck }
}
