import { describe, expect, it } from 'vitest';
import { playRun, type PlayedStep } from '../../scripts/player.ts';
import {
  CONFIG,
  encounterChoices,
  encounterView,
  simulateGame,
  step,
  type Contestant,
  type ContestantId,
  type EncounterAction,
  type Fight,
  type GameEvent,
  type GameState,
  type Goal,
  type Value,
} from '../../src/sim/index.ts';
import { memoriesOf as memoriesIn } from '../../src/sim/memories.ts';
import { updateContacts } from '../../src/sim/contacts.ts';
import { chooseMove, concludeFight, fightItOut, startFight, takeFightTurn } from '../../src/sim/fight.ts';
import { unite } from '../../src/sim/groups.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { createRng } from '../../src/sim/rng.ts';
import { meet } from '../../src/sim/social/meeting.ts';
import { reflect } from '../../src/sim/lives.ts';
import { bestWeapon, weighAttacking, weighSparing, weighStopping, weighTruce } from '../../src/sim/violence.ts';
import { accept, deepFreeze, FOOD, lived, patchContestant, playerOf, roundTrip } from './helpers.ts';
import {
  arrive, ASLEEP, HERE, HOUR, noticed, person, scene, stageOf, STILL, typesOf, until, type Changes, type Npc,
} from './people.ts';

const DAY = 24 * HOUR;
const LATE = 6 * DAY + HOUR;
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const wants = (kind: Goal['kind'], target: ContestantId | null = null) => ({ kind, target });
/** Attacks anyone, and does not let go. */
const KILLER: Changes = {
  traits: { bold: 95, generous: 5, honest: 5, trusting: 5 },
  mind: { value: 'own-life', goal: wants('survive') },
  ...carrying('axe'),
};
const FAR = { position: { x: 100, y: 100 } };
const dice = (i: number) => createRng(i, 0);
const historyOf = ({ history }: GameState) => history.map(({ who, type }) => `${who} ${type}`);
const memoriesOf = (state: GameState, id: ContestantId) =>
  memoriesIn((state.contestants[id] as Npc).mind).map(({ kind, who }) => `${kind} ${who}`);
const healthOf = (state: GameState, id: ContestantId) => state.contestants[id]?.health as number;

describe('whether someone attacks', () => {
  const score = (changes: Changes, other: Changes = {}, time = 2 * HOUR, more: Npc[] = []) => {
    const draft = scene([person(1, { mind: { value: 'fairness' }, ...changes }), person(2, other), ...more], FAR);
    if (more.length > 0) unite(draft, [2, ...more.map(({ id }) => id)]);
    draft.time = time;
    return weighAttacking(draft, draft.contestants[1] as Npc, draft.contestants[2] as Contestant).score;
  };
  const minded = (value: Value, goal: Goal = wants('truth')) => ({ mind: { value, goal } });

  it('follows from who they are', () => {
    expect(score(KILLER)).toBeGreaterThan(0);
    expect(score({})).toBeLessThan(0);
    expect(score(minded('own-life'))).toBeGreaterThan(score(minded('fairness')));
    expect(score(minded('fairness', wants('survive')))).toBeGreaterThan(score(minded('fairness', wants('refuse'))));
    expect(score(minded('fairness', wants('score', 2)))).toBeGreaterThan(score(minded('fairness', wants('score', 9))));
    expect(score({ mind: { value: 'fairness', outlook: 'take-risks' } })).toBeGreaterThan(score({}));
    for (const trait of ['generous', 'honest', 'trusting'] as const) {
      expect(score({ traits: { [trait]: 90 } })).toBeLessThan(score({ traits: { [trait]: 10 } }));
    }
  });

  it('follows from what they need, what they lived through and how the two compare', () => {
    const fed = { items: [FOOD] };
    expect(score({ nourishedUntil: 0 })).toBeGreaterThan(score({}));
    expect(score({})).toBeGreaterThan(score(fed));
    expect(score({ mind: { value: 'fairness', experiences: [lived('violent-past', -7 * DAY, null, 200)] } })).toBeGreaterThan(0);
    expect(score(carrying('axe'))).toBeGreaterThan(score({}));
    expect(score({}, carrying('pistol'))).toBeLessThan(score({}));
    expect(score({}, { health: 30 })).toBeGreaterThan(score({}));
    expect(score({ health: 30 })).toBeLessThan(score({}));
    expect(score({}, ASLEEP)).toBeGreaterThan(score({}));
    expect(score({}, {}, 2 * HOUR, [person(3)])).toBeLessThan(score({}));
  });

  it('is ruled out by refusing to kill, whatever else', () => {
    const { mind: _, ...rest } = KILLER;
    expect(score({ ...rest, nourishedUntil: 0, mind: { value: 'no-killing', goal: wants('score', 2) } }, ASLEEP, LATE)).toBe(-Infinity);
  });

  it('is less likely in front of everyone, and with friends', () => {
    const at = (steps: number) => {
      const draft = scene([person(1, KILLER), person(2)], FAR);
      draft.sites = [{ id: 0, kind: 'base', position: { x: HERE.x + steps, y: HERE.y }, items: [] }];
      return weighAttacking(draft, draft.contestants[1] as Npc, draft.contestants[2] as Contestant).score;
    };
    expect(at(CONFIG.encounters.baseRange)).toBe(at(CONFIG.encounters.baseRange + 1) + CONFIG.violence.attack.crowd);
    expect(score({ ...KILLER, ties: [{ kind: 'friend', with: 2 }] })).toBe(score(KILLER) + CONFIG.violence.attack.ties.friend);
  });

  it('is recorded with the reasons, and not done to the partner of a companion', () => {
    const draft = scene([person(1, KILLER), person(2)], FAR);
    meet(draft, [1, 2], [1]);
    expect(draft.history[0]).toMatchObject({ who: 1, type: 'attacked', with: [2] });
    expect(draft.history[0]?.reasons.length).toBeGreaterThan(0);
    const kin = (id: ContestantId): Changes => ({ ties: [{ kind: 'partner', with: id }], mind: { feelings: [{ toward: id, affection: 80, trust: 80, fear: 0 }] } });
    const family = scene([person(1, KILLER), person(2, kin(3)), person(3, kin(2))], FAR);
    unite(family, [1, 2]);
    meet(family, [1, 3], [1]);
    expect(family.fights).toEqual([]);
  });
});

describe('a blow', () => {
  /** Many first blows of the same kind. */
  function blows(attacker: Changes, victim: Changes = {}, isSurprise = false, tries = 2000) {
    const results = Array.from({ length: tries }, (_, i) => {
      const draft = scene([person(1, attacker), person(2, victim)], FAR);
      draft.rng = dice(i);
      const fight = startFight(draft, 1, 2, isSurprise);
      const before = healthOf(draft, 2);
      takeFightTurn(draft, fight, 1, { type: 'attack' }, []);
      return before - healthOf(draft, 2);
    });
    const hits = results.filter((damage) => damage > 0);
    return { hit: (100 * hits.length) / tries, damage: hits.reduce((a, b) => a + b, 0) / hits.length, most: Math.max(...results) };
  }
  const skilled = (fighting: number) => ({ ...carrying('knife'), stats: { conversation: 5, fighting, survival: 5 } });

  it('depends on the weapon, skill, condition and surprise', () => {
    const { knife, axe } = CONFIG.fighting.weapons;
    const usual = blows(carrying('knife'));
    expect(Math.abs(usual.hit - knife.hit)).toBeLessThan(3);
    expect(Math.abs(usual.damage - knife.damage)).toBeLessThan(1);
    expect(Math.abs(blows(carrying('axe')).damage - axe.damage)).toBeLessThan(1);
    expect(blows({}).damage).toBeLessThan(usual.damage);
    expect(blows(skilled(9)).hit).toBeGreaterThan(usual.hit + 5);
    expect(blows(skilled(9)).damage).toBeGreaterThan(usual.damage);
    const weak = blows({ ...carrying('knife'), health: 15, fatigue: 30 * HOUR });
    expect(weak.hit).toBeLessThan(usual.hit - 10);
    expect(weak.damage).toBeLessThan(usual.damage);
    expect(blows(carrying('knife'), {}, true).hit).toBeGreaterThan(usual.hit + 10);
  });

  it('never kills someone healthy, however strong it is', () => {
    const strongest = { ...carrying('axe'), stats: { conversation: 5, fighting: 10, survival: 5 } };
    const weakest = { stats: { conversation: 5, fighting: 1, survival: 5 } };
    expect(blows(strongest, weakest).most).toBeLessThanOrEqual(CONFIG.fighting.mostDamagePercent);
    expect(blows(strongest, weakest, true).most).toBe(CONFIG.fighting.critical.mostDamagePercent);
    expect(CONFIG.fighting.critical.mostDamagePercent).toBeLessThan(CONFIG.npc.restBelowHealthPercent);
    expect(CONFIG.fighting.mostDamagePercent).toBeLessThan(CONFIG.npc.restBelowHealthPercent);
  });

  it('uses up shots, after which the gun is only good as a club', () => {
    const draft = scene([person(1, carrying('knife', 'pistol')), person(2, { health: 10_000, maxHealth: 10_000 })], FAR);
    let fight = startFight(draft, 1, 2, false);
    expect(fight.inHand).toEqual(['pistol', null]);
    const { pistol } = CONFIG.fighting.shots;
    const left = () => draft.contestants[1]?.items[1]?.shots;
    for (let shot = 1; shot <= pistol; shot++) {
      ({ fight } = takeFightTurn(draft, fight, 1, { type: 'attack' }, []));
      expect(left()).toBe(pistol - shot);
    }
    ({ fight } = takeFightTurn(draft, fight, 1, { type: 'attack' }, []));
    expect(left()).toBe(0);
    expect(bestWeapon(draft.contestants[1] as Contestant)).toBe('knife');
    draft.contestants[2] = person(2);
    expect(chooseMove(draft, fight, 1).move).toEqual({ type: 'use-weapon', weapon: 'knife' });
  });
});

describe('ending a fight', () => {
  const fight: Fight = {
    between: [1, 2], isSurprise: false, turns: 4, inHand: ['knife', 'knife'], hasPleaded: [false, false], offer: null,
  };
  const knife = carrying('knife');
  const stopping = (changes: Changes, id: 1 | 2 = 1, time = 2 * HOUR) =>
    weighStopping(person(id, { ...knife, ...changes }), person(3 - id, knife), fight, time).score;

  it('is up to how badly it goes and who they are', () => {
    const { hurtBelow } = CONFIG.violence.stop;
    expect(stopping({ health: 20 })).toBeGreaterThan(stopping({ health: hurtBelow }));
    expect(stopping({ health: 20 })).toBeGreaterThan(0);
    expect(stopping({ traits: { bold: 10 } })).toBeGreaterThan(stopping({ traits: { bold: 90 } }));
    expect(stopping({ mind: { goal: wants('score', 2) } })).toBeLessThan(stopping({ mind: { goal: wants('home') } }));
    expect(stopping({}, 2)).toBeGreaterThan(stopping({}, 1));
    expect(stopping({}, 1, LATE)).toBeLessThan(stopping({}));
  });

  it('by a truce is easier to agree to for food, from a good speaker, and for those loath to kill', () => {
    const agreeing = (changes: Changes, withFood = false, conversation = 5, between: Fight['between'] = [1, 2]) =>
      weighTruce(
        person(1, { ...knife, mind: { value: 'family' }, ...changes }),
        person(2, { ...knife, stats: { conversation, fighting: 5, survival: 5 } }), { ...fight, between }, withFood, 2 * HOUR,
      ).score;
    expect(agreeing({}, true)).toBeGreaterThan(agreeing({}));
    expect(agreeing({}, false, 9)).toBeGreaterThan(agreeing({}, false, 2));
    // They never attack, so they are always the one who was attacked.
    expect(agreeing({ mind: { value: 'no-killing' } }, false, 5, [2, 1])).toBeGreaterThan(0);
    expect(agreeing({ mind: { value: 'family', goal: wants('score', 2) } }, true, 10)).toBeLessThan(0);
    const gain = (changes: Changes) => agreeing(changes, true) - agreeing(changes);
    expect(gain({ items: [] })).toBeGreaterThan(gain({ items: [FOOD] }));
  });

  it('spares the beaten only if the winner is that kind of person', () => {
    const beaten = person(2, { health: CONFIG.violence.spare.belowPercent - 1 });
    const spares = (changes: Changes, other = beaten) => weighSparing(person(1, changes), other).isYes;
    expect(spares({})).toBe(true);
    expect(spares({}, person(2, { health: CONFIG.violence.spare.belowPercent }))).toBe(false);
    expect(spares({ mind: { value: 'own-life' } })).toBe(false);
    expect(spares({ mind: { value: 'own-life' }, traits: { generous: 90 } })).toBe(true);
    expect(spares({ mind: { goal: wants('score', 2) } })).toBe(false);
  });

  it('comes in the end even if neither ever gives in', () => {
    const draft = scene([person(1, { health: 9999, maxHealth: 9999 }), person(2, { health: 9999, maxHealth: 9999 })], FAR);
    let turn = { fight: startFight(draft, 1, 2, false), ending: null } as ReturnType<typeof takeFightTurn>;
    let turns = 0;
    while (!turn.ending) turn = takeFightTurn(draft, turn.fight, (turns++ % 2 === 0 ? 2 : 1), { type: 'attack' }, []);
    expect(turns).toBe(CONFIG.fighting.mostTurns);
    expect(turn.ending.end).toBe('broke-off');
    concludeFight(draft, turn.fight, turn.ending);
    expect(historyOf(draft)).toEqual(['1 broke-off', '2 broke-off']);
  });

  it('by running gets them out of the way, and can fail', () => {
    const ends = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const draft = scene([person(1), person(2)], FAR);
      draft.rng = dice(i);
      const { ending } = takeFightTurn(draft, startFight(draft, 1, 2, false), 2, { type: 'flee' }, []);
      ends.add(ending?.end ?? 'none');
      const { activity } = draft.contestants[2] as Contestant;
      expect(activity?.action.type).toBe(ending ? 'flee' : undefined);
      if (ending) expect(activity?.to).not.toEqual(HERE);
    }
    expect([...ends].sort()).toEqual(['flight', 'none']);
  });
});

describe('fights between others', () => {
  const run = (attacker: Changes, victim: Changes, isSurprise = false, more: Npc[] = [], player: Partial<Contestant> = FAR) => {
    const outcomes = Array.from({ length: 60 }, (_, i) => {
      const draft = scene([person(1, attacker), person(2, victim), ...more], player);
      draft.rng = dice(i);
      if (more.length > 0) unite(draft, [2, ...more.map(({ id }) => id)]);
      const events = fightItOut(draft, 1, 2, isSurprise);
      return { draft, events, record: draft.fights[0] };
    });
    const withEnd = (end: string) => outcomes.find(({ record }) => record?.end === end && record.by === 1);
    return { outcomes, killed: withEnd('death') as (typeof outcomes)[number] };
  };

  it('end, and leave the winner with everything the other had', () => {
    const { outcomes, killed } = run(KILLER, { ...carrying('bat', 'bread'), health: 40 });
    expect(outcomes.every(({ record }) => record !== undefined)).toBe(true);
    const { draft, events } = killed;
    expect(draft.contestants[2]).toMatchObject({ health: 0, items: [], death: { cause: 'killed', by: 1, weapon: 'axe', time: draft.time } });
    expect(draft.contestants[1]?.items.map(({ type }) => type)).toEqual(['axe', 'bat', 'bread']);
    expect(events).toEqual([{ type: 'died', contestantId: 2, cause: 'killed', by: 1, weapon: 'axe' }]);
    expect(draft.history.at(-1)).toMatchObject({ who: 1, type: 'killed', with: [2], item: 'axe' });
    expect(memoriesOf(draft, 1)).toContain('death 2');
  });

  it('start with the attacker only if it is a surprise', () => {
    // Someone with no fight left in them runs at once if there is no talking to the attacker.
    const killer = { ...KILLER, isKiller: true } as const;
    const timid = { health: 30, traits: { bold: 5 }, stats: { conversation: 1, fighting: 5, survival: 5 } };
    const shortest = (isSurprise: boolean) => Math.min(...run(killer, timid, isSurprise).outcomes.map(({ record }) => record?.turns ?? 0));
    const untouched = (isSurprise: boolean) => run(killer, timid, isSurprise).outcomes.filter(({ draft, record }) => record?.turns === 1 && healthOf(draft, 2) === 30);
    expect(shortest(false)).toBe(1);
    expect(untouched(false).length).toBeGreaterThan(0);
    expect(untouched(true)).toEqual([]);
  });

  it('are remembered by the victim and those with them, according to character', () => {
    // Near enough to see it, but not to take part.
    const position = { x: HERE.x + CONFIG.fighting.joinRange + 1, y: HERE.y };
    const brave = person(3, { position, traits: { bold: 90 }, mind: { value: 'family' } });
    const timid = person(4, { position, traits: { bold: 10 }, mind: { value: 'family' } });
    const asleep = person(5, { ...ASLEEP, position });
    const { killed: { draft } } = run(KILLER, { health: 40 }, false, [brave, timid, asleep]);
    for (const id of [3, 4]) {
      expect(memoriesOf(draft, id)).toEqual(expect.arrayContaining(['attacked-companion 1', 'killed-companion 1', 'death 2']));
    }
    expect(memoriesOf(draft, 5)).not.toContain('killed-companion 1');
    expect(draft.contestants[3]?.mind?.goal).toEqual(wants('score', 1));
    expect(draft.contestants[4]?.mind?.goal.kind).toBe('truth');
    // They took no part in it.
    expect([healthOf(draft, 3), healthOf(draft, 4)]).toEqual([100, 100]);
  });

  it('give up a score once it is settled', () => {
    const avenger = { ...KILLER, mind: { value: 'own-life', goal: wants('score', 2) } } as const;
    const { killed: { draft } } = run(avenger, { health: 30 });
    reflect(draft, 1);
    expect(draft.contestants[1]?.mind?.goal.target).toBeNull();
    expect(draft.history.at(-1)).toMatchObject({ who: 1, type: 'changed-goal', reasons: [{ memory: 'death', of: 2 }] });
  });

  it('are heard by the player if someone fires a gun, near enough and awake', () => {
    const { range, near } = CONFIG.fighting.shotsHeard;
    const heard = (steps: number, player: Partial<Contestant> = {}, weapon: PlainItemType = 'pistol') =>
      run({ ...KILLER, ...carrying(weapon) }, {}, true, [], { position: { x: HERE.x + steps, y: HERE.y }, ...player })
        .outcomes[0]?.events.filter(({ type }) => type === 'heard-shots');
    expect(heard(near)).toEqual([{ type: 'heard-shots', contestantId: 0, direction: 'west', isNear: true }]);
    expect(heard(near, {}, 'automatic')).toHaveLength(1);
    expect(heard(near, {}, 'crossbow')).toEqual([]);
    expect(heard(range)).toMatchObject([{ isNear: false }]);
    expect(heard(range + 1)).toEqual([]);
    expect(heard(near, ASLEEP)).toEqual([]);
    expect(heard(near, {}, 'knife')).toEqual([]);
  });
});

describe('a fight with the player', () => {
  const started = (events: readonly GameEvent[]) => events.find(({ type }) => type === 'fight-started');
  /** A fight that the other person has just begun, with the player to move. */
  const attacked = (player: Partial<Contestant> = {}) =>
    arrive(scene([person(1, { ...KILLER, items: [...KILLER.items ?? [], FOOD, FOOD] })], player), 1, noticed(0, 1));

  it('begins with a blow if they were not noticed, and with the player to move if they were', () => {
    const open = attacked();
    expect(typesOf(open.events)).toEqual(['contact', 'encounter', 'fight-started']);
    expect(started(open.events)).toMatchObject({ by: 'them', isSurprise: false });
    expect(playerOf(open.state).health).toBe(100);
    // Without food of their own they would threaten the player for it.
    const hidden = arrive(scene([person(1, { ...KILLER, items: [...KILLER.items ?? [], FOOD] })]), 1, noticed(1));
    expect(typesOf(hidden.events)).toEqual(['encounter', 'fight-started', 'struck']);
    expect(started(hidden.events)).toMatchObject({ by: 'them', isSurprise: true });
    expect(hidden.state.history[0]).toMatchObject({ who: 1, type: 'attacked', with: [0] });
  });

  it('wakes a sleeper, who is told what woke them', () => {
    const { state, events } = arrive(scene([person(1, KILLER)], ASLEEP), 1, noticed(1));
    expect(typesOf(events)).toEqual(['interrupted', 'encounter', 'fight-started', 'struck']);
    expect(events[0]).toMatchObject({ action: 'sleep' });
    expect(playerOf(state).activity).toBeNull();
    expect(stageOf(state)).toBe('fight');
  });

  it('can start at the base, where nothing else does', () => {
    const start = scene([person(1, { ...KILLER, mind: { value: 'own-life', goal: wants('score', 0) } })]);
    start.sites = [{ id: 0, kind: 'base', position: HERE, items: [] }];
    expect(stageOf(arrive(start, 1, noticed(0, 1)).state)).toBe('fight');
  });

  it('offers weapons, food and words, and says how it stands', () => {
    const { state } = attacked({ items: [createItem('knife'), createItem('pistol'), createItem('knife'), FOOD] });
    expect(encounterChoices(state)).toEqual([
      { type: 'attack' }, { type: 'use-weapon', weapon: 'knife' }, { type: 'use-weapon', weapon: null },
      { type: 'give-food' }, { type: 'talk' }, { type: 'flee' },
    ]);
    expect(encounterView(state)).toMatchObject({
      stage: 'fight', weapon: 'axe', fight: { round: 1, inHand: 'pistol', shots: CONFIG.fighting.shots.pistol, offer: null },
    });
    const changed = step(state, { type: 'use-weapon', weapon: 'knife' });
    expect(changed.ok && changed.events[0]).toMatchObject({ type: 'changed-weapon', by: 'you', weapon: 'knife' });
    if (stageOf(changed.state) === 'fight') {
      expect(encounterView(changed.state)?.fight).toMatchObject({ round: 2, inHand: 'knife', shots: null });
    }
    expect(step(state, { type: 'use-weapon', weapon: 'axe' })).toMatchObject({ ok: false, reason: 'not-a-choice' });
    expect(step(state, { type: 'accept-truce' })).toMatchObject({ ok: false, reason: 'not-a-choice' });
  });

  it('takes no time, and each blow says who struck and what it cost the player', () => {
    const { state } = attacked({ items: [createItem('knife')] });
    const result = step(state, { type: 'attack' });
    if (!result.ok) throw new Error(result.reason);
    expect(result.state.time).toBe(state.time);
    const [mine, theirs] = result.events.filter((event) => event.type === 'struck');
    expect(mine).toMatchObject({ by: 'you', weapon: 'knife', damage: null });
    expect(theirs).toMatchObject({ by: 'them', weapon: 'axe', damage: 100 - playerOf(result.state).health });
  });

  it('ends for the player when they are killed, with who and what', () => {
    const { state } = attacked({ health: 5 });
    const dead = until(state, { type: 'talk' }, (after) => after.outcome !== null);
    expect(dead.ok && dead.events.slice(-2)).toMatchObject([
      { type: 'died', cause: 'killed', by: 1, weapon: 'axe' }, { type: 'ended', outcome: 'died' },
    ]);
    expect(playerOf(dead.state).death).toMatchObject({ cause: 'killed', by: 1, weapon: 'axe' });
    expect(dead.state.encounter).toBeNull();
  });

  it('can be left, or fail to be', () => {
    const { state } = attacked();
    const away = until(state, { type: 'flee' }, (after) => after.encounter === null && after.outcome === null);
    expect(away.ok && away.events).toContainEqual(expect.objectContaining({ type: 'encounter-over', how: 'fled' }));
    expect(playerOf(away.state).position).not.toEqual(HERE);
    const stuck = until(state, { type: 'flee' }, (after) => after.encounter !== null);
    expect(stuck.ok && stuck.events[0]).toMatchObject({ type: 'flee-failed', by: 'you' });
  });

  it('can be talked down, with food changing hands only if they agree', () => {
    const start = (goal: Goal, items = [FOOD]) => {
      const draft = scene([person(1, { health: 50, traits: { generous: 80 }, mind: { value: 'family', goal } }), person(2)], { items });
      const fight = startFight(draft, 1, 0, false);
      draft.encounter = { other: 1, stage: 'fight', isWatched: true, cameToTalk: false, asked: [], fight };
      return deepFreeze(draft) as GameState;
    };
    const yes = step(start(wants('home')), { type: 'give-food' });
    expect(yes.ok && yes.events).toMatchObject([
      { type: 'truce-offered', by: 'you', withFood: true }, { type: 'encounter-over', how: 'truce' },
    ]);
    expect(yes.state.contestants.map(({ items }) => items.length)).toEqual([0, 1, 0]);
    expect(historyOf(yes.state)).toEqual(['1 made-peace']);
    expect(memoriesOf(yes.state, 1)).toContain('made-peace 0');
    const no = step(start(wants('score', 0)), { type: 'give-food' });
    expect(no.ok && typesOf(no.events).slice(0, 2)).toEqual(['truce-offered', 'truce-refused']);
    expect(playerOf(no.state).items).toEqual([FOOD]);
  });

  it('can be ended by the other, which is up to the player', () => {
    const draft = scene([person(1, { health: 20, ...carrying('bread'), stats: { conversation: 10, fighting: 5, survival: 5 } }), person(2)], carrying('knife'));
    const fight = startFight(draft, 1, 0, false);
    draft.encounter = { other: 1, stage: 'fight', isWatched: true, cameToTalk: false, asked: [], fight };
    const asked = until(deepFreeze(draft) as GameState, { type: 'use-weapon', weapon: null }, (_, events) =>
      events.some((event) => event.type === 'truce-offered'));
    expect(asked.ok && asked.events.at(-1)).toMatchObject({ type: 'truce-offered', by: 'them', withFood: true });
    expect(encounterView(asked.state)?.fight?.offer).toBe('food');
    expect(encounterChoices(asked.state)).toContainEqual({ type: 'accept-truce' });
    const agreed = step(asked.state, { type: 'accept-truce' });
    expect(agreed.ok && agreed.events).toMatchObject([{ type: 'encounter-over', how: 'truce' }]);
    expect(playerOf(agreed.state).items.map(({ type }) => type)).toEqual(['knife', 'bread']);
    // Anything else is a no.
    const refused = until(asked.state, { type: 'attack' }, (after) => after.encounter?.stage === 'fight');
    expect(encounterChoices(refused.state)).not.toContainEqual({ type: 'accept-truce' });
  });

  it('leaves a winner to choose what to take, one thing at a time', () => {
    const { state } = arrive(scene([person(1, { ...STILL, ...ASLEEP, health: 5, ...carrying('axe', 'bread', 'rope') }), person(2, STILL)], carrying('pistol')), 0, noticed(0));
    const won = until({ ...state, sightings: [] }, { type: 'attack' }, (after) => after.encounter?.stage === 'spoils');
    expect(won.ok && typesOf(won.events)).toEqual(['fight-started', 'struck', 'you-killed']);
    expect(encounterView(won.state)).toMatchObject({ stage: 'spoils', doing: 'dead', spoils: [{ type: 'axe' }, { type: 'bread' }, { type: 'rope' }] });
    expect(encounterChoices(won.state)).toEqual([
      { type: 'take', item: 0 }, { type: 'take', item: 1 }, { type: 'take', item: 2 }, { type: 'walk-away' },
    ]);
    const one = step(won.state, { type: 'take', item: 1 });
    expect(one.ok && one.events).toMatchObject([{ type: 'took', item: { type: 'bread' } }]);
    expect(playerOf(one.state).items.map(({ type }) => type)).toEqual(['pistol', 'bread']);
    expect(step(one.state, { type: 'take', item: 2 })).toMatchObject({ reason: 'not-a-choice' });
    const done = step(one.state, { type: 'walk-away' });
    expect(done.ok && done.events).toMatchObject([{ type: 'encounter-over', how: 'killed' }]);
    expect(done.state.contestants[1]?.items).toHaveLength(2);
    // Taking the last thing is the end of it as well.
    let state2 = won.state;
    for (let i = 0; i < 3; i++) state2 = accept(step(state2, { type: 'take', item: 0 }));
    expect(state2.encounter).toBeNull();
  });

  it('can win the run', () => {
    const { state } = arrive(scene([person(1, { ...ASLEEP, health: 3, ...carrying('axe') })], carrying('pistol')), 0, noticed(0));
    const won = until(state, { type: 'attack' }, (after) => after.outcome !== null);
    expect(won.state).toMatchObject({ outcome: 'sole-survivor', encounter: null });
  });
});

describe('news of a killing', () => {
  it('is read out at dawn as a name and nothing else', () => {
    const draft = scene([person(1, KILLER), person(2, { health: 5 }), person(3, { position: { x: 60, y: 60 } })], { ...FAR, ...ASLEEP, collar: 'disarmed' });
    draft.time = DAY - 2 * HOUR;
    draft.contestants[0] = { ...playerOf(draft), activity: null };
    draft.contestants[2] = patchContestant(draft, 2, { health: 0, death: { cause: 'killed', time: draft.time, by: 1, weapon: 'axe' } }).contestants[2] as Contestant;
    const { events } = step(draft, { type: 'sleep', hours: 3 }) as { events: GameEvent[] };
    const dawn = events.find(({ type }) => type === 'dawn');
    expect(dawn).toMatchObject({ dead: [2] });
    expect(JSON.stringify(dawn)).not.toMatch(/killed|axe|"by"/);
  });

  it('is told by those who were attacked, if asked', () => {
    const draft = scene([person(1, { traits: { trusting: 95 } }), person(2, { age: 61, sex: 'male' })]);
    const experiences = [lived('killed-companion', HOUR, 2)];
    draft.contestants[1] = person(1, { traits: { trusting: 95 }, mind: { experiences } });
    draft.encounter = { other: 1, stage: 'talk', isWatched: false, cameToTalk: false, asked: [], fight: null };
    const result = step(draft, { type: 'ask-seen' });
    expect(result.ok && result.events[0]).toMatchObject({
      type: 'told-seen', seen: { kind: 'attacker', sex: 'male', apparentAge: 60, hasKilled: true, time: HOUR },
    });
  });
});

describe('whole runs', () => {
  const runs = Array.from({ length: 10 }, (_, seed) => simulateGame(seed));

  it('have fights that end, each with a cause, and deaths that match them', () => {
    const ends = new Set<string>();
    for (const { fights, contestants, history } of runs) {
      expect(fights.length).toBeGreaterThan(5);
      for (const { between: [a, b], turns, end, by, time, sides, dead } of fights) {
        ends.add(end);
        expect(turns).toBeGreaterThan(0);
        expect(turns).toBeLessThanOrEqual((CONFIG.fighting.mostTurns * (sides?.flat().length ?? 2)) / 2);
        const cause = history.find((entry) => entry.who === a && entry.type === 'attacked' && entry.time === time && entry.with.includes(b));
        expect(cause?.reasons.length).toBeGreaterThan(0);
        expect(contestants[a]?.mind?.value).not.toBe('no-killing');
        const loser = contestants[by === a ? b : a] as Contestant;
        for (const id of dead ?? []) {
          const killer = contestants[id]?.death?.by as ContestantId;
          expect(contestants[id]?.death).toMatchObject({ cause: 'killed', time });
          expect(sides?.findIndex((side) => side.includes(killer))).toBe(sides?.[0]?.includes(id) ? 1 : 0);
        }
        if (end === 'death' && !sides) expect(loser.death).toMatchObject({ cause: 'killed', by, time });
      }
      const killings = fights.reduce((sum, { end, dead }) => sum + (dead ? dead.length : end === 'death' ? 1 : 0), 0);
      expect(contestants.filter(({ death }) => death?.cause === 'killed')).toHaveLength(killings);
      const decided = history.filter(({ type }) => ['fled', 'offered-peace', 'made-peace'].includes(type));
      expect(decided.every(({ reasons }) => reasons.length > 0)).toBe(true);
    }
    expect([...ends]).toEqual(expect.arrayContaining(['death', 'flight', 'truce']));
  });

  it('lose nothing in a fight: what the dead carried goes to someone', () => {
    for (const { contestants } of runs) {
      const robbed = contestants.filter(({ death }) => death?.cause === 'killed');
      expect(robbed.every(({ items }) => items.length === 0)).toBe(true);
    }
  });

  it('go on the same from any point in a fight', { timeout: 30_000 }, () => {
    const rest = (steps: PlayedStep[], from: number): GameState =>
      steps.slice(from).reduce((state, { action }) => roundTrip(accept(step(state, action))), roundTrip((steps[from] as PlayedStep).before));
    for (let seed = 40; ; seed++) {
      const steps = [...playRun(seed)];
      const middle = steps.findIndex(({ before }) => before.encounter?.stage === 'fight');
      if (middle < 0) continue;
      expect(rest(steps, middle)).toStrictEqual(steps.at(-1)?.after);
      break;
    }
  });

  it('put the player in front of someone only when both are there', () => {
    const draft = scene([person(1), person(2)], ASLEEP);
    updateContacts(draft, 1);
    expect(draft.encounter).toBeNull();
    const action: EncounterAction = { type: 'attack' };
    expect(step({ ...draft, contestants: draft.contestants.map((c) => ({ ...c, activity: null })) }, action)).toMatchObject({ reason: 'no-encounter' });
  });
});
