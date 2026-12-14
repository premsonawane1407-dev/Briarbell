import {
  Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, type Side, type Texture, type IUniform, type MeshStandardMaterialParameters, type WebGLProgramParametersWithUniforms,
} from 'three'
import { Globals } from '../core/Globals'
import * as T from './textures'
import { toneMap } from './textures'
import type { MapPair } from './canvas'

/** The soft, earthy palette of the brief. */
export const PALETTE = {
  sage: '#9aa98a', terracotta: '#b9603f', cream: '#efe3c6', mustard: '#d4a64a', rose: '#c98f86', brown: '#7a5a3e', olive: '#7e8450', blue: '#8ea6b4',
  moss: '#6f8a4c', stone: '#b0a591', forest: '#46603f', sky: '#b9d4e0', gold: '#f3c97a', ink: '#4d3a2b', coal: '#3b3631', white: '#f7f1e3',
} as const

export interface HandmadeOpts {
  /** How much big, slow blotchiness the surface shows (0 none … 0.5 a lot). */
  tone?: number
  /** Sway in the wind: amplitude in world units at the top, and the height over which it builds. */
  wind?: { amp: number; height?: number; freq?: number; flutter?: number }
  /** Wet surfaces darken and shine in the rain. */
  wet?: boolean
  /** Glow (windows, lamps) that comes up with the night. */
  glow?: { color: string; strength: number }
  /** Dissolve when between the camera and the heroine (trees, branches, hanging things). */
  fade?: boolean
}

/**
 * The one shader patch every world material wears. It adds world-space tone variation (so no wall repeats visibly), the rain's darkening,
 * the wind's sway (stepped time) and the night glow, all driven by shared uniforms in Globals.
 */
export function patchHandmade(m: MeshStandardMaterial, o: HandmadeOpts = {}): MeshStandardMaterial {
  const tone = o.tone ?? 0.22
  const wet = o.wet ?? true
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTone = Globals.tone as IUniform
    shader.uniforms.uWet = Globals.wet as IUniform
    shader.uniforms.uWindTime = Globals.windTime as IUniform
    shader.uniforms.uWindStrength = Globals.windStrength as IUniform
    shader.uniforms.uNight = Globals.night as IUniform
    shader.uniforms.uToneAmt = { value: tone }
    shader.uniforms.uWindAmp = { value: o.wind?.amp ?? 0 }
    shader.uniforms.uWindH = { value: o.wind?.height ?? 1 }
    shader.uniforms.uWindF = { value: o.wind?.freq ?? 1.4 }
    shader.uniforms.uFlutter = { value: o.wind?.flutter ?? 0 }
    shader.uniforms.uGlow = { value: new Color(o.glow?.color ?? '#000000').multiplyScalar(o.glow?.strength ?? 0) }
    shader.uniforms.uFadeA = Globals.fadeA as IUniform
    shader.uniforms.uFadeB = Globals.fadeB as IUniform
    shader.uniforms.uFadeR = Globals.fadeR as IUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vHmWorld;
uniform float uWindTime; uniform float uWindStrength; uniform float uWindAmp; uniform float uWindH; uniform float uWindF; uniform float uFlutter;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 hmW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    hmW = instanceMatrix * hmW;
  #endif
  hmW = modelMatrix * hmW;
  vHmWorld = hmW.xyz;
  if (uWindAmp > 0.0) {
    vec3 anchor = modelMatrix[3].xyz;
    #ifdef USE_INSTANCING
      anchor = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
    #endif
    float h = clamp(transformed.y / uWindH, 0.0, 1.0);
    h = h * h;
    float ph = anchor.x * 0.55 + anchor.z * 0.4;
    float gust = sin(uWindTime * uWindF + ph) * 0.65 + sin(uWindTime * uWindF * 2.3 + ph * 1.7) * 0.35;
    float flut = sin(uWindTime * 6.0 + hmW.x * 3.1 + hmW.z * 2.7 + hmW.y * 2.0) * uFlutter;
    transformed.x += (gust + flut) * uWindAmp * h * (0.35 + uWindStrength);
    transformed.z += (sin(uWindTime * uWindF * 0.8 + ph * 1.3) * 0.5 + flut * 0.6) * uWindAmp * h * (0.2 + uWindStrength * 0.6);
  }
}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vHmWorld;
uniform sampler2D uTone; uniform float uWet; uniform float uToneAmt; uniform float uNight; uniform vec3 uGlow;
uniform vec3 uFadeA; uniform vec3 uFadeB; uniform float uFadeR;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${o.fade ? `{
  vec3 hmAB = uFadeB - uFadeA; float hmL = length(hmAB); vec3 hmD = hmAB / max(hmL, 0.001);
  float hmT = dot(vHmWorld - uFadeA, hmD);
  float hmDist = length(vHmWorld - (uFadeA + hmD * clamp(hmT, 0.0, hmL)));
  float hmF = (1.0 - smoothstep(uFadeR * 0.45, uFadeR, hmDist)) * smoothstep(-0.6, 0.3, hmT) * (1.0 - smoothstep(hmL - 1.2, hmL - 0.2, hmT));
  // anything very close to the camera dissolves too, whatever the line between camera and heroine says
  hmF = max(hmF, 1.0 - smoothstep(1.6, 3.6, length(vHmWorld - uFadeA)));
  float hmDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (hmDither < hmF * 0.95) discard;
}` : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float tBig = texture2D(uTone, vHmWorld.xz * 0.037 + vHmWorld.y * 0.021).r;
  float tMid = texture2D(uTone, vHmWorld.xz * 0.21 + vHmWorld.y * 0.17 + 0.37).r;
  diffuseColor.rgb *= 1.0 + (tBig - 0.5) * uToneAmt * 2.0 + (tMid - 0.5) * uToneAmt * 0.7;
  ${wet ? 'diffuseColor.rgb *= mix(1.0, 0.78, uWet);' : ''}
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
${wet ? 'roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.5, uWet);' : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += uGlow * (0.15 + uNight * 1.6);`)
  }
  // programs are cached by this key: the options change the shader, so they must change the key
  m.customProgramCacheKey = () => `hm:${tone}:${wet}:${o.wind ? 1 : 0}:${o.glow ? 1 : 0}:${o.fade ? 1 : 0}`
  return m
}

const cache = new Map<string, MeshStandardMaterial>()
function std(key: string, params: MeshStandardMaterialParameters, o?: HandmadeOpts, maps?: Partial<MapPair>, bumpScale = 2.2): MeshStandardMaterial {
  let m = cache.get(key)
  if (!m) {
    m = new MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...params })
    if (maps) {
      m.map = maps.map ?? null
      m.bumpMap = maps.bump ?? null
      m.bumpScale = bumpScale
    }
    patchHandmade(m, o)
    m.name = key
    cache.set(key, m)
  }
  return m
}

export const Mat = {
  plaster: (kind: 'cream' | 'rose' | 'blue' | 'mustard' | 'sage' | 'white') => {
    const base = { cream: '#efe0c0', rose: '#cf9a8f', blue: '#9db3bd', mustard: '#dcb25a', sage: '#a7b595', white: '#f3ecdc' }[kind]
    return std('plaster-' + kind, {}, undefined, T.plaster(kind, base, { seed: 11 + kind.length * 3, cracks: 3 }), 1.4)
  },
  roof: (kind: 'terracotta' | 'brown' | 'slate' = 'terracotta') => {
    const base = { terracotta: '#b95a38', brown: '#8a5a3c', slate: '#6f7d86' }[kind]
    return std('roof-' + kind, { roughness: 0.88 }, undefined, T.roofTiles(kind, base, kind.length * 7), 3)
  },
  stone: () => std('stone', {}, { tone: 0.3 }, T.stoneWall('wall'), 3),
  stoneLight: () => std('stone-light', {}, { tone: 0.3 }, T.stoneWall('light', 33, [196, 186, 168]), 3),
  wood: (kind: 'bare' | 'sage' | 'blue' | 'cream' | 'terracotta' | 'dark' | 'mustard' = 'bare') => {
    const base = { bare: '#9a7650', sage: '#8fa282', blue: '#7f9aa8', cream: '#e6d8b8', terracotta: '#a95a3e', dark: '#5c4332', mustard: '#cfa148' }[kind]
    return std('wood-' + kind, { roughness: 0.85 }, undefined, T.planks(kind, base, { seed: kind.length * 5, worn: kind !== 'bare' && kind !== 'dark' }), 1.6)
  },
  cloth: (kind: 'awning-terracotta' | 'awning-sage' | 'awning-blue' | 'awning-mustard') => {
    const pairs: Record<string, [string, string]> = {
      'awning-terracotta': ['#c4673f', '#f1e6cc'], 'awning-sage': ['#8ea080', '#f1e6cc'], 'awning-blue': ['#7f9aaa', '#f1e6cc'], 'awning-mustard': ['#d9aa4c', '#f1e6cc'],
    }
    const [a, b] = pairs[kind]
    return std(kind, { roughness: 0.96, side: DoubleSide }, { wind: { amp: 0.04, height: 1.2, flutter: 0.5 }, tone: 0.1 }, T.stripedCloth(kind, a, b, 10), 1.2)
  },
  fabric: (hex: string) => std('fabric-' + hex, { roughness: 0.96, side: DoubleSide }, { tone: 0.1 }, T.cloth(hex, hex), 1.2),
  /** Plain painted colour, with the world tone patch and a felt nap. */
  paint: (hex: string, rough = 0.9) => std('paint-' + hex + rough, { color: hex, roughness: rough }, { tone: 0.18 }, { bump: T.feltBump() }, 1.2),
  clay: (hex = '#b9603f') => std('clay-' + hex, { color: hex, roughness: 0.82 }, { tone: 0.25 }, { bump: T.feltBump() }, 1.0),
  metal: (hex = '#3d3b3a') => std('metal-' + hex, { color: hex, roughness: 0.5, metalness: 0.6 }, { tone: 0.1 }),
  brass: () => std('brass', { color: '#c79a45', roughness: 0.42, metalness: 0.75 }, { tone: 0.05, wet: false }),
  ceramic: (hex = '#efe7d6') => std('ceramic-' + hex, { color: hex, roughness: 0.4 }, { tone: 0.1 }),
  glass: () => std('glass', { color: '#cfe4ea', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.34, side: DoubleSide, depthWrite: false }, { tone: 0.02, wet: false }),
  /** A window pane: dim and cool by day, glowing amber when the evening comes. */
  pane: () => std('pane', { color: '#5d6e74', roughness: 0.28 }, { tone: 0.05, wet: false, glow: { color: '#ffb35a', strength: 1.0 } }),
  /** Warm lit window: a glow that comes up in the evening. */
  windowGlow: () => std('window-glow', { color: '#f6d58a', roughness: 0.6 }, { tone: 0.05, wet: false, glow: { color: '#ffb35a', strength: 1.0 } }),
  foliage: (windAmp = 0.12, height = 5) => std(`foliage-${windAmp}-${height}`, { vertexColors: true, roughness: 0.98 }, { tone: 0.26, wind: { amp: windAmp, height, flutter: 0.25 }, fade: true }, { bump: T.feltBump() }, 3.2),
  /** Vertex-coloured felt for flowers and small plants. */
  felt: (windAmp = 0.08, height = 1) => std(`felt-${windAmp}-${height}`, { vertexColors: true, roughness: 0.98, side: DoubleSide }, { tone: 0.12, wind: { amp: windAmp, height, flutter: 0.4 } }, { bump: T.feltBump() }, 1.0),
  bark: () => std('bark', { vertexColors: true, roughness: 0.95 }, { tone: 0.25, fade: true }, { bump: T.feltBump() }, 2.4),
  vertex: (rough = 0.9) => std('vertex' + rough, { vertexColors: true, roughness: rough }, { tone: 0.2 }, { bump: T.feltBump() }, 1.4),
  pebble: () => std('pebble', { vertexColors: true, roughness: 0.92 }, { tone: 0.3 }, T.pebbleSkin(), 2),
}

/** An unlit material: skies, glow cards, sparkles, smoke. */
export function basic(color: string | number, opts: { map?: Texture; transparent?: boolean; opacity?: number; side?: Side; depthWrite?: boolean; fog?: boolean; alphaTest?: number } = {}): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, ...opts })
}

export function initMaterials() {
  Globals.tone.value = toneMap()
}
export type { MapPair }
