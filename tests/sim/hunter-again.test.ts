import { describe, expect, it } from 'vitest';
import {
  conversationView,
  createGame,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  type Action,
  type ContestantId,
  type DraftState,
  type GameState,
  type Revenge,
  type TalkRecord,
  type Wrong,
} from '../../src/sim/index.ts';
import { HUNTER } from '../../src/sim/dialogue/hunter.ts';
import { HUNTER_AGAIN } from '../../src/sim/dialogue/hunter-again.ts';
import { newTalk, rememberTalk } from '../../src/sim/conversation.ts';
import { undergo } from '../../src/sim/lives.ts';
import { hasHadWords } from '../../src/sim/revenge/earlier-talks.ts';
import { confront, haveHadItOut, wantsWords } from '../../src/sim/revenge/words.ts';
import { accept } from './helpers.ts';
import { CALM, facing, FURIOUS, hunter, meets, PEACEFUL, REFUSING } from './hunters.ts';
import { HERE, HOUR, linesOf, outcomeOf, person, say, scene, type Npc } from './people.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';

const TOLD = { kind: 'killed-companion', victim: 2, toldBy: 3 } as const;
const revengeOf = (state: GameState, id: ContestantId) => state.contestants[id]?.mind?.revenge;
/** The player's talk with them an hour later than they took it up. */
const earlier = (said: readonly string[], more: Partial<TalkRecord> = {}) => (draft: DraftState) => {
  const { since, wrong } = revengeOf(draft, 1) as Revenge;
  const about = { since, kind: wrong.kind };
  draft.talks = [{ with: 1, time: draft.time - HOUR / 2, outcome: 'leaves', about, said, moved: { affection: 0, trust: 0, fear: 0 }, ...more }];
};
/** They find the player for the second time, and the player agrees to talk. */
const returns = (me: Npc, said: readonly string[] = ['nothing-to-say']) =>
  accept(step(meets(me, {}, [0, 1], [person(2), person(3)], earlier(said)).draft, { type: 'talk' }));

const textsIn = (tree: typeof HUNTER) =>
  Object.values(tree.nodes).flatMap((node) => [
    ...node.says.flatMap(({ text, or = [] }) => [text, ...or]),
    ...('lines' in node ? node.lines.map(({ text }) => text) : []),
  ]);
/** Every way through the second talk, up to its end. */
function endingsOf(state: GameState): GameState[] {
  if (state.encounter?.stage !== 'talk') return [state];
  return linesOf(state).flatMap((line) => endingsOf(say(state, line).state));
}

describe('a denial', () => {
  it('is only there for those who were told', () => {
    expect(linesOf(facing(hunter(1, TOLD), {}, [person(2), person(3)]))).toContain('was-not-me');
    expect(linesOf(facing(hunter(1, { ...TOLD, toldBy: null }), {}, [person(2)]))).not.toContain('was-not-me');
  });
});

describe('the first answers on the menu', () => {
  const attackedBy = (attacker: ContestantId, victim: ContestantId) => (draft: DraftState) => {
    draft.fights = [{ between: [attacker, victim], position: HERE, time: HOUR, isSurprise: false, turns: 3, end: 'death', by: 0 }];
  };
  const SEEN = { ...TOLD, toldBy: null };
  it.each<[string, Partial<Wrong>, ContestantId, string[]]>([
    ['told', TOLD, 0, ['own-up', 'was-not-me', 'nothing-to-say', 'only-one-lives']],
    ['told, and the victim began', TOLD, 2, ['victim-began', 'own-up', 'was-not-me', 'nothing-to-say']],
    ['not told, and the victim began', SEEN, 2, ['victim-began', 'own-up', 'say-sorry', 'nothing-to-say']],
    ['not told, and they began', { wasAttacked: false }, 0, ['they-began', 'own-up', 'say-sorry', 'nothing-to-say']],
    ['not told, and nobody else began', SEEN, 0, ['own-up', 'say-sorry', 'nothing-to-say', 'only-one-lives']],
  ])('%s', (_, wrong, attacker, shown) => {
    expect(linesOf(facing(hunter(1, wrong), {}, [person(2), person(3)], attackedBy(attacker, attacker === 0 ? 2 : 0)))).toEqual(shown);
  });
});

describe('at the very time at which the revenge starts', () => {
  const LESSER = { mind: { revenge: { ...(hunter(1).mind.revenge as Revenge), since: 0 } } };
  /** `happen` at that time, before `me` is after someone for something new, and then an hour goes by. */
  const later = (before: Npc, happen: (draft: DraftState) => void, me: Npc) => {
    const draft = scene([before, person(2)]);
    draft.time = HOUR;
    happen(draft);
    draft.contestants[1] = me;
    draft.time += HOUR;
    return draft;
  };
  const opensWith = (draft: DraftState) => {
    draft.encounter = { other: 1, stage: 'face-off', isWatched: false, cameToTalk: true, asked: [], fight: null };
    return accept(step(draft, { type: 'talk' })).encounter?.talk?.tree;
  };

  it('an ordinary chat is no first talk', () => {
    const chat = (draft: DraftState) => rememberTalk(draft, 1, { ...newTalk('stranger'), said: ['just-talk'] }, 'attacks');
    const draft = later(person(1), chat, hunter(1, {}, CALM));
    expect(hasHadWords(draft, draft.contestants[1] as Npc)).toBe(false);
    expect(wantsWords(draft, 1)).toBe(true);
    expect(opensWith(draft)).toBe('hunter');
  });

  it('nor is a talk about an older and lesser wrong', () => {
    const talk = (draft: DraftState) => rememberTalk(draft, 1, { ...newTalk('hunter'), said: ['own-up'] }, 'attacks');
    const draft = later(hunter(1, {}, LESSER), talk, hunter(1, { kind: 'killed-companion', victim: 2 }, CALM));
    expect(hasHadWords(draft, draft.contestants[1] as Npc)).toBe(false);
    expect(opensWith(draft)).toBe('hunter');
  });

  it('nor is having had it out about one with someone else', () => {
    const talk = (draft: DraftState) => confront(draft, 1, 2);
    const hadWords = (before: Npc, me: Npc) => {
      const draft = later(before, talk, me);
      return hasHadWords(draft, draft.contestants[1] as Npc);
    };
    const same = hunter(1, {}, PEACEFUL, 2);
    expect(hadWords(hunter(1, {}, LESSER, 2), hunter(1, { kind: 'killed-companion', victim: 3 }, PEACEFUL, 2))).toBe(false);
    expect(hadWords(same, same)).toBe(true);
  });
});

describe('a second talk', () => {
  it.each<[string, string[], RegExp]>([
    ['admitted it', ['own-up'], /You told me it was you|You were honest with me/],
    ['denied it', ['was-not-me', 'told-you-wrong'], /said it wasn't you/],
    ['admitted it in the end', ['was-not-me', 'was-me-after-all'], /You told me it was you|You were honest with me/],
    ['gave no answer', ['nothing-to-say'], /never gave me an answer|don't have an answer from you/],
  ])('opens with what the player said: %s', (_, said, opening) => {
    const state = returns(hunter(1, TOLD, CALM), said);
    expect(state.encounter?.talk?.tree).toBe('hunter-again');
    expect(conversationView(state)?.says).toMatch(opening);
    expect(linesOf(state).length).toBeGreaterThanOrEqual(3);
  });

  it('repeats nothing from the first', () => {
    const first = new Set(textsIn(HUNTER));
    expect(textsIn(HUNTER_AGAIN).filter((text) => first.has(text))).toEqual([]);
  });

  it.each([['calm', CALM], ['furious', FURIOUS], ['peaceful', PEACEFUL]])('is never left open, whatever the player says: %s', (_, character) => {
    const endings = endingsOf(returns(hunter(1, {}, character)));
    expect(endings.length).toBeGreaterThan(8);
    for (const state of endings) {
      expect(['peace', 'gives-up', 'attacks']).toContain(state.talks.at(-1)?.outcome);
      if (state.talks.at(-1)?.outcome !== 'attacks') expect(revengeOf(state, 1)).toBeNull();
    }
  });

  it('never brings an attack from those who refuse to kill', () => {
    const rude = { ...PEACEFUL, traits: { ...FURIOUS.traits } };
    const outcomes = endingsOf(returns(hunter(1, {}, rude))).map(({ talks }) => talks.at(-1)?.outcome);
    expect(outcomes).toContain('gives-up');
    expect(outcomes).not.toContain('attacks');
  });

  it('is settled as well if the player walks away in the middle', () => {
    expect(revengeOf(accept(step(returns(hunter(1, {}, PEACEFUL)), { type: 'walk-away' })), 1)).toBeNull();
  });

  it('is settled for those who refuse to kill if the player flees from it', () => {
    const { draft } = meets(hunter(1, {}, PEACEFUL), {}, [0, 1], [], earlier(REFUSING));
    expect(revengeOf(accept(step(draft, { type: 'flee' })), 1)).toBeNull();
  });

  it('leaves them open to being asked along later', () => {
    const state = facing(hunter(1), {}, [], (draft) => {
      earlier([], { outcome: 'gives-up' })(draft);
      const me = draft.contestants[1] as Npc;
      draft.contestants[1] = { ...me, mind: { ...me.mind, revenge: null, goal: goalOf('leave', null, 'answers') } };
      draft.encounter = { ...(draft.encounter as NonNullable<GameState['encounter']>), talk: { ...(draft.encounter?.talk as NonNullable<NonNullable<GameState['encounter']>['talk']>), tree: 'stranger' } };
    });
    expect(linesOf(state)).toContain('ask-now');
  });
});

describe('coming back with words', () => {
  const wants = (said: Partial<TalkRecord>, setUp: (draft: DraftState) => void = () => {}) => {
    const draft = scene([hunter(1, {}, FURIOUS)]);
    earlier(REFUSING, said)(draft);
    setUp(draft);
    return wantsWords(draft, 1);
  };

  it('is for those who left the first talk, and not for those who attacked', () => {
    expect(wants({})).toBe(true);
    expect(wants({ outcome: 'attacks' })).toBe(false);
  });

  it('is over once the player has attacked them since', () => {
    expect(wants({}, (draft) => undergo(draft, 1, 'attacked', 0))).toBe(false);
  });

  it('happens only once', () => {
    expect(wants({}, (draft) => {
      draft.talks = [...draft.talks, { ...(draft.talks[0] as TalkRecord), time: draft.time - 60 }];
    })).toBe(false);
  });
});

describe('two others', () => {
  it('settle it the second time, even if it comes to blows each time', () => {
    const draft = scene([hunter(1, {}, PEACEFUL, 2), person(2)]);
    const haveItOut = () => {
      confront(draft, 1, 2);
      undergo(draft, 1, 'attacked', 2);
      haveHadItOut(draft, 1);
    };
    haveItOut();
    expect(revengeOf(draft, 1)).toMatchObject({ stage: 'hunting', isConfronting: false });
    draft.time += HOUR;
    haveItOut();
    expect(revengeOf(draft, 1)).toBeNull();
  });
});

describe('the scenarios', () => {
  it.each([
    ['hunter-returns-harmless', 3, 'peace', ['again-was-wrong', 'again-leave-you-be']],
    ['hunter-returns', 1, 'gives-up', ['again-was-wrong', 'again-leave-you-be']],
    ['hunter-returns', 1, 'attacks', ['again-not-over-this', 'again-get-over-it']],
  ] as const)('%s on seed %i can end in %s, and plays back exactly', (scenario, seed, outcome, lines) => {
    const options = { scenario, contestants: 12 };
    let state = createGame(seed, options);
    let replay = startReplay({ commit: 'a', isDirty: false }, seed, options, state);
    for (const line of lines) {
      const action: Action = { type: 'say', line };
      const result = step(state, action);
      if (!result.ok) throw new Error(result.reason);
      ({ state } = result);
      replay = recordAction(replay, action, state);
      if (line === lines.at(-1)) expect(outcomeOf(result)).toBe(outcome);
    }
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    const playback = playReplay(parsed.replay);
    expect(playback.divergence).toBeNull();
    expect(playback.state).toStrictEqual(state);
  });
});
