import { CONFIG, departureOrder, isAlive, type Death, type DeathCause, type GameState } from '../sim/index.ts';
import { describeLooks, viewOfKiller } from './encounterText.ts';
import { formatTime, itemName } from './text.ts';

/** Words for the beginning and the end of a run. */

export interface OpeningPage {
  /** Which way the picture looks: at the base from outside, or away from its doors. */
  view: 'base' | 'outside';
  text: string;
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
};

/** By whom, as far as the player knew them, and with what. */
function describeKilling(state: GameState, { weapon }: Death): string {
  const view = viewOfKiller(state);
  const name = view?.name;
  const who = name ? `${name.given} ${name.family}` : view ? describeLooks(view) : 'someone';
  const how = weapon === undefined ? '' : ` with ${weapon ? itemName(weapon) : 'bare hands'}`;
  const text = `${who} killed you${how}.${name ? '' : ' You never learned their name.'}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Null while the run is still going. */
export function writeEnding(state: GameState): Ending | null {
  const player = state.contestants[state.playerId];
  if (state.outcome === null || !player) return null;
  const survived = describeSurvival(player.death?.time ?? state.time);
  if (!isAlive(player)) {
    const { death } = player;
    const text = death?.cause === 'killed' ? describeKilling(state, death) : ((death && DEATHS[death.cause]) ?? 'Your story ends here.');
    return { title: 'You are dead', text, survived };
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
