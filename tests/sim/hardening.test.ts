import { describe, expect, it } from 'vitest';
import {
  CONFIG, createGame, encounterChoices, parseReplay, playReplay, recordAction, startReplay, step,
  type Contestant, type DraftState, type MemoryKind, type Traits,
} from '../../src/sim/index.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { makeKiller } from '../../src/sim/killers.ts';
import { undergo } from '../../src/sim/lives.ts';
import { createRng } from '../../src/sim/rng.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { accept } from './helpers.ts';
import { arrive, HOUR, noticed, person, scene, stageOf, STILL, type Changes, type Npc } from './people.ts';

const DAY = 24 * HOUR;
const { points } = CONFIG.lives.hardening;
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const DESPERATE: Changes = {
  ...STILL, ...carrying('knife'), nourishedUntil: 0,
  traits: { bold: 95, calm: 50, generous: 10, trusting: 30, honest: 0 },
  mind: { value: 'own-life', goal: { kind: 'survive', target: null } },
};
const GENTLE: Partial<Traits> = { generous: 90, trusting: 90, calm: 90 };

const npcIn = (draft: DraftState, id = 1) => draft.contestants[id] as Npc;
const suffer = (draft: DraftState, ...kinds: MemoryKind[]) => kinds.forEach((kind) => undergo(draft, 1, kind, 2));

/** How it starts when this person comes up to the player, who has food and a knife. */
function meeting(me: Npc, setUp: (draft: DraftState) => void = () => {}) {
  const draft = scene([me, person(2, { position: { x: 100, y: 100 } })], carrying('bread', 'knife'));
  setUp(draft);
  return stageOf(arrive(draft, 1, noticed(0, 1)).state);
}

describe('someone desperate who meets the player', () => {
  it('threatens them if nobody has ever harmed them', () => {
    expect(meeting(person(1, DESPERATE))).toBe('threatened');
  });

  it('attacks without a word once others have attacked them', () => {
    expect(meeting(person(1, DESPERATE), (draft) => { suffer(draft, 'attacked', 'attacked'); draft.time += HOUR; })).toBe('fight');
  });

  it('is not changed yet by what happens to them at that very moment', () => {
    expect(meeting(person(1, DESPERATE), (draft) => suffer(draft, 'attacked', 'attacked'))).toBe('threatened');
  });

  it('still threatens them on the last day if nobody has ever harmed them', () => {
    expect(meeting(person(1, DESPERATE), (draft) => { draft.time = 6 * DAY + 2 * HOUR; })).toBe('threatened');
  });

  it('attacks without a word if they are a killer', () => {
    const killer = makeKiller(person(1, { ...DESPERATE, ...carrying('axe') }), createRng(1, 0)) as Npc;
    expect(meeting(killer, (draft) => { draft.time = DAY + 2 * HOUR; })).toBe('fight');
  });

  it('attacks without a word if they are out for revenge on the player', () => {
    const goal = { kind: 'score', target: 0 } as const;
    expect(meeting(person(1, { ...DESPERATE, mind: { value: 'own-life', goal } }))).toBe('fight');
  });

  it('never attacks if they refuse to kill, however hardened', () => {
    const hardened = person(1, { ...DESPERATE, mind: { value: 'no-killing', hardening: { before: 10_000, latest: 0, at: 0 } } });
    expect(meeting(hardened)).toBe('threatened');
  });
});

describe('readiness to attack', () => {
  const weigh = (draft: DraftState) => weighAttacking(draft, npcIn(draft), draft.contestants[2] as Contestant);
  const ordinary = () => scene([person(1, { mind: { value: 'own-life' } }), person(2), person(3)]);

  it('is the same on every day', () => {
    const scores = [0, 1, 2, 3, 4, 5, 6].map((day) => weigh({ ...ordinary(), time: day * DAY + 2 * HOUR }).score);
    expect(new Set(scores).size).toBe(1);
  });

  it('grows towards everyone, with a reason of its own', () => {
    const draft = ordinary();
    for (let i = 0; i < 3; i++) undergo(draft, 1, 'attacked', 3);
    draft.time += HOUR;
    const { isYes, reasons } = weigh(draft);
    expect(isYes).toBe(true);
    expect(reasons).toContainEqual({ type: 'situation', situation: 'hardened', about: null });
  });
});

describe('what hardens someone', () => {
  const hardeningOf = (traits: Partial<Traits>, ...kinds: MemoryKind[]) => {
    const draft = scene([person(1, { traits }), person(2)]);
    suffer(draft, ...kinds);
    return npcIn(draft).mind.hardening.latest;
  };

  it.each(Object.entries(points) as [MemoryKind, number][])('is %s, by its own weight for an ordinary person', (kind, weight) => {
    expect(hardeningOf({}, kind)).toBe(weight);
  });

  it('is each time that it happens', () => {
    expect(hardeningOf({}, 'threatened', 'threatened')).toBe(2 * points.threatened);
  });

  it('adds up over time', () => {
    const draft = scene([person(1), person(2)]);
    suffer(draft, 'attacked');
    draft.time += HOUR;
    suffer(draft, 'threatened');
    expect(npcIn(draft).mind.hardening).toMatchObject({ before: points.attacked, latest: points.threatened });
  });

  it('is nothing else', () => {
    expect(hardeningOf({}, 'helped')).toBe(0);
  });

  it('is less for gentle people, though never nothing', () => {
    const gentle = hardeningOf(GENTLE, 'attacked');
    expect(gentle).toBeGreaterThan(0);
    expect(gentle).toBeLessThan(points.attacked);
  });
});

it('plays back the same from a replay, with what people went through', () => {
  const options = { contestants: 30, scenario: 'fight-unhurt' } as const;
  let state = createGame(1, options);
  let replay = startReplay({ commit: 'abc1234', isDirty: false }, 1, options, state);
  for (let turn = 0; turn < 30 && state.outcome === null; turn++) {
    const action = encounterChoices(state)[0] ?? ({ type: 'rest' } as const);
    state = accept(step(state, action));
    replay = recordAction(replay, action, state);
  }
  expect(state.contestants.some(({ mind }) => mind && mind.hardening.latest > 0)).toBe(true);
  const parsed = parseReplay(JSON.stringify(replay));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(playReplay(parsed.replay)).toMatchObject({ state });
});
