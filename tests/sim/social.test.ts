import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as sim from '../../src/sim/index.ts';
import { effectOf, memoriesOf } from '../../src/sim/memories.ts';
import {
  CONFIG,
  createContestant,
  takeTurn,
  TERRAIN_CODES,
  type Contestant,
  type ContestantId,
  type DraftState,
  type GameState,
  type Goal,
  type MemoryKind,
  type Mind,
  type Tie,
  type Traits,
  type Position,
} from '../../src/sim/index.ts';
import { newTalk } from '../../src/sim/conversation.ts';
import { addExperience } from '../../src/sim/experiences.ts';
import { feelingToward } from '../../src/sim/feelings.ts';
import { tilesWhere, toPosition } from '../../src/sim/grid.ts';
import { companionsOf, separate, unite } from '../../src/sim/groups.ts';
import { createMind, decide, viewOf } from '../../src/sim/npc.ts';
import { createRng } from '../../src/sim/rng.ts';
import { playNpcs } from '../../src/sim/step.ts';
import { considerOthers } from '../../src/sim/social/considering.ts';
import { weighSharing } from '../../src/sim/social/food.ts';
import { weighJoining } from '../../src/sim/social/joining.ts';
import { wayToLeave, weighStaying } from '../../src/sim/social/leaving.ts';
import { meet } from '../../src/sim/social/meeting.ts';
import { personality } from './people.ts';
import { accept, FOOD, lived, NO_PAST, patchContestant, roundTrip, soloGame, WELL_FED } from './helpers.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const NOTHING: Goal = { kind: 'truth', target: null };

type Changes = Partial<Omit<Contestant, 'mind'>> & {
  traits?: Partial<Traits>;
  mind?: Partial<Mind>;
};
type Npc = Contestant & { mind: Mind };

function person(id: ContestantId, { traits, mind, ...rest }: Changes = {}): Npc {
  const character = { ...personality(mind, traits), goal: NOTHING };
  return {
    ...createContestant(id, { x: 40, y: 40 }),
    ...WELL_FED,
    ...rest,
    mind: { ...createMind(character, NO_PAST, 0), lingerUntil: 0, hasScattered: true, ...mind },
  };
}

const solo = soloGame(1);
/** An empty meadow. The player, 0, is far away. */
function scene(people: Npc[], time = 2 * HOUR): DraftState {
  const player = { ...createContestant(0, { x: 100, y: 100 }), ...WELL_FED };
  return {
    ...solo,
    rng: { ...solo.rng },
    time,
    map: { ...solo.map, rows: solo.map.rows.map((row) => ','.repeat(row.length)) },
    sites: [],
    zones: { active: [], announced: [] },
    contestants: [player, ...people],
    contacts: [],
    fights: [],
    meetings: [],
    history: [],
    traces: {},
  };
}
/** The same, with everyone but the player in a group. */
function together(people: Npc[], time?: number): DraftState {
  const draft = scene(people, time);
  unite(draft, people.map(({ id }) => id));
  return draft;
}
const liking = (toward: ContestantId, affection: number, trust = affection, fear = 0) =>
  ({ feelings: [{ toward, affection, trust, fear }] });
const typesOf = ({ history }: GameState) => history.map(({ who, type }) => `${who} ${type}`);
const mindOf = (state: GameState, id: ContestantId) => state.contestants[id]?.mind as Mind;
const foodOf = (state: GameState, id: ContestantId) =>
  state.contestants[id]?.items.filter(({ kind }) => kind === 'food').length;
const asleep = { activity: { action: { type: 'sleep', hours: 8 }, startedAt: 0, endsAt: DAY } } as const;
const LATE = 5 * DAY + HOUR;

describe('memories and feelings', () => {
  const mind = person(1).mind;

  it('come on top of the first impression, and fade at their own rate', () => {
    const impressed = { ...mind, ...liking(2, 10) };
    const { 'shared-food': kind } = CONFIG.experiences.kinds;
    const fed = addExperience(impressed, { kind: 'shared-food', who: 2, time: HOUR });
    expect(feelingToward(fed, 2, HOUR).affection).toBeCloseTo(10 + kind.affection);
    const later = HOUR + kind.halfLifeHours * HOUR;
    expect(feelingToward(fed, 2, later).affection).toBeCloseTo(10 + kind.affection / 2);
    expect(feelingToward(fed, 3, HOUR)).toEqual({ affection: 0, trust: 0, fear: 0 });
    const left = (kind: MemoryKind) =>
      effectOf({ kind, who: 2, time: 0, count: 1 }, 3 * DAY).trust / effectOf({ kind, who: 2, time: 0, count: 1 }, 0).trust;
    expect(left('stole-food')).toBeGreaterThan(left('argued'));
  });

  it('stay within bounds, however much happens', () => {
    let busy = mind;
    for (let i = 0; i < 100; i++) busy = addExperience(busy, { kind: 'stole-food', who: 2, time: i });
    expect(memoriesOf(busy)).toEqual([
      { kind: 'stole-food', who: 2, time: 99, count: CONFIG.experiences.mostTimes },
    ]);
    expect(feelingToward(busy, 2, 99)).toMatchObject({ affection: -100, trust: -100 });
    busy = addExperience(busy, { kind: 'death', who: 3, time: 100 });
    for (let who = 4; who < 40; who++) busy = addExperience(busy, { kind: 'argued', who: who, time: 100 + who });
    expect(memoriesOf(busy)).toHaveLength(CONFIG.experiences.most);
    // What matters most is what stays.
    expect(memoriesOf(busy).map(({ kind }) => kind)).toEqual(expect.arrayContaining(['stole-food', 'death']));
  });
});

describe('one difference between two people', () => {
  const other = person(2);
  /** The score when only the changes differ from an ordinary person. */
  const staying = (changes: Changes, time = LATE, others = [other]) =>
    weighStaying(person(1, changes), others, time).score;
  const joining = (changes: Changes, time = 2 * HOUR) =>
    weighJoining(person(1, { items: [FOOD], ...changes }), [other], time).score;
  const sharing = (changes: Changes) =>
    weighSharing(person(1, { items: [FOOD, FOOD], ...changes }), other, 2 * HOUR).score;
  const goal = (kind: Goal['kind'], target: ContestantId | null = null) => ({ mind: { goal: { kind, target } } });

  it('decides who stays', () => {
    expect(staying({ traits: { determinism: 75, temptation: 0 } })).toBeGreaterThan(staying({ traits: { determinism: 25, temptation: 100 } }));
    expect(staying({ traits: { aggression: 35, determinism: 90 } })).toBeGreaterThan(staying({ traits: { aggression: 65, determinism: 10 } }));
    expect(staying({ traits: { aggression: 15, determinism: 35 } })).toBeGreaterThan(staying({ traits: {  } }));
    expect(staying({ mind: { base: 'pacifist' } })).toBeGreaterThan(staying({ mind: { value: 'own-life' } }));
    expect(staying(goal('company'))).toBeGreaterThan(staying(goal('survive')));
    expect(staying(goal('protect', 2))).toBeGreaterThan(staying(goal('protect', 9)));
    expect(staying(goal('score', 9))).toBeGreaterThan(staying(goal('score', 2)));
    expect(staying({ mind: liking(2, 60) })).toBeGreaterThan(staying({ mind: liking(2, -20) }));
    expect(staying({}, DAY)).toBeGreaterThan(staying({}, LATE));
  });

  it('decides who minds a companion who is hurt or hungry, a death or a clash', () => {
    const hurt = [person(2, { health: 40 })];
    const cost = (changes: Changes) => staying(changes, LATE) - staying(changes, LATE, hurt);
    expect(cost({ traits: { empathy: 0, aggression: 40, temptation: 15 } })).toBeGreaterThan(cost({ traits: { empathy: 100, aggression: 60, temptation: 85 } }));
    expect(cost({ traits: { empathy: 100, aggression: 60, temptation: 85 } })).toBeGreaterThan(0);
    expect(cost(goal('protect', 2))).toBe(0);
    expect(staying({ nourishedUntil: LATE })).toBe(staying({}) + CONFIG.social.stay.hungry);
    const grieving = (empathy: number) =>
      staying({ traits: { empathy }, mind: { ...liking(7, 60), experiences: [lived('death', LATE, 7)] } });
    expect(grieving(90)).toBeGreaterThan(staying({ traits: { empathy: 95, aggression: 35, temptation: 100 } }));
    expect(grieving(10)).toBeLessThan(staying({ traits: { empathy: 5, aggression: 65, temptation: 0 } }));
    // The death of someone they did not care about changes nothing.
    const experiences = [lived('death', LATE, 7)];
    expect(staying({ traits: { empathy: 95, aggression: 35, temptation: 100 }, mind: { experiences } })).toBe(staying({ traits: { empathy: 95, aggression: 35, temptation: 100 } }));
    expect(staying({ mind: { clash: 'wanted-to-look' } })).toBeLessThan(staying({}));
  });

  it('decides who joins a stranger', () => {
    expect(joining({ traits: { empathy: 95, aggression: 35, temptation: 100 } })).toBeGreaterThan(0);
    expect(joining({ traits: { empathy: 5, aggression: 65, temptation: 0 } })).toBeLessThan(0);
    expect(joining(goal('company'))).toBeGreaterThan(0);
    expect(joining(goal('survive'))).toBeLessThan(0);
    const tied = (kind: Tie['kind']) => ({ ties: [{ kind, with: 2 }] });
    expect(joining(tied('coworker'))).toBeGreaterThan(joining({}));
    expect(joining(tied('ex'))).toBeLessThan(joining(tied('coworker')));
    expect(joining({ items: [] })).toBeGreaterThan(joining({}));
    expect(joining({}, LATE)).toBeLessThan(joining({}));
    const without = (outlook: Mind['outlook']) => joining({ mind: { outlook } });
    expect(without('seek-company')).toBeGreaterThan(without('steady'));
    expect(without('give-up')).toBeLessThan(without('steady'));
  });

  it('decides who shares food', () => {
    expect(sharing({ traits: { empathy: 100, aggression: 60, temptation: 85 } })).toBeGreaterThan(0);
    expect(sharing({ traits: { empathy: 0, aggression: 40, temptation: 15 } })).toBeLessThan(0);
    expect(sharing({ mind: { value: 'fairness' } })).toBeGreaterThan(sharing({ mind: { value: 'own-life' } }));
    expect(sharing(goal('protect', 2))).toBeGreaterThan(sharing(goal('survive')));
    expect(sharing({ items: [FOOD] })).toBeLessThan(sharing({}));
  });

  it('decides how someone leaves', () => {
    const way = (changes: Changes) => wayToLeave(person(1, changes), [other], LATE).type;
    const crook = { empathy: 25, temptation: 70 };
    expect(way({ traits: { empathy: 40, temptation: 0 } })).toBe('parted');
    expect(way({ traits: { empathy: 85, temptation: 100 } })).toBe('slipped-away');
    expect(way({ traits: { empathy: 40, temptation: 0 }, mind: liking(2, 0, 0, 60) })).toBe('slipped-away');
    expect(way({ traits: crook })).toBe('stole-food');
    expect(way({ traits: crook, mind: { value: 'fairness' } })).toBe('slipped-away');
    expect(way({ traits: crook, mind: liking(2, 70) })).toBe('slipped-away');
  });

  it('is given as the reason, and only on the side that won', () => {
    const loyal = weighStaying(person(1, { traits: { determinism: 85, temptation: 0 } }), [other], DAY);
    expect(loyal.isYes).toBe(true);
    expect(loyal.reasons[0]).toEqual({ type: 'trait', trait: 'temptation', isHigh: false });
    const selfish = weighStaying(person(1, { traits: { temptation: 100 } }), [other], LATE);
    expect(selfish.isYes).toBe(false);
    expect(selfish.reasons).toContainEqual({ type: 'situation', situation: 'days-running-out', about: null });
    expect(selfish.reasons).toContainEqual({ type: 'trait', trait: 'temptation', isHigh: true });
    expect(selfish.reasons.length).toBeLessThanOrEqual(CONFIG.social.reasons);
  });

  it('is given once, even if two rules of a decision read it', () => {
    const { reasons } = weighJoining(person(1, { traits: { aggression: 0 } }), [other], DAY);
    expect(reasons.filter(({ type }) => type === 'trait')).toEqual([{ type: 'trait', trait: 'aggression', isHigh: false }]);
  });
});

describe('meeting', () => {
  const friendly = { traits: { empathy: 95, aggression: 35, temptation: 100 } };
  const friends = (id: ContestantId): Changes => ({
    ties: [{ kind: 'friend', with: id } as Tie],
    mind: liking(id, 60),
  });

  it('leads to a group if both want it, and each says why', () => {
    const draft = scene([person(1, friendly), person(2, friendly)]);
    meet(draft, [1, 2], [1]);
    expect(draft.groups).toMatchObject([{ members: [1, 2] }]);
    expect(typesOf(draft).sort()).toEqual(['1 joined', '2 joined']);
    expect(draft.history.every(({ reasons }) => reasons.length > 0)).toBe(true);
    // Both have a first impression of the other, though only one had noticed.
    for (const id of [1, 2]) expect(mindOf(draft, id).feelings).toMatchObject([{ toward: 3 - id }]);
  });

  it('comes to nothing if the other declines, and that is remembered', () => {
    const draft = scene([person(1, friendly), person(2, { traits: { empathy: 0, aggression: 70, temptation: 0 }, items: [FOOD] })]);
    meet(draft, [1, 2], [1, 2]);
    expect(draft.groups).toEqual([]);
    expect(typesOf(draft)).toEqual(['2 refused']);
    expect(memoriesOf(mindOf(draft, 1))).toMatchObject([{ kind: 'turned-away', who: 2 }]);
    // Nor do they or a companion of theirs ask again right away.
    draft.contestants.push(person(3, friendly));
    unite(draft, [1, 3]);
    meet(draft, [1, 2], [1]);
    meet(draft, [2, 3], [3]);
    expect(typesOf(draft)).toEqual(['2 refused']);
  });

  it('is avoided by those who do not want it, noted once for each main reason', () => {
    const shy = { traits: { empathy: 0, aggression: 70, temptation: 0 }, items: [FOOD] };
    const draft = scene([person(1, shy), person(2, shy), person(3, shy)]);
    meet(draft, [1, 2], [1]);
    meet(draft, [1, 3], [1]);
    expect(typesOf(draft)).toEqual(['1 kept-away']);
  });

  it('is no fight between people who became companions a moment ago', () => {
    const killer = { traits: { empathy: 0, aggression: 90, determinism: 75, temptation: 100 }, mind: { value: 'own-life' as const, goal: { kind: 'score' as const, target: 2 } } };
    const start = () => scene([person(1, killer), person(2, { health: 20 })]);
    const enemies = start();
    meet(enemies, [1, 2], [1]);
    expect(typesOf(enemies)).toContain('1 attacked');
    const companions = start();
    unite(companions, [1, 2]);
    meet(companions, [1, 2], [1]);
    expect(typesOf(companions)).not.toContain('1 attacked');
  });

  it('wakes a friend but not a stranger', () => {
    const strangers = scene([person(1, friendly), person(2, { ...friendly, ...asleep })]);
    meet(strangers, [1, 2], [1]);
    expect(strangers.groups).toEqual([]);
    expect(strangers.contestants[2]?.activity).not.toBeNull();
    const pair = scene([person(1, friends(2)), person(2, { ...friends(1), ...asleep })]);
    meet(pair, [1, 2], [1]);
    expect(pair.groups).toHaveLength(1);
    expect(pair.contestants[2]?.activity).toBeNull();
  });

  it('never makes a group too large, except that some leave theirs for the one they came for', () => {
    const [a, b, c] = [person(1, friendly), person(2, friendly), person(3, friendly)];
    const draft = together([a, b, c]);
    draft.contestants.push(person(4, friendly));
    meet(draft, [1, 4], [1, 4]);
    expect(draft.groups).toMatchObject([{ members: [1, 2, 3] }]);

    const devoted = person(1, { mind: { ...liking(4, 80), goal: { kind: 'protect', target: 4 } } });
    const torn = together([devoted, b, c]);
    torn.contestants.push(person(4, friendly));
    meet(torn, [1, 4], [1]);
    expect(torn.groups.map(({ members }) => members)).toEqual([[2, 3], [1, 4]]);
    expect(typesOf(torn)).toEqual(expect.arrayContaining(['1 parted', '1 joined', '4 joined']));
  });

  it('does not join people whom a companion has brought together a moment ago', () => {
    const [devoted, other] = [1, 2].map((id) => person(id, { mind: { ...liking(3 - id, 80), goal: { kind: 'protect', target: 3 - id } } })) as [Npc, Npc];
    const draft = together([devoted, other]);
    meet(draft, [1, 2], [1, 2]);
    expect(draft.groups).toMatchObject([{ members: [1, 2] }]);
    expect(draft.history).toEqual([]);
  });

  it('with the player only leaves an impression, which nothing shows', () => {
    const draft = scene([person(1, friendly)]);
    meet(draft, [0, 1], [0, 1]);
    expect(mindOf(draft, 1).feelings).toMatchObject([{ toward: 0 }]);
    expect(draft.groups).toEqual([]);
    expect(draft.history).toEqual([]);
  });
});

describe('living together', () => {
  const hungry = { nourishedUntil: 3 * HOUR };

  it('food is shared or not according to who has it, and none is lost', () => {
    const ask = (giver: Changes) => {
      const draft = together([person(1, hungry), person(2, giver)]);
      considerOthers(draft, 1);
      return draft;
    };
    const generous = { traits: { empathy: 100, aggression: 60, temptation: 70 } };
    const shared = ask({ ...generous, items: [FOOD, FOOD] });
    expect(typesOf(shared)).toContain('2 shared-food');
    expect([foodOf(shared, 1), foodOf(shared, 2)]).toEqual([1, 1]);
    expect(memoriesOf(mindOf(shared, 1))).toMatchObject([{ kind: 'shared-food', who: 2 }]);

    const last = ask({ ...generous, items: [FOOD] });
    expect(typesOf(last)).toContain('2 gave-last-food');
    expect([foodOf(last, 1), foodOf(last, 2)]).toEqual([1, 0]);

    const refused = ask({ traits: { empathy: 0, aggression: 40, temptation: 30 }, items: [FOOD] });
    expect(typesOf(refused)).toContain('2 refused-food');
    expect([foodOf(refused, 1), foodOf(refused, 2)]).toEqual([0, 1]);
    // They do not ask again right away.
    refused.history = [];
    considerOthers(refused, 1);
    expect(typesOf(refused)).not.toContain('2 refused-food');
  });

  it('is weighed again once on a new day, not at every turn', () => {
    const draft = together([person(1), person(2)], DAY + HOUR);
    considerOthers(draft, 1);
    considerOthers(draft, 1);
    expect(typesOf(draft)).toEqual(['1 stayed']);
    expect(memoriesOf(mindOf(draft, 1))).toMatchObject([{ kind: 'stood-by', who: 2, count: 1 }]);
    draft.time += DAY;
    considerOthers(draft, 1);
    expect(typesOf(draft)).toHaveLength(2);
  });

  const unhappy = { traits: { determinism: 0, temptation: 90 }, mind: { value: 'own-life' } } as const;
  const crook = { ...unhappy, traits: { empathy: 5, determinism: 0, temptation: 100 } };

  it('ends openly with the honest', () => {
    const draft = together([person(1, { ...unhappy, traits: { empathy: 50, aggression: 100, determinism: 0, temptation: 50 } }), person(2)], LATE);
    considerOthers(draft, 1);
    expect(typesOf(draft)).toEqual(['1 parted']);
    expect(draft.groups).toEqual([]);
    expect(memoriesOf(mindOf(draft, 2))).toMatchObject([{ kind: 'parted', who: 1 }]);
    expect(draft.meetings).toMatchObject([{ between: [1, 2], aware: [1, 2] }]);
  });

  it('ends behind the back of a sleeper with others, who may be robbed', () => {
    const items = [FOOD, FOOD];
    const draft = together([person(1, crook), person(2, { items })], LATE);
    considerOthers(draft, 1);
    expect(typesOf(draft)).toEqual(['1 planned-to-leave']);
    considerOthers(draft, 1);
    expect(draft.groups).toHaveLength(1);

    draft.contestants[2] = { ...(draft.contestants[2] as Contestant), ...asleep };
    considerOthers(draft, 1);
    expect(typesOf(draft)).toEqual(['1 planned-to-leave', '1 stole-food', '1 gained-modifier', '2 gained-modifier']);
    expect(draft.history[1]?.reasons).toEqual(draft.history[0]?.reasons);
    expect([foodOf(draft, 1), foodOf(draft, 2)]).toEqual([2, 0]);
    expect(draft.groups).toEqual([]);
    expect(memoriesOf(mindOf(draft, 2))).toMatchObject([{ kind: 'stole-food', who: 1 }]);
    expect(draft.meetings).toMatchObject([{ aware: [1] }]);
  });

  it('goes on after a plan to leave if they think better of it', () => {
    const draft = together([person(1, crook), person(2)], LATE);
    considerOthers(draft, 1);
    expect(mindOf(draft, 1).plan).not.toBeNull();
    const { mind, ...rest } = draft.contestants[1] as Npc;
    draft.contestants[1] = { ...rest, mind: { ...mind, traits: { ...mind.traits, determinism: 85, temptation: 0 }, goal: { kind: 'protect', target: 2 } } };
    draft.time = LATE + DAY;
    considerOthers(draft, 1);
    expect(mindOf(draft, 1).plan).toBeNull();
    expect(typesOf(draft).at(-1)).toBe('1 stayed');
  });

  it('ends with a death, which takes away the goal of whoever lived for them', () => {
    const start = together([
      person(1, { mind: { ...liking(2, 80), goal: { kind: 'protect', target: 2 } } }),
      person(2, { health: 1, nourishedUntil: HOUR, activity: null }),
    ]);
    const rest = { type: 'rest' } as const;
    let state: GameState = accept(takeTurn({ ...start, meetings: [] }, 0, { type: 'sleep', hours: 5 }));
    state = accept(takeTurn(state, 1, rest));
    state = accept(takeTurn(state, 2, rest));
    expect(state.contestants[2]?.death?.cause).toBe('hunger');
    expect(state.groups).toEqual([]);
    expect(typesOf(state)).toEqual(['1 gained-modifier', '2 died']);
    const draft = { ...start, ...state } as DraftState;
    considerOthers(draft, 1);
    expect(mindOf(draft, 1).goal.kind).not.toBe('protect');
    expect(draft.history.at(-1)).toMatchObject({
      type: 'changed-goal',
      with: [2],
      reasons: [{ type: 'memory', memory: 'death', of: 2 }],
    });
  });

  it('ends when they lose sight of each other for good', () => {
    const far = { x: 40 + CONFIG.social.sight + 1, y: 40 };
    const draft = together([person(1), person(2, { position: far })]);
    considerOthers(draft, 1);
    expect(typesOf(draft)).toEqual(['1 lost']);
    expect(draft.groups).toEqual([]);
  });

  it('gets everyone out of a closing area together', () => {
    // On the edge between two areas, with the nearest way out different for each.
    const items = [FOOD, FOOD, FOOD, FOOD, FOOD];
    const people = [
      person(1, { position: { x: 40, y: 34 }, items, traits: { aggression: 85, determinism: 65 } }),
      person(2, { position: { x: 40, y: 45 }, items }),
    ];
    const start = together(people, 5 * HOUR);
    const zones = { active: [], announced: [sim.quadrantAt({ x: 40, y: 40 })] };
    const contestants = start.contestants.map((c) => (c.id === 0 ? { ...c, ...asleep, nourishedUntil: DAY * 8 } : c));
    const { state } = playNpcs({ ...start, zones, contestants });
    const [, a, b] = state.contestants as [Contestant, Contestant, Contestant];
    expect(state.time).toBe(DAY);
    expect(state.groups).toHaveLength(1);
    expect([a.death, b.death]).toEqual([null, null]);
  });

  it('is led by the most aggressive, and by the next when they go', () => {
    const draft = together([person(1), person(2, { traits: { aggression: 85, determinism: 65 } }), person(3, { traits: { aggression: 70 } })]);
    expect(draft.groups[0]?.leader).toBe(2);
    separate(draft, 2);
    expect(draft.groups).toEqual([{ members: [1, 3], leader: 3 }]);
    expect(companionsOf(draft, 1).map(({ id }) => id)).toEqual([3]);
  });
});

describe('looking for food together', () => {
  const FOREST = TERRAIN_CODES.forest;
  const hungry = { nourishedUntil: 0, items: [] };
  const spots = (y: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ position: { x: 10 + 5 * i, y }, range: 3 }));
  const { spotsRemembered } = CONFIG.npc;

  /** The most aggressive, 1, leads 2. Everything is forest, unless told otherwise. */
  function pair(leader: Changes, follower: Changes, announced: GameState['zones']['announced'] = [], time = 10 * HOUR) {
    const people = [person(1, { traits: { aggression: 60 }, ...leader }), person(2, follower)];
    const state = scene(people, time);
    state.map = { ...state.map, rows: state.map.rows.map((row) => FOREST.repeat(row.length)) };
    state.zones = { active: [], announced };
    unite(state, [1, 2]);
    return state;
  }
  const choose = (state: GameState, id: ContestantId) =>
    decide(viewOf(state, id), (state.contestants[id] as Npc).mind, createRng(1, 0));

  it('companions remember as many finished spots for each of them as someone alone', () => {
    const mine = spots(20, spotsRemembered);
    const theirs = spots(70, spotsRemembered);
    const state = pair({ mind: { foraged: mine } }, { mind: { foraged: theirs } });
    considerOthers(state, 1);
    expect((state.contestants[1] as Npc).mind.foraged).toEqual([...theirs, ...mine]);

    const searched = { found: [FOOD], pickedClean: false };
    const after = (company: boolean, foraged: Mind['foraged']) => {
      const start = pair({ mind: { foraged, searched } }, {});
      if (!company) separate(start, 1);
      return choose(start, 1).mind.foraged.length;
    };
    expect(after(true, [...theirs, ...mine])).toBe(2 * spotsRemembered);
    expect(after(true, mine)).toBe(spotsRemembered + 1);
    expect(after(false, mine)).toBe(spotsRemembered);
  });

  // From north to south.
  const strip = Array.from({ length: CONFIG.map.quadrants }, (_, y) => ({ x: 2, y }));

  it('companions rejoin each other in an area that closes at dawn, while there is time to leave', () => {
    const follow = (hoursLeft: number) => {
      const bag = { items: [FOOD] };
      const leader = { ...bag, position: { x: 33, y: 40 } };
      const state = pair(leader, { ...bag, position: { x: 31, y: 40 } }, strip, DAY - hoursLeft * HOUR);
      state.map = { ...state.map, rows: state.map.rows.map((row) => ','.repeat(row.length)) };
      return choose(state, 2).action;
    };
    const { ownWayOutHours } = CONFIG.npc;
    expect(follow(ownWayOutHours + 1)).toEqual({ type: 'move', direction: 'east' });
    expect(follow(ownWayOutHours)).toEqual({ type: 'rest' });
  });

  it('nobody with an empty bag sits waiting for someone who cannot reach them', () => {
    // One of them is on either side of an area that closes too soon to cross. The only places to
    // search are further apart still.
    const choices = (supplies: Changes) => {
      const state = pair(
        { position: { x: 31, y: 40 }, ...supplies },
        { position: { x: 50, y: 40 }, ...supplies },
        strip,
        DAY - 5 * HOUR,
      );
      const row = Array.from({ length: state.map.width }, (_, x) => (x < 22 || x > 60 ? FOREST : ',')).join('');
      state.map = { ...state.map, rows: state.map.rows.map(() => row) };
      return [choose(state, 1).action, choose(state, 2).action];
    };
    expect(choices(hungry)).toEqual([
      { type: 'move', direction: 'west' },
      { type: 'move', direction: 'east' },
    ]);
    expect(choices({ items: [FOOD] })).toEqual([{ type: 'rest' }, { type: 'rest' }]);
  });

  it('a hungry leader searches while waiting, without getting further away', () => {
    const state = pair({ position: { x: 40, y: 40 }, ...hungry }, { position: { x: 59, y: 40 }, ...hungry });
    expect(choose(state, 1).action.type).toBe('enter');
    // The only ground left to search is on the far side of the leader, or between the two.
    const only = (x: number) => {
      const rows = state.map.rows.map((row, y) =>
        [...row].map((_, i) => (y === 40 && i === x ? FOREST : ',')).join(''));
      return { ...state, map: { ...state.map, rows } };
    };
    expect(choose(only(44), 1).action).toEqual({ type: 'move', direction: 'east' });
    expect(choose(only(36), 1).action.type).toBe('rest');
  });
});

describe('a run with a player who only rests', () => {
  it('keeps groups in order at every moment, and is the same through JSON', () => {
    let state = sim.createGame(21);
    let copy = roundTrip(state);
    const isOrderly = ({ groups, contestants, meetings }: GameState) => {
      const members = groups.flatMap((group) => group.members);
      return (
        new Set(members).size === members.length &&
        members.every((id) => (contestants[id]?.health ?? 0) > 0 && id !== 0) &&
        groups.every((g) => g.members.length > 1 && g.members.length <= CONFIG.social.maxGroup && g.members.includes(g.leader)) &&
        meetings.every(({ between: [a, b] }) => !groups.some((g) => g.members.includes(a) && g.members.includes(b)))
      );
    };
    for (let i = 0; i < 60 && state.outcome === null; i++) {
      const action = { type: 'rest' } as const;
      state = accept(sim.step(state, action));
      copy = roundTrip(accept(sim.step(copy, action)));
      expect(isOrderly(state)).toBe(true);
    }
    expect(copy).toStrictEqual(state);
    expect(state.history.length).toBeGreaterThan(20);
  });
});

describe('what goals change by themselves', () => {
  const alone = (goal: Goal, items = [FOOD, FOOD, FOOD, FOOD, FOOD, FOOD, FOOD]) => {
    const start = scene([person(1, { items, mind: { goal } })], HOUR);
    // The player sleeps through it, and there is nothing for miles.
    const state = { ...start, contestants: start.contestants.map((c) => (c.id === 0 ? { ...c, ...asleep } : c)) };
    return playNpcs(state).events.filter((e) => 'contestantId' in e && e.contestantId === 1);
  };
  const steps = (events: ReturnType<typeof alone>) => events.filter(({ type }) => type === 'moved').length;

  it('hiding keeps someone in place, and looking for someone does not', () => {
    const hiding = steps(alone({ kind: 'refuse', target: null }));
    const looking = steps(alone({ kind: 'protect', target: 0 }));
    expect(hiding).toBe(0);
    expect(looking).toBeGreaterThan(30);
  });

  it('those set on surviving gather more food first', () => {
    const searches = (kind: Goal['kind']) =>
      alone({ kind, target: null }, [FOOD, FOOD, FOOD, FOOD]).filter(({ type }) => type === 'inspected').length;
    expect(searches('survive')).toBeGreaterThan(searches('company'));
  });
});

describe('what the UI can see', () => {
  const HIDDEN = [
    'mind', 'ties', 'traits', 'value', 'goal', 'feelings', 'memories', 'plan', 'groups', 'history',
    'reasons', 'past', 'outlook', 'deed', 'contacts', 'meetings', 'aware', 'noticedBy', 'affection', 'trust', 'fear',
    'revenge', 'inquiries', 'warnings', 'accusations', 'rumours', 'seenDead', 'killings',
  ];
  function hiddenKeys(value: unknown): string[] {
    if (typeof value !== 'object' || value === null) return [];
    return Object.entries(value).flatMap(([key, inner]) => [
      ...(HIDDEN.includes(key) && !Array.isArray(value) ? [key] : []),
      ...hiddenKeys(inner),
    ]);
  }

  it('says nothing of feelings, goals or ties in any event of a run', () => {
    let state = sim.createGame(4);
    for (let i = 0; i < 80 && state.outcome === null; i++) {
      const move = { type: 'move', direction: (['north', 'east', 'south', 'west'] as const)[i % 4] ?? 'north' } as const;
      const tried = sim.step(state, move);
      const result = tried.ok ? tried : sim.step(state, { type: 'rest' });
      if (result.ok) expect(hiddenKeys(result.events)).toEqual([]);
      state = accept(result);
    }
  });

  it('says nothing of them in what the functions for the UI return', () => {
    // Whole states and contestants hold hidden fields, which src/ui must leave alone: see below.
    const RETURNS_STATE = ['createContestant', 'createGame', 'simulateGame', 'step', 'takeTurn', 'playReplay'];
    const NOT_ABOUT_STATE = ['CONFIG', 'TERRAIN_CODES', 'REPLAY_FORMAT', 'parseReplay', 'startReplay', 'recordAction', 'SCENARIOS', 'isScenario', 'checkScenario', 'isShooter', 'weaponChoices'];
    const FLOOR_PLAN = ['beside', 'Building', 'isSameSpot', 'spotKey', 'DIRECTIONS', 'nextTile', 'turned', 'HOSPITAL'];
    const state = sim.createGame(4);
    const someone = state.contestants[7] as Contestant;
    const position = someone.position;
    const REST = { type: 'rest' } as const;
    const encounter = { other: 7, stage: 'talk', isWatched: true, cameToTalk: false, asked: [], fight: null } as const;
    const inEncounter = { ...state, encounter };
    const inTalk = { ...state, encounter: { ...encounter, talk: newTalk('stranger') } };
    const inCompany = { ...state, groups: [{ members: [0, 7], leader: 0 }] };
    const inSearch = sim.createGame(4, { scenario: 'meet-with-news' });
    expect(sim.goalsView(inSearch)).toHaveLength(1);
    const inFight = sim.createGame(4, { scenario: 'fight-three-each' });
    expect(sim.encounterView(inFight)?.fight?.people).toHaveLength(6);
    const warned = sim.createGame(4, { scenario: 'meet-warner' });
    const accused = sim.createGame(4, { scenario: 'hunter-talks' });
    expect([sim.warningsView(warned), sim.accusersView(accused)]).toMatchObject([[{ person: null }], [{ isOver: false }]]);
    const chased = sim.createGame(4, { scenario: 'hospital-chased' });
    expect(sim.walkView(chased)).not.toBeNull();
    const amongGraves = sim.createGame(4, { scenario: 'graves' });
    expect(sim.gravesInSight(amongGraves)).toHaveLength(2);
    const killed = accept(sim.step(sim.createGame(4, { contestants: 12, scenario: 'companion-strikes' }), { type: 'sleep', hours: 3 }));
    expect(sim.whyKilledAsleep(killed)).toHaveLength(1);
    const tile = tilesWhere(() => true).map(toPosition).find((at) => sim.terrainAt(state.map, at) === 'forest' && !sim.siteAt(state.sites, at)) as Position;
    const inWoods = accept(sim.step(patchContestant(state, 0, { position: tile }), { type: 'enter' }));
    expect(sim.searchAroundView(inWoods)).not.toBeNull();
    const atBoat = sim.createGame(4, { scenario: 'boat-group' });
    expect(sim.boatView(atBoat)?.companions).toHaveLength(2);
    const results: Record<string, unknown> = {
      actionCost: sim.actionCost(someone, REST),
      ammunitionView: sim.ammunitionView(state),
      boatView: sim.boatView(atBoat),
      harbourView: sim.harbourView(atBoat),
      clockAt: sim.clockAt(0),
      collarView: sim.collarView(inCompany),
      companionsView: sim.companionsView(inCompany),
      conversationView: sim.conversationView(inTalk),
      encounterChoices: sim.encounterChoices(inEncounter),
      encounterView: [sim.encounterView(inEncounter), sim.encounterView(inFight)],
      fightChoices: sim.fightChoices(inFight),
      departureOrder: sim.departureOrder(state),
      goalsView: sim.goalsView(inSearch),
      gravesInSight: sim.gravesInSight(amongGraves),
      warningsView: [sim.warningsView(state), sim.warningsView(warned)],
      accusersView: sim.accusersView(accused),
      hasDeparted: sim.hasDeparted(someone, 0),
      hunger: sim.hunger(someone, 0),
      isAlive: sim.isAlive(someone),
      isExhausted: sim.isExhausted(someone),
      isInActiveZone: sim.isInActiveZone(state, position),
      isInAnnouncedZone: sim.isInAnnouncedZone(state, position),
      isStarving: sim.isStarving(someone, 0),
      lookOf: sim.lookOf('hospital'),
      lockedDoorView: sim.lockedDoorView(sim.createGame(4, { scenario: 'pharmacy-axe' })),
      knownKillers: sim.knownKillers(state),
      isValidSeed: sim.isValidSeed(1),
      isWalkable: sim.isWalkable('field'),
      landQuadrants: sim.landQuadrants(state.map),
      newTirednessWarning: sim.newTirednessWarning(someone, someone),
      nextActor: sim.nextActor(state),
      perception: sim.perception(someone, 0),
      previewRest: sim.previewRest(someone, 0),
      previewSleep: sim.previewSleep(someone, 0, 8),
      quadrantAt: sim.quadrantAt(position),
      readingsView: sim.readingsView({ ...state, readings: [{ text: 'islander-cat', room: 'waiting-room' }] }),
      searchAroundView: sim.searchAroundView(inWoods),
      siteAt: sim.siteAt(state.sites, position),
      sleepersLeftBehind: sim.sleepersLeftBehind(sim.createGame(4, { scenario: 'companions-asleep' }), { type: 'move', direction: 'south' }),
      targetZoneCount: sim.targetZoneCount(state.map, 2),
      terrainAt: sim.terrainAt(state.map, position),
      tiredness: sim.tiredness(someone),
      trailView: sim.trailView({ ...state, readings: [{ text: 'hospital-part-card', room: 'ward' }] }),
      visibleScene: state.contestants.map(({ id }) => sim.visibleScene(state, id)),
      visibleSites: sim.visibleSites(state, 7),
      walkView: sim.walkView(chased),
      whyKilledAsleep: sim.whyKilledAsleep(killed),
      wouldDieInZone: sim.wouldDieInZone(state, someone, REST),
    };
    // A new export has to be put in one of these lists on purpose.
    expect(Object.keys(sim).sort()).toEqual(
      [...Object.keys(results), ...RETURNS_STATE, ...NOT_ABOUT_STATE, ...FLOOR_PLAN].sort(),
    );
    expect(hiddenKeys(results)).toEqual([]);
  });

  it('is not looked up in the state by the UI', () => {
    const folder = join(import.meta.dirname, '../../src/ui');
    const names = 'mind|ties|contacts|meetings|encounter|sightings|acquaintances|talks|heard|companionNews|goals|groups|history|feelings|memories|revenge|inquiries|warnings|accusations|rumours|seenDead|killings';
    const field = new RegExp(`(?<!window)\\.(?:${names})\\b`);
    const name = new RegExp(`[{,]\\s*(?:${names})\\s*[,:=}]`);
    /** What follows the last brace of a pattern, rather than of an object: a type, a value or an arrow. */
    const PATTERN_END = /^(?:\s*:\s*[A-Z]|\s*=[^=>]|\s+of\b|[^(){}]*\)\s*(?::[^=]*)?=>)/;
    /** Taken out of something by its name, as in `{ talks }: GameState` or `const { talks: [last] } = state`. */
    const isPulledOut = (source: string): boolean => {
      const open: number[] = [];
      return [...source].some((sign, i) => {
        if (sign === '{') open.push(i);
        if (sign !== '}') return false;
        const pattern = source.slice(open.pop(), i + 1);
        return name.test(pattern) && PATTERN_END.test(source.slice(i + 1, i + 200));
      });
    };
    const isLookedUp = (source: string) => field.test(source) || isPulledOut(source);
    const users = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .filter((file) => isLookedUp(readFileSync(join(folder, file), 'utf8')));
    expect(users).toEqual([]);

    for (const source of [
      'state.talks.length',
      'const count = ({ talks }: GameState) => talks.length;',
      'function count({ time, talks, goals }: Readonly<GameState>) {}',
      'const { talks } = state;',
      'states.map(({ talks }, i) => talks.length + i);',
      'const { time, talks: [last], ...rest } = state;',
      'const { mind: { goal } } = person;',
      'const {\n  time,\n  history,\n} = after;',
    ]) {
      expect(isLookedUp(source), source).toBe(true);
    }
    for (const source of ['const { time } = state;', "import { goals } from './x.ts';", 'const view = { goals: 3 };', 'show({ encounter: true });', 'const { goalId } = event;']) {
      expect(isLookedUp(source), source).toBe(false);
    }
  });

  it('does not include a personality for the player', () => {
    const state = sim.createGame(4);
    expect(state.contestants[0]?.mind).toBeNull();
    for (const { mind } of state.contestants.slice(1)) {
      expect(Object.keys(mind?.traits ?? {}).sort()).toEqual(['aggression', 'determinism', 'empathy', 'temptation']);
    }
  });
});
