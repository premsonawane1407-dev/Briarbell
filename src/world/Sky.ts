import { BackSide, BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3, type PerspectiveCamera } from 'three'
import { fbm2, lerp } from '../art/noise'
import { makeRng } from '../art/rng'
import { paperCloud } from '../art/textures'
import type { DayNight } from './DayNight'

/**
 * The sky and everything far away, built like a stage set: a painted gradient dome, paper-cut clouds drifting on cards, and layered
 * cardboard hills and mountains, each layer paler and bluer than the one in front (aerial perspective, done the way a miniature
 * maker does it). It all follows the camera, so it never gets nearer.
 */
export class Sky {
  readonly group = new Group()
  private dome: ShaderMaterial
  private clouds: { mesh: Mesh; speed: number; radius: number; angle: number; y: number }[] = []
  private layers: { mat: MeshBasicMaterial; base: Color; depth: number }[] = []
  private cloudMat: MeshBasicMaterial[] = []
  private tmp = new Color()

  constructor() {
    this.dome = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new Color('#6b9fcb') },
        uHorizon: { value: new Color('#e6e6d4') },
        uSunDir: { value: new Vector3(0, 1, 0) },
        uSun: { value: new Color('#fff0d4') },
        uStars: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `
        varying vec3 vDir; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSun; uniform float uStars; uniform float uTime;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        void main(){
          float y = clamp(vDir.y, -0.2, 1.0);
          float t = pow(clamp(y, 0.0, 1.0), 0.55);
          vec3 col = mix(uHorizon, uTop, t);
          // a low band of warm light where the sun is
          float sd = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSun * (pow(sd, 6.0) * 0.28 + pow(sd, 90.0) * 0.55);
          // painted banding: faint horizontal brush marks, so the sky is paper and not a gradient
          col *= 1.0 + (h21(vec2(floor(vDir.y * 120.0), 3.0)) - 0.5) * 0.018;
          // stars at night
          if (uStars > 0.0 && vDir.y > 0.05) {
            vec2 g = floor(vDir.xz / (vDir.y + 0.4) * 80.0);
            float s = step(0.992, h21(g));
            col += vec3(1.0, 0.96, 0.85) * s * uStars * (0.5 + 0.5 * sin(uTime * 2.0 + h21(g + 3.0) * 20.0));
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    })
    const dome = new Mesh(new SphereGeometry(380, 32, 20), this.dome)
    dome.renderOrder = -10
    dome.frustumCulled = false
    this.group.add(dome)

    // far ranges: ring walls whose top edge is a noise ridge, drawn as flat cardboard
    const ranges: { r: number; base: number; amp: number; freq: number; color: string; peaks: number; depth: number }[] = [
      { r: 300, base: 22, amp: 38, freq: 3, color: '#9fb0c6', peaks: 1, depth: 0.85 },
      { r: 262, base: 14, amp: 20, freq: 5, color: '#a9bcb8', peaks: 0.5, depth: 0.7 },
      { r: 232, base: 8, amp: 11, freq: 7, color: '#9fb59a', peaks: 0.2, depth: 0.5 },
    ]
    ranges.forEach((rg, li) => {
      const seg = 240
      const pos: number[] = [], idx: number[] = []
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2
        const nx = Math.cos(a) * rg.freq, nz = Math.sin(a) * rg.freq
        let n = fbm2(nx + li * 11, nz - li * 7, 4) * 0.5 + 0.5
        if (rg.peaks > 0.3) n = lerp(n, Math.abs(fbm2(nx * 1.3 + 5, nz * 1.3, 4)) * 1.8, rg.peaks * 0.7)
        const top = rg.base + n * rg.amp
        pos.push(Math.cos(a) * rg.r, -12, Math.sin(a) * rg.r, Math.cos(a) * rg.r, top, Math.sin(a) * rg.r)
        if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(pos, 3))
      g.setIndex(idx)
      const mat = new MeshBasicMaterial({ color: rg.color, side: BackSide, fog: false })
      const m = new Mesh(g, mat)
      m.frustumCulled = false
      m.renderOrder = -9 + li
      this.group.add(m)
      this.layers.push({ mat, base: new Color(rg.color), depth: rg.depth })
    })

    // paper-cut clouds
    const rnd = makeRng(42)
    for (let i = 0; i < 16; i++) {
      const mat = new MeshBasicMaterial({ map: paperCloud(i % 3), alphaTest: 0.5, fog: false, side: 2, depthWrite: false })
      this.cloudMat.push(mat)
      const w = 38 + rnd() * 34
      const mesh = new Mesh(new PlaneGeometry(w, w * 0.5), mat)
      const angle = rnd() * Math.PI * 2
      const radius = 170 + rnd() * 70
      const y = 52 + rnd() * 46
      mesh.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
      mesh.lookAt(0, y * 0.6, 0)
      mesh.renderOrder = -5
      mesh.frustumCulled = false
      this.group.add(mesh)
      this.clouds.push({ mesh, speed: 0.0014 + rnd() * 0.0016, radius, angle, y })
    }
  }

  update(dt: number, time: number, camera: PerspectiveCamera, d: DayNight) {
    this.group.position.copy(camera.position)
    const u = this.dome.uniforms
    u.uTop.value.copy(d.skyTop)
    u.uHorizon.value.copy(d.skyHorizon)
    u.uSunDir.value.copy(d.sunDir)
    u.uSun.value.copy(d.sun).multiplyScalar(d.night > 0.8 ? 0.1 : 1)
    u.uStars.value = d.stars
    u.uTime.value = time
    for (const l of this.layers) {
      this.tmp.copy(l.base).lerp(d.fog, l.depth * 0.55 + 0.1).lerp(d.skyHorizon, 0.18)
      // night and dusk darken the distance
      this.tmp.multiplyScalar(1 - d.night * 0.62)
      l.mat.color.copy(this.tmp)
    }
    const cloudCol = this.tmp.copy(d.skyHorizon).lerp(new Color('#ffffff'), 0.6).multiplyScalar(1 - d.night * 0.7)
    for (const m of this.cloudMat) m.color.copy(cloudCol)
    for (const c of this.clouds) {
      c.angle += c.speed * dt
      c.mesh.position.set(Math.cos(c.angle) * c.radius, c.y, Math.sin(c.angle) * c.radius)
      c.mesh.lookAt(0, c.y * 0.6, 0)
    }
  }
}
