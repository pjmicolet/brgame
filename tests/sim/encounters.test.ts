import { describe, expect, it } from 'vitest';
import { playRun, type PlayedStep } from '../../scripts/player.ts';
import {
  CONFIG,
  createContestant,
  encounterChoices,
  encounterView,
  step,
  takeTurn,
  type Action,
  type Contestant,
  type ContestantId,
  type DraftState,
  type EncounterAction,
  type GameEvent,
  type GameState,
  type Mind,
  type Tie,
  type Traits,
} from '../../src/sim/index.ts';
import { updateContacts } from '../../src/sim/contacts.ts';
import { compassTo } from '../../src/sim/encounter-view.ts';
import { weighAnswering, weighTalking } from '../../src/sim/encounters.ts';
import { unite } from '../../src/sim/groups.ts';
import { createMind } from '../../src/sim/npc.ts';
import { meet } from '../../src/sim/social.ts';
import { accept, deepFreeze, FOOD, NO_PAST, patchContestant, playerOf, roundTrip, soloGame, WEAPON, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const HERE = { x: 40, y: 40 };
const ORDINARY: Traits = { loyal: 50, generous: 50, bold: 50, calm: 50, trusting: 50, honest: 50 };
type Changes = Partial<Omit<Contestant, 'mind'>> & { traits?: Partial<Traits>; mind?: Partial<Mind> };
type Npc = Contestant & { mind: Mind };

function person(id: ContestantId, { traits, mind, ...rest }: Changes = {}): Npc {
  const goal = { kind: 'truth', target: null } as const;
  const character = { traits: { ...ORDINARY, ...traits }, value: 'no-killing', goal, feelings: [] } as const;
  const base = { ...createContestant(id, HERE), ...WELL_FED, name: { given: `Given${id}`, family: `Family${id}` } };
  return {
    ...base,
    ...rest,
    mind: { ...createMind(character, NO_PAST, 0), lingerUntil: 0, hasScattered: true, ...mind },
  };
}

const solo = soloGame(1);
/** A meadow, with the player and others all in the same spot unless they say otherwise. */
function scene(people: Npc[], player: Partial<Contestant> = {}): DraftState {
  return {
    ...solo,
    rng: { ...solo.rng },
    time: 2 * HOUR,
    map: { ...solo.map, rows: solo.map.rows.map((row) => ','.repeat(row.length)) },
    sites: [],
    zones: { active: [], announced: [] },
    contestants: [{ ...createContestant(0, HERE), ...WELL_FED, ...player }, ...people],
    contacts: [],
    history: [],
    traces: {},
  };
}
const MANY = 300;
/** Will not talk to a stranger. */
const GUARDED: Changes = { traits: { trusting: 5, honest: 10 }, items: [FOOD], mind: { goal: { kind: 'survive', target: null } } };
const busy = (action: Action, startedAt = HOUR, endsAt = 9 * HOUR) => ({ activity: { action, startedAt, endsAt } });
const ASLEEP = busy({ type: 'sleep', hours: 8 });
/** Everyone else stays where they are for a long time. */
const STILL = busy({ type: 'rest' });
const typesOf = (events: readonly GameEvent[]) => events.map(({ type }) => type);
const stageOf = ({ encounter }: GameState) => encounter?.stage ?? null;

/** The first try, over different dice, in which the arrival of `id` goes a certain way. */
function arrive(start: DraftState, id: ContestantId, test: (state: DraftState, events: GameEvent[]) => boolean) {
  for (let i = 0; i < MANY; i++) {
    const state: DraftState = { ...roundTrip(start), rng: { a: i, b: i * 7919, c: 5, d: 1 } };
    const events = updateContacts(state, id);
    if (test(state, events)) return { state: deepFreeze(state) as GameState, events };
  }
  throw new Error('Never happens');
}
const noticed = (...ids: ContestantId[]) => (state: DraftState) =>
  state.contacts[0]?.noticedBy.join() === ids.join();

/** The first try in which an action leads to a certain kind of event. */
function until(start: GameState, action: EncounterAction, test: (state: GameState, events: GameEvent[]) => boolean) {
  for (let i = 0; i < MANY; i++) {
    const result = step({ ...start, rng: { a: i, b: i * 104729, c: 9, d: 1 } }, action);
    if (!result.ok) throw new Error(result.reason);
    if (test(result.state, result.events)) return result;
  }
  throw new Error('Never happens');
}

describe('noticing someone', () => {
  it('gives the player a choice at once, and nothing else is possible', () => {
    const { state, events } = arrive(scene([person(1, STILL)]), 0, noticed(0));
    expect(events).toMatchObject([{ type: 'contact' }, { type: 'encounter', otherId: 1, how: 'you-noticed' }]);
    expect(encounterChoices(state)).toEqual([
      { type: 'watch' }, { type: 'hide' }, { type: 'slip-away' }, { type: 'approach' },
    ]);
    for (const action of [{ type: 'rest' }, { type: 'move', direction: 'north' }] as const) {
      expect(step(state, action)).toEqual({ ok: false, state, reason: 'in-encounter' });
    }
    expect(step(state, { type: 'ask-name' })).toMatchObject({ reason: 'not-a-choice' });
    expect(step(state, { type: 'hide', extra: 1 } as unknown as Action)).toMatchObject({ reason: 'not-a-choice' });
    expect(step(state, { type: 'fly' } as unknown as Action)).toMatchObject({ reason: 'invalid-action' });
    expect(step(solo, { type: 'watch' })).toMatchObject({ ok: false, reason: 'no-encounter' });
    expect(encounterView(solo)).toBeNull();
    expect(encounterChoices(solo)).toEqual([]);
  });

  it('is a face-off if both notice', () => {
    const { state, events } = arrive(scene([person(1, STILL)]), 0, noticed(0, 1));
    expect(events.at(-1)).toMatchObject({ type: 'encounter', how: 'both-noticed' });
    expect(encounterChoices(state)).toEqual([{ type: 'talk' }, { type: 'flee' }]);
    // They stop what they were doing.
    expect(state.contestants[1]?.activity).toBeNull();
  });

  it('is only reported around the base', () => {
    const { baseRange } = CONFIG.encounters;
    const near = (steps: number) => {
      const start = scene([person(1, STILL)]);
      start.sites = [{ id: 0, kind: 'base', position: { x: HERE.x + steps, y: HERE.y }, items: [] }];
      return arrive(start, 0, noticed(0, 1));
    };
    expect(typesOf(near(baseRange).events)).toEqual(['contact']);
    expect(near(baseRange).state.encounter).toBeNull();
    expect(near(baseRange + 1).state.encounter).not.toBeNull();
  });

  it('interrupts a rest, a sleep or a search, but keeps what was gained so far', () => {
    const during = (action: Action, changes: Partial<Contestant> = {}) => {
      const activity = { action, startedAt: 2 * HOUR - 1800, endsAt: 2 * HOUR + 1800 };
      const start = scene([person(1, { traits: { trusting: 95 } })], { ...changes, activity });
      const { state, events } = arrive(start, 1, ({ encounter }) => encounter !== null);
      return { me: playerOf(state), event: events.find(({ type }) => type === 'interrupted') };
    };
    const rest = during({ type: 'rest' }, { health: 50, fatigue: 100 });
    const healed = Math.floor(CONFIG.rest.healing / 2);
    expect(rest.event).toMatchObject({ action: 'rest', healed });
    expect(rest.me).toMatchObject({ health: 50 + healed, fatigue: 100, activity: null });
    const search = during({ type: 'scan' }, { fatigue: 100 });
    expect(search.event).toMatchObject({ action: 'scan', healed: 0 });
    expect(search.me).toMatchObject({ fatigue: 1900, activity: null });
  });

  it('never happens to a sleeper, and those who want to talk let them sleep', () => {
    for (let i = 0; i < 50; i++) {
      const start = scene([person(1, { traits: { trusting: 95 } })], ASLEEP);
      start.rng = { a: i, b: 3, c: 4, d: 1 };
      const events = updateContacts(start, 1);
      expect(events).toEqual([]);
      expect(playerOf(start).activity).not.toBeNull();
    }
  });

  it('comes one at a time, and those who are still there wait their turn', () => {
    const { state } = arrive(scene([person(1, STILL), person(2, STILL)]), 0, ({ encounter, sightings }) => encounter?.stage === 'face-off' && sightings.length > 0);
    expect([state.encounter?.other, ...state.sightings]).toEqual([1, 2]);
    // The first one leaves rather than talk.
    const shy = patchContestant(state, 1, { mind: person(1, GUARDED).mind });
    const next = step(shy, { type: 'talk' });
    expect(next.ok && typesOf(next.events)).toEqual(['would-not-talk', 'encounter-over', 'encounter']);
    expect(next.state).toMatchObject({ encounter: { other: 2 }, sightings: [] });
    // But they are forgotten if the player goes.
    expect(accept(step(state, { type: 'flee' })).sightings).toEqual([]);
  });
});

describe('being noticed', () => {
  const come = (changes: Changes) => arrive(scene([person(1, changes)]), 1, noticed(1));

  it('is not told, unless they come over', () => {
    const wary = come({ traits: { trusting: 5 }, items: [FOOD] });
    expect(wary.events).toEqual([]);
    expect(wary.state.encounter).toBeNull();
    expect(wary.state.history).toMatchObject([{ who: 1, type: 'kept-away', with: [0] }]);
    const friendly = come({ traits: { trusting: 95 } });
    expect(friendly.events).toMatchObject([{ type: 'encounter', how: 'they-approached', asksForFood: false }]);
    expect(friendly.state.history).toMatchObject([{ who: 1, type: 'approached', with: [0] }]);
    expect(friendly.state.history[0]?.reasons.length).toBeGreaterThan(0);
  });

  it('brings the starving to the player to ask for food, whoever they are, and they will talk', () => {
    const { state, events } = come({ traits: { trusting: 5 }, nourishedUntil: 0 });
    expect(events).toMatchObject([{ how: 'they-approached', asksForFood: true }]);
    expect(stageOf(accept(step(state, { type: 'talk' })))).toBe('talk');
  });
});

describe('staying unseen', () => {
  const { state } = arrive(scene([person(1, STILL)]), 0, noticed(0));

  it('watching takes a few minutes and shows more, once', () => {
    expect(encounterView(state)).toMatchObject({ condition: null, weapon: null });
    const result = until(state, { type: 'watch' }, (_, events) => events.some(({ type }) => type === 'watched'));
    expect(result.state.time - state.time).toBe(CONFIG.encounters.watchMinutes * 60);
    expect(encounterView(result.state)).toMatchObject({ stage: 'spotted', condition: 'unhurt', weapon: 'none' });
    expect(encounterChoices(result.state)).not.toContainEqual({ type: 'watch' });
  });

  it.each(['watch', 'hide', 'slip-away'] as const)('can fail: %s', (type) => {
    const seen = until(state, { type }, (_, events) => events.some((e) => e.type === 'encounter'));
    expect(seen.ok && seen.events.at(-1)).toMatchObject({ type: 'encounter', how: 'they-noticed-you' });
    expect(stageOf(seen.state)).toBe('face-off');
  });

  it('never fails with someone asleep', () => {
    const { state } = arrive(scene([person(1, ASLEEP)]), 0, noticed(0));
    for (let i = 0; i < 100; i++) {
      const result = step({ ...state, rng: { a: i, b: 1, c: 1, d: 1 } }, { type: 'hide' });
      expect(result.ok && result.events.at(-1)).toMatchObject({ type: 'encounter-over', how: 'hidden' });
    }
  });

  it('hiding stays put, and slipping away gets the player out of the way', () => {
    const over = (how: string) => (_: GameState, events: GameEvent[]) =>
      events.some((e) => e.type === 'encounter-over' && e.how === how);
    const hidden = until(state, { type: 'hide' }, over('hidden')).state;
    expect(hidden.time - state.time).toBe(CONFIG.encounters.hideMinutes * 60);
    expect(playerOf(hidden).position).toEqual(HERE);
    const gone = until(state, { type: 'slip-away' }, over('slipped-away')).state;
    const { x, y } = playerOf(gone).position;
    expect(Math.abs(x - HERE.x) + Math.abs(y - HERE.y)).toBe(CONFIG.encounters.getAwaySteps);
    expect(gone.time - state.time).toBe((CONFIG.encounters.getAwaySteps * HOUR) / CONFIG.actions.walkTilesPerHour);
    expect(gone.encounter).toBeNull();
  });

  it('watching ends when they are gone', () => {
    const walking = busy({ type: 'move', direction: 'east' }, state.time - 60, state.time + 60);
    const leaving = patchContestant(state, 1, { ...walking, position: { x: HERE.x + 1, y: HERE.y } });
    const result = step(leaving, { type: 'watch' });
    expect(result.ok && result.events).toMatchObject([{ type: 'encounter-over', how: 'lost-sight' }]);
  });

  it('getting away never leads into a danger zone, even in a corner', () => {
    const quadrant = { x: 2, y: 2 };
    const zones = { active: [{ x: 1, y: 2 }, { x: 2, y: 1 }], announced: [{ x: 2, y: 3 }, { x: 3, y: 2 }] };
    const corner = { x: 32, y: 32 };
    const start = scene([person(1, { ...STILL, position: { x: 33, y: 32 } })], { position: corner });
    const { state } = arrive({ ...start, zones }, 0, noticed(0, 1));
    for (let i = 0; i < 30; i++) {
      const { x, y } = playerOf(accept(step({ ...state, rng: { a: i, b: 1, c: 1, d: 1 } }, { type: 'flee' }))).position;
      expect({ x: Math.floor(x / 16), y: Math.floor(y / 16) }).toEqual(quadrant);
    }
  });
});

describe('talking', () => {
  /** A conversation with someone who has just agreed to it. */
  function chat(changes: Changes, player: Partial<Contestant> = {}, setUp: (draft: DraftState) => void = () => {}) {
    const draft = scene([person(1, changes)], player);
    draft.encounter = { other: 1, stage: 'talk', isWatched: false, cameToTalk: false, asked: [] };
    setUp(draft);
    return deepFreeze(draft) as GameState;
  }
  const open = { traits: { trusting: 90, honest: 90 } };
  const told = (state: GameState, type: EncounterAction['type']) => {
    const result = step(state, { type } as EncounterAction);
    return { event: result.ok ? result.events[0] : null, state: result.state };
  };

  it('follows from character', () => {
    const me = createContestant(0, HERE);
    const score = (changes: Changes) => weighTalking(person(1, { items: [FOOD], ...changes }), me, 2 * HOUR).score;
    expect(score({ traits: { trusting: 95 } })).toBeGreaterThan(0);
    expect(score(GUARDED)).toBeLessThan(0);
    expect(score({ items: [] })).toBeGreaterThan(score({}));
    expect(score({ mind: { goal: { kind: 'company', target: null } } })).toBeGreaterThan(score({ mind: { goal: { kind: 'survive', target: null } } }));
    const honest = (honest: number) => weighAnswering(person(1, { traits: { honest } }), me, 'name', 2 * HOUR).score;
    expect(honest(90)).toBeGreaterThan(honest(10));
  });

  it('is refused by those who leave instead', () => {
    const { state } = arrive(scene([person(1, { ...GUARDED, ...STILL })]), 0, noticed(0, 1));
    const result = step(state, { type: 'talk' });
    expect(result.ok && result.events).toMatchObject([
      { type: 'would-not-talk' }, { type: 'encounter-over', how: 'they-left' },
    ]);
    expect(result.state.history.at(-1)).toMatchObject({ who: 1, type: 'refused-talk' });
    expect(result.state.contestants[1]?.activity?.action.type).toBe('flee');
  });

  it('gives a name only when they tell it, and it is remembered', () => {
    const quiet = told(chat(GUARDED), 'ask-name');
    expect(quiet.event).toMatchObject({ type: 'would-not-say', question: 'ask-name' });
    expect(encounterView(quiet.state)?.name).toBeNull();
    const { event, state } = told(chat(open), 'ask-name');
    expect(event).toMatchObject({ type: 'told-name', name: { given: 'Given1' } });
    expect(encounterView(state)?.name).toEqual({ given: 'Given1', family: 'Family1' });
    expect(encounterChoices(state)).not.toContainEqual({ type: 'ask-name' });
    const over = told(state, 'walk-away');
    expect(over.event).toMatchObject({ type: 'encounter-over', how: 'parted' });
    const again = { ...over.state, encounter: chat(open).encounter };
    expect(encounterView(again)).toMatchObject({ hasMet: true, name: { given: 'Given1' } });
  });

  it('tells what they have really seen, and only that', () => {
    const seen = (changes: Changes, setUp?: (draft: DraftState) => void) => {
      const { event, state } = told(chat(changes, {}, setUp), 'ask-seen');
      return { seen: event?.type === 'told-seen' ? event.seen : event?.type, state };
    };
    expect(seen(GUARDED).seen).toBe('would-not-say');
    expect(seen(open).seen).toEqual({ kind: 'nothing' });
    const at = { x: 50, y: 50 };
    const meeting = (noticedBy: number[], time = HOUR) => (draft: DraftState) => {
      draft.contestants.push(person(2, { age: 47, sex: 'male' }));
      draft.contacts.push({ between: [1, 2], noticedBy, position: at, time });
    };
    expect(seen(open, meeting([1])).seen).toEqual({ kind: 'person', sex: 'male', apparentAge: 50, position: at, time: HOUR });
    // They never knew about this one.
    expect(seen(open, meeting([2])).seen).toEqual({ kind: 'nothing' });

    const cache = { id: 0, kind: 'cache', position: at, items: [WEAPON] } as const;
    const knows = { ...open, discovered: [0] };
    const withCache = (draft: DraftState) => void (draft.sites = [cache]);
    expect(seen(knows, withCache).seen).toEqual({ kind: 'nothing' });
    const generous = { ...knows, traits: { ...open.traits, generous: 90 } };
    const shown = seen(generous, withCache);
    expect(shown.seen).toEqual({ kind: 'hidden-place', site: 0, siteKind: 'cache', position: at });
    expect(playerOf(shown.state).discovered).toEqual([0]);
  });

  it('can bring food or give it, and none is lost', () => {
    const food = (state: GameState) => state.contestants.map(({ items }) => items.length);
    const broke = told(chat({}), 'ask-food');
    expect(broke.event).toMatchObject({ type: 'no-food-given', why: 'has-none' });
    const mean = told(chat({ traits: { generous: 5 }, items: [FOOD, FOOD] }), 'ask-food');
    expect(mean.event).toMatchObject({ type: 'no-food-given', why: 'will-not-share' });
    expect(food(mean.state)).toEqual([0, 2]);
    const kind = told(chat({ traits: { generous: 95 }, items: [FOOD, FOOD, FOOD] }), 'ask-food');
    expect(kind.event).toMatchObject({ type: 'got-food' });
    expect(food(kind.state)).toEqual([1, 2]);
    expect(encounterChoices(kind.state)).not.toContainEqual({ type: 'ask-food' });
    expect(encounterChoices(chat({}))).not.toContainEqual({ type: 'give-food' });
    const gift = told(chat({}, { items: [FOOD] }), 'give-food');
    expect(food(gift.state)).toEqual([0, 1]);
    expect(gift.state.contestants[1]?.mind?.memories).toMatchObject([{ kind: 'gave-last-food', who: 0 }]);
  });
});

describe('what the player can make out', () => {
  it('is rough, and says who is with them only when in sight', () => {
    const others = [
      person(1, { ...STILL, age: 34, sex: 'male', health: 30, items: [FOOD, WEAPON], position: { x: 41, y: 40 } }),
      person(2, { ...STILL, age: 66, position: { x: 42, y: 40 } }),
      person(3, { ...STILL, position: { x: 60, y: 40 } }),
    ];
    const draft = scene(others);
    unite(draft, [1, 2, 3]);
    draft.encounter = { other: 1, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [] };
    expect(encounterView(draft)).toEqual({
      stage: 'face-off', otherId: 1, sex: 'male', apparentAge: 30, name: null, hasMet: false, condition: 'badly-hurt',
      weapon: 'bat', doing: 'facing-you', companions: [{ sex: 'female', apparentAge: 70 }], direction: 'east', distance: 1,
    });
  });

  it('includes where they are', () => {
    const at = (x: number, y: number) => compassTo(HERE, { x: HERE.x + x, y: HERE.y + y });
    expect([at(0, 0), at(0, -1), at(1, 0), at(-1, 1), at(5, -1)]).toEqual([null, 'north', 'east', 'south-west', 'east']);
  });
});

describe('a partner or relative of a companion', () => {
  const kin = (id: ContestantId, kind: Tie['kind'] = 'partner'): Changes => ({
    ties: [{ kind, with: id }],
    mind: { feelings: [{ toward: id, affection: 70, trust: 60, fear: 0 }] },
  });
  const hostile = { traits: { trusting: 5 }, items: [FOOD] };
  const meeting = (people: Npc[], party: ContestantId[], pair: [ContestantId, ContestantId], noticedBy: ContestantId[]) => {
    const draft = scene(people, { position: { x: 100, y: 100 } });
    unite(draft, party);
    meet(draft, pair, noticedBy);
    return draft;
  };
  const refusals = ({ history }: GameState) => history.filter(({ type }) => type === 'refused');

  it.each<[string, [ContestantId, ContestantId], ContestantId[]]>([
    ['comes to the one who minds', [1, 3], [3]],
    ['is seen by the one who minds', [1, 3], [1]],
    ['comes to their partner', [2, 3], [3]],
  ])('is not turned away by anyone else, whoever %s', (_, pair, noticedBy) => {
    const people = [person(1, hostile), person(2, kin(3)), person(3, kin(2))];
    const draft = meeting(people, [1, 2], pair, noticedBy);
    expect(draft.groups).toMatchObject([{ members: [1, 2, 3] }]);
    expect(refusals(draft)).toEqual([]);
    const joined = draft.history.find(({ who, type }) => who === 1 && type === 'joined');
    expect(joined?.reasons).toEqual([{ type: 'situation', situation: 'up-to-companion', about: 2 }]);
  });

  it('can still be turned away by that companion, and a mere friend by anyone', () => {
    const bitter: Changes = { ...hostile, ...kin(3), mind: { feelings: [{ toward: 3, affection: -90, trust: -90, fear: 60 }] } };
    const draft = meeting([person(1), person(2, bitter), person(3, kin(2))], [1, 2], [1, 3], [3]);
    expect(refusals(draft)).toMatchObject([{ who: 2, with: [3] }]);
    const friend = [person(1, hostile), person(2, kin(3, 'friend')), person(3, kin(2, 'friend'))];
    expect(refusals(meeting(friend, [1, 2], [1, 3], [3]))).toMatchObject([{ who: 1 }]);
  });

  it('wakes them, and gets them to leave a group that is full', () => {
    const asleep = [person(1, hostile), person(2, { ...kin(3), ...ASLEEP }), person(3, kin(2))];
    expect(meeting(asleep, [1, 2], [1, 3], [3]).groups).toMatchObject([{ members: [1, 2, 3] }]);
    const full = [person(1), person(2, kin(3)), person(3, kin(2)), person(4)];
    for (const noticedBy of [[2], [3]]) {
      const draft = meeting(full, [1, 2, 4], [2, 3], noticedBy);
      expect(draft.groups.map(({ members }) => members)).toEqual([[1, 4], [2, 3]]);
      expect(draft.history).toContainEqual(expect.objectContaining({ who: 2, type: 'parted', with: [1, 4] }));
    }
  });
});

describe('whole runs with a player who tries everything', () => {
  const runs = [1, 2, 3, 4, 5, 6, 7, 8].map((seed): PlayedStep[] => [...playRun(seed)]);

  it('never leave an encounter stuck, and offer a choice for everyone noticed', { timeout: 60_000 }, () => {
    let met = 0;
    for (const steps of runs) {
      let answers = 0;
      for (const { before, after, events } of steps) {
        answers = before.encounter && after.encounter?.other === before.encounter.other ? answers + 1 : 0;
        // Giving away food, one at a time, is what can take longest.
        expect(answers).toBeLessThan(40);
        expect(encounterChoices(after).length > 0).toBe(after.encounter !== null);
        expect(encounterView(after) !== null).toBe(after.encounter !== null);
        const base = after.sites.find(({ kind }) => kind === 'base')?.position ?? HERE;
        const { x, y } = playerOf(after).position;
        const isAtBase = Math.abs(x - base.x) + Math.abs(y - base.y) <= CONFIG.encounters.baseRange;
        for (const event of events) {
          if (event.type !== 'contact' || isAtBase || after.outcome) continue;
          const isMet = events.some((e) => e.type === 'encounter' && e.otherId === event.otherId);
          expect(isMet || after.sightings.includes(event.otherId) || playerOf(after).activity === null).toBe(true);
          if (isMet) met++;
        }
      }
      expect(steps.at(-1)?.after.outcome).not.toBeNull();
    }
    expect(met).toBeGreaterThan(20);
  });

  it('go the same way again, and through JSON', { timeout: 60_000 }, () => {
    const [steps] = runs as [PlayedStep[]];
    let state = roundTrip((steps[0] as PlayedStep).before);
    for (const { action } of steps) state = roundTrip(accept(step(state, action)));
    expect(state).toStrictEqual(steps.at(-1)?.after);
  });

  it('never give away a name before it was told', () => {
    for (const steps of runs) {
      const named = new Set<number>();
      for (const { after, events } of steps) {
        for (const event of events) if (event.type === 'told-name') named.add(event.otherId);
        const view = encounterView(after);
        if (view) expect(view.name !== null).toBe(named.has(view.otherId));
      }
    }
  });

  it('refuse encounter actions of anyone but the player', () => {
    const state = (runs[0]?.[0] as PlayedStep).before;
    const npc = { ...state, contestants: state.contestants.map((c) => (c.id === 0 ? { ...c, ...STILL } : { ...c, activity: null })) };
    const id = npc.contestants.find((c) => c.id > 0 && c.departsAt <= npc.time)?.id;
    if (id !== undefined) expect(takeTurn(npc, id, { type: 'hide' })).toMatchObject({ reason: 'no-encounter' });
  });
});
