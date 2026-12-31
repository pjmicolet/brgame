/** Print an island as text: `npm run map -- 42`. */
import {
  CONFIG,
  createGame,
  isWalkable,
  siteAt,
  TERRAIN_CODES,
  terrainAt,
  type SiteKind,
  type Terrain,
} from '../src/sim/index.ts';

const SITE_CODES: Record<SiteKind, string> = {
  lot: 'L',
  cache: 'W',
  food: 'F',
  base: 'B',
  hospital: 'H',
  mine: 'M',
  'power-station': 'P',
  lighthouse: 'T',
  harbour: 'A',
};

const seed = Number(process.argv[2] ?? 1);
const { map, sites } = createGame(seed);
const { quadrants, quadrantTiles } = CONFIG.map;

const rule = `+${`${'-'.repeat(quadrantTiles)}+`.repeat(quadrants)}`;
const tally = new Map<Terrain, number>();
for (let y = 0; y < map.height; y++) {
  if (y % quadrantTiles === 0) console.log(rule);
  let line = '';
  for (let x = 0; x < map.width; x++) {
    if (x % quadrantTiles === 0) line += '|';
    const terrain = terrainAt(map, { x, y });
    tally.set(terrain, (tally.get(terrain) ?? 0) + 1);
    const site = siteAt(sites, { x, y });
    line += site ? SITE_CODES[site.kind] : TERRAIN_CODES[terrain];
  }
  console.log(`${line}|`);
}
console.log(rule);

const total = map.width * map.height;
const share = (count: number) => `${((100 * count) / total).toFixed(1)}%`;
console.log(`seed ${seed}   B base (start)   L lot   W weapon cache   F food`);
console.log('H hospital   M mine   P power station   T lighthouse');
console.log([...tally].map(([t, n]) => `${TERRAIN_CODES[t]} ${t} ${share(n)}`).join('   '));
const walkable = [...tally].reduce((sum, [t, n]) => sum + (isWalkable(t) ? n : 0), 0);
console.log(`walkable ${walkable} tiles (${share(walkable)})`);
