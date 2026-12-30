import { describe, expect, it } from 'vitest';
import { CONFIG, step, walkView, type Contestant, type GameState, type HospitalRoomKind, type LootState } from '../../src/sim/index.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { describePlace, hoardsIn, placeOfSite, visibleScene, wayBack } from '../../src/sim/places.ts';
import { playerInRoom } from '../../src/sim/walking.ts';
import { patchContestant, perform, playerOf, soloGame, unlocked } from './helpers.ts';

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const numberOf = (kind: HospitalRoomKind) => HOSPITAL_ROOMS.indexOf(kind);
const siteOf = ({ sites }: GameState) => sites.find(({ kind }) => kind === 'hospital') as GameState['sites'][number];
const placeIn = (game: GameState) => describePlace(game, placeOfSite(siteOf(game)));
const GAMES = range(600).map((seed) => setUpGame(seed));
const lockedIn = (game: GameState) => placeIn(game).rooms.filter(({ doors }) => doors.length === 0).map(({ kind }) => kind);

/** The player alone in a room of the first hospital in this state. */
function inside(loot: LootState, kind: HospitalRoomKind): GameState {
  const { seed } = GAMES.find((game) => siteOf(game).loot === loot) as GameState;
  const game = soloGame(seed);
  const location = playerInRoom(game, placeIn(game), numberOf(kind));
  return patchContestant(game, 0, { position: siteOf(game).position, location, discovered: [siteOf(game).id] });
}

describe('locked rooms', () => {
  it('are records always, and the pharmacy unless others took medicine before', () => {
    for (const game of GAMES) {
      const isFull = siteOf(game).loot === 'full';
      expect(new Set(lockedIn(game)), `seed ${game.seed}`).toEqual(new Set(isFull ? ['pharmacy', 'records'] : ['records']));
    }
  });

  it('are all open once their doors have been opened', () => {
    for (const game of GAMES.slice(0, 50)) expect(lockedIn(unlocked(game))).toEqual([]);
  });

  it('are the only rooms that cannot be reached, and everyone else can walk out', () => {
    for (const game of GAMES) {
      const place = placeIn(game);
      const locked = new Set(lockedIn(game));
      place.rooms.forEach(({ kind }, room) => {
        if (!locked.has(kind) && room > 0) expect(wayBack(place, room).at(-1), `seed ${game.seed}, ${kind}`).toBe(0);
      });
    }
  });

  it('cannot be walked into, by anyone', () => {
    const start = inside('full', 'front-corridor');
    expect(() => perform(start, { type: 'go', room: numberOf('pharmacy') })).toThrow();
    const { stance: _, ...location } = playerOf(start).location as NonNullable<Contestant['location']>;
    const asNpcs = patchContestant(start, 0, { location });
    expect(step(asNpcs, { type: 'go', room: numberOf('pharmacy') }).ok).toBe(false);
  });

  it('show their doors, but do not list them as a way to go', () => {
    const state = inside('full', 'front-corridor');
    expect(visibleScene(state, 0)?.lockedDoors).toEqual([numberOf('pharmacy')]);
    expect(visibleScene(state, 0)?.doors).not.toContain(numberOf('pharmacy'));
    expect(walkView(state)?.lockedDoors.length).toBeGreaterThan(0);
  });
});

describe('the keys', () => {
  const keysIn = (game: GameState) => hoardsIn(game, placeIn(game)).filter(({ item }) => item.type === 'keys');

  it('are one bunch, in a room that is neither locked nor dark, and can be reached', () => {
    const outOfTheWay: readonly string[] = [...CONFIG.locks.rooms, ...CONFIG.locks.darkRooms];
    const rooms = new Set<string>();
    for (const game of GAMES) {
      const keys = keysIn(game);
      expect(keys, `seed ${game.seed}`).toHaveLength(1);
      const place = placeIn(game);
      const room = place.things[keys[0]?.thing as number]?.room as number;
      const kind = HOSPITAL_ROOMS[room] as HospitalRoomKind;
      expect(outOfTheWay, `seed ${game.seed}`).not.toContain(kind);
      expect(wayBack(place, room).at(-1) ?? room).toBe(0);
      rooms.add(kind);
    }
    expect(rooms.size).toBeGreaterThan(3);
  });

  it('are found by searching, without opening anything locked', () => {
    for (const { seed } of GAMES.slice(0, 40)) {
      const game = soloGame(seed);
      const location = playerInRoom(game, placeIn(game), 0);
      const start = patchContestant(game, 0, { position: siteOf(game).position, location });
      const [keys] = keysIn(start);
      const { state } = perform(start, { type: 'inspect', thing: keys?.thing as number });
      expect(playerOf(state).items.map(({ type }) => type), `seed ${seed}`).toContain('keys');
    }
  });
});
