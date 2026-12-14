import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, Vector2, type WebGLProgramParametersWithUniforms } from 'three'
import { createCanvas } from '../art/canvas'
import { dirtTile, flagTile, grassTile } from '../art/groundTextures'
import { patchHandmade } from '../art/materials'
import { feltBump } from '../art/textures'
import { PATH_CURVES, WORLD, type V2 } from '../config/worldConfig'
import { heightAt, isWater } from './heightfield'

export type Surface = 'grass' | 'dirt' | 'stone' | 'water' | 'wood'

/**
 * The ground: one mesh following heightAt(), painted by a small "mask" (where the dirt paths, the square's flagstones and the damp
 * moss are) that a shader blends between three hand-painted tiles. The mask is blurred and its edges are roughened by noise in the
 * shader, so the path edges wander like a trodden lane and not like a drawn line. Locations paint into the mask before it is committed.
 */
export class Terrain {
  readonly mesh: Mesh
  private readonly size = WORLD.size
  private readonly res: number
  private readonly maskCanvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private maskTex: CanvasTexture | null = null
  private pixels: Uint8ClampedArray | null = null
  private patches: { kind: Surface; test: (x: number, z: number) => boolean }[] = []

  constructor(quality: { segments: number; mask: number }) {
    this.res = quality.mask
    const { canvas, ctx } = createCanvas(this.res)
    this.maskCanvas = canvas
    this.ctx = ctx
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, this.res, this.res)

    const seg = quality.segments
    const g = new PlaneGeometry(this.size, this.size, seg, seg)
    g.rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)))
    g.computeVertexNormals()
    this.mesh = new Mesh(g, new MeshStandardMaterial({ roughness: 1, metalness: 0 }))
    this.mesh.receiveShadow = true
    this.mesh.name = 'terrain'

    // the standing paths
    for (const p of PATH_CURVES) this.stroke(p.curve, p.width, 'r')
  }

  /* ----------------------------------------------------------- painting the mask */
  private px(v: number) { return ((v + this.size / 2) / this.size) * this.res }
  private ppu() { return this.res / this.size }

  private channel(c: 'r' | 'g' | 'b', a = 1) {
    return c === 'r' ? `rgba(255,0,0,${a})` : c === 'g' ? `rgba(0,255,0,${a})` : `rgba(0,0,255,${a})`
  }

  /** A soft-edged stroke along a curve in one channel (r: dirt path, g: flagstone, b: damp moss). */
  stroke(curve: V2[], width: number, c: 'r' | 'g' | 'b', a = 1) {
    const ctx = this.ctx
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = this.channel(c, a)
    ctx.lineWidth = width * this.ppu()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.filter = `blur(${Math.max(1, this.ppu() * 0.35)}px)`
    ctx.beginPath()
    curve.forEach(([x, z], i) => (i ? ctx.lineTo(this.px(x), this.px(z)) : ctx.moveTo(this.px(x), this.px(z))))
    ctx.stroke()
    ctx.restore()
  }

  disc(x: number, z: number, r: number, c: 'r' | 'g' | 'b', a = 1, feather = 0.6) {
    const ctx = this.ctx
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.filter = `blur(${Math.max(1, this.ppu() * feather)}px)`
    ctx.fillStyle = this.channel(c, a)
    ctx.beginPath()
    ctx.arc(this.px(x), this.px(z), r * this.ppu(), 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  ellipse(x: number, z: number, rx: number, rz: number, c: 'r' | 'g' | 'b', a = 1, rot = 0, feather = 0.6) {
    const ctx = this.ctx
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.filter = `blur(${Math.max(1, this.ppu() * feather)}px)`
    ctx.fillStyle = this.channel(c, a)
    ctx.beginPath()
    ctx.ellipse(this.px(x), this.px(z), rx * this.ppu(), rz * this.ppu(), rot, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  rect(x: number, z: number, w: number, d: number, rot: number, c: 'r' | 'g' | 'b', a = 1, feather = 0.5) {
    const ctx = this.ctx
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.filter = `blur(${Math.max(1, this.ppu() * feather)}px)`
    ctx.fillStyle = this.channel(c, a)
    ctx.translate(this.px(x), this.px(z))
    ctx.rotate(rot)
    ctx.fillRect((-w / 2) * this.ppu(), (-d / 2) * this.ppu(), w * this.ppu(), d * this.ppu())
    ctx.restore()
  }

  /** Remembers a kind of ground a footstep can ask about (a wooden bridge, a stone step). */
  addSurfacePatch(kind: Surface, test: (x: number, z: number) => boolean) {
    this.patches.push({ kind, test })
  }

  /** Done painting: upload the mask and dress the terrain's material. */
  commit() {
    this.pixels = this.ctx.getImageData(0, 0, this.res, this.res).data
    const tex = new CanvasTexture(this.maskCanvas)
    tex.generateMipmaps = true
    tex.anisotropy = 4
    this.maskTex = tex
    const mat = this.mesh.material as MeshStandardMaterial
    const bump = feltBump().clone()
    bump.wrapS = bump.wrapT = RepeatWrapping
    bump.repeat.set(70, 70)
    bump.needsUpdate = true
    mat.bumpMap = bump
    mat.bumpScale = 1.6
    patchHandmade(mat, { tone: 0.3 })
    const base = mat.onBeforeCompile
    const maskTex = tex
    const grass = grassTile(), dirt = dirtTile(), flag = flagTile()
    const size = this.size
    mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
      base.call(mat, shader, renderer)
      shader.uniforms.uMask = { value: maskTex }
      shader.uniforms.uGrass = { value: grass }
      shader.uniforms.uDirt = { value: dirt }
      shader.uniforms.uFlag = { value: flag }
      shader.uniforms.uWorld = { value: new Vector2(size, size) }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D uMask; uniform sampler2D uGrass; uniform sampler2D uDirt; uniform sampler2D uFlag; uniform vec2 uWorld;`)
        .replace('#include <map_fragment>', `
{
  vec2 w = vHmWorld.xz;
  vec4 mk = texture2D(uMask, (w + uWorld * 0.5) / uWorld);
  float n1 = texture2D(uTone, w * 0.11).r;
  float n2 = texture2D(uTone, w * 0.31 + 0.3).r;
  vec3 g1 = texture2D(uGrass, w * 0.18).rgb;
  vec3 g2 = texture2D(uGrass, w * 0.047 + 0.37).rgb;
  vec3 grass = mix(g1, g2, 0.45);
  // meadow tint: here a drier gold, there a deeper green, so the lawn is never one colour
  float meadow = texture2D(uTone, w * 0.012 + 0.7).r;
  grass *= mix(vec3(1.08, 1.04, 0.78), vec3(0.84, 1.0, 0.9), meadow);
  vec3 dirt = texture2D(uDirt, w * 0.24).rgb;
  vec3 flag = texture2D(uFlag, w * 0.2).rgb;
  float path = smoothstep(0.36, 0.64, mk.r + (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.22);
  float plaza = smoothstep(0.4, 0.62, mk.g + (n1 - 0.5) * 0.18);
  vec3 col = mix(grass, dirt, path);
  // a fringe of darker, longer grass hugging the edge of a path
  float fringe = smoothstep(0.18, 0.36, mk.r + (n1 - 0.5) * 0.5) * (1.0 - path);
  col = mix(col, grass * vec3(0.78, 0.92, 0.7), fringe * 0.6);
  col = mix(col, flag, plaza);
  col = mix(col, col * vec3(0.7, 0.82, 0.62), clamp(mk.b, 0.0, 1.0) * 0.7);
  diffuseColor.rgb = col;
}
#include <map_fragment>`)
    }
    mat.customProgramCacheKey = () => 'terrain'
    mat.needsUpdate = true
  }

  /** What the ground is at a point: for footstep sounds and a few behaviours. */
  surfaceAt(x: number, z: number): Surface {
    for (const p of this.patches) if (p.test(x, z)) return p.kind
    if (isWater(x, z)) return 'water'
    if (!this.pixels) return 'grass'
    const u = Math.floor(((x + this.size / 2) / this.size) * this.res)
    const v = Math.floor(((z + this.size / 2) / this.size) * this.res)
    if (u < 0 || v < 0 || u >= this.res || v >= this.res) return 'grass'
    const o = (v * this.res + u) * 4
    const r = this.pixels[o], g = this.pixels[o + 1]
    if (g > 140) return 'stone'
    if (r > 120) return 'dirt'
    return 'grass'
  }

  dispose() {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as MeshStandardMaterial).dispose()
    this.maskTex?.dispose()
  }
}
