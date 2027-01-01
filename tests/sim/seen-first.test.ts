import { describe, expect, it } from 'vitest';
import { weighReaction, type Approach } from '../../src/sim/alarm.ts';
import { firstBlowOf } from '../../src/sim/blows.ts';
import { startFight } from '../../src/sim/fight.ts';
import { meet } from '../../src/sim/social/meeting.ts';
import { walkFor } from '../../src/sim/ways.ts';
import {
  CONFIG,
  createGame,
  encounterChoices,
  encounterView,
  step,
  type Action,
  type Contestant,
  type DraftState,
  type GameEvent,
  type GameState,
  type HistoryEntry,
  type Position,
} from '../../src/sim/index.ts';
import { accept, FOOD, playerOf, roundTrip, WEAPON } from './helpers.ts';
import { arrive, ASLEEP, busy, HERE, HOUR, noticed, person, scene, stageOf, STILL, until, type Changes } from './people.ts';

const SNEAK = { type: 'sneak-past' } as const;
const { getAwaySteps } = CONFIG.encounters;

/** The player, walking north unless told otherwise, comes across person 1, who has not noticed them. */
function spotted(other: Changes = {}, player: Partial<Contestant> = {}, setUp: (draft: DraftState) => void = () => {}): GameState {
  const draft = scene([person(1, { ...STILL, ...other })], player);
  draft.heading = { direction: 'north', time: draft.time };
  setUp(draft);
  return arrive(draft, 0, noticed(0)).state;
}

const water = (position: Position) => (draft: DraftState) => {
  const rows = [...draft.map.rows];
  const row = rows[position.y] as string;
  rows[position.y] = `${row.slice(0, position.x)}~${row.slice(position.x + 1)}`;
  draft.map = { ...draft.map, rows };
};

const decisionsOf = ({ history }: GameState) => history.filter((entry) => entry.who === 1);
const last = (entries: readonly HistoryEntry[]) => entries.at(-1);

describe('how someone is who has not noticed the player', () => {
  it.each<[string, Changes, string]>([
    ['resting', STILL, 'turned-away'],
    ['walking', busy({ type: 'move', direction: 'east' }), 'turned-away'],
    ['searching', busy({ type: 'inspect', thing: 0 }), 'busy'],
    ['eating', busy({ type: 'eat' }), 'busy'],
    ['asleep', ASLEEP, 'asleep'],
  ])('follows from what they do: %s', (_, doing, attention) => {
    expect(encounterView(spotted(doing))).toMatchObject({ stage: 'spotted', attention });
  });

  it('is not told once they face the player', () => {
    const { state } = arrive(scene([person(1, STILL)]), 0, noticed(0, 1));
    expect(encounterView(state)).toMatchObject({ stage: 'face-off', attention: null });
  });
});

describe('sneaking past', () => {
  it('goes on the way the player was walking', () => {
    const { state, events } = until(spotted(), SNEAK, ({ encounter }) => encounter === null);
    expect(events).toContainEqual(expect.objectContaining({ type: 'encounter-over', how: 'sneaked-past' }));
    expect(playerOf(state).position).toEqual({ x: HERE.x, y: HERE.y - getAwaySteps });
  });

  it('leads to a face-off if they notice', () => {
    const { state, events } = until(spotted(), SNEAK, ({ encounter }) => encounter !== null);
    expect(stageOf(state)).toBe('face-off');
    expect(events).toContainEqual(expect.objectContaining({ type: 'encounter', how: 'they-noticed-you' }));
    expect(playerOf(state).position).toEqual(HERE);
  });

  it('is riskier than slipping away', () => {
    const start = spotted();
    const noticedPercent = (type: 'sneak-past' | 'slip-away') => {
      const tries = Array.from({ length: 400 }, (_, i) => accept(step({ ...start, rng: { a: i, b: i * 104729, c: 9, d: 1 } }, { type })));
      return tries.filter(({ encounter }) => encounter !== null).length / 4;
    };
    expect(noticedPercent('sneak-past')).toBeGreaterThan(noticedPercent('slip-away') + 3);
  });

  it('stops where the ground does', () => {
    const start = spotted({}, {}, water({ x: HERE.x, y: HERE.y - 2 }));
    const { state } = until(start, SNEAK, ({ encounter }) => encounter === null);
    expect(playerOf(state).position).toEqual({ x: HERE.x, y: HERE.y - 1 });
  });

  it('is not offered with no way on, nor to someone who was not walking', () => {
    expect(encounterChoices(spotted())).toContainEqual(SNEAK);
    expect(encounterChoices(spotted({}, {}, water({ x: HERE.x, y: HERE.y - 1 })))).not.toContainEqual(SNEAK);
    const waiting = spotted({}, {}, (draft) => {
      draft.heading = { direction: 'north', time: draft.time - 1 };
    });
    expect(encounterChoices(waiting)).not.toContainEqual(SNEAK);
    expect(step(waiting, SNEAK)).toMatchObject({ ok: false, reason: 'not-a-choice' });
  });

  it('lets the player go on through a room of the hospital, until they have left it', () => {
    const start = createGame(1, { contestants: 12, scenario: 'seen-first-hospital' });
    const id = start.encounter?.other as number;
    const meetingIn = ({ meetings }: GameState) => meetings.find(({ between }) => between.includes(id) && between.includes(0));
    const { state } = until(start, SNEAK, ({ encounter }) => encounter === null);
    expect(state.time).toBe(start.time);
    expect(playerOf(state).location).toEqual(playerOf(start).location);
    const room = playerOf(state).location?.room;
    let now = state;
    for (const action of walkFor(state, { type: 'leave' })) {
      expect(meetingIn(now)).toMatchObject({ isPassed: true });
      expect(now.encounter).toBeNull();
      now = accept(step(now, action));
      if (playerOf(now).location?.room !== room) break;
    }
    expect(playerOf(now).location?.room).not.toBe(room);
    expect(meetingIn(now)?.isPassed).toBeUndefined();
  });
});

describe('a blow at someone unaware', () => {
  it('is critical, for whoever strikes it', () => {
    const draft = scene([person(1), person(2)]);
    expect(firstBlowOf(startFight(draft, 1, 0, true))).toBe('critical');
    expect(firstBlowOf(startFight(draft, 1, 2, true))).toBe('critical');
    const { events } = until(spotted({}, { items: [WEAPON] }), { type: 'attack' }, (_, all) => all.some((one) => one.type === 'struck' && one.result !== 'missed'));
    expect(events.find(({ type }) => type === 'struck')).toMatchObject({ by: 'you', isCritical: true });
  });

  it('is an ordinary one if they saw it coming, and a free one if they were run down', () => {
    const draft = scene([person(1), person(2)]);
    expect(firstBlowOf(startFight(draft, 1, 2, false))).toBeNull();
    expect(firstBlowOf(startFight(draft, 1, 2, true, true))).toBe('free');
  });

  it('is only the first', () => {
    const draft = scene([person(1), person(2)]);
    expect(firstBlowOf({ ...startFight(draft, 1, 2, true), turns: 1 })).toBeNull();
  });
});

const BOLD_AND_ARMED: Changes = { traits: { empathy: 30, aggression: 100, determinism: 30, temptation: 25 }, items: [WEAPON], mind: { value: 'own-life' } };
const CALM: Changes = { traits: { empathy: 85, aggression: 20, determinism: 100, temptation: 100 } };
const NERVOUS: Changes = { traits: { empathy: 0, aggression: 40, determinism: 0, temptation: 0 } };

describe('being spoken to while unaware', () => {
  const react = (me: Changes, approach: Partial<Approach> = {}) =>
    weighReaction(person(1, me), { by: playerOf(scene([])), how: 'startled', wasAsleep: false, isWithKin: false, ...approach }, 2 * HOUR);
  const armed = { by: { ...playerOf(scene([])), items: [WEAPON] } };

  it('depends on who they are', () => {
    expect(react(CALM).reaction).toBe('calms-down');
    expect(react({ traits: { aggression: 60, determinism: 30 } }).reaction).toBe('backs-off');
    expect(react(NERVOUS).reaction).toBe('runs');
    expect(react(BOLD_AND_ARMED).reaction).toBe('raises-weapon');
  });

  it('is worse from right behind, out of sleep, and by someone armed', () => {
    const ordinary: Changes = {};
    expect(react(ordinary).reaction).toBe('calms-down');
    expect(react(ordinary, { how: 'startled-close-by' }).reaction).not.toBe('calms-down');
    expect(react(ordinary, { wasAsleep: true }).reaction).not.toBe('calms-down');
    expect(react(ordinary, armed).reaction).not.toBe('calms-down');
  });

  it('is worse if they fear the one who speaks', () => {
    const afraid: Changes = { mind: { feelings: [{ toward: 0, affection: 0, trust: 0, fear: 90 }] } };
    expect(react(afraid).reaction).not.toBe('calms-down');
  });

  it.each<[string, Changes, Partial<Approach>]>([
    ['a friend', { ...BOLD_AND_ARMED, ties: [{ kind: 'friend', with: 0 }] }, {}],
    ['someone with their partner along', BOLD_AND_ARMED, { isWithKin: true }],
    ['anyone, if they refuse to kill', { ...BOLD_AND_ARMED, mind: { base: 'pacifist' } }, {}],
    ['anyone, with nothing to raise', { ...BOLD_AND_ARMED, items: [FOOD] }, {}],
  ])('never has them raise a weapon against %s', (_, me, approach) => {
    expect(react(me, { how: 'startled-close-by', wasAsleep: true, ...armed, ...approach }).reaction).not.toBe('raises-weapon');
  });
});

describe('speaking to someone who has not noticed the player', () => {
  const speak = (me: Changes, type: 'talk' | 'approach' = 'talk') => {
    const result = step(spotted(me), { type });
    if (!result.ok) throw new Error(result.reason);
    return result;
  };
  const startledIn = (events: readonly GameEvent[]) => events.find((event) => event.type === 'startled')?.reaction;

  it('starts a conversation at once with someone calm', () => {
    const { state, events } = speak(CALM);
    expect(startledIn(events)).toBe('calms-down');
    expect(stageOf(state)).toBe('talk');
    expect(decisionsOf(state).map(({ type }) => type)).toContain('calmed-down');
  });

  it('waits for the player to go on after walking up', () => {
    expect(stageOf(speak({ traits: { empathy: 90, aggression: 15, determinism: 100, temptation: 100 } }, 'approach').state)).toBe('face-off');
  });

  it('makes someone nervous run, for a recorded reason', () => {
    const { state, events } = speak(NERVOUS);
    expect(startledIn(events)).toBe('runs');
    const fright = decisionsOf(state).find(({ type }) => type === 'took-fright');
    expect(fright).toMatchObject({ with: [0] });
    expect(fright?.reasons?.length).toBeGreaterThan(0);
  });

  it('can end in blows with someone who raises a weapon', () => {
    // Too decent to attack anyone unprovoked, and too distrustful to talk.
    const me: Changes = {
      ...BOLD_AND_ARMED,
      traits: { empathy: 50, aggression: 100, determinism: 0, temptation: 0 },
      mind: { value: 'family', feelings: [{ toward: 0, affection: 0, trust: -50, fear: 0 }] },
    };
    const { state, events } = speak(me, 'approach');
    expect(startledIn(events)).toBe('raises-weapon');
    expect(encounterView(state)).toMatchObject({ stage: 'face-off', startled: 'raises-weapon' });
    const insisted = accept(step(state, { type: 'talk' }));
    expect(insisted.encounter?.fight).toMatchObject({ between: [1, 0], isSurprise: false });
  });

  it('plays back exactly', () => {
    const start = spotted(NERVOUS);
    for (const type of ['talk', 'approach', 'sneak-past', 'attack'] as const) {
      const action: Action = { type };
      expect(accept(step(roundTrip(start), action))).toStrictEqual(accept(step(start, action)));
    }
  });
});

describe('one contestant who speaks to another unaware', () => {
  const FOND = { toward: 2, affection: 80, trust: 80, fear: 0 };
  const speakUp = (other: Changes) => {
    const draft = scene([person(1, { mind: { feelings: [FOND] } }), person(2, { ...STILL, ...other })], { position: { x: 100, y: 100 } });
    draft.meetings = [{ between: [1, 2], aware: [1], hasLooked: true }];
    meet(draft, [1, 2], [1], () => []);
    return last(draft.history.filter(({ who }) => who === 2));
  };

  it('may give them a fright', () => {
    expect(speakUp(NERVOUS)).toMatchObject({ type: 'took-fright', with: [1] });
  });

  it('does not frighten someone calm', () => {
    expect(speakUp(CALM)?.type).not.toMatch(/took-fright|backed-off|raised-weapon/);
  });
});
