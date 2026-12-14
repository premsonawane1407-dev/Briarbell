import { CHANNELS, type Channel, type FaceId, type Pose } from './dollSpec'

/**
 * Hand-posed animation as key poses. A clip is a short list of poses with timings, in the way a stop-motion animator plans a shot:
 * an anticipation, the action, a hold, a settle. Channels a clip does not mention keep whatever the body was doing (walking, breathing).
 * The animator samples these at the paper's cadence, so every clip is also "stepped" without being low-frame-rate: the poses are
 * well-chosen and eased between, then shown on twos.
 */
export type Ease = 'io' | 'in' | 'out' | 'lin' | 'hold'
export interface Key { t: number; p: Partial<Pose>; ease?: Ease }
export interface ClipDef {
  name: string
  duration: number
  keys: Key[]
  loop?: boolean
  /** Stays on its last pose until released (sitting, reading, talking). */
  hold?: boolean
  face?: [number, FaceId][]
  /** Named moments the interaction can react to (the hand touches the flower). */
  events?: [number, string][]
  blendIn?: number
  blendOut?: number
}
export interface Clip extends ClipDef {
  tracks: Map<Channel, { t: number; v: number; ease: Ease }[]>
}

export function compile(def: ClipDef): Clip {
  const tracks = new Map<Channel, { t: number; v: number; ease: Ease }[]>()
  for (const k of def.keys) {
    for (const c of CHANNELS) {
      const v = k.p[c]
      if (v === undefined) continue
      let tr = tracks.get(c)
      if (!tr) tracks.set(c, (tr = []))
      tr.push({ t: k.t, v, ease: k.ease ?? 'io' })
    }
  }
  return { ...def, tracks }
}

const ease = (e: Ease, u: number) => {
  switch (e) {
    case 'in': return u * u
    case 'out': return 1 - (1 - u) * (1 - u)
    case 'lin': return u
    case 'hold': return u < 0.92 ? 0 : (u - 0.92) / 0.08
    default: return u * u * (3 - 2 * u)
  }
}

/** The value of one channel's track at time t (held before the first key and after the last). */
export function sampleTrack(tr: { t: number; v: number; ease: Ease }[], t: number): number {
  if (t <= tr[0].t) return tr[0].v
  for (let i = 1; i < tr.length; i++) {
    if (t <= tr[i].t) {
      const a = tr[i - 1], b = tr[i]
      const u = (t - a.t) / Math.max(1e-4, b.t - a.t)
      return a.v + (b.v - a.v) * ease(b.ease, u)
    }
  }
  return tr[tr.length - 1].v
}

/* ------------------------------------------------------------------ helpers */
type Part = Partial<Pose>
/** The arm on a side: +1 is the viewer's right (arm B), -1 the left (arm A). */
const arm = (side: number, sh: number, el: number, wr = 0): Part => (side > 0 ? { shB: sh, elB: el, wrB: wr } : { shA: sh, elA: el, wrA: wr })
const both = (sh: number, el: number, wr = 0): Part => ({ shA: sh, elA: el, wrA: wr, shB: sh, elB: el, wrB: wr })
const REST: Part = { shA: 0.2, elA: 0, wrA: 0.05, shB: 0.2, elB: 0, wrB: 0.05 }
const merge = (...p: Part[]): Part => Object.assign({}, ...p)

export type ClipName =
  | 'lookAround' | 'tiltHead' | 'shiftWeight' | 'adjustApron' | 'brushHair' | 'stretch' | 'lookAtFlowers' | 'wave' | 'hop' | 'sitDown' | 'sitIdle' | 'standUp'
  | 'read' | 'ring' | 'talk' | 'toggle' | 'receive' | 'sniff' | 'happy' | 'curious' | 'bendLook'

/** Clips that depend on which side the thing she is touching is on. */
export function sideClip(name: 'pick' | 'pet' | 'reach' | 'drink' | 'crouchLook' | 'water', side: number): Clip {
  switch (name) {
    case 'pick':
      return compile({
        name: 'pick', duration: 3.6, blendIn: 0.28, blendOut: 0.4,
        keys: [
          // anticipation: a small rise on the toes, the reaching arm drawn back
          { t: 0, p: merge({ crouch: 0, squash: 0, hop: 0, headNod: 0 }, arm(side, 0.2, 0)) },
          { t: 0.28, p: merge({ hop: 6, squash: -0.1, headNod: 4 }, arm(side, -0.1, 0.2)), ease: 'out' },
          // down and out to the flower
          { t: 0.95, p: merge({ hop: 0, crouch: 0.62, squash: 0.35, headNod: -14, lean: -side * 0.06, headTilt: side * 0.08 }, arm(side, 1.45, 0.35, 0.2), arm(-side, 0.55, 0.5)) },
          { t: 1.35, p: merge({ crouch: 0.66, squash: 0.38 }, arm(side, 1.55, 0.2, 0.35)), ease: 'out' },
          // the grasp and the pull: a tiny tug
          { t: 1.6, p: merge({ crouch: 0.6 }, arm(side, 1.5, 0.45, 0.5)), ease: 'out' },
          { t: 1.8, p: merge({ crouch: 0.5, headNod: -8 }, arm(side, 1.2, 0.9, 0.4)) },
          // up, flower to the face, a sniff
          { t: 2.4, p: merge({ crouch: 0, squash: 0.08, headNod: -3, lean: 0, headTilt: -side * 0.1, hop: 0 }, arm(side, 0.9, 2.1, 0.6), arm(-side, 0.2, 0)) },
          { t: 2.75, p: merge({ headNod: -10, squash: 0.14 }, arm(side, 0.95, 2.3, 0.55)) },
          { t: 3.1, p: merge({ headNod: 0, headTilt: 0, squash: 0 }, arm(side, 0.55, 1.4, 0.3)) },
          { t: 3.6, p: merge({ squash: 0 }, arm(side, 0.3, 0.7, 0.1)) },
        ],
        face: [[0, 'gentle'], [0.9, 'gentle'], [2.4, 'delight'], [3.3, 'gentle']],
        events: [[1.7, 'grasp'], [2.0, 'taken']],
      })
    case 'pet':
      return compile({
        name: 'pet', duration: 4.4, blendIn: 0.3, blendOut: 0.4,
        keys: [
          { t: 0, p: merge({ crouch: 0, squash: 0 }, arm(side, 0.2, 0)) },
          { t: 0.9, p: merge({ crouch: 0.85, squash: 0.28, headNod: -10, lean: -side * 0.04, headTilt: side * 0.1 }, arm(side, 0.9, 0.7, 0.2), arm(-side, 0.4, 0.5)), ease: 'out' },
          { t: 1.5, p: merge({ crouch: 0.88 }, arm(side, 1.3, 0.35, 0.5)) },
          { t: 1.8, p: arm(side, 1.3, 0.35, -0.3) },
          { t: 2.1, p: arm(side, 1.3, 0.35, 0.5) },
          { t: 2.4, p: arm(side, 1.3, 0.35, -0.3) },
          { t: 2.7, p: arm(side, 1.3, 0.35, 0.5) },
          { t: 3.1, p: merge({ crouch: 0.86, headTilt: side * 0.14 }, arm(side, 1.3, 0.35, -0.25)) },
          { t: 3.9, p: merge({ crouch: 0, squash: 0, headNod: 0, headTilt: 0, lean: 0 }, arm(side, 0.2, 0.1, 0), arm(-side, 0.2, 0, 0)) },
          { t: 4.4, p: merge({}, arm(side, 0.2, 0, 0.05)) },
        ],
        face: [[0, 'gentle'], [0.9, 'delight'], [3.7, 'gentle']],
        events: [[1.6, 'touch'], [2.4, 'stroke'], [3.0, 'stroke']],
      })
    case 'reach':
      return compile({
        name: 'reach', duration: 2.0, blendIn: 0.25, blendOut: 0.35,
        keys: [
          { t: 0, p: arm(side, 0.2, 0) },
          { t: 0.35, p: merge({ hop: 5, headNod: 3 }, arm(side, 0.1, 0.2)), ease: 'out' },
          { t: 0.8, p: merge({ hop: 8, headNod: 4, headTilt: side * 0.08 }, arm(side, 2.3, 0.2, 0.2)) },
          { t: 1.1, p: merge({ hop: 8 }, arm(side, 2.45, 0.15, 0.4)), ease: 'out' },
          { t: 1.6, p: merge({ hop: 0, headNod: 0, headTilt: 0 }, arm(side, 0.7, 0.6)) },
          { t: 2.0, p: arm(side, 0.2, 0, 0.05) },
        ],
        events: [[1.0, 'touch']],
      })
    case 'drink':
    case 'crouchLook':
      return compile({
        name: name, duration: 3.0, blendIn: 0.3, blendOut: 0.4,
        keys: [
          { t: 0, p: { crouch: 0, squash: 0 } },
          { t: 0.8, p: merge({ crouch: 0.7, squash: 0.3, headNod: -12, headTilt: side * 0.06 }, arm(side, 0.8, 0.6), arm(-side, 0.5, 0.5)) },
          { t: 2.2, p: merge({ crouch: 0.72, squash: 0.32, headNod: -14 }, arm(side, 0.9, 0.7), arm(-side, 0.5, 0.5)) },
          { t: 3.0, p: merge({ crouch: 0, squash: 0, headNod: 0, headTilt: 0 }, REST) },
        ],
        face: [[0, 'gentle'], [0.8, 'surprise'], [1.6, 'delight'], [2.8, 'gentle']],
      })
    case 'water':
      return compile({
        name: 'water', duration: 3.2, blendIn: 0.3, blendOut: 0.4,
        keys: [
          { t: 0, p: arm(side, 0.2, 0) },
          { t: 0.6, p: merge({ lean: side * -0.04, squash: 0.1 }, arm(side, 0.8, 1.1, 0.3)) },
          { t: 1.1, p: merge({ lean: side * -0.06 }, arm(side, 1.0, 1.0, 0.9)), ease: 'out' },
          { t: 1.5, p: arm(side, 1.0, 1.0, 1.0) },
          { t: 2.4, p: arm(side, 1.0, 1.0, 1.05) },
          { t: 2.9, p: merge({ lean: 0, squash: 0 }, arm(side, 0.5, 0.8, 0.2)) },
          { t: 3.2, p: arm(side, 0.2, 0, 0.05) },
        ],
        face: [[0, 'gentle'], [1.2, 'delight'], [2.8, 'gentle']],
        events: [[1.5, 'pour']],
      })
  }
}

export const CLIP_DEFS: Record<ClipName, ClipDef> = {
  lookAround: {
    name: 'lookAround', duration: 3.4, blendIn: 0.3, blendOut: 0.4,
    keys: [
      { t: 0, p: { headTurn: 0, headTilt: 0 } },
      { t: 0.55, p: { headTurn: -15, headTilt: -0.1, headNod: 2 } },
      { t: 1.35, p: { headTurn: -15, headTilt: -0.12, headNod: 3 }, ease: 'hold' },
      { t: 1.85, p: { headTurn: 14, headTilt: 0.1, headNod: 1 } },
      { t: 2.7, p: { headTurn: 14, headTilt: 0.12, headNod: 2 }, ease: 'hold' },
      { t: 3.4, p: { headTurn: 0, headTilt: 0, headNod: 0 } },
    ],
    face: [[0, 'gentle'], [1.9, 'delight'], [2.9, 'gentle']],
  },
  tiltHead: {
    name: 'tiltHead', duration: 2.4, blendIn: 0.25, blendOut: 0.35,
    keys: [{ t: 0, p: { headTilt: 0 } }, { t: 0.45, p: { headTilt: 0.2, headTurn: 3, headNod: 2 } }, { t: 1.7, p: { headTilt: 0.22, headTurn: 3, headNod: 2 }, ease: 'hold' }, { t: 2.4, p: { headTilt: 0, headTurn: 0, headNod: 0 } }],
    face: [[0, 'gentle'], [0.4, 'delight'], [1.9, 'gentle']],
  },
  shiftWeight: {
    name: 'shiftWeight', duration: 2.8, blendIn: 0.4, blendOut: 0.5,
    keys: [
      { t: 0, p: { sway: 0, lean: 0 } },
      { t: 0.5, p: { sway: 11, lean: -0.035, hpB: 0.1, knB: 0.15, headTilt: -0.04 } },
      { t: 1.9, p: { sway: 11, lean: -0.035, hpB: 0.1, knB: 0.15, headTilt: -0.04 }, ease: 'hold' },
      { t: 2.8, p: { sway: 0, lean: 0, hpB: 0, knB: 0, headTilt: 0 } },
    ],
  },
  adjustApron: {
    name: 'adjustApron', duration: 3.4, blendIn: 0.3, blendOut: 0.4,
    keys: [
      { t: 0, p: REST },
      { t: 0.5, p: merge({ headNod: -6 }, both(0.55, 1.55, 0.3)) },
      { t: 0.85, p: merge({}, both(0.55, 1.55, 0.7)) },
      { t: 1.15, p: both(0.55, 1.55, 0.2) },
      { t: 1.45, p: both(0.55, 1.55, 0.7) },
      { t: 1.8, p: both(0.5, 1.6, 0.25) },
      { t: 2.4, p: merge({ headNod: -2, headTilt: 0.06 }, both(0.5, 1.6, 0.25)) },
      { t: 3.4, p: merge({ headNod: 0, headTilt: 0 }, REST) },
    ],
    face: [[0, 'gentle'], [2.2, 'delight'], [3.0, 'gentle']],
  },
  brushHair: {
    name: 'brushHair', duration: 3.2, blendIn: 0.3, blendOut: 0.4,
    keys: [
      { t: 0, p: REST },
      { t: 0.6, p: merge({ headTilt: -0.12, headNod: 3 }, arm(1, 1.9, 2.0, 0.4)) },
      { t: 1.0, p: arm(1, 2.15, 2.2, 0.6) },
      { t: 1.35, p: arm(1, 1.95, 2.05, 0.1) },
      { t: 1.7, p: arm(1, 2.15, 2.2, 0.6) },
      { t: 2.05, p: arm(1, 1.95, 2.05, 0.1) },
      { t: 2.6, p: merge({ headTilt: 0, headNod: 0 }, arm(1, 0.9, 1.0, 0.2)) },
      { t: 3.2, p: merge({}, arm(1, 0.2, 0, 0.05)) },
    ],
    face: [[0, 'gentle'], [1.0, 'delight'], [2.5, 'gentle']],
  },
  stretch: {
    name: 'stretch', duration: 3.8, blendIn: 0.35, blendOut: 0.5,
    keys: [
      { t: 0, p: REST },
      { t: 0.5, p: merge({ hop: 0, headNod: -3 }, both(0.7, 0.5)) },
      { t: 1.25, p: merge({ hop: 12, headNod: 7, squash: -0.2, headTilt: 0.04 }, both(2.95, 0.25, 0.2)) },
      { t: 2.3, p: merge({ hop: 12, headNod: 8, squash: -0.22 }, both(3.05, 0.2, 0.3)), ease: 'hold' },
      { t: 3.0, p: merge({ hop: 0, headNod: 0, squash: 0.06 }, both(0.9, 0.5)) },
      { t: 3.8, p: merge({ squash: 0 }, REST) },
    ],
    face: [[0, 'gentle'], [1.1, 'sleepy'], [2.9, 'delight'], [3.6, 'gentle']],
  },
  lookAtFlowers: {
    name: 'lookAtFlowers', duration: 2.8, blendIn: 0.3, blendOut: 0.4,
    keys: [
      { t: 0, p: { headNod: 0, squash: 0 } },
      { t: 0.7, p: { headNod: -13, squash: 0.2, headTilt: 0.1, headTurn: -5 } },
      { t: 2.0, p: { headNod: -13, squash: 0.2, headTilt: 0.08, headTurn: 5 }, ease: 'hold' },
      { t: 2.8, p: { headNod: 0, squash: 0, headTilt: 0, headTurn: 0 } },
    ],
    face: [[0, 'gentle'], [0.7, 'delight'], [2.4, 'gentle']],
  },
  wave: {
    name: 'wave', duration: 2.6, blendIn: 0.2, blendOut: 0.35,
    keys: [
      { t: 0, p: arm(1, 0.2, 0, 0.05) },
      { t: 0.4, p: merge({ headTilt: 0.06 }, arm(1, 2.5, 0.5, 0.0)) },
      { t: 0.7, p: arm(1, 2.6, 0.7, 0.55) },
      { t: 1.0, p: arm(1, 2.6, 0.7, -0.45) },
      { t: 1.3, p: arm(1, 2.6, 0.7, 0.55) },
      { t: 1.6, p: arm(1, 2.6, 0.7, -0.45) },
      { t: 1.9, p: arm(1, 2.6, 0.6, 0.4) },
      { t: 2.6, p: merge({ headTilt: 0 }, arm(1, 0.2, 0, 0.05)) },
    ],
    face: [[0, 'delight'], [2.2, 'gentle']],
  },
  hop: {
    name: 'hop', duration: 0.85, blendIn: 0.08, blendOut: 0.12,
    keys: [
      { t: 0, p: { crouch: 0, hop: 0, squash: 0 } },
      { t: 0.14, p: merge({ crouch: 0.45, hop: 0, squash: 0.2 }, both(0.0, 0.2)), ease: 'out' },
      { t: 0.3, p: merge({ crouch: 0, hop: 46, squash: -0.2, headNod: 4 }, both(1.7, 0.3)), ease: 'out' },
      { t: 0.5, p: merge({ hop: 40, squash: -0.15 }, both(1.9, 0.3)) },
      { t: 0.66, p: merge({ hop: 0, crouch: 0.35, squash: 0.18, headNod: -3 }, both(0.5, 0.4)), ease: 'in' },
      { t: 0.85, p: merge({ crouch: 0, squash: 0, headNod: 0 }, REST) },
    ],
    face: [[0, 'delight'], [0.8, 'gentle']],
  },
  sitDown: {
    name: 'sitDown', duration: 1.2, blendIn: 0.1, blendOut: 0,
    keys: [
      { t: 0, p: { sit: 0, hop: 0, crouch: 0 } },
      { t: 0.35, p: merge({ crouch: 0.3, squash: 0.12, lean: 0.02 }, both(0.3, 0.3)), ease: 'out' },
      { t: 1.2, p: merge({ crouch: 0, sit: 1, squash: 0, lean: 0, headNod: 0 }, both(0.32, 0.55, 0.1)) },
    ],
    face: [[0, 'gentle'], [1.0, 'delight']],
  },
  sitIdle: {
    name: 'sitIdle', duration: 4.8, loop: true, hold: true, blendIn: 0.1, blendOut: 0.1,
    keys: [
      { t: 0, p: merge({ sit: 1, knA: 0.0, knB: 0.0, hpA: 0.02, hpB: 0.02, anA: 0.0, anB: 0.0 }, both(0.32, 0.55, 0.1)) },
      // legs dangle and swing, out of step with each other
      { t: 0.6, p: { knA: 0.28, knB: -0.12, anA: 0.18, anB: -0.1, headTurn: -6, headTilt: -0.05 } },
      { t: 1.5, p: { knA: -0.14, knB: 0.3, anA: -0.12, anB: 0.2, headTurn: -10, headTilt: -0.06 } },
      { t: 2.4, p: { knA: 0.3, knB: -0.1, anA: 0.2, anB: -0.08, headTurn: 8, headTilt: 0.07 } },
      { t: 3.3, p: { knA: -0.12, knB: 0.3, anA: -0.1, anB: 0.2, headTurn: 10, headTilt: 0.08 } },
      { t: 4.8, p: merge({ knA: 0.0, knB: 0.0, anA: 0, anB: 0, headTurn: 0, headTilt: 0 }, both(0.32, 0.55, 0.1)) },
    ],
    face: [[0, 'gentle'], [1.5, 'delight'], [3.4, 'gentle']],
  },
  standUp: {
    name: 'standUp', duration: 0.9, blendIn: 0.05, blendOut: 0.2,
    keys: [
      { t: 0, p: merge({ sit: 1 }, both(0.32, 0.55, 0.1)) },
      { t: 0.3, p: merge({ sit: 0.4, crouch: 0.35, squash: 0.15, hop: 4 }, both(0.9, 0.5)), ease: 'out' },
      { t: 0.9, p: merge({ sit: 0, crouch: 0, squash: 0, hop: 0, knA: 0, knB: 0 }, REST) },
    ],
  },
  read: {
    name: 'read', duration: 3.0, loop: true, hold: true, blendIn: 0.35, blendOut: 0.4,
    keys: [
      { t: 0, p: merge({ headNod: 7, headTilt: 0.04, headTurn: 0 }, arm(1, 0.55, 2.3, 0.7)) },
      { t: 1.3, p: merge({ headNod: 8, headTilt: 0.1, headTurn: -4 }, arm(1, 0.6, 2.3, 0.6)) },
      { t: 2.0, p: merge({ headNod: 6, headTilt: 0.12, headTurn: 3 }, arm(1, 0.6, 2.35, 0.5)) },
      { t: 3.0, p: merge({ headNod: 7, headTilt: 0.04, headTurn: 0 }, arm(1, 0.55, 2.3, 0.7)) },
    ],
    face: [[0, 'gentle'], [1.2, 'surprise'], [1.7, 'gentle']],
  },
  ring: {
    name: 'ring', duration: 1.9, blendIn: 0.2, blendOut: 0.35,
    keys: [
      { t: 0, p: arm(1, 0.2, 0) },
      { t: 0.35, p: merge({ hop: 7, headNod: 3 }, arm(1, 2.4, 0.3, 0.2)) },
      { t: 0.6, p: arm(1, 1.9, 0.5, 0.7) },
      { t: 0.85, p: arm(1, 2.4, 0.3, 0.1) },
      { t: 1.1, p: arm(1, 1.9, 0.5, 0.7) },
      { t: 1.9, p: merge({ hop: 0, headNod: 0 }, arm(1, 0.2, 0, 0.05)) },
    ],
    face: [[0, 'gentle'], [0.6, 'delight'], [1.7, 'gentle']],
    events: [[0.6, 'ring'], [1.1, 'ring']],
  },
  talk: {
    name: 'talk', duration: 3.2, loop: true, hold: true, blendIn: 0.3, blendOut: 0.35,
    keys: [
      { t: 0, p: merge({ headNod: 2, headTilt: 0.03 }, arm(-1, 0.4, 1.1, 0.3), arm(1, 0.2, 0.2)) },
      { t: 0.8, p: merge({ headNod: -2, headTilt: -0.05 }, arm(-1, 0.2, 0.2), arm(1, 0.55, 1.2, 0.4)) },
      { t: 1.6, p: merge({ headNod: 3, headTilt: 0.06 }, arm(-1, 0.55, 1.3, 0.2), arm(1, 0.25, 0.3)) },
      { t: 2.4, p: merge({ headNod: -1, headTilt: -0.03 }, arm(-1, 0.25, 0.3), arm(1, 0.5, 1.1, 0.4)) },
      { t: 3.2, p: merge({ headNod: 2, headTilt: 0.03 }, arm(-1, 0.4, 1.1, 0.3), arm(1, 0.2, 0.2)) },
    ],
  },
  toggle: {
    name: 'toggle', duration: 2.1, blendIn: 0.25, blendOut: 0.35,
    keys: [
      { t: 0, p: arm(1, 0.2, 0) },
      { t: 0.4, p: merge({ hop: 5, headNod: 3 }, arm(1, 0.0, 0.2)), ease: 'out' },
      { t: 0.9, p: merge({ hop: 12, headNod: 6, headTilt: -0.06 }, arm(1, 2.7, 0.25, 0.2)) },
      { t: 1.15, p: merge({ hop: 12 }, arm(1, 2.8, 0.2, 0.55)) },
      { t: 1.7, p: merge({ hop: 0, headNod: 0, headTilt: 0 }, arm(1, 0.8, 0.6)) },
      { t: 2.1, p: arm(1, 0.2, 0, 0.05) },
    ],
    face: [[0, 'gentle'], [1.1, 'delight'], [1.9, 'gentle']],
    events: [[1.15, 'toggle']],
  },
  receive: {
    name: 'receive', duration: 2.4, blendIn: 0.25, blendOut: 0.4,
    keys: [
      { t: 0, p: REST },
      { t: 0.5, p: merge({ headNod: 2, hop: 3 }, both(0.85, 1.5, 0.3)) },
      { t: 1.2, p: merge({ headNod: 3 }, both(0.9, 1.7, 0.4)) },
      { t: 1.6, p: merge({ headNod: -3, headTilt: 0.07 }, both(0.65, 1.9, 0.5)) },
      { t: 2.4, p: merge({ headNod: 0, headTilt: 0, hop: 0 }, arm(1, 0.7, 1.7, 0.4), arm(-1, 0.2, 0, 0.05)) },
    ],
    face: [[0, 'gentle'], [0.6, 'surprise'], [1.1, 'delight']],
    events: [[1.2, 'receive']],
  },
  sniff: {
    name: 'sniff', duration: 1.6, blendIn: 0.2, blendOut: 0.3,
    keys: [
      { t: 0, p: arm(1, 0.7, 1.7, 0.4) },
      { t: 0.4, p: merge({ headNod: -8, squash: 0.1 }, arm(1, 0.95, 2.3, 0.55)) },
      { t: 0.8, p: merge({ headNod: -4 }, arm(1, 0.95, 2.3, 0.55)) },
      { t: 1.6, p: merge({ headNod: 0, squash: 0 }, arm(1, 0.7, 1.7, 0.4)) },
    ],
    face: [[0, 'gentle'], [0.4, 'delight'], [1.4, 'gentle']],
  },
  happy: {
    name: 'happy', duration: 1.4, blendIn: 0.1, blendOut: 0.3,
    keys: [
      { t: 0, p: REST },
      { t: 0.25, p: merge({ hop: 8, squash: -0.1 }, both(1.0, 0.4)), ease: 'out' },
      { t: 0.5, p: merge({ hop: 0, squash: 0.1 }, both(0.5, 0.5)) },
      { t: 0.75, p: merge({ hop: 8, squash: -0.1 }, both(1.0, 0.4)), ease: 'out' },
      { t: 1.4, p: merge({ hop: 0, squash: 0 }, REST) },
    ],
    face: [[0, 'delight'], [1.2, 'gentle']],
  },
  curious: {
    name: 'curious', duration: 2.2, blendIn: 0.2, blendOut: 0.35,
    keys: [
      { t: 0, p: { headTilt: 0, headNod: 0, squash: 0 } },
      { t: 0.5, p: { headTilt: -0.2, headNod: -5, squash: 0.06 } },
      { t: 1.5, p: { headTilt: -0.22, headNod: -5, squash: 0.06 }, ease: 'hold' },
      { t: 2.2, p: { headTilt: 0, headNod: 0, squash: 0 } },
    ],
    face: [[0, 'gentle'], [0.4, 'surprise'], [1.2, 'delight'], [2.0, 'gentle']],
  },
  bendLook: {
    name: 'bendLook', duration: 2.6, blendIn: 0.3, blendOut: 0.4,
    keys: [
      { t: 0, p: { crouch: 0, squash: 0, headNod: 0 } },
      { t: 0.25, p: { hop: 4, squash: -0.05 }, ease: 'out' },
      { t: 0.8, p: merge({ hop: 0, crouch: 0.3, squash: 0.3, headNod: -12, headTilt: 0.08 }, both(0.55, 0.6)) },
      { t: 1.9, p: merge({ crouch: 0.3, squash: 0.3, headNod: -13, headTilt: -0.06 }, both(0.55, 0.6)), ease: 'hold' },
      { t: 2.6, p: merge({ crouch: 0, squash: 0, headNod: 0, headTilt: 0 }, REST) },
    ],
    face: [[0, 'gentle'], [0.8, 'surprise'], [1.4, 'delight'], [2.4, 'gentle']],
  },
}

export const CLIPS: Record<ClipName, Clip> = Object.fromEntries(Object.entries(CLIP_DEFS).map(([k, v]) => [k, compile(v)])) as Record<ClipName, Clip>

/** Idle clips and how likely each is (a quiet world: mostly small things). */
export const IDLE_CHOICES: { name: ClipName; weight: number }[] = [
  { name: 'lookAround', weight: 3 },
  { name: 'shiftWeight', weight: 3 },
  { name: 'tiltHead', weight: 2 },
  { name: 'adjustApron', weight: 1.5 },
  { name: 'brushHair', weight: 1.5 },
  { name: 'stretch', weight: 1 },
  { name: 'curious', weight: 1.5 },
  { name: 'lookAtFlowers', weight: 1 },
]
