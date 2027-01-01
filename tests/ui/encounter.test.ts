import { describe, expect, it } from 'vitest';
import {
  conversationView,
  createGame,
  encounterChoices,
  encounterView,
  fightChoices,
  isAlive,
  step,
  type Contestant,
  type EncounterEvent,
  type EncounterView,
  type GameState,
  type ItemType,
} from '../../src/sim/index.ts';
import {
  CHOICES_WIDTH,
  choose,
  entriesOf,
  isCrowd,
  isDeciding,
  isOngoing,
  LOOKS_WIDTH,
  PAGE_LINES,
  reopen,
  ROWS,
  targetsIn,
  writeStep,
  type EncounterMenu,
  type StepScreen,
} from '../../src/ui/encounterMenu.ts';
import { listLooks } from '../../src/ui/encounterText.ts';
import { hasGlyph, textWidth } from '../../src/ui/glyphs.ts';
import { TEXT_WIDTH } from '../../src/ui/style.ts';
import { writeEnding } from '../../src/ui/story.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';
import { carefulPolicy, playRun, randomPolicy, talkingPolicy, type PlayedStep, type Policy } from '../../scripts/player.ts';

const isEncounter = (screen: StepScreen): screen is EncounterMenu => screen.type === 'encounter';
/** Killers are known by name, and these are about people who are not. */
const withoutKillers = (state: GameState): GameState => ({
  ...state,
  contestants: state.contestants.map(({ isKiller: _, ...one }) => one),
});
const playerOf = (state: GameState) => state.contestants[state.playerId] as Contestant;

function collect(): PlayedStep[] {
  const steps: PlayedStep[] = [];
  for (let seed = 1; seed <= 12; seed++) {
    for (const step of playRun(seed, { contestants: 30, policy: [talkingPolicy, randomPolicy, carefulPolicy][seed % 3] as Policy })) {
      const isMet = step.before.encounter || step.after.encounter || step.events.some(({ type }) => type === 'contact');
      if (isMet) steps.push(step);
    }
  }
  // Few of those kill anyone, so win some fights beside a companion as well.
  for (let seed = 1; seed <= 4; seed++) {
    let before = createGame(seed, { contestants: 12, scenario: 'fight-with-companion' });
    while (before.encounter) {
      const choices = encounterChoices(before);
      const action = choices.find(({ type }) => type === 'attack') ?? choices.find(({ type }) => type === 'take') ?? choices.at(-1);
      const result = action && step(before, action);
      if (!action || !result?.ok) throw new Error('No way on');
      steps.push({ before, action, after: result.state, events: result.events });
      before = result.state;
    }
  }
  for (let seed = 1; seed <= 4; seed++) {
    const before = createGame(seed, { contestants: 12, scenario: 'meet-wary' });
    const result = step(before, { type: 'talk' });
    if (!result.ok) throw new Error(result.reason);
    steps.push({ before, action: { type: 'talk' }, after: result.state, events: result.events });
  }
  return steps;
}
const steps = collect();
const write = ({ before, action, after, events }: PlayedStep) => writeStep(before, action, after, events, NO_VISITS);
const textOf = (step: PlayedStep) =>
  write(step)
    .screens.filter(isEncounter)
    .flatMap(({ pages }) => pages.flatMap(({ lines, speech }) => [speech?.says ?? '', ...lines.map(({ text }) => text)]))
    .join(' ');

describe('encounters on screen', () => {
  it('meets enough people to say something about all of it', () => {
    const types = new Set(steps.flatMap(({ events }) => events.map(({ type }) => type)));
    for (const type of ['encounter', 'watched', 'struck', 'you-killed', 'took', 'truce-offered', 'flee-failed', 'told-seen', 'died']) {
      expect(types, type).toContain(type);
    }
  });

  it('ends every step at a choice if there is someone to deal with, and only then', () => {
    for (const step of steps) {
      const last = write(step).screens.at(-1);
      if (!isOngoing(step.after)) continue;
      expect(last?.type).toBe('encounter');
      const menu = last as EncounterMenu;
      expect(isDeciding({ ...menu, page: menu.pages.length - 1 }, step.after)).toBe(true);
      expect(menu.pages.at(-1)?.view).toEqual(encounterView(step.after));
    }
  });

  it('says something about every sighting and after every choice', () => {
    for (const step of steps) {
      const { screens } = write(step);
      if (step.before.encounter) expect(textOf(step), JSON.stringify(step.action)).not.toBe('');
      if (step.events.some(({ type }) => type === 'contact') && isAlive(playerOf(step.after))) {
        expect(screens.some(({ type }) => type === 'encounter' || type === 'sighting')).toBe(true);
      }
    }
  });

  it('gives the last word to someone who will not talk, or says that there was none', () => {
    const refused = steps.flatMap((one) => one.events.flatMap((event) => (event.type === 'would-not-talk' ? [{ one, event }] : [])));
    expect(refused.length).toBeGreaterThan(0);
    for (const { one, event } of refused) {
      for (const text of [event.text, undefined, 'No.']) {
        const { text: _, ...silent } = event;
        const events = one.events.map((other) => (other === event ? (text === undefined ? silent : { ...silent, text }) : other));
        const pages = write({ ...one, events }).screens.filter(isEncounter).flatMap((menu) => menu.pages);
        const said = pages.flatMap(({ lines }) => lines.map((line) => line.text)).join(' ');
        const speech = pages.flatMap((page) => (page.speech ? [page.speech.says] : []));
        expect(speech).toEqual(text === undefined ? [] : [text]);
        expect(said).toMatch(text === undefined ? /leaves without a word\./ : /turns and goes\./);
        if (text === undefined) expect(said).not.toMatch(/turns and goes/);
        expect(said).not.toMatch(/does not want to talk/);
      }
    }
  });

  it('offers exactly what the sim does', () => {
    for (const { after } of steps) {
      if (!isOngoing(after)) continue;
      const offered = [null, ...targetsIn(after)].flatMap((aim) => [false, true].flatMap((isArming) => entriesOf(after, isArming, aim).map(({ use }) => use)));
      const actions = new Set(offered.filter((use) => typeof use === 'object').map((use) => JSON.stringify(use)));
      const talk = conversationView(after);
      const isAsked = (type: string) => type === 'ask-name' || type === 'ask-seen' || type === 'give-food';
      const isGroupFight = (encounterView(after)?.fight?.people.length ?? 0) > 2;
      // In a fight of several people, those that need a target have one.
      const choices = (isGroupFight ? fightChoices(after) : encounterChoices(after)).map((choice) => JSON.stringify(choice));
      for (const action of actions) if (!action.startsWith('{"type":"say"')) expect(choices).toContain(action);
      // In a conversation the lines come first, and stand for some of the choices.
      const missing = choices.filter((choice) => !actions.has(choice)).map((choice) => JSON.parse(choice).type);
      expect(missing.filter((type) => !talk || !isAsked(type))).toEqual([]);
      const said = [...actions].filter((action) => action.startsWith('{"type":"say"')).map((action) => JSON.parse(action).line);
      expect(said).toEqual(talk?.lines.map(({ id }) => id) ?? []);
    }
  });

  it('fits, in letters that exist', () => {
    const fits = (text: string, width: number) => {
      expect(textWidth(text), text).toBeLessThanOrEqual(width);
      expect([...text].filter((letter) => !hasGlyph(letter)), text).toEqual([]);
    };
    for (const step of steps) {
      for (const { pages } of write(step).screens.filter(isEncounter)) {
        for (const { lines, view, speech, fighters } of pages) {
          // Several opponents have the choices under them, where the lines were.
          if (!isCrowd({ fighters })) expect(lines.length + (speech ? 1 : 0)).toBeGreaterThan(0);
          expect(lines.length).toBeLessThanOrEqual(PAGE_LINES);
          for (const { text } of lines) fits(text, TEXT_WIDTH);
          if (view) for (const { text } of listLooks(view)) fits(text, LOOKS_WIDTH - 6);
        }
      }
      if (conversationView(step.after)) continue;
      for (const isArming of [false, true]) {
        for (const { label, cost } of entriesOf(step.after, isArming)) fits(`${label}${cost && `  ${cost}`}`, CHOICES_WIDTH - 13);
      }
    }
  });

  it('never gives away a name that was not given', () => {
    for (const step of steps) {
      const view = encounterView(step.after) ?? encounterView(step.before);
      // They may have given it in this very step, after which there is no encounter left to show it.
      const isGiven = step.after.acquaintances.some(({ id, isNamed }) => id === view?.otherId && isNamed);
      if (!view || view.name || isGiven) continue;
      const { given, family } = (step.after.contestants[view.otherId] as Contestant).name;
      expect(textOf(step)).not.toMatch(new RegExp(`\\b(${given}|${family})\\b`));
      const shown = listLooks(view).map(({ text }) => text).join(' ');
      expect(shown).not.toMatch(new RegExp(`\\b(${given}|${family})\\b`));
    }
  });

  it('adds up what a blow cost', () => {
    let blows = 0;
    for (const step of steps) {
      const pages = write(step).screens.filter(isEncounter).flatMap((menu) => menu.pages);
      const hurt = pages.reduce((sum, { damage }) => sum + damage, 0);
      if (hurt === 0) continue;
      blows++;
      expect(pages.at(-1)?.health).toBe(playerOf(step.after).health);
      const first = pages.findIndex(({ damage }) => damage > 0);
      if (first > 0) expect(pages[first - 1]?.health).toBeGreaterThan(pages[first]?.health as number);
    }
    expect(blows).toBeGreaterThan(5);
  });

  it('gives an attack nobody saw coming a page of its own, before the blow', () => {
    const surprises = steps.flatMap((step) =>
      step.events.flatMap((event) =>
        event.type === 'fight-started' && event.by === 'them' && event.isSurprise ? [{ step, victim: event.between?.[1] ?? step.after.playerId }] : [],
      ),
    );
    expect(surprises.some(({ step, victim }) => victim === step.after.playerId)).toBe(true);
    for (const { step, victim } of surprises) {
      const isPlayer = victim === step.after.playerId;
      const { name, sex } = step.after.contestants[victim] as Contestant;
      const whom = isPlayer ? 'you' : name.given;
      // Whoever has been waiting for an answer to a threat is no surprise, though they strike first.
      const wasThreatened = isPlayer && step.before.encounter?.stage === 'threatened';
      const how = isPlayer ? '(in your sleep|before you see it coming)' : `before ${sex === 'female' ? 'she' : 'he'} sees it coming`;
      const pages = write(step).screens.filter(isEncounter).flatMap((menu) => menu.pages);
      // What the attack cut short comes first, on a page of its own if it takes more than one line.
      for (const page of pages.filter(({ isAttack }) => isAttack)) expect(page).toMatchObject({ screen: 'fight', figure: 'there', damage: 0 });
      const at = pages.findLastIndex(({ isAttack }) => isAttack);
      expect(pages[at]?.lines.map(({ text }) => text).join(' ')).toMatch(new RegExp(`(attacks|opens fire on|shoots at) ${whom}${wasThreatened ? '' : ` ${how}`}!${isPlayer ? '|You wake to .+ (attacking|shooting at) you!' : ''}`));
      expect(pages[at + 1]?.lines.map(({ text }) => text).join(' ')).toMatch(new RegExp(`attacks ${isPlayer ? '' : `${whom} `}with .* misses|(hits|grazes|misses|shoots|shoots at|sprays|into|at|past) ${whom}|and you are hit`));
    }
  });

  it('shows who killed the player, even if it only took one step', () => {
    const deaths = steps.filter(({ after }) => playerOf(after).death?.cause === 'killed');
    expect(deaths.length).toBeGreaterThan(0);
    for (const step of deaths) {
      const by = playerOf(step.after).death?.by as number;
      const about = { contestantId: step.after.playerId, otherId: by };
      const start = { type: 'encounter', how: 'they-attacked', asksForFood: false, ...about } as const;
      const attack = { type: 'fight-started', by: 'them', isSurprise: true, ...about } as const;
      const outOfNowhere = { ...step, before: { ...step.before, encounter: null }, events: [start, attack, ...step.events] };
      for (const one of [step, outOfNowhere]) {
        const pages = write(one).screens.filter(isEncounter).flatMap((menu) => menu.pages);
        expect(pages.at(-1)).toMatchObject({ health: 0, view: { otherId: by } });
      }
    }
  });

  it('opens again where it was', () => {
    const { after } = steps.find(({ after: state }) => state.encounter?.stage === 'fight') as PlayedStep;
    expect(reopen(after).pages).toMatchObject([{ screen: 'fight', figure: 'there' }]);
    expect(isDeciding(reopen(after), after)).toBe(true);
  });

  it('keeps the choice on screen in a long list', () => {
    let menu = reopen(steps.find(({ after }) => isOngoing(after))?.after as GameState);
    for (const choice of [0, 5, 9, 12, 6, 0]) {
      menu = choose(menu, choice);
      expect(choice - menu.first).toBeGreaterThanOrEqual(0);
      expect(choice - menu.first).toBeLessThan(ROWS);
    }
  });
});

describe('what the player can make out', () => {
  const view: EncounterView = {
    stage: 'spotted', otherId: 1, mood: 'normal', sex: 'female', apparentAge: 30, name: null, hasMet: false, condition: null, weapon: null,
    doing: 'walking', attention: 'turned-away', hasAccused: false, accusation: null, warnedOf: [], companions: [], direction: 'north', distance: 2, fight: null, spoils: [],
  };
  const read = (changes: Partial<EncounterView>) => listLooks({ ...view, ...changes }).map(({ text }) => text).join(', ');

  it('says when something cannot be told yet', () => {
    expect(read({})).toBe('Woman, about 30, Back turned, 2 steps away, Hurt? Unclear, Armed? Unclear');
    expect(read({ condition: 'hurt', weapon: 'none' })).toMatch(/Hurt, No weapon seen/);
  });

  it('does not call a body barely standing', () => {
    expect(read({ stage: 'spoils', doing: 'dead', condition: 'barely-standing' })).toBe('Woman, about 30, Dead');
  });
});

describe('blows', () => {
  const base = withoutKillers(createGame(3, { contestants: 2 }));
  const otherId = base.contestants.find(({ id }) => id !== base.playerId)?.id as number;
  const strike = (changes: Partial<Extract<EncounterEvent, { type: 'struck' }>>) => {
    const event = { type: 'struck', contestantId: base.playerId, otherId, by: 'them', weapon: 'pistol', result: 'heavy', damage: 30, isEmpty: false, ...changes } as const;
    const state: GameState = {
      ...base,
      encounter: { other: otherId, stage: 'fight', isWatched: false, cameToTalk: false, asked: [], fight: null },
    };
    const { screens } = writeStep(state, { type: 'attack' }, state, [event], NO_VISITS);
    return (screens[0] as EncounterMenu).pages.flatMap(({ lines }) => lines.map(({ text }) => text)).join(' ');
  };

  it('says who did what, with what, and what came of it', () => {
    expect(strike({ weapon: 'axe' })).toMatch(/^The (man|woman) hits you hard with the axe: 30 health lost\.$/);
    expect(strike({ result: 'missed', damage: 0, isEmpty: true })).toMatch(/pistol.*(misses|wide|Missed)\.? That was (his|her) last shot\.$/);
    expect(strike({ by: 'you', damage: null, weapon: null, result: 'light' })).toBe('You attack with bare hands: a light hit.');
    expect(strike({ by: 'you', damage: null, result: 'solid', isEmpty: true })).toBe('You fire the pistol: a solid hit. That was the last shot!');
    expect(strike({ by: 'you', damage: null, result: 'missed' })).toBe('You swing the empty pistol and miss.');
    expect(strike({ by: 'you', damage: null, weapon: 'automatic', isEmpty: true, isCritical: true })).toBe('You fire the automatic: a critical hit! That was the last shot!');
    expect(strike({ by: 'you', damage: null, weapon: 'knife', isCritical: true })).toBe('Caught unready! You attack with the knife: a critical hit!');
  });
});

describe('being killed', () => {
  const base = withoutKillers(createGame(3, { contestants: 2 }));
  const by = base.contestants.find(({ id }) => id !== base.playerId)?.id as number;
  const { given, family } = (base.contestants[by] as Contestant).name;
  const killed = (isNamed: boolean, weapon: ItemType | null): string => {
    const contestants = base.contestants.map((one) =>
      one.id === base.playerId ? { ...one, health: 0, death: { cause: 'killed', time: 0, by, weapon } as const } : one,
    );
    const acquaintances = [{ id: by, isNamed }];
    return writeEnding({ ...base, contestants, acquaintances, outcome: 'died' })?.text ?? '';
  };

  it('says with what, and by whom only if the player knew', () => {
    expect(killed(true, 'axe')).toBe(`${given} ${family} killed you with an axe.`);
    expect(killed(false, null)).toMatch(/^A (man|woman) of about \d0 killed you with bare hands\. You never learned their name\.$/);
  });
});
