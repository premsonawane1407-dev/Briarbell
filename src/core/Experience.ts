import { Scene } from 'three'
import { Clock } from './Clock'
import { CameraController } from './CameraController'
import { Input } from './Input'
import { defaultQuality, QUALITY, type QualityName } from './Quality'
import { Renderer } from './Renderer'
import { Globals } from './Globals'
import { AssetManager, type CharacterAssets } from './AssetManager'
import { InteractionManager } from './Interactions'
import { initMaterials } from '../art/materials'
import { clamp } from '../art/noise'
import { Environment } from '../world/Environment'
import { Terrain } from '../world/Terrain'
import { WorldContext } from '../world/WorldContext'
import { PaperDoll } from '../character/PaperDoll'
import { CharacterController } from '../character/CharacterController'
import { buildVillage, type VillageInfo } from '../world/Village'
import { riverDistance } from '../world/heightfield'
import { WORLD } from '../config/worldConfig'
import { Life } from '../world/actors/Life'
import { AudioSystem } from '../systems/Audio'
import type { Journal } from '../systems/Journal'
import type { Save, Settings } from '../systems/Save'
import { Story } from '../systems/Story'
import type { UI } from '../ui/UI'

export interface Services { save: Save; journal: Journal; ui: UI }

/** The whole experience: owns the renderer, the world and the loop, and ties the systems together. */
export class Experience {
  readonly scene = new Scene()
  readonly clock = new Clock()
  readonly input: Input
  readonly camera: CameraController
  readonly renderer: Renderer
  readonly world: WorldContext
  readonly env: Environment
  readonly heroine: CharacterController
  readonly doll: PaperDoll
  readonly village: VillageInfo
  readonly life: Life
  readonly audio = new AudioSystem()
  readonly interactions: InteractionManager
  readonly story: Story
  readonly save: Save
  readonly journal: Journal
  readonly ui: UI
  quality: QualityName
  boil = true
  private running = false
  private begun = false
  private stride = 0
  private saveTimer = 0

  private constructor(canvas: HTMLCanvasElement, assets: CharacterAssets, svc: Services) {
    this.save = svc.save
    this.journal = svc.journal
    this.ui = svc.ui
    const s = this.save.data.settings
    const forced = new URLSearchParams(location.search).get('q')
    this.quality = forced === 'low' || forced === 'medium' || forced === 'high' ? forced : s.quality !== 'auto' ? s.quality : defaultQuality()
    const q = QUALITY[this.quality]
    initMaterials()
    this.input = new Input(canvas)
    this.camera = new CameraController(this.input)
    this.renderer = new Renderer(canvas, q)
    this.world = new WorldContext(this.scene, q)
    this.env = new Environment(this.scene, q, s.mood)
    this.world.env = this.env
    this.world.terrain = new Terrain({ segments: q.terrainSegments, mask: q.maskRes })
    this.world.add(this.world.terrain.mesh)
    this.village = buildVillage(this.world, q)

    this.doll = new PaperDoll(assets)
    this.scene.add(this.doll.root, this.doll.contactShadow)
    this.heroine = new CharacterController(this.doll, this.world, this.input, this.camera)
    this.camera.setOccluders(this.world.occluders)
    this.camera.snapTo(this.heroine.focus, 0)

    this.life = new Life(this.world, this.village, this.env, q)
    this.interactions = new InteractionManager(this.world, this.heroine, this.camera, this.input, this.ui, canvas)
    this.story = new Story({ world: this.world, village: this.village, life: this.life, heroine: this.heroine, ui: this.ui, journal: this.journal, save: this.save, audio: this.audio, interactions: this.interactions, camera: this.camera })

    this.ui.onSettings = (next) => this.applySettings(next)
    this.ui.onMute = (m) => this.audio.setMuted(m)
    this.ui.onReset = () => location.reload()
    this.applySettings(s)
    // she waits on the title card until the player begins
    this.heroine.lock(true)

    this.renderer.build(this.scene, this.camera.camera)
    addEventListener('resize', this.resize)
    this.resize()
  }

  /** Loads what the world needs (reporting progress for the loading screen) and builds it. */
  static async create(canvas: HTMLCanvasElement, svc: Services, onProgress: (p: number) => void = () => {}): Promise<Experience> {
    const assets = new AssetManager()
    assets.onProgress(onProgress)
    const character = await assets.loadCharacter()
    // give the browser a frame to paint the loading bar before the (synchronous) building of the world
    onProgress(0.9)
    await new Promise((r) => setTimeout(r, 30))
    return new Experience(canvas, character, svc)
  }

  /** The player pressed Begin (or Continue): sound may start now, and she is let go. */
  begin(resume: boolean) {
    if (this.begun) return
    this.begun = true
    this.audio.start()
    this.audio.setVolumes(this.save.data.settings.volume, this.save.data.settings.music)
    const pos = this.save.data.pos
    if (resume && pos && Math.hypot(pos.x, pos.z) < WORLD.playRadius && this.world.walkableAt(pos.x, pos.z) && !this.world.collision.blocked(pos.x, pos.z, 0.3)) {
      this.heroine.teleport(pos.x, pos.z)
      this.camera.snapTo(this.heroine.focus, this.camera.yaw)
    }
    this.heroine.lock(false)
    if (!resume) setTimeout(() => void this.ui.speak('', ['Somewhere between the bakery and the river there is a village small enough to know by heart.', 'You have a pocket, a scrapbook, and nowhere you have to be.']), 1200)
  }

  applySettings(s: Settings) {
    this.audio.setVolumes(s.volume, s.music)
    this.clock.cadence = s.cadence
    this.boil = !s.calm
    this.camera.calm = s.calm
    this.env.dayNight.auto = s.autoTime
    if (!s.autoTime) this.env.dayNight.set(s.mood)
    this.life.weather.setRain(s.weather === 'rain')
  }

  private resize = () => {
    const w = innerWidth, h = innerHeight
    this.renderer.resize(w, h)
    this.camera.resize(w, h)
  }

  start() {
    if (this.running) return
    this.running = true
    const loop = () => {
      if (!this.running) return
      requestAnimationFrame(loop)
      this.frame()
    }
    loop()
  }

  stop() { this.running = false }

  private frame() {
    this.clock.tick()
    this.update()
    this.draw()
    this.input.endFrame()
  }

  /** Debug: runs the simulation forward by hand (a hidden browser tab throttles the loop), then draws once. */
  advance(seconds: number, step = 1 / 30) {
    for (let t = 0; t < seconds - 1e-6; t += step) {
      this.clock.advance(step)
      this.update()
      this.input.endFrame()
    }
    this.draw()
  }

  private update() {
    const { dt } = this.clock
    this.input.poll()
    Globals.windTime.value = Math.floor(this.clock.elapsed * 10) / 10
    this.interactions.update(dt, this.clock)
    this.heroine.update(dt, this.clock)
    for (const u of this.world.updatables) u.update(dt, this.clock)
    this.life.update(dt, this.clock, this.heroine, this.camera.camera.position)
    this.story.update(dt)
    this.heroine.show(this.clock, this.boil)
    this.camera.follow(this.heroine.focus)
    this.camera.update(dt, this.heroine.moving)
    this.env.update(dt, this.clock.elapsed, this.camera.camera, this.heroine.focus)
    Globals.fadeA.value.copy(this.camera.camera.position)
    Globals.fadeB.value.copy(this.heroine.pos).y += 0.6
    this.sound(dt)
    if (this.begun) {
      this.save.addTime(dt)
      this.saveTimer += dt
      if (this.saveTimer > 4) { this.saveTimer = 0; if (!this.heroine.seated) this.save.setPos(this.heroine.pos.x, this.heroine.pos.z) }
      this.save.update(dt)
    }
  }

  /** Footsteps by the ground under her, and the bed of ambient sound that follows where she is. */
  private sound(dt: number) {
    const h = this.heroine
    const speed = h.speedNow
    if (speed > 0.35 && !h.seated && h.mode !== 'locked') {
      this.stride += speed * dt
      const run = speed > h.walkSpeed * 1.35
      const len = run ? 1.1 : 0.8
      if (this.stride > len) {
        this.stride -= len
        this.audio.footstep(this.world.terrain.surfaceAt(h.pos.x, h.pos.z), run)
      }
    } else this.stride = 0.5
    if (!this.audio.running) return
    const p = h.pos
    const night = this.env.dayNight.night
    this.audio.update(dt, {
      daylight: 1 - clamp(night),
      wind: this.life.weather.wind,
      rain: this.life.weather.amount,
      fountain: Math.hypot(p.x - WORLD.fountain.x, p.z - WORLD.fountain.z),
      river: Math.max(0, riverDistance(p.x, p.z) - WORLD.river.width * 0.5),
      forest: clamp((-p.z - 14) / 22),
    })
  }

  private draw() {
    this.renderer.render(this.scene, this.camera.camera, { exposure: this.env.dayNight.exposure, vignette: this.env.dayNight.vignette, warmth: this.env.dayNight.warmth, stepped: this.clock.stepped })
  }

  dispose() {
    this.running = false
    removeEventListener('resize', this.resize)
    this.ui.dispose()
    this.audio.dispose()
    this.save.flush()
    this.renderer.dispose()
  }
}
