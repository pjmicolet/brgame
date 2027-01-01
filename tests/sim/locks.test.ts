import { describe, expect, it } from 'vitest';
import { step, walkView, type Contestant, type GameState, type HospitalRoomKind, type LootState } from '../../src/sim/index.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { describePlace, placeOfSite, visibleScene } from '../../src/sim/places.ts';
import { playerInRoom } from '../../src/sim/walking.ts';
import { aloneOn, seedWithHospital } from './games.ts';
import { patchContestant, perform, playerOf } from './helpers.ts';
const numberOf = (kind: HospitalRoomKind) => HOSPITAL_ROOMS.indexOf(kind);
const siteOf = ({ sites }: GameState) => sites.find(({ kind }) => kind === 'hospital') as GameState['sites'][number];
const placeIn = (game: GameState) => describePlace(game, placeOfSite(siteOf(game)));
/** The player alone in a room of the first hospital in this state. */
function inside(loot: LootState, kind: HospitalRoomKind): GameState {
  const game = aloneOn(seedWithHospital(loot));
  const location = playerInRoom(game, placeIn(game), numberOf(kind));
  return patchContestant(game, 0, { position: siteOf(game).position, location, discovered: [siteOf(game).id] });
}

describe('locked rooms', () => {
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
