import { describe, expect, it } from 'vitest';
import {
  companionsView,
  createGame,
  step,
  type Action,
  type CompanionHappening,
  type GameEvent,
  type GameState,
  type ScenarioId,
} from '../../src/sim/index.ts';
import { answerAttack, attackQuestion, companyEntries } from '../../src/ui/betrayal.ts';
import { writeStep, type StepScreen } from '../../src/ui/encounterMenu.ts';
import { textWidth, wrapText } from '../../src/ui/glyphs.ts';
import { bagEntries } from '../../src/ui/bag.ts';
import { describeEvent, describeRejection } from '../../src/ui/messages.ts';
import { describeMotive, ENDING_LINES, writeEnding } from '../../src/ui/story.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';
import { listItems } from '../../src/ui/text.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const start = (scenario: ScenarioId, seed = 1): GameState => createGame(seed, { contestants: 12, scenario });

function take(before: GameState, action: Action) {
  const result = step(before, action);
  if (!result.ok) throw new Error(result.reason);
  const written = writeStep(before, action, result.state, result.events, NO_VISITS);
  return { before, after: result.state, events: result.events, ...written };
}

/** Seeds of `companion-strikes` on which the player wakes, and does not. */
const seedWhere = (isDead: boolean): number =>
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((seed) => {
    const result = step(start('companion-strikes', seed), { type: 'sleep', hours: 8 });
    return result.ok && (result.state.contestants[result.state.playerId]?.death?.inSleep === true) === isDead;
  }) as number;
const WAKES = seedWhere(false);
const DIES = seedWhere(true);

const textOf = (screens: readonly StepScreen[]): string =>
  screens
    .flatMap((screen) => {
      if (screen.type === 'encounter') return screen.pages.flatMap(({ lines }) => lines.map(({ text }) => text));
      return screen.type === 'news' || screen.type === 'sighting' ? screen.lines : [];
    })
    .join(' ');

describe('turning on a companion', () => {
  it('is offered for whoever is beside the player, asleep or not', () => {
    const asleep = companyEntries(start('companions-asleep'));
    expect(asleep.map(({ type }) => type)).toEqual(['attack', 'attack']);
    expect(asleep[0]?.label).toMatch(/^Attack .+ \(asleep\)$/);
    const awake = companyEntries(start('with-companion'));
    expect(awake.map(({ type }) => type)).toEqual(['talk', 'attack']);
  });

  it('asks first, going back unless something else is picked', () => {
    const state = start('companions-asleep');
    const [victim] = companionsView(state);
    const question = attackQuestion(state, victim!.id)!;
    expect(question.lines).toContain('The others may wake.');
    expect(question.lines.join(' ')).toMatch(/is asleep/);
    expect(question.options.map(({ label }) => label)).toEqual(['Go back', 'With the knife', 'With bare hands']);
    for (const line of [...question.lines, ...question.options.map(({ label }) => label)]) {
      expect(textWidth(line)).toBeLessThanOrEqual(TEXT_WIDTH - 24);
    }
  });

  it('takes no key that was already down, and no Enter straight away', () => {
    const enter = { code: 'Enter', key: 'Enter', repeat: false, shiftKey: false };
    const down = { ...enter, code: 'ArrowDown' };
    expect(answerAttack(0, 3, enter, 100)).toBeNull();
    expect(answerAttack(0, 3, down, 100)).toEqual({ type: 'wait' });
    expect(answerAttack(0, 3, enter, 0)).toEqual({ type: 'back' });
    expect(answerAttack(2, 3, down, 0)).toEqual({ type: 'choose', choice: 2 });
    expect(answerAttack(1, 3, { ...enter, repeat: true }, 0)).toBeNull();
  });

  it('says that a sleeper was struck in their sleep, and who woke', () => {
    const state = start('companions-asleep');
    const [victim, other] = companionsView(state);
    const { screens } = take(state, { type: 'attack-companion', companion: victim!.id, weapon: 'knife' });
    const text = textOf(screens);
    expect(text).toContain('is asleep. You strike.');
    expect(text).not.toContain('sees you');
    const awake = take(state, { type: 'attack-companion', companion: victim!.id, weapon: 'knife' }).after;
    if (awake.contestants[other!.id]?.activity?.action.type !== 'sleep') expect(text).toMatch(/wakes?|side|with/);
  });

  it('says on waking that it is a companion who attacks', () => {
    const { screens } = take(start('companion-strikes', WAKES), { type: 'sleep', hours: 8 });
    expect(textOf(screens).replace(/\s+/g, ' ')).toMatch(/You wake to \S+ attacking you!/);
  });

  it('shows every hint and warning as a notice of its own', () => {
    const base = start('with-companion');
    const whats: CompanionHappening[] = ['wary', 'spoke-darkly', 'sized-up', 'watched', 'killed-sleeper'];
    const events = whats.map((what): GameEvent => ({
      type: 'companion', what, text: `News: ${what}.`, contestantId: base.playerId, otherId: 1,
    }));
    const { screens } = writeStep(base, { type: 'sleep', hours: 8 }, base, events, NO_VISITS);
    expect(screens).toHaveLength(whats.length);
    expect(screens.every((screen) => screen.type === 'news' && screen.isAlarm)).toBe(true);
  });
});

describe('an ending in one\'s sleep', () => {
  it('says who, with what and why, within the room there is', () => {
    const { after } = take(start('companion-strikes', DIES), { type: 'sleep', hours: 8 });
    const by = after.contestants[after.playerId]!.death!.by!;
    const planned: GameState = {
      ...after,
      history: [
        ...after.history,
        {
          time: 0, at: { x: 0, y: 0 }, who: by, type: 'planned-to-kill', with: [after.playerId],
          reasons: [{ type: 'need', need: 'hungry' }, { type: 'value', value: 'own-life' }],
        },
      ],
    };
    const { text } = writeEnding(planned)!;
    expect(text).toMatch(/killed you in your sleep with a bat\./);
    expect(text).toMatch(/was hungry/);
    expect(wrapText(text, TEXT_WIDTH).length).toBeLessThanOrEqual(ENDING_LINES);
  });

  it('has words for what speaks for a killing', () => {
    const he = { who: 'the man', he: 'he', him: 'him', his: 'his' };
    expect(describeMotive({ type: 'situation', situation: 'days-running-out', about: null }, 0, he)).not.toBe('');
    expect(describeMotive({ type: 'feeling', feeling: 'trust', isHigh: false, toward: 0 }, 0, he)).toBe('He did not trust you.');
  });

  it.each([
    ['empathy', false, 'He felt nothing for you.'],
    ['aggression', true, 'Violence came easily to him.'],
    ['determinism', true, 'Nothing could change his mind.'],
    ['temptation', true, 'The chance was too good for him to let go.'],
    ['honesty', false, 'Lying came easily to him.'],
  ] as const)('has words for a character that speaks for a killing, and none for the opposite: %s', (trait, isHigh, words) => {
    const he = { who: 'the man', he: 'he', him: 'him', his: 'his' };
    expect(describeMotive({ type: 'trait', trait, isHigh }, 0, he)).toBe(words);
    expect(describeMotive({ type: 'trait', trait, isHigh: !isHigh }, 0, he)).toBe('');
  });
});

describe('guns', () => {
  it('are loaded from the bag', () => {
    const state = start('ammunition-found');
    expect(bagEntries(state)).toEqual([]);
    const contestants = state.contestants.map((one) =>
      one.id === state.playerId
        ? { ...one, items: [...one.items, { kind: 'tool' as const, type: 'ammunition' as const, rounds: 2, owner: null }] }
        : one);
    const [entry] = bagEntries({ ...state, contestants });
    expect(entry?.label).toMatch(/^Load pistol \(0 of \d+\): /);
    const { after, events } = take({ ...state, contestants }, entry!.action!);
    expect(events.some((event) => event.type === 'loaded-gun')).toBe(true);
    expect(bagEntries(after)).toEqual([]);
  });

  it('show their shots, and ammunition its rounds', () => {
    expect(listItems([
      { kind: 'weapon', type: 'pistol', shots: 0, owner: null },
      { kind: 'tool', type: 'ammunition', rounds: 4, owner: null },
      { kind: 'tool', type: 'ammunition', rounds: 3, owner: null },
    ])).toEqual(['Pistol: empty', 'Ammunition: 7 rounds']);
  });

  it('have words for loading and for why not', () => {
    const state = start('ammunition-found');
    const id = state.playerId;
    const said = describeEvent({ type: 'loaded-gun', contestantId: id, gun: 'pistol', rounds: 1, shots: 6 }, state, state, NO_VISITS);
    expect(said).toBe('You load 1 round into the pistol. It holds 6 shots now.');
    for (const reason of ['no-gun', 'gun-full', 'no-ammunition'] as const) {
      expect(describeRejection(reason)).not.toBe(describeRejection('blocked'));
      expect(describeRejection(reason)).not.toBe('You cannot do that now.');
    }
  });
});
