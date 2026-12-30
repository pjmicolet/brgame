import { describe, expect, it } from 'vitest';
import {
  createGame,
  encounterChoices,
  encounterView,
  fightChoices,
  step,
  type Action,
  type Contestant,
  type ContestantEvent,
  type EncounterAction,
  type EncounterView,
  type FighterView,
  type GameState,
  type ScenarioId,
} from '../../src/sim/index.ts';
import { FAMILY_NAMES, GIVEN_NAMES } from '../../src/sim/names.ts';
import { createRng, nextInt } from '../../src/sim/rng.ts';
import { COLUMN, layoutCrowd, orderOf, PERSON, standsFor, withCost } from '../../src/ui/crowdLayout.ts';
import {
  aimOf,
  CHOICES_WIDTH,
  entriesOf,
  isCrowd,
  isOngoing,
  LOOKS_WIDTH,
  openScene,
  PAGE_LINES,
  reopen,
  skipAhead,
  turnAim,
  writeStep,
  type EncounterMenu,
  type EncounterPage,
} from '../../src/ui/encounterMenu.ts';
import { listLooks, SHORT_CONDITIONS } from '../../src/ui/encounterText.ts';
import { describeFightEvent, foesIn, nameAll, noteOn, stateOf } from '../../src/ui/fightText.ts';
import { hasGlyph, textWidth, wrapText } from '../../src/ui/glyphs.ts';
import { WINDOW } from '../../src/ui/screen.ts';
import { RIGHT, TEXT_LINES, TEXT_WIDTH } from '../../src/ui/style.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';

const FIGHTS = ['fight-with-companion', 'fight-two-each', 'fight-three-each', 'fight-timid-companion', 'attacked-guarded'] as const satisfies readonly ScenarioId[];

interface Played {
  action: Action;
  before: GameState;
  after: GameState;
  events: readonly ContestantEvent[];
  pages: readonly EncounterPage[];
}

const own = (state: GameState, events: readonly { type: string }[]) =>
  events.filter((event): event is ContestantEvent => 'contestantId' in event && event.contestantId === state.playerId);

/** Fight until it is over, by hitting out at everyone or by doing anything at all. */
function play(start: GameState, seed: number, isWild: boolean): Played[] {
  const rng = createRng(seed, 77);
  const steps: Played[] = [];
  let before = start;
  while (isOngoing(before) && steps.length < 150) {
    const choices = before.encounter?.fight ? fightChoices(before) : encounterChoices(before);
    const action = choices[isWild ? nextInt(rng, choices.length) : 0] as EncounterAction;
    const result = step(before, action);
    if (!result.ok) throw new Error(result.reason);
    const { state: after, events } = result;
    const { screens } = writeStep(before, action, after, events, NO_VISITS);
    const pages = screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages : []));
    steps.push({ action, before, after, events: own(after, events), pages });
    before = after;
  }
  return steps;
}

const runs = FIGHTS.flatMap((scenario) =>
  [1, 2, 3, 4, 5, 6].flatMap((seed) => {
    const start = createGame(seed, { scenario });
    return [play(start, seed, false), play(start, seed, true)];
  }),
);
const steps = runs.flat();
const textOf = ({ pages }: Pick<Played, 'pages'>) => pages.flatMap(({ lines }) => lines.map(({ text }) => text)).join(' ');
const peopleIn = (state: GameState) => encounterView(state)?.fight?.people.length ?? 0;

function expectFit(text: string, width: number): void {
  expect(textWidth(text), text).toBeLessThanOrEqual(width);
  expect([...text].filter((letter) => !hasGlyph(letter)), text).toEqual([]);
}

describe('fights with several people', () => {
  it('come to an end, having shown all there is', () => {
    for (const run of runs) expect(isOngoing(run.at(-1)?.after as GameState)).toBe(false);
    const seen = new Set(steps.flatMap(({ events }) => events.map((event) => (event.type === 'deed' ? event.deed : event.type))));
    for (const one of ['struck', 'killed', 'protects', 'holds-back', 'fled', 'flee-failed', 'truce-offered', 'took', 'died', 'encounter-over']) expect(seen, one).toContain(one);
  });

  it('say something after every choice, and end at the next one', () => {
    for (const one of steps) {
      expect(textOf(one), JSON.stringify([one.action, one.events])).not.toBe('');
      if (!isOngoing(one.after)) continue;
      const last = one.pages.at(-1) as EncounterPage;
      expect(last.view).toEqual(encounterView(one.after));
      // Whoever the choices are about is in the picture with them, and nobody else.
      const { screens } = writeStep(one.before, one.action, one.after, one.events, NO_VISITS);
      const open = screens.findIndex((screen) => screen.type === 'encounter');
      expect(screens.slice(open + 1).filter((screen) => screen.type === 'encounter')).toEqual([]);
      // Choices take the place of the news.
      if (isCrowd(last)) expect(last.lines).toEqual([]);
    }
  });

  it('fit on their pages', () => {
    for (const { pages } of steps) {
      for (const { lines, screen, fighters } of pages) {
        expect(lines.length).toBeLessThanOrEqual(PAGE_LINES);
        if (!isCrowd({ fighters }) && screen === 'fight') expect(lines.length).toBeGreaterThan(0);
        for (const { text } of lines) expectFit(text, TEXT_WIDTH);
      }
    }
  });

  it('name everyone who did something, in order', () => {
    let blows = 0;
    for (const { events, pages, before, after } of steps) {
      const fighters = pages.find((page) => page.fighters)?.fighters;
      if (!fighters || !peopleIn(before)) continue;
      const nameOf = nameAll(fighters);
      const text = textOf({ pages }).toLowerCase();
      let from = 0;
      for (const event of events) {
        if (event.type !== 'deed' || event.deed !== 'struck') continue;
        blows++;
        const [by, target] = [nameOf(event.by), nameOf(event.meantFor ?? event.target)];
        const at = text.indexOf(by.who.toLowerCase(), from);
        expect(at, `${by.who} in ${text}`).toBeGreaterThanOrEqual(0);
        expect(text).toContain(target.who.toLowerCase());
        if (event.meantFor === undefined) from = at + 1;
      }
      expect(after.playerId).toBe(before.playerId);
    }
    expect(blows).toBeGreaterThan(50);
  });

  it('mark every death and everyone who ran, so that skipping stops there', () => {
    let count = 0;
    for (const { events, pages } of steps) {
      const isBig = events.some((event) => event.type === 'deed' && (event.deed === 'killed' || event.deed === 'fled'));
      if (!isBig) continue;
      count++;
      const at = pages.findIndex(({ isNews, lines }) => isNews && lines.some(({ text }) => /is dead|runs/.test(text)));
      expect(at).toBeGreaterThanOrEqual(0);
      const menu = { type: 'encounter', pages, page: 0, choice: 0, first: 0, isArming: false, aim: null } as const;
      if (at > 0) expect(skipAhead(menu).page).toBeLessThanOrEqual(at);
    }
    expect(count).toBeGreaterThan(10);
  });

  it('show people as they were by the time of each page', () => {
    for (const { pages, after } of steps) {
      const dead = pages.map(({ fighters }) => (fighters ?? []).filter(({ doing }) => doing === 'dead').map(({ id }) => id));
      dead.forEach((ids) => ids.forEach((id) => expect(after.contestants[id]?.health).toBe(0)));
      const told = pages.findIndex(({ lines }) => lines.some(({ text }) => /is dead\. .* killed/.test(text)));
      if (told > 0) expect((dead[told - 1] as number[]).length).toBeLessThanOrEqual((dead[told] as number[]).length);
    }
  });

  it('end with whoever killed the player', () => {
    const deaths = steps.filter(({ after }) => (after.contestants[after.playerId] as Contestant).death?.cause === 'killed');
    expect(deaths.filter(({ pages }) => pages.at(-1)?.fighters).length).toBeGreaterThan(0);
    for (const { after, pages } of deaths) {
      const last = pages.at(-1) as EncounterPage;
      const by = after.contestants[after.playerId]?.death?.by;
      expect(last.view?.otherId).toBe(by);
      const text = last.lines.map((line) => line.text).join(' ');
      if (last.fighters) {
        expect(foesIn(last.fighters).map(({ id }) => id)).toEqual([by]);
        expect(text).toMatch(/You are dead\. .* killed you\./);
      } else {
        // Someone who ran and was caught dies in a fight of two, told without a line-up.
        expect(text).toMatch(/You are dead\./);
      }
    }
  });

  it('say whether an offer of peace is for everybody', () => {
    const offered = steps.filter(({ after }) => encounterView(after)?.fight?.offeredBy && peopleIn(after) > 3);
    expect(offered.length).toBeGreaterThan(0);
    for (const one of offered) {
      const offer = encounterView(one.after)?.fight?.offeredBy;
      const accept = entriesOf(one.after, false).find(({ use }) => typeof use === 'object' && use.type === 'accept-truce');
      const foes = foesIn(encounterView(one.after)?.fight?.people ?? []);
      if (foes.length === 1) continue;
      expect(accept?.label).toMatch(offer?.isForAll ? /^Peace for all$/ : /^Peace with (him|her)$/);
    }
  });

  it('start where the scenario does', () => {
    for (const scenario of FIGHTS) {
      const state = createGame(3, { scenario });
      const menu = openScene(state, scenario === 'attacked-guarded') as EncounterMenu;
      const text = textOf(menu);
      expect(text).toMatch(/attacks you!/);
      if (scenario === 'attacked-guarded') expect(text).toMatch(/wakes you just in time/);
      if (scenario === 'fight-three-each') expect(text).toMatch(/ and .* are with (him|her)\./);
      expect(menu.pages.at(-1)?.view).toEqual(encounterView(state));
    }
  });
});

describe('a fight that a companion is at the heart of', () => {
  const state = createGame(3, { scenario: 'fight-two-each' });
  const people = encounterView(state)?.fight?.people ?? [];
  const mate = people.find(({ side, isYou }) => side === 'yours' && !isYou) as FighterView;
  const foe = foesIn(people)[0] as FighterView;
  const start = (between: readonly [number, number], by: 'you' | 'them') =>
    describeFightEvent(
      { type: 'fight-started', contestantId: state.playerId, otherId: foe.id, by, isSurprise: false, between },
      people,
      { action: { type: 'rest' }, before: state, after: state, wasAsleep: false },
    )?.[0]?.text;
  const nameOf = nameAll(people);

  it('says who attacked whom', () => {
    const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
    expect(start([foe.id, mate.id], 'them')).toBe(`${capital(nameOf(foe.id).who)} attacks ${nameOf(mate.id).who}!`);
    expect(start([mate.id, foe.id], 'you')).toBe(`${capital(nameOf(mate.id).who)} attacks ${nameOf(foe.id).who}!`);
    expect(start([state.playerId, foe.id], 'you')).toBe(`You attack ${nameOf(foe.id).who}.`);
  });
});

describe('peace', () => {
  const base = createGame(3, { scenario: 'fight-two-each' });
  const people = encounterView(base)?.fight?.people ?? [];
  const nameOf = nameAll(people);
  const foe = foesIn(people)[0] as FighterView;
  const mate = people.find(({ side, isYou }) => side === 'yours' && !isYou) as FighterView;
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  const offering = (offer: 'food' | 'words', isForAll: boolean): GameState => {
    const encounter = base.encounter as NonNullable<GameState['encounter']>;
    const fight = encounter.fight as NonNullable<typeof encounter.fight>;
    const melee = { ...(fight.melee as NonNullable<typeof fight.melee>), offeredBy: { id: foe.id, isForAll } };
    const contestants = base.contestants.map((one) => (one.id === foe.id ? { ...one, items: [{ type: 'bread', kind: 'food', owner: null } as const, ...one.items] } : one));
    return { ...base, contestants, encounter: { ...encounter, fight: { ...fight, offer, melee } } };
  };
  const accept = (before: GameState) => {
    const action = { type: 'accept-truce' } as const;
    const result = step(before, action);
    if (!result.ok) throw new Error(result.reason);
    const pages = writeStep(before, action, result.state, result.events, NO_VISITS).screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages : []));
    return textOf({ pages });
  };

  it('with one of them is told once, and with the food', () => {
    const text = accept(offering('food', false));
    const { who } = nameOf(foe.id);
    expect(text.split(`You and ${who} leave each other alone.`)).toHaveLength(2);
    expect(text.split('some bread')).toHaveLength(2);
    expect(accept(offering('words', false))).not.toContain('gives you');
  });

  it('with everybody ends the fight', () => {
    expect(accept(offering('words', true))).toContain('Everybody stops. The fight is over.');
  });

  it('that a companion has brought about is up to the player', () => {
    const tell = (isForAll: boolean) => {
      const after = offering('words', isForAll);
      const telling = { action: { type: 'hold-back' }, before: base, after, wasAsleep: false } as const;
      return describeFightEvent({ type: 'talked-round', contestantId: base.playerId, otherId: foe.id, companion: mate.id }, people, telling);
    };
    const by = capital(nameOf(mate.id).who);
    const { who, him } = nameOf(foe.id);
    expect(tell(true)).toEqual([{ text: `${by} has talked them round. They will all stop, if you do.`, tone: 'alert', isNews: true }]);
    expect(tell(false)?.[0]?.text).toBe(`${by} has talked ${him} round. ${capital(who)} will stop, if you do. The others fight on.`);
  });
});

describe('the dead', () => {
  const base = createGame(3, { scenario: 'fight-two-each' });
  const people = encounterView(base)?.fight?.people ?? [];
  const mate = people.find(({ side, isYou }) => side === 'yours' && !isYou) as FighterView;
  const [one, two] = foesIn(people).map(({ id }) => id) as [number, number];
  const dead = [one, mate.id, two];
  const contestants = base.contestants.map((who) => (dead.includes(who.id) ? { ...who, health: 0, items: [{ type: 'bread', kind: 'food', owner: null } as const] } : who));
  const spoils = { dead, next: 1, hasTaken: false, companions: [mate.id], helpers: [] };
  const state: GameState = { ...base, contestants, encounter: { other: one, stage: 'spoils', isWatched: true, cameToTalk: false, asked: [], fight: null, spoils } };
  const looksAt = (now: GameState) => listLooks(encounterView(now) as EncounterView).map(({ text }) => text);

  it('are counted, and a companion among them is pointed out', () => {
    expect(looksAt(state)).toContain('2 more bodies');
    expect(looksAt(state)).not.toContain('Your companion');
    const action = { type: 'walk-away' } as const;
    const next = step(state, action);
    if (!next.ok) throw new Error(next.reason);
    expect(looksAt(next.state)).toEqual(expect.arrayContaining(['Your companion', '1 more body']));
    for (const text of looksAt(next.state)) expectFit(text, LOOKS_WIDTH - 5);
    const pages = writeStep(state, action, next.state, next.events, NO_VISITS).screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages : []));
    expect(textOf({ pages })).toBe('The next body is that of your companion.');
    expectFit(textOf({ pages }), TEXT_WIDTH);
  });
});

describe('aiming', () => {
  const state = createGame(2, { scenario: 'fight-three-each' });

  it('goes around everyone who is still there, and is what the choices are about', () => {
    let menu = reopen(state);
    const seen: (number | null)[] = [];
    for (let i = 0; i < 4; i++) {
      const aim = aimOf(menu, state);
      seen.push(aim);
      const attacks = entriesOf(state, false, menu.aim).flatMap(({ use }) => (typeof use === 'object' && use.type === 'attack' ? [use] : []));
      expect(attacks).toEqual([{ type: 'attack', target: aim }]);
      menu = turnAim(menu, state, 1);
    }
    expect(new Set(seen).size).toBe(3);
    expect(seen[3]).toBe(seen[0]);
    expect(turnAim(turnAim(menu, state, 1), state, -1).aim).toBe(aimOf(menu, state));
  });
});

describe('the longest names', () => {
  const base = createGame(2, { scenario: 'fight-three-each' });
  const given = [...GIVEN_NAMES.female, ...GIVEN_NAMES.male].sort((a, b) => textWidth(b) - textWidth(a));
  const contestants = base.contestants.map((one) => {
    const at = encounterView(base)?.fight?.people.findIndex(({ id }) => id === one.id) ?? -1;
    return at < 0 ? one : { ...one, name: { given: given[at] as string, family: FAMILY_NAMES[0] as string } };
  });
  const named: GameState = { ...base, contestants, acquaintances: base.contestants.map(({ id }) => ({ id, isNamed: true })) };

  it.each([['named', named], ['nameless', { ...base, acquaintances: [] }]] as const)('fit beside people and choices when %s', (_, state) => {
    const view = encounterView(state);
    const fighters = view?.fight?.people ?? [];
    const nameOf = nameAll(fighters);
    expect(new Set(fighters.map(({ id }) => nameOf(id).who)).size).toBe(6);
    const all = ['ready', 'striking', 'trying-to-run', 'protecting', 'asking-to-stop', 'holding-back', 'stopped'] as const;
    for (const one of fighters) {
      for (const doing of all) {
        for (const { id: about } of fighters) {
          const note = noteOn({ ...one, doing, about }, nameOf, view);
          if (note) expectFit(note.text, COLUMN - 4);
          expectFit(stateOf({ ...one, doing, about }, state.playerId), 191 - 142 - 1);
        }
      }
      expectFit(`${nameOf(one.id).tag}, 50`, COLUMN);
    }
    for (const text of Object.values(SHORT_CONDITIONS)) expectFit(text, COLUMN - 4);
    // Every choice there can be at once.
    const encounter = state.encounter as NonNullable<GameState['encounter']>;
    for (const isForAll of [true, false]) {
      const fight = encounter.fight as NonNullable<typeof encounter.fight>;
      const melee = { ...(fight.melee as NonNullable<typeof fight.melee>), offeredBy: { id: encounter.other, isForAll } };
      const offered: GameState = { ...state, encounter: { ...encounter, fight: { ...fight, offer: 'words', melee } } };
      const entries = entriesOf(offered, false);
      const placed = layoutCrowd(entries, false, 0);
      expect(placed.map(({ index }) => index).sort()).toEqual(entries.map((_, i) => i).sort());
      expect(orderOf(entries, false)[0]).toBe(0);
      for (const { index, x, y, width } of placed) {
        expect(10 + textWidth(withCost(entries[index]))).toBeLessThanOrEqual(width);
        expect(x + width).toBeLessThanOrEqual(RIGHT);
        expect(y).toBeLessThan(TEXT_LINES * 11);
      }
    }
  });

  it('fit in the list beside a single opponent', () => {
    for (const { id } of foesIn(encounterView(named)?.fight?.people ?? [])) expect(id).toBeGreaterThanOrEqual(0);
    expectFit(`Guard ${given[0]}`, CHOICES_WIDTH - 13);
    expectFit(`Guards ${given[0]}`, LOOKS_WIDTH - 5);
  });

  it('need two lines at most for a blow that someone else takes', () => {
    const people = encounterView(named)?.fight?.people ?? [];
    const [a, b, c] = [people[1], people[2], people[4]].map((one) => one?.id as number) as [number, number, number];
    const event = { type: 'deed', contestantId: named.playerId, otherId: a, by: a, deed: 'struck', target: b, meantFor: c, weapon: 'frying-pan', result: 'heavy', isEmpty: false } as const;
    const [told] = describeFightEvent(event, people, { action: { type: 'attack' }, before: named, after: named, wasAsleep: false }) ?? [];
    expect(wrapText(told?.text ?? '', TEXT_WIDTH).length).toBeLessThanOrEqual(2);
  });

  it('tell a shot as a shot, and never as a critical blow', () => {
    const people = encounterView(named)?.fight?.people ?? [];
    const [a, b] = [people[1], people[2]].map((one) => one?.id as number) as [number, number];
    const event = { type: 'deed', contestantId: named.playerId, otherId: a, by: a, deed: 'struck', target: b, weapon: 'pistol', result: 'heavy', isEmpty: false, isCritical: true } as const;
    const [told] = describeFightEvent(event, people, { action: { type: 'attack' }, before: named, after: named, wasAsleep: false }) ?? [];
    expect(told?.text).toMatch(/(BANG!|shot from|fires the pistol).*A critical hit!/);
    expect(wrapText(told?.text ?? '', TEXT_WIDTH).length).toBeLessThanOrEqual(3);
  });
});

describe('where they stand', () => {
  it('has room for three drawings side by side, unscaled', () => {
    for (const people of [2, 3]) {
      const stands = standsFor(people);
      stands.forEach(({ person, column, plate }, i) => {
        expect(person).toMatchObject({ width: PERSON, height: PERSON });
        expect(person.top).toBeGreaterThanOrEqual(column.top);
        expect(person.top + PERSON).toBeLessThanOrEqual(plate.top);
        expect(column.left).toBeGreaterThanOrEqual(i === 0 ? WINDOW.left : (stands[i - 1] as (typeof stands)[number]).column.left + COLUMN);
        expect(column.left + COLUMN).toBeLessThanOrEqual(WINDOW.left + WINDOW.width);
      });
    }
  });
});
