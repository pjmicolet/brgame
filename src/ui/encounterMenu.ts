import {
  actionCost,
  conversationView,
  encounterChoices,
  encounterView,
  isAlive,
  type Action,
  type Contestant,
  type ContestantEvent,
  type EncounterAction,
  type EncounterEvent,
  type EncounterView,
  type GameEvent,
  type GameState,
  type Item,
  type SayAction,
} from '../sim/index.ts';
import { describeEncounterEvent, describeOutcome, describeScene, describeTestimony, nameSpoil, nameWeapon, viewWith, type Said, type Telling, type Tone } from './encounterText.ts';
import { textWidth, wrapText } from './glyphs.ts';
import { describeEvent, describeNeeds, playerEvents } from './messages.ts';
import { describeSighting } from './sighting.ts';
import { formatDuration } from './text.ts';
import { TEXT_LINES, TEXT_WIDTH } from './style.ts';
import { fitsWithChoices } from './talkLayout.ts';
import type { Visits } from './visits.ts';

/** What happened in an encounter, a page at a time, and then what the player can do about it. */

export interface EncounterPage {
  /** Fights and conversations have screens of their own. */
  screen: 'sight' | 'talk' | 'fight';
  /** What they say. Null unless this is a conversation. */
  speech: Speech | null;
  /** Null while there is nobody to see yet. */
  view: EncounterView | null;
  figure: 'there' | 'body' | 'gone';
  /** Says so in large letters. */
  isAttack: boolean;
  lines: readonly { text: string; tone: Tone }[];
  /** The player's health once they have read this page. */
  health: number;
  /** How much of it this page took. */
  damage: number;
}

export interface Speech {
  says: string;
  /** How they are taking it. Null once it is over. */
  hint: string | null;
}

export interface EncounterMenu {
  type: 'encounter';
  pages: readonly EncounterPage[];
  page: number;
  /** Index into `entriesOf`. Only means something on the last page, and only if there are any. */
  choice: number;
  /** The first entry that shows, for a list too long for the screen. */
  first: number;
  /** Choosing between weapons. */
  isArming: boolean;
}

/** Lines of text that fit under the picture. */
export const PAGE_LINES = TEXT_LINES;
/** Width of a notice in a box of its own. */
const NEWS_WIDTH = 190;
/** The panels on both sides of whoever is there. */
export const LOOKS_WIDTH = 82;
export const CHOICES_WIDTH = 94;
/** Rows of the list of choices that show at once. */
export const ROWS = 8;

export const isDeciding = ({ pages, page }: EncounterMenu, state: GameState): boolean =>
  page >= pages.length - 1 && isOngoing(state);

const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

/** Whether the player has to do something about someone before anything else. */
export const isOngoing = (state: GameState): boolean =>
  encounterView(state) !== null && state.outcome === null && isAlive(playerIn(state));

/** Point at another entry, keeping it on screen. */
export function choose(menu: EncounterMenu, choice: number): EncounterMenu {
  const first = Math.max(choice - ROWS + 1, Math.min(choice, menu.first));
  return { ...menu, choice, first };
}

// Choices

export interface Entry {
  label: string;
  /** How long it takes. Empty if no time worth counting. */
  cost: string;
  /** What it does. The other two open and close the list of weapons. */
  use: EncounterAction | SayAction | 'arm' | 'back';
}

type Weapon = Extract<EncounterAction, { type: 'use-weapon' }>;

/** Everything the sim offers, with a label. Weapons have a list of their own. */
export function entriesOf(state: GameState, isArming: boolean): Entry[] {
  const view = encounterView(state);
  if (!view || !isOngoing(state)) return [];
  const player = playerIn(state);
  const talk = conversationView(state);
  const lines = (talk?.lines ?? []).map(({ id, text }): Entry => ({ label: text, cost: '', use: { type: 'say', line: id } }));
  const choices = encounterChoices(state).filter((choice) => !isCovered(choice, talk, view));
  const entry = (action: EncounterAction): Entry => {
    const cost = actionCost(player, action);
    return { label: labelOf(action, view, player, talk?.isCompanion ?? false), cost: cost > 0 ? formatDuration(cost) : '', use: action };
  };
  const weapons = choices.filter((choice): choice is Weapon => choice.type === 'use-weapon');
  if (isArming && weapons.length > 0) return [...weapons.map(entry), { label: 'Back', cost: '', use: 'back' }];
  if (weapons.length === 0) return [...lines, ...choices.map(entry)];
  const first = choices.indexOf(weapons[0] as Weapon);
  return choices.flatMap((choice, i): Entry[] => {
    if (i === first) return [{ label: 'Change weapon', cost: '', use: 'arm' }];
    return choice.type === 'use-weapon' ? [] : [entry(choice)];
  });
}

/** Lines that do the same as a choice. */
const LINES_FOR_FOOD = ['share-food', 'feed-companion'];

/** Whether there is a line for this, so that it is not on offer twice. Companions have no lines for questions. */
function isCovered({ type }: EncounterAction, talk: ReturnType<typeof conversationView>, { name }: EncounterView): boolean {
  if (!talk) return false;
  if (type === 'ask-name') return !talk.isCompanion || name !== null;
  if (type === 'ask-seen') return !talk.isCompanion;
  return type === 'give-food' && talk.lines.some(({ id }) => LINES_FOR_FOOD.includes(id));
}

function labelOf(action: EncounterAction, view: EncounterView, { items }: Contestant, isCompanion: boolean): string {
  const inFight = view.stage === 'fight';
  switch (action.type) {
    case 'watch':
      return 'Watch';
    case 'hide':
      return 'Hide';
    case 'slip-away':
      return 'Slip away';
    case 'approach':
      return 'Walk up';
    case 'attack':
      return 'Attack';
    case 'talk':
      return inFight ? 'Ask to stop' : 'Talk';
    case 'flee':
      return inFight ? 'Run' : 'Leave';
    case 'use-weapon': {
      const { weapon } = action;
      const same = items.filter(({ type }) => type === weapon);
      const shots = same.some((item) => item.shots !== undefined) ? Math.max(...same.map((item) => item.shots ?? 0)) : null;
      return nameWeapon(weapon, shots);
    }
    case 'accept-truce':
      return view.fight?.offer === 'food' ? 'Accept food' : 'Agree to stop';
    case 'take':
      return nameSpoil(view.spoils[action.item] as Item);
    case 'ask-name':
      return 'Ask name';
    case 'ask-seen':
      return 'Ask for news';
    case 'ask-food':
      return 'Ask for food';
    case 'give-food':
      return inFight ? 'Offer food' : 'Give food';
    case 'protect':
      return 'Protect';
    case 'hold-back':
      return 'Stand back';
    case 'walk-away':
      // Turning away from a companion is not the end of anything.
      return view.stage === 'spoils' ? 'Leave body' : isCompanion ? 'Go on' : 'Say goodbye';
  }
}

// Pages

type Draft = { -readonly [K in keyof EncounterPage]: EncounterPage[K] } & {
  lines: { text: string; tone: Tone }[];
  /** The encounter on it is over, so another one needs a new page. */
  isOver: boolean;
};

/** Writes the pages for one step, event by event. */
class PageWriter {
  private readonly telling: Telling;
  private pages: Draft[] = [];
  /** What the next page starts from. */
  private scene: Omit<Draft, 'lines' | 'health' | 'damage'>;
  /** The player said one of the lines, so the answer is in the reply. */
  private hasSaid = false;
  private isTalkOver = false;
  private hasNews = false;

  constructor(telling: Telling) {
    this.telling = telling;
    const view = encounterView(telling.before);
    this.scene = {
      screen: screenFor(view),
      speech: this.speechNow(conversationView(telling.before)?.says),
      view,
      figure: view?.stage === 'spoils' ? 'body' : 'there',
      isAttack: false,
      isOver: false,
    };
  }

  /** Their words, and how they are taking it by now. */
  private speechNow(says: string | undefined): Speech | null {
    return says === undefined ? null : { says, hint: conversationView(this.telling.after)?.hint ?? null };
  }

  private get page(): Draft | undefined {
    return this.pages.at(-1);
  }

  private startPage(): Draft {
    const page: Draft = { ...this.scene, lines: [], health: 0, damage: 0 };
    this.pages.push(page);
    return page;
  }

  /** Change what is in the picture, on this page if nothing is lost by that. */
  private set(changes: Partial<PageWriter['scene']>, isSamePage: boolean): void {
    this.scene = { ...this.scene, ...changes };
    if (!this.page) return;
    if (isSamePage) Object.assign(this.page, this.scene);
    else this.startPage();
  }

  add(event: ContestantEvent, said: readonly Said[]): void {
    this.arrange(event);
    // Their words are worth a page, even with nothing else to tell.
    if (this.scene.screen === 'talk' && !this.page) this.startPage();
    for (const one of this.scene.screen === 'talk' ? this.inTalk(event, said) : said) this.write(one);
    if (event.type === 'struck' && event.damage && this.page) this.page.damage += event.damage;
    if (event.type === 'you-killed') this.set({ figure: 'body' }, true);
    if (event.type === 'encounter-over') this.finish(event);
    // The first blow gets a page of its own, so that what is going on sinks in first.
    if (event.type === 'fight-started' && event.by === 'them') this.scene = { ...this.scene, isAttack: false };
  }

  /** What to say about something that happened in a conversation, apart from their words. */
  private inTalk(event: ContestantEvent, said: readonly Said[]): readonly Said[] {
    const quote = (says: string) => this.set({ speech: this.speechNow(says) }, true);
    switch (event.type) {
      case 'agreed-to-talk':
        return conversationView(this.telling.after)?.isCompanion ? [] : said;
      case 'told-name':
        if (!this.hasSaid) quote(`I am ${event.name.given} ${event.name.family}.`);
        return [];
      case 'told-seen': {
        const told = describeTestimony(event.seen, this.telling.after);
        if (!this.hasSaid) quote(told.quote);
        return told.note ? [{ text: told.note, tone: 'plain' }] : [];
      }
      case 'would-not-say':
        return this.hasSaid ? [] : said;
      case 'encounter-over': {
        if (event.how !== 'parted') return said;
        if (this.isTalkOver) return [];
        const isTogether = conversationView(this.telling.before)?.isCompanion;
        return isTogether ? describeOutcome('stays', event.otherId, this.telling) : said;
      }
      default:
        return said;
    }
  }

  /** Have the right people in the picture before saying anything. */
  private arrange(event: ContestantEvent): void {
    // Whatever came just before someone turned up belongs with that.
    const canJoin = this.scene.view === null && !this.scene.isOver;
    if (event.type === 'interrupted' && !canJoin) {
      this.set({ screen: 'sight', speech: null, view: null, figure: 'there', isOver: false }, false);
    } else if (event.type === 'encounter') {
      const view = viewWith(event.otherId, this.telling);
      const isSame = !this.scene.isOver && this.scene.view?.otherId === event.otherId;
      // The pictures of an attack come with the start of the fight.
      if (event.how === 'they-attacked') this.scene = { ...this.scene, view, figure: 'there', isOver: false };
      else this.set({ screen: 'sight', speech: null, view, figure: 'there', isOver: false }, canJoin || isSame);
    } else if (event.type === 'agreed-to-talk') {
      const speech = this.speechNow(conversationView(this.telling.after)?.says);
      if (speech) this.set({ screen: 'talk', speech, view: viewWith(event.otherId, this.telling), figure: 'there', isOver: false }, false);
    } else if (event.type === 'said') {
      this.hasSaid = true;
      this.set({ speech: this.speechNow(event.reply), view: viewWith(event.otherId, this.telling) }, true);
    } else if (event.type === 'talk-over') {
      this.isTalkOver = true;
    } else if (event.type === 'fight-started') {
      const isAttack = event.by === 'them';
      const isFresh = this.page === undefined || this.page.view === null;
      this.set({ screen: 'fight', speech: null, isAttack, view: viewWith(event.otherId, this.telling) }, isFresh);
    } else if (event.type === 'struck' && this.page?.isAttack) {
      this.startPage();
    }
  }

  private finish({ how }: Extract<EncounterEvent, { type: 'encounter-over' }>): void {
    // Their last words stay up, with them beside it.
    const isTalk = this.scene.screen === 'talk';
    const isGone = !isTalk && how !== 'parted' && how !== 'truce' && how !== 'broke-off' && how !== 'killed' && how !== 'they-died';
    this.set({ isOver: true, ...(isGone ? { figure: 'gone' } : how === 'they-died' ? { figure: 'body' } : {}) }, true);
  }

  private write({ text, tone }: Said): void {
    let page = this.page ?? this.startPage();
    const last = page.lines.at(-1);
    // Short sentences of a kind share a line.
    if (last?.tone === tone && textWidth(`${last.text} ${text}`) <= TEXT_WIDTH) {
      last.text = `${last.text} ${text}`;
      return;
    }
    // What someone interrupts and who it is make one piece of news.
    if (tone === 'alert' && page.lines.every((line) => line.tone === 'alert')) {
      const joined = wrapText([...page.lines.map((line) => line.text), text].join(' '), TEXT_WIDTH);
      if (joined.length <= PAGE_LINES) {
        page.lines = joined.map((line) => ({ text: line, tone }));
        return;
      }
    }
    const lines = wrapText(text, TEXT_WIDTH);
    if (page.lines.length > 0 && page.lines.length + lines.length > PAGE_LINES) page = this.startPage();
    for (const line of lines) {
      if (page.lines.length === PAGE_LINES) page = this.startPage();
      page.lines.push({ text: line, tone });
    }
  }

  /** Apart from the rest, as "the woman" could be the one in the picture as well. */
  addNews(text: string): void {
    if (!this.hasNews && this.page) this.startPage();
    this.hasNews = true;
    this.write({ text: `Your companion: ${text}`, tone: 'alert' });
  }

  /** Hand over the pages so far. */
  take(): Draft[] {
    const pages = this.pages.filter(({ lines, speech }) => lines.length > 0 || speech !== null);
    this.pages = [];
    return pages;
  }
}

/** What the player was in the middle of, when someone got in the way. */
const INTERRUPTED: Readonly<Partial<Record<Action['type'], string>>> = {
  sleep: 'Something wakes you.',
  rest: 'Your rest is cut short.',
  inspect: 'You stop searching.',
  scan: 'You stop looking around.',
  eat: 'You stop eating.',
  enter: 'You stop on your way in.',
  go: 'You stop at the door.',
  leave: 'You stop on your way out.',
  hide: 'Your hiding place is no good any more.',
  'slip-away': 'You do not get far.',
  flee: 'You do not get far.',
};

function describeInterruption({ action, healed }: Extract<ContestantEvent, { type: 'interrupted' }>): Said[] {
  const text = INTERRUPTED[action] ?? 'You stop where you are.';
  return [{ text: healed > 0 ? `${text} You got ${healed} health back.` : text, tone: 'alert' }];
}

const ENCOUNTER_EVENTS: Readonly<Record<EncounterEvent['type'], true>> = {
  encounter: true,
  watched: true,
  'agreed-to-talk': true,
  'would-not-talk': true,
  'told-name': true,
  'told-seen': true,
  'would-not-say': true,
  'gave-food': true,
  'got-food': true,
  'no-food-given': true,
  'fight-started': true,
  struck: true,
  'changed-weapon': true,
  'flee-failed': true,
  'truce-offered': true,
  'truce-refused': true,
  'you-killed': true,
  deed: true,
  took: true,
  'encounter-over': true,
};
const isEncounterEvent = (event: ContestantEvent): event is Extract<ContestantEvent, EncounterEvent> =>
  Object.hasOwn(ENCOUNTER_EVENTS, event.type);

/** Screens that a step leads to, apart from the end of the run. */
export type StepScreen =
  | EncounterMenu
  /** Nobody to deal with: only a notice. */
  | { type: 'sighting'; lines: readonly string[] }
  /** Something about a companion or a goal, which should not be missed while walking on. */
  | { type: 'news'; title: string; lines: readonly string[] }
  /** Placeholders, as these need more than the events. */
  | { type: 'dawn'; event: Extract<GameEvent, { type: 'dawn' }> }
  | { type: 'scanned'; event: Extract<ContestantEvent, { type: 'scanned' }> };

export interface Written {
  screens: StepScreen[];
  /** What is left to say once those are closed. Null if everything is for `describeStep`. */
  message: string | null;
}

/** Everything a step has to show, in the order it happened. */
export function writeStep(
  before: GameState,
  action: Action,
  after: GameState,
  events: readonly GameEvent[],
  visits: Visits,
): Written {
  const own = playerEvents(after, events);
  const telling: Telling = { action, before, after, wasAsleep: own.some((event) => event.type === 'interrupted' && event.action === 'sleep') };
  const met = new Set(own.flatMap((event) => (event.type === 'encounter' ? [event.otherId] : [])));
  const hasEncounter = encounterView(before) !== null || encounterView(after) !== null || own.some(isEncounterEvent);
  const writer = new PageWriter(telling);

  const written: { screens: StepScreen[]; pages: Draft[] } = { screens: [], pages: [] };
  const flush = () => {
    const pages = writer.take();
    if (pages.length > 0) written.screens.push(menuOf(pages));
    written.pages.push(...pages);
  };
  const looked: string[] = [];
  for (const event of events) {
    if (event.type === 'dawn') {
      flush();
      written.screens.push({ type: 'dawn', event });
      continue;
    }
    if (!('contestantId' in event) || event.contestantId !== after.playerId) continue;
    if (isEncounterEvent(event)) {
      writer.add(event, describeEncounterEvent(event, telling));
    } else if (event.type === 'said') {
      writer.add(event, wrapText(`You: ${event.text}`, TEXT_WIDTH).map((text) => ({ text, tone: 'own' })));
    } else if (event.type === 'talk-over') {
      writer.add(event, describeOutcome(event.outcome, event.otherId, telling));
    } else if (event.type === 'companion') {
      if (hasEncounter) writer.addNews(event.text);
      else written.screens.push({ type: 'news', title: 'Your companion', lines: wrapText(event.text, NEWS_WIDTH) });
    } else if (event.type === 'goal') {
      const text = event.what === 'taken' ? `${event.text} Press J to read it again.` : event.text;
      if (hasEncounter) writer.add(event, [{ text, tone: 'alert' }]);
      else written.screens.push({ type: 'news', title: 'Your goals', lines: wrapText(text, NEWS_WIDTH) });
    } else if (event.type === 'interrupted') {
      writer.add(event, describeInterruption(event));
    } else if (event.type === 'contact') {
      if (met.has(event.otherId) || !isAlive(playerIn(after))) continue;
      const lines = describeSighting(after, event, hasEncounter);
      if (hasEncounter) writer.add(event, [{ text: lines.join(' '), tone: 'alert' }]);
      else written.screens.push({ type: 'sighting', lines });
    } else if (event.type === 'scanned') {
      flush();
      looked.push(describeEvent(event, before, after, visits));
      written.screens.push({ type: 'scanned', event });
    } else if (hasEncounter) {
      const text = describeEvent(event, before, after, visits);
      if (text) writer.add(event, [{ text, tone: event.type === 'died' ? 'hurt' : 'plain' }]);
    }
  }
  flush();
  if (!hasEncounter) return { screens: written.screens, message: null };

  setHealth(written.pages, before, after, own);
  const last = written.screens.at(-1);
  const isShown = last?.type === 'encounter' && last.pages.at(-1)?.view?.otherId === encounterView(after)?.otherId;
  if (isOngoing(after) && !isShown) written.screens.push(reopen(after));
  // On the page with the choices, everything is as it is now.
  const deciding = written.screens.at(-1);
  if (isOngoing(after) && deciding?.type === 'encounter') {
    const page = deciding.pages.at(-1) as Draft;
    page.view = encounterView(after);
    written.screens[written.screens.length - 1] = withRoomForChoices(deciding, after);
  }
  return { screens: written.screens, message: [...looked, describeNeeds(before, after, events)].filter(Boolean).join(' ') };
}

/** A conversation has its choices where the news is, so these may have to wait for the next page. */
function withRoomForChoices(menu: EncounterMenu, state: GameState): EncounterMenu {
  const last = menu.pages.at(-1) as EncounterPage;
  if (last.screen !== 'talk' || last.lines.length === 0 || fitsWithChoices(last, entriesOf(state, false))) return menu;
  return { ...menu, pages: [...menu.pages, { ...last, lines: [], damage: 0 }] };
}

const screenFor = (view: EncounterView | null): EncounterPage['screen'] =>
  view?.stage === 'fight' || view?.stage === 'spoils' ? 'fight' : view?.stage === 'talk' ? 'talk' : 'sight';

const menuOf = (pages: readonly EncounterPage[]): EncounterMenu => ({
  type: 'encounter',
  pages,
  page: 0,
  choice: 0,
  first: 0,
  isArming: false,
});

/** The encounter as it stands, with nothing new to tell. */
export function reopen(state: GameState): EncounterMenu {
  const view = encounterView(state);
  const talk = conversationView(state);
  const page: EncounterPage = {
    screen: screenFor(view),
    speech: talk && { says: talk.says, hint: talk.hint },
    view,
    figure: view?.stage === 'spoils' ? 'body' : 'there',
    isAttack: false,
    lines: talk ? [] : [{ text: 'What do you do?', tone: 'plain' }],
    health: playerIn(state).health,
    damage: 0,
  };
  return menuOf([page]);
}

/** The encounter that a run starts in. Null if it starts without one. */
export function openScene(state: GameState, wasAsleep: boolean): EncounterMenu | null {
  if (!isOngoing(state)) return null;
  const menu = reopen(state);
  const page = menu.pages[0] as EncounterPage;
  const said = describeScene(state, wasAsleep);
  const lines = said.flatMap(({ text, tone }) => wrapText(text, TEXT_WIDTH).map((line) => ({ text: line, tone })));
  const pages: EncounterPage[] = [];
  for (let i = 0; i < lines.length; i += PAGE_LINES) {
    pages.push({ ...page, isAttack: page.view?.stage === 'fight', lines: lines.slice(i, i + PAGE_LINES) });
  }
  return withRoomForChoices({ ...menu, pages }, state);
}

/** Work back from how the player is now, so that each page shows what it cost them. */
function setHealth(pages: Draft[], before: GameState, after: GameState, events: readonly ContestantEvent[]): void {
  const healed = events.reduce((sum, event) => sum + (event.type === 'interrupted' ? event.healed : 0), 0);
  const most = Math.min(playerIn(after).maxHealth, playerIn(before).health + healed);
  let { health } = playerIn(after);
  for (const page of [...pages].reverse()) {
    page.health = health;
    health = Math.max(health, Math.min(most, health + page.damage));
  }
}
