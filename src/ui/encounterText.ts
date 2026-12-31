import {
  clockAt,
  companionsView,
  type Appearance,
  encounterView,
  isShooter,
  warningsView,
  type Action,
  type Contestant,
  type ContestantEvent,
  type ConversationView,
  type EncounterEnd,
  type EncounterEvent,
  type EncounterView,
  type GameState,
  type Impression,
  type Item,
  type ItemType,
  type SiteKind,
  type TalkOutcome,
  type ThreatAnswer,
  type Testimony,
  type WarningView,
} from '../sim/index.ts';
import { describeStandoff } from './fightText.ts';
import { bearing } from './messages.ts';
import { UI } from './style.ts';
import { describeHit, describeMiss, healthAfter, isShot, pick, variantSeed } from './shots.ts';
import { describeThreatening, describeWords, threatLooks, threatOn } from './threatText.ts';
import { countOf, formatTime, itemLabel, itemName, quadrantName } from './text.ts';
import { LARGE_WORDS, perLargeKind } from './largeWords.ts';

/**
 * Words for encounters and fights. Everything about the other person comes from `EncounterView` or
 * from the events, which only hold what the player can know.
 */

export type Tone =
  | 'plain'
  /** Something new to take in at once. */
  | 'alert'
  /** The player was hurt. */
  | 'hurt'
  /** What the player said themselves. */
  | 'own';

export const TONE_COLOURS: Readonly<Record<Tone, string>> = { plain: UI.white, alert: UI.amber, hurt: UI.red, own: UI.blue };

export interface Said {
  text: string;
  tone: Tone;
}

type Looks = Pick<EncounterView, 'sex' | 'apparentAge'>;

/** How to speak of someone. Every form takes a verb in the third person singular. */
export interface Person {
  /** Their name once given, or such as "the man". */
  who: string;
  he: string;
  him: string;
  his: string;
}

const PRONOUNS = {
  female: { who: 'the woman', he: 'she', him: 'her', his: 'her' },
  male: { who: 'the man', he: 'he', him: 'him', his: 'his' },
} as const;
const UNKNOWN: Person = { who: 'the stranger', he: 'the stranger', him: 'them', his: 'their' };

export function personOf(view: Pick<EncounterView, 'sex' | 'name'> | null): Person {
  if (!view) return UNKNOWN;
  const pronouns = PRONOUNS[view.sex];
  return view.name ? { ...pronouns, who: view.name.given } : pronouns;
}

/** Such as "a man of about 30". */
export const describeLooks = ({ sex, apparentAge }: Looks): string =>
  `a ${sex === 'female' ? 'woman' : 'man'} of about ${apparentAge}`;

/** Such as "Kaori Mori" or "a man of about 30 you have met before". */
export function introduce(view: Looks & Pick<EncounterView, 'name' | 'hasMet'>): string {
  if (view.name) return `${view.name.given} ${view.name.family}`;
  return `${describeLooks(view)}${view.hasMet ? ' you have met before' : ''}`;
}

/** The same for above their words, such as "Woman, about 30". */
export const headingFor = ({ name, sex, apparentAge }: Pick<EncounterView, 'name' | 'sex' | 'apparentAge'>): string =>
  name ? `${name.given} ${name.family}` : `${sex === 'female' ? 'Woman' : 'Man'}, about ${apparentAge}`;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Everyone knows them on sight. Empty for anyone else. */
export const markOf = (view: Pick<Appearance, 'isKiller'> | null): string => (view?.isKiller ? 'One of the killers.' : '');

/** How they look at the player, who may be about to threaten them. */
export const IMPRESSIONS: Readonly<Record<Impression, string>> = {
  unimpressed: 'Looks unafraid',
  uneasy: 'Looks uneasy',
  frightened: 'Looks scared',
};

/** The shots in every gun the player carries: how often they can still fire. */
export const shotsLeft = (items: readonly Item[]): number =>
  items.reduce((sum, { type, shots }) => sum + (type === 'pistol' || type === 'automatic' ? (shots ?? 0) : 0), 0);

const DOING: Readonly<Record<EncounterView['doing'], string>> = {
  walking: 'is on the move',
  searching: 'is searching for something',
  resting: 'is resting',
  eating: 'is eating',
  sleeping: 'is asleep',
  'facing-you': 'is looking at you',
  'running-away': 'is running away',
  dead: 'is dead',
};

/** How someone who has not noticed the player is, after their name or "he". */
const UNAWARE: Readonly<Record<NonNullable<EncounterView['attention']>, (his: string) => string>> = {
  'turned-away': (his) => `has ${his} back to you`,
  busy: () => 'is busy, and does not look up',
  asleep: () => 'lies asleep',
};

const SHORT_UNAWARE: Readonly<Record<NonNullable<EncounterView['attention']>, string>> = {
  'turned-away': 'Back turned',
  busy: 'Busy',
  asleep: 'Asleep',
};

/** What someone is still doing about having been startled. Empty if nothing. */
export function describeStartled(view: EncounterView): string {
  if (!view.startled) return '';
  const { he, his } = personOf(view);
  return view.startled === 'backs-off' ? `${capital(he)} is backing away.` : `${capital(his)} weapon is up.`;
}

const CONDITIONS: Readonly<Record<NonNullable<EncounterView['condition']>, string>> = {
  unhurt: 'unhurt',
  hurt: 'hurt',
  'badly-hurt': 'badly hurt',
  'barely-standing': 'close to collapse',
};

/** For a narrow column. */
export const SHORT_CONDITIONS: Readonly<Record<NonNullable<EncounterView['condition']>, string>> = {
  unhurt: 'Unhurt',
  hurt: 'Hurt',
  'badly-hurt': 'Badly hurt',
  'barely-standing': 'Critical',
};

/** Such as "Hurt, no weapon seen". */
export function describeLook(view: EncounterView | null): string {
  if (!view?.condition) return '';
  const weapon = view.weapon === 'none' || view.weapon === null ? 'no weapon seen' : itemLabel(view.weapon).toLowerCase();
  return `${SHORT_CONDITIONS[view.condition]}, ${weapon}`;
}

const withWeapon = (weapon: ItemType | null): string =>
  weapon === null ? 'bare hands' : `the ${itemLabel(weapon).toLowerCase()}`;

const shotsFor = ({ items }: Contestant, weapon: ItemType | null): number =>
  items.reduce((sum, { type, shots }) => sum + (type === weapon ? (shots ?? 0) : 0), 0);

export const countShots = (shots: number): string =>
  shots === 0 ? 'empty' : `${shots} ${shots === 1 ? 'shot' : 'shots'}`;

/** Such as "Gun, 3 shots". */
export const nameWeapon = (weapon: ItemType | null, shots: number | null): string => {
  if (weapon === null) return 'Bare hands';
  return shots === null ? itemLabel(weapon) : `${itemLabel(weapon)}, ${countShots(shots)}`;
};

/** Such as "Gun (3)", for a narrow column. */
export const nameInHand = (weapon: ItemType | null, shots: number | null): string =>
  shots === null ? nameWeapon(weapon, null) : `${nameWeapon(weapon, null)} (${shots})`;

export const nameSpoil = ({ type, shots, rounds }: Item): string =>
  rounds === undefined ? nameWeapon(type, shots ?? null) : `${itemLabel(type)}, ${countOf(rounds, 'round')}`;

// Someone who is after the player

/** Beside someone who has just said what they hold against the player. */
export const AFTER_YOU = 'After you';

/** Whether the person in front of the player was asking about them, as far as the player can tell. */
export function suspicionOf({ warnedOf }: EncounterView, state: GameState): { isSure: boolean; warning: WarningView } | null {
  const warnings = warningsView(state);
  const fits = warnedOf.flatMap(({ id, isSure }) => {
    const warning = warnings.find((one) => one.id === id);
    return warning && !warning.isOver ? [{ isSure, warning }] : [];
  });
  return fits.findLast(({ isSure }) => isSure) ?? fits.at(-1) ?? null;
}

/** Such as "This may be the woman who was asking about you." Empty if nothing they were told fits. */
export function describeSuspicion(view: EncounterView, state: GameState): string {
  const suspicion = suspicionOf(view, state);
  if (!suspicion) return '';
  const { isSure, warning } = suspicion;
  const who = warning.name && !view.name ? `${warning.name}, who` : `the ${view.sex === 'female' ? 'woman' : 'man'} who`;
  return `This ${isSure ? 'is' : 'may be'} ${who} was asking about you.`;
}

/** The same, if the player could not have told before this step. */
export function describeNewSuspicion(view: EncounterView, before: GameState, after: GameState): string {
  const was = encounterView(before);
  const text = describeSuspicion(view, after);
  return was?.otherId === view.otherId && describeSuspicion(was, before) === text ? '' : text;
}

/** Whom the player knows that fits what they are asked, such as "That could be Daniel, who is with you." Never certain. */
export function describeGuess(asked: ConversationView['asksAbout']): string {
  if (!asked || asked.known.length === 0) return '';
  // Whoever is with the player matters most, and then those with a name.
  const rankOf = ({ name, isCompanion }: (typeof asked.known)[number]) => (isCompanion ? 0 : 2) + (name ? 0 : 1);
  const [first, second, ...more] = [...asked.known].sort((a, b) => rankOf(a) - rankOf(b)).map(({ name, isCompanion }) => {
    const who = name?.given ?? `a ${asked.sex === 'female' ? 'woman' : 'man'} you have met`;
    return isCompanion ? `${who}, who is with you` : who;
  });
  const other = more.length > 0 ? 'someone else you know' : second;
  if (!other) return `That could be ${first}.`;
  return other === first ? `That could be ${first}, or another.` : `That could be ${first}, or ${other}.`;
}

/** Who has just spoken up, and whether the player was warned of them. `isUnseen` if the player had no idea they were there. */
export const describeSpeaker = (view: EncounterView, state: GameState, isUnseen = false): Said[] =>
  alert(`It is ${introduce(view)}.`, markOf(view), isUnseen ? `You had not noticed ${personOf(view).him}.` : '', describeSuspicion(view, state));

/** What one step was, for telling about its events. */
export interface Telling {
  action: Action;
  before: GameState;
  after: GameState;
  /** The player was asleep when it happened. */
  wasAsleep: boolean;
  /** The player struck a companion who was asleep. */
  isSleeper?: boolean;
  /** A companion turns on the player. */
  isTurnedOn?: boolean;
  /** They were on the run, and got no further than this room. `isSame` if it is someone they ran from. */
  caught?: { where: string; isSame: boolean };
  /** What happened to the player in the whole step. */
  events?: readonly ContestantEvent[];
  /** A surprise attack on the player begins with a shot from this. */
  opening?: 'gun' | 'crossbow' | null;
}

/** Someone as the player would see them face to face. The sim only has a view of one person at a time. */
export function lookAt(state: GameState, id: number): EncounterView | null {
  const encounter = { other: id, stage: 'face-off', isWatched: true, cameToTalk: false, asked: [], fight: null } as const;
  return encounterView({ ...state, encounter });
}

/** The view that has this person in it. The later one, as it knows more. */
export function viewWith(otherId: number, { before, after }: Pick<Telling, 'before' | 'after'>): EncounterView | null {
  const views = [encounterView(after), encounterView(before), viewOfKiller(after)];
  return views.find((view) => view?.otherId === otherId) ?? null;
}

/**
 * Whoever killed the player, as the player last saw them. The sim drops the encounter when the
 * player dies, so this asks for its view of one with the same person.
 */
export function viewOfKiller(state: GameState): EncounterView | null {
  const { death } = state.contestants[state.playerId] as Contestant;
  if (death?.cause !== 'killed' || death.by === undefined) return null;
  const encounter = { other: death.by, stage: 'fight', isWatched: true, cameToTalk: false, asked: [], fight: null } as const;
  const view = encounterView({ ...state, encounter });
  // By now they may have taken the player's own weapon.
  return view && { ...view, weapon: death.weapon ?? 'none' };
}

const plain = (...sentences: string[]): Said[] => [{ text: sentences.filter(Boolean).join(' '), tone: 'plain' }];
const alert = (...sentences: string[]): Said[] => [{ text: sentences.filter(Boolean).join(' '), tone: 'alert' }];

/** What came of a threat, besides what they said. Empty if what follows shows it. */
function describeAnswer(answer: ThreatAnswer, items: readonly Item[], He: string): string {
  switch (answer) {
    case 'gave-food':
      return `You get ${joinNames(items.map(({ type }) => itemName(type)))}.`;
    case 'gave-weapon':
      return `${He} hands you ${joinNames(items.map(({ type }) => itemName(type)))}.`;
    case 'refused':
      return `${He} refuses.`;
    case 'has-none':
      return `${He} has no food to give.`;
    case 'called-bluff':
      return `${He} does not believe your gun is loaded.`;
    case 'saw-back-down':
      return `You back down. ${He} saw it.`;
    case 'ran':
    case 'attacked':
    case 'attacks-empty':
    case 'leaves-empty':
      return '';
  }
}

const joinNames = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** `runsTo` says where someone on the run is going, such as "into the ward". */
export function describeEncounterEvent(event: EncounterEvent, telling: Telling, runsTo = ''): Said[] {
  const { action, before, after } = telling;
  const view = viewWith(event.otherId, telling);
  const { who, he, him, his } = personOf(view);
  const [Who, He] = [capital(who), capital(he)];
  switch (event.type) {
    case 'encounter':
      return describeStart(event, view, view && event.text === undefined ? describeNewSuspicion(view, before, after) : '');
    case 'watched':
      return plain(`You watch ${him} for a while without being seen.`, view ? describeCloser(view, He) : '').concat(view ? alert(describeNewSuspicion(view, before, after)).filter(({ text }) => text !== '') : []);
    case 'startled':
      return alert(`${Who} ${STARTLED[event.reaction](view?.weapon && view.weapon !== 'none' ? itemName(view.weapon) : 'a weapon')}.`);
    case 'agreed-to-talk':
      return plain(`${Who} is willing to talk.`);
    case 'would-not-talk':
      return plain(event.text === undefined ? `${Who} looks at you, and leaves without a word.` : `${Who}: "${event.text}"`);
    case 'told-name':
      return plain(`"I am ${event.name.given} ${event.name.family}."`);
    case 'told-seen': {
      const { quote, note } = describeTestimony(event.seen, after);
      return plain(`"${quote}"`, note);
    }
    case 'would-not-say':
      return plain(event.question === 'ask-name' ? `${He} will not give you a name.` : `${He} will not tell you anything.`);
    case 'gave-food':
      return plain(`You give ${him} ${itemName(event.food.type)}.`);
    case 'threat-answered': {
      const outcome = describeAnswer(event.answer, event.items, He);
      return [...plain(`${Who}: "${event.text}"`), ...(outcome ? alert(outcome) : [])];
    }
    case 'threatened':
      return [...(event.moment === 'proves' ? alert(`${He} fires a warning shot.`) : []), ...plain(`${Who}: "${event.text}"`)];
    case 'fired-round':
      return alert('You fire a round. The shot is heard far off.');
    case 'gun-clicked':
      return alert(`Click. Your ${itemLabel(event.weapon).toLowerCase()} is empty.`);
    case 'gave-weapon':
      return plain(`You give ${him} ${itemName(event.item.type)}.`);
    case 'got-food':
      return plain(`${He} gives you ${itemName(event.food.type)}.`);
    case 'no-food-given':
      return plain(event.why === 'has-none' ? `${He} has no food either.` : `${He} has food, but will not share it.`);
    case 'fight-started': {
      // The blow is still to come.
      if (event.by === 'you' && action.type === 'chase') return alert(`You catch up with ${him}. The first move is yours.`);
      if (event.by === 'you' && telling.isSleeper) return alert(`${Who} is asleep. You strike.`);
      const { opening } = telling;
      // Whoever has been waiting for an answer is no surprise, though they strike first.
      if (event.by === 'them' && encounterView(before)?.stage === 'threatened') return alert(`${Who} ${opening ? OPENS[opening] : 'attacks you'}!`);
      if (telling.isTurnedOn) {
        if (telling.wasAsleep) return alert(`You wake to ${who} ${opening ? 'shooting at' : 'attacking'} you!`);
        return alert(opening ? `${Who} turns on you and ${OPENS[opening].replace(' on you', '')}!` : `${Who} turns on you!`);
      }
      if (event.by === 'you') return plain(event.isSurprise ? `You attack before ${he} sees you.` : `You attack ${him}.`);
      // Whoever has said why they are here has been introduced, and so has anyone the player was dealing with.
      const isNew = event.text === undefined && encounterView(before)?.otherId !== event.otherId;
      const attacker = view && isNew ? capital(introduce(view)) : Who;
      const mark = isNew ? markOf(view) : '';
      if (!event.isSurprise) return alert(`${attacker} attacks you!`, mark);
      if (telling.caught) {
        const { where, isSame } = telling.caught;
        const attacks = `${opening ? OPENS[opening] : 'attacks you'} before you see it coming!`;
        return alert(`You only get as far as ${where}.`, isSame ? `${Who} catches up with you, and ${attacks}` : `${attacker} ${attacks}`, isSame ? '' : mark);
      }
      const how = telling.wasAsleep ? 'in your sleep!' : 'before you see it coming!';
      return alert(`${attacker} ${opening ? OPENS[opening] : 'attacks you'} ${how}`, mark);
    }
    case 'struck':
      return event.by === 'you' ? describeOwnBlow(event, before, after) : describeTheirBlow(event as Blow & ContestantEvent, who, his, telling);
    case 'changed-weapon': {
      const { by, weapon } = event;
      if (by === 'you') return plain(weapon ? `You take ${withWeapon(weapon)} in hand.` : 'You fight on with bare hands.');
      return plain(weapon ? `${Who} reaches for ${itemName(weapon)}.` : `${Who} fights on with bare hands.`);
    }
    case 'flee-failed':
      return event.by === 'you'
        ? alert(`You try to run, but ${he} cuts you off.`)
        : plain(`${Who} tries to run, but does not get past you.`);
    case 'truce-offered':
      if (event.by === 'you') return plain(event.withFood ? `You offer food and ask ${him} to stop.` : `You ask ${him} to stop.`);
      return alert(`${Who} asks you to stop${event.withFood ? `, and offers you food` : ''}.`);
    case 'truce-refused':
      return plain(`${He} will not stop.`);
    case 'you-killed':
      return alert(`${Who} falls. You have killed ${him}.`);
    case 'talked-round':
      return alert(`Your companion has talked ${him} round. ${He} will stop, if you do.`);
    case 'made-peace':
      return plain(`You and ${who} leave each other alone.`, event.food ? `${He} gives you ${itemName(event.food.type)}.` : '');
    case 'deed':
      return [];
    case 'took':
      return plain(`You take ${itemName(event.item.type)}.`);
    case 'ran-off':
      return [
        ...alert(`${action.type === 'chase' ? He : Who} runs${action.type === 'chase' ? ' on' : ''} ${runsTo || 'from you'}.`),
        ...plain(view && view.companions.length > 0 ? `${He} is not alone.` : '', action.type === 'chase' ? '' : warnOfChase(him)).filter(({ text }) => text !== ''),
      ];
    case 'encounter-over': {
      const wasOffered = action.type === 'accept-truce' && encounterView(before)?.fight?.offer === 'food';
      return plain(describeEnd(event.how, Who, he, after), wasOffered ? `${He} hands you the food.` : '');
    }
  }
}

const STARTLED = {
  'calms-down': () => 'starts, then calms down',
  'backs-off': () => 'starts, and warily backs away from you',
  runs: () => 'starts, and runs',
  'raises-weapon': (weapon: string) => `starts, and raises ${weapon} at you`,
} as const;

/** The player should know what they are getting into: catching someone starts a fight. */
const warnOfChase = (him: string): string => `If you catch ${him}, you attack.`;

function describeStart(
  { how, asksForFood, text, isUnseen }: Pick<Extract<EncounterEvent, { type: 'encounter' }>, 'how' | 'asksForFood' | 'text' | 'isUnseen'>,
  view: EncounterView | null,
  /** Whether they were asking about the player. */
  suspicion = '',
): Said[] {
  const { who, he, him } = personOf(view);
  const [Who, He] = [capital(who), capital(he)];
  // Whoever has spoken up has been introduced on the page before.
  const someone = text !== undefined ? him : view ? introduce(view) : 'someone';
  const where = view?.direction ? ` to the ${view.direction}` : '';
  const company = view && view.companions.length > 0 ? `${He} is not alone.` : '';
  const mark = markOf(view);
  switch (how) {
    case 'you-noticed': {
      const doing = !view ? '' : view.attention ? `${He} ${UNAWARE[view.attention](personOf(view).his)}.` : `${He} ${DOING[view.doing]}.`;
      const unseen = view?.attention === 'asleep' ? '' : 'You have not been seen.';
      return alert(`You see ${someone}${where}.`, mark, doing, company, unseen, suspicion);
    }
    case 'they-threatened':
      return view
        ? alert(describeThreatening(view, personOf(view), text === undefined ? introduce(view) : who, [mark, isUnseen ? `You had not noticed ${him}.` : '', suspicion]))
        : [];
    case 'both-noticed':
      return alert(`You see ${someone}${where}.`, mark, `${He} has seen you too.`, company, suspicion);
    case 'they-approached':
      return alert(`${text !== undefined ? Who : capital(someone)} walks up to you.`, mark, asksForFood ? `${He} asks you for food.` : `${He} seems to want to talk.`, company, suspicion);
    case 'you-approached':
      return [...plain(`You walk up to ${him}. ${He} stops and looks at you.`), ...alert(suspicion).filter((said) => said.text !== '')];
    case 'you-called-out':
      return [...plain(`You speak to ${him}. ${He} turns to you.`), ...alert(suspicion).filter((said) => said.text !== '')];
    case 'they-noticed-you':
      return alert(`${Who} has noticed you!`, mark, suspicion);
    case 'you-caught-up':
    case 'they-attacked':
      // The start of the fight says it.
      return [];
  }
}

/** How a conversation ended. Empty if what follows says it already. */
export function describeOutcome(outcome: TalkOutcome, otherId: number, telling: Telling): Said[] {
  const { who, he } = personOf(viewWith(otherId, telling));
  const [Who, He] = [capital(who), capital(he)];
  switch (outcome) {
    case 'joins': {
      const [had, has] = [telling.before, telling.after].map((state) => companionsView(state).length);
      const joined = (has ?? 0) - (had ?? 0) > 1 ? 'They travel' : `${Who} travels`;
      return alert(`${joined} with you from now on.`, 'Press G to talk on the way.');
    }
    case 'not-yet':
      return plain(`${Who} does not come with you. ${He} may think about it.`);
    case 'refuses':
      return plain(`${Who} does not want to come with you.`);
    case 'parted':
      return plain('You go your separate ways.');
    case 'stays':
      return plain('You go on together.');
    case 'parts':
      return alert(`You and ${who} go separate ways. ${He} is no longer with you.`);
    case 'peace':
      return alert(`${Who} lets you go. It is over between you.`);
    case 'gives-up':
      return alert(`${Who} gives up on it. It is over between you.`);
    case 'leaves':
    case 'attacks':
      return [];
  }
}

/** The encounter that a run starts in, for which there are no events. */
export function describeScene(state: GameState, wasAsleep: boolean, runsTo = ''): Said[] {
  const said = describeStandingScene(state, wasAsleep, runsTo);
  const mark = markOf(encounterView(state));
  return !mark || said.some(({ text }) => text.includes(mark)) ? said : [...said, ...alert(mark)];
}

function describeStandingScene(state: GameState, wasAsleep: boolean, runsTo: string): Said[] {
  const view = encounterView(state);
  if (view?.stage === 'chase') {
    return [...alert(`${capital(introduce(view))} runs from you${runsTo ? `, ${runsTo}` : ''}.`), ...plain(view.companions.length > 0 ? `${capital(personOf(view).he)} is not alone.` : '', warnOfChase(personOf(view).him))];
  }
  if (view?.stage === 'spotted') return describeStart({ how: 'you-noticed', asksForFood: false }, view, describeSuspicion(view, state));
  if (view?.stage === 'face-off') {
    const words = view.accusation ?? view.calledOut?.text;
    return describeStart({ how: 'both-noticed', asksForFood: false, ...(words !== undefined && { text: words }) }, view, words === undefined ? describeSuspicion(view, state) : '');
  }
  if (view?.stage === 'threatened') {
    const demand = threatOn(view);
    const words = demand ? plain(describeWords(personOf(view), demand.text)) : [];
    return [...describeStart({ how: 'they-threatened', asksForFood: false }, view, describeSuspicion(view, state)), ...words];
  }
  if (view?.stage === 'talk') {
    const where = view.direction ? ` to the ${view.direction}` : '';
    const company = view.companions.length > 0 ? ' and is not alone,' : '';
    return alert(`You see ${introduce(view)}${where}. ${capital(personOf(view).he)} has seen you too,${company} and is willing to talk.`);
  }
  if (view?.stage !== 'fight') return plain('What do you do?');
  const standoff = describeStandoff(view, wasAsleep);
  if (standoff.length > 0) return standoff;
  const someone = capital(view.accusation === null ? introduce(view) : personOf(view).who);
  if (!wasAsleep) return alert(`${someone} attacks you!`);
  // Whether the first blow hit is not known here.
  return alert(`${someone} attacked you in your sleep!`, `${capital(personOf(view).he)} made the first move. You are awake now.`);
}

const describeCloser = ({ condition, weapon }: EncounterView, He: string): string =>
  [
    condition && `${He} looks ${CONDITIONS[condition]}.`,
    weapon && (weapon === 'none' ? 'You see no weapon.' : `${He} has ${itemName(weapon)}.`),
  ]
    .filter(Boolean)
    .join(' ');

const HITS_ON_YOU = { light: 'grazes you', solid: 'hits you', heavy: 'hits you hard' } as const;
const HITS = { light: 'a light hit', solid: 'a solid hit', heavy: 'a heavy hit' } as const;
type Blow = Extract<EncounterEvent, { type: 'struck' }>;
export const OPENS = { gun: 'opens fire on you', crossbow: 'shoots at you' } as const;

function describeOwnBlow({ weapon, result, isEmpty, isCritical, hits }: Blow, before: GameState, after: GameState): Said[] {
  const [had, left] = [before, after].map((state) => shotsFor(state.contestants[state.playerId] as Contestant, weapon));
  const isShot = isEmpty || (had ?? 0) > (left ?? 0);
  const isSpent = !isShot && isShooter(weapon);
  const what = isShot
    ? `You fire ${withWeapon(weapon)}`
    : isSpent
      ? `You swing the empty ${itemLabel(weapon).toLowerCase()}`
      : `You attack with ${withWeapon(weapon)}`;
  const last = isEmpty ? 'That was the last shot!' : '';
  if (result === 'missed') return plain(`${what} and miss.`, last);
  const burst = describeBurst(hits);
  if (isCritical) return alert(`${isShot ? '' : 'Caught unready! '}${what}: a critical hit!`, burst, last);
  return plain(`${what}: ${HITS[result]}.`, burst, last);
}

/** Only an automatic fires several bullets at once. Empty for anything else. */
export const describeBurst = (hits: number | undefined): string =>
  hits === undefined || hits === 0 ? '' : `${hits} ${hits === 1 ? 'bullet hits' : 'bullets hit'}.`;

/** A shot reads as one. An empty gun or crossbow used as a club shows itself by that. */
function describeTheirBlow(blow: Blow & ContestantEvent, who: string, his: string, { before, after, events = [blow], opening }: Telling): Said[] {
  const { weapon, result, damage, isEmpty, isCritical, hits } = blow;
  const last = isEmpty ? `That was ${his} last shot.` : '';
  const isFired = isShot(blow, after, events);
  const what = isShooter(weapon) && !isFired ? `the empty ${itemLabel(weapon).toLowerCase()}` : withWeapon(weapon);
  // The opening shot of a surprise attack comes with its bang.
  const seed = opening ? 0 : variantSeed(before, after, blow.otherId);
  const shot = { weapon, who, whom: 'you', hits, seed };
  const Who = capital(who);
  /** One blow from someone who has what they wanted, and goes. */
  const isParting = events.some((event) => event.type === 'threatened' && event.moment === 'takes-and-hurts');
  if (result === 'missed') {
    if (isFired) return alert(describeMiss(shot), last);
    if (isParting) return plain(`${Who} strikes at you on the way out, and misses.`);
    return plain(pick([`${Who} attacks with ${what} and misses.`, `${Who} comes at you with ${what} and misses.`], seed), last);
  }
  const cost = `${damage ?? 0} health lost.`;
  const critical = isCritical ? (isFired ? 'A critical hit!' : 'A critical blow!') : '';
  const health = healthAfter(blow, after, events);
  const text = isFired
    ? [`${describeHit(shot)}: ${cost}`, describeBurst(hits), critical, health > 0 ? `You have ${health} health left.` : '', last]
    : [critical, `${Who} ${HITS_ON_YOU[result]} with ${what}: ${cost}`, last];
  // Not "the empty pistol": nothing about a threat says whether their gun was loaded.
  if (isParting) text.splice(0, text.length, critical, isFired ? `A parting shot. ${describeHit(shot)}: ${cost}` : `Before leaving, ${who} ${HITS_ON_YOU[result]} with ${withWeapon(weapon)}: ${cost}`);
  return [{ text: text.filter(Boolean).join(' '), tone: 'hurt' }];
}

function describeEnd(how: EncounterEnd, Who: string, he: string, after: GameState): string {
  const him = he === 'she' ? 'her' : he === 'he' ? 'him' : 'them';
  switch (how) {
    case 'hidden':
      return 'You keep out of sight. Nobody finds you.';
    case 'slipped-away':
      return 'You slip away without being seen.';
    case 'sneaked-past':
      return `You get past ${him} without being seen.`;
    case 'left':
      return 'You turn and go.';
    case 'lost-sight':
      return `${Who} has moved on. You have lost sight of ${him}.`;
    case 'they-left':
      return `${Who} turns and goes.`;
    case 'parted':
      return 'You go your separate ways.';
    case 'fled':
      return `You get away. You have ${after.contestants[after.playerId]?.health ?? 0} health left.`;
    case 'they-fled':
      return `${Who} breaks off and runs. The fight is over.`;
    case 'let-go':
      return `You let ${him} go.`;
    case 'lost-them':
      return `There is nobody here. You have lost ${him}.`;
    case 'they-got-out':
      return `${capital(he)} is out of the building. You are too late.`;
    case 'truce':
      return 'You both stop. The fight is over.';
    case 'broke-off':
      return 'Neither of you can go on. The fight is over.';
    case 'killed':
      return 'There is nothing more to do here.';
    case 'they-died':
      return `${Who} is dead.`;
  }
}

const HIDDEN: Readonly<Record<SiteKind, string>> = {
  cache: 'a hidden cache',
  food: 'a food supply',
  lot: 'a building',
  base: 'the base',
  ...perLargeKind((kind) => LARGE_WORDS[kind].the),
};

/** What they say, and what comes of it. */
export function describeTestimony(seen: Testimony, state: GameState): { quote: string; note: string } {
  const only = (quote: string) => ({ quote, note: '' });
  const here = (state.contestants[state.playerId] as Contestant).position;
  switch (seen.kind) {
    case 'attacker': {
      const { he, him } = PRONOUNS[seen.sex];
      const { day } = clockAt(seen.time);
      const deed = seen.hasKilled ? `On day ${day} I saw ${him} kill.` : `${capital(he)} attacked on day ${day}.`;
      const who = seen.isKiller ? `one of the killers, ${describeLooks(seen)}` : describeLooks(seen);
      return only(`Watch out for ${who}. ${deed}`);
    }
    case 'person': {
      const when = `day ${clockAt(seen.time).day} at ${formatTime(seen.time)}`;
      const who = seen.isKiller ? `one of the killers, ${describeLooks(seen)},` : describeLooks(seen);
      return only(`I saw ${who} in ${quadrantName(seen.position)}, ${when}.`);
    }
    case 'hunter':
      return only([
        `${seen.name ? `${seen.name}, ${describeLooks(seen)},` : capital(describeLooks(seen))} was asking about you in ${quadrantName(seen.position)}, day ${clockAt(seen.time).day} at ${formatTime(seen.time)}.`,
        describeStateThen(seen),
      ].filter(Boolean).join(' '));
    case 'searched-building':
      return only(`I have been through the building ${place(here, seen.position)}.`);
    case 'hidden-place':
      return { quote: `There is ${HIDDEN[seen.siteKind]} ${place(here, seen.position)}.`, note: 'It is on your map now.' };
    case 'nothing':
      return only('I have seen nothing worth telling.');
  }
}

/** What someone was like when others saw them, such as "He was badly hurt, and had an axe." Empty if nobody said. */
export function describeStateThen({ sex, condition, weapon }: Pick<WarningView, 'sex' | 'condition' | 'weapon'>): string {
  const parts = [condition && `was ${CONDITIONS[condition]}`, weapon && `had ${itemName(weapon)}`].filter(Boolean);
  return parts.length === 0 ? '' : `${capital(PRONOUNS[sex].he)} ${parts.join(', and ')}.`;
}

const place = (from: { x: number; y: number }, to: { x: number; y: number }): string =>
  `in ${quadrantName(to)}, ${bearing(from, to)}`;

export interface Look {
  text: string;
  /** They cannot tell. */
  isDim: boolean;
  /** About what this person wants from the player. */
  isAlert?: boolean;
}

/** What the player can make out, one short line each. */
export function listLooks(view: EncounterView, suspicion: ReturnType<typeof suspicionOf> = null): Look[] {
  const { stage, name, sex, apparentAge, hasMet, doing, condition, weapon, companions, distance, direction, body } = view;
  const clear = (text: string) => ({ text, isDim: false });
  const unclear = (text: string) => ({ text, isDim: true });
  const threat = threatOf(view, suspicion);
  const lines: Look[] = [
    ...(name ? [clear(name.given), clear(name.family)] : []),
    clear(`${sex === 'female' ? 'Woman' : 'Man'}, about ${apparentAge}`),
    ...(hasMet && !name ? [clear('Met before')] : []),
    ...(view.isKiller ? [{ text: 'Killer', isDim: false, isAlert: true }] : []),
    // Someone far off with a name has the longest list already, and the text says it too.
    ...(threat && stage !== 'spoils' && (stage !== 'spotted' || !name) ? [{ text: threat, isDim: false, isAlert: true }] : []),
  ];
  // How hurt they are means nothing any more.
  if (stage === 'spoils') {
    const more = body?.left ? [clear(`${body.left} more ${body.left === 1 ? 'body' : 'bodies'}`)] : [];
    return [...lines, clear('Dead'), ...(body?.isCompanion ? [clear('Your companion')] : []), ...more];
  }
  if (view.startled) lines.push({ text: view.startled === 'backs-off' ? 'Backing away' : 'Weapon raised', isDim: false, isAlert: true });
  if (stage === 'spotted') {
    lines.push(clear(view.attention ? SHORT_UNAWARE[view.attention] : SHORT_DOING[doing]));
    if (direction) lines.push(clear(`${distance} ${distance === 1 ? 'step' : 'steps'} away`));
  }
  lines.push(condition ? clear(capital(CONDITIONS[condition])) : unclear('Hurt? Unclear'));
  if (weapon === null) lines.push(unclear('Armed? Unclear'));
  else lines.push(clear(weapon === 'none' ? 'No weapon seen' : itemLabel(weapon)));
  const demanded = threatOn(view);
  if (demanded) lines.push(...threatLooks(demanded).map((text) => ({ text, isDim: false, isAlert: true })));
  // While they threaten the player, a close look says more.
  else if (view.impression) lines.push({ text: IMPRESSIONS[view.impression], isDim: false, isAlert: view.impression !== 'unimpressed' });
  if (companions.length > 0) lines.push(clear(companions.length === 1 ? '1 person along' : `${companions.length} people along`));
  return lines;
}

/** What sets someone apart who is looking for the player, as far as they have said so or others have. */
function threatOf({ accusation }: EncounterView, suspicion: ReturnType<typeof suspicionOf>): string | null {
  if (accusation !== null) return AFTER_YOU;
  if (!suspicion) return null;
  return suspicion.isSure ? 'Asked for you' : 'Asked for you?';
}

export const SHORT_DOING: Readonly<Record<EncounterView['doing'], string>> = {
  walking: 'Walking',
  searching: 'Searching',
  resting: 'Resting',
  eating: 'Eating',
  sleeping: 'Asleep',
  'facing-you': 'Facing you',
  'running-away': 'Running',
  dead: 'Dead',
};
