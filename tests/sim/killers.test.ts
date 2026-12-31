import { describe, expect, it, onTestFinished } from 'vitest';
import {
  CONFIG,
  encounterView,
  isAlive,
  knownKillers,
  simulateGame,
  step,
  type Contestant,
  type DraftState,
  type GameState,
} from '../../src/sim/index.ts';
import { collapse, previewRest, previewSleep, wake } from '../../src/sim/actions.ts';
import { weighReaction } from '../../src/sim/alarm.ts';
import { setUpGame } from '../../src/sim/game.ts';
import { createItem } from '../../src/sim/items.ts';
import { makeKiller, weighBreakingOff, weighKilling } from '../../src/sim/killers.ts';
import { decide } from '../../src/sim/npc.ts';
import { viewOf } from '../../src/sim/npc/view.ts';
import { drawKillers } from '../../src/sim/prowling.ts';
import { createRng } from '../../src/sim/rng.ts';
import { weighJoining } from '../../src/sim/social/joining.ts';
import { weighTalking } from '../../src/sim/talking.ts';
import { weighAttacking, weighTruce } from '../../src/sim/violence.ts';
import { deepFreeze, FOOD, patchContestant, WEAPON } from './helpers.ts';
import { arrive, ASLEEP, HERE, HOUR, noticed, person, scene, STILL, talking, typesOf, type Changes, type Npc } from './people.ts';

const RULES = CONFIG.killers;
const CAUTIOUS = RULES.cautiousHours * HOUR;
const FAR_OFF: Changes = { position: { x: 90, y: 90 }, ...STILL };
/** With the killers past their first, cautious hours. */
const later = (people: Npc[], player: Partial<Contestant> = {}): DraftState => ({ ...scene(people, player), time: CAUTIOUS });
const DAY = 24 * HOUR;
const killersOf = ({ contestants }: GameState) => contestants.filter(({ isKiller }) => isKiller);
const killer = (id: number, { mind, ...changes }: Changes = {}): Npc => {
  const made = makeKiller(person(id), createRng(1, 0)) as Npc;
  return { ...made, items: [createItem('axe')], ...changes, mind: { ...made.mind, ...mind } };
};
const starts = Array.from({ length: 200 }, (_, seed) => setUpGame(seed));

describe('who the killers are', () => {
  it('is one to three people, about as often as the config says', () => {
    const counts = [0, 0, 0, 0];
    for (const start of starts) counts[killersOf(start).length]!++;
    expect(counts.reduce((sum, one) => sum + one, 0)).toBe(starts.length);
    expect(counts[0]).toBe(0);
    for (const { type, weight } of RULES.number) {
      expect(Math.abs((100 * (counts[type] as number)) / starts.length - weight)).toBeLessThan(12);
    }
  });

  it('is never the player, nor anyone with a partner or relative', () => {
    for (const start of starts) {
      for (const { id, ties } of killersOf(start)) {
        expect(id).not.toBe(start.playerId);
        expect(ties.filter(({ kind }) => kind === 'partner' || kind === 'family')).toEqual([]);
      }
    }
  });

  it('comes with a real weapon in place of their item, skill in fighting and more health than usual', () => {
    const real: string[] = RULES.weapons.map(({ type }) => type);
    for (const { items, stats, health, maxHealth } of starts.flatMap(killersOf)) {
      expect(items.filter(({ kind }) => kind !== 'food').map(({ type }) => real.includes(type))).toEqual([true]);
      expect(stats.fighting).toBe(RULES.fighting);
      expect(health).toBe(maxHealth);
      expect(maxHealth).toBeGreaterThanOrEqual(RULES.maxHealth.min);
      expect(maxHealth).toBeLessThanOrEqual(RULES.maxHealth.max);
    }
  });

  it('changes nothing else about the start', () => {
    onTestFinished(() => void Object.assign(RULES, { isOn: true }));
    Object.assign(RULES, { isOn: false });
    for (const start of starts.slice(0, 20)) {
      const without = setUpGame(start.seed);
      const chosen = new Set(killersOf(start).map(({ id }) => id));
      const others = ({ contestants }: GameState) => contestants.filter(({ id }) => !chosen.has(id));
      expect(others(start)).toEqual(others(without));
      expect({ ...start, contestants: [] }).toEqual({ ...without, contestants: [] });
    }
  });
});

describe('whom they attack', () => {
  const attacks = (other: Contestant, more: Npc[] = [], setUp: (draft: DraftState) => void = () => {}) => {
    const draft = later([killer(1), other as Npc, ...more]);
    setUp(draft);
    return weighAttacking(draft, draft.contestants[1] as Npc, other).isYes;
  };

  it('is anyone who is not too strong for them', () => {
    expect(attacks(person(2))).toBe(true);
    expect(attacks(person(2, { items: [createItem('automatic')], stats: { conversation: 5, fighting: 10, survival: 5 } }))).toBe(false);
  });

  it('is someone they seem stronger than by as much as the config says', () => {
    const me = killer(1);
    const at = (perHealth: number) => {
      const other = person(2, { items: [createItem('axe')], health: perHealth, maxHealth: perHealth });
      return weighKilling(later([me, other]), me, other);
    };
    const verdicts = Array.from({ length: 60 }, (_, i) => at(50 + i * 10));
    expect(new Set(verdicts.map(({ isYes }) => isYes)).size).toBe(2);
    for (const { isYes, score } of verdicts) expect(isYes).toBe(score >= 0);
  });

  it('is nobody at all in the first hours', () => {
    expect(attacks(person(2), [], (draft) => void (draft.time = CAUTIOUS - 1))).toBe(false);
  });

  it('is nobody while they are hurt enough to break off a fight', () => {
    const at = (health: number) => {
      const draft = later([killer(1, { health, maxHealth: 100 }), person(2, ASLEEP)]);
      return weighKilling(draft, draft.contestants[1] as Npc, draft.contestants[2] as Npc).isYes;
    };
    expect([at(RULES.breakOffPercent), at(RULES.breakOffPercent - 1)]).toEqual([true, false]);
  });

  it('is not someone at the base', () => {
    const atBase = (draft: DraftState) => void (draft.sites = [{ id: 0, kind: 'base', position: HERE } as DraftState['sites'][number]]);
    expect(attacks(person(2), [], atBase)).toBe(false);
  });

  it('is sooner someone asleep, and less soon someone with company', () => {
    const score = (changes: Changes, isTogether = false) => {
      const draft = later([killer(1), person(2, changes), person(3)]);
      if (isTogether) draft.groups = [{ members: [2, 3], leader: 2 } as DraftState['groups'][number]];
      return weighKilling(draft, draft.contestants[1] as Npc, draft.contestants[2] as Npc).score;
    };
    expect(score(ASLEEP)).toBeGreaterThan(score({}));
    expect(score({}) - score({}, true)).toBeCloseTo(RULES.perCompanion);
  });
});

describe('what they never do', () => {
  const me = killer(1);

  it('travel with anyone, nor does anyone with them', () => {
    expect(weighJoining(me, [person(2)], HOUR).isYes).toBe(false);
    expect(weighJoining(person(2), [person(3), me], HOUR).reasons).toEqual([{ type: 'situation', situation: 'known-killer', about: 1 }]);
  });

  it('talk', () => {
    expect(weighTalking(me, person(2), HOUR, [{ points: 1000, reason: { type: 'need', need: 'no-food' } }]).isYes).toBe(false);
  });

  it('stop for a truce, not even badly hurt and offered food', () => {
    const start = scene([killer(1, { health: 1, items: [] }), person(2, { items: [FOOD] })]);
    const [, hurt, other] = start.contestants as [Contestant, Npc, Npc];
    expect(weighTruce(hurt, other, { between: [1, 2] } as never, true, start.time).isYes).toBe(false);
  });

  it('take fright when spoken to', () => {
    const by = person(2, { items: [WEAPON] });
    expect(weighReaction(me, { by, how: 'call-out', wasAsleep: true } as never, HOUR).reaction).toBe('raises-weapon');
  });

  it('fight on below the share of health in the config', () => {
    const at = (health: number) => weighBreakingOff(killer(1, { health, maxHealth: 100 }), person(2)).isYes;
    expect([at(RULES.breakOffPercent), at(RULES.breakOffPercent - 1)]).toEqual([false, true]);
  });
});

describe('how they recover', () => {
  const NIGHT = 22 * HOUR;
  const hurt: Changes = { health: 50, maxHealth: 150, fatigue: 30 * HOUR, items: [FOOD] };
  const me = killer(1, hurt);
  const { isKiller: _, ...other } = me;
  const asleepFor = (one: Npc, hours: number): Npc => ({
    ...one,
    activity: { action: { type: 'sleep', hours }, startedAt: 0, endsAt: hours * HOUR },
  });
  const rested = (one: Npc, hours: number) => {
    const { contestant } = wake(asleepFor(one, hours), hours * HOUR);
    return { health: contestant.health, fatigue: contestant.fatigue };
  };

  it.each([1, 3, 4, 5])('is by %i hours of sleep as much as others by twice as many', (hours) => {
    expect(rested(me, hours)).toEqual(rested(other, 2 * hours));
    expect(previewSleep(me, 0, hours).healed).toBe(previewSleep(other, 0, 2 * hours).healed);
  });

  it('is by a rest twice as much as others', () => {
    expect(previewRest(other, 0).healed).toBe(CONFIG.rest.healing);
    expect(previewRest(me, 0).healed).toBe(2 * CONFIG.rest.healing);
  });

  it('is not at all while they starve', () => {
    const starving = { ...me, nourishedUntil: 0 };
    expect(previewRest(starving, 0)).toEqual({ healed: 0, blockedBy: 'starving' });
    expect(previewSleep(starving, 0, 4)).toMatchObject({ healed: 0, blockedBy: 'starving' });
  });

  it.each([13, 15, 17])('takes half the hours of sleep, rounded up, after %i hours awake', (awake) => {
    const hoursChosen = (one: Npc) => {
      const draft = { ...scene([{ ...one, fatigue: awake * HOUR }]), time: NIGHT };
      const { action } = decide(viewOf(draft, 1), one.mind, createRng(1, 0));
      if (action.type !== 'sleep') throw new Error(`Chose ${action.type}`);
      return action.hours;
    };
    expect(hoursChosen(me)).toBe(Math.ceil(hoursChosen(other) / 2));
  });

  it('takes half as long after a collapse', () => {
    const lengthOf = (one: Npc) => collapse({ ...one, health: one.maxHealth }, 0).activity?.endsAt;
    expect(lengthOf(other)).toBe(CONFIG.sleep.collapseHours * HOUR);
    expect(lengthOf(me)).toBe((CONFIG.sleep.collapseHours / 2) * HOUR);
  });
});

describe('how they find people', () => {
  const FAR = CONFIG.fighting.shotsHeard.range;
  const leadAfterShot = (changes: Changes) => {
    const draft = scene([killer(1, changes), person(2)]);
    drawKillers(draft, 2);
    return draft.contestants[1]?.mind?.prowl?.lead ?? null;
  };

  it('is by shots within hearing', () => {
    expect(leadAfterShot({ position: { x: HERE.x + FAR, y: HERE.y } })).toMatchObject({ position: HERE, isChecked: false });
    expect(leadAfterShot({ position: { x: HERE.x + FAR + 1, y: HERE.y } })).toBeNull();
    expect(leadAfterShot(ASLEEP)).toBeNull();
  });

  it('takes them to where someone was', () => {
    const position = { x: HERE.x + 8, y: HERE.y };
    const lead = { position, time: HOUR, from: null, isChecked: false };
    const draft = scene([killer(1, { items: [FOOD, createItem('axe')] })]);
    const me = draft.contestants[1] as Npc;
    draft.contestants[1] = { ...me, mind: { ...me.mind, prowl: { ...me.mind.prowl!, lead } } };
    const { action } = decide(viewOf(draft, 1), draft.contestants[1]?.mind as Npc['mind'], createRng(1, 0));
    expect(action).toEqual({ type: 'move', direction: 'east' });
  });
});

describe('what others make of them', () => {
  it('is to keep out of their way', () => {
    const nearby = scene([killer(1, STILL), person(2)]);
    nearby.contacts = [{ between: [1, 2], noticedBy: [2], position: HERE, time: nearby.time }];
    nearby.meetings = [{ between: [1, 2], aware: [2] }] as never;
    const { mind } = decide(viewOf(nearby, 2), nearby.contestants[2]?.mind as Npc['mind'], createRng(1, 0));
    expect(mind.deed).toMatchObject({ type: 'hid', who: 1, reasons: [{ situation: 'known-killer' }] });
  });

  it('is to name the last killer they saw to a player who asks, over anyone seen since', () => {
    const elsewhere = { x: 50, y: 50 };
    const state = talking([person(1, { traits: { trusting: 100, honest: 100 } }), killer(2, FAR_OFF), person(3, FAR_OFF)], {}, (draft) => {
      draft.contacts = [
        { between: [1, 2], noticedBy: [1], position: elsewhere, time: HOUR },
        { between: [1, 3], noticedBy: [1], position: HERE, time: HOUR + 60 },
      ];
    });
    const result = step(state, { type: 'ask-seen' });
    if (!result.ok) throw new Error(result.reason);
    const told = result.events.find(({ type }) => type === 'told-seen');
    expect(told).toMatchObject({ seen: { kind: 'person', isKiller: true, position: elsewhere } });
  });
});

describe('what the player knows of them', () => {
  const met = (player: Partial<Contestant> = {}) =>
    arrive(scene([killer(1, STILL)], player), 0, noticed(0)).state;

  it('is who they are, by sight and by name', () => {
    expect(encounterView(met())).toMatchObject({ isKiller: true, name: { given: 'Given1' } });
  });

  it('lists them all, and their death only once it was announced', () => {
    const start = scene([killer(1), person(2)]) as GameState;
    expect(knownKillers(start)).toMatchObject([{ id: 1, isKiller: true, isKnownDead: false }]);
    const dead = patchContestant(start, 1, { death: { cause: 'violence', time: start.time, by: 2 } as never, health: 0 });
    expect(knownKillers(dead)[0]?.isKnownDead).toBe(false);
    expect(knownKillers({ ...dead, time: start.time + DAY })[0]?.isKnownDead).toBe(true);
    const byPlayer = patchContestant(start, 1, { death: { cause: 'violence', time: start.time, by: 0 } as never, health: 0 });
    expect(knownKillers(byPlayer)[0]?.isKnownDead).toBe(true);
  });

  it('comes with a few cold words, and then a fight unless the player is too strong', () => {
    const face = (player: Partial<Contestant>) => {
      const draft = later([killer(1, STILL)], player);
      draft.encounter = { other: 1, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null, talk: null } as never;
      const result = step(deepFreeze(draft) as GameState, { type: 'talk' });
      if (!result.ok) throw new Error(result.reason);
      return result;
    };
    const weak = face({});
    expect(weak.events[0]).toMatchObject({ type: 'would-not-talk', text: expect.any(String) });
    expect(weak.state.encounter?.stage).toBe('fight');
    const strong = face({ items: [createItem('automatic')], stats: { conversation: 5, fighting: 10, survival: 5 } });
    expect(typesOf(strong.events)).toContain('would-not-talk');
    expect(strong.state.encounter?.stage).not.toBe('fight');
  });
});

describe('whole runs', () => {
  const runs = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => simulateGame(seed));

  it('have killers who kill, and who can be killed', () => {
    const killed = runs.map((run) => run.contestants.filter(({ death }) => killersOf(run).some(({ id }) => id === death?.by)).length);
    expect(Math.max(...killed)).toBeGreaterThan(2);
    expect(killed.reduce((sum, one) => sum + one, 0)).toBeGreaterThan(runs.length);
    expect(runs.flatMap(killersOf).some((one) => !isAlive(one) && one.death?.by != null)).toBe(true);
  });

  it('never have a killer in a group, or one who lost hope or took revenge', () => {
    for (const { contestants, history, groups } of runs) {
      const ids = contestants.filter(({ isKiller }) => isKiller).map(({ id }) => id);
      expect(groups.flatMap(({ members }) => members).filter((id) => ids.includes(id))).toEqual([]);
      expect(history.filter(({ who, type }) => ids.includes(who) && ['joined', 'lost-hope', 'took-up-revenge'].includes(type))).toEqual([]);
    }
  });
});
