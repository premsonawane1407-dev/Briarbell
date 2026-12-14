import {
  Color, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, SphereGeometry, Vector2, type BufferGeometry, type WebGLProgramParametersWithUniforms,
} from 'three'
import { ball, lumpy, merge, place, tint, worldUV } from '../../art/geometry'
import { Mat, patchHandmade } from '../../art/materials'
import { makeRng } from '../../art/rng'
import type { Clock } from '../../core/Clock'
import { WORLD } from '../../config/worldConfig'
import { heightAt } from '../heightfield'
import type { WorldContext } from '../WorldContext'
import { Batch } from './Batch'

const lathe = (pts: [number, number][], seg = 28) => {
  const g = new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg)
  g.computeVertexNormals()
  return worldUV(g, 2.2)
}

/**
 * The fountain at the heart of the square: a round stone basin, a two-tier bowl on a column, and a small glazed bird at the top.
 * Water falls in stepped droplets; rings spread on the surface below.
 */
export function buildFountain(world: WorldContext) {
  const { x, z } = WORLD.fountain
  const y0 = heightAt(x, z)
  const b = new Batch()
  b.add(Mat.stoneLight(),
    lathe([[2.3, 0], [2.3, 0.62], [2.12, 0.74], [1.82, 0.74], [1.78, 0.62], [1.78, 0.08], [0.0, 0.08]], 36),
    lathe([[0.62, 0.08], [0.55, 0.5], [0.3, 0.9], [0.26, 1.3], [0.34, 1.42], [0.9, 1.52], [0.92, 1.66], [0.82, 1.7], [0.2, 1.62], [0.0, 1.62]], 26),
    lathe([[0.15, 1.6], [0.11, 2.1], [0.2, 2.2], [0.45, 2.28], [0.46, 2.36], [0.4, 2.38], [0.0, 2.32]], 18),
  )
  // glazed bird on top
  const rng = makeRng(9)
  const bird = merge([
    tint(place(lumpy(0.2, 1, 0.05, 2, 0.8), 0, 2.58, 0, 0, 0, -0.2, [1.2, 1, 0.9]), '#8ea6b4', 0.05),
    tint(place(ball(0.12, 8, 6), 0.2, 2.74, 0), '#8ea6b4', 0.05),
    tint(place(new CylinderGeometry(0, 0.045, 0.18, 6), 0.35, 2.74, 0, 0, 0, -Math.PI / 2), '#d4a64a', 0),
    tint(place(new CylinderGeometry(0.005, 0.2, 0.34, 4), -0.34, 2.64, 0, 0, 0, Math.PI / 2 + 0.3), '#6f8497', 0.05),
  ])
  void rng
  const group: Group = b.build({ name: 'fountain' })
  group.add(new Mesh(bird, Mat.ceramic('#ffffff')))
  group.children[group.children.length - 1].castShadow = true

  // water surfaces
  const uT = { value: 0 }
  const wmat = new MeshStandardMaterial({ color: '#8fb6bd', roughness: 0.18, metalness: 0 })
  patchHandmade(wmat, { tone: 0, wet: false })
  const base = wmat.onBeforeCompile
  wmat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, r) => {
    base.call(wmat, shader, r)
    shader.uniforms.uFountT = uT
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFountT;')
      .replace('#include <color_fragment>', `
{
  vec2 c = vHmWorld.xz - vec2(${x.toFixed(2)}, ${z.toFixed(2)});
  float d = length(c);
  float ring = sin(d * 15.0 - uFountT * 4.2) * 0.5 + 0.5;
  float ring2 = sin(d * 27.0 - uFountT * 6.1 + 1.7) * 0.5 + 0.5;
  float edge = smoothstep(0.0, 1.0, d / 1.75);
  vec3 col = vec3(0.50, 0.70, 0.72) * (0.88 + 0.12 * ring) + vec3(0.22) * step(0.9, ring2) * (1.0 - edge * 0.4);
  col = mix(col, vec3(0.93, 0.96, 0.92), smoothstep(0.82, 1.0, edge) * 0.5);
  diffuseColor.rgb = col;
}`)
  }
  wmat.customProgramCacheKey = () => 'fountain-water'
  const lower = new Mesh(new CylinderGeometry(1.76, 1.76, 0.02, 32), wmat)
  lower.position.y = 0.48
  const upper = new Mesh(new CylinderGeometry(0.8, 0.8, 0.02, 24), wmat)
  upper.position.y = 1.66
  group.add(lower, upper)
  group.position.set(x, y0, z)
  world.add(group)
  world.collision.circle(x, z, 2.32, 1.0, 'fountain')
  world.collision.circle(x, z, 2.0, 2.4, 'fountain-core')
  world.occludeRound(x, z, 0.5, 2.6)

  // falling drops
  const N = 46
  const drops = new InstancedMesh(new SphereGeometry(0.035, 5, 4), new MeshBasicMaterial({ color: '#eef7f7', transparent: true, opacity: 0.85 }), N)
  drops.frustumCulled = false
  world.add(drops)
  const tmp = new Object3D()
  const seeds = Array.from({ length: N }, (_, i) => ({ a: (i / N) * Math.PI * 2 * 3.1, ph: (i * 0.173) % 1, sp: 0.8 + ((i * 37) % 10) / 20 }))
  let acc = 0
  world.update({
    update(_dt: number, clock: Clock) {
      uT.value = Math.floor(clock.elapsed * 8) / 8
      acc += _dt
      if (!clock.stepNow && clock.cadence !== 'smooth') return
      for (let i = 0; i < N; i++) {
        const s = seeds[i]
        const t = (clock.stepped * s.sp * 0.9 + s.ph) % 1
        if (i % 2 === 0) {
          // spray from the top, arcing out to the upper bowl
          const r = t * 0.62, hgt = 2.4 + Math.sin(t * Math.PI) * 0.34 - t * t * 0.7
          tmp.position.set(x + Math.cos(s.a) * r, y0 + hgt, z + Math.sin(s.a) * r)
        } else {
          // the sheet over the upper bowl's lip into the lower basin
          const r = 0.9 + t * 0.6, hgt = 1.62 - t * t * 1.18
          tmp.position.set(x + Math.cos(s.a) * r, y0 + hgt, z + Math.sin(s.a) * r)
        }
        tmp.scale.setScalar(0.7 + 0.5 * (1 - Math.abs(0.5 - ((t * 2) % 1))))
        tmp.updateMatrix()
        drops.setMatrixAt(i, tmp.matrix)
      }
      drops.instanceMatrix.needsUpdate = true
    },
  })
  void acc, void Color, void (null as unknown as BufferGeometry)
  return { x, z, y: y0, group }
}
