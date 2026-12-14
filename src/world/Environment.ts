import { Color, DirectionalLight, Fog, HemisphereLight, Object3D, Scene, Vector3, type PerspectiveCamera } from 'three'
import { Globals } from '../core/Globals'
import type { QualitySpec } from '../core/Quality'
import { DayNight } from './DayNight'
import { Sky } from './Sky'

/**
 * Owns the light of the world: one warm sun with soft shadows that follows the heroine (so the shadow stays sharp where it matters),
 * a hemisphere of sky and ground bounce, fog for the distance, and the sky. Everything is driven by DayNight, blended smoothly.
 */
export class Environment {
  readonly sun: DirectionalLight
  readonly hemi: HemisphereLight
  readonly sky = new Sky()
  readonly dayNight: DayNight
  private target = new Object3D()
  private snap = new Vector3()
  private extent: number
  private mapSize: number

  constructor(private scene: Scene, q: QualitySpec, start: 'morning' | 'afternoon' | 'golden' | 'evening' | 'night' = 'afternoon') {
    this.dayNight = new DayNight(start)
    this.extent = q.shadowExtent
    this.mapSize = q.shadowMap
    this.sun = new DirectionalLight('#fff0d4', 2.8)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap)
    const cam = this.sun.shadow.camera
    cam.left = -this.extent; cam.right = this.extent; cam.top = this.extent; cam.bottom = -this.extent
    cam.near = 1; cam.far = 140
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.04
    this.sun.shadow.radius = 2.5
    this.sun.target = this.target
    this.hemi = new HemisphereLight('#b4cfe6', '#9a9a6a', 1.1)
    scene.add(this.sun, this.target, this.hemi, this.sky.group)
    scene.fog = new Fog('#dbe5d6', 45, 300)
    scene.background = new Color('#dbe5d6')
  }

  update(dt: number, time: number, camera: PerspectiveCamera, focus: Vector3) {
    const d = this.dayNight
    d.update(dt)
    this.sun.color.copy(d.sun)
    this.sun.intensity = d.sunIntensity
    this.hemi.color.copy(d.hemiSky)
    this.hemi.groundColor.copy(d.hemiGround)
    this.hemi.intensity = d.hemiIntensity
    const fog = this.scene.fog as Fog
    fog.color.copy(d.fog)
    fog.near = d.fogNear
    fog.far = d.fogFar
    ;(this.scene.background as Color).copy(d.fog)
    Globals.night.value = d.night
    Globals.warmth.value = d.warmth
    // the shadow follows the heroine, snapped to whole shadow-map texels so it never shimmers
    const texel = (this.extent * 2) / this.mapSize
    this.snap.set(Math.round(focus.x / texel) * texel, focus.y, Math.round(focus.z / texel) * texel)
    this.target.position.copy(this.snap)
    this.sun.position.copy(this.snap).addScaledVector(d.sunDir, 80)
    this.target.updateMatrixWorld()
    this.sky.update(dt, time, camera, d)
  }
}
