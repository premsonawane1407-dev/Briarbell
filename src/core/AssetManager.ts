import { LinearMipmapLinearFilter, LoadingManager, SRGBColorSpace, TextureLoader, type Texture } from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { FacePlates, HeroineMeta } from '../character/Doll3D'
import type { FaceId } from '../character/dollSpec'

/** The 3D heroine: the skinned model, what the build recorded about it, and her face decals. */
export interface Heroine3DAssets { gltf: GLTF; meta: HeroineMeta; plates: FacePlates }

export interface PartInfo {
  w: number
  h: number
  /** For the knee pieces: where the rivet is, in the piece's own pixels from its top left. */
  pivot?: [number, number]
}

/** The heroine's cut pieces: transparent pictures and where they join. */
export class CharacterAssets {
  constructor(readonly manifest: Record<string, PartInfo>, private readonly textures: Map<string, Texture>) {}
  info(name: string): PartInfo {
    const i = this.manifest[name]
    if (!i) throw new Error('no such part: ' + name)
    return i
  }
  tex(name: string): Texture {
    const t = this.textures.get(name)
    if (!t) throw new Error('no such picture: ' + name)
    return t
  }
  dispose() {
    for (const t of this.textures.values()) t.dispose()
    this.textures.clear()
  }
}

/**
 * Loads what the world needs from disk and reports progress for the loading screen. (The village itself is built from code, so the
 * only files are the heroine's pieces; audio is synthesised. Everything goes through here so a future model or sound file does too.)
 */
export class AssetManager {
  readonly manager = new LoadingManager()
  private listeners = new Set<(p: number) => void>()

  constructor() {
    this.manager.onProgress = (_u, loaded, total) => {
      for (const l of this.listeners) l(total ? loaded / total : 1)
    }
  }

  onProgress(fn: (p: number) => void) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** Loads the sculpted 3D heroine (public/character3d, made by tools/stl/build-heroine3d.mjs). The loader is fetched only when this is asked for. */
  async loadHeroine3D(low = false, base = import.meta.env.BASE_URL + 'character3d/'): Promise<Heroine3DAssets> {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
    const gltf = await new GLTFLoader(this.manager).loadAsync(base + (low ? 'heroine-low.glb' : 'heroine.glb')).catch(() => { throw new Error('The 3D heroine is missing (public/character3d). Run "npm run assets3d".') })
    const meta = gltf.parser.json.extras as HeroineMeta
    const f = (await (await fetch(base + 'faces.json')).json()) as { ids: FaceId[]; width: number; height: number; nose: [number, number]; plateWidth: number }
    const loader = new TextureLoader(this.manager)
    const textures = new Map<FaceId, Texture>()
    await Promise.all(f.ids.map((id) => loader.loadAsync(base + 'face-' + id + '.png').then((t) => { t.colorSpace = SRGBColorSpace; t.anisotropy = 8; textures.set(id, t) })))
    return { gltf, meta, plates: { textures, width: f.width, height: f.height, nose: f.nose, plateWidth: f.plateWidth } }
  }

  async loadCharacter(base = import.meta.env.BASE_URL + 'character/'): Promise<CharacterAssets> {
    const res = await fetch(base + 'manifest.json').catch(() => null)
    if (!res || !res.ok) throw new Error('The heroine\'s paper pieces are missing (public/character). Run "npm run assets" to cut them from the OC pack.')
    const manifest = (await res.json()) as Record<string, PartInfo>
    const loader = new TextureLoader(this.manager)
    const textures = new Map<string, Texture>()
    await Promise.all(
      Object.keys(manifest).map(
        (name) =>
          new Promise<void>((resolve, reject) => {
            loader.load(
              base + name + '.png',
              (t) => {
                t.name = name
                t.colorSpace = SRGBColorSpace
                t.anisotropy = 8
                t.minFilter = LinearMipmapLinearFilter
                t.generateMipmaps = true
                textures.set(name, t)
                resolve()
              },
              undefined,
              () => reject(new Error('A picture of the heroine could not be loaded: ' + name)),
            )
          }),
      ),
    )
    return new CharacterAssets(manifest, textures)
  }
}
