import { ask } from './encounters/answers.ts';
import { encounterIn } from './encounters/basics.ts';
import { takeFromBody } from './encounters/course.ts';
import { comeFaceToFace, flee, hide, letGo, slipAway } from './encounters/facing.ts';
import { attack, fightOn } from './encounters/fighting.ts';
import { giveFood } from './encounters/sharing.ts';
import { startTalking, walkAway } from './encounters/talk.ts';
import { giveChase, startActivity } from './getaway.ts';
import type { Move } from './moves.ts';
import type { DraftState, EncounterAction, GameEvent } from './types.ts';

export { isInteractive } from './encounters/basics.ts';
export { attackPlayer, end, fightBetween, meetPlayer } from './encounters/course.ts';
export { finishWatching } from './encounters/facing.ts';
export { say } from './encounters/lines.ts';
export { runDown, seeThemRun } from './encounters/pursuit.ts';
export { talkToCompanion } from './encounters/talk.ts';
export { weighAnswering, weighTalking } from './talking.ts';

/**
 * Encounters of the player. NPCs settle things among themselves at once, in social.ts, but the
 * player has to be asked. Until they have answered, the encounter waits in the state.
 */

/** Let the player do something about whoever is there. It must be one of the choices. */
export function respond(draft: DraftState, action: EncounterAction): GameEvent[] {
  const { other, stage } = encounterIn(draft);
  if (stage === 'fight') return fightOn(draft, action as Move);
  switch (action.type) {
    case 'watch':
      startActivity(draft, draft.playerId, action);
      return [];
    case 'hide':
      return hide(draft, action);
    case 'slip-away':
      return slipAway(draft, action.room);
    case 'approach':
      return comeFaceToFace(draft, 'you-approached');
    case 'attack':
      return attack(draft);
    case 'flee':
      return flee(draft, action.room);
    case 'chase':
      giveChase(draft, draft.playerId, other);
      return [];
    case 'let-go':
      return letGo(draft);
    case 'talk':
      return startTalking(draft);
    case 'ask-name':
    case 'ask-seen':
    case 'ask-food':
      return [ask(draft, action.type)];
    case 'give-food':
      return [giveFood(draft, other)];
    case 'take':
      return takeFromBody(draft, action.item);
    case 'walk-away':
      return walkAway(draft);
    default:
      // The rest are only choices in a fight.
      return [];
  }
}
