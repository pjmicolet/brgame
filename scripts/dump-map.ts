/** Print an island as text, and how it closes day by day: `npm run map -- 42`. */
import {
  CONFIG,
  createGame,
  isWalkable,
  landQuadrants,
  quadrantAt,
  siteAt,
  TERRAIN_CODES,
  terrainAt,
  type Position,
  type SiteKind,
  type Terrain,
} from '../src/sim/index.ts';
import { isLarge } from '../src/sim/large-places.ts';
import { drawZones, lastArea } from '../src/sim/zones.ts';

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
const game = createGame(seed);
const { map, sites } = game;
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

const keyOf = ({ x, y }: Position) => y * quadrants + x;
const land = new Set(landQuadrants(map).map(keyOf));
const large = new Set(sites.filter(({ kind }) => isLarge(kind)).map(({ position }) => keyOf(quadrantAt(position))));
const last = keyOf(lastArea(game));

function codeOfArea(area: number, closed: ReadonlySet<number>): string {
  if (!land.has(area)) return '~';
  if (closed.has(area)) return '#';
  if (area === last) return 'X';
  return large.has(area) ? 'O' : '.';
}

const areaRows = Array.from({ length: quadrants }, () => '');
let heading = '';
let active: Position[] = [];
for (let day = 1; day <= CONFIG.run.days; day++) {
  active = drawZones(game, active, day);
  const closed = new Set(active.map(keyOf));
  heading += `day ${day}`.padEnd(quadrants + 2);
  for (let y = 0; y < quadrants; y++) {
    const codes = Array.from({ length: quadrants }, (_, x) => codeOfArea(keyOf({ x, y }), closed));
    areaRows[y] += `${codes.join('')}  `;
  }
}
console.log(`\nAreas: # closed   . open   O open, with a large place   X last area   ~ sea`);
console.log([heading, ...areaRows].join('\n'));
