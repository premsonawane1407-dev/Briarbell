import {
  CanvasTexture, CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, type BufferAttribute, type Texture,
} from 'three'
import { createCanvas } from '../art/canvas'
import { feltBump } from '../art/textures'
import type { CharacterAssets } from '../core/AssetManager'
import { CHANNELS, DOLL_SCALE, FACES, SK, type FaceId, type Pose } from './dollSpec'

/** Small per-step imperfections: the "boil" of hand-moved paper. Angles in radians, offsets in doll pixels. */
export interface Boil { angle: number; offset: number; seed: number }

interface PieceOpts {
  /** Height in doll pixels; the width follows the picture. */
  h: number
  /** The pivot, in the picture's own pixels from its top left ('c' = centre). */
  pivot?: [number, number] | 'c'
  /** Layer (front-most is highest). */
  z: number
  at?: [number, number]
  rot?: number
  tint?: number
  segs?: [number, number]
}

const Z = 0.0055 // world units between layers: thin enough to read as one card, thick enough to depth-sort cleanly

function shadowTexture(): CanvasTexture {
  const { canvas, ctx } = createCanvas(128)
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  g.addColorStop(0, 'rgba(40,30,20,0.55)')
  g.addColorStop(0.6, 'rgba(40,30,20,0.22)')
  g.addColorStop(1, 'rgba(40,30,20,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const t = new CanvasTexture(canvas)
  t.userData.shared = true
  return t
}
let blobTex: CanvasTexture | null = null

/**
 * The heroine: a jointed paper doll built from the cut pieces of her sheets. Every joint is a Group with the pivot at the pin, so
 * rotating it swings the piece as a real pinned card would. The animator gives this a Pose; this applies it. She is flat and faces
 * the camera, and turns like a card on its stick (see `twist`). Nothing about her art is altered.
 */
export class PaperDoll {
  /** Put this in the scene; its position is her feet on the ground. */
  readonly root = new Group()
  /** Scaled from doll pixels to world units. */
  readonly body = new Group()
  readonly pelvis = new Group()
  readonly torso = new Group()
  readonly head = new Group()
  private face!: Mesh
  private faceMat!: MeshStandardMaterial
  private faceId: FaceId = 'gentle'
  private pinafore!: Mesh
  private pinaforeBase!: Float32Array
  private hairBack!: Group
  private hairFront!: Group
  private legs: { hip: Group; thigh: Mesh; knee: Group; ankle: Group; sgn: number; thighH: number }[] = []
  private arms: { shoulder: Group; elbow: Group; wrist: Group; sgn: number }[] = []
  readonly handA = new Group()
  readonly handB = new Group()
  private blob: Mesh
  private materials: MeshStandardMaterial[] = []
  private grain: Texture
  /** The tint multiplying every piece, so she can be shaded when she stands in shadow. */
  private shade = 1
  private held: Object3D | null = null

  constructor(private a: CharacterAssets) {
    this.grain = feltBump()
    this.root.name = 'heroine'
    this.root.rotation.order = 'YXZ'
    this.body.scale.setScalar(DOLL_SCALE)
    this.root.add(this.body)
    this.body.add(this.pelvis)
    this.pelvis.position.y = SK.hipY
    this.build()
    blobTex ??= shadowTexture()
    this.blob = new Mesh(new CircleGeometry(0.42, 24), new MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true }))
    this.blob.rotation.x = -Math.PI / 2
    this.blob.position.y = 0.025
    this.blob.renderOrder = 1
    this.blob.scale.set(1, 0.55, 1)
  }

  /** The soft contact shadow; it lies on the ground, so it is added to the world and not to the tilted card. */
  get contactShadow() { return this.blob }

  /* ---------------------------------------------------------------- pieces */
  private piece(parent: Object3D, name: string, o: PieceOpts): Mesh {
    const info = this.a.info(name)
    const k = o.h / info.h
    const w = info.w * k
    const geo = new PlaneGeometry(w, o.h, o.segs?.[0] ?? 1, o.segs?.[1] ?? 1)
    const [px, py] = o.pivot === 'c' || !o.pivot ? [info.w / 2, info.h / 2] : o.pivot
    geo.translate(w / 2 - px * k, py * k - o.h / 2, 0)
    const bump = this.grain.clone()
    bump.repeat.set(Math.max(0.4, w / 170), Math.max(0.4, o.h / 170))
    bump.needsUpdate = true
    const m = new MeshStandardMaterial({ map: this.a.tex(name), alphaTest: 0.5, side: DoubleSide, roughness: 0.94, metalness: 0, bumpMap: bump, bumpScale: 0.25 })
    m.color.setScalar(o.tint ?? 0.86)
    this.materials.push(m)
    const mesh = new Mesh(geo, m)
    mesh.name = name
    mesh.castShadow = true
    mesh.receiveShadow = false
    mesh.position.set(o.at?.[0] ?? 0, o.at?.[1] ?? 0, o.z * (Z / DOLL_SCALE))
    mesh.rotation.z = o.rot ?? 0
    parent.add(mesh)
    return mesh
  }

  private joint(parent: Object3D, x: number, y: number): Group {
    const g = new Group()
    g.position.set(x, y, 0)
    parent.add(g)
    return g
  }

  private build() {
    const a = this.a
    /* legs: the thigh turns at the hip, the shin at the knee rivet, the boot at the ankle */
    for (const side of ['a', 'b'] as const) {
      const sgn = side === 'a' ? -1 : 1
      const hip = this.joint(this.pelvis, sgn * SK.hipX, 0)
      const tInfo = a.info('thigh-' + side)
      const tPivot = tInfo.pivot!
      const hipPy = 22
      const kT = SK.thighLen / (tPivot[1] - hipPy)
      const thigh = this.piece(hip, 'thigh-' + side, { h: tInfo.h * kT, pivot: [tPivot[0], hipPy], z: 3 })
      const knee = this.joint(hip, 0, -SK.thighLen)
      const sInfo = a.info('shin-' + side)
      const sPivot = sInfo.pivot!
      const kS = SK.shinLen / (sInfo.h - sPivot[1])
      this.piece(knee, 'shin-' + side, { h: sInfo.h * kS, pivot: sPivot, z: 2 })
      const ankle = this.joint(knee, 0, -SK.shinLen)
      const bInfo = a.info('boot-' + side)
      const kB = 135 / bInfo.h
      this.piece(ankle, 'boot-' + side, { h: 135, pivot: [bInfo.w * (side === 'a' ? 0.5 : 0.5), bInfo.h * 0.28], z: 1, rot: sgn * 0.0 })
      void kB
      this.legs.push({ hip, thigh, knee, ankle, sgn, thighH: tInfo.h * kT })
    }

    /* torso: it turns about the waist */
    this.pelvis.add(this.torso)
    this.torso.position.y = SK.waistY - SK.hipY
    const torsoY = (y: number) => y - SK.waistY
    this.piece(this.torso, 'shirt', { h: 148, z: 5, at: [0, torsoY(521)] })
    const pf = this.piece(this.torso, 'pinafore', { h: 322, z: 6, at: [0, torsoY(464)], segs: [1, 10] })
    this.pinafore = pf
    this.pinaforeBase = Float32Array.from((pf.geometry.attributes.position as BufferAttribute).array as Float32Array)
    this.piece(this.torso, 'collar', { h: 58, z: 7, at: [0, torsoY(622)] })

    /* head: it turns at the neck; hair swings a little behind and in front */
    this.torso.add(this.head)
    this.head.position.set(0, torsoY(SK.neckY), 0)
    const faceInfo = a.info('face-gentle')
    const faceH = 184
    this.face = this.piece(this.head, 'face-gentle', { h: faceH, pivot: [faceInfo.w / 2, faceInfo.h * 0.9], z: 6.5 })
    this.faceMat = this.face.material as MeshStandardMaterial
    this.hairBack = new Group()
    this.hairBack.position.set(0, 96, 0)
    this.head.add(this.hairBack)
    this.piece(this.hairBack, 'hair-back', { h: 206, z: 0, pivot: 'c', tint: 0.9 })
    this.hairFront = new Group()
    this.hairFront.position.set(0, 100, 0)
    this.head.add(this.hairFront)
    this.piece(this.hairFront, 'hair-front', { h: 192, z: 8, pivot: 'c', tint: 0.9 })
    this.piece(this.head, 'hairclip', { h: 34, z: 8.5, at: [-66, 120], rot: 0.5, tint: 0.95 })

    /* arms: sleeve from the shoulder, forearm from the elbow, hand from the wrist */
    for (const side of ['a', 'b'] as const) {
      const sgn = side === 'a' ? -1 : 1
      const shoulder = this.joint(this.torso, sgn * SK.shoulderX, torsoY(SK.shoulderY))
      const sleeve = a.info('sleeve-' + side)
      const kSl = SK.sleeveLen / (sleeve.h * (0.82 - 0.1))
      this.piece(shoulder, 'sleeve-' + side, { h: sleeve.h * kSl, pivot: [sleeve.w * 0.5, sleeve.h * 0.1], z: 9 })
      const elbow = this.joint(shoulder, 0, -SK.sleeveLen)
      const fore = a.info('forearm-' + side)
      const kF = SK.forearmLen / (fore.h * (0.88 - 0.14))
      this.piece(elbow, 'forearm-' + side, { h: fore.h * kF, pivot: [fore.w * 0.5, fore.h * 0.14], z: 8.6 })
      const wrist = this.joint(elbow, 0, -SK.forearmLen)
      const hand = a.info('hand-' + side)
      this.piece(wrist, 'hand-' + side, { h: 80, pivot: [hand.w * 0.5, hand.h * 0.1], z: 9.4 })
      const socket = side === 'a' ? this.handA : this.handB
      socket.position.set(0, -52, 0.02 / DOLL_SCALE)
      wrist.add(socket)
      this.arms.push({ shoulder, elbow, wrist, sgn })
    }
    this.torso.updateMatrix()
  }

  /* ------------------------------------------------------------------ face */
  setFace(id: FaceId) {
    if (id === this.faceId) return
    this.faceId = id
    this.faceMat.map = this.a.tex(FACES[id])
    this.faceMat.needsUpdate = false
  }
  get faceNow() { return this.faceId }

  /* ------------------------------------------------------------------ hold */
  /** Puts something in her hand (or takes it away). The object is in doll pixels; build it at that scale or scale it. */
  hold(item: Object3D | null, hand: 'a' | 'b' = 'b') {
    if (this.held) this.held.parent?.remove(this.held)
    this.held = item
    if (item) (hand === 'a' ? this.handA : this.handB).add(item)
  }
  get holding() { return this.held }

  /** How lit she is: 1 in sun, less in shade (she does not receive the sun's shadows, so the world tells her). */
  setShade(v: number) {
    if (Math.abs(v - this.shade) < 0.002) return
    this.shade = v
    for (const m of this.materials) m.userData.base ??= m.color.r
    for (const m of this.materials) m.color.setScalar((m.userData.base as number) * v)
  }

  /* ------------------------------------------------------------------ pose */
  /** How far a sole hangs below the pelvis for a pose (so the lowest one rests on the ground). Angles are the z rotations the joints get. */
  soleDrop(p: Pose, i: 0 | 1): number {
    const s = i === 0 ? -1 : 1
    const hp = i === 0 ? p.hpA : p.hpB, kn = i === 0 ? p.knA : p.knB, an = i === 0 ? p.anA : p.anB
    const a1 = s * (hp + p.crouch * 0.9)
    const a2 = a1 - s * (kn + p.crouch * 1.75)
    const a3 = a2 + s * an
    return SK.thighLen * Math.cos(a1) + SK.shinLen * Math.cos(a2) + 97 * Math.cos(a3)
  }

  apply(p: Pose, boil: Boil | null, breathScale = 1) {
    const jitter = (i: number) => (boil ? Math.sin(boil.seed * 12.9898 + i * 78.233) * boil.angle : 0)
    const off = (i: number) => (boil ? Math.sin(boil.seed * 39.346 + i * 11.135) * boil.offset : 0)

    // lowest sole decides how high the pelvis stands, so her boots rest on the ground and never sink or float
    const dropA = this.soleDrop(p, 0), dropB = this.soleDrop(p, 1)
    const stand = Math.max(dropA, dropB)
    const seated = p.sit
    const pelvisY = (1 - seated) * stand + seated * SK.seatY + p.hop
    this.pelvis.position.set(p.sway + off(0), pelvisY + off(1), 0)

    this.torso.rotation.z = p.lean + jitter(1)
    this.torso.scale.set(1, (1 - p.squash * 0.16) * breathScale, 1)
    this.head.position.y = SK.neckY - SK.waistY - p.squash * 26 + p.headNod
    this.head.position.x = p.headTurn
    this.head.rotation.z = p.headTilt + jitter(2)
    this.hairBack.rotation.z = -p.hair * 0.5 + jitter(3) * 0.5
    this.hairFront.rotation.z = -p.hair * 0.25
    this.hairBack.position.x = -p.headTurn * 0.6

    for (let i = 0; i < 2; i++) {
      const leg = this.legs[i]
      const s = leg.sgn
      const hp = i === 0 ? p.hpA : p.hpB, kn = i === 0 ? p.knA : p.knB, an = i === 0 ? p.anA : p.anB
      // outward-positive channels → z rotations (outward for the left leg is negative z)
      leg.hip.rotation.z = s * (hp + p.crouch * 0.9) + jitter(10 + i)
      const thighScale = 1 - seated * 0.72
      leg.thigh.scale.y = thighScale
      leg.knee.position.y = -SK.thighLen * thighScale
      leg.knee.rotation.z = -s * (kn + p.crouch * 1.75 * (1 - seated)) - s * seated * 0
      leg.ankle.rotation.z = s * an + jitter(12 + i) * 0.5
      leg.hip.rotation.z += s * seated * 0.28
    }

    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i]
      const s = arm.sgn
      const sh = i === 0 ? p.shA : p.shB, el = i === 0 ? p.elA : p.elB, wr = i === 0 ? p.wrA : p.wrB
      arm.shoulder.rotation.z = s * sh + jitter(20 + i)
      arm.elbow.rotation.z = -s * el + jitter(22 + i) * 0.6
      arm.wrist.rotation.z = -s * wr + jitter(24 + i) * 0.6
    }

    // the pinafore: its hem swings, the waist stays put
    const pos = this.pinafore.geometry.attributes.position as BufferAttribute
    const base = this.pinaforeBase
    const n = pos.count
    const rows = 11
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1) // 0 top … 1 hem
      const w = Math.max(0, (v - 0.42) / 0.58)
      const dx = p.skirt * 38 * w * w
      for (let c = 0; c < 2; c++) {
        const i = r * 2 + c
        if (i < n) pos.setX(i, base[i * 3] + dx)
      }
    }
    pos.needsUpdate = true

  }

  /** Face the camera and tilt toward it a little (so a raised view does not foreshorten her), and turn like a card. */
  orient(yaw: number, pitch: number, twist: number) {
    this.root.rotation.y = yaw + twist
    this.root.rotation.x = -pitch * 0.34
  }

  dispose() {
    this.root.traverse((o) => {
      if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose()
    })
    for (const m of this.materials) { m.bumpMap?.dispose(); m.dispose() }
    this.blob.geometry.dispose()
    ;(this.blob.material as MeshBasicMaterial).dispose()
  }
}
export { CHANNELS }
