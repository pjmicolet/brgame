import { describe, expect, it } from 'vitest';
import type { GameState, HospitalRoomKind } from '../../../src/sim/index.ts';
import { HOSPITAL_ROOMS } from '../../../src/sim/hospital.ts';
import { describePlace, hoardsIn, placeOfSite, wayBack } from '../../../src/sim/places.ts';
import { playerInRoom } from '../../../src/sim/walking.ts';
import { aloneOn, gameOf, type Seeds } from '../games.ts';
import { patchContestant, perform, playerOf, unlocked } from '../helpers.ts';

const siteOf = ({ sites }: GameState) => sites.find(({ kind }) => kind === 'hospital') as GameState['sites'][number];
const placeIn = (game: GameState) => describePlace(game, placeOfSite(siteOf(game)));
const lockedIn = (game: GameState) => placeIn(game).rooms.filter(({ doors }) => doors.length === 0).map(({ kind }) => kind);

export function checkLocks(seeds: Seeds): void {
  const games = seeds.map(gameOf);

  describe('locked rooms of the hospital', () => {
    it('are records always, and the pharmacy unless others took medicine before', () => {
      for (const game of games) {
        const isFull = siteOf(game).loot === 'full';
        expect(new Set(lockedIn(game)), `seed ${game.seed}`).toEqual(new Set(isFull ? ['pharmacy', 'records'] : ['records']));
      }
    });

    it('are all open once their doors have been opened', () => {
      for (const game of games.slice(0, 50)) expect(lockedIn(unlocked(game))).toEqual([]);
    });

    it('are the only rooms that cannot be reached, and everyone else can walk out', () => {
      for (const game of games) {
        const place = placeIn(game);
        const locked = new Set(lockedIn(game));
        place.rooms.forEach(({ kind }, room) => {
          if (!locked.has(kind) && room > 0) expect(wayBack(place, room).at(-1), `seed ${game.seed}, ${kind}`).toBe(0);
        });
      }
    });
  });

  describe('the keys of the hospital', () => {
    const keysIn = (game: GameState) => hoardsIn(game, placeIn(game)).filter(({ item }) => item.type === 'keys');

    it('are one bunch, in a room that is neither locked nor dark, and can be reached', () => {
      const outOfTheWay: readonly string[] = ['pharmacy', 'records', 'operating-theatre', 'mortuary'];
      const rooms = new Set<string>();
      for (const game of games) {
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
      for (const { seed } of games.slice(0, 40)) {
        const game = aloneOn(seed);
        const location = playerInRoom(game, placeIn(game), 0);
        const start = patchContestant(game, 0, { position: siteOf(game).position, location });
        const [keys] = keysIn(start);
        const { state } = perform(start, { type: 'inspect', thing: keys?.thing as number });
        expect(playerOf(state).items.map(({ type }) => type), `seed ${seed}`).toContain('keys');
      }
    });
  });
}
