import { describe, expect, it } from 'vitest';
import {
  companionsView,
  CONFIG,
  conversationView,
  createGame,
  encounterChoices,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  weaponChoices,
  type Contestant,
  type ContestantId,
  type DraftState,
  type GameEvent,
  type GameState,
  type ItemType,
} from '../../src/sim/index.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { interrupt } from '../../src/sim/actions.ts';
import { strike } from '../../src/sim/blows.ts';
import { handOf } from '../../src/sim/sides.ts';
import { strikeFirst } from '../../src/sim/encounters.ts';
import { feelingToward, suspects } from '../../src/sim/feelings.ts';
import { areCompanions, groupOf, unite } from '../../src/sim/groups.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { undergo } from '../../src/sim/lives.ts';
import { createRng } from '../../src/sim/rng.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { copyState, playNpcs } from '../../src/sim/step.ts';
import { noticeLosses } from '../../src/sim/suspicion.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { accept, deepFreeze, playerOf } from './helpers.ts';
import { ASLEEP, HERE, HOUR, person, scene, STILL, typesOf, type Changes, type Npc } from './people.ts';

const RULES = CONFIG.betrayal;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const KNIFE = carrying('knife');
const WEAK = { health: 20 };
const TRUTH = goalOf('leave', null, 'answers');
const FIERCE: Changes = {
  traits: { empathy: 10, aggression: 100, determinism: 95, temptation: 80 },
  mind: { value: 'own-life', goal: goalOf('survive') },
  ...carrying('axe'),
};
const TIMID: Changes = { traits: { aggression: 30, determinism: 0 }, mind: { value: 'own-life', goal: TRUTH } };
const feeling = (toward: ContestantId, affection: number) => ({ toward, affection, trust: affection, fear: 0 });

/** The player among companions, all in the same spot. */
function camp(people: Npc[], player: Partial<Contestant> = KNIFE): DraftState {
  const draft = scene(people, player);
  unite(draft, [0, ...people.map(({ id }) => id)]);
  return draft;
}
const asleep = (id: ContestantId, changes: Changes = {}) => person(id, { ...ASLEEP, ...changes });

const withDice = (state: GameState, i: number): GameState => deepFreeze({ ...state, rng: createRng(i, 0) }) as GameState;
const attack = (state: GameState, companion = 1, weapon?: ItemType | null) =>
  step(state, { type: 'attack-companion', companion, ...(weapon !== undefined && { weapon }) });
function struck(state: GameState, companion = 1, weapon?: ItemType | null): { state: GameState; events: GameEvent[] } {
  const result = attack(state, companion, weapon);
  if (!result.ok) throw new Error(result.reason);
  return result;
}
/** Over different dice, the first time it goes a certain way. */
function untilStruck(start: GameState, test: (state: GameState) => boolean, weapon?: ItemType | null) {
  for (const i of range(300)) {
    const result = struck(withDice(start, i), 1, weapon);
    if (test(result.state)) return result;
  }
  throw new Error('Never happens');
}
const isUp = (state: GameState, id: ContestantId) => state.contestants[id]?.activity?.action.type !== 'sleep';
const npc = (state: GameState, id: ContestantId) => state.contestants[id] as Npc;
const historyOf = (state: GameState, who: ContestantId) => state.history.filter((one) => one.who === who).map(({ type }) => type);

/** Person 1 has been killed while the others slept on, and `id` now wakes up. */
function wakeAfterwards(people: Npc[], id: ContestantId, changes: Partial<Contestant> = {}): DraftState {
  const { state } = untilStruck(camp([asleep(1, WEAK), ...people]), (after) => people.every((one) => !isUp(after, one.id)));
  const draft = copyState(state);
  draft.encounter = null;
  draft.contestants[id] = { ...npc(draft, id), activity: null, ...changes };
  noticeLosses(draft, id);
  return draft;
}

describe('attacking a companion', () => {
  it('is possible whether they are awake or asleep, but not from afar', () => {
    const reach = CONFIG.npc.nearPlayerSteps;
    const at = (steps: number) => ({ position: { x: HERE.x + steps, y: HERE.y } });
    const draft = camp([person(1, { ...STILL, ...at(reach) }), asleep(2, at(reach)), person(3, { ...STILL, ...at(reach + 1) })]);
    expect(companionsView(draft).map(({ canAttack }) => canAttack)).toEqual([true, true, false]);
    expect(companionsView(draft).map(({ canTalk }) => canTalk)).toEqual([true, false, false]);
    expect(attack(draft, 3)).toMatchObject({ ok: false, reason: 'out-of-reach' });
  });

  it('is not possible with strangers, the dead or nobody', () => {
    const draft = scene([person(1, STILL)], KNIFE);
    expect(attack(draft)).toMatchObject({ ok: false, reason: 'out-of-reach' });
    expect(attack(camp([asleep(1, { health: 0 })]))).toMatchObject({ ok: false, reason: 'out-of-reach' });
    expect(attack(draft, 1.5)).toMatchObject({ ok: false, reason: 'invalid-action' });
  });

  it.each([{}, { weapon: null }, { weapon: 'knife' }] as const)('plays back from a saved replay: %o', (choice) => {
    const options = { contestants: 12, scenario: 'companions-asleep' } as const;
    let state = createGame(3, options);
    let replay = startReplay({ commit: 'abc1234', isDirty: false }, 3, options, state);
    const action = { type: 'attack-companion', companion: companionsView(state)[0]?.id as number, ...choice } as const;
    state = accept(step(state, action));
    replay = recordAction(replay, action, state);
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(playReplay(parsed.replay)).toMatchObject({ state });
  });
});

describe('choosing the weapon to attack a companion with', () => {
  const ARMED = carrying('pistol', 'knife', 'knife');
  const handAfter = (state: GameState) => state.encounter?.fight && handOf(state.encounter.fight, 0);

  it('is between each type carried and bare hands', () => {
    expect(weaponChoices(playerOf(camp([person(1)], carrying('pistol', 'bread', 'knife', 'knife'))))).toEqual(['pistol', 'knife', null]);
  });

  it('is refused for something the player does not carry as a weapon', () => {
    const state = camp([asleep(1)], carrying('knife', 'bread'));
    expect(attack(state, 1, 'axe')).toMatchObject({ ok: false, reason: 'not-a-choice' });
    expect(attack(state, 1, 'bread')).toMatchObject({ ok: false, reason: 'not-a-choice' });
  });

  it('falls to the best weapon if none is named', () => {
    expect(handAfter(struck(camp([person(1, STILL)], ARMED)).state)).toBe('pistol');
  });

  it.each(['knife', null] as const)('begins the fight with it in hand: %s', (weapon) => {
    expect(handAfter(struck(camp([person(1, STILL)], ARMED), 1, weapon).state)).toBe(weapon);
    expect(handAfter(struck(camp([person(1, STILL), person(2, STILL)], ARMED), 1, weapon).state)).toBe(weapon);
  });

  it('keeps it in hand against a sleeper who survives', () => {
    expect(handAfter(struck(camp([asleep(1)], ARMED), 1, null).state)).toBeNull();
    expect(handAfter(struck(camp([asleep(1), asleep(2)], ARMED), 1, null).state)).toBeNull();
  });

  it('lets someone with a gun kill with the knife, which may wake nobody', () => {
    const { state } = untilStruck(camp([asleep(1, WEAK), asleep(2)], ARMED), (after) => !isUp(after, 2), 'knife');
    expect(npc(state, 1).death).toMatchObject({ by: 0, weapon: 'knife' });
    expect(playerOf(state).items[0]?.shots).toBe(CONFIG.fighting.shots.pistol);
  });
});

describe('attacking a companion who is awake', () => {
  it('is an ordinary fight, and the player leaves the group', () => {
    const { state, events } = struck(camp([person(1, STILL)]));
    expect(events.find(({ type }) => type === 'fight-started')).toMatchObject({ by: 'you', isSurprise: false });
    expect(areCompanions(state, 0, 1)).toBe(false);
  });

  it('leaves the others together, on the side of the victim', () => {
    const { state } = struck(camp([person(1, STILL), person(2, STILL)]));
    expect(state.encounter?.fight?.melee?.people.find(({ id }) => id === 2)?.side).toBe(1);
    expect(areCompanions(state, 0, 2)).toBe(false);
  });

  it('can have someone on the side of the player, for a recorded reason', () => {
    const mind = { value: 'own-life', goal: TRUTH, feelings: [feeling(0, 70), feeling(1, -60)] } as const;
    const { state } = struck(camp([person(1, STILL), person(2, { ...STILL, traits: { aggression: 60, determinism: 85, temptation: 0 }, mind })]));
    const sided = state.history.find(({ type }) => type === 'sided-with');
    expect(sided).toMatchObject({ who: 2, with: [0, 1] });
    expect(sided?.reasons.length).toBeGreaterThan(0);
    expect(areCompanions(state, 0, 2)).toBe(true);
  });

  it('wakes everyone nearby', () => {
    const { state } = struck(camp([person(1, STILL), asleep(2)]));
    expect(isUp(state, 2)).toBe(true);
  });
});

describe('attacking a companion who is asleep', () => {
  const damageOf = (state: GameState, weapon: ItemType | null) =>
    range(100).map((i) => strike(copyState(withDice(state, i)), 0, 1, weapon, 'asleep').damage);

  it('always hits, for a multiple of the usual damage and without a limit', () => {
    const { asleep: rules, spreadPercent, weapons } = CONFIG.fighting;
    const damage = damageOf(camp([asleep(1)]), 'knife');
    const usual = (weapons.knife.damage * rules.damagePercent) / 100;
    expect(Math.min(...damage)).toBeGreaterThanOrEqual(Math.floor((usual * (100 - spreadPercent)) / 100));
    expect(Math.max(...damage)).toBeGreaterThan(usual);
  });

  it('can kill someone in full health with a knife, and never with bare hands', () => {
    const draft = camp([asleep(1)]);
    const { health } = npc(draft, 1);
    expect(damageOf(draft, 'knife').some((damage) => damage >= health)).toBe(true);
    expect(damageOf(draft, null).some((damage) => damage >= health)).toBe(false);
  });

  it('fires as many bullets as any other turn, and all of them hit', () => {
    const draft = camp([asleep(1)], carrying('automatic'));
    const blow = strike(draft, 0, 1, 'automatic', 'asleep');
    expect(blow.hits).toBe(CONFIG.fighting.guns.automatic.burst);
    expect(playerOf(draft).items[0]?.shots).toBe(CONFIG.fighting.shots.automatic - CONFIG.fighting.guns.automatic.burst);
  });

  it('leaves the blow against a sleeping stranger as it was', () => {
    const draft = scene([asleep(1)], KNIFE);
    const { maxHealth } = npc(draft, 1);
    const most = Math.floor((maxHealth * CONFIG.fighting.critical.mostDamagePercent) / 100);
    const blows = range(100).map((i) => strike(copyState(withDice(draft, i)), 0, 1, 'knife', 'critical'));
    expect(Math.max(...blows.map(({ damage }) => damage))).toBeLessThanOrEqual(most);
    expect(blows.some(({ result }) => result === 'missed')).toBe(true);
  });

  it('goes on as a fight if they survive', () => {
    const { state, events } = struck(camp([asleep(1)], { items: [] }));
    expect(typesOf(events).slice(0, 2)).toEqual(['fight-started', 'struck']);
    expect(state.encounter).toMatchObject({ other: 1, stage: 'fight' });
    expect(isUp(state, 1)).toBe(true);
    expect(areCompanions(state, 0, 1)).toBe(false);
  });

  it('does not let the sleep heal any of the harm', () => {
    const rested = asleep(1, { health: 70 });
    const start = camp([rested], { items: [] });
    start.time = 8 * HOUR;
    const { state, events } = untilStruck(start, () => true);
    const [harm] = state.encounter?.fight?.harm ?? [];
    expect(typesOf(events)).toContain('struck');
    const { maxHealth } = rested;
    const woken = interrupt(rested, start.time).contestant.health;
    expect(woken).toBeGreaterThan(rested.health);
    expect(woken).toBeLessThanOrEqual(maxHealth);
    expect(npc(state, 1).health).toBe(woken - (harm?.health ?? 0));
  });

  it('leads to the usual spoils and records if they die', () => {
    const { state, events } = struck(camp([asleep(1, { ...WEAK, ...carrying('bat') }), person(2, { position: { x: 90, y: 90 }, ...STILL })]));
    expect(typesOf(events)).toEqual(['fight-started', 'struck', 'you-killed']);
    expect(encounterChoices(state)).toContainEqual({ type: 'take', item: 0 });
    expect(historyOf(state, 0)).toEqual(expect.arrayContaining(['attacked', 'killed']));
    expect(npc(state, 1).death).toMatchObject({ cause: 'killed', by: 0, weapon: 'knife' });
  });

  it('wins the run if nobody else is left', () => {
    const start = createGame(5, { contestants: 12, scenario: 'companion-last' });
    const [last] = companionsView(start);
    const contestants = start.contestants.map((one) => (one.id === last?.id ? { ...one, ...WEAK, ...carrying('bat') } : one));
    const { state, events } = struck({ ...start, contestants }, last?.id);
    expect(state.outcome).toBe('sole-survivor');
    expect(events.at(-1)).toEqual({ type: 'ended', outcome: 'sole-survivor' });
  });
});

describe('others who sleep nearby', () => {
  it('are woken by chance', () => {
    const start = camp([asleep(1, WEAK), asleep(2)]);
    const woken = range(400).filter((i) => isUp(struck(withDice(start, i)).state, 2)).length;
    expect(woken / 4).toBeGreaterThan(RULES.wakePercent - 8);
    expect(woken / 4).toBeLessThan(RULES.wakePercent + 8);
  });

  it('are always woken by a shot', () => {
    const start = camp([asleep(1, WEAK), asleep(2)], carrying('pistol'));
    expect(range(40).every((i) => isUp(struck(withDice(start, i)).state, 2))).toBe(true);
  });

  it('are always woken when it turns into a fight', () => {
    const start = camp([asleep(1), asleep(2)], { items: [] });
    expect(range(40).every((i) => isUp(struck(withDice(start, i)).state, 2))).toBe(true);
  });

  it('stay with the player if they slept on, and know nothing yet', () => {
    const { state } = untilStruck(camp([asleep(1, WEAK), asleep(2)]), (after) => !isUp(after, 2));
    expect(areCompanions(state, 0, 2)).toBe(true);
    expect(memoriesOf(npc(state, 2).mind)).toEqual([]);
  });
});

describe('someone who sees it', () => {
  const seenBy = (changes: Changes) => struck(camp([asleep(1, WEAK), person(2, { ...STILL, ...changes })])).state;

  it('knows who did it, and is no longer a companion', () => {
    const state = seenBy({});
    expect(memoriesOf(npc(state, 2).mind)).toContainEqual(expect.objectContaining({ kind: 'killed-companion', who: 0 }));
    expect(areCompanions(state, 0, 2)).toBe(false);
  });

  it('may run at once', () => {
    const state = seenBy({ ...TIMID, traits: { aggression: 0, determinism: 35 } });
    expect(historyOf(state, 2)).toContain('took-fright');
    expect(npc(state, 2).activity?.action.type).not.toBe('rest');
  });

  it('is readier to attack anyone they meet later', () => {
    const state = seenBy(TIMID);
    const me = npc(state, 2);
    const unchanged = { ...me, mind: { ...me.mind, modifiers: [] } };
    expect(weighAttacking(state, me, person(3)).score).toBeGreaterThan(weighAttacking(state, unchanged, person(3)).score);
  });

  it('may attack once the player is done with the body', () => {
    const { state } = struck(camp([asleep(1, { ...WEAK, items: [] }), person(2, { ...STILL, ...FIERCE })]));
    expect(historyOf(state, 2)).toContain('attacked');
    expect(state.encounter).toMatchObject({ other: 2, stage: 'fight' });
  });

  it('tells a companion who slept on', () => {
    const { state } = untilStruck(camp([asleep(1, WEAK), person(2, STILL), asleep(3)]), (after) => !isUp(after, 3) && memoriesOf(npc(after, 2).mind).length > 0);
    const draft = copyState(state);
    draft.contestants[2] = { ...npc(draft, 2), position: HERE, activity: null };
    draft.contestants[3] = { ...npc(draft, 3), activity: null };
    noticeLosses(draft, 3);
    expect(memoriesOf(npc(draft, 3).mind)).toContainEqual(expect.objectContaining({ kind: 'killed-companion', who: 0 }));
    expect(suspects(npc(draft, 3).mind, 0)).toBe(false);
  });
});

describe('someone who slept through it', () => {
  const trustIn = (state: GameState, id: ContestantId) => feelingToward(npc(state, id).mind, 0, state.time).trust;

  it('is changed by finding the body', () => {
    expect(npc(wakeAfterwards([asleep(2)], 2), 2).mind.modifiers).toContainEqual(expect.objectContaining({ kind: 'loss-grieved', cause: { type: 'experience', kind: 'found-companion-killed', who: null } }));
  });

  it('finds the body, and suspects the only one who was there', () => {
    const state = wakeAfterwards([asleep(2)], 2);
    expect(historyOf(state, 2)).toEqual(expect.arrayContaining(['found-body', 'suspected']));
    expect(state.history.find(({ type }) => type === 'suspected')).toMatchObject({
      with: [0, 1],
      reasons: [{ type: 'situation', situation: 'only-one-there', about: 0 }],
    });
  });

  it('is less sure the more others were there', () => {
    const [alone, two, three] = [[2], [2, 3], [2, 3, 4]].map((ids) => trustIn(wakeAfterwards(ids.map((id) => asleep(id)), 2), 2)) as [number, number, number];
    expect(alone).toBeLessThan(two);
    expect(two).toBeLessThan(three);
    expect(three).toBeLessThan(0);
  });

  it('only notices that someone is missing when the body is not near', () => {
    const at = (steps: number) => wakeAfterwards([asleep(2)], 2, { position: { x: HERE.x + steps, y: HERE.y } });
    expect(historyOf(at(RULES.bodyNearSteps), 2)).toContain('found-body');
    const far = at(RULES.bodyNearSteps + 1);
    expect(historyOf(far, 2)).toContain('missed-someone');
    expect(memoriesOf(npc(far, 2).mind).map(({ kind }) => kind)).toEqual(['suspected']);
  });

  it('never knows for certain who did it', () => {
    const { mind } = npc(wakeAfterwards([asleep(2)], 2), 2);
    expect(memoriesOf(mind).map(({ kind }) => kind)).not.toContain('killed-companion');
  });

  it('lets the player notice, at once and when they talk', () => {
    const draft = wakeAfterwards([asleep(2, { mind: { feelings: [feeling(0, 60)] } })], 2);
    expect(draft.companionNews).toMatchObject([{ who: 2, what: 'wary' }]);
    const talk = accept(step(draft, { type: 'talk-to', companion: 2 }));
    expect(JSON.stringify(conversationView(talk))).toMatch(/What do you want|Say it from there|Hands where/);
  });

  it('may leave', () => {
    const draft = wakeAfterwards([asleep(2, TIMID)], 2);
    draft.contestants[0] = { ...playerOf(draft), activity: { action: { type: 'rest' }, startedAt: draft.time, endsAt: draft.time + HOUR } };
    const { state } = playNpcs(draft);
    const left = state.history.find(({ who, type }) => who === 2 && ['parted', 'slipped-away', 'planned-to-leave'].includes(type));
    expect(left?.reasons.length).toBeGreaterThan(0);
  });

  it('does not sleep beside whoever they suspect', () => {
    const slept = (isSuspected: boolean) => {
      const draft = camp([person(1, { fatigue: 15 * HOUR, mind: { feelings: [feeling(0, 100)], weighed: { 'new-day': 1, suspicion: 1 } } })], ASLEEP);
      draft.time = 17 * HOUR;
      if (isSuspected) undergo(draft, 1, 'suspected', 0);
      return playNpcs({ ...draft, contestants: draft.contestants.map((one) => (one.id === 0 ? { ...one, activity: { action: { type: 'sleep', hours: 8 }, startedAt: 12 * HOUR, endsAt: 17 * HOUR + 60 } } : one)) } as GameState).state;
    };
    expect(npc(slept(false), 1).activity?.action.type).toBe('sleep');
    expect(npc(slept(true), 1).activity?.action.type).not.toBe('sleep');
  });
});

describe('striking first', () => {
  const suspicious = (changes: Changes) => {
    const draft = camp([person(1, changes)], {});
    undergo(draft, 1, 'suspected', 0);
    return draft;
  };

  it('is what someone fierce does about a companion they suspect', () => {
    const draft = suspicious(FIERCE);
    expect(typesOf(strikeFirst(draft, 1) ?? [])).toContain('fight-started');
    expect(groupOf(draft, 0)).toBeNull();
    const attacked = draft.history.find(({ type }) => type === 'attacked');
    expect(attacked).toMatchObject({ who: 1, with: [0] });
    expect(attacked?.reasons.length).toBeGreaterThan(0);
  });

  it('is not for those who refuse to kill, who care about them, or who suspect nobody', () => {
    expect(strikeFirst(suspicious({ ...FIERCE, mind: { base: 'pacifist' } }), 1)).toBeNull();
    expect(strikeFirst(suspicious({ ...FIERCE, mind: { ...FIERCE.mind, feelings: [feeling(0, 100)] } }), 1)).toBeNull();
    expect(strikeFirst(camp([person(1, FIERCE)], {}), 1)).toBeNull();
  });
});
