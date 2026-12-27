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

const SITE_CODES: Record<SiteKind, string> = { lot: 'L', cache: 'W', food: 'F' };
const START_CODE = '@';

const seed = Number(process.argv[2] ?? 1);
const { map, sites, contestants, playerId } = createGame(seed);
const start = contestants[playerId]?.position;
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
    if (x === start?.x && y === start.y) line += START_CODE;
    else line += site ? SITE_CODES[site.kind] : TERRAIN_CODES[terrain];
  }
  console.log(`${line}|`);
}
console.log(rule);

const total = map.width * map.height;
const share = (count: number) => `${((100 * count) / total).toFixed(1)}%`;
console.log(`seed ${seed}   ${START_CODE} start   L lot   W weapon cache   F food`);
console.log([...tally].map(([t, n]) => `${TERRAIN_CODES[t]} ${t} ${share(n)}`).join('   '));
const walkable = [...tally].reduce((sum, [t, n]) => sum + (isWalkable(t) ? n : 0), 0);
console.log(`walkable ${walkable} tiles (${share(walkable)})`);
