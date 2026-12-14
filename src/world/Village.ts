import type { WorldContext } from './WorldContext'
import type { QualitySpec } from '../core/Quality'
import { buildSquare, type SquareInfo } from './locations/Square'
import { buildBakery, buildFlowerShop, buildGrocery, buildNeighbours, type BakeryInfo, type FlowerShopInfo, type GroceryInfo } from './locations/Shops'
import { buildCottage, type CottageInfo } from './locations/Cottage'
import { buildFieldDetails, buildForest, buildRailway, buildRiverside, buildWindmill } from './locations/Outskirts'
import { buildRiver } from './props/River'
import type { House } from './props/Building'
import { flowerField, grassField } from './props/Nature'

export interface VillageInfo {
  square: SquareInfo
  bakery: BakeryInfo
  flowerShop: FlowerShopInfo
  grocery: GroceryInfo
  cottage: CottageInfo
  river: ReturnType<typeof buildRiver>
  forest: ReturnType<typeof buildForest>
  fields: ReturnType<typeof buildFieldDetails>
  railway: ReturnType<typeof buildRailway>
  riverside: ReturnType<typeof buildRiverside>
  neighbours: House[]
  windmill: { x: number; z: number }
}

/** Builds the whole village into the world. Locations paint the ground mask as they go; the terrain is committed once at the end. */
export function buildVillage(world: WorldContext, q: QualitySpec): VillageInfo {
  const square = buildSquare(world, q)
  const bakery = buildBakery(world)
  const flowerShop = buildFlowerShop(world)
  const grocery = buildGrocery(world)
  const neighbours = buildNeighbours(world)
  const cottage = buildCottage(world)
  const river = buildRiver(world)
  const forest = buildForest(world, q.trees)
  const windmill = buildWindmill(world, 26, 47, 2.6)
  const railway = buildRailway(world)
  const fields = buildFieldDetails(world)
  const riverside = buildRiverside(world, Math.round(260 * q.trees))
  const avoid = (x: number, z: number) => world.collision.blocked(x, z, 0.7)
  grassField(world, q.grassTufts, 48, avoid)
  flowerField(world, q.flowers, 46, avoid)
  world.terrain.commit()
  return { square, bakery, flowerShop, grocery, cottage, river, forest, fields, railway, riverside, neighbours, windmill }
}
