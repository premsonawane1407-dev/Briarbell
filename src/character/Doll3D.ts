import {
  CanvasTexture, CircleGeometry, Euler, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3,
  type Bone, type Texture,
} from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js'
import { createCanvas } from '../art/canvas'
import { clamp } from '../art/noise'
import type { Boil, Doll } from './Doll'
import { DOLL_SCALE, type FaceId, type Pose } from './dollSpec'

/** What the build script recorded about the figure (tools/stl/build-heroine3d.mjs). */
export interface HeroineMeta {
  height: number
  face: { center: [number, number, number]; width: number; height: number; nose: [number, number, number] }
}
export interface FacePlates { textures: Map<FaceId, Texture>; width: number; height: number; nose: [number, number]; plateWidth: number }

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const qz = (a: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a)
const qy = (a: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a)
const qx = (a: number) => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), a)

let blobTex: CanvasTexture | null = null
function shadowTexture(): CanvasTexture {
  const { canvas, ctx } = createCanvas(128)
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  g.addColorStop(0, 'rgba(40,30,20,0.55)'); g.addColorStop(0.6, 'rgba(40,30,20,0.22)'); g.addColorStop(1, 'rgba(40,30,20,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128)
  const t = new CanvasTexture(canvas)
  t.userData.shared = true
  return t
}

/** World height of the seat she sits on (the benches' seat) and where her hips ride when seated on it. */
const SEAT_HIP_Y = 0.49

/**
 * The 3D heroine: the sculpted felt doll, painted from her photograph, on a 17-bone skeleton. It takes the same Pose the paper doll does
 * (arms, crouch, sit, head, hop, breath) and adds a real stride of its own. Her features are brows, eyes and lips laid on the smooth
 * face as decals, swapped whole between expressions exactly as the paper doll's faces are. Poses are applied at the paper's cadence, so
 * she moves on twos like everything else.
 */
export class Doll3D implements Doll {
  readonly root = new Group()
  readonly faces3D = true
  private body!: SkinnedMesh
  private bones: Record<string, Bone> = {}
  private hipsRest = new Vector3()
  private blob: Mesh
  private decalMat: MeshStandardMaterial
  private plates: FacePlates
  private faceId: FaceId = 'gentle'
  private phase = 0
  private walkW = 0
  private runW = 0
  private facing = 0
  private tmp = new Vector3()
  private mat: MeshPhysicalMaterial
  /** A soft fill of her own colour, so she never goes black in a building's shadow (more of it the deeper her shade). */
  private fill = { value: 0.14 }

  constructor(gltf: GLTF, meta: HeroineMeta, plates: FacePlates) {
    this.plates = plates
    this.root.name = 'heroine3d'
    const scene = gltf.scene
    this.root.add(scene)
    scene.traverse((o) => {
      if ((o as Bone).isBone) this.bones[o.name] = o as Bone
      if ((o as SkinnedMesh).isSkinnedMesh) this.body = o as SkinnedMesh
    })
    for (const n of ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'UpperArmA', 'ForearmA', 'HandA', 'UpperArmB', 'ForearmB', 'HandB', 'ThighA', 'ShinA', 'FootA', 'ThighB', 'ShinB', 'FootB']) {
      if (!this.bones[n]) throw new Error('The 3D heroine is missing a bone: ' + n)
    }
    this.hipsRest.copy(this.bones.Hips.position)

    // felt and linen: soft and matt, with the faint fuzz of cloth at grazing angles
    const old = this.body.material as MeshStandardMaterial
    this.mat = new MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.95, metalness: 0, sheen: 0.8, sheenRoughness: 0.55, sheenColor: '#fff1dc',
    })
    old.dispose()
    this.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uFill = this.fill
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFill;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uFill;')
    }
    this.mat.customProgramCacheKey = () => 'doll3d-fill'
    this.body.material = this.mat
    this.body.castShadow = true
    this.body.receiveShadow = true
    this.body.frustumCulled = false

    // the face: features laid on the sculpt's smooth face
    this.root.updateMatrixWorld(true)
    this.decalMat = new MeshStandardMaterial({
      map: plates.textures.get('gentle')!, transparent: true, depthWrite: false, roughness: 0.9, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    })
    const s = meta.face.width / plates.plateWidth // world units per plate pixel
    const w = plates.width * s, h = plates.height * s
    const nose = meta.face.nose
    // hang the decal from the nose: the plate's nose is `plates.nose` px from its top-left
    const cx = nose[0] + (plates.width / 2 - plates.nose[0]) * s
    const cy = nose[1] + (plates.nose[1] - plates.height / 2) * s
    const pos = new Vector3(cx, cy, nose[2] - 0.05)
    const decal = new Mesh(new DecalGeometry(this.body, pos, new Euler(0, 0, 0), new Vector3(w, h, 0.16)), this.decalMat)
    // the decal is built in the figure's rest pose; ride it on the head so it turns with it
    const head = this.bones.Head
    decal.geometry.applyMatrix4(head.matrixWorld.clone().invert())
    decal.renderOrder = 2
    decal.frustumCulled = false
    head.add(decal)

    blobTex ??= shadowTexture()
    this.blob = new Mesh(new CircleGeometry(0.42, 24), new MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true }))
    this.blob.rotation.x = -Math.PI / 2
    this.blob.position.y = 0.025
    this.blob.renderOrder = 1
    this.blob.scale.set(1, 0.55, 1)
    // a faint soft shadow is enough: the figure casts a real one too
    ;(this.blob.material as MeshBasicMaterial).opacity = 0.7
  }

  get contactShadow() { return this.blob }

  setFace(id: FaceId) {
    if (id === this.faceId) return
    this.faceId = id
    this.decalMat.map = this.plates.textures.get(id) ?? this.decalMat.map
    this.decalMat.needsUpdate = false
  }
  /** Real shadows fall on her; the world says how shaded she is (1 sun … about 0.7 deep shade) and the fill rises to keep her readable. */
  setShade(v: number) { this.fill.value = 0.14 + (1 - v) * 0.9 }
  orient() { /* she faces where she is going, not the camera (see setFacing) */ }
  setFacing(yaw: number) { this.facing = yaw }
  setLocomotion(phase: number, walk: number, run: number) { this.phase = phase; this.walkW = walk; this.runW = run }

  /** Lowest sole point of either foot, in metres above the ground plane the root stands on. */
  private lowestSole(): number {
    let low = Infinity
    for (const f of [this.bones.FootA, this.bones.FootB]) {
      for (const [y, z] of [[-0.096, 0.085], [-0.096, -0.04]] as const) {
        this.tmp.set(0, y, z).applyMatrix4(f.matrixWorld)
        low = Math.min(low, this.tmp.y - this.root.position.y)
      }
    }
    return low
  }

  apply(p: Pose, boil: Boil | null, breathScale = 1) {
    const B = this.bones
    const jit = (i: number) => (boil ? Math.sin(boil.seed * 12.9898 + i * 78.233) * boil.angle : 0)
    const w = this.walkW, run = this.runW, ph = this.phase
    const sit = clamp(p.sit)
    const cosP = Math.cos(ph), sinP = Math.sin(ph)

    /* ---- legs: a real stride (swing forward and back, knee lifting as the leg comes through), plus crouch and sit ---- */
    const swing = (0.5 + 0.38 * run) * w
    const hip = [swing * cosP, -swing * cosP] // forward-positive: A, B
    const lift = [Math.max(0, -sinP) * w, Math.max(0, sinP) * w]
    const legs = [
      { thigh: B.ThighA, shin: B.ShinA, foot: B.FootA, side: -1, hp: p.hpA, kn: p.knA, an: p.anA },
      { thigh: B.ThighB, shin: B.ShinB, foot: B.FootB, side: 1, hp: p.hpB, kn: p.knB, an: p.anB },
    ]
    legs.forEach((l, i) => {
      const crouch = p.crouch * (1 - sit)
      // seated, her legs are too short to hang over a bench: they reach straight out along the seat, like a doll's
      const thighX = -(hip[i] + crouch * 0.9 + sit * 1.5)
      const shinX = 0.05 + (0.95 + 0.5 * run) * lift[i] + crouch * 1.75 + sit * 0.28 + l.kn
      l.thigh.rotation.set(thighX + jit(10 + i), 0, l.side * l.hp * 0.6)
      l.shin.rotation.set(shinX, 0, 0)
      // keep the sole flat when she stands on it, point the toe as the foot lifts
      l.foot.rotation.set((1 - sit) * (-(thighX + shinX) + 0.38 * lift[i]) + sit * 0.5 + l.an, 0, 0)
    })

    /* ---- trunk: lean, bend forward, the counter-twist of a stride, breath ---- */
    const bend = p.squash * 0.85 + p.crouch * 0.22 + 0.1 * run * w
    B.Spine.rotation.set(bend * 0.6 + jit(1) * 0.5, -0.09 * cosP * w, p.lean + jit(2))
    B.Chest.rotation.set(bend * 0.4, -0.06 * cosP * w, 0)
    B.Hips.rotation.set(0, 0.1 * cosP * w, 0)
    B.Chest.scale.set(1, breathScale, 1)

    /* ---- head: the clip's nod, turn and tilt, with a little of it in the neck ---- */
    const nod = -p.headNod * 0.03 + 0.03 * Math.abs(sinP) * w
    const turn = p.headTurn * 0.02
    B.Neck.rotation.set(nod * 0.4, turn * 0.4, p.headTilt * 0.4)
    B.Head.rotation.set(nod * 0.6 + jit(3) * 0.5, turn * 0.6, p.headTilt * 0.6)

    /* ---- arms: the clip's lift out to the side (sh), bend (el) and wrist, and the swing against the legs when walking ---- */
    const arms = [
      { up: B.UpperArmA, fore: B.ForearmA, hand: B.HandA, side: -1, sh: p.shA, el: p.elA, wr: p.wrA },
      { up: B.UpperArmB, fore: B.ForearmB, hand: B.HandB, side: 1, sh: p.shB, el: p.elB, wr: p.wrB },
    ]
    arms.forEach((a, i) => {
      const abd = a.sh - 0.2 // her standing arms are the sculpt's rest pose
      // a bent elbow of an arm held out to the side folds upward, not forward: roll the upper arm as it lifts, so its hinge follows
      const roll = a.side * (Math.PI / 2) * smooth(0.3, 1.3, Math.abs(abd))
      const swingX = 0.75 * hip[i] // opposite leg's forward swing is this arm's, so this side's own leg swinging forward sends it back
      a.up.quaternion.copy(qx(swingX + jit(20 + i) * 0.5)).multiply(qz(a.side * abd)).multiply(qy(roll))
      a.fore.rotation.set(-(a.el + (0.1 + 0.5 * run) * w), 0, 0)
      a.hand.rotation.set(0, 0, -a.side * a.wr * 0.5)
    })

    /* ---- where the hips ride: planted so the lowest sole rests on the ground; seated, up on the seat; a hop lifts all ---- */
    B.Hips.position.copy(this.hipsRest)
    this.root.updateMatrixWorld(true)
    const low = this.lowestSole()
    const grounded = this.hipsRest.y - low
    B.Hips.position.y = (1 - sit) * grounded + sit * SEAT_HIP_Y + p.hop * DOLL_SCALE
    B.Hips.position.x = p.sway * DOLL_SCALE * 0.4

    this.root.rotation.y = this.facing + jit(30) * 0.5
  }

  dispose() {
    this.body.geometry.dispose()
    this.mat.dispose()
    this.decalMat.dispose()
    this.blob.geometry.dispose()
    ;(this.blob.material as MeshBasicMaterial).dispose()
    this.root.traverse((o) => { if ((o as Mesh).isMesh && o !== this.body) (o as Mesh).geometry?.dispose() })
  }
}
