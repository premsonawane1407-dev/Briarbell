import type { Save } from './Save'

export type Category = 'flowers' | 'animals' | 'villagers' | 'places' | 'keepsakes'

export interface Entry {
  id: string
  category: Category
  title: string
  /** What the little note in the scrapbook says once it is found. */
  note: string
  /** A hint for the empty page. */
  hint: string
  /** The sticker. */
  icon: string
  /** The paper the sticker is cut from. */
  color: string
}

export const CATEGORIES: { id: Category; title: string; blurb: string }[] = [
  { id: 'flowers', title: 'Pressed flowers', blurb: 'Small things that grow where nobody planted them.' },
  { id: 'animals', title: 'Creatures', blurb: 'Everyone who lives here, whether or not they pay rent.' },
  { id: 'villagers', title: 'Neighbours', blurb: 'People, and the things they are busy with.' },
  { id: 'places', title: 'Places', blurb: 'Corners worth remembering.' },
  { id: 'keepsakes', title: 'Keepsakes', blurb: 'Little things to carry in a pocket.' },
]

export const ENTRIES: Entry[] = [
  // flowers
  { id: 'f-daisy', category: 'flowers', title: 'Meadow daisy', note: 'Counts to ten, loses count, starts again.', hint: 'The meadow near the square.', icon: '🌼', color: '#f4e7b4' },
  { id: 'f-rose', category: 'flowers', title: 'Cottage rose', note: 'Climbs the arch as though it owned the place.', hint: 'Over the garden path.', icon: '🌹', color: '#e9b3a8' },
  { id: 'f-lavender', category: 'flowers', title: 'Lavender', note: 'Smells like a drawer where something good was kept.', hint: 'Under the cottage windows.', icon: '🪻', color: '#cdbbe0' },
  { id: 'f-poppy', category: 'flowers', title: 'Poppy', note: 'Red, brief, and entirely unbothered.', hint: 'By the road to the river.', icon: '🌺', color: '#e8a597' },
  { id: 'f-bluebell', category: 'flowers', title: 'Bluebell', note: 'Rings only for those who listen.', hint: 'In the forest’s shade.', icon: '🔔', color: '#b9c8e6' },
  { id: 'f-tulip', category: 'flowers', title: 'Shop tulip', note: 'A gift, still smelling of the shop.', hint: 'From the flower shop.', icon: '🌷', color: '#efc0c6' },
  // animals
  { id: 'a-cat', category: 'animals', title: 'The garden cat', note: 'Accepts attention as a favour to you.', hint: 'Somewhere warm, near the cottage.', icon: '🐈', color: '#e4d2b6' },
  { id: 'a-robin', category: 'animals', title: 'Robin', note: 'Sings the same three notes with great conviction.', hint: 'On a lamp post or a fence.', icon: '🐦', color: '#f0cdb0' },
  { id: 'a-butterfly', category: 'animals', title: 'Butterfly', note: 'Landed for one second. Counts.', hint: 'Over the flowers, in the sun.', icon: '🦋', color: '#c8dbe8' },
  { id: 'a-duck', category: 'animals', title: 'River duck', note: 'Has somewhere to be, slowly.', hint: 'On the river.', icon: '🦆', color: '#d6e3c2' },
  { id: 'a-frog', category: 'animals', title: 'Lily-pad frog', note: 'A very small and very serious frog.', hint: 'Where the river is calm.', icon: '🐸', color: '#cfe0b4' },
  { id: 'a-snail', category: 'animals', title: 'Garden snail', note: 'Travelled the whole length of a leaf today.', hint: 'The vegetable patch.', icon: '🐌', color: '#e3d6bd' },
  // villagers
  { id: 'v-baker', category: 'villagers', title: 'The baker', note: 'Up before the bread, and a little proud of it.', hint: 'Behind the bakery counter.', icon: '🥖', color: '#f1d9a3' },
  { id: 'v-florist', category: 'villagers', title: 'The florist', note: 'Talks to the tulips; they seem to agree.', hint: 'Among the buckets.', icon: '💐', color: '#efc5cc' },
  { id: 'v-grocer', category: 'villagers', title: 'The grocer', note: 'Knows what everyone is cooking, and never tells.', hint: 'By the crates of apples.', icon: '🍎', color: '#ddd6a8' },
  { id: 'v-gardener', category: 'villagers', title: 'The old gardener', note: 'Has opinions about tomatoes.', hint: 'In the cottage garden.', icon: '🧑‍🌾', color: '#cfdcbd' },
  { id: 'v-stroller', category: 'villagers', title: 'Mrs. Hollis', note: 'Eleven laps of the fountain a day, for her health and the news.', hint: 'Walking round the square.', icon: '🧺', color: '#efd2a8' },
  { id: 'v-fisher', category: 'villagers', title: 'The patient fisher', note: 'Has not caught anything. Has not minded.', hint: 'By the bridge.', icon: '🎣', color: '#c3d6df' },
  // places
  { id: 'p-fountain', category: 'places', title: 'The fountain', note: 'Every coin in it is a small plan.', hint: 'The middle of the square.', icon: '⛲', color: '#c3dbe0' },
  { id: 'p-noticeboard', category: 'places', title: 'The noticeboard', note: 'Lost hats, found hats, a very long meeting.', hint: 'At the edge of the square.', icon: '📌', color: '#e8d6ac' },
  { id: 'p-bench', category: 'places', title: 'A good bench', note: 'Sat, looked, felt better.', hint: 'Anywhere with a view.', icon: '🪑', color: '#cfdcbd' },
  { id: 'p-bridge', category: 'places', title: 'The little bridge', note: 'The river looks different from the middle.', hint: 'East, over the river.', icon: '🌉', color: '#d9d2b8' },
  { id: 'p-windmill', category: 'places', title: 'The windmill', note: 'Turns whether or not there is anything to grind.', hint: 'South, past the meadows.', icon: '🌬️', color: '#eadfc1' },
  { id: 'p-cottage', category: 'places', title: 'The cottage', note: 'Smoke in the chimney. Someone is home, or was.', hint: 'West, at the end of the lane.', icon: '🏡', color: '#efd8c4' },
  { id: 'p-hollow', category: 'places', title: 'Mushroom ring', note: 'Do not step in. Or do, once.', hint: 'In the forest, north.', icon: '🍄', color: '#e9c4b8' },
  { id: 'p-train', category: 'places', title: 'The afternoon train', note: 'Waved at it. It did not wave back. It is a train.', hint: 'The railway, far to the south.', icon: '🚂', color: '#d6cfc0' },
  // keepsakes
  { id: 'k-knot', category: 'keepsakes', title: 'Cinnamon knot', note: 'Still warm. Not for long.', hint: 'Ring the bakery bell.', icon: '🥐', color: '#efd7a8' },
  { id: 'k-apple', category: 'keepsakes', title: 'A red apple', note: 'Polished on a sleeve.', hint: 'The grocer’s crates.', icon: '🍎', color: '#e9bfa8' },
  { id: 'k-coin', category: 'keepsakes', title: 'A wish', note: 'One brass coin, one small plan.', hint: 'The fountain.', icon: '🪙', color: '#ecd596' },
  { id: 'k-feather', category: 'keepsakes', title: 'A feather', note: 'Very light, very blue.', hint: 'By the river.', icon: '🪶', color: '#c8d9e6' },
  { id: 'k-honey', category: 'keepsakes', title: 'Honey jar', note: 'Gold, slow, and entirely worth waiting for.', hint: 'The market stall.', icon: '🍯', color: '#f0d589' },
  { id: 'k-pie', category: 'keepsakes', title: 'Picnic crumbs', note: 'Evidence of a good afternoon.', hint: 'The blanket in the meadow.', icon: '🧺', color: '#efd9b9' },
]

export class Journal {
  constructor(private save: Save) {}

  entry(id: string) { return ENTRIES.find((e) => e.id === id) }
  found(id: string) { return this.save.has(id) }

  get total() { return ENTRIES.length }
  get count() { return ENTRIES.filter((e) => this.save.has(e.id)).length }
  countIn(c: Category) { return ENTRIES.filter((e) => e.category === c && this.save.has(e.id)).length }
  totalIn(c: Category) { return ENTRIES.filter((e) => e.category === c).length }

  /** Records an entry; returns it only the first time (so the caller can celebrate once). */
  find(id: string): Entry | null {
    const e = this.entry(id)
    if (!e) return null
    return this.save.discover(id) ? e : null
  }
}
