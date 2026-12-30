import { assert } from './assert.ts';
import { ask } from './encounters/answers.ts';
import { encounterIn } from './encounters/basics.ts';
import { takeFromBody } from './encounters/course.ts';
import { flee, hide, letGo, slipAway, sneakPast } from './encounters/facing.ts';
import { attack, fightOn } from './encounters/fighting.ts';
import { giveFood } from './encounters/sharing.ts';
import { speakTo } from './encounters/startling.ts';
import { startTalking, walkAway } from './encounters/talk.ts';
import { backDown, fireRound, threaten } from './encounters/threatening.ts';
import { analyse, callTheirBluff, handItOver, refuse, runFromThreat, sayHaveNothing } from './encounters/threatened.ts';
import { giveChase, startActivity } from './getaway.ts';
import type { Move } from './moves.ts';
import type { DraftState, EncounterAction, GameEvent } from './types.ts';

export { attackCompanion, strikeFirst } from './encounters/betrayal.ts';
export { carryOutPlot } from './encounters/night-killing.ts';
export { isInteractive } from './encounters/basics.ts';
export { attackPlayer, end, fightBetween, meetPlayer } from './encounters/course.ts';
export { finishWatching } from './encounters/facing.ts';
export { say } from './encounters/lines.ts';
export { runDown, seeThemRun } from './encounters/pursuit.ts';
export { talkToCompanion } from './encounters/talk.ts';
export { weighAnswering, weighTalking } from './talking.ts';

/**
 * Encounters of the player. NPCs settle things among themselves at once, but the
 * player has to be asked. Until they have answered, the encounter waits in the state.
 */

/** The action must be one of the choices. */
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
      return slipAway(draft);
    case 'sneak-past':
      return sneakPast(draft);
    case 'approach':
      return speakTo(draft, 'you-approached');
    case 'attack':
      return attack(draft);
    case 'flee':
      return stage === 'threatened' ? runFromThreat(draft) : flee(draft);
    case 'chase':
      giveChase(draft, draft.playerId, other);
      return [];
    case 'let-go':
      return letGo(draft);
    case 'talk':
      return stage === 'spotted' ? speakTo(draft, 'you-called-out') : startTalking(draft);
    case 'ask-name':
    case 'ask-seen':
    case 'ask-food':
      return [ask(draft, action.type)];
    case 'give-food':
      return [giveFood(draft, other)];
    case 'demand-food':
      return threaten(draft, 'food');
    case 'demand-weapon':
      return threaten(draft, 'weapon');
    case 'fire-round':
      return fireRound(draft);
    case 'back-down':
      return backDown(draft);
    case 'hand-over':
      return handItOver(draft);
    case 'have-nothing':
      return sayHaveNothing(draft);
    case 'refuse':
      return refuse(draft);
    case 'call-bluff':
      return callTheirBluff(draft);
    case 'analyse':
      return analyse(draft);
    case 'take':
      return takeFromBody(draft, action.item);
    case 'walk-away':
      return walkAway(draft);
    default:
      assert(false, `Outside of a fight, nobody can ${action.type}`);
  }
}
