/**
 * The paper doll's skeleton, in "doll pixels": a flat, front-facing puppet 848 units tall (hair top to boot sole), measured from the
 * reference photograph of the assembled doll. Every number here is where a real piece of paper would be pinned. The rig builds from
 * these; the animator drives the channels below.
 */
export const DOLL_PX = 848
/** World height of the doll, in world units (1 unit ≈ her height; houses are built around this). */
export const DOLL_HEIGHT = 1.12
export const DOLL_SCALE = DOLL_HEIGHT / DOLL_PX

/** The channels a pose is made of. Angles in radians, offsets in doll pixels, the rest unitless. */
export const CHANNELS = [
  'hop', // lift of the whole body off the ground
  'sway', // sideways shift of the pelvis
  'crouch', // 0..1 how far the knees fold (she drops)
  'sit', // 0..1 thighs foreshortened toward the viewer, as when sitting
  'lean', // whole-torso tilt
  'squash', // 0..1 the torso foreshortens (bending forward)
  'twist', // turn of the whole card about the vertical
  'headTilt', 'headNod', 'headTurn',
  'shA', 'elA', 'wrA', // arm on the viewer's left (the doll's right)
  'shB', 'elB', 'wrB',
  'hpA', 'knA', 'anA', // leg on the viewer's left
  'hpB', 'knB', 'anB',
  'breath', // chest rising
  'skirt', // the pinafore's sway
  'hair', // the hair's swing
] as const
export type Channel = (typeof CHANNELS)[number]
export type Pose = Record<Channel, number>

export const makePose = (): Pose => {
  const p = {} as Pose
  for (const c of CHANNELS) p[c] = 0
  return p
}
export const copyPose = (a: Pose, b: Pose) => { for (const c of CHANNELS) a[c] = b[c] }

/** A resting stand: arms hang a little out from the body, as in the reference photograph. */
export const STAND: Pose = (() => {
  const p = makePose()
  p.shA = 0.2; p.shB = 0.2
  p.elA = 0.0; p.elB = 0.0
  p.wrA = 0.05; p.wrB = 0.05
  return p
})()

/** The faces she can wear (replacement animation: whole painted heads swapped, as a stop-motion animator swaps them). */
export type FaceId = 'gentle' | 'delight' | 'surprise' | 'sad' | 'cross' | 'sleepy'
export const FACES: Record<FaceId, string> = {
  gentle: 'face-gentle', delight: 'face-delight', surprise: 'face-surprise', sad: 'face-sad', cross: 'face-cross', sleepy: 'face-sleepy',
}

/* ---- the skeleton: positions of joints in doll pixels, y up from the ground ---- */
export const SK = {
  hipY: 415,
  hipX: 54,
  thighLen: 180, // hip to knee
  shinLen: 138, // knee to ankle
  waistY: 470, // the torso turns about here
  shoulderX: 73, shoulderY: 580,
  neckY: 640,
  sleeveLen: 108, // shoulder to elbow
  forearmLen: 84, // elbow to wrist
  seatY: 332, // pelvis height when seated on a 0.5-unit seat
}
