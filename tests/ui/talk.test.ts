import { describe, expect, it } from 'vitest';
import {
  companionsView,
  conversationView,
  createGame,
  encounterChoices,
  playReplay,
  SCENARIOS,
  step,
  type Action,
  type CompanionHappening,
  type CompanionView,
  type EncounterView,
  type GameEvent,
  type GameState,
  type ScenarioId,
  type TalkOutcome,
} from '../../src/sim/index.ts';
import { COMPANION } from '../../src/sim/dialogue/companion.ts';
import { CLEAR_HINTS } from '../../src/sim/dialogue/remarks.ts';
import { HUNTER } from '../../src/sim/dialogue/hunter.ts';
import { HUNTER_AGAIN } from '../../src/sim/dialogue/hunter-again.ts';
import { STRANGER } from '../../src/sim/dialogue/stranger.ts';
import { entriesOf, isDeciding, openScene, writeStep, type EncounterMenu, type EncounterPage, type Entry } from '../../src/ui/encounterMenu.ts';
import { describeLook, headingFor, SHORT_CONDITIONS } from '../../src/ui/encounterText.ts';
import { hasGlyph, textWidth, wrapText } from '../../src/ui/glyphs.ts';
import { describeCompanion } from '../../src/ui/companionText.ts';
import { describeStep } from '../../src/ui/messages.ts';
import { Recorder } from '../../src/ui/recorder.ts';
import { LINE, RIGHT, TEXT_WIDTH } from '../../src/ui/style.ts';
import { Session } from '../../src/ui/session.ts';
import { fitsWithChoices, hasRoomForHint, layoutTalk, placesInView, SPEECH_LINES, SPEECH_WIDTH, TALK_LINES } from '../../src/ui/talkLayout.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';
import { shortNameOf } from '../../src/ui/text.ts';
import { firstSeed, startWithFew } from '../firstSeed.ts';

const TALKS = SCENARIOS.map(({ id }) => id).filter((id) => id.startsWith('talk'));
const MEETINGS = ['meet-refused', 'meet-seeker', 'meet-with-news'] as const;
const OUTCOMES: Readonly<Record<TalkOutcome, RegExp>> = {
  joins: /travels? with you from now on/,
  'not-yet': /does not come with you/,
  refuses: /does not want to come/,
  'gives-up': /gives up on it/,
  leaves: /turns and goes/,
  attacks: /attacks you!/,
  peace: /lets you go/,
  parted: /You go your separate ways/,
  stays: /You go on together/,
  parts: /no longer with you/,
};

interface Told {
  action: Action;
  before: GameState;
  after: GameState;
  events: readonly GameEvent[];
  menus: EncounterMenu[];
}

function take(before: GameState, action: Action): Told {
  const result = step(before, action);
  if (!result.ok) throw new Error(`${JSON.stringify(action)}: ${result.reason}`);
  const { state: after, events } = result;
  const { screens } = writeStep(before, action, after, events, NO_VISITS);
  return { action, before, after, events, menus: screens.filter((screen) => screen.type === 'encounter') };
}

/** Everything that can come of a conversation, going by what is on offer on screen. */
function explore(start: GameState, isEach: (told: Told) => void, depth = 0): void {
  for (const { use } of entriesOf(start, false)) {
    if (typeof use !== 'object') continue;
    // Food does not lead anywhere new.
    if (depth > 0 && (use.type === 'ask-food' || use.type === 'give-food' || use.type === 'walk-away')) continue;
    const told = take(start, use);
    isEach(told);
    if (conversationView(told.after) && depth < 6) explore(told.after, isEach, depth + 1);
  }
}

const textOf = (menus: readonly EncounterMenu[]) =>
  menus.flatMap(({ pages }) => pages.flatMap(({ lines }) => lines.map(({ text }) => text))).join(' ');

function checkPage(page: EncounterPage): void {
  const { lines, speech, view } = page;
  for (const { text } of lines) expect(textWidth(text), text).toBeLessThanOrEqual(TEXT_WIDTH);
  if (!speech || !view) return;
  const hint = hasRoomForHint(headingFor(view), speech) ? speech.hint : null;
  const said = [headingFor(view), speech.says, hint ?? '', speech.notice ?? ''].flatMap((text) => wrapText(text, SPEECH_WIDTH));
  expect(said.length, speech.says).toBeLessThanOrEqual(SPEECH_LINES);
  expect([...said.join('')].filter((letter) => !hasGlyph(letter))).toEqual([]);
}

function checkTold({ after, events, menus }: Told, seen: Set<string>): void {
  const text = textOf(menus);
  const said = events.find((event) => event.type === 'said');
  const over = events.find((event) => event.type === 'talk-over');
  for (const page of menus.flatMap(({ pages }) => pages)) checkPage(page);
  if (said) {
    // Both are on the same page, before anything can be chosen.
    const page = menus[0]?.pages[0] as EncounterPage;
    expect(page.speech?.says).toBe(said.reply);
    expect(page.lines.map((line) => line.text).join(' ')).toContain(`You: ${said.text}`);
    expect(text).not.toMatch(/"I am |will not give you a name|will not tell you/);
  }
  if (over) {
    seen.add(over.outcome);
    expect(text).toMatch(OUTCOMES[over.outcome]);
    if (over.outcome !== 'parted') expect(text).not.toContain('go your separate ways');
    if (over.outcome === 'attacks') expect(menus.at(-1)?.pages.map(({ screen }) => screen)).toContain('fight');
  }
  const last = menus.at(-1);
  if (!conversationView(after) || !last) return;
  const page = last.pages.at(-1) as EncounterPage;
  expect(isDeciding({ ...last, page: last.pages.length - 1 }, after)).toBe(true);
  expect(fitsWithChoices(page, entriesOf(after, false))).toBe(true);
}

describe('a conversation on screen', () => {
  it('can be played to every end from the debug menu', { timeout: 120_000 }, () => {
    const seen = new Set<string>();
    for (const id of TALKS) {
      for (const seed of [1, 2]) {
        const start = createGame(seed, { contestants: 12, scenario: id });
        for (const page of openScene(start, false)?.pages ?? []) checkPage(page);
        explore(start, (told) => checkTold(told, seen));
      }
    }
    for (const outcome of ['joins', 'refuses', 'parted']) expect(seen).toContain(outcome);
  });

  it('can be played to every end with someone on a search, or who said no', { timeout: 120_000 }, () => {
    const seen = new Set<string>();
    for (const id of MEETINGS) {
      const start = take(createGame(1, { contestants: 12, scenario: id }), { type: 'talk' });
      checkTold(start, seen);
      explore(start.after, (told) => checkTold(told, seen));
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('gives a warning a page of its own to read before going on', () => {
    const ask: Action = { type: 'say', line: 'ask-anyway' };
    const { after, menus } = firstSeed('someone who said no, not just "not yet"', (seed) => {
      const talking = take(startWithFew('meet-refused', seed), { type: 'talk' }).after;
      return step(talking, ask).ok ? take(talking, ask) : null;
    });
    expect(after.encounter).toBeNull();
    const pages = menus.flatMap((menu) => menu.pages);
    expect(pages).toHaveLength(1);
    expect(isDeciding(menus[0] as EncounterMenu, after)).toBe(false);
    expect(pages[0]?.speech?.says).toMatch(/said no|told you no/);
  });

  it('goes on with a companion, who is not a stranger to part from', () => {
    const seen = new Set<string>();
    const start = createGame(1, { contestants: 12, scenario: 'with-companion' });
    const [companion] = companionsView(start) as [CompanionView];
    const open = take(start, { type: 'talk-to', companion: companion.id });
    checkTold(open, seen);
    explore(open.after, (told) => checkTold(told, seen));
    expect([...seen].sort()).toEqual(['parts', 'stays']);
    // Without a word said, too.
    expect(textOf(take(open.after, { type: 'walk-away' }).menus)).toBe('You go on together.');
  });

  it('has one list, without asking twice', () => {
    const { after } = take(createGame(1, { contestants: 12, scenario: 'talk-friendly' }), { type: 'say', line: 'just-talk' });
    expect(encounterChoices(after).map(({ type }) => type)).toContain('ask-name');
    const uses = entriesOf(after, false).map(({ use }) => (typeof use === 'object' ? use.type : use));
    expect(uses.slice(0, 4)).toEqual(['say', 'say', 'say', 'say']);
    expect(uses).not.toContain('ask-name');
    expect(uses).not.toContain('ask-seen');
    expect(uses.at(-1)).toBe('walk-away');
  });

  it('says how each conversation ended', () => {
    const before = createGame(1, { contestants: 12, scenario: 'talk-friendly' });
    const otherId = before.encounter?.other as number;
    const about = { contestantId: before.playerId, otherId };
    for (const outcome of Object.keys(OUTCOMES) as TalkOutcome[]) {
      const events: GameEvent[] = [
        { type: 'said', line: 'x', text: 'Come.', reply: 'Well.', ...about },
        { type: 'talk-over', outcome, ...about },
        ...(outcome === 'attacks'
          ? ([{ type: 'encounter', how: 'they-attacked', asksForFood: false, ...about }, { type: 'fight-started', by: 'them', isSurprise: false, ...about }] as const)
          : ([{ type: 'encounter-over', how: outcome === 'leaves' || outcome === 'gives-up' ? 'they-left' : 'parted', ...about }] as const)),
      ];
      const after = { ...before, encounter: null };
      const { screens } = writeStep(before, { type: 'say', line: 'x' }, after, events, NO_VISITS);
      const text = textOf(screens.filter((screen) => screen.type === 'encounter'));
      expect(text).toMatch(OUTCOMES[outcome]);
      if (outcome !== 'parted') expect(text).not.toContain('go your separate ways');
    }
  });

  it('has room for the longest line and four choices, one way or another', () => {
    const fill = (text: string) =>
      text
        .replace(/\{(sought|news|hunter|prey)Looks\}/g, 'woman of about 40')
        .replace(/\{(\w*Area)\}/g, 'H8')
        .replace(/\{\w*When\}/g, 'the day before yesterday')
        .replace(/\{\w+\}/g, 'Marguerite');
    const texts = [STRANGER, COMPANION, HUNTER, HUNTER_AGAIN].flatMap(({ nodes }) => Object.values(nodes));
    const lines = texts.flatMap((node) => ('lines' in node ? node.lines.map(({ text }) => fill(text)) : []));
    const [longest = ''] = lines.sort((a, b) => textWidth(b) - textWidth(a));
    const say = (label: string): Entry => ({ label, cost: '', use: { type: 'say', line: label } });
    const short = ['Ask name', 'Ask for news', 'Give food', 'Ask for food', 'Say goodbye'].map(
      (label): Entry => ({ label, cost: '', use: { type: 'walk-away' } }),
    );
    // The longest four hardly ever come together. If they do, the list moves along with the choice.
    const layout = layoutTalk(0, lines.slice(0, 4).map(say).concat(short));
    const { places } = layout;
    expect(places).toHaveLength(9);
    places.forEach((_, choice) => {
      const shown = placesInView(layout, choice);
      expect(shown.map(({ index }) => index)).toContain(choice);
      for (const { y, lines: rows } of shown) expect(y + rows.length * LINE).toBeLessThanOrEqual(TALK_LINES * LINE);
    });
    expect(layoutTalk(2, [longest, 'a', 'b', 'c'].map(say)).height).toBeLessThanOrEqual(TALK_LINES);
    for (const { x, width, lines: rows } of places) {
      expect(x + width).toBeLessThanOrEqual(RIGHT);
      expect(rows.length).toBeLessThanOrEqual(2);
    }
    // There is almost always room for the hint. If not, it is left out.
    const hints = Object.values(CLEAR_HINTS).flatMap((says) => says.map(({ text }) => wrapText(fill(text), SPEECH_WIDTH).length));
    const words = texts.flatMap(({ says }) => says.map(({ text }) => wrapText(fill(text), SPEECH_WIDTH).length));
    expect(1 + Math.max(...words)).toBeLessThanOrEqual(SPEECH_LINES);
    expect(words.filter((count) => 1 + count + Math.max(...hints) > SPEECH_LINES).length).toBeLessThan(words.length / 20);
    expect(hasRoomForHint('Woman, about 40', { says: 'Well. '.repeat(60), hint: 'She looks tense.' })).toBe(false);
  });

  it('has room for how they look', () => {
    for (const condition of Object.keys(SHORT_CONDITIONS)) {
      for (const weapon of ['none', 'frying-pan', 'crossbow']) {
        const view = { condition, weapon } as unknown as EncounterView;
        // The strip has the time and the area on the left.
        expect(textWidth(describeLook(view))).toBeLessThanOrEqual(TEXT_WIDTH - 105);
      }
    }
  });

  it('plays back exactly', () => {
    const session = new Session({ commit: 'a'.repeat(40), isDirty: false }, 1, { contestants: 12, scenario: 'with-companion' }, new Recorder(null, null), '00000001-0000');
    const [companion] = companionsView(session.state) as [CompanionView];
    const actions: Action[] = [{ type: 'talk-to', companion: companion.id }, { type: 'say', line: 'how-are-you' }, { type: 'say', line: 'still-alive' }, { type: 'rest' }];
    for (const action of actions) expect(session.act(action).ok).toBe(true);
    const played = playReplay(session.replay);
    expect(played.divergence).toBeNull();
    expect(played.state).toEqual(session.state);
  });
});

describe('companions', () => {
  const view: CompanionView = {
    id: 1, sex: 'male', apparentAge: 60, name: null, condition: 'barely-standing', weapon: 'frying-pan', doing: 'searching',
    direction: 'north', distance: 12, canTalk: true, canAttack: true,
  };

  it('are described by what the player can see', () => {
    expect(shortNameOf(view)).toBe('Man, 60');
    expect(describeCompanion(view, false)).toEqual({ health: 'Critical', third: 'Searching', fourth: '12 steps' });
    expect(describeCompanion(view, true).fourth).toBe('Frying pan');
    expect(describeCompanion({ ...view, distance: 0 }, false).fourth).toBe('Beside you');
    const away = { ...view, condition: null, doing: null, weapon: null, distance: null };
    expect(describeCompanion(away, false)).toEqual({ health: 'Not in sight', third: '', fourth: '' });
  });

  const base = createGame(1, { contestants: 12, scenario: 'with-companion' } as { scenario: ScenarioId });
  const news = (what: CompanionHappening): GameEvent => ({ type: 'companion', what, text: `News: ${what}.`, contestantId: base.playerId, otherId: 1 });

  it('cannot leave, steal or die unnoticed, whatever the player is doing', () => {
    const meeting = createGame(1, { contestants: 12, scenario: 'talk-friendly' });
    for (const what of ['parted', 'gone', 'stole-food', 'lost', 'died', 'argued', 'fought', 'hungry', 'wary', 'brought'] as const) {
      const slept: GameEvent = { type: 'slept', contestantId: base.playerId, healed: 0, blockedBy: 'full-health', endsStarving: false };
      const { screens, message } = writeStep(base, { type: 'sleep', hours: 8 }, base, [slept, news(what)], NO_VISITS);
      // Wariness is a warning, and headed as one.
      const head = what === 'wary' ? { title: 'Something has changed', isAlarm: true } : { title: 'Your companion' };
      expect(screens).toEqual([{ type: 'news', ...head, lines: [`News: ${what}.`] }]);
      expect(message).toBeNull();
      const about = { ...news(what), contestantId: meeting.playerId };
      const met = writeStep(meeting, { type: 'ask-food' }, meeting, [about], NO_VISITS).screens;
      expect(textOf(met.filter((screen) => screen.type === 'encounter'))).toContain(`News: ${what}.`);
    }
  });

  it('are not told about twice', () => {
    expect(describeStep(base, base, [news('gone')], NO_VISITS)).toBe('');
  });
});
