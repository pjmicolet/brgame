import type { ContestantEvent, GameEvent, PlayedStep } from '../src/sim/index.ts';
import { describeTestimony } from '../src/ui/encounterText.ts';
import { playerEvents } from '../src/ui/messages.ts';

/** What a player goes through in a run, for the flags and the story. */

const WALKING: ReadonlySet<string> = new Set(['move', 'step', 'turn', 'go']);

export const isWalking = ({ action }: PlayedStep): boolean => WALKING.has(action.type);

/** What the player brings about alone, and what comes every day. */
const ROUTINE: ReadonlySet<GameEvent['type']> = new Set([
  'moved', 'entered', 'changed-room', 'left', 'rested', 'ate', 'used-medicine', 'loaded-gun', 'slept', 'dawn',
]);

function isNews(event: ContestantEvent): boolean {
  if (event.type === 'inspected') return event.found.length > 0 || event.discovered.length > 0;
  if (event.type === 'scanned') return event.discovered.length > 0;
  return !ROUTINE.has(event.type);
}

/** Whether something happened to the player that they did not simply do themselves. */
export const isEventful = ({ after, events }: PlayedStep): boolean => playerEvents(after, events).some(isNews);

export interface Answer {
  who: number;
  text: string;
}

/** What others said to the player in one step. */
export function answersIn({ after, events }: PlayedStep): Answer[] {
  const own = playerEvents(after, events);
  const hasSaid = own.some(({ type }) => type === 'said');
  return own.flatMap((event): Answer[] => {
    if (event.type === 'said') return [{ who: event.otherId, text: event.reply }];
    // The reply to a line holds it already.
    if (event.type === 'told-seen') return hasSaid ? [] : [{ who: event.otherId, text: describeTestimony(event.seen, after).quote }];
    return 'otherId' in event && 'text' in event && event.text !== undefined ? [{ who: event.otherId, text: event.text }] : [];
  });
}
