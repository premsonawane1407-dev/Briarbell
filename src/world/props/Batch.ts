import { BufferGeometry, Group, Mesh, type Material } from 'three'
import { merge } from '../../art/geometry'

/**
 * Collects many small hand-made parts and welds them into one mesh per material, so a whole house (hundreds of pieces) costs a handful
 * of draw calls. Parts are built wherever is convenient, moved into place with `place()` and added here.
 */
export class Batch {
  private map = new Map<Material, BufferGeometry[]>()

  add(mat: Material, ...geos: BufferGeometry[]) {
    let l = this.map.get(mat)
    if (!l) this.map.set(mat, (l = []))
    for (const g of geos) l.push(g)
    return this
  }

  get empty() { return this.map.size === 0 }

  build(o: { cast?: boolean; receive?: boolean; name?: string } = {}): Group {
    const group = new Group()
    if (o.name) group.name = o.name
    for (const [mat, geos] of this.map) {
      if (!geos.length) continue
      const g = merge(geos)
      const mesh = new Mesh(g, mat)
      mesh.castShadow = (o.cast ?? true) && !(mat as { transparent?: boolean }).transparent
      mesh.receiveShadow = o.receive ?? true
      group.add(mesh)
    }
    this.map.clear()
    return group
  }
}
