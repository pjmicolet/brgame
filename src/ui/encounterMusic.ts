import type { ContestantEvent, ContestantId, EncounterMood } from '../sim/index.ts';
import type { EncounterPage } from './encounterMenu.ts';

/** Whose encounter it is, and the arrangement of its music to play. */
export interface Facing {
  otherId: ContestantId;
  mood: EncounterMood;
  /** The `meeting` of the page its music started on. Another one is another encounter. */
  since?: object | undefined;
  /** Those of the last page that counted. */
  meeting?: object;
  isOver?: boolean;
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
    case 'flee-failed':
      return event.by === 'them' ? 'scared' : null;
    // Whose deed it is, the caller has to see to.
    case 'deed':
      return event.deed === 'fled' || event.deed === 'flee-failed' ? 'scared' : null;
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
  page: Pick<EncounterPage, 'view' | 'tells' | 'isOver' | 'meeting'> | null,
  isUnfinished: boolean,
): Facing | null {
  const view = page?.view;
  if (!view) {
    if (!isUnfinished) return null;
    return was && page?.isOver ? { ...was, meeting: page.meeting, isOver: true } : was;
  }
  if (view.mood === null) return null;
  // Whom the player faces, and who is in the picture, may change within an encounter. Only after its end is there
  // another one, and the pages of that are not of the same meeting.
  const isSame = was !== null && !(was.isOver && was.meeting !== page.meeting);
  return {
    otherId: isSame ? was.otherId : view.otherId,
    mood: page.tells ?? view.mood,
    since: isSame ? was.since : page.meeting,
    meeting: page.meeting,
    isOver: page.isOver,
  };
}
