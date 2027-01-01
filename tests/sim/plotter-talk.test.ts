import { describe, expect, it } from 'vitest';
import { CONFIG, createGame, step, type DraftState, type GameState, type Mind, type Plot } from '../../src/sim/index.ts';
import type { Manner } from '../../src/sim/dialogue/types.ts';
import { ASKED_WHAT_IS_WRONG, HOLDING_BACK, SPEAKS_DARKLY, TO_ATTEMPTS } from '../../src/sim/dialogue/plotter.ts';
import { HAPPENINGS } from '../../src/sim/dialogue/remarks.ts';
import { separate, unite, updateMind } from '../../src/sim/groups.ts';
import { undergo } from '../../src/sim/lives.ts';
import { considerPlot } from '../../src/sim/plotting.ts';
import { firstDayWith } from '../../src/sim/pressure.ts';
import { accept, playerOf, roundTrip } from './helpers.ts';
import { HOUR, linesOf, person, replyOf, say, STILL } from './people.ts';

const RULES = CONFIG.betrayal;
const DAY = 24 * HOUR;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);

/** A camp with a companion who plans to kill the player, and has let something slip. */
const camp = (seed = 3) => createGame(seed, { contestants: 12, scenario: 'companion-plans-it' });
const plotterIn = ({ contestants }: GameState) => contestants.findIndex(({ mind }) => mind?.plot);
const START = camp();
const PLOTTER = plotterIn(START);

const changed = (state: GameState, change: (draft: DraftState) => void): GameState => {
  const draft = roundTrip(state) as DraftState;
  change(draft);
  return draft;
};
const withMind = (state: GameState, change: (mind: Mind) => Partial<Mind>, id = PLOTTER) =>
  changed(state, (draft) => updateMind(draft, id, (mind) => ({ ...mind, ...change(mind) })));
const mindOf = (state: GameState, id = PLOTTER) => state.contestants[id]?.mind as Mind;
const plotOf = (state: GameState, id = PLOTTER) => mindOf(state, id).plot;
const approach = (state: GameState, companion = PLOTTER) => accept(step(state, { type: 'talk-to', companion }));
const talk = (state: GameState, ...lines: string[]) => say(approach(state), ...lines).state;
const answerTo = (state: GameState, ...lines: string[]) => replyOf(say(approach(state), ...lines)) as string;
const considered = (state: GameState) => changed(state, (draft) => considerPlot(draft, PLOTTER));
const softened = (state: GameState) => withMind(state, () => ({ feelings: [{ toward: state.playerId, affection: 60, trust: 60, fear: 0 }] }));
const droppedAlone = () => considered(softened(START));

const WON = talk(START, 'acting-strange', 'feed-plotter');
const LOST = talk(START, 'acting-strange', 'watching-you');

const textsOf = (options: readonly { text: string; or?: readonly string[] }[]) => options.flatMap(({ text, or = [] }) => [text, ...or]);
/** With the gaps cut out, so that a filled text can be looked up. */
const isFrom = (options: Parameters<typeof textsOf>[0], said: string) =>
  textsOf(options).some((text) => text.split(/\{\w+\}/).every((part) => said.includes(part)));

describe('one chance to change their mind', () => {
  it('ends the plan at once in the game the user played, and the next talk is not dark', () => {
    const start = createGame(2818842674, { scenario: 'companion-plans-it' });
    const id = plotterIn(start);
    const { state } = say(approach(start, id), 'acting-strange', 'feed-plotter');
    expect(plotOf(state, id)).toBeUndefined();
    expect(state.history).toContainEqual(expect.objectContaining({ type: 'gave-up-plan', who: id, time: start.time }));
    expect(isFrom(HOLDING_BACK, replyOf(say(approach(state, id), 'how-are-you')) as string)).toBe(true);
  });

  it('is settled by any talk, asked or not', () => {
    expect(plotOf(talk(softened(START), 'keep-going'))).toBeUndefined();
  });

  it('stays open after a talk in which the player did not ask', () => {
    const state = talk(START, 'keep-going');
    expect(plotOf(state)?.firm).toBeUndefined();
    expect(linesOf(approach(state))).toContain('acting-strange');
  });

  it('is gone once the player has asked, whatever came of it', () => {
    for (const state of [WON, LOST]) expect(linesOf(approach(state))).not.toContain('acting-strange');
  });

  it('needs a hint', () => {
    expect(linesOf(approach(withMind(START, () => ({ isHintOpen: false }))))).not.toContain('acting-strange');
  });

  it('makes them firm when it fails, so that later food and warmth no longer count', () => {
    const later = changed(softened(LOST), (draft) => undergo(draft, PLOTTER, 'gave-last-food', draft.playerId));
    expect(plotOf(considered(later))).toMatchObject({ victim: START.playerId });
    expect(plotOf(talk(later, 'keep-going'))).toBeDefined();
  });

  it('stays firm through later talks with food and warm words', () => {
    const { firm } = plotOf(LOST) as Plot;
    let state = LOST;
    for (const lines of [['feed-companion'], ['how-are-you', 'thank-companion'], ['how-are-you', 'still-alive'], ['keep-going']]) {
      state = talk(state, ...lines);
      expect(plotOf(state)?.firm).toEqual(firm);
    }
  });

  it('does not keep a firm plan alive once they part', () => {
    expect(plotOf(considered(changed(LOST, (draft) => separate(draft, PLOTTER))))).toBeUndefined();
  });

  it('does not keep a firm plan alive once they have other reasons not to', () => {
    expect(plotOf(considered(withMind(LOST, () => ({ base: 'pacifist' }))))).toBeUndefined();
  });

  it('can still be asked about once when they had dropped the plan by themselves', () => {
    const asked = talk(droppedAlone(), 'acting-strange', 'watching-you');
    expect(linesOf(approach(asked))).not.toContain('acting-strange');
  });

  it('is followed by no more hints', () => {
    const later = changed(LOST, (draft) => {
      const plot = plotOf(draft);
      draft.time += RULES.hints.everyHours * HOUR;
      draft.companionNews = [];
      updateMind(draft, PLOTTER, (mind) => ({ ...mind, plot: { ...plot, hinted: { at: 0, times: 0 } } as never }));
      considerPlot(draft, PLOTTER);
    });
    expect(later.companionNews).toEqual([]);
  });
});

describe('a plan against someone else', () => {
  const OTHER = 1 + range(11).findIndex((i) => i + 1 !== PLOTTER);
  const againstOther = changed(START, (draft) => {
    draft.contestants[OTHER] = { ...person(OTHER, STILL), position: playerOf(draft).position };
    unite(draft, [draft.playerId, PLOTTER, OTHER]);
    updateMind(draft, PLOTTER, (mind) => ({ ...mind, plot: { ...mind.plot, victim: OTHER } as never }));
  });

  it('cannot be talked away', () => {
    const after = talk(againstOther, 'acting-strange', 'feed-plotter');
    expect(plotOf(after)).toMatchObject({ victim: OTHER });
    expect(linesOf(approach(after))).not.toContain('acting-strange');
  });

  it.each([[['acting-strange']], [['acting-strange', 'feed-plotter']], [['acting-strange', 'watching-you']]])('sounds the same after %s', (lines) => {
    expect(answerTo(againstOther, ...lines)).toBe(answerTo(START, ...lines));
  });
});

describe('what they say about it', () => {
  const MANNERS = {
    frightened: { empathy: 60, aggression: 65, determinism: 10 },
    hard: { empathy: 10, aggression: 70, determinism: 100, temptation: 20 },
  } as const satisfies Partial<Record<Manner, object>>;
  const days = [START.time, (firstDayWith(RULES.lastResortFrom) - 1) * DAY + 2 * HOUR];

  it('never repeats the last answer when the player asks again', () => {
    for (const start of [WON, LOST]) {
      let state = start;
      const answers = range(6).map(() => {
        const asked = say(approach(state), 'how-are-you');
        state = say(asked.state, 'still-alive').state;
        return replyOf(asked);
      });
      answers.slice(1).forEach((answer, i) => expect(answer).not.toBe(answers[i]));
    }
  });

  it('never closes twice running with the same words, whatever the player said last', () => {
    const user = createGame(2818842674, { scenario: 'companion-plans-it' });
    for (const [start, id] of [[user, plotterIn(user)], [WON, PLOTTER]] as const) {
      let state = start;
      const closings = [['how-are-you', 'still-alive'], ['how-are-you', 'still-alive'], ['keep-going'], ['how-are-you', 'pull-together'], ['keep-going'], ['keep-going']].map((lines) => {
        const said = say(approach(state, id), ...lines);
        // Walking away in the middle has no closing words, and must not use up a turn.
        state = accept(step(say(approach(said.state, id), 'how-are-you').state, { type: 'walk-away' }));
        return replyOf(said);
      });
      closings.slice(1).forEach((closing, i) => expect(closing).not.toBe(closings[i]));
    }
  });

  it('is the same whether they dropped it by themselves or still mean it', () => {
    for (const time of days) {
      const at = (state: GameState) => changed(state, (draft) => void (draft.time = time));
      expect(answerTo(at(droppedAlone()), 'acting-strange')).toBe(answerTo(at(softened(START)), 'acting-strange'));
    }
  });

  it('comes from the same list afterwards, and is never dark', () => {
    for (const changes of Object.values(MANNERS)) {
      for (const state of [WON, LOST]) {
        const answer = answerTo(withMind(state, ({ traits }) => ({ traits: { ...traits, ...changes } })), 'how-are-you');
        expect(isFrom(HOLDING_BACK, answer)).toBe(true);
        expect(isFrom(SPEAKS_DARKLY, answer)).toBe(false);
      }
    }
  });

  it('is dark before the player has asked', () => {
    expect(isFrom(SPEAKS_DARKLY, answerTo(START, 'how-are-you'))).toBe(true);
  });

  it('goes back to normal after a while', () => {
    const later = changed(WON, (draft) => void (draft.time += RULES.cageyHours * HOUR));
    expect(isFrom(HOLDING_BACK, answerTo(later, 'how-are-you'))).toBe(false);
  });

  it('is warmer now and then only from someone who gave it up and does not dislike the player', () => {
    const warm = textsOf(HOLDING_BACK.filter(({ if: when }) => when?.relented)).filter((text) => !textsOf(HOLDING_BACK.filter(({ if: when }) => !when?.relented)).includes(text));
    const answersOf = (state: GameState) => range(8).map((id) => {
      const talks = range(id).map(() => ({ ...(state.talks[0] as GameState['talks'][number]), with: PLOTTER, said: ['how-are-you'] }));
      return answerTo({ ...state, talks }, 'how-are-you');
    });
    expect(answersOf(softened(WON)).some((answer) => warm.includes(answer))).toBe(true);
    expect(answersOf(softened(LOST)).some((answer) => warm.includes(answer))).toBe(false);
  });

  it('is more desperate in the last days', () => {
    const [before, last] = days.map((time) => answerTo(changed(START, (draft) => void (draft.time = time)), 'acting-strange'));
    expect(last).not.toBe(before);
  });

  it('has more than one answer for every moment', () => {
    const all = [...TO_ATTEMPTS, ...HOLDING_BACK, ...SPEAKS_DARKLY, ...ASKED_WHAT_IS_WRONG.filter((one) => one.if), ...HAPPENINGS['spoke-darkly'], ...HAPPENINGS['sized-up'], ...HAPPENINGS.watched];
    for (const { text, or = [] } of all) expect(new Set([text, ...or]).size, text).toBeGreaterThan(1);
  });
});
