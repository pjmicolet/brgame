import { describe, expect, it } from 'vitest';
import {
  actionCost,
  CONFIG,
  createContestant,
  isInAnnouncedZone,
  isWalkable,
  previewRest,
  previewSleep,
  step,
  terrainAt,
  type Action,
  type Contestant,
  type GameEvent,
  type GameState,
  type Position,
  type StepResult,
} from '../../src/sim/index.ts';
import { interrupt } from '../../src/sim/actions.ts';
import { attackPlayer } from '../../src/sim/encounters.ts';
import { startFight } from '../../src/sim/fight.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { createRng } from '../../src/sim/rng.ts';
import { accept, deepFreeze, FOOD, patchContestant, playerOf, soloGame, WELL_FED } from './helpers.ts';
import { ASLEEP, HERE, person, scene, type Changes } from './people.ts';

/** What sleep does for someone's health. */

const HOUR = 3600;
const DAY = 24 * HOUR;
const { healing, healingHours } = CONFIG.sleep;
const PER_HOUR = healing / healingHours;
const game = deepFreeze(soloGame(42));
const base = createContestant(0, { x: 0, y: 0 });
const sleep = (hours: number): Action => ({ type: 'sleep', hours });
const patch = (changes: Partial<Contestant>, state: GameState = game) => deepFreeze(patchContestant(state, 0, { ...WELL_FED, ...changes }));
const eventsOf = (result: StepResult): GameEvent[] => (result.ok ? result.events : []);
const typesOf = (result: StepResult) => eventsOf(result).map(({ type }) => type);
const costAt = (health: number, hours: number) => actionCost({ ...base, health }, sleep(hours));

/** Someone who sleeps from now on, without being disturbed. */
function sleepFor(hours: number, changes: Partial<Contestant>) {
  const result = step(patch(changes), sleep(hours));
  return { health: playerOf(accept(result)).health, event: eventsOf(result).find(({ type }) => type === 'slept') };
}

describe('healing sleep', () => {
  it('gives back 40 health in a full night, and a share of it for less', () => {
    expect([healing, healingHours]).toEqual([40, 8]);
    for (const [hours, healed] of [[1, 5], [3, 15], [8, 40], [10, 50]] as const) {
      const { health, event } = sleepFor(hours, { health: 50 });
      expect(health).toBe(50 + healed);
      expect(event).toEqual({ type: 'slept', contestantId: 0, healed, blockedBy: null, endsStarving: false });
    }
  });

  it('gives as much to someone whose injuries make them sleep for longer', () => {
    expect(costAt(10, 8)).toBe(16 * HOUR);
    expect(sleepFor(8, { health: 10 }).health).toBe(50);
  });

  it.each([
    [59, 99, null],
    [60, 100, null],
    [61, 100, null],
    [99, 100, null],
    [100, 100, 'full-health'],
  ] as const)('takes health from %i to %i, never above the maximum', (before, after, blockedBy) => {
    const { health, event } = sleepFor(8, { health: before });
    expect(health).toBe(after);
    expect(event).toMatchObject({ healed: after - before, blockedBy });
  });

  it('never heals less for each hour than resting does', () => {
    expect(PER_HOUR).toBeGreaterThanOrEqual(CONFIG.rest.healing / CONFIG.actions.restHours);
    for (const health of [1, 10, 50, 90, 98]) {
      const player = { ...base, ...WELL_FED, health };
      for (let hours = 1; hours <= CONFIG.actions.maxSleepHours; hours++) {
        const rested = Math.min(player.maxHealth - health, hours * (previewRest({ ...player, health: 1 }, 0).healed / CONFIG.actions.restHours));
        expect(previewSleep(player, 0, hours).healed).toBeGreaterThanOrEqual(rested);
      }
    }
  });

  it('comes with a collapse as well', () => {
    const result = step(patch({ health: 50, fatigue: CONFIG.sleep.exhaustedAfterHours * HOUR }), { type: 'rest' });
    expect(eventsOf(result).slice(1)).toMatchObject([{ type: 'collapsed' }, { type: 'slept', healed: 40 }]);
    expect(playerOf(accept(result)).health).toBe(50 + CONFIG.rest.healing + 40);
  });
});

describe('sleeping hungry', () => {
  it('heals nothing', () => {
    for (const nourishedUntil of [0, -HOUR / 4]) {
      const { health, event } = sleepFor(1, { health: 50, nourishedUntil });
      expect(health).toBe(49);
      expect(event).toMatchObject({ healed: 0, blockedBy: 'starving', endsStarving: true });
    }
  });

  it('heals for the part before hunger set in, and costs as much as ever after that', () => {
    const cost = costAt(50, 8);
    const { health, event } = sleepFor(8, { health: 50, nourishedUntil: cost / 2 });
    const lost = Math.floor(cost / 2 / HOUR);
    expect(lost).toBeGreaterThan(3);
    expect(health).toBe(50 + 20 - lost);
    expect(event).toMatchObject({ healed: 20, blockedBy: null, endsStarving: true });
  });

  it('counts to the tick, as resting does', () => {
    const cost = costAt(50, 8);
    const at = (nourishedUntil: number) => sleepFor(8, { health: 50, nourishedUntil }).event;
    expect(at(cost + 1)).toMatchObject({ healed: 40, endsStarving: false });
    expect(at(cost)).toMatchObject({ healed: 40, endsStarving: true });
    expect(at(cost - 1)).toMatchObject({ healed: 39, endsStarving: true });
    // Long enough for a single point, and just short of it.
    expect(at(cost / 40)).toMatchObject({ healed: 1, blockedBy: null });
    expect(at(cost / 40 - 1)).toMatchObject({ healed: 0, blockedBy: 'starving' });
  });

  it('never makes up for what hunger takes once healing has stopped', () => {
    expect(sleepFor(8, { nourishedUntil: 2 * HOUR })).toMatchObject({ health: 94, event: { healed: 0, blockedBy: 'full-health', endsStarving: true } });
    const cost = costAt(95, 8);
    const lost = Math.floor((cost - 4 * HOUR) / HOUR);
    expect(sleepFor(8, { health: 95, nourishedUntil: 4 * HOUR })).toMatchObject({ health: 100 - lost, event: { healed: 5 } });
  });

  it('kills whoever would have died before they woke, whatever they would have gained', () => {
    const result = step(patch({ health: 3, nourishedUntil: 2 * HOUR }), sleep(8));
    expect(typesOf(result)).toEqual(['died', 'ended']);
    expect(playerOf(accept(result))).toMatchObject({ health: 0, death: { cause: 'hunger', time: 5 * HOUR } });
  });

  it('comes before healing when both are due at the same moment', () => {
    const cost = costAt(3, 8);
    const fedUntil = (nourishedUntil: number) => step(patch({ health: 3, nourishedUntil }), sleep(8));
    expect(typesOf(fedUntil(cost - 3 * HOUR))).toEqual(['died', 'ended']);
    const survived = fedUntil(cost - 3 * HOUR + 1);
    expect(typesOf(survived)).toEqual(['slept']);
    const healed = Math.floor((40 * (cost - 3 * HOUR + 1)) / cost);
    expect(playerOf(accept(survived)).health).toBe(1 + healed);
  });
});

describe('waking early', () => {
  const lateNight = deepFreeze({ ...game, time: DAY - 2 * HOUR, zones: { active: [], announced: [] } });
  const nextDay = accept(step(patch({}, lateNight), sleep(2)));
  const named = ((): Position => {
    for (let y = 0; y < game.map.height; y++) {
      for (let x = 0; x < game.map.width; x++) {
        if (isWalkable(terrainAt(game.map, { x, y })) && isInAnnouncedZone(nextDay, { x, y })) return { x, y };
      }
    }
    throw new Error('Nothing announced');
  })();
  const untilDawn = (changes: Partial<Contestant>) => step(patch({ position: named, ...changes }, lateNight), sleep(8));
  const share = (health: number) => Math.floor((40 * 2 * HOUR) / costAt(health, 8));

  it('at the announcement keeps what was gained up to then', () => {
    const result = untilDawn({ health: 50 });
    expect(eventsOf(result)).toMatchObject([
      { type: 'dawn' },
      { type: 'woken', cause: 'zone-announced', healed: share(50), blockedBy: null, endsStarving: false },
    ]);
    expect(share(50)).toBeGreaterThan(5);
    expect(playerOf(accept(result)).health).toBe(50 + share(50));
  });

  it('at the announcement comes after hunger, which can kill first', () => {
    const nourishedUntil = DAY - HOUR;
    expect(typesOf(untilDawn({ health: 1, nourishedUntil }))).toEqual(['dawn', 'died', 'ended']);
    const survived = untilDawn({ health: 2, nourishedUntil });
    expect(typesOf(survived)).toEqual(['dawn', 'woken']);
    expect(playerOf(accept(survived)).health).toBe(1 + Math.floor((40 * HOUR) / costAt(2, 8)));
    // At full health there was nothing to heal, so that point is lost all the same.
    expect(playerOf(accept(untilDawn({ nourishedUntil }))).health).toBe(99);
  });

  it('because of an attack counts before the first blow, for the player and for others', () => {
    // They have slept for one hour out of eight.
    const attacker = person(1, { traits: { aggression: 90, determinism: 70 } });
    const both = scene([attacker, person(2, { health: 50, ...ASLEEP })], { health: 50, ...ASLEEP });
    startFight(both, 1, 2, true);
    expect(both.contestants[2]).toMatchObject({ health: 50 + PER_HOUR, activity: null });

    const draft = scene([attacker], { health: 50, ...ASLEEP });
    const events = attackPlayer(draft, 1, true, []);
    expect(events[0]).toEqual({ type: 'interrupted', contestantId: 0, action: 'sleep', healed: PER_HOUR });
    const damage = events.reduce((sum, event) => sum + (event.type === 'struck' ? (event.damage ?? 0) : 0), 0);
    expect(playerOf(draft).health).toBe(50 + PER_HOUR - damage);
  });

  it('says why nothing was gained', () => {
    const after = (now: number, changes: Partial<Contestant>) => {
      const { contestant, ...gain } = interrupt({ ...base, ...WELL_FED, health: 50, ...ASLEEP, ...changes }, now);
      expect(contestant.health).toBe((changes.health ?? 50) + gain.healed);
      return gain;
    };
    expect(after(HOUR, {})).toEqual({ healed: 0, blockedBy: 'too-short' });
    expect(after(HOUR + HOUR / 5 - 1, {})).toEqual({ healed: 0, blockedBy: 'too-short' });
    expect(after(HOUR + HOUR / 5, {})).toEqual({ healed: 1 });
    expect(after(2 * HOUR, { nourishedUntil: HOUR })).toEqual({ healed: 0, blockedBy: 'starving' });
    expect(after(2 * HOUR, { health: 100 })).toEqual({ healed: 0, blockedBy: 'full-health' });
    const resting = { activity: { action: { type: 'rest' }, startedAt: HOUR, endsAt: 2 * HOUR } } as const;
    expect(after(HOUR + 1, resting)).toEqual({ healed: 0, blockedBy: 'too-short' });
    expect(after(2 * HOUR, { ...resting, nourishedUntil: 0 })).toEqual({ healed: 0, blockedBy: 'starving' });
  });
});

describe('the preview of a sleep', () => {
  it('is what happens if nobody disturbs it', () => {
    let deaths = 0;
    for (const health of [1, 3, 9, 50, 97, 100]) {
      for (const fedHours of [-1.5, 0, 0.01, 2, 7.5, 40]) {
        for (const hours of [1, 5, 8, 10]) {
          const state = patch({ health, nourishedUntil: fedHours * HOUR });
          const preview = previewSleep(playerOf(state), state.time, hours);
          const result = step(state, sleep(hours));
          const slept = eventsOf(result).find(({ type }) => type === 'slept');
          if (slept) {
            const { diesOfHunger, ...effect } = preview;
            expect(diesOfHunger).toBe(false);
            expect(slept).toEqual({ type: 'slept', contestantId: 0, ...effect });
          }
          else {
            deaths++;
            expect(preview).toEqual({ healed: 0, blockedBy: 'starving', endsStarving: true, diesOfHunger: true });
          }
        }
      }
    }
    expect(deaths).toBeGreaterThan(5);
  });
});

describe('NPCs who are badly hurt', () => {
  const { sleepyAfterHours } = CONFIG.npc.temperaments.bold;
  const { hurtSleepsEarlierHours, restBelowHealthPercent } = CONFIG.npc;
  const EARLIEST = (sleepyAfterHours - hurtSleepsEarlierHours) * HOUR;
  const HURT: Changes = { traits: { aggression: 85, determinism: 65 }, health: restBelowHealthPercent - 1, items: [FOOD], fatigue: EARLIEST };
  const doesAt = (time: number, changes: Changes = {}, others: Changes[] = []) => {
    const me = person(1, { ...HURT, ...changes });
    const draft = scene([me, ...others.map((other, i) => person(i + 2, other))], { position: { x: 0, y: 0 } });
    draft.time = time;
    draft.meetings = others.map((_, i) => ({ between: [1, i + 2], aware: [1, i + 2], hasLooked: true }));
    const view = viewOf(draft, 1);
    return decide(view, (draft.contestants[1] as typeof me).mind, createRng(1, 0)).action.type;
  };
  const NIGHT = 15 * HOUR;

  it('go to sleep a little sooner when they are fed and safe', () => {
    expect(doesAt(NIGHT)).toBe('sleep');
    expect(doesAt(NIGHT, { fatigue: EARLIEST - 1 })).not.toBe('sleep');
  });

  it('do not if it would not help, or not be safe', () => {
    expect(doesAt(NIGHT, { health: restBelowHealthPercent })).not.toBe('sleep');
    expect(doesAt(NIGHT, { items: [] })).not.toBe('sleep');
    expect(doesAt(13 * HOUR)).not.toBe('sleep');
    expect(doesAt(NIGHT, {}, [{ position: HERE }])).not.toBe('sleep');
  });
});
