import { describe, expect, it } from 'vitest';
import { CONFIG, conversationView, createGame, parseReplay, playReplay, recordAction, startReplay, step, type Action, type ContestantId, type DraftState, type GameState } from '../../src/sim/index.ts';
import { newTalk } from '../../src/sim/conversation.ts';
import { insistenceWith, mannerOf } from '../../src/sim/facts.ts';
import { feelingToward } from '../../src/sim/feelings.ts';
import { takeOn } from '../../src/sim/goals.ts';
import { separate, unite } from '../../src/sim/groups.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { copyState } from '../../src/sim/step.ts';
import { accept, FOOD, lived, playerOf, roundTrip } from './helpers.ts';
import { HOUR, outcomeOf, person, replyOf, say, talking, type Changes, type Npc, type Said } from './people.ts';

/** One of each manner. None of them wants to come along. */
const NOT_KEEN = { goal: goalOf('survive') } as const;
const LOSS = lived('death', HOUR, 2);
const HARD: Changes = { traits: { empathy: 35, aggression: 75, determinism: 100, temptation: 95 }, items: [FOOD], mind: { ...NOT_KEEN, value: 'own-life' } };
const FRIGHTENED: Changes = { traits: { empathy: 20, aggression: 30, determinism: 0, temptation: 5 }, items: [FOOD], mind: NOT_KEEN };
const FRIENDLY: Changes = { traits: { empathy: 65, aggression: 45, determinism: 60 }, items: [FOOD], mind: NOT_KEEN };
const GRIEVING: Changes = { traits: { empathy: 35, temptation: 35 }, items: [FOOD], mind: { ...NOT_KEEN, experiences: [LOSS], feelings: [{ toward: 2, affection: 80, trust: 60, fear: 0 }] } };
const MANNERS = { hard: HARD, frightened: FRIGHTENED, friendly: FRIENDLY, grieving: GRIEVING };

const friendOf = (who: Changes): Npc[] => [
  person(1, { ...who, ...(who === GRIEVING && { ties: [{ kind: 'family', with: 2 }] }) }),
  person(2, { position: { x: 80, y: 80 }, ...(who === GRIEVING && { health: 0, death: { cause: 'killed', time: HOUR } }) }),
];
/** Dice with which nobody is worn down, unless a test says so. */
const start = (who: Changes, setUp?: (draft: DraftState) => void) => talking(friendOf(who), {}, setUp);
const askLine = (state: GameState) => conversationView(state)?.lines.find(({ id }) => id.startsWith('ask-now') || id === 'ask-again' || id === 'ask-anyway')?.id as string;
const ask = (state: GameState): Said => say(state, askLine(state));
/** Meet them again so much later, with whatever has happened since. */
function again({ state }: Said, since = HOUR, change: (draft: DraftState) => void = () => {}): GameState {
  const draft = copyState(state);
  draft.time += since;
  draft.fights = [];
  change(draft);
  const me = draft.contestants[1] as Npc;
  draft.contestants[1] = { ...me, position: playerOf(draft).position, activity: null, nourishedUntil: Math.max(me.nourishedUntil, draft.time + 100 * HOUR) };
  draft.encounter = { other: 1, stage: 'talk', isWatched: false, cameToTalk: false, asked: [], fight: null, talk: newTalk('stranger') };
  return roundTrip(draft);
}
/** The first dice for which the next question goes a certain way. */
function withDice(state: GameState, test: (said: Said) => boolean): Said {
  for (let i = 0; i < 300; i++) {
    const said = ask({ ...state, rng: { a: i, b: i * 7919, c: 5, d: 1 } });
    if (test(said)) return said;
  }
  throw new Error('Never happens');
}
const feelsOf = (state: GameState, id: ContestantId = 1) => feelingToward((state.contestants[id] as Npc).mind, 0, state.time);
const isWarning = ({ events }: Said) => events.some((event) => event.type === 'talk-over' && event.isWarning === true);
const insistedIn = ({ state }: Said) => state.talks.at(-1)?.insisted;
const lastEntry = ({ state }: Said, type: string) => state.history.findLast((entry) => entry.who === 1 && entry.type === type);

describe('insisting', () => {
  it.each(Object.entries(MANNERS))('is met with a warning first, by the %s', (manner, who) => {
    const refused = ask(start(who));
    expect(['refuses', 'not-yet']).toContain(outcomeOf(refused));
    expect(isWarning(refused)).toBe(false);
    expect(insistedIn(refused)).toBeUndefined();
    const next = again(refused);
    expect(mannerOf(next.contestants[1] as Npc, next.time)).toBe(manner);
    // Whatever the dice, it is never worse than that.
    for (let i = 0; i < 40; i++) {
      const asked = ask({ ...next, rng: { a: i, b: i * 7919, c: 5, d: 1 } });
      expect(['refuses', 'joins']).toContain(outcomeOf(asked));
      expect(insistedIn(asked)).toBe(outcomeOf(asked) === 'joins' ? 'gave-in' : 'warned');
      expect(isWarning(asked)).toBe(outcomeOf(asked) !== 'joins');
    }
    const warned = withDice(next, (said) => outcomeOf(said) === 'refuses');
    expect(replyOf(warned)).toMatch(/I said no|I told you no/);
    const [before, after] = [feelsOf(next), feelsOf(warned.state)];
    if (manner === 'frightened') expect(after.fear).toBeGreaterThan(before.fear);
    expect(after.trust).toBeLessThan(before.trust);
    expect(after.affection).toBeLessThan(before.affection);
    // They remember it.
    expect(insistenceWith(warned.state, 1)).toEqual({ isInsisting: true, isWarned: true });
    expect(conversationView(again(warned))?.says).not.toBe(conversationView(next)?.says);
  });

  it('goes differently after that, by character and with reasons', () => {
    const after = (who: Changes) => {
      const warned = withDice(again(ask(start(who))), (said) => outcomeOf(said) === 'refuses');
      const asked = withDice(again(warned), (said) => outcomeOf(said) !== 'joins');
      expect(insistedIn(asked)).toBe('again');
      expect(isWarning(asked)).toBe(false);
      return asked;
    };
    const [hard, frightened, friendly, grieving] = [HARD, FRIGHTENED, FRIENDLY, GRIEVING].map(after) as [Said, Said, Said, Said];
    expect([hard, frightened, friendly, grieving].map(outcomeOf)).toEqual(['attacks', 'leaves', 'leaves', 'refuses']);
    expect(new Set([hard, frightened, friendly, grieving].map(replyOf)).size).toBe(4);
    const because = expect.arrayContaining([{ type: 'situation', situation: 'kept-asking', about: 0 }]);
    expect(lastEntry(hard, 'attacked')?.reasons).toEqual(because);
    for (const left of [frightened, friendly]) expect(lastEntry(left, 'walked-off')?.reasons).toEqual(because);
    expect(replyOf(grieving)).toBe('...');
    expect(hard.state.encounter?.stage).toBe('fight');
  });

  it('adds up', () => {
    let said = ask(start(GRIEVING));
    const trust = [0, 1, 2].map(() => {
      said = withDice(again(said), (one) => outcomeOf(one) !== 'joins');
      return feelsOf(said.state).trust;
    });
    expect(trust[1]).toBeLessThan(trust[0] as number);
    expect(trust[2]).toBeLessThan(trust[1] as number);
  });

  it('now and then wears down someone who was close to yes, and nobody else', () => {
    const { wornDown } = CONFIG.encounters.conversation.insisting;
    const outcomes = (empathy: number) => {
      const next = again(ask(start({ traits: { empathy }, items: [FOOD], mind: { goal: goalOf('leave', null, 'answers') } })));
      return Array.from({ length: 100 }, (_, i) => outcomeOf(ask({ ...next, rng: { a: i, b: i * 7919, c: 5, d: 1 } })));
    };
    expect(wornDown).toBeGreaterThan(0);
    // Those with the least empathy who say yes to a fair question are a little above those with the most who can be worn down.
    const least = Array.from({ length: 100 }, (_, i) => i).find((empathy) => outcomeOf(ask(start({ traits: { empathy }, items: [FOOD], mind: { goal: goalOf('leave', null, 'answers') } }))) === 'joins') as number;
    const joined = outcomes(least - 1).filter((outcome) => outcome === 'joins').length;
    expect(joined).toBeGreaterThan(0);
    expect(joined).toBeLessThan(40);
    expect(outcomes(5)).not.toContain('joins');
  });
});

describe('asking again at no cost', () => {
  const { askAgainHours } = CONFIG.encounters.conversation;
  const isFree = (state: GameState) => {
    expect(insistenceWith(state, 1)).toEqual({ isInsisting: false, isWarned: false });
    const asked = ask(state);
    expect(insistedIn(asked)).toBeUndefined();
    expect(outcomeOf(asked)).not.toBe('attacks');
    expect(feelsOf(asked.state)).toEqual(feelsOf(state));
  };

  it('takes a fair wait, longer after a refusal, and also after a warning', () => {
    for (const who of [HARD, FRIENDLY]) {
      const refused = ask(start(who));
      const wait = askAgainHours[outcomeOf(refused) as 'refuses' | 'not-yet'] * HOUR;
      expect(insistenceWith(again(refused, wait - 1), 1).isInsisting).toBe(true);
      isFree(again(refused, wait));
      const warned = withDice(again(refused), (said) => outcomeOf(said) === 'refuses');
      expect(insistenceWith(again(warned, wait - 1), 1)).toEqual({ isInsisting: true, isWarned: true });
      isFree(again(warned, wait));
    }
  });

  const refused = ask(start(HARD));
  const warned = withDice(again(refused), (said) => outcomeOf(said) === 'refuses');
  const help = (type: 'shared-food' | 'brought-word' | 'promised-to-look', to: ContestantId) => (draft: DraftState) =>
    void draft.history.push({ time: draft.time, at: { x: 0, y: 0 }, who: 0, type, with: [to], reasons: [] });

  it.each<[string, (draft: DraftState) => void]>([
    ['food', help('shared-food', 1)],
    ['news', help('brought-word', 1)],
    ['a promise to look for someone', help('promised-to-look', 1)],
    ['a wound', (draft) => void (draft.contestants[1] = { ...(draft.contestants[1] as Npc), health: 20 })],
  ])('or a real change: %s', (_, change) => {
    for (const no of [refused, warned]) isFree(again(no, HOUR, change));
  });

  it('is not earned by helping others, or by what was so before', () => {
    expect(insistenceWith(again(refused, HOUR, help('shared-food', 2)), 1).isInsisting).toBe(true);
    const hurt = ask(start({ ...HARD, health: 20 }));
    expect(insistenceWith(again(hurt), 1).isInsisting).toBe(true);
    const looking = ask(start({ ...FRIENDLY, ties: [{ kind: 'family', with: 2 }], mind: { goal: goalOf('find', 2) } }, (draft) => void takeOn(draft, 1)));
    if (outcomeOf(looking) !== 'joins') expect(insistenceWith(again(looking), 1).isInsisting).toBe(true);
  });

  it('works for food given in the game itself', () => {
    const next = again(refused, HOUR, (draft) => {
      draft.contestants[0] = { ...playerOf(draft), items: [FOOD, FOOD] };
      draft.contestants[1] = { ...(draft.contestants[1] as Npc), items: [] };
    });
    const hungry = roundTrip({ ...next, contestants: next.contestants.map((one) => (one.id === 1 ? { ...one, nourishedUntil: 0 } : one)) }) as GameState;
    // Going hungry since they said no is a change in itself.
    expect(insistenceWith(hungry, 1).isInsisting).toBe(false);
    const fed = say(hungry, 'share-food').state;
    expect(insistenceWith(fed, 1).isInsisting).toBe(false);
  });

  it('starts afresh once they have travelled together', () => {
    const joined = { with: 1, time: refused.state.time + 1, outcome: 'joins', said: ['ask-now'], moved: { affection: 0, trust: 0, fear: 0 } } as const;
    const next = again(refused, HOUR, (draft) => {
      draft.talks = [...draft.talks, joined];
      unite(draft, [0, 1]);
      separate(draft, 1);
    });
    expect(insistenceWith(next, 1).isInsisting).toBe(false);
  });
});

describe('insisting in replays', () => {
  it('plays back exactly', { timeout: 60_000 }, () => {
    for (const seed of [2, 7, 13]) {
      const options = { scenario: 'meet-refused', contestants: 12 } as const;
      let state = createGame(seed, options);
      let replay = startReplay({ commit: 'a', isDirty: false }, seed, options, state);
      const act = (action: Action) => {
        state = accept(step(state, action));
        replay = recordAction(replay, action, state);
      };
      act({ type: 'talk' });
      act({ type: 'say', line: askLine(state) });
      expect(state.talks.at(-1)?.insisted).toBeDefined();
      const parsed = parseReplay(JSON.stringify(replay));
      if (!parsed.ok) throw new Error(parsed.error);
      const playback = playReplay(parsed.replay);
      expect(playback.divergence).toBeNull();
      expect(playback.state).toStrictEqual(state);
      expect(roundTrip(state)).toStrictEqual(state);
    }
  });
});
