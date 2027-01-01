import { describe, expect, it } from 'vitest';
import { conversationView, step, type DraftState, type EncounterAction, type GameState } from '../../src/sim/index.ts';
import { end, meetPlayer } from '../../src/sim/encounters.ts';
import { createItem } from '../../src/sim/items.ts';
import { accept, FOOD, playerOf, roundTrip, WEAPON } from './helpers.ts';
import { CALM, FURIOUS, hunter, meets, PEACEFUL } from './hunters.ts';
import { HOUR, say, typesOf, until, type Changes } from './people.ts';

/** The player demands something from someone who is after them, in the middle of a talk about it. */

const DEMANDS = [{ type: 'demand-food' }, { type: 'demand-weapon' }] as const satisfies readonly EncounterAction[];
const RUDE: Changes = { ...PEACEFUL, traits: FURIOUS.traits as object };
const revengeOf = (state: GameState) => state.contestants[1]?.mind?.revenge;
const outcomes = ({ talks }: GameState) => talks.map(({ outcome }) => outcome);

/** They would kill, but not someone with a gun. */
const HESITANT: Changes = { traits: { empathy: 80, aggression: 50, determinism: 5, temptation: 10 }, mind: { value: 'fairness' } };
const agrees = (character: Changes, setUp?: (draft: DraftState) => void, player: Changes = {}): GameState =>
  accept(step(meets(hunter(1, {}, { items: [FOOD, WEAPON], ...character }), player, [0, 1], [], setUp).draft, { type: 'talk' }));
const hadFirstTalk = (draft: DraftState) => {
  draft.talks = [{
    with: 1, time: draft.time - HOUR / 2, outcome: 'leaves', about: { since: HOUR, kind: 'hurt' }, said: ['own-up'], moved: { affection: 0, trust: 0, fear: 0 },
  }];
};
/** The two part after this, and the player has no gun any more when they meet an hour later. */
const meetsAgain = (state: GameState): DraftState => {
  const draft = roundTrip(state) as DraftState;
  end(draft, 'parted');
  expect(revengeOf(draft)).toMatchObject({ stage: 'hunting', since: HOUR, isConfronting: false });
  draft.contestants[0] = { ...playerOf(draft), items: [] };
  draft.time += HOUR;
  draft.meetings = [{ between: [0, 1], aware: [0, 1], hasLooked: true }];
  meetPlayer(draft, 1);
  return draft;
};

describe.each(DEMANDS)('$type in the second talk', (demand) => {
  describe.each<[string, string[]]>([['at once', []], ['after a line', ['again-was-wrong']]])('%s', (_, said) => {
    const demanded = (character: Changes) => {
      const talk = say(agrees(character, hadFirstTalk), ...said).state;
      expect(talk.encounter?.talk?.tree).toBe('hunter-again');
      const result = step(talk, demand);
      if (!result.ok) throw new Error(result.reason);
      return result;
    };

    it.each([['calm', CALM], ['peaceful', PEACEFUL], ['rude, but refuse to kill', RUDE]])('has them give up for good, and then answer: %s', (__, character) => {
      const { state, events } = demanded(character);
      expect(outcomes(state)).toEqual(['leaves', 'gives-up']);
      expect(state.history).toContainEqual(expect.objectContaining({ who: 1, type: 'gave-up-revenge', with: [0] }));
      expect(revengeOf(state)?.since).not.toBe(HOUR);
      expect(typesOf(events)).toContain('threat-answered');
    });

    it('has the furious attack instead of answering', () => {
      const { state, events } = demanded(FURIOUS);
      expect(outcomes(state)).toEqual(['leaves', 'attacks']);
      expect(state.encounter?.stage).toBe('fight');
      expect(typesOf(events)).not.toContain('threat-answered');
    });
  });
});

describe.each(DEMANDS)('$type in the first talk', (demand) => {
  const demanded = (character: Changes, ...said: string[]) => {
    const talk = say(agrees(character, undefined, { items: [createItem('pistol')] }), ...said).state;
    const { state } = until(talk, demand, (after) => after.encounter?.stage === 'face-off');
    expect(outcomes(state)).toEqual(['parted']);
    return state;
  };

  it.each<[string, string[], RegExp]>([
    ['without an answer', [], /never gave me an answer|don't have an answer from you/],
    ['after an answer', ['own-up'], /You told me it was you|You were honest with me/],
  ])('has those who refuse to kill come back once, %s', (_, said, opening) => {
    const second = accept(step(meetsAgain(demanded(PEACEFUL, ...said)), { type: 'talk' }));
    expect(second.encounter?.talk?.tree).toBe('hunter-again');
    expect(conversationView(second)?.says).toMatch(opening);
  });

  it('has those who would kill attack on sight', () => {
    expect(meetsAgain(demanded(HESITANT)).encounter?.stage).toBe('fight');
  });

  it('still leaves room for a second one if the two talk on right after it', () => {
    const goesOn = accept(step(demanded({ ...PEACEFUL, traits: { empathy: 80, aggression: 60 } }), { type: 'talk' }));
    const left = accept(step(goesOn, demand));
    expect(outcomes(left)).toEqual(['parted', 'parted']);
    expect(accept(step(meetsAgain(left), { type: 'talk' })).encounter?.talk?.tree).toBe('hunter-again');
  });
});
