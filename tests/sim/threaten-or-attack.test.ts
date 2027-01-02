import { describe, expect, it } from 'vitest';
import type { Contestant, DraftState } from '../../src/sim/index.ts';
import { appearanceOf } from '../../src/sim/appearance.ts';
import { record } from '../../src/sim/groups.ts';
import { createItem, type PlainItemType } from '../../src/sim/items.ts';
import { makeKiller } from '../../src/sim/killers.ts';
import { undergo } from '../../src/sim/lives.ts';
import { endViolence } from '../../src/sim/modifiers.ts';
import { createRng } from '../../src/sim/rng.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { wantsToWarn } from '../../src/sim/warnings.ts';
import { playerOf } from './helpers.ts';
import { arrive, ASLEEP, HERE, HOUR, noticed, person, scene, stageOf, STILL, type Changes, type Npc } from './people.ts';

const DAY = 24 * HOUR;
const carrying = (...types: PlainItemType[]) => ({ items: types.map((type) => createItem(type)) });
const DESPERATE: Changes = {
  ...STILL, ...carrying('knife'), nourishedUntil: 0,
  traits: { empathy: 30, aggression: 85, determinism: 75, temptation: 100 },
  mind: { value: 'own-life', goal: goalOf('survive') },
};

const npcIn = (draft: DraftState, id = 1) => draft.contestants[id] as Npc;
const after = (time: number) => (draft: DraftState) => { draft.time = time; };
/** By someone other than the player, once in each of the last hours. They fought it off each time. */
const attackedBefore = (draft: DraftState) => {
  for (let hour = 0; hour < 4; hour++) {
    undergo(draft, 1, 'attacked', 2);
    endViolence(draft, 1, 'fought-off');
    draft.time += HOUR;
  }
};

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

  it('attacks without a word once others have attacked them again and again', () => {
    expect(meeting(person(1, DESPERATE), attackedBefore)).toBe('fight');
  });

  it('still threatens them on the last day if nobody has ever harmed them', () => {
    expect(meeting(person(1, DESPERATE), after(6 * DAY + 2 * HOUR))).toBe('threatened');
  });

  it('attacks without a word if they are a killer', () => {
    const killer = makeKiller(person(1, { ...DESPERATE, ...carrying('axe') }), createRng(1, 0)) as Npc;
    expect(meeting(killer, after(DAY + 2 * HOUR))).toBe('fight');
  });

  it('attacks without a word if they are out for revenge on the player', () => {
    const goal = goalOf('kill', 0);
    expect(meeting(person(1, { ...DESPERATE, mind: { value: 'own-life', goal } }))).toBe('fight');
  });

  it('never attacks if they refuse to kill, whatever they went through', () => {
    expect(meeting(person(1, { ...DESPERATE, mind: { base: 'pacifist' } }), attackedBefore)).toBe('threatened');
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
