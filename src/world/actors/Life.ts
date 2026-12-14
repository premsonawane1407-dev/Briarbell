import { Vector3 } from 'three'
import type { Clock } from '../../core/Clock'
import type { QualitySpec } from '../../core/Quality'
import type { CharacterController } from '../../character/CharacterController'
import { WORLD } from '../../config/worldConfig'
import { heightAt } from '../heightfield'
import type { Environment } from '../Environment'
import type { VillageInfo } from '../Village'
import type { WorldContext } from '../WorldContext'
import { ChimneySmoke, Drift, Fireflies, LampLight, Rain, Weather } from './Ambient'
import { Birds, Butterflies, Cat, Ducks, Frog, Snail } from './Creatures'
import { freeSpot, Villager, type VillagerSpec } from './Villagers'

const v3 = (x: number, z: number, y = heightAt(x, z)) => new Vector3(x, y, z)

/** Everything alive in the village and in the air above it: creatures, neighbours, smoke, petals, rain, fireflies, lamp light. */
export class Life {
  readonly weather: Weather
  readonly cat: Cat
  readonly birds: Birds
  readonly butterflies: Butterflies
  readonly ducks: Ducks
  readonly frog: Frog
  readonly snail: Snail
  readonly villagers: Record<string, Villager> = {}
  private smoke: ChimneySmoke
  private drift: Drift
  private rain: Rain
  private fireflies: Fireflies
  private lamps: LampLight

  constructor(world: WorldContext, village: VillageInfo, private env: Environment, q: QualitySpec) {
    const { square, bakery, flowerShop, grocery, cottage, riverside, neighbours } = village
    this.weather = new Weather(env)
    const spot = (x: number, z: number, r = 0.4) => { const p = freeSpot(world, x, z, r); return v3(p.x, p.z) }

    /* --- the garden cat, and the places she may go */
    const garden = [cottage.catSpot, spot(-32.6, 6.8), spot(-35.4, 9.4), spot(-30.2, 7.0), spot(-33.0, 2.0)]
    const away = [spot(cottage.gate.outside.x + 1.2, cottage.gate.outside.z), spot(-18, 3.4), spot(-8, 2.4), spot(-6.5, 6), spot(0, 4.6), spot(5.5, 5.8)]
    this.cat = new Cat(world, cottage.catSpot.clone(), garden, away, () => cottage.gate.open)

    /* --- birds, on lamp arms, bench backs, chimneys and the scarecrow's sleeve */
    const perches: Vector3[] = []
    for (const l of square.lamps) perches.push(new Vector3(l.top.x - 0.45, l.top.y - 0.2, l.top.z))
    for (const b of square.benches) perches.push(new Vector3(b.seat.x - Math.sin(b.ry) * 0.3, b.seat.y + 0.95, b.seat.z - Math.cos(b.ry) * 0.3))
    perches.push(new Vector3(cottage.bench.seat.x - Math.sin(cottage.bench.ry) * 0.3, cottage.bench.seat.y + 0.95, cottage.bench.seat.z - Math.cos(cottage.bench.ry) * 0.3))
    for (const h of [bakery.house, flowerShop.house, grocery.house, cottage.house, ...neighbours]) if (h.chimneyTop) perches.push(new Vector3(h.chimneyTop.x + 0.1, h.chimneyTop.y + 0.02, h.chimneyTop.z))
    const sc = village.fields.scarecrow
    perches.push(new Vector3(sc.x + 0.53, heightAt(sc.x, sc.z) + 1.72, sc.z - 0.29))
    this.birds = new Birds(world, perches, Math.round(8 * q.particles) + 2)

    /* --- butterflies over the flowers */
    const anchors = [...cottage.flowerSpots.map((f) => v3(f.x, f.z)), v3(14, 22), v3(-14, 18), v3(10, 15), v3(24, 6), v3(-9, -22), flowerShop.front.clone()]
    this.butterflies = new Butterflies(world, anchors, Math.max(1, Math.round(2 * q.particles)))

    /* --- the river's small residents */
    this.ducks = new Ducks(world, 3)
    const nearBridge = riverside.pads.filter((p) => Math.abs(p.z - WORLD.bridge.z) < 24)
    this.frog = new Frog(world, (nearBridge.length >= 3 ? nearBridge : riverside.pads).slice(0, 5))

    const sn = freeSpot(world, -32.4, 10.1, 0.3)
    this.snail = new Snail(world, sn.x, sn.z)

    /* --- neighbours */
    const fz = (h: { spec: { d: number } }) => h.spec.d / 2
    const mk = (spec: VillagerSpec, x: number, z: number, yaw: number, route: Vector3[] = []) => {
      const p = freeSpot(world, x, z, 0.4)
      const vl = new Villager(world, spec, p.x, p.z, yaw, route)
      this.villagers[spec.id] = vl
      return vl
    }
    const bk = bakery.house, fl = flowerShop.house, gr = grocery.house
    const bp = bk.toWorld(2.5, fz(bk) + 0.9)
    mk({ id: 'baker', name: 'Odile', role: 'knead', skin: '#e8b99a', hair: '#6b4a34', top: '#f1e7cf', bottom: '#8a6a4a', apron: '#f6efe2', hat: 'cap', hatColor: '#f8f2e4', holds: 'bread' }, bp.x, bp.z, bk.ry - 0.8)
    const fp = fl.toWorld(2.9, fz(fl) + 0.9)
    mk({ id: 'florist', name: 'Marguerite', role: 'arrange', skin: '#b87c5a', hair: '#2a1f1a', top: '#c98f86', bottom: '#7a6652', apron: '#9aa98a', hat: 'bonnet', hatColor: '#efe3c6', skirt: true, holds: 'flower' }, fp.x, fp.z, fl.ry - 0.7)
    const gp = gr.toWorld(0.8, fz(gr) + 0.8)
    mk({ id: 'grocer', name: 'Mr. Alder', role: 'sort', skin: '#e3b08c', hair: '#9a8a7a', top: '#9aa98a', bottom: '#6b5a44', apron: '#8ea6b4', hat: 'flatcap', hatColor: '#6b5a44', scale: 1.08, holds: 'apple' }, gp.x, gp.z, gr.ry + 0.3)
    mk({ id: 'gardener', name: 'Tamsin', role: 'water', skin: '#e0b394', hair: '#e8e4dc', top: '#b9603f', bottom: '#5a4a3a', hat: 'straw', hatColor: '#d9c58a', scale: 0.95, skirt: true, holds: 'can' }, -30.5, 8.2, 0)
    mk({ id: 'fisher', name: 'Fennel', role: 'fish', skin: '#d9a784', hair: '#4a3a2a', top: '#8ea6b4', bottom: '#6b5a44', hat: 'flatcap', hatColor: '#6b7a4a', holds: 'rod' }, 31.6, 5.4, Math.PI / 2)
    const route: Vector3[] = []
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4
      const p = freeSpot(world, WORLD.fountain.x + Math.cos(a) * 5.4, WORLD.fountain.z + Math.sin(a) * 4.6, 0.5)
      route.push(v3(p.x, p.z))
    }
    mk({ id: 'stroller', name: 'Mrs. Hollis', role: 'stroll', skin: '#d9a784', hair: '#6a5a52', top: '#d4a64a', bottom: '#7a4a3a', hat: 'beret', hatColor: '#b9603f', skirt: true, holds: 'basket' }, route[3].x, route[3].z, 0, route)

    /* --- the air */
    const chimneys = [bk, fl, gr, cottage.house, ...neighbours].map((h) => h.chimneyTop).filter((c): c is Vector3 => !!c)
    this.smoke = new ChimneySmoke(world, chimneys, Math.max(4, Math.round(7 * q.particles)))
    this.drift = new Drift(world, 70 * q.particles)
    this.rain = new Rain(world, 1500 * q.particles)
    this.fireflies = new Fireflies(world, 44 * q.particles, (x, z) => world.collision.blocked(x, z, 0.4))
    this.lamps = new LampLight(world, [...square.lamps.map((l) => l.top.clone().add(new Vector3(0, -0.02, 0))), v3(-27.3, 4.0, heightAt(-27.3, 4.0) + 1.5)], q.particles > 0.6 ? 3 : 2)
  }

  update(dt: number, clock: Clock, heroine: CharacterController, camera: Vector3) {
    const p = heroine.pos
    this.weather.update(dt, clock.elapsed)
    const night = this.env.dayNight.night
    const rain = this.weather.amount
    this.cat.update(dt, clock, p)
    this.birds.update(dt, clock, p, heroine.speedNow > 2.6)
    this.butterflies.update(clock)
    this.ducks.update(dt, clock)
    this.frog.update(dt, clock, p)
    this.snail.update(clock)
    for (const v of Object.values(this.villagers)) v.update(dt, clock, p)
    this.smoke.update(dt, clock, p, night, rain)
    this.drift.update(dt, clock, p, rain)
    this.rain.update(dt, clock, heroine.focus, rain)
    this.fireflies.update(clock, p, night, rain)
    this.lamps.update(dt, clock, p, night, camera)
  }
}
