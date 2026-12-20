# The Little Things Village — audit, plan and status

Everything here lives in this repository. The earlier PuppetShow project was **only read, never written to**;
what was reused from it was reused by copying ideas and a few assets into this folder.

---

## 1. Asset inventory

### What the audit found

| Where | What | Verdict |
|---|---|---|
| `PuppetShow` (React + react-three-fiber, three 0.187) | A paper-cut theatre. Its Ismerie puppet is **not a 3D model**: it is flat layered PNG pieces rigged in code. No GLB, no skeleton, no animation clips. | Architecture ideas reused (paper doll, stepped "on twos" timing, handmade materials). No code copied verbatim; no files modified. |
| `OC PACK 1/` (8 Gemini images) | The protagonist: a girl with curly black hair and a yellow hairclip, sage-green rolled-sleeve shirt, terracotta pinafore with a lace hem, cream cuffed trousers with knee tabs and brass rivets, brown boots. | **Chosen as the protagonist.** Cut into pieces (below). |
| `OC PACK 1/details 1.txt`, `details 2.txt` | The brief and advice for the character. | Read and followed. |
| `OC PACK 1/references/` (10 jpgs) | Mood references. | **Not opened.** Style decisions came from the brief's written palette. |

### What was made from them

* `public/character/` — **25 PNG pieces + `manifest.json`**, cut from the OC pack by the scripts in `tools/oc/` (`segment`, `matte`, `cut`, `build-assets`, `inspect`): hair front/back, hairclip, collar, shirt, pinafore, two sleeves, two forearms, two hands, two thighs, two shins, two boots, rivet, and six faces (gentle, delight, sad, surprise, sleepy, cross).
* **No other binary assets.** Every texture is painted procedurally on a canvas at start-up (plaster, roof tile, planks, stone, cloth, cotton smoke, paper clouds, sparkle, butterfly wings…), every model is built from code, every sound is synthesised. There are no audio files, no GLB files and no external images apart from the character.

### Where the Ismerie puppet fits

Ismerie was **not** used as the protagonist (the OC girl is). She is a good candidate for a villager later; her pieces are not in this project.

---

## 2. Technical implementation plan (as built)

**Stack:** Vite 8 · TypeScript · three 0.187, plain (no React). One bundle, 824 kB (229 kB gzipped).

```
src/
  main.ts                 boot: save, journal, UI, then the Experience
  core/
    Experience.ts         owns renderer, world, loop; ties every system together
    Clock.ts              smooth time + "stepped" time (15 fps handmade / 12 classic / smooth)
    Renderer.ts           EffectComposer: tilt-shift, grade, stepped grain
    CameraController.ts   third-person, damped, pulls in for walls, turnTo(), calm mode
    Input.ts              keyboard, mouse drag, touch joystick
    Interactions.ts       InteractionManager: nearest in reach, prompt, E/click/tap, walk-then-do
    Pathfinding.ts        grid A* for "walk to" (goes round benches, fountains, fences)
    Collision.ts          circles + oriented boxes, spatial grid
    Quality.ts            low / medium / high presets (?q=low|medium|high forces one)
    AssetManager.ts       loads the character with progress
  character/
    dollSpec.ts           the paper doll's skeleton as data (pins, lengths, channels)
    PaperDoll.ts          builds the rig from the PNG pieces, billboards it, foot grounding
    clips.ts              hand-posed key-pose clips with events (grasp, taken, touch, ring…)
    DollAnimator.ts       base walk/idle/breath + layered overlay clips, blends, release()
    CharacterController.ts movement, collision, walk-to, sit/stand, idle gestures
  art/                    procedural textures, materials (patchHandmade shader hook), geometry helpers
  world/
    Terrain, Sky, DayNight, Environment   ground (painted mask), sky, moods, light
    Village.ts            builds everything; returns a typed VillageInfo
    locations/            Square, Shops, Cottage, Outskirts (forest, windmill, railway, fields, riverside)
    props/                Building, Furniture, Fountain, River+Bridge, Nature (instanced trees/grass/flowers), Batch
    actors/               Creatures (cat, birds, butterflies, ducks, frog, snail),
                          Villagers (six neighbours), Ambient (weather, smoke, petals, rain, fireflies, lamp light), Life
  systems/                Save (localStorage), Journal (32 entries), Story (every interaction + dialogue), Audio (WebAudio)
  ui/                     UI.ts + base.css: title card, prompts, toasts, dialogue, notices, journal, settings
  debug/Reachability.ts   dev-only: `village.audit()` lists anything she cannot walk up to
```

**Principles that shaped it**

* *Reusable and cheap.* Static props are merged per material (`Batch`) so the village is a few hundred draw calls; trees, grass, flowers and cobbles are instanced; geometry and materials are cached.
* *Hand-made look.* One shader hook (`patchHandmade`) gives every material a world-space tone blotch (no visible tiling), wet darkening, stepped wind sway, night glow and a dither-fade for foliage between camera and heroine. Animation is sampled on twos with a small "boil" jitter, so it reads as stop-motion but stays smooth to control.
* *Delta-time everywhere.* Movement, camera, AI and weather use `dt`; only the *display* of poses is quantised.
* *Extensible.* A new place is a function `build…(world)` returning a typed info object; a new interaction is one `add({ id, label, x, z, stand, run })` in `Story.ts`; a new clip is data in `clips.ts`; a new journal page is a row in `Journal.ts`.
* *Persistence.* `Save` writes progress, settings and her position to `localStorage` (versioned, tolerant of corruption).
* *Resize, disposal, quality.* `Experience` handles resize and exposes `dispose()`; quality presets scale shadows, terrain, instancing counts, particles and post effects.

---

## 3. World layout plan

x east, z south, y up (north is −z). One unit ≈ the heroine's height.

| Area | Where | What is there |
|---|---|---|
| **The square** | centre (0, 0.5) | Fountain with a glazed bird; ~3 000 hand-laid cobbles; 4 benches; 10 lamp posts; noticeboard (−11.9, −2); two market stalls; a bicycle; flower beds; bunting; shade trees. |
| **Bakery** | (−6.8, −9.6) | Mustard house, awning, bread table, chalkboard, a bell that really swings; Odile kneading. |
| **Flower shop** | (7, −9.9) | Rose house, glass greenhouse, buckets, tiered stand, hanging baskets; Marguerite arranging. |
| **Grocery** | (9.6, 10.6) | Timber house, crates of fruit, cart, barrels; Mr. Alder sorting apples. |
| **West: the cottage** | (−35, 5) | Fenced garden with a working gate, rose arch, vegetable beds, flower beds, lavender, well, rain barrel, washing line, fruit trees, a bench; Tamsin watering, the garden cat, a snail. |
| **East: river and bridge** | x ≈ 37 | A paper-strip river (ducks, lily pads, a frog, reeds), a humped wooden bridge with lanterns; Fennel fishing from the bank. |
| **North: forest** | z < −20 | Instanced pines and round trees, moss, logs, a mushroom ring at (11.5, −40.5), bluebells. |
| **South: meadows** | z > 15 | Wildflowers and grass, picnic blanket (14, 22), scarecrow (−22, 30), hay bales, a low stone wall, the windmill (26, 47) with turning sails. |
| **Far south: railway** | z ≈ 74 | Track and a small paper train that passes every minute or two and whistles. |
| **Paths** | spline curves | Dirt paths with stones along them join every area. |

---

## 4. Animation clips for the puppet

Built (`src/character/clips.ts`, `DollAnimator.ts`) — all front-view paper-doll clips, layered over the base body:

* **Base:** breathing, weight shift, walk (scissor stride, lift, waddle, arm swing, card turn, skirt and hair follow-through), run, blink (mood-driven).
* **Contextual:** pick (reaches with the arm on the flower's side), pet, reach, water, crouch-look, ring (bell and door knock), toggle (gate, coin), receive, read (held), talk (held), sit down / sit idle / stand up, wave, happy, curious, sniff, hop, bend-look.
* **Idle variations** (weighted random after standing still): look around, tilt head, shift weight, adjust apron, brush hair, stretch, curious, look at flowers.
* Each clip has anticipation, a hold, follow-through and **named events** that gameplay hangs on (`grasp`, `taken`, `touch`, `stroke`, `ring`, `toggle`, `receive`).

Done since, as an option: **a 3D felt doll** with a real stride, every viewing angle and the same gestures and faces (see `docs/CHARACTER_3D.md`). The paper doll still lacks side and back views; sweeping/hugging/carrying poses; a proper "hold an object in hand" system (flower, pastry) beyond the prompt toasts.

---

## 5. Additional assets needed

Priority order for the next pass:

1. **Side-view and back-view pieces** of the OC girl (head/hair, torso, arm, leg, boot) so she is not only a front card. Until then she billboards to the camera and "card-turns" when she moves sideways.
2. **Held-item art** (a flower, a pastry, an apple, a coin) as small paper cut-outs for her hand.
3. **A second and third villager reference sheet** (the current neighbours are code-built felt figures — charming, but a hand-drawn face set would match the heroine more closely).
4. **Hand-painted sky and cloud cards** and a few **foreground paper frames** (leaves, a window edge) for depth.
5. **Real foley and a short music loop** to replace the synthesised sound (the synthesis is functional, not final).
6. **Cottage interior** (a small room with a window seat) for a quiet ending.

---

## 6. Roadmap, dependencies and status

| # | Phase | Depends on | Status |
|---|---|---|---|
| 1 | Visual foundation: renderer, materials, terrain, sky, day/night | — | **Done** |
| 2 | Village construction: square, shops, cottage, river, forest, windmill, railway | 1 | **Done** |
| 3 | Character: rig, animator, controller, collision, pathing | OC pieces | **Done** (front view only) |
| 4 | Interactions: manager, prompts, ~30 interactions, dialogue, notices | 2, 3 | **Done** |
| 5 | Ambient life: cat, birds, butterflies, ducks, frog, snail, six neighbours, smoke, petals, rain, fireflies, lamp light | 2 | **Done** |
| 6 | Discovery: 32-entry scrapbook journal, save/continue | 4 | **Done** (the train entry needs the train to pass) |
| 7 | Atmosphere: weather, night, procedural sound, title card, settings | 1, 5 | **Done** (rain and night; no seasons) |
| 8 | Polish and release: side/back art, held items, interior, real audio, camera zones, mobile tuning, gamepad | art in §5 | **Next** |

Known gaps are listed in the README.
