import type { Mesh, Object3D } from 'three'
import type { FaceId, Pose } from './dollSpec'

/** Small per-step imperfections: the "boil" of hand-moved paper. Angles in radians, offsets in doll pixels. */
export interface Boil { angle: number; offset: number; seed: number }

/**
 * What the character controller needs from a body. There are two: the flat paper doll (PaperDoll) and the felt 3D doll (Doll3D). Both
 * are driven by the same animator, so every gesture, face and idle works with either.
 */
export interface Doll {
  /** Put this in the scene; its position is her feet on the ground. */
  readonly root: Object3D
  /** The soft contact shadow; it lies on the ground, so it is added to the world and not to the body. */
  readonly contactShadow: Mesh
  /** True for a body that turns to face where she is going (the 3D doll); the paper doll always faces the camera. */
  readonly faces3D: boolean
  apply(p: Pose, boil: Boil | null, breathScale?: number): void
  setFace(id: FaceId): void
  setShade(v: number): void
  /** Paper doll: face the camera. */
  orient(yaw: number, pitch: number, twist: number): void
  /** 3D doll only: the way she faces (a world yaw, 0 = south), and the phase of her stride. */
  setFacing?(yaw: number): void
  setLocomotion?(phase: number, walk: number, run: number): void
  dispose(): void
}
