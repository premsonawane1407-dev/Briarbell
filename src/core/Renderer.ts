import {
  ACESFilmicToneMapping, HalfFloatType, NeutralToneMapping, PCFShadowMap, Scene, ShaderMaterial, Vector2, WebGLRenderTarget, WebGLRenderer, type PerspectiveCamera,
} from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { QualitySpec } from './Quality'

/**
 * The renderer and its photographic finish. The scene is drawn in linear light, then (1) a tilt-shift blur above and below the
 * focus band makes the village read as a tiny model photographed close, (2) filmic tone mapping keeps the muted palette from
 * going harsh, and (3) a vignette, warm grade and a slowly "boiling" paper grain (stepped, like film) sit on top.
 */
const TiltShift = {
  uniforms: { tDiffuse: { value: null }, uFocus: { value: 0.52 }, uBand: { value: 0.2 }, uBlur: { value: 1.4 }, uRes: { value: new Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uFocus; uniform float uBand; uniform float uBlur; uniform vec2 uRes; varying vec2 vUv;
    void main(){
      float d = abs(vUv.y - uFocus);
      float k = smoothstep(uBand, uBand + 0.34, d);
      float r = k * uBlur * 5.0;
      vec4 c = textureLod(tDiffuse, vUv, 0.0);
      if (r < 0.35) { gl_FragColor = c; return; }
      vec2 px = r / uRes;
      vec4 sum = c; float wsum = 1.0;
      // a golden-angle spiral: soft round bokeh, 18 taps
      for (int i = 1; i < 18; i++) {
        float fi = float(i);
        float rad = sqrt(fi / 18.0);
        float ang = fi * 2.39996;
        vec2 o = vec2(cos(ang), sin(ang)) * rad * px;
        vec4 s = textureLod(tDiffuse, vUv + o, 0.0);
        float w = 1.0 + dot(s.rgb, vec3(0.3)) * 0.6; // bright things bloom a little
        sum += s * w; wsum += w;
      }
      gl_FragColor = sum / wsum;
    }`,
}

const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.35 }, uWarmth: { value: 0.5 }, uGrain: { value: 0.045 }, uRes: { value: new Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uWarmth; uniform float uGrain; uniform vec2 uRes; varying vec2 vUv;
    float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // grade: soft, a little desaturated, warm highlights over cool-violet shadows
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 0.94);
      c = mix(c * vec3(0.96, 0.97, 1.04), c * vec3(1.05, 1.0, 0.92), smoothstep(0.15, 0.75, l) * (0.35 + uWarmth * 0.5));
      // vignette
      vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y * 0.6;
      float v = smoothstep(0.25, 0.95, length(q) * 1.25);
      c *= 1.0 - v * uVignette;
      // paper grain that boils: re-rolled each step by the time we are given
      vec2 g = floor(vUv * uRes * 0.5);
      float n = h21(g + uTime * 7.31) - 0.5;
      float fibre = h21(floor(vUv * uRes * 0.18) + 11.0) - 0.5;
      c += n * uGrain + fibre * uGrain * 0.4;
      gl_FragColor = vec4(c, 1.0);
    }`,
}

export class Renderer {
  readonly gl: WebGLRenderer
  private composer: EffectComposer | null = null
  private tilt: ShaderPass | null = null
  private grade: ShaderPass | null = null
  private quality: QualitySpec
  private width = 1
  private height = 1

  constructor(canvas: HTMLCanvasElement, quality: QualitySpec) {
    this.quality = quality
    this.gl = new WebGLRenderer({ canvas, antialias: quality.msaa > 0 && !quality.post, powerPreference: 'high-performance', alpha: false, stencil: false })
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = PCFShadowMap
    this.gl.toneMapping = quality.post ? NeutralToneMapping : ACESFilmicToneMapping
    this.gl.toneMappingExposure = 1
    this.gl.setClearColor('#cfd8d2')
  }

  setQuality(q: QualitySpec) {
    this.quality = q
    this.composer?.dispose()
    this.composer = null
    this.resize(this.width, this.height)
  }

  build(scene: Scene, camera: PerspectiveCamera) {
    this.composer?.dispose()
    const rt = new WebGLRenderTarget(this.width, this.height, { type: HalfFloatType, samples: this.quality.msaa })
    const c = new EffectComposer(this.gl, rt)
    c.setPixelRatio(this.gl.getPixelRatio())
    c.addPass(new RenderPass(scene, camera))
    this.tilt = null
    if (this.quality.tiltShift) {
      this.tilt = new ShaderPass(new ShaderMaterial({ uniforms: TiltShift.uniforms, vertexShader: TiltShift.vertexShader, fragmentShader: TiltShift.fragmentShader }) as never)
      c.addPass(this.tilt)
    }
    c.addPass(new OutputPass())
    this.grade = new ShaderPass(new ShaderMaterial({ uniforms: Grade.uniforms, vertexShader: Grade.vertexShader, fragmentShader: Grade.fragmentShader }) as never)
    c.addPass(this.grade)
    this.composer = c
    this.resize(this.width, this.height)
  }

  resize(w: number, h: number) {
    this.width = w
    this.height = h
    this.gl.setPixelRatio(Math.min(devicePixelRatio, this.quality.pixelRatio))
    this.gl.setSize(w, h, false)
    this.composer?.setPixelRatio(this.gl.getPixelRatio())
    this.composer?.setSize(w, h)
    const pr = this.gl.getPixelRatio()
    TiltShift.uniforms.uRes.value.set(w * pr, h * pr)
    Grade.uniforms.uRes.value.set(w * pr, h * pr)
  }

  render(scene: Scene, camera: PerspectiveCamera, o: { exposure: number; vignette: number; warmth: number; stepped: number; focus?: number }) {
    this.gl.toneMappingExposure = o.exposure
    Grade.uniforms.uTime.value = o.stepped % 1000
    Grade.uniforms.uVignette.value = o.vignette
    Grade.uniforms.uWarmth.value = o.warmth
    TiltShift.uniforms.uFocus.value = o.focus ?? 0.5
    if (this.composer && this.quality.post) this.composer.render()
    else this.gl.render(scene, camera)
  }

  dispose() {
    this.composer?.dispose()
    this.gl.dispose()
  }
}
