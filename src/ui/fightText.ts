import {
  companionsView,
  encounterView,
  isAlive,
  isShooter,
  type Contestant,
  type ContestantEvent,
  type EncounterView,
  type FighterView,
  type GameState,
  type ItemType,
} from '../sim/index.ts';
import { AFTER_YOU, countShots, describeBurst, OPENS, introduce, lookAt, personOf, type Person, type Said, type Telling, type Tone } from './encounterText.ts';
import { describeHit, describeMiss, isShot, variantSeed } from './shots.ts';
import { itemLabel, itemName } from './text.ts';

/** Words for fights with companions on either side: who did what to whom, one short line each. */

export type Fighters = readonly FighterView[];
type FightStart = Extract<ContestantEvent, { type: 'fight-started' }>;

export const foesIn = (fighters: Fighters): Fighters => fighters.filter(({ side }) => side === 'theirs');
export const isOut = ({ doing }: FighterView): boolean => doing === 'dead' || doing === 'fled';

/** Everyone in the fight, or null if there is none or it is between two people. */
export function fightersIn(view: EncounterView | null): Fighters | null {
  const people = view?.fight?.people ?? [];
  return people.length > 2 ? inOrder(people) : null;
}

/** The player's companions as the group table has them, and the others from left to right. */
const inOrder = (people: Fighters): Fighters => [
  ...people.filter(({ isYou }) => isYou),
  ...people.filter(({ isYou, side }) => !isYou && side === 'yours').sort((a, b) => a.id - b.id),
  ...people.filter(({ side }) => side === 'theirs'),
];

/**
 * Everyone in a fight that starts in this step, as they were before it. A fight that is over by the end of
 * the step is in neither state, so then the events say who was there.
 */
export function gatherFighters(start: FightStart, { before, after }: Telling, events: readonly ContestantEvent[]): Fighters | null {
  if (!start.between) return null;
  const { playerId } = after;
  const now = fightersIn(encounterView(after));
  if (now && start.between.every((id) => now.some((one) => one.id === id))) {
    return now.map((one) => (one.isYou ? { ...one, doing: 'ready' } : { ...one, ...looksOf(before, one.id), doing: 'ready', about: null }));
  }
  const companions = companionsView(before).map(({ id }) => id);
  const told = events.flatMap((event): number[] => {
    if (event.type === 'struck' && event.by === 'them') return [event.otherId];
    if (event.type !== 'deed') return [];
    return 'target' in event ? [event.by, event.target] : [event.by];
  });
  const ids = [...new Set([playerId, ...start.between, start.otherId, ...told])];
  const people = ids.flatMap((id): FighterView[] => {
    const view = lookAt(after, id);
    if (!view) return [];
    const isYou = id === playerId;
    const side = isYou || companions.includes(id) ? 'yours' : 'theirs';
    const { sex, apparentAge, name } = view;
    return [{ id, sex, apparentAge, name, isYou, side, condition: null, weapon: 'none', ...looksOf(before, id), doing: 'ready', about: null }];
  });
  return inOrder(people);
}

function looksOf(state: GameState, id: number): Partial<Pick<FighterView, 'condition' | 'weapon'>> {
  const view = lookAt(state, id);
  return view ? { condition: view.condition, weapon: view.weapon ?? 'none' } : {};
}

/** Follows what the events do to everyone, so that each page can show how things stood by then. */
export class FightTracker {
  now: Fighters;
  private readonly after: GameState;
  /** Hits still to come for each. How much each one did is not known, only how they look after the last. */
  private readonly hits = new Map<number, number>();

  constructor(fighters: Fighters, after: GameState, events: readonly ContestantEvent[]) {
    this.now = fighters;
    this.after = after;
    for (const event of events) {
      const blow = blowOf(event, after.playerId);
      if (blow && blow.result !== 'missed') this.hits.set(blow.target, (this.hits.get(blow.target) ?? 0) + 1);
    }
  }

  private change(id: number, changes: Partial<FighterView>): void {
    this.now = this.now.map((one) => (one.id === id && !isOut(one) ? { ...one, ...changes } : one));
  }

  follow(event: ContestantEvent): void {
    const { playerId } = this.after;
    const blow = blowOf(event, playerId);
    if (blow) {
      const { by, target, meantFor, result, weapon } = blow;
      this.change(by, { doing: 'striking', about: meantFor ?? target, weapon: weapon ?? 'none' });
      if (result === 'missed') return;
      const left = (this.hits.get(target) ?? 1) - 1;
      this.hits.set(target, left);
      const { condition } = lookAt(this.after, target) ?? {};
      if (left === 0 && condition && isAlive(this.after.contestants[target] as Contestant)) this.change(target, { condition });
      return;
    }
    const actor = 'by' in event ? (event.by === 'you' ? playerId : event.by === 'them' && 'otherId' in event ? event.otherId : event.by) : null;
    const by = typeof actor === 'number' ? actor : playerId;
    const kind = event.type === 'deed' ? event.deed : event.type;
    switch (kind) {
      case 'killed':
        if ('target' in event) this.change(event.target, { doing: 'dead', condition: null });
        break;
      case 'you-killed':
        if ('otherId' in event) this.change(event.otherId, { doing: 'dead', condition: null });
        break;
      case 'died':
        this.change(playerId, { doing: 'dead', condition: null });
        break;
      case 'fled':
        this.change(by, { doing: 'fled' });
        break;
      case 'flee-failed':
        this.change(by, { doing: 'trying-to-run', about: null });
        break;
      case 'protects':
        if ('target' in event) this.change(by, { doing: 'protecting', about: event.target });
        break;
      case 'holds-back':
        this.change(by, { doing: 'holding-back', about: null });
        break;
      case 'asked-to-stop':
      case 'truce-offered':
        this.change(by, { doing: 'asking-to-stop', about: null });
        break;
      case 'agreed-to-stop':
        this.change(by, { doing: 'stopped', about: null });
        break;
      case 'changed-weapon':
        if ('weapon' in event) this.change(by, { weapon: event.weapon ?? 'none' });
        break;
    }
  }
}

interface FightBlow {
  event: ContestantEvent;
  by: number;
  target: number;
  meantFor: number | undefined;
  weapon: ItemType | null;
  result: 'missed' | 'light' | 'solid' | 'heavy';
  damage: number | null;
  isEmpty: boolean;
  isCritical: boolean;
  hits: number | undefined;
}

/** A blow, whichever of the two events it comes as. */
function blowOf(event: ContestantEvent, playerId: number): FightBlow | null {
  if (event.type === 'struck') {
    const { otherId, weapon, result, damage, isEmpty, meantFor, hits } = event;
    const [by, target] = event.by === 'you' ? [playerId, otherId] : [otherId, playerId];
    return { event, by, target, weapon, result, damage, isEmpty, meantFor, hits, isCritical: event.isCritical === true };
  }
  if (event.type !== 'deed' || event.deed !== 'struck') return null;
  const { by, target, weapon, result, isEmpty, meantFor, hits } = event;
  return { event, by, target, weapon, result, damage: null, isEmpty, meantFor, hits, isCritical: event.isCritical === true };
}

// Names

/** How to speak of someone among several, and on which side they are. */
export interface Named extends Person {
  isYou: boolean;
  /** For narrow spots, such as "Man A" or "Greta". */
  tag: string;
}

const YOU: Named = { isYou: true, who: 'you', he: 'you', him: 'you', his: 'your', tag: 'You' };
const LETTERS = 'ABC';

/**
 * Names for everyone, which nobody else shares. Opponents whose names the player does not know are told
 * apart by letters, from left to right, and companions by their number in the group table.
 */
export function nameAll(fighters: Fighters): (id: number) => Named {
  const foes = foesIn(fighters);
  const mates = fighters.filter(({ side, isYou }) => side === 'yours' && !isYou);
  const nameless = mates.filter(({ name }) => !name);
  const strangers = foes.filter((one) => !one.name);
  // As soon as "the man" could be either of two, everyone gets a letter.
  const isAmbiguous = new Set(strangers.map(({ sex }) => sex)).size < strangers.length;
  const names = new Map<number, Named>();
  for (const one of fighters) {
    const { id, sex, name, isYou, side } = one;
    const person = personOf(one);
    const noun = sex === 'female' ? 'woman' : 'man';
    if (isYou) {
      names.set(id, YOU);
    } else if (name) {
      names.set(id, { ...person, isYou, tag: name.given });
    } else if (side === 'yours') {
      const number = mates.indexOf(one) + 2;
      const isOnly = nameless.length === 1;
      const isOnlyOfSex = mates.filter((other) => other.sex === sex).length === 1;
      names.set(id, { ...person, isYou, who: isOnly ? 'your companion' : `companion ${number}`, tag: isOnlyOfSex ? person.him : `no. ${number}` });
    } else {
      const letter = isAmbiguous ? ` ${LETTERS[foes.indexOf(one)] ?? ''}` : '';
      names.set(id, { ...person, isYou, who: letter ? `${noun}${letter}` : `the ${noun}`, tag: `${capital(noun)}${letter}` });
    }
  }
  return (id) => names.get(id) ?? { ...personOf(null), isYou: false, tag: 'Someone' };
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const list = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

// What happened

/** A line of its own. `isNews` if it must not be skipped. */
export interface Told extends Said {
  isNews?: boolean;
}

const tell = (tone: Tone, ...sentences: string[]): Told[] => [{ text: sentences.filter(Boolean).join(' '), tone }];
const news = (tone: Tone, ...sentences: string[]): Told[] => tell(tone, ...sentences).map((told) => ({ ...told, isNews: true }));

const HITS = {
  missed: ['miss', 'misses', ''],
  light: ['graze', 'grazes', ''],
  solid: ['hit', 'hits', ''],
  heavy: ['hit', 'hits', ' hard'],
} as const;

function describeBlow(blow: FightBlow, nameOf: (id: number) => Named, { before, after, events = [blow.event], opening }: Telling): Told[] {
  const { result, weapon, damage, isEmpty, meantFor } = blow;
  const isCritical = blow.isCritical && result !== 'missed';
  const [by, target] = [nameOf(blow.by), nameOf(blow.target)];
  const [own, other, how] = HITS[result];
  const guarded = meantFor === undefined ? '' : `${capital(target.who)} ${target.isYou ? 'step' : 'steps'} in for ${nameOf(meantFor).who}.`;
  const whom = guarded ? target.him : target.who;
  const shots = (state: GameState) =>
    (state.contestants[blow.by] as Contestant).items.reduce((sum, item) => sum + (item.type === weapon ? (item.shots ?? 0) : 0), 0);
  const isFired = isShot(blow.event, after, events);
  const isSpent = isShooter(weapon) && (by.isYou ? !isEmpty && shots(before) === shots(after) : !isFired);
  const what = weapon === null ? 'bare hands' : `the ${isSpent ? 'empty ' : ''}${itemLabel(weapon).toLowerCase()}`;
  const cost = damage ? `: ${damage} health lost.` : '.';
  const last = isEmpty ? `That was ${by.isYou ? 'your' : by.his} last shot.` : '';
  const tone = target.isYou && result !== 'missed' ? 'hurt' : isCritical ? 'alert' : 'plain';
  const critical = !isCritical ? '' : isShooter(weapon) && !isSpent ? 'A critical hit!' : 'A critical blow!';
  if (!by.isYou && isFired) {
    const seed = opening && target.isYou ? 0 : variantSeed(before, after, blow.by);
    const shot = { weapon, who: by.who, whom, hits: blow.hits, seed };
    if (result === 'missed') return tell(target.isYou ? 'alert' : tone, guarded, describeMiss(shot), last);
    return tell(tone, guarded, `${describeHit(shot)}${cost}`, describeBurst(blow.hits), critical, last);
  }
  return tell(
    tone,
    guarded,
    critical,
    `${capital(by.who)} ${by.isYou ? own : other} ${whom}${how} with ${what}${cost}`,
    result === 'missed' ? '' : describeBurst(blow.hits),
    last,
  );
}

type Circumstances = Pick<Telling, 'wasAsleep' | 'caught' | 'isSleeper' | 'isTurnedOn' | 'opening'> & { isRunDown?: boolean };

function describeStart(
  { between, isSurprise }: Pick<FightStart, 'isSurprise'> & { between: readonly [number, number] },
  fighters: Fighters,
  nameOf: (id: number) => Named,
  { wasAsleep, caught, isSleeper, isTurnedOn, isRunDown = false, opening }: Circumstances,
): Told[] {
  const [attacker, victim] = [nameOf(between[0]), nameOf(between[1])];
  const foes = foesIn(fighters);
  const mates = fighters.filter(({ side, isYou }) => side === 'yours' && !isYou);
  const front = foes.find(({ id }) => between.includes(id));
  const isTheirs = front?.id === between[0];
  const wasWoken = wasAsleep && victim.isYou && !isSurprise;
  const woken = !wasWoken ? '' : mates.length === 1 && mates[0] ? `${capital(nameOf(mates[0].id).who)} wakes you just in time.` : 'You are woken just in time.';
  // Alone, they are described in full. Among others, the picture says who is who.
  const who = isTheirs && front && foes.length === 1 && !front.name ? introduce({ ...front, hasMet: false }) : attacker.who;
  const opens = opening && victim.isYou && isTheirs ? OPENS[opening].replace(' you', '') : '';
  const how = !isSurprise
    ? isTheirs || !attacker.isYou ? '!' : '.'
    : !isTheirs ? ` before ${victim.he} sees it coming.` : wasAsleep && victim.isYou ? ' in your sleep!' : ` before ${victim.he} ${victim.isYou ? 'see' : 'sees'} it coming!`;
  const others = foes.filter(({ id }) => id !== front?.id).map(({ id }) => nameOf(id).who);
  const company = front && others.length > 0 ? `${capital(list(others))} ${others.length === 1 ? 'is' : 'are'} with ${nameOf(front.id).him}.` : '';
  const joined = company ? tell('plain', company) : [];
  if (isRunDown && attacker.isYou) return [...news('alert', `You catch up with ${victim.who}. The first move is yours.`), ...joined];
  const cut = caught ? `You only get as far as ${caught.where}.` : '';
  if (isSleeper && attacker.isYou) return [...news('alert', `${capital(victim.who)} is asleep. You strike.`), ...joined];
  if (isTurnedOn && victim.isYou) {
    const turns = wasAsleep
      ? `You wake to ${attacker.who} ${opens ? 'shooting at' : 'attacking'} you!`
      : `${capital(attacker.who)} turns on you${opens ? ` and ${opens.replace(/ (on|at)$/, '')}` : ''}!`;
    return [...news('alert', turns), ...joined];
  }
  return [
    ...news('alert', cut, woken, `${capital(who)} ${opens || (attacker.isYou ? 'attack' : 'attacks')} ${victim.who}${how}`),
    ...joined,
  ];
}

/** The start of a fight that is on already, with nothing done yet. The one who was attacked comes first. */
export function describeStandoff(view: EncounterView, wasAsleep: boolean): Told[] {
  const people = view.fight?.people ?? [];
  const [victim, attacker] = people;
  const fighters = fightersIn(view);
  if (!fighters || !victim || !attacker) return [];
  return describeStart({ between: [attacker.id, victim.id], isSurprise: false }, fighters, nameAll(fighters), { wasAsleep });
}

/** What one event in a fight of several people comes to. Null for those that are told as anywhere else. */
export function describeFightEvent(event: ContestantEvent, fighters: Fighters, telling: Telling): Told[] | null {
  const { before, after, action, wasAsleep, caught, opening = null } = telling;
  const nameOf = nameAll(fighters);
  const { playerId } = after;
  const blow = blowOf(event, playerId);
  if (blow) return describeBlow(blow, nameOf, telling);
  const hasMore = foesIn(fighters).length > 1;
  const actor = (by: number | 'you' | 'them', otherId: number) => nameOf(by === 'you' ? playerId : by === 'them' ? otherId : by);
  switch (event.type) {
    case 'fight-started':
      const { isSleeper = false, isTurnedOn = false } = telling;
      return event.between
        ? describeStart({ ...event, between: event.between }, fighters, nameOf, { wasAsleep, isSleeper, isTurnedOn, opening, ...(caught && { caught }), isRunDown: action.type === 'chase' })
        : null;
    case 'you-killed':
      return describeKill(nameOf(event.otherId), YOU, false);
    case 'changed-weapon':
      return describeRearming(actor(event.by, event.otherId), event.weapon, after);
    case 'flee-failed':
      return describeFailure(actor(event.by, event.otherId), false);
    case 'truce-offered': {
      const { who, him } = nameOf(event.otherId);
      if (event.by === 'you') {
        const front = action.type === 'give-food' && action.target !== undefined ? nameOf(action.target) : null;
        const food = event.withFood ? `You offer ${(front ?? nameOf(event.otherId)).who} food and ask` : 'You ask';
        return tell('plain', `${food} ${hasMore ? 'them all' : him} to stop.`);
      }
      const offer = encounterView(after)?.fight?.offeredBy;
      const scope = !hasMore || offer?.id !== event.otherId ? '' : offer.isForAll ? 'That would end it for everybody.' : `Only for ${him}: the others fight on.`;
      return news('alert', `${capital(who)} asks you to stop${event.withFood ? ' and offers you food' : ''}.`, scope);
    }
    case 'talked-round': {
      const { who, him } = nameOf(event.otherId);
      const isForAll = encounterView(after)?.fight?.offeredBy?.isForAll ?? true;
      const terms = !hasMore
        ? `${capital(who)} will stop, if you do.`
        : isForAll ? 'They will all stop, if you do.' : `${capital(who)} will stop, if you do. The others fight on.`;
      return news('alert', `${capital(nameOf(event.companion).who)} has talked ${hasMore && isForAll ? 'them' : him} round.`, terms);
    }
    case 'made-peace': {
      const { who } = nameOf(event.otherId);
      const food = event.food ? `${capital(who)} gives you ${itemName(event.food.type)}.` : '';
      return tell('plain', `You and ${who} leave each other alone.`, food, 'The others fight on.');
    }
    case 'truce-refused':
      return tell('plain', `${capital(nameOf(event.otherId).who)} will not stop.`);
    case 'took':
      return action.type === 'take' ? null : tell('plain', `You take ${itemName(event.item.type)} from ${nameOf(event.otherId).who}.`);
    case 'died': {
      const by = after.contestants[playerId]?.death?.by;
      return news('hurt', by === undefined ? 'You are dead.' : `You are dead. ${capital(nameOf(by).who)} killed you.`);
    }
    case 'encounter-over': {
      const offer = encounterView(before)?.fight;
      // Peace with only one of them has been told already.
      const giver = action.type === 'accept-truce' && offer?.offer === 'food' && offer.offeredBy?.isForAll ? nameOf(offer.offeredBy.id) : null;
      const food = giver && event.how === 'truce' ? `${capital(giver.who)} hands you the food.` : '';
      if (event.how === 'truce') return news('alert', 'Everybody stops. The fight is over.', food);
      if (event.how === 'they-fled') return news('alert', 'There is nobody left to fight.');
      if (event.how === 'broke-off') return news('alert', 'Nobody can go on. The fight is over.');
      return null;
    }
    case 'deed':
      break;
    default:
      return null;
  }

  const by = nameOf(event.by);
  const Who = capital(by.who);
  const isMate = !by.isYou && fighters.some(({ id, side }) => id === event.by && side === 'yours');
  switch (event.deed) {
    case 'struck':
      return [];
    case 'killed':
      return describeKill(nameOf(event.target), by, fighters.some(({ id, side }) => id === event.target && side === 'yours'));
    case 'protects':
      return by.isYou ? tell('plain', `You step in front of ${nameOf(event.target).who}.`) : tell('plain', `${Who} steps in front of ${nameOf(event.target).who}.`);
    case 'holds-back':
      if (by.isYou) return tell('plain', 'You stand back.');
      return isMate ? news('alert', `${Who} stands back, and leaves it to you.`) : tell('plain', `${Who} stands back.`);
    case 'objects':
      return news('alert', event.target === playerId ? `${Who} does not want you to do this.` : `${Who} does not like it that ${nameOf(event.target).who} attacked.`);
    case 'changed-weapon':
      return describeRearming(by, event.weapon, after);
    case 'asked-to-stop':
      return tell('plain', `${Who} ${event.withFood ? 'offers them food and asks' : 'asks'} them to stop.`);
    case 'agreed-to-stop':
      return news('alert', `${Who} agrees to stop.`);
    case 'would-not-stop':
      return tell('plain', `${Who} will not stop.`);
    case 'fled':
      return news('alert', isMate ? `${Who} runs, and leaves you to it.` : `${Who} breaks off and runs.`);
    case 'flee-failed':
      return describeFailure(by, isMate);
    case 'took':
      return tell('plain', `${Who} takes ${itemName(event.item.type)}.`);
    case 'felt-cheated':
      return news('alert', `${Who} got nothing out of it, and minds.`);
  }
}

const describeKill = (victim: Named, by: Named, isMate: boolean): Told[] =>
  news(isMate ? 'hurt' : 'alert', `${capital(victim.who)} is dead. ${capital(by.who)} killed ${victim.him}.`);

function describeFailure(who: Named, isMate: boolean): Told[] {
  if (who.isYou) return news('alert', 'You try to run, but they cut you off.');
  const text = `${capital(who.who)} tries to run, but does not get away.`;
  return isMate ? news('alert', text) : tell('plain', text);
}

function describeRearming(who: Named, weapon: ItemType | null, after: GameState): Told[] {
  if (!who.isYou) return tell('plain', weapon ? `${capital(who.who)} reaches for ${itemName(weapon)}.` : `${capital(who.who)} fights on with bare hands.`);
  if (!weapon) return tell('plain', 'You fight on with bare hands.');
  const item = (after.contestants[after.playerId] as Contestant).items.find(({ type }) => type === weapon);
  return tell('plain', `You take the ${itemLabel(weapon).toLowerCase()} in hand${item?.shots === undefined ? '' : `, ${countShots(item.shots)}`}.`);
}

/** What the player did, if there is no event that says so. */
export function describeOwnMove({ action, before }: Telling, events: readonly ContestantEvent[], fighters: Fighters): Told[] {
  const nameOf = nameAll(fighters);
  const hasTold = events.some((event) => event.type === 'deed' && event.by === before.playerId);
  if (hasTold) return [];
  if (action.type === 'protect') return tell('plain', `You go on guarding ${nameOf(action.companion).who}.`);
  return action.type === 'hold-back' ? tell('plain', 'You keep out of it.') : [];
}

// Beside the people

/** For the group table. */
export function stateOf({ doing, about }: FighterView, playerId: number): string {
  switch (doing) {
    case 'ready':
      return 'Ready';
    case 'striking':
      return 'Fighting';
    case 'trying-to-run':
      return 'Running';
    case 'protecting':
      return about === playerId ? 'Guards you' : 'Guarding';
    case 'asking-to-stop':
      return 'Pleading';
    case 'holding-back':
      return 'Keeps out';
    case 'stopped':
      return 'Stopped';
    case 'fled':
      return 'Ran away';
    case 'dead':
      return 'Dead';
  }
}

/** Over an opponent, if they are doing anything but fighting. */
export function noteOn({ id, sex, doing, about }: FighterView, nameOf: (id: number) => Named, view: EncounterView | null, isAfterYou = false): { text: string; isOffer: boolean } | null {
  const offer = view?.fight?.offeredBy;
  if (offer?.id === id) return { text: offer.isForAll ? 'Peace for all?' : `Peace with ${sex === 'female' ? 'her' : 'him'}?`, isOffer: true };
  const note = (text: string) => ({ text, isOffer: false });
  if (doing === 'protecting' && about !== null) return note(`Guards ${nameOf(about).tag}`);
  if (doing === 'asking-to-stop') return note('Wants peace');
  if (doing === 'holding-back') return note('Keeps out');
  if (doing === 'stopped') return note('Stopped');
  if (doing === 'trying-to-run') return note('Tries to run');
  return isAfterYou && doing !== 'dead' && doing !== 'fled' ? note(AFTER_YOU) : null;
}
