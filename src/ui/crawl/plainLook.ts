import { beside, type Building, type Direction, type GridSpot as Spot, type LargeRoomKind } from '../../sim/index.ts';
import { DIRECTIONS, turned } from '../directions.ts';
import { hash } from '../noise.ts';
import type { CrawlLook } from './art.ts';
import { doorArt, isDoorLook } from './doorArt.ts';
import { LOOKS, rubble } from './hospitalLook.ts';
import { buildLook, type Look, type Painting } from './lookParts.ts';
import {
  archive, bareBricks, boarded, brokenTiles, brokenWindow, clock, crack, damp, extinguisher, fuses, handrail, lockers, notices, pipes,
  valve, vent, window, type Decor,
} from './wallArt.ts';

/**
 * The inside of the large places that have no art of their own yet. It borrows the hospital's finishes and doors,
 * and goes by the kind of room alone, so it fits any plan.
 */

type OtherRoom = Exclude<LargeRoomKind, keyof typeof ROOMS_OF_THE_HOSPITAL>;
const ROOMS_OF_THE_HOSPITAL = {
  'entrance-hall': 1, 'front-corridor': 1, 'waiting-room': 1, ward: 1, pharmacy: 1, 'back-corridor': 1, 'x-ray-room': 1,
  'operating-theatre': 1, records: 1, stairs: 1, 'basement-corridor': 1, mortuary: 1,
} as const;

interface RoomArt {
  look: Look;
  /** What can be on its walls. */
  walls: readonly Decor[];
  /** Whether stones have come down here. */
  isRubbled?: boolean;
}

const GREY = { light: 'metalLight', main: 'metal', dark: 'metalDark' } as const;
const rocky: readonly Decor[] = [bareBricks(5), damp(6, 'earth', 'woodDeep'), crack(8), bareBricks(9, 40, 26)];
const works: readonly Decor[] = [pipes([14, 30]), valve, vent, fuses, pipes([20, 36, 52], true)];
const homely: readonly Decor[] = [crack(3), damp(12, 'plasterDark', 'woodDark'), notices(2)];

const ROOMS: Readonly<Record<OtherRoom, RoomArt>> = {
  'mine-entrance': { look: { ...LOOKS.cellarBend, gloom: 0.8 }, walls: rocky, isRubbled: true },
  gallery: { look: { ...LOOKS.cellar, gloom: 1.6 }, walls: [...rocky, pipes([14], true)], isRubbled: true },
  'lift-cage': { look: { ...LOOKS.stairs, gloom: 1.4 }, walls: [handrail, fuses, pipes([10, 24], true)] },
  'changing-room': { look: { ...LOOKS.cellarWhite, gloom: 1 }, walls: [lockers(GREY, 1), lockers(GREY, 3), damp(22, 'rockDark', 'rockDeep')] },
  'explosives-store': { look: LOOKS.cellarLanding, walls: [extinguisher, crack(23), vent] },
  'old-workings': { look: { ...LOOKS.cellarWest, gloom: 2.2 }, walls: rocky, isRubbled: true },

  gatehouse: { look: { ...LOOKS.stairs, gloom: 0.6 }, walls: [notices(4), clock(4, 40), extinguisher] },
  'turbine-hall': { look: { ...LOOKS.xRay, gloom: 0.8 }, walls: works },
  'boiler-room': { look: LOOKS.cellarLanding, walls: works },
  'control-room': { look: { ...LOOKS.mortuary, gloom: 0.8 }, walls: [fuses, clock(9, 20), notices(6, true)] },
  'testing-room': { look: LOOKS.pharmacy, walls: [fuses, vent, brokenTiles(14)] },
  'tool-store': { look: { ...LOOKS.cellarEast, gloom: 1.2 }, walls: [archive(3), lockers(GREY, 0), pipes([12])] },

  porch: { look: { ...LOOKS.records, gloom: 0.3 }, walls: homely },
  'keepers-kitchen': { look: LOOKS.hall, walls: [...homely, clock(2, 15)] },
  'keepers-bedroom': { look: LOOKS.backEast, walls: homely },
  'watch-room': { look: { ...LOOKS.frontWest, gloom: 0.4 }, walls: [clock(11, 5), notices(7), crack(17)] },
  'lamp-room': { look: { ...LOOKS.cellarWhite, gloom: 0.3 }, walls: [handrail, valve] },
  'oil-store': { look: { ...LOOKS.cellarLanding, gloom: 1 }, walls: [pipes([14, 30], true), damp(18, 'earthDark', 'woodDeep'), valve] },

  dunes: { look: { ...LOOKS.records, gloom: 0.3 }, walls: homely },
  'harbour-gate': { look: { ...LOOKS.stairs, gloom: 0.6 }, walls: [notices(4), extinguisher] },
  'harbour-yard': { look: { ...LOOKS.xRay, gloom: 0.4 }, walls: works },
  'harbour-store': { look: { ...LOOKS.cellarEast, gloom: 1.2 }, walls: [archive(3), pipes([12])] },
  'boat-shed': { look: { ...LOOKS.cellarLanding, gloom: 1 }, walls: homely },
  barracks: { look: LOOKS.backEast, walls: [lockers(GREY, 1), notices(2)] },
  quay: { look: { ...LOOKS.cellarWhite, gloom: 0.3 }, walls: [handrail] },
};

/** Light comes in through these, so they are only in walls that have nothing behind them. */
const WINDOWS: Readonly<Partial<Record<OtherRoom, readonly Decor[]>>> = {
  gatehouse: [window, boarded],
  porch: [window, boarded],
  'keepers-kitchen': [window],
  'keepers-bedroom': [window, brokenWindow],
  'watch-room': [window, window, brokenWindow],
  'lamp-room': [window],
};

const roomArt = (room: string): RoomArt => ROOMS[room as OtherRoom];

/** The same for a tile and side every time, and unlike its neighbours'. */
const drawn = ({ level, x, y }: Spot, side: Direction, salt: number): number => hash(x * 4 + DIRECTIONS.indexOf(side), y + level * 100, salt);

const pick = <T>(from: readonly T[], number: number): T | undefined => from[number % from.length];

function painting(building: Building): Painting {
  return {
    lookAt: (room) => roomArt(room).look,
    hung: (room, spot, side, isWall) => {
      if (!isWall) return undefined;
      const outer = building.roomAt(beside(spot, side)) === null;
      const windows = outer ? WINDOWS[room as OtherRoom] : undefined;
      if (windows && drawn(spot, side, 1) % 3 === 0) return pick(windows, drawn(spot, side, 2));
      // Most of the wall is bare.
      return drawn(spot, side, 3) % 10 < 3 ? pick(roomArt(room).walls, drawn(spot, side, 4)) : undefined;
    },
    litter: (spot, room) => (roomArt(room).isRubbled && drawn(spot, 'north', 5) % 3 === 0 ? rubble(spot.x + spot.y * 17) : undefined),
    gloom: () => 0,
    // There are no corridors to tell the way by, so every door says what is behind it.
    signOn: (_, __, beyond) => beyond,
    plateOf: (link, beyond) => {
      if (link.kind === 'outside' || !isDoorLook(link.look) || link.look === 'arch') return undefined;
      return { plate: [beyond, ...doorArt(link.look).plate], out: turned(link.side, 2) };
    },
  };
}

export const buildPlainLook = (building: Building, nameOf: (room: string) => string): CrawlLook => buildLook(building, nameOf, painting(building));
