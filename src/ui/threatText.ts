import type { Action, EncounterView, GameState } from '../sim/index.ts';
import { itemName } from './text.ts';

/**
 * Words for someone who threatens the player. None of them may say or suggest whether a gun is
 * loaded: only how the other one speaks and looks, as the sim has it.
 */

type Threat = NonNullable<EncounterView['threat']>;
type Reading = NonNullable<Threat['reading']>;

/** How to speak of them, as `personOf` has it. */
interface Them {
  who: string;
  he: string;
  him: string;
  his: string;
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Their threat while they wait for an answer. The view still has it once a fight has started. */
export const threatOn = (view: EncounterView | null): Threat | null => (view?.stage === 'threatened' ? (view.threat ?? null) : null);

/** At the top of the screen for as long as they wait for an answer. */
export const DEMANDS: Readonly<Record<Threat['demand'], string>> = { food: 'Wants your food', weapon: 'Wants your weapon' };
const SHORT_DEMANDS: Readonly<Record<Threat['demand'], string>> = { food: 'Wants food', weapon: 'Wants weapon' };

/** Their latest words, such as `The man: "Stay where you are."`. */
export const describeWords = ({ who }: Them, text: string): string => `${capital(who)}: "${text}"`;

/** Who threatens the player, and with what. `someone` is how to name them, and `more` what else is said of them. */
export function describeThreatening({ weapon, companions }: EncounterView, { he }: Them, someone: string, more: readonly string[]): string {
  const armed = weapon && weapon !== 'none' ? ` with ${itemName(weapon)}` : '';
  const company = companions.length > 0 ? `${capital(he)} is not alone.` : '';
  return [`${capital(someone)} threatens you${armed}!`, company, ...more].filter(Boolean).join(' ');
}

/** What a close look shows, in the narrow column beside them. */
const SHORT_DREAD: Readonly<Record<Reading['dread'], string>> = { calm: 'Looks calm', uneasy: 'Looks uneasy', scared: 'Looks scared' };
const SHORT_DEMEANOUR: Readonly<Record<Reading['demeanour'], string>> = {
  cold: 'Cold eyes',
  desperate: 'Desperate',
  nervous: 'Jumpy',
  steady: 'Steady',
};

/** What the column beside them says of the threat. */
export const threatLooks = ({ demand, reading }: Threat): string[] =>
  [SHORT_DEMANDS[demand], ...(reading ? [SHORT_DREAD[reading.dread], SHORT_DEMEANOUR[reading.demeanour]] : [])];

const DREAD: Readonly<Record<Reading['dread'], (he: string) => string>> = {
  calm: (he) => `${he} is calm.`,
  uneasy: (he) => `${he} is uneasy.`,
  scared: (he) => `${he} is scared.`,
};
const DEMEANOUR: Readonly<Record<Reading['demeanour'], (he: string, his: string) => string>> = {
  cold: (_, his) => `${capital(his)} eyes are cold. Giving in may not spare you.`,
  desperate: (he) => `${he} looks hungry and desperate.`,
  nervous: (he) => `${he} cannot keep still.`,
  steady: (he) => `${he} does not waver.`,
};
const CONDITION: Readonly<Record<Reading['condition'], string>> = {
  unhurt: 'unhurt',
  hurt: 'hurt',
  'badly-hurt': 'badly hurt',
  'barely-standing': 'close to collapse',
};

/** What a close look shows, in full. */
export function describeReading({ he, his }: Them, { condition, dread, demeanour }: Reading): string {
  const He = capital(he);
  return `${He} is ${CONDITION[condition]}. ${DREAD[dread](He)} ${DEMEANOUR[demeanour](He, his)}`;
}

const ANSWERS: Readonly<Partial<Record<Action['type'], string>>> = {
  'hand-over': 'You do as you are told.',
  'have-nothing': 'You say you have nothing.',
  refuse: 'You refuse.',
  'call-bluff': 'You call the bluff.',
};

/** What the player does about a threat, if no event says so. Empty if nothing needs saying. */
export const describeReply = (action: Action): string => ANSWERS[action.type] ?? '';

/** What analysing means, which has to be known before choosing it, and more so the second time. */
export function analyseMeaning(state: GameState, view: EncounterView | null): string {
  if (state.encounter?.stage !== 'threatened') return '';
  return view?.threat?.reading ? 'Looking again tries their patience.' : 'Look closer before you answer.';
}
