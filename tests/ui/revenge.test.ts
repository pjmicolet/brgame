import { describe, expect, it } from 'vitest';
import { conversationView, createGame, encounterView, step, warningsView, type Accusation, type Action, type Admission, type Contestant, type ContestantEvent, type GameEvent, type GameState, type ScenarioId, type Warning } from '../../src/sim/index.ts';
import { ACCUSATIONS, AGAIN } from '../../src/sim/dialogue/hunter.ts';
import { STRANGER } from '../../src/sim/dialogue/stranger.ts';
import { ADMISSIONS, CALLS_OUT, TAKES_ASIDE, WARNINGS } from '../../src/sim/dialogue/warnings.ts';
import type { KeyPress } from '../../src/ui/clicks.ts';
import { answerEncounter, isDeciding, isUnanswered, LOOKS_WIDTH, needsPause, openScene, PAGE_LINES, reopen, UNANSWERED_HINTS, unansweredHint, writeStep, type EncounterMenu, type EncounterPage } from '../../src/ui/encounterMenu.ts';
import { AFTER_YOU, describeSpeaker, describeSuspicion, describeTestimony, describeGuess, headingFor, listLooks, suspicionOf } from '../../src/ui/encounterText.ts';
import { nameAll, noteOn } from '../../src/ui/fightText.ts';
import { hasGlyph, textWidth, wrapText } from '../../src/ui/glyphs.ts';
import { DETAIL_ROWS, describeEntry, GOAL_ROWS, HUNTERS_HEADING, listEntries, pagesOf, rowsInView, steerGoals, type GoalMenu } from '../../src/ui/goalMenu.ts';
import { describeHunter, describeLastKnown, isWarned, lastKnown, listHunters } from '../../src/ui/hunters.ts';
import { QUESTION_MS } from '../../src/ui/question.ts';
import { LEFT, LINE, RIGHT, TEXT_WIDTH } from '../../src/ui/style.ts';
import { SPEECH_LINES, SPEECH_WIDTH } from '../../src/ui/talkLayout.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const start = (scenario: ScenarioId, seed = 1) => createGame(seed, { contestants: 12, scenario });
const press = (code: string, repeat = false): KeyPress => ({ code, key: code, repeat, shiftKey: false });
const isMenu = (screen: { type: string }): screen is EncounterMenu => screen.type === 'encounter';
const textOf = ({ lines }: Pick<EncounterPage, 'lines'>) => lines.map(({ text }) => text).join(' ');
const last = (menu: EncounterMenu): EncounterMenu => ({ ...menu, page: menu.pages.length - 1 });

function take(before: GameState, action: Action) {
  const result = step(before, action);
  if (!result.ok) throw new Error(result.reason);
  const { state: after, events } = result;
  const menus = writeStep(before, action, after, events, NO_VISITS).screens.filter(isMenu);
  return { after, events, menus, pages: menus.flatMap(({ pages }) => pages) };
}

/** The names and places that make a text longest. */
const fill = (text: string) =>
  text
    .replace(/\{\w*Looks\}/g, 'woman of about 40')
    .replace(/\{\w*Area\}/g, 'H8')
    .replace(/\{\w*When\}/g, 'the day before yesterday')
    .replace(/\{hunterState\}/g, 'barely able to stand')
    .replace(/\{hunterWeapon\}/g, 'a frying pan')
    .replace(/\{\w*(He|Him|His|they|them|their)\}/g, 'her')
    .replace(/\{\w+\}/g, 'Marguerite');
const longest = (options: readonly { text: string }[]) => options.map(({ text }) => fill(text)).sort((a, b) => textWidth(b) - textWidth(a))[0] as string;

describe('someone who is after the player', () => {
  it('says why on a page of its own, before anything else', () => {
    for (const id of ['hunted-met', 'hunter-talks'] as const) {
      for (const seed of [1, 2, 3]) {
        const state = start(id, seed);
        const view = encounterView(state);
        const menu = openScene(state, false) as EncounterMenu;
        const [first, ...rest] = menu.pages as [EncounterPage, ...EncounterPage[]];
        expect(first).toMatchObject({ isReunion: true, isAttack: false, speech: { says: view?.accusation } });
        expect(textOf(first)).toContain('you have met before.');
        expect(rest.length).toBeGreaterThan(0);
        expect(rest.some(({ isReunion }) => isReunion)).toBe(false);
        expect(isDeciding(menu, state)).toBe(false);
        expect(needsPause(menu, state)).toBe(true);
      }
    }
  });

  const quiet = start('fight-unhurt');
  const front = quiet.encounter?.other as number;
  const about = { contestantId: quiet.playerId, otherId: front };
  const text = ACCUSATIONS.hurt[1]?.text as string;
  const blow: ContestantEvent = { type: 'struck', by: 'them', weapon: null, result: 'solid', damage: 5, isEmpty: false, ...about };
  const attack = (start: Partial<Extract<ContestantEvent, { type: 'fight-started' }>>): GameEvent[] => [
    { type: 'encounter', how: 'they-attacked', asksForFood: false, ...about },
    { type: 'fight-started', by: 'them', isSurprise: true, text, ...about, ...start },
    blow,
  ];
  const free: GameState = { ...quiet, encounter: null };
  const pagesFor = (after: GameState, events: readonly GameEvent[], before = free) => writeStep(before, { type: 'sleep', hours: 8 }, after, events, NO_VISITS).screens.filter(isMenu).flatMap(({ pages }) => pages);

  it('speaks before the first blow, also to someone who was asleep', () => {
    const woken: GameEvent = { type: 'interrupted', contestantId: quiet.playerId, action: 'sleep', healed: 0, blockedBy: 'full-health' };
    for (const events of [attack({}), [woken, ...attack({})]]) {
      const [words, start, hit] = pagesFor(quiet, events);
      expect(words).toMatchObject({ isReunion: true, isAttack: false, damage: 0, speech: { says: text }, view: { otherId: front } });
      expect(start).toMatchObject({ screen: 'fight', isReunion: false, isAttack: true, damage: 0, speech: null });
      expect(textOf(start as EncounterPage)).toMatch(/^The (wo)?man attacks you/);
      expect(hit).toMatchObject({ isAttack: false, damage: 5 });
    }
  });

  it('does so in a fight between groups as well', () => {
    const group = start('fight-two-each');
    const people = encounterView(group)?.fight?.people ?? [];
    const speaker = people.find(({ side }) => side === 'theirs')?.id as number;
    const there = { contestantId: group.playerId, otherId: speaker };
    const events: GameEvent[] = [
      { type: 'encounter', how: 'they-attacked', asksForFood: false, ...there },
      { type: 'fight-started', by: 'them', isSurprise: false, text, between: [speaker, group.playerId], ...there },
    ];
    const pages = pagesFor(group, events, { ...group, encounter: null });
    expect(pages[0]).toMatchObject({ isReunion: true, fighters: null, view: { otherId: speaker }, speech: { says: text } });
    expect(pages[1]).toMatchObject({ screen: 'fight', isAttack: true });
    expect(pages[1]?.fighters).toHaveLength(people.length);
    const [foe] = people.filter(({ id }) => id === speaker);
    if (!foe) throw new Error('Nobody there');
    expect(noteOn(foe, nameAll(people), null, true)?.text).toBe(AFTER_YOU);
    expect(noteOn(foe, nameAll(people), null, false)).toBeNull();
  });

  it('speaks before the player can choose, however the two meet', () => {
    const met = start('hunter-talks');
    const other = met.encounter?.other as number;
    for (const how of ['both-noticed', 'they-approached', 'they-noticed-you', 'you-approached'] as const) {
      const event: GameEvent = { type: 'encounter', how, asksForFood: false, text, contestantId: met.playerId, otherId: other };
      const pages = pagesFor(met, [event], { ...met, encounter: null });
      expect(pages).toHaveLength(2);
      expect(pages[0]).toMatchObject({ isReunion: true, speech: { says: text } });
      expect(pages[1]).toMatchObject({ isReunion: false, screen: 'sight', speech: null });
      expect(textOf(pages[1] as EncounterPage)).not.toMatch(/of about|met before/);
    }
  });

  it('is marked for as long as it lasts, and others are not', () => {
    const looksOf = (state: GameState) => listLooks(encounterView(state) as NonNullable<ReturnType<typeof encounterView>>);
    for (const id of ['hunted-met', 'hunter-talks'] as const) expect(looksOf(start(id))).toContainEqual({ text: AFTER_YOU, isDim: false, isAlert: true });
    for (const id of ['fight-unhurt', 'hunter-asks', 'meet-refused'] as const) {
      expect(looksOf(start(id)).map(({ text }) => text)).not.toContain(AFTER_YOU);
      expect(openScene(start(id), false)?.pages.some(({ isReunion }) => isReunion)).toBe(false);
    }
    for (const look of [AFTER_YOU, 'Asked for you?']) expect(textWidth(look)).toBeLessThanOrEqual(LOOKS_WIDTH - 8);
  });

  it('is not answered by a quick or held key', () => {
    const attacked = start('hunted-met');
    const facing = start('hunter-talks');
    const talking = take(facing, { type: 'talk' });
    const menus: [EncounterMenu, GameState][] = [
      [last(openScene(attacked, false) as EncounterMenu), attacked],
      [last(openScene(facing, false) as EncounterMenu), facing],
      [last(talking.menus.at(-1) as EncounterMenu), talking.after],
      [reopen(facing), facing],
    ];
    for (const [menu, state] of menus) {
      expect(menu.choice).toBeNull();
      expect(isUnanswered(menu, state)).toBe(true);
      expect(textWidth(unansweredHint(menu, state))).toBeLessThanOrEqual(TEXT_WIDTH);
      expect(unansweredHint(menu, state)).not.toBe(UNANSWERED_HINTS.single);
      for (const code of ['Enter', 'Space', 'NumpadEnter']) for (const wait of [QUESTION_MS, 0]) expect(answerEncounter(menu, state, press(code), wait)).toBeNull();
      for (const code of ['ArrowDown', 'KeyS', 'Tab', 'Digit1']) {
        expect(answerEncounter(menu, state, press(code, true), 0)).toBeNull();
        expect(answerEncounter(menu, state, press(code), QUESTION_MS)).toEqual({ type: 'wait' });
        expect(answerEncounter(menu, state, press(code), 0)).toMatchObject({ type: 'menu', menu: { choice: 0 } });
      }
    }
    // From then on it is a fight or a conversation like any other.
    const fought = take(attacked, { type: 'attack' });
    if (encounterView(fought.after)?.stage === 'fight' && !encounterView(fought.after)?.fight?.offer) expect(fought.menus.at(-1)?.choice).toBe(0);
    const line = conversationView(talking.after)?.lines[0]?.id as string;
    expect(take(talking.after, { type: 'say', line }).menus.at(-1)?.choice).toBe(0);
  });

  it('can be talked to, given a weapon, and leaves it, goes on or attacks', () => {
    const seen = new Set<string>();
    let hasGiven = false;
    const explore = (state: GameState, depth: number): void => {
      for (const { id } of conversationView(state)?.lines ?? []) {
        const { after, events, pages } = take(state, { type: 'say', line: id });
        const text = pages.map(textOf).join(' ');
        const gift = events.find((event) => event.type === 'gave-weapon');
        if (gift) {
          hasGiven = true;
          expect(text).toMatch(/You give (him|her) an? /);
        }
        const over = events.find((event) => event.type === 'talk-over');
        if (over) {
          seen.add(over.outcome);
          expect(text).toMatch(over.outcome === 'peace' ? /lets you go\. It is over between you/ : over.outcome === 'attacks' ? /attacks you!/ : /turns and goes/);
        } else if (depth < 4) explore(after, depth + 1);
      }
    };
    for (const seed of [1, 2, 3, 4, 9, 17, 22]) explore(take(start('hunter-talks', seed), { type: 'talk' }).after, 0);
    expect([...seen].sort()).toEqual(['attacks', 'leaves', 'peace']);
    expect(hasGiven).toBe(true);
  });
});

/** A state in which the player was warned, with whatever is different about it. */
function warned(changes: Partial<Warning['told']> = {}, admitted: Admission | null = null, more: Partial<GameState> = {}): GameState {
  const { after } = take(start('warned-stranger'), { type: 'say', line: 'just-talk' });
  const [warning] = after.warnings;
  if (!warning) throw new Error('No warning');
  return { ...after, warnings: [{ ...warning, admitted, told: { ...warning.told, ...changes } }], ...more };
}

/** The same once the player stands in front of them, or has made up with them. */
const meetHunter = (state: GameState, changes: Partial<GameState> = {}): GameState => {
  const who = state.warnings[0]?.who as number;
  return { ...state, encounter: { other: who, stage: 'face-off', isWatched: true, cameToTalk: false, asked: [], fight: null }, ...changes };
};

describe('a warning', () => {
  it('can be read again after it was given by a stranger or a companion', () => {
    const told = take(start('warned-stranger'), { type: 'say', line: 'just-talk' });
    expect(told.pages[0]?.speech?.says).toMatch(/was asking about you/);
    expect(told.pages.map(textOf).join(' ')).toContain('Press J to read it again.');
    const before = start('warned-companion');
    expect(listEntries(before)).toEqual([]);
    const rest = step(before, { type: 'rest' });
    if (!rest.ok) throw new Error(rest.reason);
    const { screens } = writeStep(before, { type: 'rest' }, rest.state, rest.events, NO_VISITS);
    expect(screens).toMatchObject([{ type: 'news' }]);
    expect(screens.flatMap((screen) => (screen.type === 'news' ? screen.lines : [])).join(' ')).toMatch(/was asking about you.*Press J to read it again\.$/);
    for (const state of [told.after, rest.state]) {
      expect(listEntries(state)).toHaveLength(1);
      expect(isWarned(state)).toBe(true);
    }
  });

  it('gets a page of its own when someone calls it out, but is no reunion', () => {
    const state = start('meet-warner');
    const { calledOut, accusation } = encounterView(state) ?? {};
    expect(accusation).toBeNull();
    const menu = openScene(state, false) as EncounterMenu;
    expect(menu.pages[0]).toMatchObject({ isReunion: false, isCallOut: true, speech: { says: calledOut?.text } });
    expect(needsPause(menu, state)).toBe(true);
    const event: GameEvent = { type: 'encounter', how: 'they-approached', asksForFood: false, text: calledOut?.text as string, warning: 0, isUnseen: true, contestantId: state.playerId, otherId: state.encounter?.other as number };
    const { screens } = writeStep({ ...state, encounter: null, warnings: [] }, { type: 'rest' }, state, [event], NO_VISITS);
    const pages = screens.filter(isMenu).flatMap((one) => one.pages);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatchObject({ isReunion: false, isCallOut: true, speech: { says: calledOut?.text } });
    expect(textOf(pages[0] as EncounterPage)).toMatch(/You had not noticed (him|her)\./);
    expect(textOf(pages[1] as EncounterPage)).toMatch(/walks up to you\..*Press J to read it again\.$/);
    expect(screens.filter(isMenu).at(-1)?.choice).toBe(0);
    expect(1 + wrapText(`${longest(CALLS_OUT)} ${longest(WARNINGS)}`, SPEECH_WIDTH).length).toBeLessThanOrEqual(SPEECH_LINES);
    const [warning] = state.warnings as [Warning];
    const hearsay = { ...state, warnings: [{ ...warning, isHearsay: true as const }] };
    const [hunter] = listHunters(hearsay) as [ReturnType<typeof listHunters>[number]];
    expect(describeHunter(hunter, hearsay).at(-1)?.text).toMatch(/told you, .* Someone had told (him|her)\.$/);
  });

  it('says how they looked, where and when it was, who said so and what they admitted', () => {
    const write = (state: GameState) => describeHunter(listHunters(state)[0] as ReturnType<typeof listHunters>[number], state).map(({ text }) => text).join(' ');
    const text = write(warned({ sex: 'male', apparentAge: 40, condition: 'badly-hurt', weapon: 'axe', position: { x: 35, y: 50 } }));
    expect(text).toMatch(/^A man of about 40 was asking about you in C4, D1 \d\d:\d\d\. He was badly hurt, and had an axe\. A (?:wo)?man of about \d0 told you, D1 \d\d:\d\d\. You do not know what s?he answered\.$/);
    expect(write(warned({ name: 'Marguerite', condition: null, weapon: null }))).toMatch(/^Marguerite, a man of about \d0, was asking about you in \w\d, D1 \d\d:\d\d\. A (?:wo)?man/);
    const answers = (['told', 'kept-quiet', 'knew-nothing', 'other-told', 'other-did-not'] as const).map((admitted) => write(warned({}, admitted)));
    expect(new Set(answers).size).toBe(5);
    for (const answer of answers) expect(answer).not.toContain('You do not know');
  });

  it('says who it was only once the player is certain, and when it is over', () => {
    const state = warned();
    const who = state.warnings[0]?.who as number;
    expect(listHunters(state)).toMatchObject([{ person: null, isOver: false }]);
    // Knowing someone who looks like that is not enough.
    const met = { ...state, acquaintances: [...state.acquaintances.filter(({ id }) => id !== who), { id: who, isNamed: true }] };
    expect(listHunters(met)).toMatchObject([{ person: null, title: expect.stringMatching(/^Man, about/) }]);
    const accused: GameState = { ...met, accusations: [{ by: who, wrong: 'hurt', time: state.time - 1 }] };
    const [hunter] = listHunters(accused);
    const { given, family } = (accused.contestants[who] as Contestant).name;
    expect(hunter).toMatchObject({ person: who, title: `${given} ${family}`, isOver: false });
    if (!hunter) throw new Error('Nobody');
    expect(describeHunter(hunter, accused)[0]).toMatchObject({ kind: 'known', text: expect.stringMatching(/You know who this is: .* told you to your face/) });

    const isKilled = accused.contestants.map((one): Contestant => (one.id === who ? { ...one, health: 0, death: { cause: 'killed', by: state.playerId, time: state.time } as Contestant['death'] } : one));
    const over = { ...accused, contestants: isKilled };
    expect(listEntries(over).map(describeEntry)).toMatchObject([{ status: 'Over' }]);
    expect(describeHunter(listHunters(over)[0] as typeof hunter, over)[0]?.text).toMatch(/You killed him\. It is over\./);
    expect(isWarned(over)).toBe(false);
    expect(lastKnown(over)).toEqual([]);
  });

  it('is put together with others about the same person, once that is certain', () => {
    const state = warned();
    const [first] = state.warnings as [Warning];
    const twice = { ...state, warnings: [first, { ...first, toldAt: first.toldAt, told: { ...first.told, time: first.told.time - 10 } }] };
    expect(listHunters(twice)).toHaveLength(2);
    const sure = { ...twice, acquaintances: [...state.acquaintances.filter(({ id }) => id !== first.who), { id: first.who, isNamed: false }], accusations: [{ by: first.who, wrong: 'hurt', time: 0 } as const] };
    expect(listHunters(sure)).toMatchObject([{ reports: [{ id: 0 }, { id: 1 }] }]);
  });

  it('comes to mind when the player meets someone who fits', () => {
    const state = warned();
    const who = state.warnings[0]?.who as number;
    const facing = meetHunter(state);
    const view = encounterView(facing);
    if (!view) throw new Error('Nobody');
    const maybe = { ...view, warnedOf: [{ id: 0, isSure: false }] };
    const man = view.sex === 'male' ? 'man' : 'woman';
    expect(describeSuspicion(maybe, facing)).toBe(`This may be the ${man} who was asking about you.`);
    expect(describeSuspicion({ ...view, warnedOf: [{ id: 0, isSure: true }] }, facing)).toBe(`This is the ${man} who was asking about you.`);
    expect(describeSuspicion({ ...view, warnedOf: [] }, facing)).toBe('');
    expect(listLooks(maybe, suspicionOf(maybe, facing))).toContainEqual(expect.objectContaining({ text: 'Asked for you?' }));
    const event: GameEvent = { type: 'encounter', how: 'both-noticed', asksForFood: false, contestantId: state.playerId, otherId: who };
    const { screens } = writeStep({ ...state, encounter: null }, { type: 'rest' }, facing, [event], NO_VISITS);
    const isFit = view.warnedOf.length > 0;
    expect(screens.filter(isMenu).flatMap(({ pages }) => pages).map(textOf).join(' ').includes('who was asking about you')).toBe(isFit);
  });

  it('shows on the map as the area that was named, and nothing closer', () => {
    const state = warned();
    const [place] = lastKnown(state) as [ReturnType<typeof lastKnown>[number]];
    expect(place.wasSeen).toBe(false);
    expect(place.time).toBe(state.warnings[0]?.told.time);
    for (const wasSeen of [true, false]) for (const name of ['Marguerite', 'Woman, about 40']) expect(textWidth(describeLastKnown({ name, wasSeen }))).toBeLessThan(RIGHT - LEFT - 42);
    // Two in the same area share a mark, and the later one counts.
    const [first] = state.warnings as [Warning];
    const later = { ...first, told: { ...first.told, time: first.told.time + 5, position: { ...first.told.position } } };
    expect(lastKnown({ ...state, warnings: [first, later] })).toMatchObject([{ time: later.told.time }]);
  });

  it('never comes from anything but what the player was told', () => {
    for (const id of ['hunted-far', 'hunted-near'] as const) {
      const state = start(id);
      expect(state.contestants.some(({ mind }) => mind?.revenge)).toBe(true);
      expect(listEntries(state)).toEqual([]);
      expect(lastKnown(state)).toEqual([]);
      expect(isWarned(state)).toBe(false);
    }
  });
});

/** The player has been told to their face, and last saw them before the warning, which is about the same person. */
function accused(changes: Partial<Accusation> = {}, more: { isNamed?: boolean; warned?: boolean; isUnseen?: boolean; death?: Contestant['death'] } = {}) {
  const state = warned();
  const [warning] = state.warnings as [Warning];
  const who = warning.who;
  const time = warning.told.time - 60;
  const accusation: Accusation = {
    by: who, wrong: 'hurt', time,
    said: { victim: null, place: { position: { x: 35, y: 50 }, time: 60 }, wasTold: false },
    ...(!more.isUnseen && { seen: { condition: 'badly-hurt', weapon: 'axe', position: { x: 5, y: 5 }, time } }),
    ...changes,
  };
  const changed: GameState = {
    ...state,
    warnings: more.warned ? [warning] : [],
    acquaintances: [...state.acquaintances.filter(({ id }) => id !== who), { id: who, isNamed: more.isNamed ?? true }],
    accusations: [accusation],
    contestants: state.contestants.map((one): Contestant => (one.id === who && more.death ? { ...one, health: 0, death: more.death } : one)),
  };
  return { state: changed, who, name: (state.contestants[who] as Contestant).name, warning };
}

describe('someone who has told the player to their face', () => {
  const linesOf = (state: GameState) => describeHunter(listHunters(state)[0] as ReturnType<typeof listHunters>[number], state).map(({ text }) => text);

  it('is listed with what they said and where they were last seen, without any warning', () => {
    const { state, name } = accused();
    expect(listEntries(state).map(describeEntry)).toMatchObject([{ title: `${name.given} ${name.family}` }]);
    expect(isWarned(state)).toBe(true);
    const [said, seen, ...rest] = linesOf(state);
    expect(said).toMatch(/^(He|She) told you to your face that you hurt (him|her) in C4, D1 \d\d:\d\d\.$/);
    expect(seen).toMatch(/^You last saw (him|her) in A1, D\d \d\d:\d\d\. (He|She) was badly hurt, and had an axe\.$/);
    expect(rest).toEqual([]);
    const killed = accused({ wrong: 'killed-kin', said: { victim: 'Daniel', place: null, wasTold: true } });
    expect(linesOf(killed.state)[0]).toMatch(/that you killed Daniel\. Someone had told (him|her) it was you\.$/);
    expect(linesOf(accused({ wrong: 'killed-companion', said: { victim: null, place: null, wasTold: false } }).state)[0]).toMatch(/that you killed someone\.$/);
    expect(linesOf(accused({ wrong: 'stole-food', said: { victim: null, place: null, wasTold: false } }).state)[0]).toMatch(/that you took (his|her) food\.$/);
    expect(listHunters(accused({}, { isNamed: false }).state)[0]?.title).toMatch(/^(Man|Woman), about \d0$/);
  });

  it('is one entry with the warnings about them', () => {
    const { state, warning } = accused({}, { warned: true });
    const [hunter, ...others] = listHunters(state);
    expect(others).toEqual([]);
    expect(hunter).toMatchObject({ accuser: { warningIds: [0] }, reports: [{ id: 0 }], latest: { time: warning.told.time, wasSeen: false } });
    expect(linesOf(state)).toHaveLength(4);
  });

  it('comes before those the player only heard of, however long ago it was', () => {
    const { state, who, warning } = accused();
    const other = state.contestants.find(({ id }) => id !== who && id !== state.playerId && id !== warning.from) as Contestant;
    const looks = { sex: warning.told.sex === 'male' ? 'female' : 'male', apparentAge: 60 } as const;
    const both = { ...state, warnings: [{ ...warning, who: other.id, told: { ...warning.told, ...looks } }] };
    expect(listHunters(both).map(({ accuser }) => accuser !== null)).toEqual([true, false]);
    expect(listHunters(both)[0]?.latest.time).toBeLessThan(listHunters(both)[1]?.latest.time as number);
  });

  it('says how it ended, in all three ways, for both kinds', () => {
    const { state, who } = accused();
    const deaths = { killed: { cause: 'killed', time: 0, by: state.playerId, weapon: null }, dead: { cause: 'hunger', time: 0 } } as const;
    const seen = (death: Contestant['death'], isWarnedOnly: boolean) => {
      const { state: after } = accused({}, { death, warned: isWarnedOnly, isUnseen: isWarnedOnly });
      return { ...after, seenDead: [who] };
    };
    for (const isWarnedOnly of [false, true]) {
      for (const [ending, words] of [['killed', /^You killed (him|her)\. It is over\.$/], ['dead', /^(He|She) is dead\. It is over\.$/]] as const) {
        const after = seen(deaths[ending] as Contestant['death'], isWarnedOnly);
        expect(listHunters(after)).toMatchObject([{ isOver: true, ending }]);
        expect(linesOf(after)[0]).toMatch(words);
        expect(listEntries(after).map(describeEntry)).toMatchObject([{ status: 'Over' }]);
        expect(isWarned(after)).toBe(false);
        expect(lastKnown(after)).toEqual([]);
      }
    }
    const [hunter] = listHunters(state) as [ReturnType<typeof listHunters>[number]];
    expect(describeHunter({ ...hunter, isOver: true, ending: 'peace' }, state)[0]?.text).toMatch(/^You have made peace with (him|her)\. It is over\.$/);
  });

  it('is on the map where the player last saw them, or later heard of them', () => {
    const { state, name } = accused();
    const [place] = lastKnown(state) as [ReturnType<typeof lastKnown>[number]];
    expect(place).toMatchObject({ position: { x: 5, y: 5 }, wasSeen: true });
    expect(describeLastKnown(place)).toBe(`You last saw ${name.given} here.`);
    expect(lastKnown(accused({}, { warned: true }).state)).toMatchObject([{ wasSeen: false }]);
  });

  it('fits', () => {
    const { state } = accused({ wrong: 'killed-companion', said: { victim: 'Marguerite', place: { position: { x: 35, y: 50 }, time: 60 }, wasTold: true } }, { warned: true });
    for (const text of pagesOf(listEntries(state)[0] as ReturnType<typeof listEntries>[number], state).flat().map(({ text }) => text)) {
      expect(textWidth(text)).toBeLessThanOrEqual(TEXT_WIDTH);
      expect([...text].every(hasGlyph), text).toBe(true);
    }
  });
});

describe('the list', () => {
  const seeker = start('with-seeker');
  const both = { ...seeker, warnings: Array.from({ length: 6 }, () => warned().warnings[0] as Warning) };

  it('has a heading for those who are looking for the player, and always shows the choice', () => {
    const entries = listEntries(both);
    expect(entries.map(({ type }) => type)).toEqual(['goal', ...Array.from({ length: 6 }, () => 'hunter')]);
    let menu: GoalMenu = { type: 'goal-list', choice: 0, page: 0, isDropping: false };
    for (const _ of entries) {
      const rows = rowsInView(entries, menu.choice);
      expect(rows.length).toBeLessThanOrEqual(GOAL_ROWS);
      expect(rows.map(({ index }) => index)).toContain(menu.choice);
      menu = steerGoals(menu, both, press('ArrowDown'));
    }
    expect(menu.choice).toBe(0);
    expect(rowsInView(entries, 1).map(({ index }) => index)).toEqual([0, null, 1, 2]);
    expect(rowsInView(listEntries(warned()), 0).map(({ index }) => index)).toEqual([null, 0]);
    expect(HUNTERS_HEADING).toBe('Looking for you');
  });

  it('fits', () => {
    const state = warned({ name: 'Marguerite', condition: 'barely-standing', weapon: 'frying-pan', apparentAge: 60 }, 'other-did-not');
    for (const entry of listEntries(state)) {
      const { title, status } = describeEntry(entry);
      expect(10 + textWidth(title) + textWidth(status)).toBeLessThan(TEXT_WIDTH);
      for (const page of pagesOf(entry, state)) {
        expect(page.length).toBeLessThanOrEqual(DETAIL_ROWS);
        for (const { text } of page) {
          expect(textWidth(text)).toBeLessThanOrEqual(TEXT_WIDTH);
          expect([...text].every(hasGlyph), text).toBe(true);
        }
      }
    }
  });
});

describe('the words', () => {
  it('fit beside the person, with the longest names', () => {
    const heading = 1;
    for (const says of [...Object.values(ACCUSATIONS).flat(), ...AGAIN]) expect(heading + wrapText(fill(says.text), SPEECH_WIDTH).length).toBeLessThanOrEqual(SPEECH_LINES);
    const view = { ...(encounterView(start('hunter-talks')) as NonNullable<ReturnType<typeof encounterView>>), warnedOf: [{ id: 0, isSure: false }] };
    const about = describeSpeaker(view, warned({ name: 'Marguerite' }));
    expect(wrapText(about.map(({ text }) => text).join(' '), TEXT_WIDTH).length).toBeLessThanOrEqual(PAGE_LINES);
  });

  it('of a companion fit in the notice', () => {
    const text = `${longest(TAKES_ASIDE)} "${longest(WARNINGS)} ${longest(ADMISSIONS)}" Press J to read it again.`;
    // A title, the way to close it, and the edges.
    expect((wrapText(text, 190).length + 2) * LINE + 18).toBeLessThanOrEqual(224 - 24);
  });

  it('of a hunter tell the same from a testimony', () => {
    const looks = { sex: 'female', apparentAge: 40, name: 'Marguerite', condition: 'barely-standing', weapon: 'frying-pan' } as const;
    const { quote } = describeTestimony({ kind: 'hunter', warning: 0, position: { x: 35, y: 50 }, time: 5000, ...looks }, warned());
    expect(quote).toMatch(/^Marguerite, a woman of about 40, was asking about you in C4, day \d at .* She was close to collapse, and had a frying pan\.$/);
    expect(1 + wrapText(quote, SPEECH_WIDTH).length).toBeLessThanOrEqual(SPEECH_LINES);
  });
});

describe('being asked about someone else', () => {
  const long = { given: 'Marguerite', family: 'Longname' };
  const one = (name: typeof long | null, isCompanion = false) => ({ id: 1, name, isCompanion });
  const guess = (...known: ReturnType<typeof one>[]) => describeGuess({ sex: 'female', apparentAge: 40, known });
  const guesses = [guess(one(long, true), one(long), one(long)), guess(one(long, true), one(null)), guess(one(long, true), one(long, true)), guess(one(null, true), one(null, true), one(null))];

  it('names everyone the player knows who fits, and is never certain', () => {
    expect(describeGuess(undefined)).toBe('');
    expect(guess()).toBe('');
    expect(guess(one(long))).toBe('That could be Marguerite.');
    expect(guess(one(null), one({ ...long, given: 'Kaori' }), one(long, true))).toBe('That could be Marguerite, who is with you, or someone else you know.');
    expect(guess(one(null), one(long))).toBe('That could be Marguerite, or a woman you have met.');
    expect(guess(one(null), one(null))).toBe('That could be a woman you have met, or another.');
    for (const text of guesses) expect(text).toMatch(/^That could be /);
  });

  it('says what an answer would do, but only if there is something to tell', () => {
    const asked = [1, 2, 3, 4, 5, 6].map((seed) => {
      const talking = take(start('hunter-asks', seed), { type: 'talk' });
      const lines = conversationView(talking.after)?.lines ?? [];
      return lines.some(({ id }) => id === 'prey-wont-say') ? talking : take(talking.after, { type: 'say', line: 'just-talk' });
    });
    const notices = asked.map(({ after, menus }) => {
      const page = menus.at(-1)?.pages.at(-1) as EncounterPage;
      const ids = conversationView(after)?.lines.map(({ id }) => id) ?? [];
      expect(ids).toContain('prey-wont-say');
      const isGivenAway = ids.includes('prey-seen') || ids.includes('prey-heard');
      expect(page.speech?.notice?.includes('It is your choice.') ?? false).toBe(isGivenAway);
      expect(page.speech?.notice?.includes('That could be') ?? false).toBe((conversationView(after)?.asksAbout?.known.length ?? 0) > 0);
      // Nobody is given away by a quick key press.
      expect(menus.at(-1)?.choice).toBe(isGivenAway ? null : 0);
      return page.speech?.notice;
    });
    const notice = notices.find((text) => text?.includes('It is your choice.'));
    expect(notice).toMatch(/It is your choice\.$/);
    // Whom it is about is in what they ask, so both have to fit.
    const words = STRANGER.nodes.asks?.says.map(({ text }) => wrapText(fill(text), SPEECH_WIDTH).length) ?? [];
    const warning = 'Say where, and you give her away. It is your choice.';
    const lengths = guesses.map((guess) => wrapText(`${guess} ${warning}`, SPEECH_WIDTH).length);
    expect(1 + Math.max(...words) + Math.max(...lengths)).toBeLessThanOrEqual(SPEECH_LINES);
    expect(headingFor({ name: null, sex: 'female', apparentAge: 40 })).toBe('Woman, about 40');
  });
});

it('keeps the warnings that the sim keeps', () => {
  const state = warned();
  expect(listHunters(state).flatMap(({ reports }) => reports.map(({ id }) => id))).toEqual(warningsView(state).map(({ id }) => id));
});
