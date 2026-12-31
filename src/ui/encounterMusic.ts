import type { ContestantEvent, ContestantId, EncounterMood } from '../sim/index.ts';
import type { EncounterPage } from './encounterMenu.ts';

/** Whose encounter it is, and the arrangement of its music to play. */
export interface Facing {
  otherId: ContestantId;
  mood: EncounterMood;
}

/**
 * What an event shows of how they feel, on the page that tells it. The view of a page cannot say this for sure: it
 * may be from before the step, if that ended the encounter, or from after it, with more than the page has told.
 * `hasRouted` is whether they have run from a threat in this step.
 */
export function moodTold(event: ContestantEvent, hasRouted: boolean): EncounterMood | null {
  switch (event.type) {
    case 'fight-started':
    case 'struck':
      return event.by === 'them' ? 'aggressive' : null;
    case 'threatened':
      return 'aggressive';
    case 'threat-answered':
      if (event.answer === 'ran') return 'scared';
      return event.answer === 'attacked' ? 'aggressive' : null;
    case 'truce-offered':
      return event.by === 'them' ? 'scared' : null;
    case 'startled':
      return event.reaction === 'runs' || event.reaction === 'backs-off' ? 'scared' : null;
    case 'ran-off':
      return 'scared';
    case 'encounter-over':
      return event.how === 'they-fled' || (event.how === 'they-left' && hasRouted) ? 'scared' : null;
    default:
      return null;
  }
}

/**
 * Whose music plays, and how it sounds. It goes by the page on screen, so that it never gives away what a later one
 * tells. `was` goes on between pages until all of the encounter has been told. Null is for none: before anyone is
 * seen, with a body or a killer on screen, and once it is over.
 */
export function facingAfter(
  was: Facing | null,
  page: Pick<EncounterPage, 'view' | 'tells' | 'fighters'> | null,
  isUnfinished: boolean,
): Facing | null {
  const view = page?.view;
  if (!view) return isUnfinished ? was : null;
  if (view.mood === null) return null;
  // In a fight of several people, whom the player faces may change without it being another encounter.
  const isSame = was !== null && (page.fighters?.some(({ id }) => id === was.otherId) ?? false);
  return { otherId: isSame ? was.otherId : view.otherId, mood: page.tells ?? view.mood };
}
