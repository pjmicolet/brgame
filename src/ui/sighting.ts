import { CONFIG, type Contestant, type ContestantEvent, type GameState } from '../sim/index.ts';
import { bearing } from './messages.ts';
import { isSamePlace } from './text.ts';

type Contact = Extract<ContestantEvent, { type: 'contact' }>;

/**
 * What the player makes out when they notice someone. Of the other person it only uses where they
 * are, and that only while they are still as close as they were when they were noticed. `isAnother`
 * if the player is dealing with someone already.
 */
export function describeSighting(state: GameState, event: Contact, isAnother = false): string[] {
  const someone = isAnother ? 'someone else' : 'someone';
  const me = state.contestants[event.contestantId] as Contestant;
  const { position: other } = state.contestants[event.otherId] as Contestant;
  const away = Math.max(Math.abs(other.x - me.position.x), Math.abs(other.y - me.position.y));
  if (away > CONFIG.contact.distance) {
    // They moved on while the player was busy. The event says where they were if it was them who came by.
    const where = isSamePlace(event.position, me.position) ? 'close by' : bearing(me.position, event.position);
    return [`You saw ${someone} ${where}.`, 'You have lost sight of them.'];
  }
  if (away > 0) return [`You see ${someone} ${bearing(me.position, other)}.`, 'They are not far off.'];
  return me.location ? [`There is ${someone} in here with you.`] : [`You see ${someone}.`, 'They are very close.'];
}
