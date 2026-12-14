import { Vector3, type IUniform, type Texture } from 'three'

/**
 * Uniforms shared by every material in the world, so one assignment updates all of them: the wind (stepped, like a hand moving it
 * between photographs), how wet the world is, and the one tone map that keeps big surfaces from repeating.
 */
export const Globals = {
  /** The wind's clock, advanced in steps (see Time.stepped). */
  windTime: { value: 0 } as IUniform<number>,
  /** 0 calm … 1 gusty. */
  windStrength: { value: 0.6 } as IUniform<number>,
  /** 0 dry … 1 soaked. */
  wet: { value: 0 } as IUniform<number>,
  tone: { value: null as Texture | null } as IUniform<Texture | null>,
  /** How warm the light is (0 cool morning … 1 golden), for materials that want to glow with it. */
  warmth: { value: 0.5 } as IUniform<number>,
  /** Lamps and windows glow as the light falls: 0 day … 1 night. */
  night: { value: 0 } as IUniform<number>,
  /** Foliage between the camera and the heroine dissolves (a screen-door fade): the camera end, her end, and how wide the clearing is. */
  fadeA: { value: new Vector3(0, 100, 0) } as IUniform<Vector3>,
  fadeB: { value: new Vector3() } as IUniform<Vector3>,
  fadeR: { value: 1.6 } as IUniform<number>,
}
