# The Little Things Village

A small, explorable, handmade-looking village: a stop-motion storybook miniature in the browser. You play the girl from the OC pack
(curly hair, yellow hairclip, terracotta pinafore) and wander a square, three shops, a cottage garden, a river, a forest, a windmill and a railway.
Nothing is in a hurry.

## Run it

```powershell
npm install
npm run dev          # http://localhost:5174
```

| Command | What it does |
|---|---|
| `npm run dev` | dev server on port 5174 |
| `npm run typecheck` | TypeScript, no emit |
| `npm run build` | typecheck + production build to `dist/` |

Add `?q=low`, `?q=medium` or `?q=high` to force a quality preset (otherwise: high on desktop, low on touch or small screens).

## Controls

| | |
|---|---|
| Move | `W A S D` / arrow keys, or the left thumb on touch |
| Run | `Shift` |
| Look | drag the mouse (or the right thumb); mouse wheel to zoom; `Q`/`R` turn the view |
| Touch things | `E`, `Enter` or `Space` when a paper label appears — or click / tap the sparkle, and she walks there first |
| Hop | `Space` when there is nothing to touch |
| Journal | `J` |
| Settings | `Esc` |
| Mute | `M` |

## What there is to do

* Ring the bakery bell and meet Odile (she gives you a cinnamon knot). Talk to the florist, grocer, gardener, fisher and Mrs. Hollis (who walks laps of the fountain).
* Pick flowers, pet the cat, look at a snail and a mushroom ring, wave at the scarecrow, share the picnic, make a wish at the fountain, peek down the well.
* Open the cottage gate (the cat can only wander out once you have), knock on the door, read the noticeboard, sit on any bench.
* Cross the bridge, watch the ducks, stand near the windmill, wave at the afternoon train.
* Everything you find goes into a **scrapbook journal** (32 entries over five pages). Progress and your position are saved in the browser.
* Settings: **character** (the felt 3D doll, or the original paper doll), sound and music volume, time of day (or let the day pass), rain, motion cadence (15/12 per second or smooth), calm mode (no wobble or camera drift), detail.

## Notes for developers

* `src/world/Village.ts` builds the world; `src/systems/Story.ts` registers every interaction and every line of dialogue; `src/systems/Journal.ts` is the list of collectibles.
* Dev only: open the console and run `village.audit()` — it floods outward from the spawn point and lists any interaction or neighbour she cannot walk up to.
* `village.advance(seconds)` runs the simulation by hand (useful in a hidden tab, where the browser throttles animation).
* The paper doll comes from `public/character/` (cut from the OC pack by `tools/oc/*.mjs`); the 3D doll from `public/character3d/` (built from a sculpt and the doll's photograph by `npm run assets3d`). Nothing else is a binary asset: textures are painted and sounds are synthesised at start-up.
* See `docs/PROJECT_AUDIT.md` for the asset inventory, plan, layout, clip list, missing assets and roadmap.

## Known limitations (honest list)

* The paper doll is flat and front-facing (she turns like a card). The felt 3D doll (the default; see `docs/CHARACTER_3D.md`) has every angle, but no skirt or hair motion of its own yet, and its back is painted by rules rather than from art.
* Held items (a flower, a pastry) appear as toasts and journal entries, not in her hand.
* Neighbours are code-built felt figures with a handful of lines each; they do not walk beyond Mrs. Hollis's laps.
* Sound is synthesised (functional, not final). Nothing has been tested with real speakers or a gamepad.
* No seasons, no cottage interior, no camera auto-zones. Touch controls exist but have had only a layout check, not a device test.
* Performance was measured by draw-call and triangle count (about 500 calls and 1.7 M triangles including shadows on *high*), not on real low-end hardware.
