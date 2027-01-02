import { describe, expect, it, onTestFinished } from 'vitest';
import { clockAt, CONFIG, createGame, parseReplay, playReplay, recordAction, startReplay, step, type ContestantId, type DraftState, type GameEvent, type Plot } from '../../src/sim/index.ts';
import { carryOutPlot } from '../../src/sim/encounters.ts';
import { suspects } from '../../src/sim/feelings.ts';
import { areCompanions, record, separate, unite, updateMind } from '../../src/sim/groups.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { undergo } from '../../src/sim/lives.ts';
import { considerPlot, isReadyToKill, whyKilledAsleep } from '../../src/sim/plotting.ts';
import { firstDayWith } from '../../src/sim/pressure.ts';
import { createRng } from '../../src/sim/rng.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { noticeLosses } from '../../src/sim/suspicion.ts';
import { accept, lived, playerOf, roundTrip } from './helpers.ts';
import { ASLEEP, HERE, HOUR, person, scene, STILL, typesOf, type Changes, type Npc } from './people.ts';

const RULES = CONFIG.betrayal;
const DAY = 24 * HOUR;
const LATE = 5 * DAY + 2 * HOUR;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const feeling = (toward: ContestantId, n: number) => ({ toward, affection: n, trust: n, fear: 0 });
const RUTHLESS = { traits: { empathy: 0, aggression: 90, determinism: 75, temptation: 100 }, mind: { value: 'own-life', goal: goalOf('survive') } } as const satisfies Changes;
const ruthless = (id: ContestantId, { mind, ...changes }: Changes = {}) => person(id, { ...RUTHLESS, ...STILL, ...changes, mind: { ...RUTHLESS.mind, ...mind } });

/** Everyone travels together, late in the run, and nobody is hungry. */
function camp(people: Npc[], player: Changes = {}, time = LATE): DraftState {
  const draft = scene(people, player as object);
  draft.time = time;
  draft.contestants = draft.contestants.map((one) => ({ ...one, nourishedUntil: time + 2 * DAY }));
  unite(draft, [0, ...people.map(({ id }) => id)]);
  return draft;
}
const npc = (state: DraftState, id: ContestantId) => state.contestants[id] as Npc;
const plotOf = (state: DraftState, id = 1) => npc(state, id).mind.plot;
const entries = (state: DraftState, type: string) => state.history.filter((one) => one.type === type);
const plotting = (victim: ContestantId, changes: Partial<Plot> = {}): { mind: { plot: Plot } } => ({
  mind: { plot: { victim, since: LATE - RULES.planHours * HOUR, reasons: [{ type: 'situation', situation: 'few-left', about: null }], hostility: 0, hinted: { at: LATE - RULES.warningHours * HOUR, times: 1 }, ...changes } },
});
/** Over different dice, the first time that the deed goes a certain way. */
function untilDone(start: DraftState, test: (draft: DraftState) => boolean): { draft: DraftState; events: GameEvent[] } {
  for (const i of range(300)) {
    const draft = { ...roundTrip(start), rng: createRng(i, 0) } as DraftState;
    const events = carryOutPlot(draft, 1);
    if (events && test(draft)) return { draft, events };
  }
  throw new Error('Never happens');
}
const diedAsleep = (state: DraftState, id: ContestantId) => state.contestants[id]?.death?.inSleep === true;
const isUp = (state: DraftState, id: ContestantId) => state.contestants[id]?.activity?.action.type !== 'sleep';

describe('planning to kill a companion', () => {
  it('comes with reasons that are recorded', () => {
    const draft = camp([ruthless(1)]);
    considerPlot(draft, 1);
    expect(plotOf(draft)).toMatchObject({ victim: 0, since: LATE });
    expect(entries(draft, 'planned-to-kill')).toMatchObject([{ who: 1, with: [0] }]);
    expect(entries(draft, 'planned-to-kill')[0]?.reasons.length).toBeGreaterThan(0);
  });

  it('can be about another NPC, whom they like least', () => {
    const draft = camp([ruthless(1, { mind: { feelings: [feeling(0, 20), feeling(2, -30)] } }), person(2, STILL)]);
    considerPlot(draft, 1);
    expect(plotOf(draft)?.victim).toBe(2);
  });

  /** With others far away, so that this many are alive. */
  const planAmong = (alive: number, time: number) => {
    const others = range(alive - 2).map((i) => person(i + 2, { position: { x: 1, y: 1 } }));
    const draft = camp([ruthless(1, { traits: { empathy: 45, aggression: 60, temptation: 60 } }), ...others], {}, time);
    separate(draft, 0, others.map(({ id }) => id));
    unite(draft, [0, 1]);
    considerPlot(draft, 1);
    return plotOf(draft);
  };
  const { below } = RULES.plot.fewLeft;

  it('comes when the days run out, and not early in the run', () => {
    expect(planAmong(below, DAY + 2 * HOUR)).toBeUndefined();
    expect(planAmong(below, LATE)).toBeDefined();
  });

  it('comes sooner when few are left', () => {
    const early = DAY + 2 * HOUR;
    expect(planAmong(below, early)).toBeUndefined();
    expect(planAmong(2, early)).toBeDefined();
  });

  it.each<[string, Changes]>([
    ['refuse to kill', { mind: { base: 'pacifist' } }],
    ['are fond of them', { mind: { feelings: [feeling(0, 90)] } }],
    ['are family', { ties: [{ with: 0, kind: 'family' }] as unknown as Npc['ties'] }],
    ['live for them', { mind: { goal: goalOf('find', 0) } }],
  ])('is not for those who %s', (_, changes) => {
    const draft = camp([ruthless(1, changes)]);
    considerPlot(draft, 1);
    expect(plotOf(draft)).toBeUndefined();
  });

  it('is thought about once a day', () => {
    const draft = camp([ruthless(1, { mind: { plottedOn: clockAt(LATE).day } })]);
    considerPlot(draft, 1);
    expect(plotOf(draft)).toBeUndefined();
  });

  it('does not happen when it is switched off', () => {
    Object.assign(RULES, { isOn: false });
    onTestFinished(() => void Object.assign(RULES, { isOn: true }));
    const draft = camp([ruthless(1)]);
    considerPlot(draft, 1);
    expect(plotOf(draft)).toBeUndefined();
  });
});

describe('giving the plan up', () => {
  const planned = () => {
    const draft = camp([ruthless(1)]);
    considerPlot(draft, 1);
    return draft;
  };

  it('follows when the victim gives them food', () => {
    const draft = planned();
    undergo(draft, 1, 'gave-last-food', 0);
    considerPlot(draft, 1);
    expect(plotOf(draft)).toBeUndefined();
    expect(entries(draft, 'gave-up-plan')).toMatchObject([{ with: [0], reasons: [{ type: 'memory', memory: 'gave-last-food' }] }]);
  });

  it('follows when they part', () => {
    const draft = planned();
    separate(draft, 1);
    considerPlot(draft, 1);
    expect(entries(draft, 'gave-up-plan')).toMatchObject([{ reasons: [{ situation: 'no-longer-together' }] }]);
  });

  it('does not follow without a reason', () => {
    const draft = planned();
    considerPlot(draft, 1);
    expect(plotOf(draft)).toBeDefined();
  });

  it('follows when they come to like the victim more', () => {
    const draft = planned();
    updateMind(draft, 1, (mind) => ({ ...mind, feelings: [feeling(0, 20)] }));
    considerPlot(draft, 1);
    expect(plotOf(draft)).toBeUndefined();
  });

  it('takes more for the ruthless', () => {
    const isSwayed = (traits: NonNullable<Changes['traits']>) => {
      const draft = camp([person(1, { ...STILL, traits, mind: { value: 'own-life', goal: goalOf('survive'), ...plotting(0).mind, feelings: [feeling(0, 12)] } })]);
      considerPlot(draft, 1);
      return plotOf(draft) === undefined;
    };
    expect(isSwayed({ aggression: 90, determinism: 100, temptation: 100 })).toBe(true);
    expect(isSwayed({ empathy: 0, aggression: 90, determinism: 75, temptation: 100 })).toBe(false);
  });
});

describe('planning it again after giving it up', () => {
  const LAST_DAYS = (firstDayWith(RULES.lastResortFrom) - 1) * DAY + 2 * HOUR;
  const BEFORE = LAST_DAYS - DAY;
  /** They gave it up the day before, for the player or for another NPC. */
  const plansAgain = (time: number, { victim = 0, hadLastResort = false, mind = {} }: { victim?: ContestantId; hadLastResort?: boolean; mind?: NonNullable<Changes['mind']> } = {}) => {
    const givenUpPlans = [{ victim, at: time - DAY, hadLastResort }];
    const draft = camp([ruthless(1, { mind: { givenUpPlans, ...mind } }), ...(victim === 0 ? [] : [person(victim, STILL)])], {}, time);
    if (victim !== 0) separate(draft, 0);
    considerPlot(draft, 1);
    return plotOf(draft)?.victim === victim;
  };
  const wronged = (kind: 'stole-food' | 'threatened', time: number) => ({ experiences: [lived(kind, time, 0)] });

  it.each([0, 2])('does not happen before the last days (victim %i)', (victim) => {
    expect(plansAgain(BEFORE, { victim })).toBe(false);
  });

  it.each([0, 2])('happens once in the last days (victim %i)', (victim) => {
    expect(plansAgain(LAST_DAYS, { victim })).toBe(true);
    expect(plansAgain(LAST_DAYS, { victim, hadLastResort: true })).toBe(false);
  });

  it('happens after a grave new wrong, and not after an old or a small one', () => {
    expect(plansAgain(BEFORE, { mind: wronged('stole-food', BEFORE - HOUR) })).toBe(true);
    expect(plansAgain(BEFORE, { mind: wronged('stole-food', BEFORE - DAY - HOUR) })).toBe(false);
    expect(plansAgain(BEFORE, { mind: wronged('threatened', BEFORE - HOUR) })).toBe(false);
  });

  it('uses up their last resort, and counts as given up once more', () => {
    const draft = camp([ruthless(1, { mind: { givenUpPlans: [{ victim: 0, at: LAST_DAYS - DAY, hadLastResort: false }] } })], {}, LAST_DAYS);
    considerPlot(draft, 1);
    updateMind(draft, 1, (mind) => ({ ...mind, feelings: [feeling(0, 40)] }));
    considerPlot(draft, 1);
    expect(npc(draft, 1).mind.givenUpPlans).toEqual([{ victim: 0, at: LAST_DAYS, hadLastResort: true }]);
  });
});

describe('hints', () => {
  const news = (draft: DraftState) => draft.companionNews.map(({ who, what }) => [who, what]);
  const fresh = plotting(0, { since: LATE, hinted: null });

  it('reach the player if they are awake, and are recorded', () => {
    const draft = camp([ruthless(1, fresh)]);
    considerPlot(draft, 1);
    expect(news(draft)).toEqual([[1, expect.stringMatching(/spoke-darkly|sized-up/)]]);
    expect(plotOf(draft)?.hinted).toEqual({ at: LATE, times: 1 });
    expect(entries(draft, 'gave-hint')).toMatchObject([{ who: 1, with: [0] }]);
  });

  it('do not count while the player sleeps', () => {
    const draft = camp([ruthless(1, fresh)], ASLEEP);
    considerPlot(draft, 1);
    expect(news(draft)).toEqual([]);
    expect(plotOf(draft)?.hinted).toBeNull();
  });

  it('never come from someone without a plan', () => {
    const draft = camp([person(1, STILL)]);
    considerPlot(draft, 1);
    expect(news(draft)).toEqual([]);
  });

  it('can come from another companion who is awake', () => {
    const seen = (changes: Changes) => range(40).some((i) => {
      const draft = { ...camp([ruthless(1, fresh), person(2, changes)]), rng: createRng(i, 0) };
      considerPlot(draft, 1);
      return news(draft)[0]?.[1] === 'watched';
    });
    expect(seen(STILL)).toBe(true);
    expect(seen(ASLEEP)).toBe(false);
  });

  it.each([[RULES.hints.everyHours * HOUR - 1, 0], [RULES.hints.everyHours * HOUR, 1]])('leave some time in between: after %i', (ago, count) => {
    const draft = camp([ruthless(1, plotting(0, { hinted: { at: LATE - ago, times: 1 } }))]);
    considerPlot(draft, 1);
    expect(news(draft)).toHaveLength(count);
  });
});

describe('the right moment', () => {
  const isReady = (changes: Partial<Plot> = {}, player: Changes = ASLEEP, others: Npc[] = []) => {
    const draft = camp([ruthless(1, plotting(0, changes)), ...others], player);
    return isReadyToKill(draft, npc(draft, 1), plotOf(draft) as Plot);
  };

  it('is when the victim sleeps', () => {
    expect(isReady()).toBe(true);
    expect(isReady({}, STILL)).toBe(false);
  });

  it('is hours after the plan', () => {
    expect(isReady({ since: LATE - RULES.planHours * HOUR + 1 })).toBe(false);
  });

  it('waits until the player has had a hint, a while ago', () => {
    expect(isReady({ hinted: null })).toBe(false);
    expect(isReady({ hinted: { at: LATE - RULES.warningHours * HOUR + 1, times: 1 } })).toBe(false);
  });

  it.each(['spoke-darkly', 'sized-up', 'watched'] as const)('waits until the player has been told of their hint: %s', (what) => {
    const isReadyWithNews = (who: ContestantId) => {
      const draft = camp([ruthless(1, plotting(0)), person(2, ASLEEP)], ASLEEP);
      draft.companionNews = [{ who, what, reason: null }];
      return isReadyToKill(draft, npc(draft, 1), plotOf(draft) as Plot);
    };
    expect(isReadyWithNews(1)).toBe(false);
    expect(isReadyWithNews(2)).toBe(true);
  });

  it('does not come while another companion is awake', () => {
    expect(isReady({}, ASLEEP, [person(2, STILL)])).toBe(false);
    expect(isReady({}, ASLEEP, [person(2, ASLEEP)])).toBe(true);
  });

  it('is only right beside them', () => {
    expect(isReady({}, { ...ASLEEP, position: { x: HERE.x + CONFIG.contact.distance + 1, y: HERE.y } })).toBe(false);
  });
});

describe('killing them in their sleep', () => {
  const KNIFE = carrying('knife');

  it('ends the run without waking the player, and says who and why', () => {
    const { draft } = untilDone(camp([ruthless(1, { ...KNIFE, ...plotting(0) })], ASLEEP), () => true);
    expect(playerOf(draft).death).toMatchObject({ cause: 'killed', by: 1, weapon: 'knife', inSleep: true });
    expect(draft.encounter).toBeNull();
    expect(entries(draft, 'attacked')).toMatchObject([{ who: 1, with: [0], reasons: [{ situation: 'few-left' }] }]);
  });

  it('wakes a player who survives, into a fight', () => {
    const { draft, events } = untilDone(camp([ruthless(1, plotting(0))], ASLEEP), () => true);
    expect(playerOf(draft).health).toBeLessThan(100);
    expect(typesOf(events)).toEqual(expect.arrayContaining(['interrupted', 'fight-started', 'struck']));
    expect(draft.encounter).toMatchObject({ other: 1, stage: 'fight' });
    expect(areCompanions(draft, 0, 1)).toBe(false);
  });

  it('wakes everyone when an NPC survives, and the player is on the side of the victim', () => {
    const { draft } = untilDone(camp([ruthless(1, plotting(2)), person(2, ASLEEP)], ASLEEP), () => true);
    expect(draft.encounter?.fight).toMatchObject({ between: [1, 2], melee: { people: expect.arrayContaining([expect.objectContaining({ id: 0, side: 1 })]) } });
    expect(areCompanions(draft, 1, 2)).toBe(false);
  });

  const threesome = (changes: Changes = {}) =>
    camp([ruthless(1, { ...KNIFE, ...changes, ...plotting(2) }), person(2, ASLEEP)], ASLEEP);

  it('may wake the player, who then knows who it was', () => {
    const { draft, events } = untilDone(threesome(), (one) => diedAsleep(one, 2) && isUp(one, 0));
    expect(typesOf(events)).toContain('interrupted');
    expect(draft.companionNews).toContainEqual(expect.objectContaining({ who: 1, what: 'killed-sleeper' }));
    expect(areCompanions(draft, 0, 1)).toBe(false);
  });

  it('may go unheard, and the determined stay and are suspected', () => {
    const determined = { traits: { ...RUTHLESS.traits, determinism: 100, aggression: 50 } };
    const start = camp([ruthless(1, { ...KNIFE, ...determined, ...plotting(2) }), person(2, ASLEEP), person(3, ASLEEP)], ASLEEP);
    const { draft } = untilDone(start, (one) => diedAsleep(one, 2) && !isUp(one, 0) && !isUp(one, 3));
    expect(draft.companionNews.map(({ what }) => what)).not.toContain('killed-sleeper');
    expect(areCompanions(draft, 0, 1)).toBe(true);
    const found = range(60).some((i) => {
      const later = { ...roundTrip(draft), rng: createRng(i, 1) } as DraftState;
      later.contestants[3] = { ...npc(later, 3), activity: null };
      noticeLosses(later, 3);
      return suspects(npc(later, 3).mind, 1);
    });
    expect(found).toBe(true);
  });

  it('makes those who are not determined slip away', () => {
    const { draft } = untilDone(threesome({ traits: { ...RUTHLESS.traits, determinism: 40 } }), (one) => diedAsleep(one, 2) && !isUp(one, 0));
    expect(areCompanions(draft, 0, 1)).toBe(false);
    expect(entries(draft, 'slipped-away')).toMatchObject([{ who: 1 }]);
  });
});

describe('why the player was killed in their sleep', () => {
  const HUNGRY = [{ type: 'need', need: 'hungry' }] as const;
  const FEW_LEFT = [{ type: 'situation', situation: 'few-left', about: null }] as const;
  const killedBy = (by: ContestantId, death: object = { inSleep: true }) => {
    const draft = camp([person(1), person(2)]);
    record(draft, 1, 'planned-to-kill', [0], FEW_LEFT);
    record(draft, 1, 'planned-to-kill', [0], HUNGRY);
    record(draft, 1, 'planned-to-kill', [2], FEW_LEFT);
    draft.contestants[0] = { ...playerOf(draft), death: { cause: 'killed', time: LATE, by, weapon: null, ...death } };
    return draft;
  };

  it('is what the killer last planned it for', () => {
    expect(whyKilledAsleep(killedBy(1))).toEqual(HUNGRY);
  });

  it('is not told while they live, if they were awake, or without a plan of the killer', () => {
    expect(whyKilledAsleep({ ...killedBy(1), contestants: camp([person(1)]).contestants })).toBeNull();
    expect(whyKilledAsleep(killedBy(1, {}))).toBeNull();
    expect(whyKilledAsleep(killedBy(2))).toBeNull();
  });
});

it('ends in death on some islands and in a fight on others, in the debug scenario', () => {
  const ends = range(12).map((seed) => {
    const state = accept(step(createGame(seed, { contestants: 12, scenario: 'companion-strikes' }), { type: 'sleep', hours: 3 }));
    return playerOf(state).death ? 'death' : state.encounter?.stage;
  });
  expect(new Set(ends)).toEqual(new Set(['death', 'fight']));
});

it('shows the hint before the attack when the player sleeps at once, in the debug scenario', () => {
  const sleep = { type: 'sleep', hours: 8 } as const;
  const attacks = range(12).map((seed) => {
    const start = createGame(seed, { contestants: 12, scenario: 'companion-plans-it' });
    const first = step(start, sleep);
    if (!first.ok) throw new Error(first.reason);
    expect(first.events).toContainEqual(expect.objectContaining({ type: 'companion', what: 'spoke-darkly' }));
    expect(typesOf(first.events)).not.toContain('struck');
    expect(typesOf(first.events)).not.toContain('died');
    const second = step(first.state, sleep);
    return second.ok && entries(second.state as DraftState, 'attacked').some(({ with: [victim] }) => victim === start.playerId);
  });
  expect(attacks).toContain(true);
});

it('records why the companion planned it, at the time of the plan, in the debug scenario', () => {
  const state = createGame(3, { contestants: 12, scenario: 'companion-strikes' });
  const plotter = state.contestants.find(({ mind }) => mind?.plot?.victim === state.playerId);
  const planned = state.history.findLast(({ type, who }) => type === 'planned-to-kill' && who === plotter?.id);
  const { since, reasons } = plotter?.mind?.plot as Plot;
  expect(planned).toMatchObject({ who: plotter?.id, with: [state.playerId], time: since, reasons });
});

it('replays a night in which a companion strikes', () => {
  const options = { contestants: 12, scenario: 'companion-strikes' } as const;
  const sleep = { type: 'sleep', hours: 3 } as const;
  const start = createGame(3, options);
  const state = accept(step(start, sleep));
  expect(state.history).toContainEqual(expect.objectContaining({ type: 'attacked', with: [state.playerId] }));
  const replay = recordAction(startReplay({ commit: 'abc1234', isDirty: false }, 3, options, start), sleep, state);
  const parsed = parseReplay(JSON.stringify(replay));
  if (!parsed.ok) throw new Error('Not a replay');
  expect(playReplay(parsed.replay)).toMatchObject({ state });
});
