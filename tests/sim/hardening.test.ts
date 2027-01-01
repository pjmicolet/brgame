import { describe, expect, it } from 'vitest';
import {
  CONFIG, createGame, encounterChoices, parseReplay, playReplay, recordAction, startReplay, step,
  type Contestant, type DraftState, type ExperienceKind, type Ticks, type Tie, type Traits,
} from '../../src/sim/index.ts';
import { appearanceOf } from '../../src/sim/appearance.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { startFight, takeFightTurn } from '../../src/sim/fight.ts';
import { record, unite } from '../../src/sim/groups.ts';
import { fromHardening } from '../../src/sim/hardening.ts';
import { makeKiller } from '../../src/sim/killers.ts';
import { undergo } from '../../src/sim/lives.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { createRng } from '../../src/sim/rng.ts';
import { patchFighter } from '../../src/sim/sides.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { wantsToWarn } from '../../src/sim/warnings.ts';
import { accept, lived, playerOf } from './helpers.ts';
import { arrive, ASLEEP, HERE, HOUR, noticed, person, scene, stageOf, STILL, type Changes, type Npc } from './people.ts';

const DAY = 24 * HOUR;
const { kinds, hardening: { sinksInHours } } = CONFIG.experiences;
const weights = Object.entries(kinds).flatMap(([kind, { hardening }]) => (hardening ? [[kind as ExperienceKind, hardening] as const] : []));
const weightOf = (kind: ExperienceKind): number => kinds[kind].hardening ?? 0;
const SINKS_IN = sinksInHours * HOUR;
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const DESPERATE: Changes = {
  ...STILL, ...carrying('knife'), nourishedUntil: 0,
  traits: { empathy: 30, aggression: 85, determinism: 75, temptation: 100 },
  mind: { value: 'own-life', goal: { kind: 'survive', target: null } },
};
const ATTACK = lived('attacked', 0, 3, weightOf('attacked'));
const ATTACKED_TWICE = person(1, { ...DESPERATE, mind: { ...DESPERATE.mind, experiences: [ATTACK, ATTACK] } });
const GENTLE: Partial<Traits> = { empathy: 100, aggression: 40, determinism: 95, temptation: 85 };

const npcIn = (draft: DraftState, id = 1) => draft.contestants[id] as Npc;
const ordealsOf = (draft: DraftState) => npcIn(draft).mind.experiences.filter(({ hardening }) => hardening > 0);
const suffer = (draft: DraftState, ...what: ExperienceKind[]) => what.forEach((kind) => undergo(draft, 1, kind, 2));

const after = (time: Ticks) => (draft: DraftState) => { draft.time = time; };

/** How it starts when this person comes up to the player. */
function meeting(me: Npc, setUp: (draft: DraftState) => void = () => {}, player: Partial<Contestant> = carrying('bread', 'knife')) {
  const draft = scene([me, person(2, { position: { x: 100, y: 100 } })], player);
  setUp(draft);
  const whoNotices = player.activity ? [1] : [0, 1];
  return stageOf(arrive(draft, 1, noticed(...whoNotices)).state);
}

describe('someone desperate who meets the player', () => {
  it('threatens them if nobody has ever harmed them', () => {
    expect(meeting(person(1, DESPERATE))).toBe('threatened');
  });

  it('attacks without a word once it has sunk in that others attacked them', () => {
    expect(meeting(ATTACKED_TWICE, after(SINKS_IN))).toBe('fight');
  });

  it('still threatens them shortly after others attacked them', () => {
    expect(meeting(ATTACKED_TWICE, after(HOUR))).toBe('threatened');
  });

  it('still threatens them on the last day if nobody has ever harmed them', () => {
    expect(meeting(person(1, DESPERATE), after(6 * DAY + 2 * HOUR))).toBe('threatened');
  });

  it('attacks without a word if they are a killer', () => {
    const killer = makeKiller(person(1, { ...DESPERATE, ...carrying('axe') }), createRng(1, 0)) as Npc;
    expect(meeting(killer, after(DAY + 2 * HOUR))).toBe('fight');
  });

  it('attacks without a word if they are out for revenge on the player', () => {
    const goal = { kind: 'score', target: 0 } as const;
    expect(meeting(person(1, { ...DESPERATE, mind: { value: 'own-life', goal } }))).toBe('fight');
  });

  it('never attacks if they refuse to kill, however hardened', () => {
    const hardened = person(1, { ...DESPERATE, mind: { base: 'pacifist', experiences: [lived('violent-past', -SINKS_IN, null, 10_000)] } });
    expect(meeting(hardened)).toBe('threatened');
  });
});

describe('someone desperate who wants something but cannot threaten the player', () => {
  const EMPTY_HANDED = person(1, { ...DESPERATE, items: [] });
  const threatenedEarlier = (draft: DraftState) => {
    record(draft, 1, 'threatened', [0], []);
    draft.time += 2 * HOUR;
  };

  it.each(['axe', 'pistol'] as const)('does not attack with bare hands someone with an %s', (weapon) => {
    expect(meeting(EMPTY_HANDED, undefined, carrying('bread', weapon))).toBe('face-off');
  });

  it('does not attack two hours after a threat', () => {
    expect(meeting(person(1, DESPERATE), threatenedEarlier)).toBe('face-off');
  });

  it('does not attack when they have a warning to give', () => {
    const honest = person(1, { ...DESPERATE, traits: { ...DESPERATE.traits, empathy: 80, temptation: 10 } });
    const heardSomeoneAsk = (draft: DraftState) => {
      const looks = { ...appearanceOf(npcIn(draft, 2)), condition: 'unhurt', weapon: null } as const;
      draft.inquiries = [{ by: 2, about: 0, asked: 1, time: HOUR, answer: 'nothing', position: HERE, hasTold: false, looks, heardBy: [] }];
    };
    expect(meeting(honest, (draft) => {
      heardSomeoneAsk(draft);
      expect(wantsToWarn(draft, 1)).not.toBeNull();
      expect(weighAttacking(draft, npcIn(draft), playerOf(draft)).isYes).toBe(true);
    })).toBe('face-off');
  });

  it('attacks if the player has wronged them', () => {
    expect(meeting(EMPTY_HANDED, (draft) => undergo(draft, 1, 'attacked', 0), carrying('bread', 'axe'))).toBe('fight');
  });

  it('attacks if the player is asleep', () => {
    expect(meeting(EMPTY_HANDED, undefined, { ...carrying('bread', 'axe'), ...ASLEEP })).toBe('fight');
  });
});

describe('those whom hardened people would never harm for it', () => {
  const protecting = (target: number): Changes => ({ mind: { ...ATTACKED_TWICE.mind, goal: { kind: 'protect', target } } });

  it('include the player they mean to protect', () => {
    expect(meeting(person(1, { ...DESPERATE, ...protecting(0) }), after(SINKS_IN))).toBe('face-off');
  });

  const readiness = (changes: Changes) => {
    const draft = scene([person(1, { ...DESPERATE, ...changes }), person(2)]);
    draft.time = SINKS_IN;
    return weighAttacking(draft, npcIn(draft), npcIn(draft, 2)).reasons;
  };
  const HARDENED = { type: 'situation', situation: 'hardened', about: null };
  const tiedBy = (kind: Tie['kind']): Changes => ({ mind: ATTACKED_TWICE.mind, ties: [{ with: 2, kind }] });

  it('include anyone else they mean to protect', () => {
    expect(readiness(protecting(2))).not.toContainEqual(HARDENED);
  });

  it.each(['family', 'partner'] as const)('include their %s', (kind) => {
    expect(readiness(tiedBy(kind))).not.toContainEqual(HARDENED);
  });

  it('do not include their friends', () => {
    expect(readiness(tiedBy('friend'))).toContainEqual(HARDENED);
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
    for (let i = 0; i < 3; i++) undergo(draft, 1, 'robbed-by', 3);
    draft.time += SINKS_IN;
    const { isYes, reasons } = weigh(draft);
    expect(isYes).toBe(true);
    expect(reasons).toContainEqual({ type: 'situation', situation: 'hardened', about: null });
  });
});

describe('what someone suffered', () => {
  const hardnessAfter = (hours: number, { mind } = person(1, { mind: { experiences: [lived('threatened', 0, 2, 70)] } })) =>
    fromHardening(mind, hours * HOUR).points;

  it('sinks in evenly, up to a limit', () => {
    const shares = [0, 0.25, 0.5, 1, 2].map((part) => hardnessAfter(part * sinksInHours));
    expect(shares).toEqual([0, 17.5, 35, 70, 70]);
  });

  it('counts by how long ago each thing happened', () => {
    const both = person(1, { mind: { experiences: [lived('threatened', 0, 2, 70), lived('threatened', SINKS_IN, 2, 40)] } });
    expect(hardnessAfter(sinksInHours, both)).toBe(70);
    expect(hardnessAfter(1.5 * sinksInHours, both)).toBe(90);
    expect(hardnessAfter(2 * sinksInHours, both)).toBe(110);
  });

  it('is nothing for those who are left in peace, however long', () => {
    expect(hardnessAfter(7 * 24, person(1))).toBe(0);
  });
});

describe('what hardens someone', () => {
  const pointsOf = (traits: Partial<Traits>, ...what: ExperienceKind[]) => {
    const draft = scene([person(1, { traits }), person(2)]);
    suffer(draft, ...what);
    return ordealsOf(draft).map(({ hardening }) => hardening);
  };

  it.each(weights)('is %s, by its own weight for an ordinary person', (kind, weight) => {
    expect(pointsOf({}, kind)).toEqual([weight]);
  });

  it('is each time that it happens', () => {
    expect(pointsOf({}, 'threatened', 'threatened')).toEqual([weightOf('threatened'), weightOf('threatened')]);
  });

  it('is nothing else', () => {
    expect(pointsOf({}, 'helped')).toEqual([]);
  });

  it('depends on who they were at the time, not on who they become', () => {
    const draft = scene([person(1), person(2)]);
    suffer(draft, 'stole-food', 'stole-food');
    const [first, second] = ordealsOf(draft).map(({ hardening }) => hardening);
    expect(first).toBe(weightOf('stole-food'));
    expect(second).toBeGreaterThan(weightOf('stole-food'));
  });

  it('still counts once the memory of it is lost', () => {
    const draft = scene([person(1), person(2)]);
    suffer(draft, 'threatened');
    draft.time += SINKS_IN;
    for (let who = 3; who < 3 + CONFIG.experiences.most; who++) undergo(draft, 1, 'let-down', who);
    expect(memoriesOf(npcIn(draft).mind).some(({ kind }) => kind === 'threatened')).toBe(false);
    expect(fromHardening(npcIn(draft).mind, draft.time).points).toBe(weightOf('threatened'));
  });

  it('is less for gentle people, though never nothing', () => {
    const [gentle] = pointsOf(GENTLE, 'attacked');
    expect(gentle).toBeGreaterThan(0);
    expect(gentle).toBeLessThan(weightOf('attacked'));
  });

  it('is an attack once for each fight, however many blows', () => {
    expect(pointsOf({}, 'attacked', 'attacked', 'attacked')).toHaveLength(1);
  });

  it('is an attack by each attacker, and by the same one another time', () => {
    const draft = scene([person(1), person(2), person(3)]);
    undergo(draft, 1, 'attacked', 2);
    undergo(draft, 1, 'attacked', 3);
    draft.time += HOUR;
    undergo(draft, 1, 'attacked', 2);
    expect(ordealsOf(draft).map(({ time }) => time)).toEqual([2 * HOUR, 2 * HOUR, 3 * HOUR]);
  });

  it('is one attack for a companion who is struck several times in a fight they joined', () => {
    const draft = scene([person(1), person(2), person(3)]);
    unite(draft, [1, 3]);
    let fight = startFight(draft, 2, 3, false);
    for (let blow = 0; blow < 5; blow++) {
      draft.contestants[1] = { ...npcIn(draft), health: 100 };
      fight = takeFightTurn(draft, fight, 2, { type: 'attack', target: 1 }, []).fight;
      fight = patchFighter(fight, 2, { about: null });
    }
    expect(memoriesOf(npcIn(draft).mind).find(({ kind }) => kind === 'attacked')?.count).toBeGreaterThan(1);
    expect(ordealsOf(draft)).toHaveLength(1);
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
  expect(state.contestants.some(({ mind }) => mind?.experiences.some(({ hardening }) => hardening > 0))).toBe(true);
  const parsed = parseReplay(JSON.stringify(replay));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(playReplay(parsed.replay)).toMatchObject({ state });
});
