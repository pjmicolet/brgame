import { describe, expect, it } from 'vitest';
import { CONFIG, simulateGame, type Contestant, type DraftState, type GameState, type LootState, type Mind, type Site } from '../../src/sim/index.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { stockLargePlace } from '../../src/sim/large-loot.ts';
import { createItem } from '../../src/sim/items.ts';
import { quadrantAt } from '../../src/sim/map.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { placeOfSite } from '../../src/sim/places.ts';
import { createRng } from '../../src/sim/rng.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { startOfDay } from '../../src/sim/clock.ts';
import { deepFreeze, FOOD, patchContestant, unlocked } from './helpers.ts';
import { busy, HERE, HOUR, person, scene, type Changes } from './people.ts';

const RULES = CONFIG.visits;
const EAST = (tiles: number) => ({ x: HERE.x + tiles, y: HERE.y });
const FOODS = [FOOD, FOOD, FOOD, FOOD];
const KNOWS = { discovered: [0], items: FOODS };
const HURT = { ...KNOWS, health: 40 };
const KILLER: Changes = {
  ...KNOWS,
  items: [...FOODS, createItem('knife')],
  traits: { bold: 95, generous: 5 },
  mind: { value: 'own-life', goal: { kind: 'survive', target: null } },
};
const CURIOUS: Changes = { ...KNOWS, traits: { bold: 90 } };

/** Person 1 in a meadow, with a hospital some tiles away and the player far off for the next two days. */
function meadow(changes: Changes, loot: LootState = 'full', tiles = 4): DraftState {
  const draft = scene([person(1, changes)], { position: { x: 5, y: 5 }, ...busy({ type: 'rest' }, HOUR, 50 * HOUR) });
  draft.sites = [{ id: 0, kind: 'hospital', position: EAST(tiles), ...stockLargePlace(draft.seed, 'hospital', loot) }];
  return draft;
}

const mindOf = (state: GameState) => (state.contestants[1] as Contestant).mind as Mind;
function visitChosen(state: GameState): Mind['visit'] {
  return decide(viewOf(state, 1), mindOf(state), createRng(1, 0)).mind.visit;
}
const kindChosen = (state: GameState) => visitChosen(state)?.kind ?? null;
const visitsIn = ({ history }: GameState) =>
  history.flatMap(({ type, visit, reasons }) => (visit ? [{ type, visit, reason: reasons[0] }] : []));
const because = (situation: string) => expect.objectContaining({ situation });

describe('someone hurt', () => {
  it('sets out for medicine only if they know of the hospital', () => {
    expect(kindChosen(meadow(HURT))).toBe('medicine');
    expect(kindChosen(meadow({ ...HURT, discovered: [] }))).toBeNull();
  });

  it('has to be hurt badly enough', () => {
    const { missingPercent } = RULES.medicine;
    const withHealth = (health: number) => kindChosen(meadow({ ...HURT, health, traits: { bold: 100 } }));
    expect(withHealth(100 - missingPercent)).toBe('medicine');
    expect(withHealth(100 - missingPercent + 1)).not.toBe('medicine');
  });

  it('has to dare', () => {
    const health = 65;
    expect(kindChosen(meadow({ ...HURT, health, traits: { bold: 90 } }))).toBe('medicine');
    expect(kindChosen(meadow({ ...HURT, health, traits: { bold: 10 } }))).toBeNull();
  });

  it('does not go further than it is worth', () => {
    const health = 60;
    expect(kindChosen(meadow({ ...HURT, health }, 'full', 10))).toBe('medicine');
    expect(kindChosen(meadow({ ...HURT, health }, 'full', 30))).toBeNull();
  });

  it('does not go hungry', () => {
    const fedFor = (hours: number) => kindChosen(meadow({ ...HURT, items: [], nourishedUntil: (2 + hours) * HOUR }));
    expect(fedFor(RULES.fedHours.toGo)).toBe('medicine');
    expect(fedFor(RULES.fedHours.toGo - 1)).toBeNull();
  });

  it('does not go where it is about to close', () => {
    const draft = meadow(HURT, 'full', 25);
    draft.zones = { active: [], announced: [quadrantAt(EAST(25))] };
    expect(quadrantAt(EAST(25))).not.toEqual(quadrantAt(HERE));
    expect(kindChosen({ ...draft, zones: { active: [], announced: [] } })).toBe('medicine');
    expect(kindChosen(draft)).toBeNull();
  });

  it('waits a while before they go again', () => {
    const { againAfterHours } = RULES;
    const goneFor = (hours: number) => {
      const since = (2 - hours) * HOUR;
      const visit = { kind: 'medicine', site: 0, stage: 'over', since, ending: null } as const;
      return visitChosen(meadow({ ...HURT, mind: { visit, visitedAt: { 0: since } } }))?.stage;
    };
    expect(goneFor(againAfterHours)).toBe('on-the-way');
    expect(goneFor(againAfterHours - 1)).toBe('over');
  });
});

describe('a visit for medicine', () => {
  it('starts in the pharmacy if it is open, and ends once they have enough', () => {
    const { state, events } = playNpcs(unlocked(meadow({ ...HURT, health: 55 })));
    const rooms = events.flatMap((event) => (event.type === 'changed-room' ? [HOSPITAL_ROOMS[event.room]] : []));
    const firstSearch = events.findIndex(({ type }) => type === 'inspected');
    expect(rooms.slice(0, 2)).toEqual(['front-corridor', 'pharmacy']);
    expect(events.slice(0, firstSearch).filter(({ type }) => type === 'changed-room')).toHaveLength(2);
    expect(visitsIn(state).slice(0, 2)).toEqual([
      { type: 'headed-for-large-place', visit: 'medicine', reason: { type: 'need', need: 'healing' } },
      { type: 'left-large-place', visit: 'medicine', reason: because('found-enough') },
    ]);
  });

  it('ends at once if the hospital looks stripped, and they never go back', () => {
    const { state, events } = playNpcs(meadow(HURT, 'stripped'));
    expect(events.filter(({ type }) => type === 'entered')).toHaveLength(1);
    expect(events.filter(({ type }) => type === 'inspected' || type === 'changed-room')).toEqual([]);
    expect(visitsIn(state).map(({ reason }) => reason)).toEqual([expect.anything(), because('nothing-left')]);
    expect(mindOf(state).finishedSites).toEqual([0]);
  });

  it('is cut short when the area is about to close', () => {
    const draft = meadow({ ...HURT, mind: { visit: { kind: 'medicine', site: 0, stage: 'inside', since: HOUR, ending: null } } }, 'full', 0);
    const me = draft.contestants[1] as Contestant;
    draft.time = startOfDay(2) - 2 * HOUR;
    draft.zones = { active: [], announced: [quadrantAt(HERE)] };
    const location = { place: placeOfSite(draft.sites[0] as Site), room: HOSPITAL_ROOMS.indexOf('pharmacy'), signs: 'full' } as const;
    draft.contestants[1] = { ...me, nourishedUntil: draft.time + 12 * HOUR, location };
    draft.contestants[0] = { ...(draft.contestants[0] as Contestant), ...busy({ type: 'rest' }, HOUR, startOfDay(2) + HOUR) };
    const { state } = playNpcs(unlocked(draft));
    expect(visitsIn(state)[0]).toEqual({ type: 'left-large-place', visit: 'medicine', reason: because('area-closing') });
    expect(state.contestants[1]?.death).toBeNull();
  });
});

describe('others', () => {
  it('lie in wait in the open pharmacy if they are out to kill, for as long as they are willing to', () => {
    const { state, events } = playNpcs(unlocked(meadow(KILLER)));
    const rooms = events.flatMap((event) => (event.type === 'changed-room' ? [HOSPITAL_ROOMS[event.room]] : []));
    expect(rooms).toEqual(['front-corridor', 'pharmacy', 'front-corridor', 'entrance-hall']);
    expect(visitsIn(state)).toEqual([
      expect.objectContaining({ type: 'headed-for-large-place', visit: 'ambush' }),
      { type: 'left-large-place', visit: 'ambush', reason: because('stayed-long-enough') },
    ]);
  });

  it('do not lie in wait if they refuse to kill', () => {
    expect(kindChosen(meadow({ ...KILLER, mind: { ...KILLER.mind, value: 'no-killing' } }))).not.toBe('ambush');
  });

  it('look around if they are bold and want answers', () => {
    expect(kindChosen(meadow(CURIOUS))).toBe('look-around');
    expect(kindChosen(meadow({ ...CURIOUS, traits: { bold: 10 } }))).toBeNull();
    expect(kindChosen(meadow({ ...CURIOUS, mind: { goal: { kind: 'home', target: null } } }))).toBeNull();
  });

  it('do so only once', () => {
    const { state } = playNpcs(meadow(CURIOUS));
    expect(visitsIn(state).map(({ type }) => type)).toEqual(['headed-for-large-place', 'left-large-place']);
  });
});

describe('a hospital with a locked pharmacy', () => {
  const lookedAround = () => playNpcs(meadow(CURIOUS)).state;
  /** The same person, badly hurt, so many hours after they left the hospital. */
  const hurtAfter = (hours: number): GameState => {
    const state = lookedAround();
    const mind = { ...mindOf(state), route: '' };
    const time = (mind.visit?.since ?? 0) + hours * HOUR;
    return patchContestant({ ...state, time }, 1, { ...HURT, mind, activity: null, fatigue: 0, position: HERE, nourishedUntil: time + 24 * HOUR });
  };

  it('is not finished for those who looked around and never got in', () => {
    const state = lookedAround();
    expect(visitsIn(state).at(-1)).toEqual({ type: 'left-large-place', visit: 'look-around', reason: because('door-held') });
    expect(mindOf(state).finishedSites).toEqual([]);
  });

  it('is finished for those who found it open', () => {
    const { state } = playNpcs(unlocked(meadow(CURIOUS)));
    expect(mindOf(state).finishedSites).toEqual([0]);
  });

  it('is worth going back to for those hurt later, after a while', () => {
    expect(visitChosen(hurtAfter(RULES.againAfterHours))).toMatchObject({ kind: 'medicine', site: 0, stage: 'on-the-way' });
    expect(visitChosen(hurtAfter(RULES.againAfterHours - 1))).toMatchObject({ kind: 'look-around', stage: 'over' });
  });

  it('is entered only once by those who look around', () => {
    const entered = playNpcs(meadow(CURIOUS)).events.filter(({ type }) => type === 'entered');
    expect(entered).toHaveLength(1);
  });
});

describe('whole runs', () => {
  it('have a reason for every visit, and none that ends before it began', { timeout: 120_000 }, () => {
    const runs = [21, 22, 23, 24, 25, 26].map((seed) => deepFreeze(simulateGame(seed)));
    const all = runs.flatMap(({ history }) => history.filter(({ visit }) => visit !== undefined).map((entry) => ({ entry, history })));
    expect(all.length).toBeGreaterThan(0);
    for (const { entry, history } of all) {
      expect(entry.reasons.length).toBeGreaterThan(0);
      if (entry.type !== 'left-large-place') continue;
      const lastBefore = history.findLast((other) => other.who === entry.who && other.visit && other.time < entry.time);
      expect(lastBefore).toMatchObject({ type: 'headed-for-large-place', visit: entry.visit });
    }
  });
});
