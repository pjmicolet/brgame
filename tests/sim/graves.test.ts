import { describe, expect, it } from 'vitest';
import { CONFIG, createGame, gravesInSight, simulateGame, type Contestant, type Death, type Position } from '../../src/sim/index.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { placeOfSite } from '../../src/sim/places.ts';
import { deepFreeze, perform, playerOf } from './helpers.ts';
import { HERE, HOUR, person, scene } from './people.ts';

const { seenFrom } = CONFIG.graves;
const away = (x: number, y = 0): Position => ({ x: HERE.x + x, y: HERE.y + y });
const HUNGER: Death = { cause: 'hunger', time: HOUR };
const dead = (id: number, position: Position, death = HUNGER) => person(id, { health: 0, position, death });
const idsIn = (people: Contestant[], player: Partial<Contestant> = {}) =>
  gravesInSight(deepFreeze(scene(people as ReturnType<typeof person>[], player))).map((grave) => grave.dead.map(({ id }) => id));

describe('graves in sight', () => {
  it('are at most 8 steps away, counted as for large places', () => {
    expect(seenFrom).toBe(8);
    expect(idsIn([dead(1, away(8)), dead(2, away(9)), dead(3, away(-4, 4)), dead(4, away(5, 4))])).toEqual([[1], [3]]);
  });

  it('are the same by night', () => {
    const state = { ...scene([dead(1, away(8))]), time: 20 * HOUR };
    expect(gravesInSight(state)).toHaveLength(1);
  });

  it('are the same from inside a building', () => {
    expect(idsIn([dead(1, away(8))], { location: { place: 'site:0', room: 0 } })).toEqual([[1]]);
  });

  it('hold everyone who died on the tile, in the order they died', () => {
    const people = [
      dead(1, away(2), { cause: 'hunger', time: 1.5 * HOUR }),
      dead(2, away(1), { cause: 'hunger', time: 1.2 * HOUR }),
      dead(3, away(2)),
    ];
    expect(idsIn(people)).toEqual([[3, 1], [2]]);
  });

  it('tell who died, when and how, but not who killed them', () => {
    const death: Death = { cause: 'killed', time: HOUR, by: 2, weapon: 'knife' };
    const victim = dead(1, HERE, death);
    expect(gravesInSight(scene([victim, person(2)]))).toStrictEqual([
      { position: HERE, dead: [{ id: 1, name: victim.name, time: HOUR, cause: 'killed', weapon: 'knife' }] },
    ]);
  });

  it('leave out the living and the player', () => {
    expect(idsIn([person(1)], { health: 0, death: HUNGER })).toEqual([]);
  });
});

describe('where people died', () => {
  it('is the tile of the building, for deaths inside', { timeout: 60_000 }, () => {
    let count = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { sites, contestants } = simulateGame(seed);
      for (const { death, location, position } of contestants) {
        const site = sites.find((one) => placeOfSite(one) === location?.place);
        if (!death || !site) continue;
        expect(position).toEqual(site.position);
        count++;
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it('stays the tile of the hospital while someone walks through it', () => {
    const start = createGame(1, { contestants: 1, scenario: 'hospital-entrance-hall' });
    const { state } = perform(start, { type: 'go', room: HOSPITAL_ROOMS.indexOf('front-corridor') });
    expect(playerOf(state).location?.stance).not.toEqual(playerOf(start).location?.stance);
    expect(playerOf(state).position).toEqual(playerOf(start).position);
  });
});

describe('the scenario with graves', () => {
  it('is the same for the same seed', () => {
    const start = () => createGame(3, { scenario: 'graves' });
    expect(start()).toStrictEqual(start());
  });
});
