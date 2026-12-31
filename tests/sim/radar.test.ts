import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  quadrantAt,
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
import { setUpSimulation } from '../../src/sim/game.ts';
import { unite } from '../../src/sim/groups.ts';
import { generateIsland } from '../../src/sim/island.ts';
import { createItem } from '../../src/sim/items.ts';
import { noticeLargePlaces } from '../../src/sim/knowledge.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { directionOf } from '../../src/sim/paths.ts';
import { describePlace, hoardsIn, placeOfSite } from '../../src/sim/places.ts';
import { createRng } from '../../src/sim/rng.ts';
import { considerOthers } from '../../src/sim/social/considering.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { accept, FOOD, patchContestant, playerOf, soloGame } from './helpers.ts';
import { HERE, HOUR, person, scene, type Changes } from './people.ts';

const { radars, largeSeenFrom } = CONFIG.sites;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const east = (by: number): Position => ({ x: HERE.x + by, y: HERE.y });
const siteAtTile = (kind: SiteKind, position: Position, id = 0): Site => ({ id, kind, position, items: [] });
const RADAR = createItem('radar');
const isRadar = ({ type }: { type: string }) => type === 'radar';
const isLater = (item: { type: string }) => isRadar(item) || item.type === 'bandages' || item.type === 'ammunition';
const knowers = ({ contestants }: GameState) => contestants.filter(({ discovered }) => discovered.length > 0).map(({ id }) => id);

/** A meadow with a hospital so many tiles east of everyone. */
function meadow(hospitalAt: number, people: Changes[] = [], player: Partial<Contestant> = {}): DraftState {
  const draft = scene(people.map((changes, i) => person(i + 1, changes)), player);
  draft.sites = [siteAtTile('hospital', east(hospitalAt))];
  return draft;
}

describe('radars on the island', () => {
  it('are four, in lots and caches outside the area of the base, on every seed', { timeout: 60_000 }, () => {
    expect(radars).toBe(4);
    for (const seed of range(300)) {
      const { sites, start } = generateIsland(seed);
      const holders = sites.filter(({ items }) => items.some(isRadar));
      expect(holders.flatMap(({ items }) => items.filter(isRadar)), `seed ${seed}`).toHaveLength(radars);
      for (const { kind, position } of holders) {
        expect(['lot', 'cache']).toContain(kind);
        expect(quadrantAt(position)).not.toEqual(quadrantAt(start));
      }
    }
  });

  it('can each be found, and in a building in a thing of their own', { timeout: 60_000 }, () => {
    for (const seed of range(25)) {
      const game = { ...soloGame(seed), time: 0 };
      for (const site of game.sites.filter(({ items }) => items.some(isRadar))) {
        const here = describePlace(game, placeOfSite(site));
        const hoards = hoardsIn(game, here);
        const thing = hoards.find(({ item }) => isRadar(item))?.thing as number;
        if (site.kind === 'lot') expect(hoards.filter((hoard) => hoard.thing === thing)).toHaveLength(1);
        const location = { place: here.id, room: here.things[thing]?.room as number };
        let state = patchContestant(game, 0, { position: site.position, discovered: [site.id], location });
        for (let i = 0; i < 20 && !playerOf(state).items.some(isRadar); i++) {
          state = accept(step(state, { type: 'inspect', thing }));
        }
        expect(playerOf(state).items.some(isRadar), `seed ${seed}, site ${site.id}`).toBe(true);
      }
    }
  });
});

describe('what else lies on the island', () => {
  it('stays where it was, with a radar, bandages or ammunition beside it', () => {
    for (const seed of range(25)) {
      const game = { ...soloGame(seed), time: 0 };
      for (const site of game.sites.filter(({ kind, items }) => kind !== 'hospital' && items.some(isLater))) {
        const without = { ...site, items: site.items.filter((item) => !isLater(item)) };
        const before = { ...game, sites: game.sites.map((one) => (one === site ? without : one)) };
        const hoards = (state: GameState) => hoardsIn(state, describePlace(state, placeOfSite(site)));
        expect(hoards(game).filter(({ item }) => !isLater(item))).toEqual(hoards(before));
      }
    }
  });
});

describe('learning of a large place', () => {
  it('has happened to nobody at the start', { timeout: 60_000 }, () => {
    for (const seed of range(40)) {
      const start = setUpSimulation(seed);
      expect(knowers(start)).toEqual([]);
      expect(noticeLargePlaces({ ...start, time: 5 * HOUR, contestants: [...start.contestants] } as DraftState)).toEqual([]);
    }
  });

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
    let state: GameState = meadow(largeSeenFrom + 1);
    for (let i = 0; i < 20; i++) state = accept(step(state, { type: 'scan' }));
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
    const generous = { trusting: 90, honest: 95, generous: 90 };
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
    const goal = { kind: 'score', target: 2 } as const;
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

  it('learn of it by sight, by radar or from a companion, and only then go in', { timeout: 120_000 }, () => {
    for (const seed of range(4)) {
      const start = setUpSimulation(seed);
      const { state, events } = playNpcs(start);
      const hospital = state.sites.find(({ kind }) => kind === 'hospital') as Site;
      const noticed = new Set(events.flatMap((event) => (event.type === 'learned-of-place' && event.site === hospital.id ? [event.contestantId] : [])));
      const knowing = state.contestants.filter(({ discovered }) => discovered.includes(hospital.id));
      const hadCompany = new Set(state.history.flatMap((entry) => (entry.type === 'joined' ? [entry.who, ...entry.with] : [])));
      expect(knowing.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const { id } of knowing) expect(noticed.has(id) || hadCompany.has(id), `seed ${seed}, ${id}`).toBe(true);
      const entered = events.flatMap((event) => (event.type === 'entered' && event.placeKind === 'hospital' ? [event.contestantId] : []));
      for (const id of entered) expect(knowing.map((one) => one.id)).toContain(id);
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
      expect(radar).toMatchObject({ isWellHidden: false });
      expect(place.things[radar?.thing as number]?.room).toBe(location?.room);
    }
  });
});
