// The skeleton of the sculpted figure and how its skin follows it. Positions are in the sculpt's own units (about 98.7 tall); the build
// script scales everything to the game's height. Bones have no rotation at rest, so each bone's local axes are the world axes.
//
// Side A is the viewer's left when she faces the camera (x < 0), side B the right (x > 0), matching the 2D doll's channels.

/** name, parent index, world position of the joint. */
export const JOINTS = [
  ['Hips', -1, [0, 32.5, 2.8]],
  ['Spine', 0, [0, 46, 2.9]],
  ['Chest', 1, [0, 58, 2.9]],
  ['Neck', 2, [0, 71.5, 2.7]],
  ['Head', 3, [0, 74.5, 2.0]],
  ['UpperArmA', 2, [-14.2, 60.0, 3.0]],
  ['ForearmA', 5, [-14.8, 53.8, 3.4]],
  ['HandA', 6, [-18.0, 47.5, 3.9]],
  ['UpperArmB', 2, [14.2, 60.0, 3.0]],
  ['ForearmB', 8, [14.8, 53.8, 3.4]],
  ['HandB', 9, [18.0, 47.5, 3.9]],
  ['ThighA', 0, [-6.3, 32.0, 2.8]],
  ['ShinA', 11, [-6.9, 19.5, 3.0]],
  ['FootA', 12, [-7.6, 8.5, 2.6]],
  ['ThighB', 0, [6.3, 32.0, 2.8]],
  ['ShinB', 14, [6.9, 19.5, 3.0]],
  ['FootB', 15, [7.6, 8.5, 2.6]],
]
export const TIPS = {
  HandA: [-23.3, 38.4, 5.5], HandB: [23.3, 38.4, 5.5],
  FootA: [-10.0, 1.5, 10.5], FootB: [10.0, 1.5, 10.5],
}
export const idx = Object.fromEntries(JOINTS.map((j, i) => [j[0], i]))

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Distance from p to the polyline through pts, with the arclength (along the polyline) of the nearest point. */
function polyline(p, pts) {
  let best = Infinity, bestS = 0, acc = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1]
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2
    let t = ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / len2
    t = Math.min(1, Math.max(0, t))
    const q = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]
    const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
    if (d < best) { best = d; bestS = acc + Math.sqrt(len2) * t }
    acc += Math.sqrt(len2)
  }
  return { d: best, s: bestS }
}

/** Half-width of the trunk (pinafore and trousers) at a height, measured from the sculpt's cross-sections; anything further out below the shoulders is an arm. */
export const trunkHalf = (y) => (y <= 41 ? 14.3 : y <= 48.7 ? 14.3 + (y - 41) * (11.1 - 14.3) / 7.7 : y <= 53 ? 11.1 + (y - 48.7) * 0.25 : 12.2)

const J = (n) => JOINTS[idx[n]][2]
const chains = {
  A: { arm: [J('UpperArmA'), J('ForearmA'), J('HandA'), TIPS.HandA], leg: [J('ThighA'), J('ShinA'), J('FootA'), TIPS.FootA] },
  B: { arm: [J('UpperArmB'), J('ForearmB'), J('HandB'), TIPS.HandB], leg: [J('ThighB'), J('ShinB'), J('FootB'), TIPS.FootB] },
}
const seg = (c) => { const L = []; for (let i = 0; i + 1 < c.length; i++) L.push(Math.hypot(c[i + 1][0] - c[i][0], c[i + 1][1] - c[i][1], c[i + 1][2] - c[i][2])); return L }
const armLens = { A: seg(chains.A.arm), B: seg(chains.B.arm) }
const legLens = { A: seg(chains.A.leg), B: seg(chains.B.leg) }

/**
 * Weights for one vertex. Returns { bones: [4], weights: [4], groups } where groups says how much the vertex belongs to arm / leg / head / torso
 * (the painter uses it to treat limbs differently from the trunk).
 */
export function skinVertex(p) {
  const [, y] = p
  // 1. how much does this vertex belong to each part of the body?
  const head = smooth(72, 75.5, y)
  const arm = { A: 0, B: 0 }, leg = { A: 0, B: 0 }
  let armPaint = 0
  const armPos = { A: 0, B: 0 }, legPos = { A: 0, B: 0 }
  for (const s of ['A', 'B']) {
    const a = polyline(p, chains[s].arm)
    // near the shoulder the sleeve and the chest are one surface: the arm takes over gradually along its length
    // below the shoulders anything beyond the body's outline is the arm (the mitten is wider than its bone's tube)
    const outside = y < 57 ? smooth(0.4, 2.6, Math.abs(p[0]) - trunkHalf(y) - 0.4) * (s === 'A' ? (p[0] < 0 ? 1 : 0) : (p[0] > 0 ? 1 : 0)) : 0
    arm[s] = Math.max((1 - smooth(2.6, 4.0, a.d)) * smooth(0.5, 6, a.s), outside * (a.d < 7 ? 1 : 0)) * (1 - head)
    armPos[s] = a.s
    // for painting, a looser test (the sleeve's rim and the mitten's edge count as arm even where the weights are shared)
    armPaint = Math.max(armPaint, (1 - smooth(3.5, 4.6, a.d)) * smooth(1.0, 4.0, a.s) * (1 - head), outside * (a.d < 7 ? 1 : 0) * (1 - head))
    const l = polyline(p, chains[s].leg)
    // legs: the trousers are about 6.5 units from their axis at the widest; the skirt above reaches out further and follows them only partly
    const trousers = (1 - smooth(6.8, 9.5, l.d)) * (1 - smooth(31.5, 35.5, y) * 0.0)
    const skirt = 0.5 * (1 - smooth(38, 47, y)) * (1 - smooth(9, 16, Math.abs(p[0] - chains[s].leg[0][0])))
    leg[s] = Math.max(trousers * (1 - smooth(33.5, 38, y)), skirt * smooth(30, 34, y)) * (1 - head)
    legPos[s] = l.s
  }
  const limbMax = Math.max(arm.A, arm.B, leg.A, leg.B)
  const trunkMask = (y > 34 ? 1 : smooth(24, 34, y)) * (1 - head) * (1 - limbMax)
  const total = head + trunkMask + arm.A + arm.B + leg.A + leg.B || 1
  const out = new Map()
  const add = (name, w) => { if (w > 1e-4) out.set(name, (out.get(name) ?? 0) + w) }

  // 2. inside each part, which bone?
  add('Head', head / total)
  const tw = trunkMask / total
  const hips = 1 - smooth(40, 50, y)
  const chest = smooth(52, 60, y)
  const spine = Math.max(0, 1 - hips - chest)
  const neck = smooth(66, 71.5, y) * 0.6
  add('Hips', tw * hips); add('Spine', tw * spine); add('Chest', tw * chest * (1 - neck)); add('Neck', tw * chest * neck)
  for (const s of ['A', 'B']) {
    const w = arm[s] / total
    if (w > 0) {
      const [l1, l2] = armLens[s]
      const sPos = armPos[s]
      const hand = smooth(l1 + l2 - 2.2, l1 + l2 + 2.2, sPos)
      const upper = 1 - smooth(l1 - 2.5, l1 + 2.5, sPos)
      add('UpperArm' + s, w * upper * (1 - hand)); add('Forearm' + s, w * Math.max(0, 1 - upper - hand)); add('Hand' + s, w * hand)
    }
    const wl = leg[s] / total
    if (wl > 0) {
      const [l1, l2] = legLens[s]
      const sPos = legPos[s]
      const foot = smooth(l1 + l2 - 2.6, l1 + l2 + 2.6, sPos)
      const thigh = 1 - smooth(l1 - 3.2, l1 + 3.2, sPos)
      add('Thigh' + s, wl * thigh * (1 - foot)); add('Shin' + s, wl * Math.max(0, 1 - thigh - foot)); add('Foot' + s, wl * foot)
    }
  }
  const sorted = [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
  const sum = sorted.reduce((a, b) => a + b[1], 0) || 1
  const bones = [0, 0, 0, 0], weights = [0, 0, 0, 0]
  sorted.forEach(([name, w], i) => { bones[i] = idx[name]; weights[i] = w / sum })
  const g = (v) => v / total
  return { bones, weights, groups: { head: g(head), trunk: g(trunkMask), arm: g(arm.A + arm.B), leg: g(leg.A + leg.B), armPaint } }
}
