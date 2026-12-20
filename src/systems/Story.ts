import { CLIPS, type Clip } from '../character/clips'
import type { CharacterController } from '../character/CharacterController'
import type { CameraController } from '../core/CameraController'
import type { InteractionManager, Interactable } from '../core/Interactions'
import type { UI } from '../ui/UI'
import { WORLD } from '../config/worldConfig'
import type { Life } from '../world/actors/Life'
import { freeSpot } from '../world/actors/Villagers'
import type { VillageInfo } from '../world/Village'
import type { WorldContext } from '../world/WorldContext'
import type { AudioSystem } from './Audio'
import { CATEGORIES, type Journal } from './Journal'
import type { Save } from './Save'

export interface StoryCtx {
  world: WorldContext
  village: VillageInfo
  life: Life
  heroine: CharacterController
  ui: UI
  journal: Journal
  save: Save
  audio: AudioSystem
  interactions: InteractionManager
  camera: CameraController
}

type Pt = { x: number; z: number }

const NOTICES: [string, string[]][] = [
  ['Notices', ['LOST — one grey glove (left hand). Reward: a warm loaf. See Odile.', 'MEETING about the bench by the fountain. Thursday, four o’clock. Bring biscuits. (Not the hard ones.)', 'FOUND — a very good stick. Owner may collect it from Mr. Alder, who is also using it.']],
  ['More notices', ['The Annual Hat Parade has been moved indoors on account of the rain. Hats are encouraged to be damp.', 'Piano lessons: apply to nobody. The piano has left.', 'From the Lamp Committee: please say good evening to the lamps.']],
  ['Still more notices', ['Cat sighted near the bakery. She has paid for nothing.', 'Anyone knowing the whereabouts of the 3:15 train, please wave at it.', 'Jam for sale at the cottage. Knock twice, then once.']],
]

/**
 * What there is to do in the village: every small thing she can touch, who has something to say, what goes into the journal and where.
 * Interactions are plain data with a short async script; the manager handles reach, prompts and clicks.
 */
export class Story {
  private c: StoryCtx
  private cooldowns = new Map<string, number>()
  private catI!: Interactable
  private trainI!: Interactable
  private time = 0

  constructor(c: StoryCtx) {
    this.c = c
    this.register()
  }

  /* ----------------------------------------------------------------- helpers */
  private find(id: string, quiet = false) {
    const { journal, audio, ui } = this.c
    const e = journal.find(id)
    if (!e) return false
    audio.sfx('discover')
    ui.toast(e.title, quiet ? '' : e.note, e.icon, 'find')
    // a finished page deserves a word
    const cat = CATEGORIES.find((k) => k.id === e.category)!
    if (journal.countIn(cat.id) === journal.totalIn(cat.id)) setTimeout(() => ui.toast('Page complete', cat.title, '📖', 'find'), 1400)
    if (journal.count === journal.total) setTimeout(() => void ui.speak('', ['That is every page of the scrapbook, full.', 'The village will keep going without you, but it will know you were here.']), 3200)
    return true
  }

  /** Plays a held clip (reading, talking) for as long as `during` takes, then lets it go. */
  private async held(clip: Clip, during: () => Promise<void>) {
    const p = this.c.heroine.perform(clip)
    await new Promise((r) => setTimeout(r, 380))
    await during()
    this.c.heroine.animator.release()
    await p
  }

  private async talk(id: string, lines: string[][], gift?: () => Promise<void> | void) {
    const { life, ui, save } = this.c
    const v = life.villagers[id]
    const n = save.flag('talk:' + id, 0)
    // the first meeting is its own scene; after that they cycle through what else they have to say
    const set = n === 0 || lines.length < 2 ? lines[0] : lines[1 + ((n - 1) % (lines.length - 1))]
    save.setFlag('talk:' + id, n + 1)
    v.speakWith(true)
    await this.held(CLIPS.talk, async () => { await ui.speak(v.spec.name, set) })
    v.speakWith(false)
    if (n === 0 && gift) await gift()
  }

  private add(i: Interactable) { return this.c.interactions.add(i) }

  private frontOf(ry: number) { return { x: Math.sin(ry), z: Math.cos(ry) } }

  /** A spot at `r` from a centre, toward wherever she is now (so she walks to the near side). */
  private edge(cx: number, cz: number, r: number): () => Pt {
    return () => {
      const p = this.c.heroine.pos
      const dx = p.x - cx, dz = p.z - cz
      const d = Math.hypot(dx, dz) || 1
      const q = freeSpot(this.c.world, cx + (dx / d) * r, cz + (dz / d) * r, 0.3)
      return q
    }
  }

  /* ------------------------------------------------------------- the world */
  private register() {
    const { village, life, heroine, ui, journal, audio, world, save } = this.c
    const { square, bakery, cottage, fields, forest } = village

    /* --- the bakery bell, and Odile --- */
    this.add({
      id: 'bakery-bell', label: 'Ring the bell', x: bakery.bell.at.x, z: bakery.bell.at.z, lift: 2.1, radius: 3.6,
      stand: bakery.doorFront,
      fresh: () => !save.flag('knot', false),
      run: async () => {
        await heroine.clip('ring', (n) => { if (n === 'ring') { bakery.bell.ring(); audio.sfx('bell') } })
        if (!save.flag('knot', false)) {
          save.setFlag('knot', true)
          this.find('v-baker', true)
          const baker = life.villagers.baker
          baker.speakWith(true)
          await this.held(CLIPS.talk, () => ui.speak('Odile', ['Oh! Good morning. Or is it afternoon? The bread never tells me.', 'Here — it is still warm. Cinnamon. Do not tell the others I gave you the good one.']))
          baker.speakWith(false)
          await heroine.clip('receive', (n) => { if (n === 'receive') { audio.sfx('pop'); this.find('k-knot') } })
        } else ui.toast('Odile waves from the window', '', '🥖')
      },
    })

    for (const [id, label, giftId] of [
      ['baker', 'Say hello to Odile', null],
      ['florist', 'Talk to Marguerite', 'f-tulip'],
      ['grocer', 'Talk to Mr. Alder', 'k-apple'],
      ['gardener', 'Talk to Tamsin', null],
      ['fisher', 'Talk to Fennel', 'k-feather'],
      ['stroller', 'Say hello to Mrs. Hollis', null],
    ] as const) {
      const v = life.villagers[id]
      const found = { baker: 'v-baker', florist: 'v-florist', grocer: 'v-grocer', gardener: 'v-gardener', fisher: 'v-fisher', stroller: 'v-stroller' }[id]
      const lines = DIALOGUE[id]
      const i = this.add({
        id: 'talk-' + id, label, x: v.pos.x, z: v.pos.z, lift: 1.6, radius: 3.0,
        // the gardener is behind the cottage fence: from outside, the way to her is through the gate
        stand: id === 'gardener' ? () => (!cottage.gate.open && heroine.pos.x > cottage.gate.at.x ? cottage.gate.outside : null) : undefined,
        fresh: () => !journal.found(found),
        run: async () => {
          if (id === 'gardener' && !cottage.gate.open && heroine.pos.x > cottage.gate.at.x) {
            ui.toast('The gate is shut', 'Open it, and the garden is yours.', '🚪')
            return
          }
          this.find(found, true)
          await this.talk(id, lines, async () => {
            if (!giftId) return
            await heroine.clip('receive', (n) => { if (n === 'receive') { audio.sfx('pop'); this.find(giftId) } })
          })
        },
      })
      if (id === 'stroller') { v.onMove = (x, z) => { i.x = x; i.z = z } }
    }

    /* --- the noticeboard --- */
    this.add({
      id: 'noticeboard', label: 'Read the notices', x: square.board.front.x, z: square.board.front.z, lift: 1.8, radius: 3.2,
      stand: square.board.front,
      fresh: () => !journal.found('p-noticeboard'),
      run: async () => {
        const n = save.flag('notice', 0)
        save.setFlag('notice', n + 1)
        const [title, lines] = NOTICES[n % NOTICES.length]
        this.find('p-noticeboard', true)
        await this.held(CLIPS.read, () => ui.read(title, lines))
      },
    })

    /* --- benches --- */
    const benches = [...square.benches, cottage.bench]
    benches.forEach((b, k) => {
      const f = this.frontOf(b.ry)
      const exit = { x: b.seat.x + f.x * 0.95, z: b.seat.z + f.z * 0.95 }
      this.add({
        id: 'bench-' + k, label: 'Sit down', x: b.seat.x, z: b.seat.z, lift: 0.9, radius: 2.4,
        stand: exit,
        fresh: () => !journal.found('p-bench'),
        run: async () => {
          // the 3D doll sits a little further back on the seat (her legs stretch out along it)
          const back = heroine.doll.faces3D ? 0.08 : 0
          await heroine.sit(b.seat.x - f.x * back, b.seat.z - f.z * back, exit)
          // from the front of the bench, so the view is of her and what she is looking at, not the back of the slats
          this.c.camera.turnTo(b.ry, 0.38)
          this.find('p-bench')
        },
      })
    })

    /* --- the fountain --- */
    this.add({
      id: 'fountain', label: 'Make a wish', x: WORLD.fountain.x, z: WORLD.fountain.z, lift: 2.2, radius: 4.6,
      stand: this.edge(WORLD.fountain.x, WORLD.fountain.z, 2.75),
      fresh: () => !journal.found('k-coin'),
      run: async () => {
        await heroine.clip('toggle', (n) => { if (n === 'toggle') { audio.sfx('coin') } })
        this.find('p-fountain', true)
        if (!this.find('k-coin')) ui.toast('You wish for something small', 'It is already on its way.', '🪙')
      },
    })

    /* --- the market stall --- */
    const stall = square.stalls[1] ?? square.stalls[0]
    this.add({
      id: 'honey', label: 'Take a jar of honey', x: stall.front.x, z: stall.front.z, lift: 1.4, radius: 3.2,
      stand: stall.front,
      fresh: () => !journal.found('k-honey'),
      run: async () => {
        await heroine.clip('receive', (n) => { if (n === 'receive') { audio.sfx('coin', 0.6); audio.sfx('pop'); this.find('k-honey') } })
        ui.toast('You leave a coin in the tin', '', '🪙')
      },
    })

    /* --- the cottage: the gate, the door, the well --- */
    const g = cottage.gate
    this.add({
      id: 'gate', label: () => (g.open ? 'Close the gate' : 'Open the gate'), x: g.at.x, z: g.at.z, lift: 1.5, radius: 3.0,
      stand: () => { const o = heroine.pos.x > g.at.x; return { x: o ? g.outside.x - 0.3 : g.inside.x + 0.3, z: g.at.z } },
      fresh: () => !g.open,
      run: async () => {
        await heroine.clip('toggle', (n) => { if (n === 'toggle') { g.setOpen(!g.open); audio.sfx('creak') } })
      },
    })
    this.add({
      id: 'knock', label: 'Knock on the door', x: cottage.doorstep.x, z: cottage.doorstep.z, lift: 1.7, radius: 2.6,
      stand: cottage.doorstep,
      run: async () => {
        await heroine.clip('ring', (n) => { if (n === 'ring') audio.sfx('knock') })
        ui.toast('Nobody comes to the door', 'But the chimney is smoking, so someone is home.', '🏡')
      },
    })
    this.add({
      id: 'well', label: 'Peek down the well', x: cottage.well.x, z: cottage.well.z, lift: 1.2, radius: 2.8,
      stand: this.edge(cottage.well.x, cottage.well.z, 1.2),
      run: async () => {
        await heroine.gesture('crouchLook', cottage.well.x, cottage.well.z)
        audio.sfx('splash', 0.5)
        ui.toast('Somewhere far down, a small splash', 'Or an echo of one.', '💧')
      },
    })

    /* --- the cat --- */
    const cat = life.cat
    this.catI = this.add({
      id: 'cat', label: 'Pet the cat', x: cat.pos.x, z: cat.pos.z, lift: 0.9, radius: 2.8,
      available: () => cat.state !== 'walk',
      stand: () => { const p = heroine.pos; const dx = p.x - cat.pos.x, dz = p.z - cat.pos.z, d = Math.hypot(dx, dz) || 1; return { x: cat.pos.x + (dx / d) * 0.62, z: cat.pos.z + (dz / d) * 0.62 } },
      fresh: () => !journal.found('a-cat'),
      run: async () => {
        cat.petted(5)
        await heroine.gesture('pet', cat.pos.x, cat.pos.z, (n) => {
          if (n === 'touch') { audio.sfx('meow', 0.8); this.find('a-cat') }
          if (n === 'stroke') audio.sfx('purr')
        })
      },
    })
    cat.onMove = (x, z) => { this.catI.x = x; this.catI.z = z }

    /* --- flowers to pick --- */
    const patches: { id: string; flower: string; label: string; x: number; z: number; r: number }[] = [
      { id: 'f-daisy', flower: 'daisy', label: 'Pick a daisy', x: -14.5, z: 18.2, r: 0.9 },
      { id: 'f-poppy', flower: 'poppy', label: 'Pick a poppy', x: 23.2, z: 6.6, r: 0.9 },
      { id: 'f-bluebell', flower: 'bluebell', label: 'Pick a bluebell', x: -6.5, z: -34.5, r: 0.9 },
      { id: 'f-lavender', flower: 'lavender', label: 'Pick some lavender', x: -31.9, z: 1.6, r: 1.3 },
      { id: 'f-rose', flower: 'rose', label: 'Pick a rose', x: -33.6, z: 10.9, r: 1.15 },
    ]
    for (const p of patches) {
      this.add({
        id: 'pick-' + p.flower, label: p.label, x: p.x, z: p.z, lift: 0.6, radius: 2.4,
        stand: this.edge(p.x, p.z, p.r + 0.45),
        fresh: () => !journal.found(p.id),
        available: () => (this.cooldowns.get('pick-' + p.flower) ?? 0) < this.time,
        run: async () => {
          await heroine.gesture('pick', p.x, p.z, (n) => {
            if (n === 'grasp') audio.sfx('rustle', 0.6)
            if (n === 'taken') {
              audio.sfx('pop', 0.6)
              if (!this.find(p.id)) ui.toast(`A ${p.flower} for the pocket`, 'It will grow back by the time you are.', '🌸')
              this.cooldowns.set('pick-' + p.flower, this.time + 45)
            }
          })
        },
      })
    }

    /* --- the snail and the mushroom ring: things worth bending down to --- */
    const snail = life.snail
    this.add({
      id: 'snail', label: 'Look closer', x: snail.pos.x, z: snail.pos.z, lift: 0.5, radius: 2.4,
      fresh: () => !journal.found('a-snail'),
      stand: () => { const p = heroine.pos; const dx = p.x - snail.pos.x, dz = p.z - snail.pos.z, d = Math.hypot(dx, dz) || 1; const q = freeSpot(world, snail.pos.x + (dx / d) * 0.7, snail.pos.z + (dz / d) * 0.7, 0.3); return q },
      run: async () => { await heroine.gesture('crouchLook', snail.pos.x, snail.pos.z); this.find('a-snail') },
    })
    const ring = forest.mushroomRing
    this.add({
      id: 'mushrooms', label: 'Look closer', x: ring.x, z: ring.z, lift: 0.7, radius: 3.2,
      fresh: () => !journal.found('p-hollow'),
      stand: this.edge(ring.x, ring.z, 2.1),
      run: async () => { await heroine.gesture('crouchLook', ring.x, ring.z); this.find('p-hollow') },
    })

    /* --- the south meadow: scarecrow, picnic, train --- */
    const sc = fields.scarecrow
    this.add({
      id: 'scarecrow', label: 'Say hello', x: sc.x, z: sc.z, lift: 2.2, radius: 3.6,
      stand: this.edge(sc.x, sc.z, 1.5),
      run: async () => {
        await heroine.clip('wave')
        ui.toast('The scarecrow says nothing', 'But the wind lifts his sleeve and waves back.', '🌾')
      },
    })
    const pic = fields.picnic
    this.add({
      id: 'picnic', label: 'Share the picnic', x: pic.x, z: pic.z, lift: 0.7, radius: 3.2,
      fresh: () => !journal.found('k-pie'),
      stand: { x: pic.x - 0.2, z: pic.z + 1.3 },
      run: async () => {
        await heroine.clip('happy')
        this.find('k-pie')
      },
    })
    const rail = village.railway
    this.trainI = this.add({
      id: 'train', label: 'Wave at the train', x: 0, z: 0, lift: 2.4, radius: 14,
      available: () => rail.visible && Math.hypot(rail.position.x - heroine.pos.x, rail.position.z - heroine.pos.z) < 22,
      fresh: () => !journal.found('p-train'),
      run: async () => { await heroine.clip('wave'); this.find('p-train') },
    })
    rail.whistle = () => audio.sfx('whistle', 0.8)
    rail.onPass = (x, z) => { this.trainI.x = x; this.trainI.z = z }

    /* --- the animals that come and go: found by being near them --- */
    life.birds.onSeen = (kind) => { if (kind === 'robin') this.find('a-robin') }
  }

  /* ----------------------------------------------------------------- frame */
  update(dt: number) {
    this.time += dt
    const { heroine, village, life } = this.c
    const p = heroine.pos
    const near = (x: number, z: number, r: number) => Math.hypot(p.x - x, p.z - z) < r
    // places: found by arriving
    if (near(WORLD.fountain.x, WORLD.fountain.z, 5.2)) this.find('p-fountain')
    if (near(village.windmill.x, village.windmill.z, 16)) this.find('p-windmill')
    if (near(village.cottage.doorstep.x, village.cottage.doorstep.z, 9)) this.find('p-cottage')
    if (Math.abs(p.x - WORLD.bridge.x) < 4.5 && Math.abs(p.z - WORLD.bridge.z) < 1.6) this.find('p-bridge')
    if (near(village.forest.mushroomRing.x, village.forest.mushroomRing.z, 3.5)) this.find('p-hollow')
    // animals: found by seeing them
    for (const b of life.butterflies.positions()) if (Math.hypot(b.x - p.x, b.z - p.z) < 2.6 && Math.abs(b.y - (p.y + 0.8)) < 1.8) { this.find('a-butterfly'); break }
    for (const d of life.ducks.positions()) if (Math.hypot(d.x - p.x, d.z - p.z) < 7) { this.find('a-duck'); break }
    if (Math.hypot(life.frog.pos.x - p.x, life.frog.pos.z - p.z) < 3.2) this.find('a-frog')
    if (Math.hypot(life.snail.pos.x - p.x, life.snail.pos.z - p.z) < 1.4) this.find('a-snail')
  }
}

/* ---------------------------------------------------------------- dialogue */
const DIALOGUE: Record<string, string[][]> = {
  baker: [
    ['Ah, you again. The good kind of again.'],
    ['The trick is patience. Bread rises when nobody is watching.', 'Same as people, really.'],
    ['Mind the bell. It has opinions about being rung twice.'],
    ['If you see the grey cat by the cottage, tell her there is a heel of loaf with her name on it.'],
  ],
  florist: [
    ['I talk to the tulips. They do not answer, but they lean in.', 'Take one. It will look better in your pocket than on my shelf.'],
    ['Roses want sun. Lavender wants to be left alone.', 'Like most people I know.'],
    ['Rain tomorrow, I think. The marigolds are closing early.'],
  ],
  grocer: [
    ['Apples! Polished this morning. By me. With my sleeve.', 'Go on, take the shiny one.'],
    ['I know what everybody in this village is cooking, by what they buy.', 'I will never tell. Mostly.'],
    ['Pears are a lot like friends. Wait a day and they are much better.'],
  ],
  gardener: [
    ['Careful of the lavender, dear. It is sulking.', 'And the tomatoes are doing very well, no thanks to the tomatoes.'],
    ['Water in the morning, worry in the afternoon.', 'Or the other way round. I forget.'],
    ['The gate squeaks so I know when the cat goes out. She thinks she is being sneaky.'],
  ],
  fisher: [
    ['Shh — oh. It is all right. They cannot hear us. I do not think.', 'I have not caught anything today. It is going wonderfully.', 'Here. A feather. A heron dropped it and did not seem to miss it.'],
    ['The river tells you everything, if you stay still.', 'Mostly it says: keep going.'],
    ['I come for the quiet. The fish come for... I do not know why the fish come.'],
  ],
  stroller: [
    ['Just my eleven laps. Doctor’s orders.', 'The news is always better on the fourth.'],
    ['The fountain is in good voice today, is it not?'],
    ['A secret: the bench by the bakery is the best seat in the village.', 'Do not tell anyone.'],
  ],
}
