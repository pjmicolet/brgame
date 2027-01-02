import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  step,
  visibleSites,
  type Action,
  type Contestant,
  type DraftState,
  type GameState,
  type Position,
  type Revenge,
  type Site,
  type SiteKind,
} from '../../src/sim/index.ts';
import { unite } from '../../src/sim/groups.ts';
import { createItem } from '../../src/sim/items.ts';
import { noticeLargePlaces } from '../../src/sim/knowledge.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { directionOf } from '../../src/sim/paths.ts';
import { describePlace, hoardsIn } from '../../src/sim/places.ts';
import { createRng } from '../../src/sim/rng.ts';
import { considerOthers } from '../../src/sim/social/considering.ts';
import { accept, FOOD, playerOf } from './helpers.ts';
import { HERE, HOUR, person, scene, type Changes } from './people.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';

const { largeSeenFrom } = CONFIG.sites;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const east = (by: number): Position => ({ x: HERE.x + by, y: HERE.y });
const siteAtTile = (kind: SiteKind, position: Position, id = 0): Site => ({ id, kind, position, items: [] });
const RADAR = createItem('radar');
const isRadar = ({ type }: { type: string }) => type === 'radar';
const knowers = ({ contestants }: GameState) => contestants.filter(({ discovered }) => discovered.length > 0).map(({ id }) => id);

/** A meadow with a hospital so many tiles east of everyone. */
function meadow(hospitalAt: number, people: Changes[] = [], player: Partial<Contestant> = {}): DraftState {
  const draft = scene(people.map((changes, i) => person(i + 1, changes)), player);
  draft.sites = [siteAtTile('hospital', east(hospitalAt))];
  return draft;
}

describe('learning of a large place', () => {
  it('takes coming close enough, for the player and NPCs alike', () => {
    const draft = meadow(largeSeenFrom, [{}, { position: east(-1) }]);
    expect(noticeLargePlaces(draft)).toEqual([
      { type: 'learned-of-place', contestantId: 0, site: 0, how: 'saw' },
      { type: 'learned-of-place', contestantId: 1, site: 0, how: 'saw' },
    ]);
    expect(knowers(draft)).toEqual([0, 1]);
    expect(noticeLargePlaces(draft)).toEqual([]);
  });

  it('happens on the way, without a separate action', () => {
    const moved = step(meadow(largeSeenFrom + 1), { type: 'move', direction: 'east' });
    expect(moved.ok && moved.events.map(({ type }) => type)).toEqual(['moved', 'learned-of-place']);
    expect(visibleSites(accept(moved), 0)).toHaveLength(1);
  });

  it('does not come from looking around, however good the view', () => {
    const state = accept(step(meadow(largeSeenFrom + 1), { type: 'scan' }));
    expect(knowers(state)).toEqual([]);
  });

  it('happens at once to whoever has a radar, and to nobody else', () => {
    const draft = meadow(60, [{ items: [RADAR] }, {}]);
    expect(noticeLargePlaces(draft)).toEqual([{ type: 'learned-of-place', contestantId: 1, site: 0, how: 'radar' }]);
    expect(knowers(draft)).toEqual([1]);
    expect(draft.contestants[1]?.items).toEqual([RADAR]);
  });

  it('does not make a radar show hidden sites', () => {
    const draft = meadow(60, [{ items: [RADAR] }]);
    draft.sites.push(siteAtTile('cache', east(1), 1), siteAtTile('food', east(2), 2));
    noticeLargePlaces(draft);
    expect(draft.contestants[1]?.discovered).toEqual([0]);
  });

  it('is not for the dead or for those still in the base', () => {
    const draft = meadow(1, [{ health: 0, items: [RADAR] }, { departsAt: 9 * HOUR }], { departsAt: 9 * HOUR });
    expect(noticeLargePlaces(draft)).toEqual([]);
  });

  it('spreads from someone with a radar to their companions, but not to others', () => {
    const draft = meadow(60, [{ items: [RADAR] }, {}, {}]);
    unite(draft, [1, 2]);
    noticeLargePlaces(draft);
    considerOthers(draft, 2);
    considerOthers(draft, 3);
    expect(knowers(draft)).toEqual([1, 2]);
  });
});

describe('asking someone what they have seen', () => {
  it('can tell the player of the hospital', () => {
    const generous = { empathy: 95, aggression: 35, determinism: 50, temptation: 30 };
    const draft = meadow(20, [{ traits: generous, discovered: [0] }]);
    draft.encounter = { other: 1, stage: 'talk', isWatched: false, cameToTalk: false, asked: [], fight: null };
    const asked = step(draft, { type: 'ask-seen' });
    const after = accept(asked);
    expect(asked.ok && asked.events).toContainEqual(expect.objectContaining({
      type: 'told-seen',
      seen: { kind: 'hidden-place', site: 0, siteKind: 'hospital', position: east(20) },
    }));
    expect(playerOf(after).discovered).toEqual([0]);
  });
});

describe('NPCs and the hospital', () => {
  const HOSPITAL = { x: HERE.x + 6, y: HERE.y + 6 };
  const seen = { position: HOSPITAL, time: HOUR, from: null, isChecked: true };
  const revenge: Revenge = {
    wrong: { kind: 'hurt', victim: null, harm: 40, wasAttacked: true, time: HOUR, position: HERE, toldBy: null },
    since: HOUR, stage: 'hunting', armUntil: null, setOutAt: HOUR, heading: null, cameBy: null,
    newsAt: HOUR, lead: seen, areas: [], spots: [], foundAt: null, isConfronting: false,
  };

  const walked = ({ x, y }: Position, action: Action): Position => {
    if (action.type !== 'move') return { x, y };
    const [dx, dy] = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }[action.direction] as [number, number];
    return { x: x + dx, y: y + dy };
  };
  /** Where someone who hunts person 2 through this area means to go. */
  const destination = (discovered: number[], seed: number): Position => {
    const goal = goalOf('kill', 2);
    const draft = scene([person(1, { discovered, items: [FOOD, FOOD, FOOD], mind: { value: 'own-life', goal, revenge } }), person(2, { position: { x: 100, y: 100 } })]);
    draft.sites = [siteAtTile('hospital', HOSPITAL)];
    const me = draft.contestants[1] as Contestant;
    const { action, mind } = decide(viewOf(draft, 1), me.mind as NonNullable<Contestant['mind']>, createRng(seed, 0));
    return [...mind.route]
      .map((letter): Action => ({ type: 'move', direction: directionOf(letter) ?? 'north' }))
      .reduce(walked, walked(HERE, action));
  };

  it('search it for someone last seen there, but only if they know of it', () => {
    for (const seed of range(20)) {
      expect(destination([0], seed)).toEqual(HOSPITAL);
      expect(destination([], seed)).not.toEqual(HOSPITAL);
    }
  });
});

describe('the scenario with a radar', () => {
  it('starts beside one, on many islands', { timeout: 60_000 }, () => {
    for (const seed of range(30)) {
      const state = createGame(seed, { contestants: 4, scenario: 'radar' });
      const { location, discovered } = playerOf(state);
      expect(discovered).toEqual([]);
      const place = describePlace(state, location?.place as string);
      const radar = hoardsIn(state, place).findLast(({ item }) => isRadar(item));
      expect(place.things[radar?.thing as number]?.room).toBe(location?.room);
    }
  });
});
