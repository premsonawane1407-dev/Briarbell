# The 3D heroine (the felt doll)

An option next to the paper doll: **Settings → Character**. Both bodies are driven by the same animator, so every gesture, face and idle
works with either, and the choice is remembered.

## What it is made from

| Input (not shipped, in `references/model/`) | Used for |
|---|---|
| `1.stl`: the sculpted figure, faceless (181k triangles, one closed shell, standing on Z in an A-pose) | the body |
| the faceless photograph of the felt doll (`b59579a5-….png`) | colour: the front is painted straight from it |
| the 2D face plates (`public/character/face-*.png`) | the six expressions |

`npm run assets3d` turns them into `public/character3d/` (what the game loads):

* `heroine.glb` (80k triangles, 2.3 MB) and `heroine-low.glb` (30k, used on the *low* quality preset): one skinned mesh, vertex colours, 17 bones.
* `face-<id>.png` and `faces.json`: the six faces as transparent feature decals (brows, eyes, lips).

## The pipeline (`tools/stl/`)

1. **`mesh.mjs`**: weld the triangle soup, re-orient to Y-up facing +Z, simplify with meshoptimizer (error about 0.0002 at 80k).
2. **`skeleton.mjs`**: joints fitted from cross-sections of the sculpt (`slices.mjs` prints them), and per-vertex skin weights: head, trunk
   (hips → spine → chest by height), arms and legs by distance to the limb's centre line, plus "outside the body's outline is an arm" so the
   mitten hands move rigidly. Up to four bones per vertex.
3. **`paint.mjs`**: the front is the photograph, sampled at each vertex (a small vertical warp matches the boots). The photo cannot show her
   back, so the back is painted by rules (hair, sage shirt, terracotta straps and skirt, cream trousers) from real pixels of the same cloths, so it
   has the same mottled linen look. The arms are painted by position along the arm (sleeve, then skin). Colours are then enriched a little
   (saturation, warm hair).
4. **`glb.mjs`**: writes the GLB (bones have no rest rotation, so each bone's axes are the world axes). The nose and face position are stored in
   the file's `extras`, so the game can hang the face decals from them.
5. **`build-faces.mjs`**: keeps only what differs from skin in each face plate (the sculpt has its own skin and nose).

## In the game (`src/character/Doll3D.ts`)

* `Doll3D` implements the same `Doll` interface as `PaperDoll`. The controller passes the stride phase and her facing; `apply(pose)` turns the
  animator's channels into bone rotations (arms lift and fold, crouch, sit, head nod/turn/tilt, lean, hop, breath).
* **A real stride**: thighs swing forward and back, knees lift as a leg comes through, arms swing against the legs, the trunk counter-twists.
* **Planted feet**: after posing, the lowest sole point decides how high the hips ride, so her boots rest on the ground in every pose.
* **Facing**: she turns to where she is walking; toward whatever she is about to pick, pet, read or talk to; to the front of a bench when she sits;
  and after a few idle seconds a little toward the camera, so her face is seen.
* **Expressions**: the face decal is projected onto the sculpt's head (three's `DecalGeometry`), rides on the head bone, and its texture is swapped
  between faces. Blinks use the sleepy face, as for the paper doll.
* Poses are applied at the paper's cadence (15 or 12 a second), so she moves on twos like the rest of the world.
* Cloth look: `MeshPhysicalMaterial` with sheen (the faint fuzz of felt at grazing angles), matt, vertex-coloured; she casts and receives real shadows.

## Using a different model

Anything exported as a GLB with a skinned mesh and bones named exactly:
`Hips, Spine, Chest, Neck, Head, UpperArmA, ForearmA, HandA, UpperArmB, ForearmB, HandB, ThighA, ShinA, FootA, ThighB, ShinB, FootB`
(A is the viewer's left, x < 0, when she faces the camera; B the right) loads as is. Put it at `public/character3d/heroine.glb`, about 1.12 tall
with feet at y = 0, facing +Z, in a rest pose with arms hanging, and add `extras.face = { width, nose: [x, y, z] }` for the face decals. Bones must
have **no rest rotation** (the pose code assumes the world axes), and the standing arms are assumed to hang slightly out, like the sculpt's A-pose.

To rebuild from another sculpt: `node tools/stl/build-heroine3d.mjs --model path/to/file.stl --photo path/to/photo.png`. The joint positions in
`skeleton.mjs` and the landmark heights in `paint.mjs` were fitted to this sculpt and will need adjusting for a different one.

## Known limits

* No skirt or hair bones yet: the pinafore and curls move with the body they are attached to, not on their own.
* Held items (a flower, a pastry) still appear as toasts, not in her hand.
* The back of her is painted by rules, not from art; a back-view photograph would improve it.
* The paper doll's gesture clips were posed for a flat card, so some (the flower pick) show as a sideways reach rather than a reach forward.
* A second sculpt with a modelled face (`Gemini_Generated_Image_….stl`) was also supplied; it has the face baked in, so its expressions could not be
  swapped, and it is not used. A third (`2.stl`) is a different character and is not used.
