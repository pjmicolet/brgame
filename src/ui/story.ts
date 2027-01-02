import { companionsView, CONFIG, departureOrder, isAlive, knownKillers, type Death, type DeathCause, type GameState, type KnownKiller, whyKilledAsleep, type Reason, isShooter } from '../sim/index.ts';
import { describeLooks, personOf, viewOfKiller, type Person } from './encounterText.ts';
import { wrapText } from './glyphs.ts';
import { TEXT_WIDTH } from './style.ts';
import { countPeople, diedAsTimeRanOut, formatTime, itemName, listed, shortNameOf } from './text.ts';

/** Words for the beginning and the end of a run. */

export interface OpeningPage {
  /** Which way the picture looks: at the base from outside, or away from its doors. */
  view: 'base' | 'outside' | 'killers';
  text: string;
  /** Those who are shown, on the page that points them out. */
  killers?: readonly KnownKiller[];
}

export function writeOpening(state: GameState): OpeningPage[] {
  const { days } = CONFIG.run;
  const others = state.contestants.length - 1;
  const ahead = departureOrder(state).indexOf(state.playerId);
  const left =
    ahead === 0 ? 'You are the first.' : `${ahead === 1 ? 'One has' : `${ahead} have`} gone before you.`;
  const company = others > 0 ? ` There ${others === 1 ? 'is one other' : `are ${others} others`} here.` : '';
  return [
    { view: 'base', text: `You wake on a concrete floor. An island, a locked building, armed guards.${company}` },
    {
      view: 'base',
      text: 'Something cold is fastened around your neck. Everyone wears the same collar. The guards only have to press a button.',
    },
    {
      view: 'base',
      text: `The rules are read out once. One of you goes home. You have ${days} days. If more than one is alive when they end, every collar goes off.`,
    },
    ...pointOut(knownKillers(state)),
    {
      view: 'outside',
      text: 'Each dawn the loudspeakers name the dead, and the areas that will be danger zones a day later. The first ones are on your map.',
    },
    {
      view: 'outside',
      text: `You are sent out one at a time, with a bag each. ${left} It is ${formatTime(state.time)}. The doors lock behind you.`,
    },
  ];
}

const HOW_MANY = ['', 'One of you', 'These two', 'These three'];

/** The page that shows everyone who is out to kill them. None on an island without killers. */
function pointOut(killers: readonly KnownKiller[]): OpeningPage[] {
  if (killers.length === 0) return [];
  const names = killers.map(({ name }) => `${name.given} ${name.family}`);
  const isOne = names.length === 1;
  const all = isOne ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  const many = HOW_MANY[names.length] ?? 'These';
  const text = `${many} asked to be here: ${all}. ${isOne ? (killers[0]?.sex === 'female' ? 'She means' : 'He means') : 'They mean'} to kill all of you. Look at ${isOne ? (killers[0]?.sex === 'female' ? 'her' : 'him') : 'them'} well.`;
  return [{ view: 'killers', text, killers }];
}

export interface Ending {
  title: string;
  /** How it came to this. */
  text: string;
  /** How long the player lived, such as "2 days and 5 hours". */
  survived: string;
}

const DEATHS: Readonly<Record<Exclude<DeathCause, 'killed'>, string>> = {
  'kill-zone': 'You were inside a danger zone, and your collar went off.',
  hunger: 'You had nothing left to live on. Hunger took you.',
  detonation: 'The last day ended with more than one of you alive. Every collar went off.',
  tampering: 'You tried one wrong code too many, and your collar went off.',
  soldiers: 'The soldiers at the harbour shot you.',
};

/** Lines that the end screen has room for. */
export const ENDING_LINES = 3;

/** By whom, as far as the player knew them, with what, and for someone killed in their sleep, why. */
function describeKilling(state: GameState, death: Death, isClubbed: boolean): string {
  const { weapon, inSleep } = death;
  const view = viewOfKiller(state);
  const name = view?.name;
  const who = name ? `${name.given} ${name.family}` : view ? describeLooks(view) : 'someone';
  const how = weapon === undefined ? '' : ` with ${weapon ? itemName(weapon) : 'bare hands'}`;
  const deed = isShooter(weapon ?? null) && !isClubbed ? 'shot' : 'killed';
  const text = `${who} ${deed} you${inSleep ? ' in your sleep' : ''}${how}.${name ? '' : ' You never learned their name.'}`;
  const told = text.charAt(0).toUpperCase() + text.slice(1);
  if (!inSleep) return told;
  // As many reasons as there is room for, the weightiest first.
  let all = told;
  for (const sentence of describeMotives(state, personOf(view))) {
    if (wrapText(`${all} ${sentence}`, TEXT_WIDTH).length <= ENDING_LINES) all = `${all} ${sentence}`;
  }
  return all;
}

function describeMotives(state: GameState, person: Person): string[] {
  const sentences = (whyKilledAsleep(state) ?? []).map((reason) => describeMotive(reason, state.playerId, person));
  return [...new Set(sentences.filter((sentence) => sentence !== ''))];
}

type TraitReason = Extract<Reason, { type: 'trait' }>;

/** Empty for anything that does not speak for a killing. */
function describeTrait({ trait, isHigh }: TraitReason, He: string, { his, him }: Person): string {
  switch (trait) {
    case 'empathy':
      return isHigh ? '' : `${He} felt nothing for you.`;
    case 'aggression':
      return isHigh ? `Violence came easily to ${him}.` : '';
    case 'determinism':
      return isHigh ? `Nothing could change ${his} mind.` : '';
    case 'temptation':
      return isHigh ? `The chance was too good for ${him} to let go.` : '';
    case 'honesty':
      return isHigh ? '' : `Lying came easily to ${him}.`;
  }
}

/** Empty for anything that does not speak for a killing. */
export function describeMotive(reason: Reason, playerId: number, person: Person): string {
  const { he, his } = person;
  const He = he.charAt(0).toUpperCase() + he.slice(1);
  const His = his.charAt(0).toUpperCase() + his.slice(1);
  switch (reason.type) {
    case 'trait':
      return describeTrait(reason, He, person);
    case 'value':
      return reason.value === 'own-life' ? `${His} own life came first.` : '';
    case 'refuses-to-kill':
      return '';
    case 'goal':
      if (reason.target === playerId) return `${He} was out to get you.`;
      if (reason.goal === 'home') return `${He} meant to get home.`;
      return reason.goal === 'survive' ? `${He} meant to live, whatever it cost.` : '';
    case 'feeling':
      if (reason.toward !== playerId) return '';
      if (reason.feeling === 'trust') return `${He} did not trust you.`;
      return reason.feeling === 'affection' ? `${He} had no love for you.` : '';
    case 'memory':
      return `${He} had not forgotten what passed between you.`;
    case 'need':
      if (reason.need === 'no-food') return `${He} had nothing left to eat.`;
      return reason.need === 'hungry' ? `${He} was hungry.` : '';
    case 'situation':
      if (reason.situation === 'days-running-out') return 'Days were short, and only one goes home.';
      if (reason.situation === 'few-left') return 'Few were left alive.';
      return reason.situation === 'bad-blood' ? 'There was bad blood between you.' : '';
    case 'outlook':
      return '';
  }
}

function describeDeath(state: GameState, death: Death | null, isClubbed: boolean): string {
  if (!death) return 'Your story ends here.';
  if (death.cause === 'killed') return describeKilling(state, death, isClubbed);
  if (death.cause === 'detonation' && state.aboard) return 'You left the island with a live collar. Out at sea, it went off.';
  return DEATHS[death.cause];
}

function describeEscape(state: GameState): string {
  const mates = companionsView(state).filter(({ id }) => state.aboard?.includes(id)).map(shortNameOf);
  const company = mates.length > 0 ? `With you in the boat: ${listed(mates)}.` : 'You are alone in the boat.';
  return `The island falls behind you, and nobody follows. ${company}`;
}

/** Null while the run is still going. `isClubbed` if an empty gun or crossbow struck the last blow. */
export function writeEnding(state: GameState, isClubbed = false): Ending | null {
  const player = state.contestants[state.playerId];
  if (state.outcome === null || !player) return null;
  const survived = describeSurvival(player.death?.time ?? state.time);
  if (!isAlive(player)) {
    return { title: 'You are dead', text: describeDeath(state, player.death, isClubbed), survived };
  }
  if (state.outcome === 'escaped') return { title: 'You got away', text: describeEscape(state), survived };
  const collars = diedAsTimeRanOut(state);
  if (collars > 0) {
    const isLastOne = state.outcome === 'sole-survivor';
    const told = `The time ran out, and the collars killed ${countPeople(collars)}. Yours stayed silent.`;
    return { title: isLastOne ? 'The last one alive' : 'It is over', text: isLastOne ? `${told} Nobody else is left.` : told, survived };
  }
  if (state.outcome === 'sole-survivor') {
    const text = 'Nobody else is left. The loudspeakers read out one name, and it is yours.';
    return { title: 'The last one alive', text, survived };
  }
  return { title: 'It is over', text: 'The last day has ended, and you are still alive.', survived };
}

/** Whole days and hours since the first dawn. */
export function describeSurvival(time: number): string {
  const { ticksPerHour, hoursPerDay } = CONFIG.time;
  const total = Math.floor(time / ticksPerHour);
  const days = Math.floor(total / hoursPerDay);
  const hours = total % hoursPerDay;
  const parts = [count(days, 'day'), count(hours, 'hour')].filter((part) => part !== '');
  return parts.join(' and ') || 'less than an hour';
}

const count = (amount: number, unit: string): string =>
  amount === 0 ? '' : `${amount} ${unit}${amount === 1 ? '' : 's'}`;
